const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../src/score.js');
const album = require('../src/album.js');
const Radio = require('../src/radio.js');

const ids = items => items.map(item=>item.id);
const near = (a,b) => assert.ok(Math.abs(a-b)<1e-8, a+' != '+b);
const sketch = () => S.clone(S.presets[0]);

test('the default album and classic collection retain stable, distinct public IDs',()=>{
  const radio=new Radio();
  assert.equal(radio.source,'album');
  assert.equal(radio.name,album.name);
  assert.equal(radio.current,album.tracks[0]);
  assert.equal(radio.autoplay,true);
  assert.equal(radio.paused,false);
  assert.equal(radio.repeat,false);
  assert.equal(radio.position,0);
  assert.equal(radio.upcoming(-1),radio.length-1);
  assert.equal(radio.upcoming(-radio.length*4-1),radio.length-1);
  const all=[...Radio.album,...Radio.classics];
  assert.equal(new Set(ids(all)).size,all.length);
  for (const track of all) {
    assert.equal(Radio.find(track.id),track);
    assert.ok(S.events(track.score,0,track.beats).length);
    near(Radio.duration(track),track.beats*60/track.score.bpm);
  }
  for (const [source,items] of [['classic',Radio.classics],['album',Radio.album]]) {
    radio.repeat=true;
    radio.position=19;
    assert.ok(radio.load(source));
    assert.equal(radio.source,source);
    assert.deepEqual(radio.items,items);
    assert.notEqual(radio.items,items);
    assert.equal(radio.repeat,false);
    assert.equal(radio.position,0);
    assert.equal(radio.index,0);
    const saved=radio.serialize(true);
    assert.deepEqual(saved.items,ids(items));
    assert.equal(new Radio(saved).source,source);
  }
});

test('following a public link keeps an existing mix or opens the matching collection',()=>{
  const radio=new Radio({items:['polar','garden','kite'],index:2,repeat:true,position:23});
  assert.equal(radio.source,'mix');
  const before=radio.serialize(true);
  assert.equal(radio.link('retired'),false);
  assert.deepEqual(radio.serialize(true),before);
  assert.ok(radio.link('garden'));
  assert.equal(radio.index,1);
  assert.deepEqual(ids(radio.items),before.items);
  assert.equal(radio.position,0);
  assert.equal(radio.repeat,false);
  for (const [id,source] of [['midnight','classic'],['water','album']]) {
    assert.ok(radio.link(id));
    assert.equal(radio.source,source);
    assert.equal(radio.current,Radio.find(id));
  }
});

test('a saved mix and its playback cues remain independent of edits to either copy',()=>{
  const radio=new Radio();
  const draft=S.clone(album.tracks[2].score);
  draft.name='Мой набросок';
  const expected=S.clone(draft);
  assert.ok(radio.add(draft));
  const index=radio.length-1;
  assert.ok(radio.pick(index));
  radio.repeat=true;
  radio.paused=true;
  radio.autoplay=false;
  radio.position=14.75;
  draft.name='Изменено';
  draft.planets[0].hits.length=0;
  draft.loop.notes[0].strength=1;
  const cue=radio.cue();
  assert.equal(cue.index,index);
  assert.equal(cue.beats,radio.current.beats);
  assert.deepEqual(cue.score,expected);
  cue.score.loop.notes.length=0;
  cue.score.planets[1].muted=true;
  assert.deepEqual(radio.current.score,expected);
  const state=radio.serialize(false);
  assert.deepEqual(state.items.slice(0,index),ids(album.tracks));
  assert.deepEqual(state.items[index],{score:expected});
  const restored=new Radio(state);
  assert.deepEqual(restored.serialize(false),state);
  assert.equal(restored.position,14.75);
  assert.equal(restored.autoplay,false);
  assert.equal(restored.paused,true);
  assert.equal(restored.repeat,true);
  state.items[index].score.loop.notes.length=0;
  restored.current.score.planets[0].hits.length=0;
  assert.deepEqual(restored.current.score.loop,expected.loop);
  assert.deepEqual(radio.current.score,expected);
  radio.repeat=false;
  const next=radio.cue();
  assert.equal(next.index,0);
  assert.notEqual(next.score,album.tracks[0].score);
  next.score.loop.notes.length=0;
  assert.ok(album.tracks[0].score.loop.notes.length);
  assert.equal(radio.index,index);
  assert.equal(radio.position,14.75);
});

test('custom entries play complete takes, including very slow extended performances',()=>{
  const slow=sketch(), fast=sketch();
  slow.bpm=40;
  fast.bpm=160;
  slow.loop={...S.createLoop(),length:96,solo:true,notes:[{id:1,beat:95.75,strength:30}]};
  fast.loop={...S.createLoop(),length:4};
  const radio=new Radio();
  assert.ok(radio.load('mine',[slow,fast,sketch()]));
  assert.equal(radio.source,'mix');
  assert.deepEqual(radio.items.map(t=>t.beats),[96,140,64]);
  near(radio.total,144+52.5+64*60/72);
  assert.deepEqual(radio.items.map(t=>S.events(t.score,0,t.beats).length>0),[true,true,true]);
  slow.loop.notes.length=0;
  assert.equal(radio.current.score.loop.notes.length,1);
});

