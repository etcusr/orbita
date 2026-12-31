const test = require('node:test');
const assert = require('node:assert/strict');
const S = globalThis.OrbitaScore = require('../src/score.js');
const Transport = require('../src/transport.js');

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, a + ' != ' + b);

// Listen at the output of a controllable audio clock. A scheduled sound only
// counts once it actually starts, so re-scheduling a chord is allowed.
async function take(t, { grid = 1, bpm = 60, accompaniment = false } = {}) {
  const score = {
    ...S.presets[0], bpm,
    planets: [0, 1, 2].map(id => ({
      ...S.createPlanet(id), offset: 0, period: 4, hits: id === 2 ? [] : [1]
    })),
    loop: { ...S.createLoop(), grid, length: 4, solo: !accompaniment }
  };
  const page = globalThis.document = new EventTarget();
  const pending = new Set(), heard = [], flashes = [];
  let time = 0;
  const audio = {
    now: () => time, unlock: async () => {}, space() {},
    play(event, when) {
      const sound = { event, when };
      pending.add(sound);
      return () => pending.delete(sound);
    },
    cancel(from, hard) {
      for (const sound of pending) if (hard || sound.when >= from) pending.delete(sound);
    }
  };
  const clock = new Transport(audio, () => {}, error => { throw error; });
  t.after(() => {
    clock.pause();
    delete globalThis.document;
  });
  function tick() {
    clock.pump();
    for (const sound of pending) if (sound.when <= time) {
      heard.push(sound);
      pending.delete(sound);
    }
    clock.pulses((id, loop, age) => flashes.push({ id, loop, age }));
  }
  // One scheduler wakeup after a stall, or regular 25 ms windows.
  function jump(seconds) {
    time += seconds;
    tick();
  }
  function advance(seconds) {
    const until = time + seconds;
    while (time + .025 < until) jump(.025);
    jump(until - time);
  }
  async function resume() {
    await clock.play();
    time = clock.startTime;
    tick();
  }
  function perform(entry) {
    const beat = clock.beat;
    assert.ok(entry);
    clock.performed(entry, beat);
    // The pad monitors the live strike immediately, outside of the scheduler.
    audio.play({ ...S.note(score, score.planets[entry.id], beat), live:true }, time + .012);
    return entry.beat;
  }
  const strike = id => perform(S.putNote(score.loop, id, clock.beat));
  const playback = () => heard.filter(s => !s.event.live).map(s => s.event);
  clock.sync(score);
  await resume();
  return { score, clock, heard, flashes, page, advance, jump, resume, strike, perform, playback };
}

test('a forward-rounded strike sounds live once, then once per following turn', async t => {
  const a = await take(t);
  a.advance(.51);
  assert.equal(a.strike(0), 1);
  a.advance(.55);
  assert.equal(a.heard.length, 1);
  assert.equal(a.heard[0].event.live, true);
  assert.deepEqual(a.flashes, []);
  a.advance(8);
  assert.deepEqual(a.playback().map(e => e.beat), [5, 9]);
  assert.deepEqual(a.flashes.map(f => [f.id, f.loop]), [[0, true], [0, true]]);
});

test('a chord across the seam wraps to zero without replaying on the imminent downbeat', async t => {
  const a = await take(t, { grid:.5 });
  a.advance(3.8);
  for (const id of [2, 0, 1]) assert.equal(a.strike(id), 0);
  a.advance(.4);
  assert.deepEqual(a.heard.map(s => s.event.id), [2, 0, 1]);
  assert.equal(new Set(a.heard.map(s => s.when)).size, 1);
  a.advance(4);
  assert.deepEqual(a.playback().map(e => [e.id, e.beat, e.loopBeat]),
    [[0, 8, 0], [1, 8, 0], [2, 8, 0]]);
  assert.deepEqual(a.flashes.map(f => f.id), [0, 1, 2]);
});

test('a pause before the rounded onset preserves suppression, not wall time', async t => {
  const a = await take(t);
  a.advance(.51);
  a.strike(0);
  a.advance(.45);
  a.clock.pause();
  a.jump(90);
  near(a.clock.beat, .96);
  await a.resume();
  const resumed = a.clock.startTime;
  a.advance(4.1);
  assert.deepEqual(a.playback().map(e => e.beat), [5]);
  near(a.heard.at(-1).when, resumed + 4.04);
});

