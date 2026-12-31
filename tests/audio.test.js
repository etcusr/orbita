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
for (const path of ['../assets/samples.js', '../src/synth.js', '../src/audio.js']) {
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
  assert.deepEqual(names, ['felt', 'string', 'glass', 'cello', 'marimba', 'flute', 'bass', 'vibraphone', 'epiano', 'clarinet', 'violin', 'kalimba']);
});

test('packed notes are bounded mono PCM16 takes with clean cuts and headroom', () => {
  const maxSeconds = { flute: 2.5, bass: 2.75, vibraphone: 4 };
  for (const { name, pcm, rate, hz } of window.ORBIT_SAMPLES) {
    const bytes = Buffer.from(pcm, 'base64');
    const frames = bytes.length / 2;
    assert.equal(rate, 48000, name);
    assert.ok(Number.isFinite(hz) && hz > 0, name + ' frequency');
    const limit = rate * (maxSeconds[name] ?? 4.2);
    assert.ok(Number.isInteger(frames) && frames >= rate && frames <= limit, name + ' duration');
    assert.equal(bytes.readInt16LE(0), 0, name + ' first sample');
    assert.equal(bytes.readInt16LE(bytes.length - 2), 0, name + ' last sample');
    let peak = 0, jump = 0, tail = 0, previous = 0, flat = 0;
    const edge = rate / 100; // Check the 10 ms around each cut, including the first attack.
    for (let i = 0; i < frames; i++) {
      const sample = bytes.readInt16LE(i * 2);
      peak = Math.max(peak, Math.abs(sample));
      if (i < edge) jump = Math.max(jump, Math.abs(sample - previous));
      if (i >= frames - edge) tail = Math.max(tail, Math.abs(sample));
      // Peak normalization alone can conceal a clipped source's flat tops.
      flat = Math.abs(sample) > 20000 && sample === previous ? flat + 1 : 0;
      if (flat >= 3) assert.fail(name + ' flat peak at frame ' + i);
      previous = sample;
    }
    assert.ok(peak >= 24000 && peak <= 31000, name + ' peak ' + peak);
    assert.ok(jump < 3200, name + ' attack discontinuity ' + jump);
    assert.ok(tail < 256, name + ' tail peak ' + tail);
  }
});

test('middle C stays in tune and at the calibrated level for each voice', async () => {
  // Use a quiet, hard-right note so the WAV peak limiter cannot hide a gain change.
  // Reference RMS in dBFS over the first 420 ms, before the export fade.
  const targets = [-18, -20, -21, -24, -18, -23, -21, -21, -20, -23, -25, -20];
  const hz = 440 * 2 ** ((60 - 69) / 12);
  for (const [voice, { name }] of window.ORBIT_SAMPLES.entries()) {
    const pcm = await render([{ ...note, voice, time: 0, velocity: .32 }], 1);
    let energy = 0, peak = 0;
    const frames = Math.round(.42 * rate);
    for (let i = 0; i < rate; i++) {
      const sample = pcm.readInt16LE(46 + i * 4);
      peak = Math.max(peak, Math.abs(sample));
      if (i < frames) energy += sample * sample;
    }
    const db = 10 * Math.log10(energy / frames / 32768 ** 2);
    assert.ok(peak < 26000, name + ' unexpectedly loud peak ' + peak);
    assert.ok(Math.abs(db - targets[voice]) < 3, name + ' RMS ' + db.toFixed(1) + ' dBFS');
    // At middle C the analysis window can also distinguish a quarter of a semitone.
    const nearby = Math.max(power(pcm, hz * 2 ** (1 / 48)), power(pcm, hz * 2 ** (-1 / 48)));
    assert.ok(power(pcm, hz) > 4 * nearby, name + ' pitch');
  }
});

