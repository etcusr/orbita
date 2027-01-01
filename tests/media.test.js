const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { compileFunction } = require('node:vm');
const Score = require('../src/score.js');
const Transport = require('../src/transport.js');

// Load the browser scripts in the same realm as Blob. No DOM, Web Audio,
// replacement mixer or changes to Node's globals are needed for recording().
const browser = { navigator: { userAgent: 'iPhone' } };
for (const file of ['../assets/samples.js', '../src/synth.js', '../src/audio.js', '../src/media.js']) {
  const filename = require.resolve(file);
  const load = compileFunction(readFileSync(filename, 'utf8'),
    ['window', 'navigator', 'OrbitaScore', 'OrbitaTransport', 'OrbitaAudio'], { filename });
  load(browser, browser.navigator, Score, Transport, browser.OrbitaAudio);
}
const { recording } = browser.OrbitaPlayer;
const rate = 22050;
const offset = seconds => Math.round(seconds * rate) * 4;
const note = { time: 0, voice: 0, midi: 60, velocity: .55, pan: -1 };
async function mix(events, seconds = .65, space = 0) {
  const blob = recording(events, seconds, space);
  assert.ok(blob instanceof Blob, 'the media element needs a Blob in the original gesture');
  assert.equal(blob.type, 'audio/wav');
  const wav = Buffer.from(await blob.arrayBuffer());
  return wav.subarray(44);
}

test('recording produces synchronous stereo PCM16 with exact lengths and no Web Audio', async () => {
  assert.equal(browser.OrbitaAudio.supported, false);
  for (const seconds of [0, -1, NaN, Infinity, 300.01]) {
    assert.throws(() => recording([], seconds, 0), RangeError);
  }
  const seconds = .317, bytes = offset(seconds);
  const wav = Buffer.from(await recording([note], seconds, 0).arrayBuffer());
  assert.equal(wav.length, bytes + 44);
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wav.readUInt32LE(4), bytes + 36);
  assert.equal(wav.toString('ascii', 8, 16), 'WAVEfmt ');
  assert.equal(wav.readUInt32LE(16), 16);
  assert.deepEqual([20, 22, 32, 34].map(i => wav.readUInt16LE(i)), [1, 2, 4, 16]);
  assert.equal(wav.readUInt32LE(24), rate);
  assert.equal(wav.readUInt32LE(28), rate * 4);
  assert.equal(wav.toString('ascii', 36, 40), 'data');
  assert.equal(wav.readUInt32LE(40), bytes);
  assert.equal(wav.readUInt32LE(wav.length - 4), 0);
});

test('unsorted events keep their timing, per-note gates, panning and velocity layers', async () => {
  for (const voice of Score.voices.keys()) {
    if (voice !== 8 && voice < 16) continue;
    const early = Object.freeze({ ...note, voice, time: .05, hold: .04 });
    const late = Object.freeze({ ...early, time: .75, pan: 1, velocity: .85 });
    const events = Object.freeze([late, early]);
    const pcm = await mix(events, 1.15);
    assert.deepEqual(await mix([early, late], 1.15), pcm);
    assert.deepEqual(await mix(events, 1.15), pcm);
    assert.ok(pcm.subarray(0, offset(early.time)).every(x => !x));
    for (let i = 0; i < offset(late.time); i += 4) assert.equal(pcm.readInt16LE(i + 2), 0);
    for (let i = offset(.68); i < pcm.length; i += 4) assert.equal(pcm.readInt16LE(i), 0);
    assert.ok(pcm.subarray(0, offset(.25)).some(Boolean));
    assert.ok(pcm.subarray(offset(late.time)).some(Boolean));
  }
  const skipped = [{ ...note, time: -.01 }, { ...note, time: .5 }, { ...note, velocity: 0 }];
  assert.ok((await mix(skipped, .5, 1)).every(x => !x));
});

