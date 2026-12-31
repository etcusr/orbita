'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {presets} = require('../src/score.js');
const {tracks,windows,night} = require('../src/album.js');
const source = fs.readFileSync(require.resolve('../src/covers.js'), 'utf8');

// Check the procedural pixels and vector coordinates without depending on
// platform-specific path rasterisation, font rendering or a desktop session.
function surface() {
  let signature = 901, depth = 0;
  function geometry(...args) {
    for (const n of args) {
      if (!Number.isFinite(n)) assert.fail('Non-finite cover coordinate');
      signature = Math.imul(signature ^ Math.round(n * 10), 16777619);
    }
  }
  function gradient(...args) {
    geometry(...args);
    return {addColorStop(t) { assert.ok(t >= 0 && t <= 1); }};
  }
  const context = {
    scale:geometry, translate:geometry, rotate:geometry,
    ellipse:geometry, moveTo:geometry, lineTo:geometry, roundRect:geometry,
    bezierCurveTo:geometry, quadraticCurveTo:geometry, fillRect:geometry,
    createRadialGradient:gradient, createLinearGradient:gradient,
    beginPath() {}, closePath() {}, fill() {}, stroke() {},
    save() { depth++; }, restore() { depth--; },
    getImageData(x,y,w,h) {
      geometry(x,y,w,h);
      return {data:new Uint8ClampedArray(w*h*4)};
    },
    putImageData({data},x,y) {
      geometry(x,y);
      for (let j=0;j<data.length;j+=29) signature = Math.imul(signature ^ data[j], 16777619);
    }
  };
  return {
    getContext() { return context; },
    get signature() { assert.equal(depth,0); return signature; }
  };
}

function renderer() {
  const window = {};
  vm.compileFunction(source,['window','document'])(window,{createElement:surface});
  return (name, size=42, bpm=60) => {
    let sourceImage, depth = 0;
    const target = {
      width:size, height:size, getContext() { return this; },
      save() { depth++; }, restore() { depth--; }, setTransform() {},
      drawImage(buffer,x,y,w,h) {
        assert.deepEqual([x,y,w,h],[0,0,size,size]);
        assert.equal(buffer.width,buffer.height);
        assert.ok(buffer.width >= size);
        sourceImage = buffer;
      }
    };
    window.OrbitaCovers.draw(target,Object.freeze({name,bpm}));
    assert.equal(depth,0);
    return sourceImage;
  };
}

test('Each score and consecutively numbered save has its own reproducible miniature', () => {
  const titles = [...[...tracks,...windows,...night].map(t=>t.score.name), ...presets.map(p=>p.name),
    'Лагуна 1', 'Лагуна 2', 'Лагуна 3', 'Солнечный свет', 'Луна'];
  const first = renderer(), second = renderer();
  const images = titles.map(name=>first(name).signature);
  assert.equal(new Set(images).size,titles.length);
  for (let i=titles.length-1;i>=0;i--) assert.equal(second(titles[i],42,94).signature,images[i]);
});

test('The queue reuses artwork by title and keeps high-resolution player artwork separate', () => {
  const draw = renderer();
  const tiny = draw('Бумажный змей');
  assert.equal(draw('Бумажный змей'.normalize('NFD'),42,105),tiny);
  const player = draw('Бумажный змей',512);
  assert.notEqual(player,tiny);
  assert.equal(draw('Бумажный змей',512),player);
  assert.equal(draw('Бумажный змей'),tiny);
});
