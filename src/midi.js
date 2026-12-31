// Standard MIDI File, format 1. No browser MIDI device or permission is needed.
(() => {
  'use strict';

  const PPQ = 960;
  const DRUMS = 15;
  const utf8 = new TextEncoder();
  // Zero-based GM programs and note lengths in beats, in score voice order.
  // Piano, harp, glass, cello, marimba, flute, acoustic bass, vibraphone.
  // Electric piano, clarinet, violin, kalimba, warm pad, synth bass, pulse lead, drums.
  // Flugelhorn, tenor sax, nylon guitar, celesta. Drums have no program.
  const programs = [0, 46, 98, 42, 12, 73, 32, 11, 4, 71, 40, 108, 89, 38, 80, null,
    56, 66, 24, 8];
  const gates = [1.5, 1, 2, 1.75, .75, 1.5, .75, 2, 1.5, 1.5, 2, 1, 4, .75, .75, .25,
    1.5, 1.5, 1.25, 2];
  const u16 = n => [n >>> 8, n & 255];
  const clamp = (n, low, high) => Math.min(high, Math.max(low, n));

  // MIDI delta times and text sizes use big-endian groups of seven bits.
  function vlq(n) {
    const bytes = [n & 127];
    while ((n >>>= 7) > 0) bytes.unshift((n & 127) | 128);
    return bytes;
  }

  function track(name, end) {
    const text = utf8.encode(name);
    const data = [0, 0xff, 3, ...vlq(text.length), ...text];
    let cursor = 0;
    function at(tick, ...message) {
      data.push(...vlq(tick - cursor), ...message);
      cursor = tick;
    }
    function finish() {
      at(end, 0xff, 0x2f, 0);
      return [0x4d, 0x54, 0x72, 0x6b, ...u16(data.length >>> 16), ...u16(data.length), ...data];
    }
    return { at, finish };
  }

  function part(planet, index, notes, end, recorded) {
    const out = track(recorded ? 'Петля · ' + planet.name : planet.name, end);
    const drums = planet.voice === DRUMS;
    // GM reserves channel 10 for percussion. A full eight-planet ensemble
    // plus all eight loop parts needs a second port for its last melody.
    const channel = drums ? 9 : index === 15 ? 7 : index < 9 ? index : index + 1;
    if (!drums) {
      if (index === 15) out.at(0, 0xff, 0x21, 1, 1);
      out.at(0, 0xc0 | channel, programs[planet.voice]);
    }
    let lastPan;
    for (let i = 0; i < notes.length; i++) {
      const { tick, midi, velocity, pan, off } = notes[i];
      // CC10 would move every instrument on the shared drum channel.
      if (!drums) {
        const position = clamp(Math.round((pan + 1) * 63.5), 0, 127);
        if (position !== lastPan) out.at(tick, 0xb0 | channel, 10, position);
        lastPan = position;
      }

      // One part is monophonic. Always release before a retrigger at the same tick.
      const next = notes[i + 1]?.tick ?? end;
      out.at(tick, 0x90 | channel, midi, clamp(Math.round(velocity * 127), 1, 127));
      out.at(Math.min(off, next), 0x80 | channel, midi, 0);
    }
    return out.finish();
  }

  function encode(score, events, durationBeats) {
    const end = Math.round(durationBeats * PPQ);
    const tempo = Math.round(60000000 / score.bpm);
    if (!(end > 0 && end <= 0x0fffffff)) throw new RangeError('Недопустимая длина MIDI');
    if (!(tempo > 0 && tempo <= 0xffffff)) throw new RangeError('Недопустимый темп MIDI');

    const master = track(score.name, end);
    master.at(0, 0xff, 0x51, 3, tempo >>> 16, ...u16(tempo & 65535));
    master.at(0, 0xff, 0x58, 4, score.meter===3?3:4, 2, 24, 8);

    const planets = score.planets.filter(planet => !planet.muted);
    const parts = new Map(planets.map(p => [p.id, { voice: p.voice, orbit: [], loop: [] }]));
    const drums = new Map();
    for (const event of events) {
      if (!(event.beat >= 0 && event.beat < durationBeats && event.velocity > 0)) continue;
      const row = parts.get(event.id);
      if (!row || (event.loop ? score.loop?.muted : score.loop?.solo)) continue;
      const line = event.loop ? row.loop : row.orbit;
      // Round absolute positions, never successive deltas, to avoid accumulated drift.
      const tick = Math.min(end - 1, Math.round(event.beat * PPQ));
      const { midi, velocity, pan, gate } = event;
      const beats = Number.isFinite(gate) && gate > 0 ? clamp(gate, 1/32, 16) : gates[row.voice];
      const hit = { tick, midi, velocity, pan, off: tick + Math.round(beats * PPQ) };
      if (row.voice === DRUMS) {
        // A release from a different track can silence a later hit of the
        // same drum. Leave a tick between them when track order is ambiguous.
        const held = drums.get(midi) ?? [];
        if (held.length && held[0].tick !== tick) {
          for (const old of held) {
            const stop = old === line.at(-1) ? tick : Math.max(old.tick + 1, tick - 1);
            old.off = Math.min(old.off, stop);
          }
          held.length = 0;
        }
        held.push(hit);
        drums.set(midi, held);
      }
      line.push(hit);
    }
    const tracks = [master.finish()];
    let melodic = 0;
    function add(p, notes, recorded) {
      tracks.push(part(p, melodic, notes, end, recorded));
      if (p.voice !== DRUMS) melodic++;
    }
    if (!score.loop?.solo) for (const p of planets) {
      add(p, parts.get(p.id).orbit, false);
    }
    if (!score.loop?.muted) for (const p of planets) {
      const { loop } = parts.get(p.id);
      if (loop.length) add(p, loop, true);
    }
    const header = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1,
      ...u16(tracks.length), ...u16(PPQ)];
    const bytes = new Uint8Array(tracks.reduce((n, t) => n + t.length, header.length));
    bytes.set(header);
    let offset = header.length;
    for (const chunk of tracks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    return bytes;
  }

  const api = { encode };
  if (typeof window !== 'undefined') window.OrbitaMidi = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