test('a dense loop reuses the waveform and applies the gate to each strike', async () => {
  // Start with a cropped tail to exercise unsorted events and a later
  // request for a longer piece of the very same waveform.
  const strike = { ...note, voice: 17, hold: .25 };
  const audible = [
    { ...strike, time: 1.18 }, strike, { ...strike, time: .08, hold: .04 },
    { ...strike, time: .19, velocity: .92 }, { ...strike, time: .21, midi: 65 },
    { ...strike, time: .46, velocity: .93, hold: .04 }, { ...strike, time: .53, pan: 1 },
    { ...strike, time: .71, velocity: .95 }
  ];
  const repeated = [ ...audible, ...Array(Score.maxLoopNotes).fill({ ...note, velocity: 0 }) ];
  assert.deepEqual(await mix(repeated, 1.2, .4), await mix(audible, 1.2, .4));
});

test('cached resampling is independent of which part of a recording arrived first', async () => {
  // A sparse track longer than 12 s can share a waveform. Each interval
  // below starts after the previous release, so addition order is immaterial.
  const strikes = [
    { ...note, voice: 17, time: .41, pan: 1, hold: 1.54 },
    { ...note, voice: 17, time: 4, velocity: .73, hold: .25 },
    { ...note, voice: 17, time: 6, pan: .3, hold: .02 },
    { ...note, voice: 17, time: 8, velocity: .82, hold: .95 },
    { ...note, voice: 17, time: 13.99, hold: .52 }
  ];
  const expected = await mix(strikes, 14, .5);
  const croppedFirst = await mix([...strikes].reverse(), 14, .5);
  assert.ok(croppedFirst.equals(expected), 'a cropped note must not trim later attacks');
  assert.ok(expected.subarray(offset(1.02), offset(1.08)).some(Boolean));
  assert.ok(expected.subarray(offset(8.68), offset(8.75)).some(Boolean));
});

// A narrow-band energy measurement on the stable part of the note.
function power(pcm, hz) {
  const w = 2 * Math.cos(2 * Math.PI * hz / rate);
  let u = 0, v = 0;
  for (let i = rate / 10; i < rate / 2; i++) {
    const next = pcm.readInt16LE(i * 4) + w * u - v;
    v = u;
    u = next;
  }
  return u * u + v * v - w * u * v;
}

test('all registered voices have distinct audible attacks and pitched notes stay in tune', async () => {
  const attacks = new Set();
  assert.ok(Score.voices.length >= 16);
  for (const [voice, name] of Score.voices.entries()) {
    const pcm = await mix([{ ...note, voice, midi: voice === 15 ? 38 : 60 }]);
    let energy = 0, peak = 0;
    for (let i = 0; i < pcm.length; i += 4) {
      const sample = pcm.readInt16LE(i);
      energy += sample * sample;
      peak = Math.max(peak, Math.abs(sample));
    }
    const rms = Math.sqrt(energy / (pcm.length / 4)) / 32768;
    assert.ok(rms > .01 && rms < .32 && peak <= 29500, name + ' RMS ' + rms);
    attacks.add(pcm.subarray(0, 4096).toString('base64'));
    if (voice === 15) continue;
    const pitch = midi => power(pcm, 440 * 2 ** ((midi - 69) / 12));
    assert.ok(pitch(60) > 4 * Math.max(pitch(59), pitch(61)), name);
  }
  assert.equal(attacks.size, Score.voices.length);
});

test('the room adds a stereo tail and dense unisons keep headroom through the end fade', async () => {
  const drum = [{ ...note, voice: 15, midi: 37 }];
  const dry = await mix(drum), wet = await mix(drum, .65, 1);
  assert.ok(dry.subarray(offset(.25)).every(x => !x));
  assert.ok(wet.subarray(offset(.25)).some((x, i) => i % 4 >= 2 && x));
  const dense = await mix(Array(32).fill({ ...note, velocity: 1 }), .35, .7);
  let peak = 0;
  for (let i = 0; i < dense.length; i += 2) peak = Math.max(peak, Math.abs(dense.readInt16LE(i)));
  assert.ok(peak > 24000 && peak <= 29500, 'peak ' + peak);
  assert.equal(dense.readUInt32LE(dense.length - 4), 0);
});
