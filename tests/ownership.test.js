// Deterministic ownership test. No browser, shaders or real pixels.
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

function probe(mode) {
  let created = 0, closed = 0, successfulDraws = 0;
  const noop = () => {};
  function fakeGL() {
    created++;
    let lost = false;
    const gl = {
      FRAMEBUFFER_COMPLETE: 101, LINK_STATUS: 102,
      getExtension(name) {
        if (name === 'KHR_parallel_shader_compile') return { COMPLETION_STATUS_KHR: 103 };
        if (name === 'WEBGL_lose_context') return { loseContext() {
          assert(!lost, 'The same context was closed twice');
          lost = true;
          closed++;
        }};
        return null;
      },
      getProgramParameter(p, key) {
        // Simulate a first live frame with the Metal pipeline still linking.
        if (key === 103) return false;
        if (key === 102) return mode !== 'link-error';
      },
      getProgramInfoLog: () => 'Test link failure',
      isContextLost: () => lost,
      checkFramebufferStatus: () => 101,
      createTexture: () => ({}), createProgram: () => ({}), createShader: () => ({}),
      createFramebuffer: () => ({}), getUniformLocation: () => ({}),
    };
    return new Proxy(gl, { get(t, key) { return t[key] ?? noop; } });
  }
  const context = {
    console: { warn: noop },
    document: { createElement: () => ({ getContext: fakeGL }) },
    performance: { now: () => 0 }
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../src/horizon.js'), 'utf8'), context);
  const Horizon = context.OrbitaHorizon;
  const live = new Horizon(), shot = new Horizon();
  const host = { drawImage() { successfulDraws++; } };
  const frame = { w: 390, h: 681, entering: true };
  live.bakeArgs([1, 1, 1]);
  if (mode === 'cancel') {
    live.dispose();
    assert.equal(created, closed);
    return { created, closed };
  }
  // The fake GL never reads a pixel. An upload only clears the two large CPU fields.
  live.install({ table: {}, sky: {}, grain: {}, sphere: {} });
  assert.equal(live.draw(host, frame), false);
  assert(shot.size, 'The fixed renderer should skip its own worker when shared is ready');
  if (mode === 'link-error') {
    live.dev.cpu = live.dev.light = { draw: noop, dispose: noop };
  }
  if (mode !== 'leave-pending') {
    shot.draw(host, { ...frame, entering: false, fixed: true, w: 1920, h: 1080 });
    shot.dispose();
    live.draw(host, { ...frame, entering: false });
    if (mode === 'photo') assert.equal(successfulDraws, 2);
  }
  const retained = !!(live.dev.rays.sphere || live.dev.rays.grain);
  const during = created - closed;
  live.dispose();
  assert.equal(created, 1);
  assert.equal(created, closed);
  if (mode === 'photo') assert.equal(during, 1);
  if (mode === 'link-error') {
    assert.equal(during, 0);
    assert(!retained);
  }
}

for (const mode of ['photo', 'link-error', 'leave-pending', 'cancel']) {
  test('Own one horizon context while a live program is still linking: ' + mode, () => probe(mode));
}
