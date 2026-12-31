const test = require('node:test');
const assert = require('node:assert/strict');
const S = globalThis.OrbitaScore = require('../src/score.js');
const Echo = require('../src/echo.js');

const piece = () => S.clone(S.presets[0]);
const ids = notes => notes.map(n => n.id);

// Each unlock can resolve or fail independently. Test time moves only when
// requested, so a hidden tab or a slow device needs no real timers.
function fixture() {
  const gates = [], played = [], flashes = [], errors = [], visits = [];
  let time = 0, pending = [];
  const sound = {
    now: () => time,
    unlock: () => new Promise((resolve, reject) => gates.push({ resolve, reject })),
    play(event, when) {
      played.push({ event, when });
      pending.push(when);
    },
    cancel(from) { pending = pending.filter(when => when < from); }
  };
  const echo = new Echo({
    sound, paint() {}, invalidate() {},
    enter: () => visits.push('enter'),
    leave: resume => visits.push(resume ? 'resume' : 'leave'),
    highlight: (id, age) => flashes.push({ id, age }),
    error: e => errors.push(e)
  });
  async function unlock(index = gates.length - 1, error) {
    if (error) gates[index].reject(error);
    else gates[index].resolve();
    await Promise.resolve();
  }
  function tick(at) {
    time = at;
    echo.tick();
  }
  return { echo, unlock, tick, played, flashes, errors, visits, queued: () => pending.length };
}

test('phrases use only audible planets, distinct intervals and increasing times in eight beats', () => {
  const score = piece();
  score.planets[1].muted = true;
  score.planets[2].volume = 0;
  const audible = score.planets.filter(p => !p.muted && p.volume > 0);
  const original = S.clone(score);
  let seed = 5382;
  const rng = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 2**32;
  const variations = new Set();
  for (let i = 0; i < 150; i++) {
    const phrase = Echo.phrase(score, rng);
    assert.equal(phrase.length, 7);
    assert.equal(phrase[0].beat, 0);
    assert.equal(new Set(ids(phrase.slice(0, 3))).size, 3);
    for (const [j, n] of phrase.entries()) {
      assert.ok(audible.some(p => p.id === n.id));
      assert.ok(n.beat < 8 && (!j || n.beat > phrase[j-1].beat));
      if (j) assert.notEqual(n.id, phrase[j-1].id);
    }
    variations.add(ids(phrase).join());
  }
  assert.ok(variations.size > 1);
  assert.deepEqual(score, original);
});

test('two available keys suffice, one or zero cannot interrupt the current instrument', () => {
  const score = piece();
  const { echo, visits } = fixture();
  for (const p of score.planets.slice(2)) p.muted = true;
  const pair = ids(Echo.phrase(score, () => 0));
  assert.equal(pair.length, 7);
  assert.ok(pair.every((id, i) => id === score.planets[i % 2].id));
  for (const p of score.planets.slice(0, 2)) {
    p.volume = 0;
    assert.deepEqual(Echo.phrase(score), []);
    assert.equal(echo.start(score), false);
    assert.equal(echo.active, false);
  }
  assert.deepEqual(visits, []);
});

test('five rounds preserve the phrase, ignore early input and let the player retry in place', async () => {
  const { echo, unlock, tick, played, visits, errors } = fixture();
  const score = piece(), original = piece();
  assert.equal(Echo.rounds, 5);
  assert.ok(echo.start(score));
  let prefix = [];
  for (let round = 1; round <= 5; round++) {
    assert.equal(echo.round, round);
    assert.equal(echo.phase, 'prepare');
    assert.equal(echo.steps.length, round + 2);
    assert.deepEqual(echo.steps.slice(0, prefix.length), prefix);
    prefix = S.clone(echo.steps);
    const offset = played.length;
    await unlock();
    assert.ok(echo.playing);
    assert.deepEqual(played.slice(offset).map(s => s.event.id), ids(prefix));
    echo.answer(prefix[0].id);
    assert.equal(echo.index, 0);
    tick(played.at(-1).when + 1);
    assert.equal(echo.phase, 'answer');
    echo.answer(prefix[1].id);
    assert.ok(echo.miss);
    assert.equal(echo.index, 0);
    echo.help = true;
    for (const n of prefix) {
      echo.answer(n.id);
      assert.equal(echo.miss, false);
      assert.equal(echo.help, false);
    }
    assert.ok(echo.done);
    echo.next();
  }
  assert.equal(echo.round, 1);
  assert.equal(echo.steps.length, 3);
  const scheduled = played.length;
  echo.stop(false);
  await unlock();
  tick(1000);
  assert.equal(echo.active, false);
  assert.equal(played.length, scheduled);
  assert.deepEqual(visits, ['enter', 'leave']);
  assert.deepEqual(score, original);
  assert.deepEqual(errors, []);
});

