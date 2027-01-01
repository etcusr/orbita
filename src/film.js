/* Offline WebCodecs renderer. Every picture and both audio channels are
   positioned on the composition timeline, independent of screen refresh. */
(function (root) {
  'use strict';
  const us = seconds => Math.round(seconds * 1000000);
  const AAC_DELAY = 2112;
  const types = [
    { ext: 'mp4', video: ['avc1.64001f', 'avc1.4d001f', 'avc1.42001f'], audio: 'mp4a.40.2', rate: 44100 },
    { ext: 'webm', video: ['vp09.00.31.08', 'vp8'], audio: 'opus', rate: 48000 }
  ];

  async function available(Encoder, config) {
    try {
      return (await Encoder.isConfigSupported(config)).supported;
    } catch {
      return false;
    }
  }

  async function support(width = 1280, height = 720, fps = 30) {
    if (!root.VideoFrame || !root.AudioData || !root.VideoEncoder || !root.AudioEncoder) return null;
    for (const type of types) {
      const mp4 = type.ext === 'mp4';
      const audio = { codec: type.audio, sampleRate: type.rate, numberOfChannels: 2, bitrate: 192000 };
      if (mp4) audio.aac = { format: 'aac' };
      else audio.opus = { format: 'opus', frameDuration: 20000 };
      if (!await available(root.AudioEncoder, audio)) {
        if (!mp4) continue;
        audio.sampleRate = 48000;
        if (!await available(root.AudioEncoder, audio)) continue;
      }
      for (const hardwareAcceleration of ['prefer-hardware', 'no-preference']) {
        for (const codec of type.video) {
          const video = { codec, width, height, framerate: fps, bitrate: 8000000,
            latencyMode: 'quality', hardwareAcceleration };
          if (mp4) video.avc = { format: 'avc' };
          if (await available(root.VideoEncoder, video)) return { ext: type.ext, audio, video };
        }
      }
    }
    return null;
  }

  function check(signal) {
    if (signal?.aborted) throw new DOMException('Экспорт отменён', 'AbortError');
  }

  // Bounded backpressure on both encoders. Early implementations do not
  // always fire dequeue, so periodically check their queue as well.
  function drain(encoder, signal) {
    return new Promise(resolve => {
      const timer = setTimeout(finish, 50);
      encoder.addEventListener('dequeue', finish);
      signal?.addEventListener('abort', finish);
      function finish() {
        clearTimeout(timer);
        encoder.removeEventListener('dequeue', finish);
        signal?.removeEventListener('abort', finish);
        resolve();
      }
    });
  }

  async function encode(Encoder, config, count, makeFrame, signal, progress) {
    const video = !!config.width;
    const packets = [];
    let failure, description;
    const encoder = new Encoder({
      output(chunk, metadata) {
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        packets.push({ data, key: chunk.type === 'key', time: chunk.timestamp });
        const desc = metadata?.decoderConfig?.description;
        if (desc && !description) description = new Uint8Array(desc).slice();
      },
      error(err) { failure = err; }
    });
    function close() {
      if (encoder.state !== 'closed') encoder.close();
    }
    function validate() {
      check(signal);
      if (failure) throw failure;
    }
    signal?.addEventListener('abort', close);
    let timer;
    try {
      validate();
      encoder.configure(config);
      let nextPaint = performance.now() + 14;
      for (let i = 0; i < count; i++) {
        validate();
        const cutoff = performance.now() + 15000;
        while (encoder.encodeQueueSize >= (video ? 5 : 32)) {
          await drain(encoder, signal);
          validate();
          if (performance.now() > cutoff) throw new Error('Кодировщик не отвечает');
        }
        const frame = makeFrame(i);
        try {
          validate();
          if (video) encoder.encode(frame, { keyFrame: i % (config.framerate * 2) === 0 });
          else encoder.encode(frame);
        } finally {
          frame.close();
        }
        if (video || i % 16 === 0) progress((i + 1) / count);
        if (performance.now() >= nextPaint && !root.document?.hidden) {
          await new Promise(resolve => setTimeout(resolve, 0));
          nextPaint = performance.now() + 14;
        }
      }
      validate();
      await Promise.race([encoder.flush(), new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('Кодировщик не завершил запись')), 20000);
      })]);
      validate();
      return { packets, description };
    } catch (error) {
      validate();
      throw error;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', close);
      close();
    }
  }

  async function samples(wav, seconds, rate) {
    const source = await wav.arrayBuffer();
    const view = new DataView(source);
    // The local OrbitaAudio renderer always emits this exact PCM16 header.
    const size = Math.round(seconds * 44100) * 4;
    if (source.byteLength !== size + 44 || view.getUint32(0) !== 0x52494646 ||
        view.getUint32(8) !== 0x57415645 || view.getUint16(20, true) !== 1 ||
        view.getUint16(22, true) !== 2 || view.getUint32(24, true) !== 44100 ||
        view.getUint16(34, true) !== 16 || view.getUint32(40, true) !== size) {
      throw new Error('Длительность или формат звука не совпадает с видео');
    }
    const input = new Int16Array(source, 44);
    if (rate === 44100) return input;
    // Opus and some AAC profiles use 48 kHz. Index from the original clock.
    const pcm = new Int16Array(2 * Math.round(seconds * rate));
    for (let i = 0; i < pcm.length; i += 2) {
      const x = i * 44100 / (2 * rate), index = Math.floor(x), j = 2 * index, f = x - index;
      for (let c = 0; c < 2; c++) pcm[i + c] = Math.round((1 - f) * input[j + c] + f * (input[j + c + 2] ?? 0));
    }
    return pcm;
  }

  async function soundtrack(wav, seconds, profile, signal, progress) {
    const { audio: config, ext } = profile;
    const rate = config.sampleRate;
    const input = wav instanceof Int16Array ? wav : await samples(wav, seconds, rate);
    check(signal);
    const mp4 = ext === 'mp4';
    const frames = mp4 ? 1024 : 960;
    // Align the end with an AAC packet for AudioToolbox. Trimming a lead-in
    // via the edit list works even in decoders that expose final padding.
    const lead = mp4 ? (frames - (input.length / 2 + AAC_DELAY) % frames) % frames : 0;
    const raw = lead ? new Int16Array(input.length + 2 * lead) : input;
    if (lead) raw.set(input, 2 * lead);
    const count = Math.ceil(raw.length / (2 * frames)) + (mp4 ? 0 : 1);
    const { packets, description } = await encode(root.AudioEncoder, config, count, i => {
      const index = i * frames;
      let data = raw.subarray(2 * index, 2 * (index + frames));
      if (data.length !== 2 * frames) {
        const padded = new Int16Array(2 * frames);
        padded.set(data);
        data = padded;
      }
      return new root.AudioData({ format: 's16', numberOfChannels: 2, sampleRate: rate,
        numberOfFrames: frames, timestamp: us(index / rate), data });
    }, signal, p => progress(.08 * p));

    if (mp4) {
      if (packets.length < count) throw new Error('Неполная звуковая дорожка');
      // When packet timestamps start at zero, AudioToolbox flushes three
      // extra packets (2112 samples of priming). Others commonly add one.
      const extra = (packets.length - count) * frames;
      const delay = Math.round(-packets[0].time * rate / 1e6);
      const priming = lead + Math.min(extra, delay > 0 ? delay : AAC_DELAY);
      const needed = Math.ceil((input.length / 2 + priming) / frames);
      return { audio: packets.slice(0, needed), rate, bitrate: config.bitrate, priming };
    }
    const hasHeader = description?.length >= 19 && String.fromCharCode(...description.subarray(0, 8)) === 'OpusHead';
    const opus = hasHeader ? description :
      Uint8Array.of(79, 112, 117, 115, 72, 101, 97, 100, 1, 2, 56, 1, 128, 187, 0, 0, 0, 0, 0);
    const skip = opus[10] + 256 * opus[11];
    const needed = Math.ceil((raw.length / 2 + skip) / frames);
    if (packets.length < needed) throw new Error('Неполная звуковая дорожка');
    return { audio: packets.slice(0, needed), opus };
  }

  async function render({ canvas, draw, wav, seconds, fps = 30, signal, progress = () => {} }) {
    check(signal);
    const { width, height } = canvas;
    const count = seconds * fps;
    if (!Number.isInteger(count) || count < 1 || seconds > 60 || fps !== 30 || !width || !height) {
      throw new RangeError('Недопустимый размер или длительность видео');
    }
    progress(0);
    const profile = await support(width, height, fps);
    check(signal);
    if (!profile) throw new Error('Браузер не поддерживает запись видео со звуком');
    const sound = await soundtrack(wav, seconds, profile, signal, progress);
    check(signal);
    const { packets: video, description: config } = await encode(root.VideoEncoder, profile.video, count, i => {
      draw(i / fps);
      check(signal);
      const timestamp = us(i / fps);
      return new root.VideoFrame(canvas, { timestamp, duration: us((i + 1) / fps) - timestamp });
    }, signal, p => progress(.08 + .9 * p));
    const seen = new Set();
    for (const v of video) {
      v.frame = Math.round(v.time * fps / 1e6);
      if (v.frame >= 0 && v.frame < count) seen.add(v.frame);
    }
    if (video.length !== count || seen.size !== count || !video[0].key || video[0].frame !== 0) {
      throw new Error('Кодировщик пропустил кадры');
    }
    check(signal);
    const blob = root.OrbitaMux[profile.ext]({ width, height, fps, seconds, video, config,
      codec: profile.video.codec, ...sound });
    progress(1);
    return blob;
  }

  // The listening renderer already has interleaved stereo PCM16. Use
  // its own clock to avoid resampling or running a second audio graph.
  async function radio(bytes, signal) {
    check(signal);
    const sampleRate = 22050;
    const config = { codec: 'mp4a.40.2', sampleRate, numberOfChannels: 2, bitrate: 96000 };
    const pcm = new Int16Array(bytes, 44);
    const seconds = pcm.length / (2 * sampleRate);
    const sound = await soundtrack(pcm, seconds, { audio: config, ext: 'mp4' }, signal, () => {});
    check(signal);
    return root.OrbitaMux.mp4({ ...sound, seconds });
  }

  const api = { support, render, radio };
  if (typeof module !== 'undefined') module.exports = api;
  else root.OrbitaFilm = api;
})(globalThis);
