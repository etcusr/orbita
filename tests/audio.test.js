const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');

// Preserve the real sample bank, pitch/voice mixer and WAV encoder. This
// in-memory sink taps the stereo data before Web Audio's native effects.
class DrySink {
  constructor(channels, length, sampleRate) {
    Object.assign(this, { length, sampleRate });
  }

  createBuffer(count, length, sampleRate) {
    const data = Array.from({ length: count }, () => new Float32Array(length));
    return {
      length, sampleRate, duration: length / sampleRate,
      getChannelData: ch => data[ch],
      copyToChannel: (samples, ch) => data[ch].set(samples)
    };
  }

  createBufferSource() {
    const source = { connect() {}, start: () => { this.result = source.buffer; } };
    return source;
  }

  startRendering() { return this.result; }
}
for (const type of ['DynamicsCompressor', 'WaveShaper', 'Gain', 'BiquadFilter', 'Convolver']) {
  DrySink.prototype['create' + type] = () => ({
    threshold: {}, knee: {}, ratio: {}, attack: {}, release: {}, gain: {}, frequency: {}, Q: {},
    connect: next => next
  });
}
const window = {};
const globals = { window, OfflineAudioContext: DrySink, Blob, Math, atob, setTimeout, performance };
for (const path of ['../assets/samples.js', '../src/audio.js']) {
  runInNewContext(readFileSync(require.resolve(path), 'utf8'), globals);
}
const engine = new window.OrbitaAudio();
const rate = 44100;
const render = async (events, seconds) => {
  const blob = await engine.render(events, seconds, 0);
  assert.equal(blob.type, 'audio/wav');
  return Buffer.from(await blob.arrayBuffer());
};
const note = { voice: 0, time: .25, midi: 60, velocity: 1, pan: 1 };

test('WAV has exact duration, stereo PCM16 frames, headroom and an end fade', async () => {
  const duration = 1.125;
  const bytes = await render([note], duration);
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
  assert.equal(bytes.readUInt32LE(4), bytes.length - 8);
  assert.equal(bytes.toString('ascii', 8, 16), 'WAVEfmt ');
  assert.equal(bytes.readUInt32LE(16), 16);
  assert.equal(bytes.readUInt16LE(20), 1);
  assert.equal(bytes.readUInt16LE(22), 2);
  assert.equal(bytes.readUInt32LE(24), rate);
  assert.equal(bytes.readUInt32LE(28), rate * 4);
  assert.equal(bytes.readUInt16LE(32), 4);
  assert.equal(bytes.readUInt16LE(34), 16);
  assert.equal(bytes.toString('ascii', 36, 40), 'data');
  assert.equal(bytes.readUInt32LE(40), bytes.length - 44);
  assert.equal(bytes.length, 44 + Math.round(rate * duration) * 4);
  assert.ok(bytes.subarray(44, 44 + rate).every(x => x === 0));
  let peak = 0;
  for (let i = 44; i < bytes.length; i += 4) {
    assert.equal(bytes.readInt16LE(i), 0);
    peak = Math.max(peak, Math.abs(bytes.readInt16LE(i + 2)));
  }
  assert.ok(peak >= 10000 && peak <= 29163);
  assert.equal(bytes.readUInt32LE(bytes.length - 4), 0);
});

test('out-of-range and zero-velocity notes are silent, and invalid lengths fail', async () => {
  const events = [{ ...note, time: -.01 }, { ...note, velocity: 0 }, { ...note, time: .5 }];
  assert.ok((await render(events, .5)).subarray(44).every(v => v === 0));
  await assert.rejects(engine.render([], 0), { name: 'RangeError' });
});

test('rendering leaves the timeline intact and ignores the monitor volume', async () => {
  const events = Object.freeze([Object.freeze(note), Object.freeze({ ...note, time: 0, voice: 2, pan: -.3 })]);
  engine.volume(0);
  const a = await render(events, 1);
  engine.volume(1);
  assert.deepEqual(await render([...events].reverse(), 1), a);
});

// Goertzel power on an early stable stretch of the transposed sample.
function power(pcm, hz) {
  const w = 2 * Math.cos(2 * Math.PI * hz / rate);
  let u = 0, v = 0;
  for (let i = .1 * rate; i < .5 * rate; i++) {
    const sample = pcm.readInt16LE(46 + i * 4);
    const next = sample + w * u - v;
    v = u;
    u = next;
  }
  return u * u + v * v - w * u * v;
}

test('voice numbers in saved scores keep their sample assignments', () => {
  const names = Array.from(window.ORBIT_SAMPLES, take => take.name);
  assert.deepEqual(names, ['felt', 'string', 'glass', 'cello', 'marimba']);
});

test('each sampled instrument stays in tune across the playable registers', async () => {
  for (const voice of window.ORBIT_SAMPLES.keys()) {
    for (const midi of [36, 60, 83]) {
      const pcm = await render([{ ...note, voice, midi, time: 0 }], 1);
      const hz = 440 * 2 ** ((midi - 69) / 12);
      const neighbor = Math.max(power(pcm, hz * 2 ** (1 / 12)), power(pcm, hz * 2 ** (-1 / 12)));
      assert.ok(power(pcm, hz) > neighbor * 10, 'voice ' + voice + ', MIDI ' + midi);
    }
  }
});
