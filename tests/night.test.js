const test=require('node:test');
const assert=require('node:assert/strict');
const S=require('../src/score.js');
const Radio=require('../src/radio.js');
const A=require('../src/arrange.js');
const {encode}=require('../src/midi.js');

test('Night Line opens with five distinct, through-composed arrangements',()=>{
  const keys=['transit','citrus','magnet','snow','tides'];
  const r=new Radio();
  assert.ok(r.load('night'));
  assert.equal(r.name,'Ночная линия');
  assert.equal(r.mixCode(),keys.join(','));
  assert.ok(Math.abs(r.total-403.47725221404)<.00001);
  const voices=new Set();
  for (const [i,t] of Radio.night.entries()) {
    assert.equal(r.current,t);
    assert.equal(t.id,keys[i]);
    assert.equal(t.score.bpm,[92,112,124,68,86][i]);
    assert.equal(t.beats,[128,128,160,96,128][i]);
    const s=t.score;
    const all=S.events(s,0,t.beats);
    assert.equal(t.beats,s.loop.length);
    assert.equal(all.length,s.loop.notes.length);
    assert.ok(all.length>=300);
    assert.equal(all[0].beat,0);
    assert.ok(all.at(-1).beat>=t.beats-4);
    for(const n of all) {
      voices.add(n.voice);
      assert.ok(n.velocity>0&&n.velocity<=1&&n.midi>=24&&n.midi<=96);
      if (n.voice===15) assert.ok(S.drums.includes(n.midi));
      else assert.equal(n.hold,n.gate*60/s.bpm);
      assert.ok(Math.abs(n.beat*960-Math.round(n.beat*960))<1e-6);
    }
    const lead=all.filter(n=>n.id===0);
    assert.ok(new Set(lead.map(n=>n.midi)).size>=9);
    assert.ok(new Set(lead.map(n=>n.gate)).size>=4);
    const saved=S.parseFile(JSON.stringify({orbita:1,score:s},null,2));
    assert.deepEqual(S.events(saved,0,t.beats),all);
    assert.deepEqual(encode(saved,all,t.beats),encode(s,all,t.beats));
    assert.equal(Radio.find(t.id),r.current);
    const cued=r.cue();
    assert.deepEqual(cued.score,Radio.night[(i+1)%5].score);
    r.pick(cued.index);
  }
  assert.equal(r.current.id,'transit');
  assert.deepEqual([...voices].sort((a,b)=>a-b),Array.from({length:16},(_,i)=>i));
});

test('pitches, articulations and kit choices survive conversion, tempo, folding and quantisation',()=>{
  const s=S.clone(S.presets[0]);
  const p=s.planets[0];
  const base=S.midi(s,p.degree);
  const loop=s.loop={...S.createLoop(),length:192,grid:0,solo:true};
  const expr={shift:-11,gate:1.75,drum:46,ignored:true};
  const n=S.putNote(loop,p.id,73.125,79,expr);
  assert.deepEqual(n,{id:p.id,beat:73.125,strength:79,shift:-11,gate:1.75,drum:46});
  assert.equal(S.events(s,73,74)[0].midi,base-11);
  s.bpm=120;
  assert.equal(S.events(s,73,74)[0].hold,.875);
  p.voice=15;
  p.drum=38;
  assert.equal(S.noteLabel(s,p),S.drumNames[1]);
  assert.equal(S.noteLabel(s,p,n),S.drumNames[3]);
  assert.equal(S.events(s,73,74)[0].midi,46);
  loop.grid=.5;
  S.quantizeLoop(loop);
  S.setLoopLength(loop,16);
  p.voice=2;
  assert.deepEqual(S.validate(s).loop.notes,[{...n,beat:9}]);
  assert.equal(S.events(s,9,10)[0].midi,base-11);
  assert.equal(S.sounding(s,p,{shift:48}),96);
  assert.equal(S.sounding(s,{...p,degree:-7},{shift:-48}),24);
  for (const expr of [{shift:49},{shift:.7},{gate:17},{gate:0},{gate:-1},{drum:0},{drum:88},{gate:NaN}]) {
    assert.equal(S.putNote(loop,0,1,100,expr),null);
    const bad=S.clone(s);
    Object.assign(bad.loop.notes[0],expr);
    assert.throws(()=>S.validate(bad));
  }
  assert.throws(()=>S.validate({...s,planets:[{...p,drum:35}]}));
  assert.equal(A.key('G#3'),A.key('Ab3'));
  assert.equal(A.key('C4'),60);
});

test('collision checking across a seam works even on unsorted, interleaved rows',()=>{
  const s=S.clone(S.presets[0]);
  s.loop={...S.createLoop(),notes:[{id:2,beat:7.999},{id:1,beat:0},{id:2,beat:.001}]};
  assert.throws(()=>S.validate(s));
  s.loop.notes[0].beat=7.85;
  assert.deepEqual(S.validate(s).loop.notes.map(n=>n.beat),[0,.001,7.85]);
});