test('broken or silent library entries are skipped without replacing a playable queue',()=>{
  const radio=new Radio({items:['garden','tram'],index:1,position:3.75,repeat:true});
  const muted=sketch(), empty=sketch(), silent=sketch();
  for (const p of muted.planets) p.muted=true;
  for (const p of silent.planets) p.volume=0;
  empty.loop={...S.createLoop(),solo:true};
  const invalid=[null,{},'water',muted,empty,silent,{...sketch(),bpm:0}];
  const original=radio.serialize(true);
  for (const entry of invalid) assert.equal(radio.add(entry),false);
  for (const library of [null,{},[],invalid]) assert.equal(radio.load('mine',library),false);
  assert.equal(radio.load('unknown'),false);
  assert.deepEqual(radio.serialize(true),original);
  assert.ok(radio.load('mine',[muted,sketch(),null,empty]));
  assert.equal(radio.length,1);
  assert.deepEqual(radio.current.score,sketch());
});

test('recovery skips retired IDs and damaged entries without moving the playhead to a different piece',()=>{
  const items=['retired','water',{score:{}},null,'kite','garden'];
  const radio=new Radio({items,index:4,position:19.25});
  assert.deepEqual(ids(radio.items),['water','kite','garden']);
  assert.equal(radio.index,1);
  assert.equal(radio.current.id,'kite');
  assert.equal(radio.position,19.25);
  for (const index of [0,2,3,6,1.2,-1,'4',NaN]) {
    const reset=new Radio({items,index,position:21});
    assert.equal(reset.current.id,'water');
    assert.equal(reset.position,0);
  }
  for (const position of [null,-1,96,Infinity,NaN,'7']) {
    assert.equal(new Radio({items,index:4,position}).position,0);
  }
  for (const state of [null,42,{}, {items:'water'}, {items:['retired'],index:2,position:8},
    {items:[{},false,null],repeat:'yes',paused:1,autoplay:'false'}]) {
    assert.deepEqual(new Radio(state).serialize(true),new Radio().serialize(true));
  }
});

test('all move combinations preserve the selected occurrence, even with repeated IDs',()=>{
  const items=['water','kite','water','garden','tram','kite'];
  for (let index=0;index<items.length;index++) {
    for (let from=0;from<items.length;from++) {
      for (let to=0;to<items.length;to++) {
        const radio=new Radio({items,index,position:12.25});
        const order=items.map((_,i)=>i);
        const [moved]=order.splice(from,1);
        order.splice(to,0,moved);
        assert.equal(radio.move(from,to),from!==to);
        assert.deepEqual(ids(radio.items),order.map(i=>items[i]));
        assert.equal(radio.index,order.indexOf(index));
        assert.equal(radio.position,12.25);
      }
    }
  }
});

test('deleting neighbours preserves time, deleting the current item picks its successor and wraps',()=>{
  const radio=new Radio({items:['polar','kite','tram','garden','water'],index:2,position:50});
  assert.ok(radio.remove(0));
  assert.ok(radio.remove(radio.length-1));
  assert.equal(radio.current.id,'tram');
  assert.equal(radio.position,50);
  assert.ok(radio.remove(radio.index));
  assert.equal(radio.current.id,'garden');
  assert.equal(radio.position,0);
  radio.position=3;
  assert.ok(radio.remove(radio.index));
  assert.equal(radio.current.id,'kite');
  assert.equal(radio.position,0);
  assert.equal(radio.remove(0),false);
  assert.equal(radio.upcoming(),0);
  assert.equal(radio.cue().index,0);
});

test('shuffle keeps the playing item and all copies, resets repeat and changes an unchanged draw',()=>{
  for (const index of [0,2,5]) {
    const radio=new Radio({items:['kite','garden','tram','water','kite','polar'],index,repeat:true,position:1});
    const current=radio.current;
    const original=ids(radio.items);
    const total=radio.total;
    radio.shuffle(()=>.999999);
    assert.equal(radio.index,0);
    assert.equal(radio.current,current);
    assert.equal(radio.position,1);
    assert.equal(radio.repeat,false);
    assert.notDeepEqual(ids(radio.items),original);
    assert.deepEqual(ids(radio.items).sort(),original.sort());
    near(radio.total,total);
  }
});

test('the queue is bounded on restore and invalid edits never change its contents',()=>{
  const radio=new Radio({items:Array(Radio.limit+10).fill('water'),index:Radio.limit+1,position:7});
  assert.equal(radio.length,Radio.limit);
  assert.equal(radio.index,0);
  assert.equal(radio.position,0);
  const original=radio.serialize(true);
  assert.equal(radio.add(sketch()),false);
  for (const i of [-1,Radio.limit,1.5,'1',null,Infinity]) {
    assert.equal(radio.pick(i),false);
    assert.equal(radio.remove(i),false);
    assert.equal(radio.move(i,0),false);
    assert.equal(radio.move(0,i),false);
  }
  assert.deepEqual(radio.serialize(true),original);
  assert.ok(radio.remove(0));
  assert.ok(radio.add(sketch()));
  assert.equal(radio.length,Radio.limit);
});