test('each sampled instrument stays in tune across the playable registers', async () => {
  for (const voice of window.ORBIT_SAMPLES.keys()) {
    for (const midi of [36, 60, 83]) {
      const pcm = await render([{ ...note, voice, midi, time: 0 }], 1);
      let peak = 0;
      for (let i = 46; i < pcm.length; i += 4) peak = Math.max(peak, Math.abs(pcm.readInt16LE(i)));
      assert.ok(peak > 0 && peak <= 29163, 'voice ' + voice + ', MIDI ' + midi + ', peak ' + peak);
      const hz = 440 * 2 ** ((midi - 69) / 12);
      const neighbor = Math.max(power(pcm, hz * 2 ** (1 / 12)), power(pcm, hz * 2 ** (-1 / 12)));
      assert.ok(power(pcm, hz) > neighbor * 10, 'voice ' + voice + ', MIDI ' + midi);
    }
  }
});

test('synth, bass and pulse stay pitched, eight percussion sounds are distinct and reproducible',async()=>{
  for (const voice of [12,13,14]) for (const midi of [43,60,76]) {
    const pcm=await render([{ ...note,voice,midi,time:0 }],1.4);
    const hz=440*2**((midi-69)/12);
    const main=power(pcm,hz);
    for(const neighbor of [-1,1]) assert.ok(main>3*power(pcm,hz*2**(neighbor/12)));
  }
  const sounds=new Set();
  for (const midi of [36,38,42,46,37,39,45,51]) {
    const hit=[{...note,voice:15,midi,time:0}];
    const pcm=await render(hit,1);
    assert.deepEqual(await render(hit,1),pcm);
    assert.ok(pcm.subarray(44).some(Boolean));
    sounds.add(pcm.subarray(44,1500).toString('base64'));
  }
  assert.equal(sounds.size,8);
  for(let i=0;i<20;i++) {
    const bins=window.OrbitaAudio.envelope(i);
    assert.equal(bins.length,44);
    assert.ok(bins.every(x=>Number.isFinite(x)&&x>=0&&x<=1));
  }
});

test('key-up shortens only the held note, without clipping its attack',async()=>{
  for (const voice of [0,8,9,10,12,13,14,15,16,17,18,19]) {
    const start={...note,time:0,velocity:.2,midi:voice===15?51:60,voice};
    const full=await render([start],2);
    const short=await render([{...start,hold:.11}],2);
    assert.deepEqual(full.subarray(44,44+rate*.4),short.subarray(44,44+rate*.4));
    const at=44+Math.round(.5*rate)*4;
    assert.ok(full.subarray(at).some(Boolean));
    assert.ok(short.subarray(44+Math.round(rate*1.14)*4).every(x=>!x));
    assert.notDeepEqual(full.subarray(at),short.subarray(at));
  }
});

test('brass, reed, plucked string and celesta are tuned, balanced and deterministic', async () => {
  const targets=[-22.7,-23.4,-19.2,-20.4];
  for (const voice of [16,17,18,19]) {
    const soft=window.OrbitaSynth.oscillator(voice,60);
    assert.deepEqual(window.OrbitaSynth.oscillator(voice,60).data,soft.data);
    assert.notDeepEqual(window.OrbitaSynth.oscillator(voice,60,true).data,soft.data);
    for (const midi of [36,47,60,67,76,83]) {
      const events=[{ ...note,voice,midi,time:0,velocity:.32 }];
      const pcm=await render(events,1);
      const hz=440*2**((midi-69)/12);
      const neighbor=Math.max(...[-1,1].map(n=>power(pcm,hz*2**(n/12))));
      assert.ok(power(pcm,hz)>4*neighbor, 'voice '+voice+' MIDI '+midi+' pitch');
      let sum=0;
      const n=Math.round(.42*rate);
      for(let i=0;i<n;i++) sum+=pcm.readInt16LE(46+4*i)**2;
      const db=10*Math.log10(sum/n/32768**2);
      assert.ok(db>-35 && db<-13, 'voice '+voice+' MIDI '+midi+' RMS '+db);
      if(midi===60) assert.ok(Math.abs(db-targets[voice-16])<1.6);
    }
    const a={ ...note,voice,midi:60,time:0,velocity:.35,hold:.15 };
    const b={ ...a,time:1,velocity:.8 };
    // Two velocities on the same key must select the same attacks even
    // when the other layer is already present in the offline stem cache.
    const normalize=async events=>(await render(events,3)).subarray(44+4*rate,44+5*rate);
    assert.deepEqual(await normalize([a,b]),await normalize([b]));
  }
});
