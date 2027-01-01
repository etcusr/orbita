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
      return {width:w,height:h,data:new Uint8ClampedArray(w*h*4)};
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
    window.OrbitaCovers.draw(target,Object.freeze(typeof name==='object'?name:{name,bpm}));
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

test('Station artwork follows its unsigned seed including zero across names and languages', () => {
  const draw=renderer(), another=renderer();
  const seeds=[0,1,2,3,4,5,6,7,0x80000000,0xffffffff];
  const signatures=new Set();
  for(const seed of seeds) {
    const score={name:'Радио',seed};
    const image=draw(score);
    signatures.add(image.signature);
    assert.equal(draw({name:'Radio',seed}),image);
    assert.equal(another({name:'Station',seed}).signature,image.signature);
    assert.notEqual(draw({name:'radio.'+seed}),image);
  }
  assert.equal(signatures.size,seeds.length);
  for(const seed of [-1,0x100000000,.5,'0',null]) {
    assert.equal(draw({name:'Сад',seed}),draw('Сад'));
  }
});

test('The two Classic editions share titles and keep distinct artwork and cache entries', () => {
  const draw=renderer(), another=renderer();
  const window={};
  vm.compileFunction(source,['window','document'])(window,{createElement:surface});
  const key=window.OrbitaCovers.key;
  const editions=new Set();
  for(const {name} of presets) {
    const notes=[{id:0,beat:0},{id:4,beat:1.75}];
    const original={name,loop:{notes}};
    const shifted={name,loop:{notes:[...notes,{id:5,beat:2,shift:0}]}};
    const held={name,loop:{notes:[{id:2,beat:0,gate:.25}]}};
    const oldImage=draw(original), performance=draw(shifted);
    assert.equal(key(original),key({name}));
    assert.notEqual(key(original),key(held));
    assert.equal(key(held),key(shifted));
    assert.equal(draw({name}),oldImage);
    assert.equal(draw(held),performance);
    assert.notEqual(oldImage.signature,performance.signature);
    assert.equal(another(held).signature,performance.signature);
    assert.equal(another(original).signature,oldImage.signature);
    editions.add(performance.signature);
    editions.add(oldImage.signature);
  }
  assert.equal(editions.size,16);
  for(const name of [tracks[0].score.name,'Собственная пьеса']) {
    assert.equal(draw({name,loop:{notes:[{gate:.5}]}}),draw({name}));
  }
  const station={name:presets[0].name,loop:{notes:[{shift:0}]},seed:0};
  assert.equal(draw(station),draw({name:'Radio',seed:0}));
});

// Run the actual worker program without a browser. Keep the delivery of
// messages and failures in our control, including replies after cancellation.
function station(mode) {
  const jobs=[],urls=new Map(),timers=new Set(),window={};
  class Worker {
    constructor(url) {
      if(mode==='blocked')throw Error('Workers blocked');
      this.blob=urls.get(url);
      jobs.push(this);
    }
    postMessage(seed) {this.seed=seed;}
    terminate() {this.closed=true;}
  }
  function OffscreenCanvas(width,height) {
    return Object.assign(surface(),{width,height});
  }
  const URL={
    createObjectURL(blob) {const url='blob:'+jobs.length;urls.set(url,blob);return url;},
    revokeObjectURL(url) {assert.ok(urls.delete(url));}
  };
  vm.runInNewContext(source.replace('/* small print */','PRINTED_ALBUM'),{
    window,document:{createElement:surface},URL,Blob,Worker,OffscreenCanvas:mode==='inline'?undefined:OffscreenCanvas,
    setTimeout(fn){timers.add(fn);return fn;},clearTimeout(fn){timers.delete(fn);}
  });
  const {draw,warm}=window.OrbitaCovers;
  function show(seed) {
    const target={width:192,height:192,getContext(){return this;},
      save(){},restore(){},setTransform(x){this.mirror=x<0;},drawImage(buffer){this.buffer=buffer;}};
    draw(target,{seed});
    return target;
  }
  function released() {
    assert.equal(urls.size,0);
    assert.equal(timers.size,0);
    assert.ok(jobs.every(job=>job.closed));
  }
  return {jobs,warm,show,released,timers,OffscreenCanvas};
}

