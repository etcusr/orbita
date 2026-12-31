const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../src/score.js');

test('each original plays immediately, round-trips and fits the editor', () => {
  assert.equal(S.presets.length,8);
  for (const score of S.presets) {
    assert.deepEqual(S.validate(score),score);
    const notes = S.events(score,0,96);
    assert.equal(notes[0].beat,0);
    for (const p of score.planets) {
      assert.ok(notes.some(e=>e.id===p.id));
      for (const e of notes.filter(e=>e.id===p.id)) {
        if (e.loop) assert.ok(score.loop.notes.some(n=>n.id===p.id && Math.abs(e.beat%score.loop.length-n.beat)<1e-7));
        else {
          const pos = S.angleAt(p,e.beat) * p.period;
          assert.ok(p.hits.some(step=>Math.abs(pos-step)<1e-7));
        }
        assert.ok(e.velocity>0 && e.velocity<=1);
      }
    }
  }
});

test('one continuous export and irregular live scheduling windows agree on note boundaries', () => {
  const score=S.clone(S.presets[0]);
  S.setPeriod(score.planets[1],20,3.8743);
  const cuts=[0,.05,.68,1.125,2.5,2.500001,6,9,10.122,19,23.5,32,63.9,95.99,96];
  const sliced=cuts.slice(1).flatMap((b,i)=>S.events(score,cuts[i],b));
  assert.deepEqual(sliced,S.events(score,0,96));
  assert.equal(S.events(score,0,0).length,0);
  assert.ok(sliced.every(e=>e.beat>=0 && e.beat<96));
});

test('period edits preserve position at the edit time with unique, quantized hits',()=>{
  const p=S.createPlanet(0);
  p.hits=[0,1,2,3,4,5,6,7];
  const t=42.2;
  for (const next of [4,32,12,24,16,6,20,8]) {
    const angle=S.angleAt(p,t);
    S.setPeriod(p,next,t);
    assert.ok(Math.abs(S.angleAt(p,t)-angle)<1e-10);
    assert.equal(new Set(p.hits).size,p.hits.length);
    assert.ok(p.hits.every(h=>Number.isInteger(h)&&h>=0&&h<next));
  }
});

test('pitch spans three octaves in every scale, including degrees below tonic',()=>{
  for (let key=0; key<12; key++) for (let scale=0; scale<4; scale++) {
    const s={key,scale};
    assert.equal(S.midi(s,-7),36+key);
    assert.equal(S.midi(s,14),72+key);
    for (let d=-7;d<14;d++) assert.ok(S.midi(s,d+1)>S.midi(s,d));
  }
  assert.equal(S.pitch(S.presets[0],-1),'C3');
  assert.equal(S.pitch(S.presets[0],-7),'D2');
});

test('muting, zero gain and an empty rhythm silence the same track',()=>{
  const score=S.clone(S.presets[0]);
  const p=score.planets[0];
  const silent=()=>!S.events(score,0,16).some(e=>e.id===p.id);
  assert.equal(silent(),false);
  p.muted=true;
  assert.equal(silent(),true);
  p.muted=false; p.volume=0;
  assert.equal(silent(),true);
  p.volume=75;
  for (const step of [...p.hits]) S.toggle(p,step);
  assert.equal(silent(),true);
  S.toggle(p,0);
  assert.equal(silent(),false);
});

test('seeded generator always produces playable, importable arrangements',()=>{
  let seed=327;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const names=new Set();
  for (let i=0;i<1000;i++) {
    const s=S.generate(rand);
    names.add(s.name);
    assert.deepEqual(S.validate(s),s);
    assert.equal(S.events(s,0,1)[0].beat,0);
  }
  assert.ok(names.size>40);
});

test('reject malformed files, keep only the score fields and detach arrays',()=>{
  const s=S.clone(S.presets[0]);
  const p=s.planets[0];
  for (const bad of [null,{}, {bpm:NaN},{bpm:161},{key:-1},{scale:4},{space:101},{name:'  '},
    {name:'a\tb'},{planets:[]},{planets:[p,p]}, {planets:Array(9).fill(p)}]) {
    assert.throws(()=>S.validate(!bad||!Object.keys(bad).length?bad:{...s,...bad}));
  }
  for(const bad of [{period:0},{offset:p.period},{offset:NaN},{volume:Infinity},{voice:S.voices.length},{id:-1},
    {degree:15},{muted:0},{hits:[2,2]},{hits:[p.period]},{hits:[.25]}]) {
    assert.throws(()=>S.validate({...s,planets:[{...p,...bad}]}));
  }
  const clean=S.validate({...s,ignored:1});
  assert.equal(clean.ignored,undefined);
  clean.planets[0].hits.length=0;
  assert.ok(p.hits.length);
});

test('postcard import reads the composition alone and never evaluates HTML',()=>{
  delete globalThis.imported;
  const obj=JSON.stringify({orbita:1,score:S.presets[2],message:'unused'});
  const postcard='<!doctype html><script>globalThis.imported=true;</script><script id="letter" type="application/json">'+obj+'</script>';
  assert.deepEqual(S.parseFile(postcard),S.presets[2]);
  assert.deepEqual(S.parseFile(obj),S.presets[2]);
  assert.equal(globalThis.imported,undefined);
  for (const bad of ['','<!doctype html><div>','{"orbita":2}',postcard.slice(0,-5),'null']) {
    assert.throws(()=>S.parseFile(bad));
  }
});

test('version 1 scores without a loop keep their exact shape through a draft, file and postcard',()=>{
  const original=S.presets.filter(s=>!s.loop);
  assert.equal(original.length,7);
  assert.deepEqual(original.at(-1),require('../examples/first-light.json').score);
  for (const piece of original) {
    const json=JSON.stringify({orbita:1,score:piece});
    const card='<!doctype html><script id="letter" type="application/json">'+json+'</script>';
    for (const loaded of [S.validate(S.clone(piece)),S.parseFile(json),S.parseFile(card)]) {
      assert.equal(Object.hasOwn(loaded,'loop'),false);
      assert.deepEqual(loaded,piece);
      assert.deepEqual(S.events(loaded,0,96),S.events({...piece,loop:S.createLoop()},0,96));
    }
  }
});

test('the four new pitched instruments follow the drum kit without inheriting percussion',()=>{
  assert.equal(S.voices.length,20);
  assert.deepEqual(S.voices.slice(15),['Ударные','Флюгельгорн','Тенор-саксофон','Гитара','Челеста']);
  const score=S.clone(S.presets[0]);
  score.loop={...S.createLoop(),solo:true};
  score.planets=score.planets.slice(0,5).map((p,id)=>({...p,voice:id+15,drum:42}));
  for(const p of score.planets) assert.ok(S.putNote(score.loop,p.id,.25,82,{shift:2,gate:.625,drum:46}));
  const restored=S.parseFile(JSON.stringify({orbita:1,score}));
  assert.deepEqual(restored,score);
  const hits=S.events(restored,0,1);
  assert.deepEqual(hits.map(n=>n.voice),[15,16,17,18,19]);
  assert.equal(hits[0].midi,46);
  for (const n of hits.slice(1)) {
    const p=score.planets[n.id];
    assert.equal(n.midi,S.midi(score,p.degree)+2);
    assert.equal(S.noteLabel(score,p),S.pitch(score,p.degree));
    assert.equal(n.hold,.625*60/score.bpm);
  }
  for(const voice of [19.5,20,255]) {
    score.planets[0].voice=voice;
    assert.throws(()=>S.validate(score));
  }
});