test('ear mode hides visual hints only, replay restores exactly timed highlights', async () => {
  const { echo, unlock, tick, played, flashes } = fixture();
  echo.ear = true;
  echo.start(piece());
  await unlock();
  const first = played.slice();
  tick(first.at(-1).when + 1);
  assert.equal(echo.phase, 'answer');
  assert.deepEqual(flashes, []);
  echo.ear = false;
  const replay = echo.replay();
  await unlock();
  await replay;
  const second = played.slice(first.length);
  assert.deepEqual(second.map(s => s.event), first.map(s => s.event));
  for (const { when } of second) {
    tick(when + .05);
    tick(when + .07);
  }
  assert.deepEqual(ids(flashes), ids(echo.steps));
  assert.ok(flashes.every(f => Math.abs(f.age - .05) < 1e-8));
});

test('only ear mode accepts an audible key with the same pitch and voice', async () => {
  const score = piece();
  for (const p of score.planets) {
    p.degree = 0;
    p.voice = 1;
  }
  score.planets[3].muted = true;
  score.planets[4].volume = 0;
  const { echo, unlock, tick, played } = fixture();
  echo.start(score);
  await unlock();
  tick(played.at(-1).when + 1);
  const twin = score.planets.find(p => p.id !== echo.steps[0].id && !p.muted && p.volume);
  echo.answer(twin.id);
  assert.ok(echo.miss);
  echo.ear = true;
  for (const key of score.planets.slice(3, 5)) {
    echo.answer(key.id);
    assert.ok(echo.miss);
    assert.equal(echo.index, 0);
  }
  echo.answer(twin.id);
  assert.equal(echo.miss, false);
  assert.equal(echo.index, 1);
});

test('delayed unlock and rejection cannot revive an old round or interrupt a newer one', async () => {
  const { echo, unlock, played, errors, visits, queued } = fixture();
  echo.start(piece());
  echo.stop();
  echo.start(S.clone(S.presets[1]));
  const current = echo.replay();
  await unlock(2);
  await current;
  await unlock(0);
  await unlock(1, new Error('obsolete'));
  assert.ok(echo.playing);
  assert.equal(played.length, echo.length);
  assert.equal(queued(), echo.length);
  assert.deepEqual(errors, []);
  echo.stop(false);
  assert.equal(queued(), 0);
  assert.deepEqual(visits, ['enter', 'resume', 'enter', 'leave']);
});

test('leaving while listening suppresses all later highlights and answers', async () => {
  const { echo, unlock, played, flashes, queued, tick, visits } = fixture();
  echo.start(piece());
  await unlock();
  tick(played[0].when);
  assert.deepEqual(ids(flashes), [played[0].event.id]);
  echo.stop();
  tick(played.at(-1).when + 2);
  echo.answer(played[1].event.id);
  assert.equal(echo.active, false);
  assert.equal(flashes.length, 1);
  assert.equal(queued(), 0);
  assert.deepEqual(visits, ['enter', 'resume']);
});

test('suspending during prepare or listening cancels the demo until a deliberate replay', async () => {
  const { echo, unlock, played, flashes, queued, tick } = fixture();
  echo.start(piece());
  echo.suspend();
  await unlock();
  assert.equal(echo.phase, 'hold');
  assert.deepEqual(played, []);
  echo.replay();
  await unlock();
  assert.equal(queued(), 3);
  echo.suspend();
  assert.equal(queued(), 0);
  tick(1000);
  assert.equal(echo.phase, 'hold');
  assert.deepEqual(flashes, []);
  echo.replay();
  await unlock();
  tick(played.at(-1).when + 1);
  assert.equal(echo.phase, 'answer');
  assert.deepEqual(ids(flashes), ids(echo.steps));
});

