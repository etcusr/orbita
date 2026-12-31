const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const S = require('../src/score.js');
const album = require('../src/album.js');
const Radio = require('../src/radio.js');

const ids = items => items.map(item=>item.id);
const near = (a,b) => assert.ok(Math.abs(a-b)<1e-8, a+' != '+b);
const sketch = () => S.clone(S.presets[0]);

test('all five published collections have stable, distinct public IDs',()=>{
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
  assert.equal(Radio.album.length,6);
  assert.equal(Radio.classics,album.classic);
  assert.equal(Radio.classics.length,8);
  assert.equal(Radio.sketches.length,8);
  assert.equal(Radio.windows,album.windows);
  assert.deepEqual(ids(Radio.windows),['windows','roofs','lamps']);
  const all=[...Radio.night,...Radio.album,...Radio.classics,...Radio.sketches,...Radio.windows];
  assert.equal(new Set(ids(all)).size,all.length);
  for (const track of all) {
    assert.equal(Radio.find(track.id),track);
    assert.ok(S.events(track.score,0,track.beats).length);
    near(Radio.duration(track),track.beats*60/track.score.bpm);
  }
  for (const [source,items] of [['night',Radio.night],['classic',Radio.classics],['sketches',Radio.sketches],['windows',Radio.windows],['album',Radio.album]]) {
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
  for (const [id,source] of [['midnight','sketches'],['hour','classic'],['windows','windows'],['water','album']]) {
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
  assert.equal(radio.source,'mine');
  assert.equal(radio.hasMix,false);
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

const reload=radio=>new Radio(JSON.parse(JSON.stringify(radio.serialize(true))));

const originalIds=['cassiopeia','garden','perseids','frost','eclipse','helios','light','midnight'];
const arrangedIds=['nova','iris','meteor','rime','umbra','corona','gold','hour'];

test('pre-arrangement Classics restore the exact sketch, beat, repeat and private mix',()=>{
  const mix={items:['midnight',{score:sketch()},'midnight'],index:2};
  for (const [index,id] of originalIds.entries()) {
    // These are the old durations in beats, including the 48-beat Frost.
    const position=[96,72,96,48,72,96,72,64][index]-.125;
    const saved={source:'classic',items:originalIds,index,position,repeat:true,paused:true,autoplay:false,active:true,mix};
    const before=S.clone(saved);
    const radio=new Radio(saved);
    assert.deepEqual(saved,before);
    assert.equal(radio.current.id,id);
    assert.equal(radio.current.score,S.presets[index]);
    assert.deepEqual(radio.serialize(true),{...before,source:'sketches'});
    const restored=reload(radio);
    assert.deepEqual(restored.serialize(true),radio.serialize(true));
    assert.equal(restored.cue().index,index);
    assert.ok(restored.load('classic'));
    assert.equal(restored.pick(index),true);
    restored.position=3.375;
    const arranged=reload(restored);
    assert.equal(arranged.source,'classic');
    assert.equal(arranged.current.id,arrangedIds[index]);
    assert.equal(arranged.position,3.375);
    assert.ok(arranged.load('mix'));
    assert.deepEqual(arranged.serialize(true).items,mix.items);
    assert.equal(arranged.index,mix.index);
  }
});

test('migration follows an old catalogue ID after reordering and leaves personal orders untouched',()=>{
  const items=['retired',null,...originalIds.slice().reverse()];
  const legacy=new Radio({source:'classic',items,index:2,position:23.5});
  assert.equal(legacy.source,'sketches');
  assert.equal(legacy.current.id,'midnight');
  assert.equal(legacy.index,7);
  assert.equal(legacy.position,23.5);
  assert.deepEqual(ids(legacy.items),originalIds);
  for (const source of ['mix','shared','liked','recent']) {
    const order=['garden','midnight','cassiopeia','garden'];
    const r=reload(new Radio({source,items:order,index:3,position:12.75}));
    assert.equal(r.source,source);
    assert.deepEqual(ids(r.items),order);
    assert.equal(r.index,3);
    assert.equal(r.position,12.75);
  }
});

test('same-title links, shared orders and downloaded JSON distinguish recordings from sketches',()=>{
  const mix={items:['water','kite','water'],index:2};
  for (const [source,order] of [['classic',arrangedIds],['sketches',originalIds]]) {
    for (const [index,id] of order.entries()) {
      const radio=new Radio({...mix,source:'mix',position:14});
      assert.ok(radio.link(id));
      assert.equal(radio.source,source);
      assert.equal(radio.index,index);
      assert.equal(radio.current.score.name,S.presets[index].name);
      assert.equal(radio.current.id,id);
      assert.equal(radio.mixCode(),order.join(','));
      assert.deepEqual(reload(radio).serialize(true).mix,mix);
    }
  }
  const order=['midnight','hour','midnight','iris','garden','nova','cassiopeia'];
  const r=new Radio({...mix,source:'mix'});
  assert.ok(r.openMix(order.join(',')));
  assert.equal(r.source,'shared');
  assert.deepEqual(JSON.parse(r.exportList()),{orbita:1,queue:order});
  assert.ok(r.link('hour'));
  assert.equal(r.current,Radio.classics[7]);
  assert.equal(r.index,1);
  assert.equal(r.source,'shared');
  const copy=new Radio();
  assert.ok(copy.importList(JSON.parse(r.exportList())));
  assert.equal(copy.mixCode(),order.join(','));
  copy.pick(2);
  assert.equal(copy.current,Radio.sketches[7]);
  assert.ok(copy.move(2,5));
  const recovered=reload(copy);
  assert.equal(recovered.source,'mix');
  assert.equal(recovered.index,5);
  assert.equal(recovered.current,Radio.sketches[7]);
  assert.equal(recovered.mixCode(),'midnight,hour,iris,garden,nova,midnight,cassiopeia');
  assert.deepEqual(r.serialize(true).mix,mix);
});

test('switching sources, following a link and reloading preserve the selected occurrence in a personal mix',()=>{
  let radio=new Radio();
  assert.equal(radio.hasMix,false);
  assert.equal(radio.load('mix'),false);
  assert.ok(radio.move(0,2));
  assert.ok(radio.append('water'));
  const personal=sketch();
  personal.name='Личная запись';
  assert.ok(radio.add(personal));
  radio.pick(radio.length-2);
  radio.position=5.5;
  const state=radio.serialize(true);
  assert.equal(state.source,'mix');
  assert.equal(radio.hasMix,true);
  assert.equal(state.mix,undefined);
  for (const source of ['album','classic','sketches','windows','mine']) {
    assert.ok(radio.load(source,[sketch()]));
    assert.equal(radio.source,source);
    assert.equal(radio.hasMix,true);
    const stored=radio.serialize(true);
    assert.deepEqual(stored.mix,{items:state.items,index:state.index});
    assert.equal(JSON.stringify(stored).split(personal.name).length,2);
    radio=reload(radio);
    assert.equal(radio.source,source);
    assert.deepEqual(radio.serialize(true),stored);
  }
  assert.ok(radio.link('eclipse'));
  assert.equal(radio.source,'sketches');
  assert.ok(radio.load('mix'));
  assert.equal(radio.position,0);
  assert.equal(radio.current.id,'water');
  assert.equal(radio.index,state.index);
  assert.deepEqual(radio.serialize(true),{...state,position:0});
  assert.equal(reload(radio).load('mix'),true);
});

test('old storage infers a collection, while an edited order stays personal even when it matches the album',()=>{
  for (const [source,items] of [['album',Radio.album],['classic',Radio.classics],['sketches',Radio.sketches],['windows',Radio.windows]]) {
    const old=new Radio({items:ids(items),index:1,position:2.5});
    assert.equal(old.source,source);
    assert.equal(old.hasMix,false);
    old.move(1,2);
    old.move(2,1);
    const restored=reload(old);
    assert.equal(restored.source,'mix');
    assert.equal(restored.hasMix,true);
    assert.deepEqual(ids(restored.items),ids(items));
    assert.equal(restored.index,1);
    assert.equal(restored.position,2.5);
  }
});

test('appending after the current track keeps its time and only() retains the exact sounding snapshot',()=>{
  const radio=new Radio({items:['water','polar','garden'],index:1,position:13.125});
  const before=radio.current;
  const draft=S.clone(album.tracks[2].score);
  assert.ok(radio.append('kite',true));
  assert.ok(radio.append({score:draft},true));
  assert.ok(radio.append('eclipse'));
  assert.deepEqual(ids(radio.items),['water','polar',undefined,'kite','garden','eclipse']);
  assert.equal(radio.index,1);
  assert.equal(radio.position,13.125);
  assert.equal(radio.current,before);
  assert.deepEqual(radio.cue().score,draft);
  draft.loop.notes.length=0;
  assert.ok(radio.cue().score.loop.notes.length);
  assert.equal(radio.mixCode(),null);
  assert.ok(radio.only());
  assert.equal(radio.current,before);
  assert.equal(radio.index,0);
  assert.equal(radio.position,13.125);
  assert.equal(radio.mixCode(),'polar');
  assert.equal(radio.only(),false);
});

test('a shared link round trips duplicates without exposing the saved private queue',()=>{
  let radio=new Radio({items:['kite',{score:sketch()},'garden'],index:1,position:5.25,repeat:true});
  const privateItems=radio.serialize(true).items;
  const code='garden,water,water,beacon';
  assert.ok(radio.openMix(code));
  assert.equal(radio.mixCode(),code);
  assert.equal(radio.source,'shared');
  assert.equal(radio.name,'Подборка');
  assert.equal(radio.hasMix,true);
  assert.equal(radio.index,0);
  assert.equal(radio.position,0);
  assert.equal(radio.repeat,false);
  assert.deepEqual(JSON.parse(radio.exportList()),{orbita:1,queue:code.split(',')});
  radio.pick(2);
  radio.position=22;
  radio=reload(radio);
  assert.equal(radio.source,'shared');
  assert.equal(radio.index,2);
  assert.equal(radio.position,22);
  assert.ok(radio.openMix('polar'));
  assert.equal(radio.only(),false);
  assert.equal(radio.remove(0),false);
  assert.equal(radio.move(0,0),false);
  assert.equal(radio.append('unknown'),false);
  assert.ok(radio.load('mix'));
  assert.equal(radio.index,1);
  assert.deepEqual(radio.serialize(true).items,privateItems);
  assert.equal(radio.mixCode(),null);
});

test('invalid links never change the playing queue, its settings or the last personal order',()=>{
  const radio=new Radio({items:['water','garden'],index:1,paused:true,autoplay:false});
  const full=Array(Radio.limit).fill('water').join(',');
  assert.ok(radio.openMix(full));
  assert.equal(radio.length,Radio.limit);
  assert.equal(radio.mixCode(),full);
  radio.position=7;
  radio.repeat=true;
  const before=radio.serialize(true);
  for (const code of ['',null,false,123,['water'],'unknown','water,','water,,kite',',water',
    ' water','Water','water\n','garden,polar ', 'water,{},tram','__proto__',full+',kite']) {
    assert.equal(radio.openMix(code),false);
    assert.deepEqual(radio.serialize(true),before);
  }
  assert.equal(radio.append('water',true),false);
  assert.deepEqual(radio.serialize(true),before);
});

test('files contain only public IDs and validated snapshots with their full performance data',()=>{
  const sender=new Radio({items:['garden','kite','garden'],repeat:true,index:1,position:19});
  const draft=S.clone(album.tracks[2].score);
  const expected=S.clone(draft);
  draft.extra='private';
  draft.planets[1].extra='private';
  draft.loop.notes[0].extra='private';
  assert.ok(sender.add(draft));
  const data=JSON.parse(sender.exportList());
  assert.deepEqual(data,{orbita:1,queue:['garden','kite','garden',{score:expected}]});
  const receiver=new Radio({items:['water','tram'],index:1,repeat:true,autoplay:false,paused:true});
  assert.ok(receiver.importList(data));
  assert.equal(receiver.source,'shared');
  assert.equal(receiver.hasMix,true);
  assert.equal(receiver.index,0);
  assert.equal(receiver.position,0);
  assert.equal(receiver.repeat,false);
  assert.equal(receiver.autoplay,false);
  assert.equal(receiver.paused,true);
  assert.equal(receiver.mixCode(),null);
  data.queue.at(-1).score.loop.notes.length=0;
  assert.equal(reload(receiver).exportList(),sender.exportList());
  assert.ok(receiver.load('mix'));
  assert.equal(receiver.mixCode(),'water,tram');
  assert.equal(receiver.index,1);
});

test('one damaged entry rejects an entire file before any playback or saved state changes',()=>{
  const radio=new Radio({items:['tram','kite','polar'],index:2});
  assert.ok(radio.openMix('garden,kite'));
  radio.pick(1);
  radio.position=15;
  radio.repeat=true;
  const original=radio.serialize(true), current=radio.current;
  const silent=sketch();
  silent.planets.forEach(p=>p.volume=0);
  const badLoop=S.clone(album.tracks[1].score);
  badLoop.loop.notes[0].strength=101;
  const invalid=[null,false,0,'unknown',{},sketch(),{score:null},{score:silent},{score:badLoop},
    {score:{...sketch(),bpm:161}},{score:sketch(),id:'garden'},{id:'tram'}];
  const files=[null,[],{},'{}',{orbita:1,queue:[]},{orbita:1,queue:'water'},
    {orbita:1,queue:['water'],paused:true},{orbita:1,score:sketch()},{orbita:2,queue:['water']},
    {orbita:'1',queue:['water']},{orbita:1,queue:Array(Radio.limit+1).fill('kite')},
    ...invalid.map(entry=>({orbita:1,queue:['water',entry,'tram']}))];
  for (const data of files) {
    assert.equal(radio.importList(data),false);
    assert.equal(radio.current,current);
    assert.deepEqual(radio.serialize(true),original);
  }
});

test('editing a library or a shared selection replaces the personal order only after a successful change',()=>{
  const actions=[
    r=>r.append('water'), r=>r.add(sketch()), r=>r.remove(1),
    r=>r.move(1,0), r=>r.shuffle(()=>0), r=>r.only()
  ];
  for (const source of ['mine','shared']) for (const change of actions) {
    const radio=new Radio({items:['garden','tram'],index:1});
    if (source==='mine') radio.load('mine',S.presets.slice(0,3));
    else radio.openMix('water,kite,beacon');
    assert.equal(radio.source,source);
    radio.pick(2);
    radio.position=11;
    change(radio);
    assert.equal(radio.source,'mix');
    const changed=radio.serialize(true);
    assert.equal(changed.mix,undefined);
    radio.load('album');
    const restored=reload(radio);
    assert.ok(restored.load('mix'));
    assert.deepEqual(restored.serialize(true),{...changed,position:0});
  }
});

test('a damaged stored mix is recovered independently of the active collection',()=>{
  const state=new Radio().serialize(true);
  state.mix={items:['unknown','kite',null,'garden','kite'],index:4};
  const radio=new Radio(state);
  assert.equal(radio.source,'album');
  assert.ok(radio.load('mix'));
  assert.equal(radio.mixCode(),'kite,garden,kite');
  assert.equal(radio.index,2);
  state.mix={items:['unknown',null],index:0};
  const fallback=new Radio(state);
  assert.equal(fallback.hasMix,false);
  assert.equal(fallback.load('mix'),false);
  assert.equal(fallback.source,'album');
});

test('a replaced or damaged catalogue cannot overwrite a separate personal mix',()=>{
  const mix={items:['garden',{score:sketch()},'garden'],index:2};
  for (const [source,collection] of [['album',Radio.album],['classic',Radio.classics],['sketches',Radio.sketches],['windows',Radio.windows]]) {
    const target=collection.length-1;
    const items=['retired',collection[target].id,null,collection[0].id];
    const updated=reload(new Radio({source,items,index:1,position:4.25,mix}));
    assert.equal(updated.source,source);
    assert.deepEqual(ids(updated.items),ids(collection));
    assert.equal(updated.index,target);
    assert.equal(updated.position,4.25);
    assert.ok(updated.load('mix'));
    assert.deepEqual(updated.serialize(true).items,mix.items);
    assert.equal(updated.index,2);
    const missing=new Radio({source,items,index:0,position:12,mix});
    assert.equal(missing.current,collection[0]);
    assert.equal(missing.position,0);
    assert.deepEqual(missing.serialize(true).mix,mix);
  }
  const damaged=reload(new Radio({source:'unknown',items:['kite','tram'],index:1,mix}));
  assert.equal(damaged.mixCode(),'kite,tram');
  assert.ok(damaged.load('mix'));
  assert.deepEqual(damaged.serialize(true).items,mix.items);
  assert.equal(damaged.index,2);
});

test('each Windows link opens the three-track cycle and keeps the previous private mix available',()=>{
  const personal={items:['garden',{score:sketch()},'tram'],index:1};
  for (const [i,track] of Radio.windows.entries()) {
    const radio=new Radio({...personal,repeat:true,position:5});
    assert.ok(radio.link(track.id));
    assert.equal(radio.source,'windows');
    assert.equal(radio.name,'Синие окна');
    assert.equal(radio.current,track);
    assert.equal(radio.index,i);
    assert.equal(radio.position,0);
    assert.equal(radio.repeat,false);
    assert.equal(radio.mixCode(),'windows,roofs,lamps');
    const next=Radio.windows[(i+1)%3];
    assert.deepEqual(radio.cue().score,next.score);
    assert.equal(radio.cue().beats,next.beats);
    const resumed=reload(radio);
    assert.equal(resumed.current,track);
    assert.ok(resumed.load('mix'));
    assert.equal(resumed.index,personal.index);
    assert.deepEqual(resumed.serialize(true).items,personal.items);
  }
});

test('track IDs and the paused position travel between independent localized catalogues',()=>{
  // A second browser realm has fresh objects and translates every title.
  const translated=S.clone(album);
  translated.windowsName='Blue Windows';
  for (const t of translated.windows) t.score.name='Localized '+t.id;
  const realm={OrbitaScore:S,OrbitaAlbum:translated};
  runInNewContext(readFileSync(require.resolve('../src/radio.js'),'utf8'),realm);
  const radio=new Radio({items:['tram','garden'],index:1,paused:true});
  radio.link('roofs');
  radio.position=3.375;
  radio.repeat=true;
  const stored=radio.serialize(true);
  const foreign=new realm.OrbitaRadio(S.clone(stored));
  assert.equal(foreign.name,'Blue Windows');
  assert.equal(foreign.current,translated.windows[1]);
  assert.equal(foreign.current.score.name,'Localized roofs');
  assert.equal(foreign.position,3.375);
  assert.equal(foreign.paused,true);
  assert.equal(foreign.cue().index,1);
  const back=reload(foreign);
  assert.equal(back.current,Radio.find('roofs'));
  assert.deepEqual(back.serialize(true),stored);
});

test('Windows tracks append, share and import as IDs without changing their catalogue',()=>{
  const radio=new Radio({items:['water','midnight'],index:0,position:1.75});
  assert.ok(radio.append('lamps',true));
  assert.ok(radio.append('windows'));
  assert.ok(radio.append('roofs'));
  assert.equal(radio.position,1.75);
  assert.deepEqual(radio.cue().score,Radio.find('lamps').score);
  assert.ok(radio.link('windows'));
  assert.equal(radio.source,'mix');
  assert.equal(radio.index,3);
  const order=['water','lamps','midnight','windows','roofs'];
  const data=JSON.parse(radio.exportList());
  assert.deepEqual(data,{orbita:1,queue:order});
  const other=new Radio();
  assert.ok(other.importList(data));
  assert.equal(other.mixCode(),order.join(','));
  assert.ok(other.openMix('windows,roofs,lamps'));
  assert.equal(reload(other).source,'shared');
  other.remove(1);
  assert.equal(other.source,'mix');
  assert.equal(other.mixCode(),'windows,lamps');
  assert.ok(other.load('windows'));
  assert.equal(other.mixCode(),'windows,roofs,lamps');
  assert.ok(other.load('mix'));
  assert.equal(other.mixCode(),'windows,lamps');
});

test('the continuous program keeps attribution, positions and the two standalone releases distinct',()=>{
  const radio=new Radio();
  assert.ok(radio.load('all'));
  assert.equal(radio.name,'Архив');
  assert.deepEqual(radio.items,[...Radio.album,...Radio.windows]);
  assert.equal(radio.length,9);
  for (const [i,t] of Radio.all.entries()) {
    assert.ok(radio.pick(i));
    assert.equal(radio.current,t);
    assert.equal(radio.collection,i<6?'album':'windows');
    assert.equal(radio.albumName,i<6?album.name:album.windowsName);
    assert.deepEqual(radio.cue().score,Radio.all[(i+1)%9].score);
    radio.position=5.75;
    const back=reload(radio);
    assert.equal(back.current,t);
    assert.equal(back.position,5.75);
    assert.equal(back.source,'all');
    assert.equal(back.collection,radio.collection);
  }
  assert.ok(radio.load('windows'));
  assert.equal(radio.length,3);
  assert.ok(radio.link('water'));
  assert.equal(radio.source,'album');
  assert.equal(radio.length,6);
  assert.equal(radio.name,album.name);
});
