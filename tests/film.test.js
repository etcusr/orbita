const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const mux = require('../src/mux.js');

// Inspect the container tables independently. Packets contain unique markers
// here so index and interleave errors can be detected without native codecs.
const packets = (n, marker) => Array.from({ length: n }, (_, i) => ({
  data: Uint8Array.of(marker, i >> 8, i & 255), frame: i, key: i % 60 === 0
}));
const shape = { width: 720, height: 1280, fps: 30, seconds: 3 };
const config = Uint8Array.of(1, 100, 0, 31, 255, 225, 0, 1, 7, 1, 0, 1, 8);
const base = { ...shape, rate: 44100, priming: 2112, bitrate: 192000, config };

function boxes(data) {
  const out = [];
  for (let p = 0; p < data.length;) {
    const n = data.readUInt32BE(p);
    assert.ok(n >= 8 && p + n <= data.length);
    out.push({ type: data.toString('ascii', p + 4, p + 8), data: data.subarray(p + 8, p + n) });
    p += n;
  }
  return out;
}
const child = (data, ...types) => types.reduce((a, type) => boxes(a).find(b => b.type === type).data, data);
const u32s = data => Array.from({ length: data.length / 4 }, (_, i) => data.readUInt32BE(i * 4));

test('MP4 has a seekable index, exact clocks, AAC priming and the right offsets for each track', async () => {
  const video = packets(90, 0x76), audio = packets(132, 0x61);
  const blob = mux.mp4({ ...base, video, audio });
  const file = Buffer.from(await blob.arrayBuffer());
  assert.equal(blob.type, 'video/mp4');
  assert.deepEqual(boxes(file).map(b => b.type), ['ftyp', 'moov', 'mdat']);
  const movie = child(file, 'moov');
  assert.deepEqual(u32s(child(movie, 'mvhd')).slice(3, 5), [90000, 270000]);
  const tracks = boxes(movie).filter(b => b.type === 'trak').map(b => b.data);
  assert.equal(tracks.length, 2);
  for (const [index, track] of tracks.entries()) {
    const samples = index ? audio : video;
    const table = child(track, 'mdia', 'minf', 'stbl');
    assert.equal(child(table, 'stsd').toString('ascii', 12, 16), index ? 'mp4a' : 'avc1');
    assert.deepEqual(u32s(child(table, 'stts')), index ? [0, 2, 131, 1024, 1, 268] : [0, 1, 90, 3000]);
    const [flags, count, ...offsets] = u32s(child(table, 'stco'));
    assert.equal(flags, 0);
    assert.equal(count, samples.length);
    assert.equal(offsets.length, count);
    offsets.forEach((start, i) => assert.deepEqual(file.subarray(start, start + 3), Buffer.from(samples[i].data)));
    if (index) {
      assert.deepEqual(u32s(child(track, 'edts', 'elst')), [0, 1, 270000, 2112, 65536]);
    } else {
      assert.deepEqual(u32s(child(table, 'stss')), [0, 2, 1, 61]);
      assert.deepEqual(u32s(child(track, 'tkhd')).slice(-2), [720 * 65536, 1280 * 65536]);
    }
  }
});

test('radio muxes stereo AAC at its original 22050 Hz without a video track', async () => {
  const rate = 22050, samples = Math.round(96 * 60 / 95 * rate);
  const frames = Math.ceil((samples + 2112) / 1024);
  const audio = packets(frames, 0x61), priming = frames * 1024 - samples;
  const blob = mux.mp4({ seconds: samples / rate, rate, bitrate: 96000, audio, priming });
  assert.equal(blob.type, 'audio/mp4');
  const file = Buffer.from(await blob.arrayBuffer());
  assert.equal(child(file, 'ftyp').toString('ascii', 0, 4), 'M4A ');
  const movie = child(file, 'moov');
  assert.equal(boxes(movie).filter(box => box.type === 'trak').length, 1);
  const track = child(movie, 'trak');
  assert.equal(child(track, 'mdia', 'hdlr').toString('ascii', 8, 12), 'soun');
  assert.deepEqual(u32s(child(track, 'mdia', 'mdhd')).slice(3, 5), [rate, samples + priming]);
  assert.deepEqual(u32s(child(track, 'edts', 'elst')), [0, 1, Math.round(90000 * samples / rate), priming, 65536]);
  const table = child(track, 'mdia', 'minf', 'stbl');
  assert.ok(child(table, 'stsd').includes(Buffer.from([5, 2, 0x13, 0x90])));
  assert.deepEqual(u32s(child(table, 'stts')), [0, 1, frames, 1024]);
  const offsets = u32s(child(table, 'stco')).slice(2);
  assert.equal(offsets.length, frames);
  offsets.forEach((start, i) => assert.deepEqual(file.subarray(start, start + 3), Buffer.from(audio[i].data)));
});