test('an active unlock failure releases the game and reports the original error once', async () => {
  const { echo, unlock, errors, visits, played } = fixture();
  const error = new Error('unavailable audio');
  echo.start(piece());
  await unlock(0, error);
  assert.equal(echo.active, false);
  assert.deepEqual(played, []);
  assert.deepEqual(errors, [error]);
  assert.deepEqual(visits, ['enter', 'resume']);
});

test('transfer creates a detached loop and keeps the original rhythm on every recording grid', () => {
  const score = piece();
  const phrase = Echo.phrase(score, () => 0);
  assert.ok(phrase.some(n => !Number.isInteger(n.beat)));
  const first = Echo.merge(score, phrase);
  assert.deepEqual(first, { ...S.createLoop(), notes: phrase });
  assert.notEqual(first.notes[0], phrase[0]);
  assert.deepEqual(score, piece());
  for (const grid of [0, .25, .5, 1]) {
    score.loop = { ...S.createLoop(), length: 16, grid, muted: true, notes: [{ id: 2, beat: 11.125 }] };
    const original = S.clone(score);
    const loop = Echo.merge(score, phrase);
    assert.deepEqual(loop, { ...score.loop, muted: false, notes: [...phrase, ...score.loop.notes] });
    assert.deepEqual(S.validate({ ...score, loop }).loop, loop);
    assert.deepEqual(Echo.merge({ ...score, loop }, phrase), loop);
    loop.notes.at(-1).beat = 12;
    assert.deepEqual(score, original);
  }
});

test('a short loop grows only when needed and repeats free timing exactly on the second pass', () => {
  const score = piece();
  score.loop = { ...S.createLoop(), length: 4, grid: 0, solo: true };
  S.putNote(score.loop, 4, 112 / 960);
  S.putNote(score.loop, 5, 3.89);
  const original = S.clone(score);
  const phrase = Echo.phrase({ ...score, planets: score.planets.slice(0, 3) }, () => 0);
  assert.equal(Echo.merge(score, phrase.slice(0, 3)).length, 4);
  const loop = Echo.merge(score, phrase);
  const existing = score.loop.notes;
  const expected = [...phrase, ...existing, ...existing.map(n => ({ ...n, beat: n.beat + 4 }))];
  expected.sort((a, b) => a.beat - b.beat);
  assert.deepEqual(loop, { ...score.loop, length: 8, notes: expected });
  const validated = S.validate({ ...score, loop });
  assert.deepEqual(S.events(validated, 0, 8).map(({ id, beat }) => ({ id, beat })), expected);
  assert.deepEqual(score, original);
});

function packed(count, length = 8) {
  const score = piece();
  score.loop = { ...S.createLoop(), grid: 0, length };
  for (let i = 0; i < count; i++) assert.ok(S.putNote(score.loop, 1+Math.floor(i/(64*length)), i / 64));
  return score;
}

test('transfer either fits every note or leaves the project untouched, including a doubled loop', () => {
  const score = piece();
  score.planets = score.planets.filter(p => p.id !== 1 && p.id !== 2 && p.id !== 3);
  const phrase = Echo.phrase(score, () => 0);
  const exact = packed(S.maxLoopNotes - phrase.length);
  const result = Echo.merge(exact, phrase);
  assert.equal(result.notes.length, S.maxLoopNotes);
  assert.deepEqual(result.notes.filter(n => ![1,2].includes(n.id)), phrase);
  for (const full of [packed(S.maxLoopNotes - phrase.length + 1), packed(509, 4), packed(513, 4)]) {
    const original = S.clone(full);
    assert.equal(Echo.merge(full, phrase), null);
    assert.deepEqual(full, original);
  }
});

test('a full free loop accepts existing notes across its seam but still rejects new ones', () => {
  const score = packed(S.maxLoopNotes - 2);
  S.putNote(score.loop, 0, 7.99);
  S.putNote(score.loop, 0, 2);
  const original = S.clone(score);
  const phrase = [{ id: 0, beat: 0 }, { id: 1, beat: 1 }, { id: 0, beat: 2 }];
  assert.equal(score.loop.notes.length, S.maxLoopNotes);
  assert.deepEqual(Echo.merge(score, phrase), original.loop);
  assert.equal(Echo.merge(score, [...phrase, { id: 3, beat: 3.5 }]), null);
  assert.deepEqual(score, original);
});
