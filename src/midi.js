// Standard MIDI File, format 1. No browser MIDI device or permission is needed.
(() => {
  'use strict';

  const PPQ = 960;
  const utf8 = new TextEncoder();
  // Zero-based GM programs and note lengths in beats, in score voice order.
  // Piano, harp, glass, cello, marimba, flute, acoustic bass, vibraphone.
  const programs = [0, 46, 98, 42, 12, 73, 32, 11];
  const gates = [1.5, 1, 2, 1.75, .75, 1.5, .75, 2];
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
    // GM reserves channel 10 for percussion. A full eight-planet ensemble
    // plus all eight loop parts needs a second port for its last melody.
    const channel = index === 15 ? 7 : index < 9 ? index : index + 1;
    if (index === 15) out.at(0, 0xff, 0x21, 1, 1);
    out.at(0, 0xc0 | channel, programs[planet.voice]);
    let lastPan;
    for (let i = 0; i < notes.length; i++) {
      const { tick, midi, velocity, pan } = notes[i];
      const position = clamp(Math.round((pan + 1) * 63.5), 0, 127);
      if (position !== lastPan) out.at(tick, 0xb0 | channel, 10, position);
      lastPan = position;

      // One part is monophonic. Always release before a retrigger at the same tick.
      const next = notes[i + 1]?.tick ?? end;
      out.at(tick, 0x90 | channel, midi, clamp(Math.round(velocity * 127), 1, 127));
      out.at(Math.min(tick + gates[planet.voice] * PPQ, next), 0x80 | channel, midi, 0);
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
    const parts = new Map(planets.map(p => [p.id, { orbit: [], loop: [] }]));
    for (const event of events) {
      if (!(event.beat >= 0 && event.beat < durationBeats && event.velocity > 0)) continue;
      // Round absolute positions, never successive deltas, to avoid accumulated drift.
      const tick = Math.min(end - 1, Math.round(event.beat * PPQ));
      parts.get(event.id)?.[event.loop ? 'loop' : 'orbit'].push({
        tick, midi:event.midi, velocity:event.velocity, pan:event.pan
      });
    }
    const tracks = [master.finish()];
    if (!score.loop?.solo) for (const p of planets) {
      tracks.push(part(p, tracks.length - 1, parts.get(p.id).orbit, end, false));
    }
    if (!score.loop?.muted) for (const p of planets) {
      const { loop } = parts.get(p.id);
      if (loop.length) tracks.push(part(p, tracks.length - 1, loop, end, true));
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
