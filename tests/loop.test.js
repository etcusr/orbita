const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../src/score.js');

function system() {
  const score = S.clone(S.presets[0]);
  score.planets = [0, 1].map(id => ({
    ...S.createPlanet(id), period: 6, offset: 0, hits: [0, 3]
  }));
  score.loop = S.createLoop();
  return score;
}

test('recording rounds on the chosen grid, wraps in either direction and rejects close doubles', () => {
  const loop = S.createLoop();
  assert.deepEqual(loop, { length: 8, grid: .25, muted: false, solo: false, notes: [] });
  assert.equal(S.putNote(loop, 1, NaN), null);
  assert.equal(S.putNote(loop, 99, 0), null);
  assert.deepEqual(S.putNote(loop, 1, 15.9), { id: 1, beat: 0 });
  assert.equal(S.putNote(loop, 1, -.01), null);
  assert.deepEqual(S.putNote(loop, 0, -.2), { id: 0, beat: 7.75 });
  assert.deepEqual(S.putNote(loop, 0, 16.125), { id: 0, beat: .25 });
  loop.grid = 0;
  assert.equal(S.putNote(loop, 1, 7.99), null);
  assert.equal(S.putNote(loop, 1, .014), null);
  assert.deepEqual(S.putNote(loop, 0, .0001), { id: 0, beat: 0 });
  assert.equal(S.putNote(loop, 1, 123.12345).beat, Math.round(3.12345 * 960) / 960);
  assert.deepEqual(loop.notes.map(n => n.id), [0, 1, 0, 1, 0]);
  assert.deepEqual(S.createLoop().notes, []);
});

test('changing grid is non-destructive until quantize, shrinking folds instead of stretching', () => {
  const loop = S.createLoop();
  loop.grid = 0;
  for (const b of [7.89, .125, 3.25, 4.125, 4.375]) S.putNote(loop, 0, b);
  const initial = S.clone(loop.notes);
  loop.grid = .5;
  S.setLoopLength(loop, 32);
  assert.deepEqual(loop.notes, initial);
  S.setLoopLength(loop, 4);
  assert.deepEqual(loop.notes.map(n => n.beat), [.125, .375, 3.25, initial.at(-1).beat - 4]);
  S.quantizeLoop(loop);
  assert.deepEqual(loop.notes.map(n => n.beat), [0, .5, 3.5]);
  S.quantizeLoop(loop);
  assert.deepEqual(loop.notes.map(n => n.beat), [0, .5, 3.5]);
});

test('exact unisons favor the loop but close orbit hits and other planets remain audible', () => {
  const score = system();
  const base = S.events(score, 0, 25);
  S.putNote(score.loop, 0, 0);
  S.putNote(score.loop, 1, 3);
  score.loop.grid = 0;
  S.putNote(score.loop, 0, 3.001);
  const mixed = S.events(score, 0, 25);
  // Compare integer ticks. Adding an integer cycle to a fractional beat may move
  // the binary representation by one ULP but must never move a MIDI tick.
  assert.deepEqual(mixed.filter(e => e.id === 0 && e.loop).map(e => Math.round(e.beat * 960)),
    [0, 3 * 960 + 1, 8 * 960, 11 * 960 + 1, 16 * 960, 19 * 960 + 1, 24 * 960]);
  assert.deepEqual(mixed.filter(e => e.beat === 0).map(e => e.loop), [true, undefined]);
  assert.equal(mixed.filter(e => e.beat === 24 && e.id === 0).length, 1);
  assert.ok(mixed.some(e => e.id === 0 && e.beat === 3 && !e.loop));
  assert.deepEqual(mixed.filter(e => e.loop && e.id === 1).map(e => e.loopBeat), [3, 3, 3]);
  score.loop.muted = true;
  assert.deepEqual(S.events(score, 0, 25), base);
  score.loop.solo = true;
  assert.deepEqual(S.events(score, 0, 25), []);
  score.loop.muted = false;
  assert.deepEqual(S.events(score, 0, 25), mixed.filter(e => e.loop));
});

test('the loop follows the current planet voice, pitch, velocity, mute and orbit position', () => {
  const score = system(), planet = score.planets[0];
  score.loop.solo = true;
  S.putNote(score.loop, 0, 0);
  Object.assign(planet, { voice: 1, degree: 4, hits: [], volume: 95 });
  const rendered = S.events(score, 0, 16);
  assert.equal(rendered.length, 2);
  assert.notEqual(rendered[0].pan, rendered[1].pan);
  for (const event of rendered) {
    assert.deepEqual(event, { ...S.note(score, planet, event.beat), loop: true, loopBeat: 0 });
  }
  planet.muted = true;
  assert.deepEqual(S.events(score, 0, 16), []);
  planet.muted = false;
  planet.volume = 0;
  assert.deepEqual(S.events(score, 0, 16), []);
});

