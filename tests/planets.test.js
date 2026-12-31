'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

// Capture the renderer's actual pixel buffers before Canvas scales and
// composites them. This tests lighting and rotation without a GPU or a DOM.
const window = {};
const document = {
  createElement() {
    return {
      getContext() { return this; },
      createImageData(width, height) {
        return { width, height, data: new Uint8ClampedArray(width * height * 4) };
      },
      putImageData(pixels) { this.pixels = pixels; }
    };
  }
};
const source = fs.readFileSync(require.resolve('../src/planets.js'), 'utf8');
vm.compileFunction(source, ['window', 'document'])(window, document);
const { draw, color } = window.PlanetArt;

function render(id, lightX, seconds) {
  const layers = [];
  const ctx = {
    globalAlpha: 1,
    save() {}, restore() {}, rotate() {}, translate() {}, fillRect() {},
    createRadialGradient() { return { addColorStop() {} }; },
    drawImage({pixels: { width, height, data }}) {
      layers.push({ width, height, data: data.slice() });
    }
  };
  draw(ctx, id, 0, 0, 48, lightX, 0, seconds);
  return layers;
}

function contrast({ width, height, data }) {
  let total = 0;
  for (let p = 0; p < data.length; p += 4) {
    const sign = (p / 4) % width < width / 2 ? -1 : 1;
    total += sign * (data[p] + data[p + 1] + data[p + 2]) * data[p + 3];
  }
  return total / (width * height * 3 * 255);
}

test('Each planet turns toward the light and returns to the same texture at time zero', () => {
  for (let id = 0; id < 8; id++) {
    assert.match(color(id), /^#[\da-f]{6}$/i);
    const [west] = render(id, -1, 0);
    const [east] = render(id, 1, 0);
    const [later] = render(id, 1, 15);
    const [reset] = render(id, 1, 0);
    assert.ok(contrast(west) < -10 && contrast(east) > 10, 'Light direction for ' + id);
    assert.notDeepEqual(later.data, east.data, 'Axial rotation for ' + id);
    assert.deepEqual(reset.data, east.data, 'Deterministic reset for ' + id);
  }
});

test('The ringed giant casts a moving shadow across transparent ring gaps', () => {
  const [giant, west] = render(4, -1, 0);
  const [, east] = render(4, 1, 0);
  assert.ok(west.width > 2 * giant.width && west.height < giant.height);
  assert.ok(contrast(west) < 0 && contrast(east) > 0);
  const centre = (west.height / 2) * west.width + west.width / 2;
  const profile = Array.from({length: west.width / 2}, (_, i) => west.data[4 * (centre + i) + 3]);
  const inner = profile.findIndex(a => a > 160);
  const gap = profile.findIndex((a, i) => i > inner && a < 20);
  assert.ok(inner > 0 && gap > inner && profile.slice(gap).some(a => a > 100));
});
