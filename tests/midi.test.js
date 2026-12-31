const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const { encode } = require('../src/midi.js');
const S = require('../src/score.js');

// Read the subset of SMF used here independently, including chunk and event lengths.
function decode(bytes) {
  assert.ok(bytes instanceof Uint8Array);
  const raw = Buffer.from(bytes);
  let pos = 0;
  const read = size => {
    const data = raw.subarray(pos, pos + size);
    pos += size;
    assert.equal(data.length, size);
    return data;
  };
  const int = size => read(size).readUIntBE(0, size);
  function vlq() {
    let value = 0;
    for (let i = 0; i < 4; i++) {
      const byte = int(1);
      value = value * 128 + (byte & 127);
      if (byte < 128) return value;
    }
    assert.fail('Overlong MIDI variable length quantity');
  }
  assert.equal(read(4).toString(), 'MThd');
  assert.equal(int(4), 6);
  assert.equal(int(2), 1);
  const count = int(2);
  const division = int(2);
  assert.ok(division > 0 && division <= 0x7fff);
  const tracks = Array.from({ length: count }, () => {
    assert.equal(read(4).toString(), 'MTrk');
    const size = int(4);
    const stop = pos + size;
    let tick = 0;
    const events = [];
    while (pos < stop) {
      tick += vlq();
      const status = int(1);
      if (status === 0xff) {
        const type = int(1);
        const data = read(vlq());
        events.push({ tick, type, data });
      } else {
        const type = status & 0xf0;
        assert.ok([0x80, 0x90, 0xb0, 0xc0].includes(type));
        const data = Array.from(read(type === 0xc0 ? 1 : 2));
        assert.ok(data.every(value => value < 128));
        events.push({ tick, type, channel: status & 15, data });
      }
    }
    assert.equal(pos, stop);
    assert.deepEqual(events.at(-1), { tick, type: 0x2f, data: Buffer.alloc(0) });
    return events;
  });
  assert.equal(pos, raw.length);
  return { tracks, division };
}

const planet = (id, name, voice = 0) => ({ id, name, voice, muted: false });
const note = (id, beat, pan = 0) => ({ id, beat, midi: 60, velocity: 0.5, pan, voice: 0 });
const score = { name: 'Тест 🌍', bpm: 73, planets: [planet(900, 'Луна')] };
const find = (track, type) => track.find(event => event.type === type).data;
const filter = (track, type) => track.filter(event => event.type === type);

test('type 1, UTF-8 byte lengths, tempo, 4/4 and the same end time on all tracks', () => {
  const longName = 'Звёзды'.repeat(12);
  const custom = { ...score, planets: [planet(300, longName), planet(1, 'Тишина')] };
  const { tracks, division } = decode(encode(custom, [note(300, 127.25)], 160.5));
  assert.equal(tracks.length, 3);
  assert.equal(find(tracks[0], 3).toString(), score.name);
  assert.equal(find(tracks[0], 0x51).readUIntBE(0, 3), Math.round(60e6 / score.bpm));
  assert.deepEqual([...find(tracks[0], 0x58)], [4, 2, 24, 8]);
  assert.equal(find(tracks[1], 3).toString(), longName);
  assert.equal(find(tracks[2], 3).toString(), 'Тишина');
  assert.equal(filter(tracks[1], 0x90)[0].tick, 127.25 * division);
  assert.equal(filter(tracks[2], 0x90).length, 0);
  for (const track of tracks) assert.equal(track.at(-1).tick, division * 160.5);
});

