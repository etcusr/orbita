/* Orbita • The live instrument and the offline renderer share one signal path. */
(() => {
  'use strict';

  const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
  const EXPORT_RATE = 44100;
  const MAX_VOICES = 56;
  // Seconds of attack to retain when pitching down, and early RMS level.
  const voicing = [
    { onset: .006, level: .156 }, // felt piano
    { onset: .012, level: .146, softenAbove: 54 }, // harp
    { onset: .021, level: .113 }, // glass
    { onset: .014, level: .085, softenAbove: 59 }, // cello
    { onset: .008, level: .153, softenAbove: 62 }, // marimba
    { onset: .016, level: .083, softenAbove: 64 }, // flute
    { onset: .008, level: .142, softenAbove: 52 }, // upright bass, pizzicato
    { onset: .010, level: .109, softenAbove: 64 }, // vibraphone
    { onset: .010, level: .128, softenAbove: 64 }, // electric piano
    { onset: .016, level: .093, softenAbove: 60 }, // clarinet
    { onset: .014, level: .076, softenAbove: 59 }, // violin
    { onset: .012, level: .127, softenAbove: 58 }, // kalimba
    { softenAbove: 67 }, {}, { softenAbove: 65 }, {}
  ];
  const takes = [];
  const anchors = new Map();
  const halls = new Map();
  const waves = new Map();
  const electronic=voice=>voice>=12;

  function synth(ctx,voice,midi) {
    const key=window.OrbitaSynth.zone(voice,midi);
    const id=voice+'/'+key;
    if (anchors.has(id)) return anchors.get(id);
    const {data,rate,hz}=window.OrbitaSynth.oscillator(voice,key);
    const buffer=ctx.createBuffer(1,data.length,rate);
    buffer.copyToChannel(data,0);
    const result={buffer,hz,trim:[.88,.75,.86,1][voice-12]};
    anchors.set(id,result);
    return result;
  }

  function take(index) {
    if (!takes[index]) {
      const { pcm, rate, hz } = window.ORBIT_SAMPLES[index];
      const bytes = atob(pcm);
      const data = new Float32Array(bytes.length / 2);
      for (let i = 0; i < data.length; i++) {
        const word = bytes.charCodeAt(2 * i) | bytes.charCodeAt(2 * i + 1) << 8;
        data[i] = (word << 16 >> 16) / 32768;
      }
      takes[index] = { data, rate, hz };
    }
    return takes[index];
  }

  // Octave anchors keep a low glass note from taking half a second to speak
  // and a high harp pluck from disappearing instantly. Each crossfade shifts
  // by a whole number of periods so the fundamental stays in phase.
  function transpose({ data, hz, rate }, factor, onset) {
    if (factor === 1) return data;
    // A triangular low-pass before decimation tames folded high partials.
    if (factor > 1) {
      const width = Math.round(factor * 1.8);
      for (let pass = 0; pass < 2; pass++) {
        const filtered = new Float32Array(data.length);
        let sum = 0;
        for (let i = 0; i < data.length; i++) {
          sum += data[i] - (i < width ? 0 : data[i - width]);
          filtered[i] = sum / width;
        }
        data = filtered;
      }
    }
    const period = rate / hz;
    const hop = Math.round(rate * (factor > 1 ? .018 : .056));
    const shift = center => {
      const frame = factor > 1 ? Math.max(0, center - hop) : Math.max(onset * rate, center);
      return period * Math.round(frame * (1 - factor) / period);
    };
    const read = i => {
      if (i < 0 || i >= data.length - 1) return 0;
      const j = Math.floor(i);
      return data[j] + (i - j) * (data[j + 1] - data[j]);
    };
    const mix = new Float32Array(hop);
    for (let j = 0; j < hop; j++) mix[j] = .5 - .5 * Math.cos(Math.PI * j / hop);
    const out = new Float32Array(data.length);
    for (let start = 0; start < out.length; start += hop) {
      const a = shift(start), b = shift(start + hop);
      for (let j = 0; j < hop && j + start < out.length; j++) {
        const i = start + j;
        const x = read(i * factor + a), y = read(i * factor + b);
        out[i] = (x + (y - x) * mix[j]) * Math.min(1, i / (.004 * rate), (out.length - 1 - i) / (.06 * rate));
      }
    }
    return out;
  }

  function anchor(ctx, voice, octave) {
    const key = voice + '/' + octave;
    if (anchors.has(key)) return anchors.get(key);
    const source = take(voice);
    const factor = 2 ** octave;
    const data = transpose(source, factor, voicing[voice].onset);
    const buffer = ctx.createBuffer(1, data.length, source.rate);
    buffer.copyToChannel(data, 0);
    // Measure the first part of the decay to balance each instrument.
    const n = Math.round(.42 * source.rate);
    let sum = 0;
    for (let i = 0; i < n; i++) sum += data[i] * data[i];
    const trim = voicing[voice].level / Math.max(.12, Math.sqrt(sum / n));
    const result = { buffer, trim, hz: source.hz * factor };
    anchors.set(key, result);
    return result;
  }

  // A single room at every device rate. Resampling the seed response keeps
  // its resonances and stereo character intact between playback and export.
  function impulse(ctx, rate = ctx.sampleRate) {
    if (halls.has(rate)) return halls.get(rate);
    const buffer = ctx.createBuffer(2, Math.ceil(rate * 3.2), rate);
    let seed = 39245;
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      if (rate !== EXPORT_RATE) {
        const base = impulse(ctx, EXPORT_RATE).getChannelData(ch);
        const step = EXPORT_RATE / rate;
        // A convolver integrates the impulse, so preserve its area.
        interpolate(data, base, step, step);
        continue;
      }
      const reflections = ch ? [.022, .035, .043, .066, .071] : [.018, .029, .046, .059, .076];
      for (let i = 0; i < reflections.length; i++) {
        data[Math.round(reflections[i] * rate)] = [.16, -.13, .12, .09, -.07][i];
      }
      for (let i = Math.floor(rate * .038); i < data.length; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const t = i / rate - .038;
        const noise = seed / 2147483648 - 1;
        data[i] += noise * Math.min(1, t / .07) * Math.exp(-2.28 * t) * (4 / Math.sqrt(rate));
      }
    }
    halls.set(rate, buffer);
    return buffer;
  }

  // Separate the volume control from the instrument. Muting the speakers
  // must not mute a bounce, nor should it change compression.
  function output(ctx, volume) {
    const dynamics = ctx.createDynamicsCompressor();
    dynamics.threshold.value = -12;
    dynamics.knee.value = 9;
    dynamics.ratio.value = 5;
    dynamics.attack.value = .004;
    dynamics.release.value = .24;
    const ceiling = ctx.createWaveShaper();
    const curve = new Float32Array(4097);
    for (let i = 0; i < curve.length; i++) {
      const x = i / 2048 - 1;
      curve[i] = x / Math.pow(1 + x ** 6, 1 / 6);
    }
    ceiling.curve = curve;
    const master = ctx.createGain();
    master.gain.value = volume;
    dynamics.connect(ceiling).connect(master).connect(ctx.destination);
    return { input: dynamics, volume: master.gain };
  }

  function instrument(ctx, target, space) {
    const input = ctx.createBiquadFilter();
    input.type = 'highpass';
    input.frequency.value = 28;
    input.Q.value = -3;
    const send = ctx.createBiquadFilter();
    send.channelCount = 1;
    send.channelCountMode = 'explicit';
    send.type = 'highpass';
    send.frequency.value = 125;
    send.Q.value = -3;
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 5200;
    tone.Q.value = -3;
    const hall = ctx.createConvolver();
    hall.normalize = false;
    hall.buffer = impulse(ctx);
    const dry = ctx.createGain(), wet = ctx.createGain(), gate = ctx.createGain();
    input.connect(dry).connect(gate);
    input.connect(send).connect(tone).connect(hall).connect(wet).connect(gate);
    gate.connect(target);
    function ambience(value, immediate = false) {
      const direct = 1 - .3 * value ** 2, reflected = 1.22 * value;
      if (immediate) {
        dry.gain.value = direct;
        wet.gain.value = reflected;
      } else {
        dry.gain.setTargetAtTime(direct, ctx.currentTime, .018);
        wet.gain.setTargetAtTime(reflected, ctx.currentTime, .018);
      }
    }
    ambience(space, true);
    return { input, ambience, gate, notes: new Set(), pending: new Set() };
  }

  function release(note, at) {
    if (at >= note.cutoff) return;
    note.cutoff = at;
    if (note.start >= at) {
      note.source.stop(at);
    } else {
      note.level.gain.cancelScheduledValues?.(at);
      note.level.gain.setTargetAtTime(0, at, .006);
      note.source.stop(Math.min(at + .032, note.end));
    }
  }

  function parameters(ctx, event) {
    const { midi, voice, velocity = 1, pan = 0 } = event;
    const pitch = 440 * 2 ** ((clamp(midi, 24, 96) - 69) / 12);
    const sample = electronic(voice) ? synth(ctx,voice,clamp(midi,24,96)) :
      anchor(ctx, voice, Math.round(Math.log2(pitch / take(voice).hz)));
    const speed = voice===15?1:pitch / sample.hz;
    const tilt = voice===15?0:clamp(60 - midi, -24, 22) / 48;
    // Keep bright partials from dominating when a low take is pitched up.
    const { softenAbove } = voicing[voice];
    const treble = softenAbove === undefined ? 0 : clamp((midi - softenAbove) / 42, 0, .54);
    const gain = sample.trim * clamp(velocity) * 2 ** (tilt - treble);
    return { buffer: sample.buffer, speed, gain, pan: clamp(pan, -1, 1) };
  }
  // The key-up time is in seconds at the current tempo. Let each instrument
  // ring out briefly after key-up, just as a damper lands on a string.
  function envelope(event) {
    const hold=Number.isFinite(event.hold)&&event.hold>0 ? event.hold : Infinity;
    const release=event.voice===12?.145:[3,5,9,10].includes(event.voice)?.056:
      [13,14,15].includes(event.voice)?.019:.045;
    return {hold,release};
  }

  function admit(notes, note, steal) {
    if (notes.size >= MAX_VOICES) {
      const oldest = notes.values().next().value;
      steal(oldest, note.start);
      notes.delete(oldest);
    }
    notes.add(note);
  }

  function trigger(ctx, bus, event, at) {
    if (event.velocity <= 0 || !Number.isFinite(event.midi)) return;
    const { buffer, speed, gain, pan } = parameters(ctx, event);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = speed;
    const level = ctx.createGain();
    level.gain.value = gain;
    const stereo = ctx.createStereoPanner();
    stereo.pan.value = pan;
    source.connect(level).connect(stereo).connect(bus.input);

    const start = Math.max(at, ctx.currentTime);
    const note = { source, level, start, end: start + buffer.duration / speed, cutoff: Infinity };
    admit(bus.notes, note, release);
    // A stolen voice can still be waiting for its scheduled release. Keep
    // it cancellable when the timeline is edited before that moment.
    bus.pending.add(note);
    source.onended = () => {
      bus.notes.delete(note);
      bus.pending.delete(note);
    };
    source.start(start);
    const shape=envelope(event);
    if (start+shape.hold<note.end) {
      level.gain.setTargetAtTime(0,start+shape.hold,shape.release);
      note.end=Math.min(note.end,start+shape.hold+shape.release*7);
      source.stop(note.end);
    }
    // A live strike can replace an onset still inside the transport lookahead.
    // Keep unrelated notes and their reverb tails untouched.
    return () => {
      if (!bus.pending.has(note) || ctx.currentTime > start) return;
      release(note,ctx.currentTime);
      bus.notes.delete(note);
      bus.pending.delete(note);
    };
  }

  function interpolate(out, data, step, gain = 1) {
    const length = Math.min(out.length, Math.floor((data.length - 1) / step));
    for (let i = 0; i < length; i++) {
      const x = step * i, j = Math.floor(x);
      out[i] = gain * (data[j] + (x - j) * (data[j + 1] - data[j]));
    }
  }

  // Scheduling thousands of native sources up front makes some browsers
  // revisit the whole graph on each quantum. Bake each distinct key once,
  // then feed a stereo submix into the same filters, space and dynamics.
  function resample({ buffer, speed }, rate) {
    const data = buffer.getChannelData(0);
    const step = speed * buffer.sampleRate / rate;
    const out = new Float32Array(Math.ceil(data.length / step));
    interpolate(out, data, step);
    return out;
  }

  // Keep the planetarium responsive while mixing and encoding long clips.
  // Background tabs can throttle timers heavily and have no frames to paint.
  function paintBreaks() {
    let deadline = performance.now() + 10;
    return async () => {
      if (performance.now() < deadline || globalThis.document?.hidden) return;
      await new Promise(resolve => setTimeout(resolve, 0));
      deadline = performance.now() + 10;
    };
  }

  async function mixdown(ctx, bus, events) {
    const paint = paintBreaks();
    const rate = ctx.sampleRate, stems = new Map(), notes = [];
    const stereo = ctx.createBuffer(2, ctx.length, rate);
    const l = stereo.getChannelData(0), r = stereo.getChannelData(1);
    for (const event of events) {
      if (event.velocity <= 0 || !Number.isFinite(event.midi)) continue;
      const start = Math.round(rate * event.time);
      const params = parameters(ctx, event);
      const key = event.voice + '/' + event.midi;
      if (!stems.has(key)) {
        stems.set(key, resample(params, rate));
        await paint();
      }
      const data = stems.get(key);
      const {hold,release}=envelope(event);
      const damp=start+Math.round(hold*rate);
      const end = Math.min(ctx.length, start + data.length, damp+Math.round(7*release*rate));
      const angle = (params.pan + 1) * Math.PI / 4;
      const note = { data, start, end, damp, decay:Math.exp(-1/(release*rate)), stop:end,
        l: params.gain * Math.cos(angle), r: params.gain * Math.sin(angle) };
      for (const n of bus.notes) if (n.end <= start) bus.notes.delete(n);
      admit(bus.notes, note, (old, at) => { old.stop = at; });
      notes.push(note);
    }

    for (const { data, start, end, damp, decay, stop, l: gl, r: gr } of notes) {
      let i=start, volume=1;
      const full=Math.min(stop,damp);
      for (; i < full; i++) {
        const sample = data[i - start];
        l[i] += sample * gl;
        r[i] += sample * gr;
      }
      for (; i < stop; i++) {
        const sample = data[i-start]*volume;
        l[i] += sample * gl;
        r[i] += sample * gr;
        volume*=decay;
      }
      const tail = Math.min(end, stop + Math.floor(.032 * rate));
      for (; i < tail; i++) {
        const sample = data[i - start] * volume * Math.exp((stop - i) / (.006 * rate));
        l[i] += sample * gl;
        r[i] += sample * gr;
      }
      await paint();
    }
    const source = ctx.createBufferSource();
    source.buffer = stereo;
    source.connect(bus.input);
    source.start();
  }

  async function wav(buffer) {
    const paint = paintBreaks();
    const { sampleRate, length } = buffer;
    const left = buffer.getChannelData(0), right = buffer.getChannelData(1);
    const fade = Math.min(Math.floor(length / 3), Math.round(sampleRate * 1.75));
    let peak = 0;
    for (let i = 0; i < length; i++) {
      if (i >= length - fade) {
        const gain = .5 - .5 * Math.cos(Math.PI * (length - 1 - i) / fade);
        left[i] *= gain;
        right[i] *= gain;
      }
      peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
      if ((i & 0x3ffff) === 0) await paint();
    }
    const gain = 32767 * Math.min(2.5, .89 / peak);
    const bytes = length * 4;
    const view = new DataView(new ArrayBuffer(44 + bytes));
    const tag = (i, s) => { for (let j = 0; j < s.length; j++) view.setUint8(i + j, s.charCodeAt(j)); };
    const u32 = (i, value) => view.setUint32(i, value, true);
    const u16 = (i, value) => view.setUint16(i, value, true);
    tag(0, 'RIFF'); u32(4, bytes + 36); tag(8, 'WAVE');
    tag(12, 'fmt '); u32(16, 16); u16(20, 1); u16(22, 2);
    u32(24, sampleRate); u32(28, sampleRate * 4); u16(32, 4); u16(34, 16);
    tag(36, 'data'); u32(40, bytes);
    for (let i = 0; i < length; i++) {
      view.setInt16(44 + i * 4, Math.round(left[i] * gain), true);
      view.setInt16(46 + i * 4, Math.round(right[i] * gain), true);
      if ((i & 0x3ffff) === 0) await paint();
    }
    return new Blob([view.buffer], { type: 'audio/wav' });
  }

  window.OrbitaAudio = class OrbitaAudio {
    // The instrument picker shows the relative attack and decay of each take.
    static envelope(voice) {
      if (waves.has(voice)) return waves.get(voice);
      const {data}=electronic(voice)?window.OrbitaSynth.oscillator(voice,voice===15?38:60):take(voice);
      const bins=new Float32Array(44);
      for (let i=0;i<data.length;i++) bins[Math.floor(i*bins.length/data.length)]+=data[i]*data[i];
      const peak=Math.max(1,...bins);
      const wave=bins.map(x=>Math.pow(x/peak,.35));
      waves.set(voice,wave);
      return wave;
    }

    constructor() {
      this._volume = .75;
      this._space = .48;
    }

    setup() {
      if (!this.ctx || this.ctx.state === 'closed') {
        this.ctx = new AudioContext({ latencyHint: 'interactive' });
        this.out = output(this.ctx, this._volume);
        this.bus = null;
      }
    }

    // Prime the native device and the few pitch buffers needed by the keys
    // after first paint. Keep the clock suspended until a user gesture.
    prepare(score) {
      if (!globalThis.AudioContext) return;
      const generation=this.preparing=(this.preparing||0)+1;
      const idle=fn=>globalThis.requestIdleCallback?requestIdleCallback(fn):setTimeout(fn,24);
      const remaining=score.planets.map(p=>OrbitaScore.note(score,p,0));
      const warm=()=>{
        if (generation!==this.preparing || document.hidden) return;
        try {
          if (!this.ctx || this.ctx.state==='closed') {
            this.setup();
            this.ctx.suspend().catch(()=>{});
            return idle(warm);
          }
          if (!halls.has(this.ctx.sampleRate)) impulse(this.ctx);
          else parameters(this.ctx,remaining.shift());
          if (remaining.length) idle(warm);
        } catch { /* Older browsers can require a gesture for setup itself. */ }
      };
      idle(warm);
    }

    async unlock() {
      this.setup();
      const ready = this.ctx.state==='running'?null:this.ctx.resume();
      this.bus ??= instrument(this.ctx, this.out.input, this._space);
      if (ready) await ready;
    }

    now() { return this.ctx?.currentTime ?? 0; }

    volume(value) {
      this._volume = clamp(value);
      this.out?.volume.setTargetAtTime(this._volume, this.now(), .012);
    }

    space(value) {
      this._space = clamp(value);
      this.bus?.ambience(this._space);
    }

    play(event, whenSeconds = this.now()) {
      if (!this.ctx) return;
      this.bus ??= instrument(this.ctx, this.out.input, this._space);
      return trigger(this.ctx, this.bus, event, whenSeconds);
    }

    // Monitoring only. A 36 ms metronome tick goes through the master gain
    // without entering the room, the recorded score or the offline mixer.
    click(accent,at) {
      const source=this.ctx.createOscillator(), level=this.ctx.createGain();
      source.type='sine';
      source.frequency.value=accent?1460:1030;
      const start=Math.max(this.now(),at);
      level.gain.setValueAtTime(0,start);
      level.gain.linearRampToValueAtTime(accent?.105:.073,start+.001);
      level.gain.exponentialRampToValueAtTime(.0001,start+.033);
      source.connect(level).connect(this.out.input);
      source.start(start);
      source.stop(start+.036);
      source.onended=()=>{source.disconnect();level.disconnect();};
      return ()=>source.stop(this.now());
    }

    cancel(fromTimeSeconds = this.now(), hard = false) {
      const bus = this.bus;
      if (!bus) return;
      const at = Math.max(this.now(), fromTimeSeconds);
      for (const note of bus.pending) {
        if (hard || note.start >= fromTimeSeconds) {
          release(note, at);
          bus.notes.delete(note);
          bus.pending.delete(note);
        }
      }
      // A replacement bus lets playback restart immediately without old echoes.
      if (hard) {
        bus.gate.gain.setValueAtTime(1, at);
        bus.gate.gain.linearRampToValueAtTime(0, at + .032);
        setTimeout(() => bus.gate.disconnect(), (at - this.now() + .1) * 1000);
        this.bus = null;
      }
    }

    async render(events, durationSeconds, space = this._space) {
      const frames = Math.round(EXPORT_RATE * durationSeconds);
      if (!Number.isSafeInteger(frames) || frames < 1) throw new RangeError('Недопустимая длительность');
      const ctx = new OfflineAudioContext(2, frames, EXPORT_RATE);
      const mix = instrument(ctx, output(ctx, 1).input, clamp(space));
      const ordered = events.filter(e => e.time >= 0 && e.time < durationSeconds).sort((a, b) => a.time - b.time);
      await mixdown(ctx, mix, ordered);
      return wav(await ctx.startRendering());
    }
  };
})();