test('tempo edits inside the lookahead window retain suppression and retime the next turn', async t => {
  const a = await take(t);
  const start = a.clock.startTime;
  a.advance(.51);
  a.strike(1);
  a.advance(.45);
  a.score.bpm = 120;
  a.clock.sync(a.score);
  a.advance(2.1);
  assert.deepEqual(a.playback().map(e => [e.id, e.beat]), [[1, 5]]);
  near(a.heard.at(-1).when, start + .96 + (5 - .96) / 2);
});

test('recording over a queued orbital onset leaves the rest of the chord intact', async t => {
  const a = await take(t, { accompaniment:true });
  a.advance(.91);
  a.strike(0);
  a.advance(.2);
  assert.deepEqual(a.heard.map(s => [s.event.id, !!s.event.live]), [[0, true], [1, false]]);
  assert.deepEqual(a.flashes.map(f => [f.id, f.loop]), [[1, false]]);
  a.advance(4);
  assert.deepEqual(a.playback().map(e => [e.id, e.beat, !!e.loop]),
    [[1, 1, false], [0, 5, true], [1, 5, false]]);
});

test('a neighbouring strike of the same key survives replacing a pending onset', async t => {
  const a = await take(t, { grid:0, accompaniment:true });
  const neighbour = S.putNote(a.score.loop, 0, 1 + 1/32);
  a.score.loop.grid = .25;
  a.advance(.91);
  assert.equal(a.strike(0), 1);
  a.advance(.3);
  assert.deepEqual(a.playback().map(e => [e.id, e.beat]), [[1, 1], [0, neighbour.beat]]);
  assert.deepEqual(a.flashes.map(f => [f.id, f.loop]), [[1, false], [0, true]]);
});

test('performing an existing entry replaces its pending repeat for this lap alone', async t => {
  const a = await take(t);
  const entry = S.putNote(a.score.loop, 0, 1);
  a.advance(.91);
  assert.equal(S.putNote(a.score.loop, 0, a.clock.beat), null);
  a.perform(entry);
  a.advance(4.2);
  assert.deepEqual(a.score.loop.notes, [entry]);
  assert.equal(a.heard.length, 2);
  assert.deepEqual(a.playback().map(e => e.beat), [5]);
  assert.deepEqual(a.flashes.map(f => f.id), [0]);
});

test('an explicit rewind includes the recorded downbeat even just after a live strike', async t => {
  const a = await take(t);
  a.advance(3.8);
  a.strike(1);
  a.advance(.05);
  a.clock.sync(a.score, true);
  a.advance(.2);
  assert.deepEqual(a.playback().map(e => [e.id, e.beat]), [[1, 0]]);
});

test('background lookahead, a long stall and tab restoration never double or dump a take', async t => {
  const a = await take(t);
  a.advance(.51);
  a.strike(2);
  a.page.hidden = true;
  a.page.dispatchEvent(new Event('visibilitychange'));
  a.advance(.2);
  a.clock.sync(a.score);
  a.advance(.5);
  assert.deepEqual(a.playback(), []);
  a.jump(799.69);
  near(a.clock.beat, 800.9);
  assert.deepEqual(a.playback(), []);
  a.page.hidden = false;
  a.page.dispatchEvent(new Event('visibilitychange'));
  a.advance(4.2);
  assert.deepEqual(a.playback().map(e => e.beat), [801, 805]);
  assert.equal(a.flashes.length, 2);
  assert.ok(a.flashes.every(f => f.age >= 0 && f.age < 26));
});

test('a backward-rounded strike on return from a hidden tab plays on the first possible lap', async t => {
  const a = await take(t, { bpm:160 });
  const beat = 60/160;
  // At maximum tempo an uncapped 1.4 s hidden schedule reaches into the
  // next turn. Only after returning does the player add the downbeat.
  a.advance(.29 * beat);
  a.page.hidden = true;
  a.page.dispatchEvent(new Event('visibilitychange'));
  a.advance(.07 * beat);
  a.page.hidden = false;
  a.page.dispatchEvent(new Event('visibilitychange'));
  a.advance(.13 * beat);
  near(a.clock.beat, .49);
  assert.equal(a.strike(2), 0);
  a.advance(8 * beat);
  assert.deepEqual(a.playback().map(e => e.beat), [4, 8]);
  assert.deepEqual(a.flashes.map(f => f.id), [2, 2]);
});