test('irregular lookahead slices, exact loop seams and a single offline pass agree', () => {
  const score = system();
  score.loop.grid = 0;
  for (const b of [0, .113, 1/3, 3.05, 7.91]) S.putNote(score.loop, 0, b);
  const expected = S.events(score, 0, 320);
  const cuts = [...new Set([0, ...expected.map(e => e.beat),
    ...Array.from({ length: 2101 }, (_, i) => i * 320 / 2100)])].sort((a, b) => a - b);
  const sliced = cuts.slice(1).flatMap((b, i) => S.events(score, cuts[i], b));
  assert.deepEqual(sliced, expected);
  assert.equal(sliced.filter(e => e.loop).length, 40 * 5);
  assert.deepEqual(S.events(score, 8, 8), []);
  assert.deepEqual(S.events(score, 8, 8 + 1e-10), expected.filter(e => e.beat === 8));
  assert.deepEqual(S.events(score, 8 + 1e-10, 8.001), []);
});

test('schema accepts off-grid history, detaches notes and rejects invalid loop data', () => {
  const score = system();
  score.loop.notes = [{ id: 1, beat: .321, extra: true }];
  const clean = S.validate(score);
  assert.deepEqual(clean.loop.notes, [{ id: 1, beat: .321 }]);
  clean.loop.notes[0].id = 0;
  assert.equal(score.loop.notes[0].id, 1);
  const validate = patch => S.validate({ ...score, loop: { ...score.loop, ...patch } });
  for (const patch of [{ length: 0 }, { length: 12 }, { grid: .125 }, { muted: 0 }, { solo: 'yes' },
    { notes: {} },
    { notes: [{ id: 0, beat: 0 }, { id: 0, beat: 7.999 }] }]) {
    assert.throws(() => validate(patch));
  }
  for (const bad of [null, {}, { id: 0, beat: Infinity }, { id: 0, beat: NaN }, { id: 0, beat: -.1 },
    { id: 0, beat: 8 }, { id: 7, beat: 0 }, { id: '1', beat: 0 }]) {
    assert.throws(() => validate({ notes: [bad] }));
  }
  assert.throws(() => S.validate({ ...score, loop: null }));
});

test('full loops survive JSON and postcard transfer, further recording leaves them untouched', () => {
  const score = system();
  score.loop.grid = 0;
  score.loop.length=32;
  for (let i = 0; i < S.maxLoopNotes; i++) assert.ok(S.putNote(score.loop, i % 2, i / 32 + 1 / 960,87,{gate:.75,shift:-12,drum:42}));
  const copy = S.clone(score);
  assert.equal(S.putNote(score.loop, 0, 1.25), null);
  assert.deepEqual(score, copy);
  const tooMany = S.clone(score);
  tooMany.loop.notes.push({ id: 1, beat: 0 });
  assert.throws(() => S.validate(tooMany));
  const data = JSON.stringify({ orbita: 1, score }, null, 2);
  assert.deepEqual(S.parseFile(data), copy);
  const card = '<!doctype html><script id="letter" type="application/json">' + data + '</script>';
  assert.deepEqual(S.parseFile(card), copy);
});

test('four beats can hold 256 distinct free strikes of a single key with no timing drift', () => {
  const score = system();
  const loop = score.loop;
  S.setLoopLength(loop, 4);
  loop.grid = 0;
  loop.solo = true;
  for (let i = 0; i < 256; i++) assert.ok(S.putNote(loop, 0, i / 64));
  assert.deepEqual(S.validate(score), score);
  const notes = S.events(score, 0, 320);
  assert.equal(notes.length, 20480);
  assert.ok(notes.every((n, i) => n.beat === i / 64));
});

test('long performances retain individual dynamics through edits, validation and playback',()=>{
  const s=system();
  const l=s.loop;
  l.grid=0;
  S.setLoopLength(l,96);
  S.putNote(l,0,73.125,58);
  S.putNote(l,1,95.75);
  l.grid=.25;
  S.quantizeLoop(l);
  assert.deepEqual(l.notes,[{id:0,beat:73.25,strength:58},{id:1,beat:95.75}]);
  assert.deepEqual(S.validate(s),s);
  const event=S.events(s,73,74).find(e=>e.loop);
  assert.ok(Math.abs(S.note(s,s.planets[0],73.25).velocity*.58-event.velocity)<1e-10);
  S.setLoopLength(l,24);
  assert.equal(l.notes[0].strength,58);
  for (const bad of [0,101,-1,1.1,null,'55']) {
    assert.equal(S.putNote(l,0,2,bad),null);
    l.notes[0].strength=bad;
    assert.throws(()=>S.validate(s));
  }
});