test('unmuted planets keep score order, independent channels, programs, pan and velocity', () => {
  const planets = [
    planet(8, 'Арфа', 1), { ...planet(9, 'Нет'), muted: true },
    planet(0, 'Чаша', 2), planet(5, 'Клавиши')
  ];
  const events = [
    { ...note(0, 0), velocity: 1, voice: 2 },
    note(9, 0), { ...note(8, 0, -1), voice: 1 },
    { ...note(5, 0, 1), velocity: 0.001 }, note(8, 5, 1)
  ];
  const { tracks } = decode(encode({ ...score, planets }, events, 8));
  const parts = tracks.slice(1);
  assert.deepEqual(parts.map(t => find(t, 3).toString()), ['Арфа', 'Чаша', 'Клавиши']);
  assert.deepEqual(parts.map(t => find(t, 0xc0)[0]), [46, 98, 0]);
  assert.deepEqual(parts.map(t => find(t, 0x90)[1]), [64, 127, 1]);
  parts.forEach((track, i) => {
    for (const event of track) {
      if (event.channel != null) assert.equal(event.channel, i);
    }
  });
  assert.deepEqual(parts.map(t => filter(t, 0xb0).filter(e => e.data[0] === 10)
    .map(e => e.data[1])), [[0, 127], [64], [127]]);
});

test('fractional positions are rounded independently, retriggers never leave hanging notes', () => {
  const duration = 7.333;
  const beats = [0, 1, 2.1234, 3.25, 4.999, duration - 0.00001];
  const { tracks: [, track], division } = decode(encode(score, beats.map(b => note(900, b)), duration));
  const end = Math.round(duration * division);
  const notes = track.filter(e => e.type === 0x90 || e.type === 0x80);
  assert.equal(notes.length, 2 * beats.length);
  beats.forEach((beat, i) => {
    const on = notes[i * 2], off = notes[2 * i + 1];
    assert.equal(on.type, 0x90);
    assert.equal(off.type, 0x80);
    assert.equal(on.tick, Math.min(end - 1, Math.round(beat * division)));
    assert.equal(on.data[0], off.data[0]);
    assert.ok(off.tick > on.tick);
  });
  assert.equal(notes.at(-1).tick, end);
});

test('empty parts, muted or silent notes and the exclusive end are safe', () => {
  const events = [{ ...note(900, 0), velocity: 0 }, note(900, 1), note(900, 2)];
  const { tracks } = decode(encode(score, events, 2));
  assert.equal(filter(tracks[1], 0x90).length, 1);
  const muted = { ...score, planets: [{ ...score.planets[0], muted: true }] };
  assert.equal(decode(encode(muted, events, 2)).tracks.length, 1);
});

test('all eight parts can retrigger together, even after a four-byte delta', () => {
  const planets = Array.from({ length: 8 }, (_, id) => planet(id, String(id), id % 3));
  const events = [3000, 3001].flatMap(beat => planets.map(p => ({
    ...note(p.id, beat), voice: p.voice
  })));
  const { tracks, division } = decode(encode({ ...score, planets, bpm: 160 }, events, 3003));
  assert.equal(tracks.length, 9);
  tracks.slice(1).forEach((track, i) => {
    const played = filter(track, 0x90);
    const released = filter(track, 0x80);
    assert.deepEqual(played.map(e => e.channel), [i, i]);
    assert.deepEqual(played.map(e => e.tick), [3000 * division, 3001 * division]);
    assert.equal(released[0].tick, played[1].tick);
    assert.equal(released[1].tick, (3001 + [1.5, 1, 2][i % 3]) * division);
  });
});

test('invalid duration or tempo cannot produce wrapped tick or tempo values', () => {
  for (const value of [0, -1, NaN, Infinity, 1e15]) {
    assert.throws(() => encode(score, [], value), RangeError);
  }
  assert.throws(() => encode({ ...score, bpm: 0 }, [], 4), RangeError);
});

test('classic browser script has the same API and byte output as Node', () => {
  const context = { window: {}, TextEncoder };
  runInNewContext(readFileSync(require.resolve('../src/midi.js'), 'utf8'), context);
  const args = [score, [note(900, 0.5)], 2];
  assert.deepEqual([...context.window.OrbitaMidi.encode(...args)], [...encode(...args)]);
});