test('out-of-order H.264 frames map to their original presentation slots', async () => {
  const video = packets(4, 5);
  [video[1], video[2]] = [video[2], video[1]];
  const file = Buffer.from(await mux.mp4({ ...base, seconds: 4 / 30, video, audio: packets(8, 2) }).arrayBuffer());
  const track = child(file, 'moov', 'trak');
  const times = u32s(child(track, 'mdia', 'minf', 'stbl', 'ctts')).slice(2);
  const shift = child(track, 'edts', 'elst').readUInt32BE(12);
  for (const [i, v] of video.entries()) {
    assert.equal(i * 3000 + times[2 * i + 1] - shift, v.frame * 3000);
  }
  assert.throws(() => mux.mp4({ ...base, video, audio: [], config: null }), /H.264/);
});

function elements(data) {
  let pos = 0;
  const read = isSize => {
    const width = Math.clz32(data[pos]) - 23;
    assert.ok(width >= 1 && width <= 5);
    const n = data.readUIntBE(pos, width);
    pos += width;
    return isSize ? n - 2 ** (7 * width) : n;
  };
  const out = [];
  while (pos < data.length) {
    const start = pos, id = read(false), n = read(true);
    assert.ok(pos + n <= data.length);
    out.push({ id, start, data: data.subarray(pos, pos + n) });
    pos += n;
  }
  return out;
}
const tag = (data, id) => elements(data).find(e => e.id === id).data;

test('WebM cues resolve to clusters, timestamps increase and Opus padding is discarded', async () => {
  const video = packets(90, 0x76);
  // Cross two variable-length EBML boundaries.
  video[0].data = new Uint8Array(127 - 4);
  video[61].data = new Uint8Array(16383 - 4);
  const audio = packets(151, 0x61);
  const opus = Buffer.from('4f707573486561640102380180bb0000000000', 'hex');
  const webm = mux.webm({ ...shape, video, audio, codec: 'vp09.00.31.08', opus });
  assert.equal(webm.type, 'video/webm');
  const segment = tag(Buffer.from(await webm.arrayBuffer()), 0x18538067);
  assert.equal(tag(tag(segment, 0x1549a966), 0x4489).readDoubleBE(), 3000);
  const entries = elements(tag(segment, 0x1654ae6b));
  assert.equal(tag(entries[0].data, 0x86).toString(), 'V_VP9');
  assert.equal(tag(entries[1].data, 0x86).toString(), 'A_OPUS');
  assert.deepEqual(tag(entries[1].data, 0x63a2), opus);
  const clusters = elements(segment).filter(e => e.id === 0x1f43b675);
  const cues = elements(tag(segment, 0x1c53bb6b));
  assert.equal(clusters.length, 2);
  assert.equal(cues.length, 2);
  let timestamp = -1, discarded = 0;
  const counts = [0, 0, 0];
  for (const [i, cluster] of clusters.entries()) {
    const target = tag(cues[i].data, 0xb7);
    assert.equal(tag(target, 0xf1).readUInt32BE(), cluster.start);
    const stamp = tag(cluster.data, 0xe7);
    const start = stamp.readUIntBE(0, stamp.length);
    for (const frame of elements(cluster.data).slice(1)) {
      const block = frame.id === 0xa3 ? frame.data : tag(frame.data, 0xa1);
      const track = block[0] & 127;
      const t = start + block.readInt16BE(1);
      assert.ok(t >= timestamp);
      assert.equal(t, track === 1 ? Math.round(counts[1] * 1000 / 30) : counts[2] * 20);
      timestamp = t;
      counts[track]++;
      if (frame.id === 0xa0) discarded += tag(frame.data, 0x75a2).readInt32BE();
    }
  }
  assert.deepEqual(counts, [0, 90, 151]);
  assert.equal(discarded, 13500000);
});

test('capability detection needs both codecs and a cancelled render never draws', async () => {
  const context = { DOMException, VideoFrame: class {}, AudioData: class {} };
  runInNewContext(readFileSync(require.resolve('../src/film.js'), 'utf8'), context);
  const film = context.OrbitaFilm;
  assert.equal(await film.support(), null);
  const encoder = allowed => ({ isConfigSupported: async c => ({ supported: allowed.includes(c.codec) }) });
  context.VideoEncoder = encoder(['avc1.64001f', 'vp8']);
  context.AudioEncoder = encoder([]);
  assert.equal(await film.support(), null);
  context.AudioEncoder = encoder(['opus']);
  assert.equal((await film.support()).ext, 'webm');
  context.AudioEncoder = encoder(['opus', 'mp4a.40.2']);
  assert.equal((await film.support()).ext, 'mp4');
  context.AudioEncoder = { isConfigSupported: async c => ({ supported: c.sampleRate === 48000 }) };
  assert.equal((await film.support()).audio.sampleRate, 48000);
  const input = { canvas: shape, seconds: 15, wav: new Blob([]), draw: () => assert.fail('Unexpected frame') };
  await assert.rejects(film.render({ ...input, signal: AbortSignal.abort() }), { name: 'AbortError' });
  await assert.rejects(film.render(input), /формат звука/);
  await assert.rejects(film.render({ ...input, seconds: 60 }), /формат звука/);
  await assert.rejects(film.render({ ...input, seconds: 61 }), /длительность видео/);
});
