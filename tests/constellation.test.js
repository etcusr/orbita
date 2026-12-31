'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const OrbitaLights = require('../src/constellation.js');
const Score = require('../src/score.js');

// Capture the Canvas drawing commands, including subpaths cut by an eclipse.
// Unlike screenshots these are independent of device scale and rasterizer.
const sky = {cx:300, cy:200, radius:40, scale:1, mode:'constellation', reduce:false};
const bodies = [
  {p:{id:0}, x:100, y:200, r:15, color:'#fac181', a:.5, orbit:{rx:200, ry:120, slope:0}},
  {p:{id:1}, x:520, y:200, r:23, color:'#ff8861', a:0, orbit:{rx:220, ry:100, slope:0}},
  {p:{id:2}, x:130, y:340, r:25, color:'#68e0d1'}
];

function render(lights, at, options = {}, positions = bodies) {
  const commands = [], paths = [];
  let depth = 0, path;
  function geometry(...values) {
    assert.ok(values.every(Number.isFinite));
    commands.push(values);
  }
  function gradient(...values) {
    geometry(...values);
    return {addColorStop(t, color) {
      assert.ok(t >= 0 && t <= 1);
      commands.push([t, color]);
    }};
  }
  const ctx = {
    createLinearGradient:gradient, createRadialGradient:gradient,
    save() { depth++; }, restore() { depth--; },
    set globalAlpha(value) {
      assert.ok(value >= 0 && value <= 1);
      commands.push(value);
    },
    beginPath() { path = []; }, closePath() {},
    moveTo(x, y) { path.push(['M', x, y]); geometry(x, y); },
    lineTo(x, y) { path.push(['L', x, y]); geometry(x, y); },
    stroke() { paths.push(path); }, fill() { commands.push('fill'); },
    fillRect:geometry,
  };
  lights.draw(ctx, positions, at, {...sky, ...options});
  assert.equal(depth, 0);
  return {commands, paths};
}

test('A silent frame is empty. A live note outlasts a normal strike and still fades on pause', () => {
  const lights = new OrbitaLights();
  assert.equal(lights.active(0), false);
  assert.deepEqual(render(lights, 0).commands, []);
  lights.flash(2, 100);
  assert.equal(lights.active(99), false);
  assert.equal(lights.active(100), true);
  assert.ok(render(lights, 100).commands.length > 0);
  assert.notDeepEqual(render(lights, 350), render(lights, 800));
  assert.equal(lights.active(2900), false);
  lights.clear();
  lights.flash(2, 100, true);
  assert.equal(lights.active(2900), true);
  assert.equal(lights.active(4000), false);
  assert.deepEqual(render(lights, 4000).commands, []);
});

test('Two notes draw one thread behind the sun. Trails, hidden bodies and repeats do not add threads', () => {
  const lights = new OrbitaLights();
  lights.flash(0, 0);
  lights.flash(0, 150);
  assert.equal(render(lights, 200).paths.length, 0);
  lights.flash(1, 360);
  const thread = render(lights, 950).paths[0];
  assert.deepEqual(thread.map(cmd => cmd[0]), ['M', 'L', 'M', 'L']);
  assert.ok(thread[1][1] <= sky.cx - sky.radius);
  assert.ok(thread[2][1] >= sky.cx + sky.radius);
  assert.equal(render(lights, 950, {mode:'trails'}).paths.length, 0);
  assert.equal(render(lights, 950, {}, bodies.slice(1)).paths.length, 0);
  lights.flash(2, 5000);
  assert.equal(render(lights, 5050).paths.length, 0);
});

test('Playback and offline export agree regardless of how many frames were drawn', () => {
  const song = Score.presets[0];
  const lights = new OrbitaLights();
  function sequence(animate) {
    lights.clear();
    for (const note of Score.events(song, 0, 1.8)) {
      const ms = note.beat * 60000 / song.bpm;
      lights.flash(note.id, ms);
      if (animate) {
        render(lights, ms);
        render(lights, ms + 24);
      }
    }
    return render(lights, 1510);
  }
  const playback = sequence(true);
  assert.ok(playback.commands.length > 0);
  assert.deepEqual(playback, sequence(false));
  assert.deepEqual(playback, render(lights, 1510));
});

test('Turning off effects, reducing motion or clearing state removes all afterglow', () => {
  for (const stop of [{mode:'off'}, {reduce:true}, null]) {
    const lights = new OrbitaLights();
    lights.flash(1, 0);
    lights.flash(2, 90, true);
    if (!stop) lights.clear();
    assert.deepEqual(render(lights, 100, stop).commands, []);
    assert.equal(lights.active(100), false);
    assert.deepEqual(render(lights, 120).commands, []);
  }
});

test('An arbitrarily long stream of chords has bounded state and can be stopped', () => {
  const lights = new OrbitaLights();
  for (let i = 0; i < 50000; i++) lights.flash(i % 8, i, true);
  assert.ok(lights.notes.size <= 8 && lights.links.length <= 6);
  assert.ok(render(lights, 50200).commands.length > 0);
  assert.equal(lights.active(55000), false);
  lights.clear();
  assert.deepEqual(render(lights, 50200).commands, []);
});