test('the legacy eight-voice, sixteen-part export is byte-identical', () => {
  const planets = Array.from({ length: 8 }, (_, id) => planet(id, 'P' + id, id));
  const events = [false, true].flatMap(loop => planets.map(p => ({
    ...note(p.id, loop ? 3.125 : .5, p.id / 4 - 1), loop, midi: 48 + p.id, voice: p.voice
  })));
  const bytes = encode({ ...score, planets, meter: 3 }, events, 6);
  // Captured from the previous encoder. Includes the second melodic port.
  assert.equal(createHash('sha256').update(bytes).digest('hex'),
    'dd58cf4ab6d62d6e4f978d5ec27b0989c70aac272802ccf28fec75985c15e242');
});

test('all melodic instruments retain their GM program and gate on orbit and loop tracks', () => {
  const instruments = [
    ['Piano', 0, 1.5], ['Harp', 46, 1], ['Glass', 98, 2],
    ['Cello', 42, 1.75], ['Marimba', 12, .75], ['Flute', 73, 1.5],
    ['Pizzicato bass', 32, .75], ['Vibraphone', 11, 2],
    ['Electric piano', 4, 1.5], ['Clarinet', 71, 1.5], ['Violin', 40, 2],
    ['Kalimba', 108, 1], ['Warm pad', 89, 4], ['Synth bass', 38, .75],
    ['Pulse lead', 80, .75], null, // Voice 15 is reserved for the drum kit.
    ['Flugelhorn', 56, 1.5], ['Tenor sax', 66, 1.5],
    ['Nylon guitar', 24, 1.25], ['Celesta', 8, 2]
  ];
  for (const [voice, instrument] of instruments.entries()) {
    if (!instrument) continue;
    const [name, program, gate] = instrument;
    const piece = { ...score, planets: [planet(0, name, voice)] };
    const events = [.125, 5, 5.25, 9.875].flatMap(beat =>
      [false, true].map(loop => ({ ...note(0, beat), voice, loop })));
    const { tracks, division } = decode(encode(piece, events, 10));
    assert.equal(tracks.length, 3, name);
    for (const track of tracks.slice(1)) {
      assert.deepEqual(filter(track, 0xc0).map(e => [e.tick, ...e.data]), [[0, program]], name);
      // The short gap forces a release before the next attack at the same
      // tick. The last note must stop at the end of the export.
      const strikes = track.filter(e => e.type === 0x90 || e.type === 0x80);
      assert.deepEqual(strikes.map(e => [e.type, e.tick / division]), [
        [0x90, .125], [0x80, .125 + gate],
        [0x90, 5], [0x80, 5.25],
        [0x90, 5.25], [0x80, 5.25 + gate],
        [0x90, 9.875], [0x80, 10]
      ], name);
    }
  }
});

test('per-note pitch and gate override the instrument, stopping at retriggers or the file end', () => {
  const piece = { ...score, planets: [planet(0, 'A', 1), planet(1, 'B', 12)] };
  const written = [
    [.125, 49, 1/32], [.5, 71, 16], [17.125, 63, 1/11],
    [18, 54, 16], [18.5, 77, 16]
  ];
  const events = written.flatMap(([beat, midi, gate]) => piece.planets.map(p =>
    Object.freeze({ ...note(p.id, beat), loop: p.id === 1, voice: p.voice, midi, gate })));
  const { tracks, division } = decode(encode(piece, Object.freeze(events), 19));
  assert.equal(division, 960);
  for (const track of [tracks[1], tracks[3]]) {
    const strikes = track.filter(e => e.type === 0x90 || e.type === 0x80);
    assert.deepEqual(strikes.map(e => [e.type, e.tick, e.data[0]]), [
      [0x90, 120, 49], [0x80, 150, 49],
      [0x90, 480, 71], [0x80, 15840, 71],
      [0x90, 16440, 63], [0x80, 16527, 63],
      [0x90, 17280, 54], [0x80, 17760, 54],
      [0x90, 17760, 77], [0x80, 18240, 77]
    ]);
  }
});