test('A station prepaints the compact cover once and sends only the numeric seed',async()=>{
  const {jobs,warm,show,released,OffscreenCanvas}=station();
  assert.equal(warm({name:'No seed'}),false);
  assert.ok(warm({seed:0,name:'My private title'}));
  assert.ok(warm({seed:0}));
  assert.equal(jobs.length,1);
  const [job]=jobs;
  assert.equal(job.seed,0);
  const code=await job.blob.text();
  assert.doesNotMatch(code,/PRINTED_ALBUM|My private title/);
  let frame;
  const self={postMessage(data,transfer){
    assert.equal(transfer[0],data.image.data.buffer);
    frame=data;
  }};
  vm.runInNewContext(code,{self,OffscreenCanvas});
  self.onmessage({data:job.seed});
  assert.equal(frame.image.width,224);
  assert.equal(frame.image.height,224);
  job.onmessage({data:frame});
  released();
  assert.ok(warm({seed:0}));
  const art=show(0);
  assert.equal(art.mirror,frame.mirror);
  assert.equal(show(0).buffer,art.buffer);
  assert.equal(jobs.length,1);
});

test('A late reply cannot replace a new cover or a visible synchronous choice',()=>{
  const {jobs,warm,show,released}=station();
  warm({seed:44});
  const old=jobs[0].onmessage;
  warm({seed:0xffffffff});
  assert.ok(jobs[0].closed);
  const late=jobs[1].onmessage;
  old({data:null});
  assert.ok(!jobs[1].closed);
  const cover=show(0xffffffff);
  released();
  late({data:null});
  assert.equal(show(0xffffffff).buffer,cover.buffer);
  assert.ok(warm({seed:44}));
  warm(null);
  released();
});

test('Unavailable, failed or stalled cover workers release resources and keep the inline painter',()=>{
  for(const mode of ['inline','blocked','error','invalid','timeout']){
    const {jobs,timers,warm,show,released}=station(mode);
    warm({seed:17});
    if(mode==='error')jobs[0].onerror({});
    if(mode==='invalid')jobs[0].onmessage({data:{}});
    if(mode==='timeout')[...timers][0]();
    assert.equal(warm({seed:18}),false);
    released();
    if(mode==='error')assert.equal(show(17).buffer.width,224);
  }
});

test('Background and foreground covers share a single three-megapixel LRU budget',()=>{
  const {jobs,warm,show,released}=station();
  const image={width:224,height:224,data:new Uint8ClampedArray(224*224*4)};
  const capacity=Math.floor(3*1024*1024/(224*224));
  function submit(seed) {
    assert.ok(warm({seed}));
    jobs.at(-1).onmessage({data:{image,mirror:false}});
  }
  for(let i=0;i<capacity;i++)submit(i);
  const recent=show(0).buffer;
  submit(capacity);
  assert.equal(show(0).buffer,recent);
  assert.ok(warm({seed:0}));
  assert.equal(jobs.length,capacity+1);
  assert.ok(warm({seed:1}));
  assert.equal(jobs.length,capacity+2);
  warm(null);
  released();
});

test('A queue change prepaints the new choice before playback and cancels on repeat or exit',()=>{
  let active=true;
  const requested=[],art={dataset:{}};
  const context={
    OrbitaRadio:{album:[],night:[],windows:[],classics:[],sketches:[],duration:()=>60},
    OrbitaCovers:{
      key:s=>s.name,draw(){},warm(score){requested.push(score?.seed);return true;}
    },
    document:{
      body:{classList:{toggle(){}}},
      getElementById:id=>id==='art'?art:{setAttribute(){},style:{setProperty(){}}}
    }
  };
  context.window=context;
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/listening.js'),'utf8'),context);
  const current={score:{name:'Station',seed:5}};
  const radio={current,index:0,items:[current,{score:{seed:0}}],upcoming:()=>1};
  const player=Object.assign(Object.create(context.OrbitaListening.prototype),{
    radio,station:current,clock:{media:{},playing:false},active:()=>active,
    dock(){},state(){},metadata(){},tick(){}
  });
  player.refresh();
  radio.items[1]={score:{seed:33}};
  player.refresh();
  player.clock.playing=true;
  player.warmCover();
  assert.ok(!player.warming);
  radio.repeat=true;
  player.refresh();
  active=false;
  radio.repeat=false;
  player.refresh();
  assert.deepEqual(requested,[0,33,33,undefined,undefined]);
});
