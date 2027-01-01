/* Write MP4 / M4A and WebM from constant-rate samples produced by film.js.
   Each input packet is a complete coded access unit. No parsing of user files. */
(function (root) {
  'use strict';
  const text = s => new TextEncoder().encode(s);
  const bytes = (...values) => Uint8Array.of(...values);
  const zeros = size => new Uint8Array(size);
  const u16 = n => bytes(n >>> 8, n);
  const u32 = n => bytes(n >>> 24, n >>> 16, n >>> 8, n);
  const size = parts => parts.reduce((n, a) => n + a.length, 0);
  function join(...parts) {
    const out = zeros(size(parts));
    let offset = 0;
    for (const part of parts) {
      out.set(part, offset);
      offset += part.length;
    }
    return out;
  }

  // ISO BMFF • one coded sample per chunk, interleaved by decode time.
  const box = (type, ...parts) => join(u32(8 + size(parts)), text(type), ...parts);
  const full = (type, flags, ...parts) => box(type, u32(flags), ...parts);
  const table = (type, ...rows) => full(type, 0, u32(rows.length), ...rows);
  // A radio piece has thousands of AAC packets. Write both index columns
  // in place, without a separate allocation and spread for every packet.
  function sampleIndex(samples, offsets, base) {
    const sizes = new DataView(new ArrayBuffer(samples.length * 4));
    const starts = new DataView(new ArrayBuffer(samples.length * 4));
    for (let i = 0; i < samples.length; i++) {
      sizes.setUint32(4 * i, samples[i].data.length);
      starts.setUint32(4 * i, offsets[i] + base);
    }
    return [
      full('stsz', 0, u32(0), u32(samples.length), new Uint8Array(sizes.buffer)),
      full('stco', 0, u32(samples.length), new Uint8Array(starts.buffer))
    ];
  }
  const matrix = join(u32(65536), zeros(12), u32(65536), zeros(12), u32(1 << 30));
  const movieScale = 90000;
  const sampleHeader = join(zeros(6), u16(1));

  function avc1(width, height, config) {
    if (config?.[0] !== 1 || config.length < 7) throw new Error('Нет описания H.264');
    return box('avc1', sampleHeader, zeros(16), u16(width), u16(height),
      u32(72 << 16), u32(72 << 16), u32(0), u16(1), zeros(32), u16(24), u16(0xffff),
      box('avcC', config));
  }

  function mp4a(rate, bitrate) {
    // All descriptors here are < 128 bytes. Specify AAC-LC stereo ourselves
    // because some encoders return ASC while others return an entire ESDS.
    const desc = (id, ...parts) => join(bytes(id, size(parts)), ...parts);
    const asc = rate === 22050 ? bytes(0x13, 0x90) : rate === 44100 ? bytes(0x12, 0x10) : bytes(0x11, 0x90);
    const decoder = desc(4, bytes(0x40, 0x15, 0, 0x18, 0), u32(bitrate), u32(bitrate), desc(5, asc));
    const es = desc(3, u16(2), bytes(0), decoder, desc(6, bytes(2)));
    return box('mp4a', sampleHeader, zeros(8), u16(2), u16(16), zeros(4),
      u32(rate * 65536), full('esds', 0, es));
  }

  function track({ id, description, samples, offsets, scale, step, trim, composition },
                 width, height, duration, base) {
    const video = id === 1;
    const count = samples.length;
    const tkhd = full('tkhd', 7, zeros(8), u32(id), u32(0), u32(duration),
      zeros(12), u16(video ? 0 : 256), u16(0), matrix, u32(video ? width << 16 : 0), u32(video ? height << 16 : 0));
    const edts = video && !trim ? zeros(0) :
      box('edts', table('elst', join(u32(duration), u32(trim), u32(65536))));
    // Audio-only decoders can ignore the movie edit's end. Mark just the
    // valid part of the final AAC packet in the underlying media clock too.
    const mediaTime = video ? count * step : Math.round(duration * scale / movieScale) + trim;
    const last = mediaTime - (count - 1) * step;
    if (last < 1 || last > step) throw new Error('Неверная длительность дорожки');
    const times = last === step ? [join(u32(count), u32(step))] : [
      ...(count > 1 ? [join(u32(count - 1), u32(step))] : []), join(u32(1), u32(last))
    ];
    const mdhd = full('mdhd', 0, zeros(8), u32(scale), u32(mediaTime), u16(0x55c4), u16(0));
    const hdlr = full('hdlr', 0, u32(0), text(video ? 'vide' : 'soun'), zeros(12),
      text(video ? 'VideoHandler' : 'SoundHandler'), bytes(0));
    const mediaHeader = video ? full('vmhd', 1, zeros(8)) : full('smhd', 0, zeros(4));
    const dinf = box('dinf', table('dref', full('url ', 1)));
    const extras = [];
    if (video) {
      // When a hardware encoder reorders frames, shift presentation times
      // forward to keep ctts unsigned, then trim that shift with the edit list.
      if (trim) extras.push(table('ctts', ...composition.map(t => join(u32(1), u32(t + trim)))));
      extras.push(table('stss', ...samples.flatMap((s, i) => s.key ? [u32(i + 1)] : [])));
    } else {
      // One AAC access unit of decoder preroll. The edit list above removes
      // encoder priming and the incomplete packet at the end of the clip.
      extras.push(full('sgpd', 1 << 24, text('roll'), u32(2), u32(1), u16(0xffff)),
        full('sbgp', 0, text('roll'), u32(1), u32(count), u32(1)));
    }
    const stbl = box('stbl',
      table('stsd', description),
      table('stts', ...times),
      ...extras,
      table('stsc', join(u32(1), u32(1), u32(1))),
      ...sampleIndex(samples, offsets, base));
    return box('trak', tkhd, edts, box('mdia', mdhd, hdlr, box('minf', mediaHeader, dinf, stbl)));
  }

  function mp4({ width, height, fps, seconds, video, audio, config, rate, bitrate, priming }) {
    const duration = Math.round(movieScale * seconds);
    const tracks = [];
    if (video) {
      const step = movieScale / fps;
      const composition = video.map((v, i) => (v.frame - i) * step);
      tracks.push({ id: 1, description: avc1(width, height, config), samples: video, offsets: [],
        scale: movieScale, step, composition, trim: -Math.min(0, ...composition) });
    }
    tracks.push({ id: 2, description: mp4a(rate, bitrate), samples: audio, offsets: [],
      scale: rate, step: 1024, trim: priming });
    const order = video ? tracks.flatMap(t => t.samples.map(({ data }, i) => ({
      data, track: t, time: (i * t.step - t.trim) / t.scale
    }))).sort((a, b) => a.time - b.time) : audio;
    let offset = 0;
    for (const { data, track = tracks[0] } of order) {
      track.offsets.push(offset);
      offset += data.length;
    }
    const ftyp = video ? box('ftyp', text('isom'), u32(512), text('isomiso2avc1mp41')) :
      box('ftyp', text('M4A '), u32(512), text('M4A isomiso2mp41'));
    const mvhd = full('mvhd', 0, zeros(8), u32(movieScale), u32(duration),
      u32(65536), u16(256), zeros(10), matrix, zeros(24), u32(3));
    const movie = base => box('moov', mvhd, ...tracks.map(t => track(t, width, height, duration, base)));
    // Put the index first for immediate seeking. stco entries have fixed width.
    const moov = movie(ftyp.length + movie(0).length + 8);
    return new Blob([ftyp, moov, u32(offset + 8), text('mdat'), ...order.map(x => x.data)],
      { type: video ? 'video/mp4' : 'audio/mp4' });
  }

  // WebM • known-length EBML elements. Reserve a size value of all ones.
  function uint(value) {
    const length = Math.max(1, Math.ceil(Math.log2(value + 1) / 8));
    const data = zeros(length);
    for (let i = length - 1; i >= 0; i--) {
      data[i] = value;
      value = Math.floor(value / 256);
    }
    return data;
  }
  function vint(n) {
    let mask = 128;
    while (n >= mask - 1) mask *= 128;
    return uint(mask + n);
  }
  function f64(n) {
    const data = zeros(8);
    new DataView(data.buffer).setFloat64(0, n);
    return data;
  }
  const ebml = (id, ...data) => join(uint(id), vint(size(data)), ...data);
  const number = (id, n) => ebml(id, uint(n));

  function webm({ width, height, fps, seconds, video, audio, codec, opus }) {
    const header = ebml(0x1a45dfa3, number(0x4286, 1), number(0x42f7, 1),
      number(0x42f2, 4), number(0x42f3, 8), ebml(0x4282, text('webm')), number(0x4287, 4), number(0x4285, 2));
    const info = ebml(0x1549a966, number(0x2ad7b1, 1000000), ebml(0x4489, f64(seconds * 1000)),
      ebml(0x4d80, text('Orbita')), ebml(0x5741, text('Orbita')));
    const skip = opus[10] + 256 * opus[11];
    const nanos = n => Math.round(n * 1e9 / 48000);
    const tracks = ebml(0x1654ae6b,
      ebml(0xae, number(0xd7, 1), number(0x73c5, 1), number(0x83, 1), number(0x9c, 0),
        ebml(0x86, text(codec === 'vp8' ? 'V_VP8' : 'V_VP9')),
        number(0x23e383, Math.round(1e9 / fps)), ebml(0xe0, number(0xb0, width), number(0xba, height))),
      ebml(0xae, number(0xd7, 2), number(0x73c5, 2), number(0x83, 2), number(0x9c, 0),
        ebml(0x86, text('A_OPUS')), ebml(0x63a2, opus),
        number(0x56aa, nanos(skip)), number(0x56bb, 80000000),
        ebml(0xe1, ebml(0xb5, f64(48000)), number(0x9f, 2))));

    const frames = video.map(v => ({ ...v, id: 1, ms: Math.round(v.frame * 1000 / fps) }));
    const padding = audio.length * 960 - skip - Math.round(seconds * 48000);
    audio.forEach((a, i) => frames.push({ data: a.data, id: 2, ms: i * 20,
      discard: i === audio.length - 1 && padding > 0 ? nanos(padding) : 0 }));
    frames.sort((a, b) => a.ms - b.ms);
    const groups = [];
    for (const frame of frames) {
      if (frame.key) groups.push({ start: frame.ms, blocks: [] });
      const { start, blocks } = groups[groups.length - 1];
      const flags = frame.discard ? 0 : (frame.id === 2 || frame.key ? 0x80 : 0);
      const block = [bytes(0x80 | frame.id), u16(frame.ms - start), bytes(flags), frame.data];
      blocks.push(frame.discard
        ? ebml(0xa0, ebml(0xa1, ...block), ebml(0x75a2, u32(frame.discard)))
        : ebml(0xa3, ...block));
    }
    const clusters = groups.map(g => ebml(0x1f43b675, number(0xe7, g.start), ...g.blocks));
    function cues(offset) {
      return ebml(0x1c53bb6b, ...groups.map(({ start }, i) => {
        const pos = offset;
        offset += clusters[i].length;
        return ebml(0xbb, number(0xb3, start), ebml(0xb7, number(0xf7, 1), ebml(0xf1, u32(pos))));
      }));
    }
    const before = info.length + tracks.length;
    const seek = offset => ebml(0x114d9b74, ...[
      [0x1549a966, 0], [0x1654ae6b, info.length], [0x1c53bb6b, before]
    ].map(([id, n]) => ebml(0x4dbb, ebml(0x53ab, uint(id)), ebml(0x53ac, u32(offset + n)))));
    const seekHead = seek(seek(0).length);
    const index = cues(seekHead.length + before + cues(0).length);
    const segment = [seekHead, info, tracks, index, ...clusters];
    return new Blob([header, uint(0x18538067), vint(size(segment)), ...segment], { type: 'video/webm' });
  }

  const mux = { mp4, webm };
  if (typeof module !== 'undefined') module.exports = mux;
  else root.OrbitaMux = mux;
})(globalThis);