const drumKeys = [36, 38, 42, 46, 37, 39, 45, 51];
const drum = (id, beat, midi, loop = false, gate) => ({
  ...note(id, beat, id % 2 ? 1 : -1), voice: 15, midi, loop, gate
});

test('all eight drum keys keep their note numbers on separate named channel-10 parts', () => {
  const planets = drumKeys.map((_, id) => planet(id, 'D' + id, 15));
  const events = [false, true].flatMap(loop => planets.map(p =>
    drum(p.id, loop ? .5 : 0, drumKeys[(p.id + Number(loop)) % 8], loop)));
  const { tracks, division } = decode(encode({ ...score, planets }, events, 2));
  assert.equal(tracks.length, 17);
  for (const [i, track] of tracks.slice(1).entries()) {
    const loop = i >= 8;
    const start = loop ? division / 2 : 0;
    const key = drumKeys[(i + Number(loop)) % 8];
    assert.equal(find(track, 3).toString(), (loop ? 'Петля · ' : '') + 'D' + (i % 8));
    assert.equal(filter(track, 0x21).length, 0);
    assert.deepEqual(track.filter(e => e.channel != null), [
      { tick: start, type: 0x90, channel: 9, data: [key, 64] },
      { tick: start + division / 4, type: 0x80, channel: 9, data: [key, 0] }
    ]);
  }
});

test('drums share their kit without consuming melodic channels or an extra port', () => {
  const planets = [15, 8, 9, 10, 11, 12, 13, 14].map((v, id) => planet(id, String(id), v));
  const events = [false, true].flatMap(loop => planets.map(p =>
    p.voice === 15 ? drum(p.id, Number(loop), 36, loop) :
      { ...note(p.id, Number(loop)), voice: p.voice, loop }));
  const { tracks } = decode(encode({ ...score, planets }, events, 3));
  const parts = tracks.slice(1);
  assert.deepEqual(parts.map(t => filter(t, 0x90)[0].channel),
    [9, 0, 1, 2, 3, 4, 5, 6, 9, 7, 8, 10, 11, 12, 13, 14]);
  assert.ok(parts.every(t => !filter(t, 0x21).length));
  assert.deepEqual(parts.flatMap(t => filter(t, 0xc0).map(e => e.data[0])),
    [4, 71, 40, 108, 89, 38, 80, 4, 71, 40, 108, 89, 38, 80]);
});

test('shared drum releases respect simultaneous hits, later retriggers and loop isolation', () => {
  const planets = [0, 1, 2, 3].map(id => planet(id, 'D' + id, 15));
  planets[3].muted = true;
  const events = [
    drum(0, 0, 42, false, 16), drum(1, 0, 42, true, 16), drum(2, 0, 46, false, 16),
    drum(3, .125, 42), drum(1, .25, 42, false, 16), drum(1, .5, 38, false, 16),
    drum(0, .625, 42, true, 1/32)
  ];
  const stops = loop => decode(encode({ ...score, planets, loop }, events, 2)).tracks
    .slice(1).map(t => filter(t, 0x80).map(e => [e.tick, e.data[0]]));
  // Identical keys on different tracks release one tick before the next
  // strike. On a single line, release and attack have a defined order.
  const orbits = [[[239, 42]], [[480, 42], [1920, 38]], [[1920, 46]]];
  assert.deepEqual(stops({}), [...orbits, [[630, 42]], [[239, 42]]]);
  assert.deepEqual(stops({ muted: true }), orbits);
  assert.deepEqual(stops({ solo: true }), [[[630, 42]], [[599, 42]]]);
  assert.deepEqual(stops({ solo: true, muted: true }), []);
});

