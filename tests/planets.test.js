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

function render(id, lightX, seconds, lightY = 0, renderer = draw) {
  const layers = [];
  const ctx = {
    globalAlpha: 1,
    save() {}, restore() {}, rotate() {}, translate() {}, fillRect() {},
    createRadialGradient() { return { addColorStop() {} }; },
    drawImage({pixels: { width, height, data }}) {
      layers.push({ width, height, data: data.slice() });
    }
  };
  renderer(ctx, id, 0, 0, 48, lightX, lightY, seconds);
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

test('A cut midway through surface preparation and a finished preload give the same pixels', () => {
  const fresh = {};
  let now = 0;
  const clock = { now: () => ++now };
  vm.compileFunction(source, ['window', 'document', 'performance'])(fresh, document, clock);
  const { prime, draw: prepared } = fresh.PlanetArt;
  const ids = [3, 5, 6];
  // Interrupt a partly generated ocean, then request the exact surface.
  assert.equal(prime(ids, 11), false);
  assert.deepEqual(render(3, -.8, 3.2, .6, prepared), render(3, -.8, 3.2, .6));
  let passes = 0;
  while (!prime(ids, now + 23)) assert.ok(++passes < 200);
  assert.ok(passes > 1);
  for (const id of ids) {
    assert.deepEqual(render(id, .8, 7.1, -.6, prepared), render(id, .8, 7.1, -.6));
  }
  const end = now;
  assert.ok(prime(ids, end));
  assert.equal(now, end);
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

test('The antialiased limb has a transparent gutter on all four sides', () => {
  for (let id = 0; id < 8; id++) {
    const [{width, height, data}] = render(id, 1, 0);
    const alpha = (x, y) => data[(y * width + x) * 4 + 3];
    let soft = 0;
    for (let x = 0; x < width; x++) {
      assert.equal(alpha(x, 0) + alpha(x, height-1) + alpha(0, x) + alpha(width-1, x), 0);
      for (let y = 0; y < height; y++) {
        const a = alpha(x, y);
        if (a > 0 && a < 255) soft++;
      }
    }
    assert.ok(soft > 2 * width, 'A continuous antialiased outline for ' + id);
  }
});

function peakChange(a, b) {
  let peak = 0;
  for (let i = 0; i < a.data.length; i++) peak = Math.max(peak, Math.abs(a.data[i] - b.data[i]));
  return peak;
}

test('At grazing incidence the ring shadow moves without shimmering across the giant', () => {
  const frame = angle => render(4, Math.cos(angle), 0, Math.sin(angle))[0];
  // Hold rotation still. A small change in light direction used to switch
  // whole pixels between sun and shadow near each equinox.
  let movement = 0;
  for (const angle of [-.57, -.40, -.31, -.23, -.17, 2.61, 2.66, 2.77]) {
    movement = Math.max(movement, peakChange(frame(angle), frame(angle + .002)));
  }
  assert.ok(movement > 3 && movement < 14, 'Peak shadow movement ' + movement);
});

test('The ocean, giant and retrograde moon cross the texture seam continuously', () => {
  for (const [id, period] of [[3, 82], [4, 49], [7, 70]]) {
    const frame = t => render(id, -.8, t, -.6)[0];
    assert.deepEqual(frame(0).data, frame(period).data);
    const delta = peakChange(frame(period - 1/240), frame(period + 1/240));
    assert.ok(delta > 0 && delta < 12, 'Change across a turn for ' + id + ' is ' + delta);
  }
});

test('Close-ups also work without WebGL, stay periodic and preserve the original miniature', () => {
  const portrait=window.PlanetArt.portrait;
  for(let id=0;id<8;id++) {
    const miniature=render(id,1,0)[0];
    const frame=(x,angle)=>render(id,x,angle,0,portrait)[0];
    const initial=frame(1,0);
    assert.ok(initial.width>miniature.width&&initial.height>miniature.height);
    assert.ok(contrast(initial)>10&&contrast(frame(-1,0))<-10);
    assert.notDeepEqual(frame(1,.7).data,initial.data);
    assert.deepEqual(frame(1,2*Math.PI).data,initial.data);
    assert.deepEqual(render(id,1,0)[0].data,miniature.data);
  }
});

test('The isolated planet worker transfers exactly the fallback materials and no score', () => {
  const {factory, args}=window.PlanetArt.materials;
  const [inner,outer,palettes]=args();
  assert.equal(palettes.length,8);
  const Relief=vm.runInNewContext('('+factory+')()');
  const relief=new Relief();
  relief.build(inner, outer, palettes);
  const transfer=[], tiles=relief.tiles(transfer);
  assert.deepEqual(Object.keys(tiles),['volume','ice','colors','pits']);
  assert.deepEqual(transfer.map(x=>x.byteLength),[32**3*4,1024*4,1024*8*3,1280*640*2]);
  const received=structuredClone(tiles,{transfer});
  assert.ok(transfer.every(x=>x.byteLength===0));
  const local=factory();
  assert.deepEqual(received.volume,local.atmosphere());
  assert.deepEqual(received.ice,local.iceProfile(inner,outer));
  assert.deepEqual(received.pits,local.impacts(1280));
  for (const [i,palette] of palettes.entries()){
    const colors=new Uint8Array(local.math.ramp(palette));
    assert.deepEqual(received.colors.subarray(i*3072,(i+1)*3072),colors);
  }
  assert.ok(received.pits.some(value=>value<60)&&received.pits.some(value=>value>156));
});