test('loop lines are named, separately editable parts with the current instrument', () => {
  const piece = { ...S.clone(S.presets[0]), loop: S.createLoop() };
  const p = piece.planets[0];
  piece.planets = [p];
  Object.assign(p, { offset: 0, hits: [0, 3], voice: 1 });
  S.putNote(piece.loop, p.id, 0);
  S.putNote(piece.loop, p.id, 2.25);
  const render = () => decode(encode(piece, S.events(piece, 0, 8), 8)).tracks.slice(1);
  const parts = render();
  assert.deepEqual(parts.map(t => find(t, 3).toString()), [p.name, 'Петля · ' + p.name]);
  assert.deepEqual(parts.map(t => find(t, 0xc0)[0]), [46, 46]);
  assert.deepEqual(parts.map(t => filter(t, 0x90).map(e => e.tick)), [[3 * 960], [0, 2160]]);
  assert.deepEqual(parts.map(t => filter(t, 0x90)[0].channel), [0, 1]);
  piece.loop.solo = true;
  assert.deepEqual(render().map(t => find(t, 3).toString()), ['Петля · ' + p.name]);
  piece.loop.muted = true;
  assert.deepEqual(render(), []);
  piece.loop.solo = false;
  assert.deepEqual(render().map(t => find(t, 3).toString()), [p.name]);
  piece.loop.muted = false;
  p.muted = true;
  assert.deepEqual(render(), []);
});

test('dense two-minute mix has no percussion channels, dropped attacks or hanging notes', () => {
  const piece = { name: 'Проверка', key: 0, scale: 0, bpm: 160, space: 0,
    planets: Array.from({ length: 8 }, (_, id) => ({
      ...S.createPlanet(id), voice: 16 + id % 4, period: 4, offset: 0, hits: [0, 1, 2, 3], degree: 0
    })), loop: { ...S.createLoop(), grid: 0, length: 4 } };
  for (let i = 0; i < 256; i++) {
    assert.ok(S.putNote(piece.loop, i % 8, Math.floor(i / 8) / 8 + 1 / 960));
  }
  const duration = piece.bpm * 2;
  const events = S.events(piece, 0, duration);
  assert.equal(events.length, duration * (8 + 256 / 4));
  const { tracks, division } = decode(encode(piece, events, duration));
  assert.equal(tracks.length, 17);
  const destinations = new Set();
  for (const [i, track] of tracks.slice(1).entries()) {
    const port = track.find(e => e.type === 0x21)?.data[0] ?? 0;
    const channel = filter(track, 0xc0)[0].channel;
    assert.notEqual(channel, 9);
    destinations.add(port + '/' + channel);
    assert.deepEqual(find(track, 0xc0), [[56, 66, 24, 8][i % 4]]);
    const played = filter(track, 0x90);
    const ended = filter(track, 0x80);
    assert.equal(played.length, i < 8 ? duration : duration * 8);
    assert.equal(ended.length, played.length);
    for (let j = 0; j < played.length; j++) {
      assert.equal(played[j].tick, i < 8 ? j * division : j * division / 8 + 1);
      assert.ok(ended[j].tick > played[j].tick);
      assert.ok(ended[j].tick <= (played[j + 1]?.tick ?? duration * division));
      assert.equal(played[j].channel, channel);
      assert.equal(ended[j].channel, channel);
    }
  }
  assert.equal(destinations.size, 16);
});

test('cello, marimba, waltz meter and the last note of a long performance survive MIDI',()=>{
  const piece={...score,meter:3,planets:[planet(0,'А',3),planet(1,'Б',4)]};
  const {tracks,division}=decode(encode(piece,[note(0,0),note(1,71.5)],72));
  assert.deepEqual([...find(tracks[0],0x58)],[3,2,24,8]);
  assert.equal(find(tracks[1],0xc0)[0],42);
  assert.equal(find(tracks[2],0xc0)[0],12);
  assert.equal(filter(tracks[2],0x90)[0].tick,71.5*division);
  assert.equal(filter(tracks[2],0x80)[0].tick,72*division);
});
