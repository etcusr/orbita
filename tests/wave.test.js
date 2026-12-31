const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');
const S=require('../src/score.js');
const C=require('../src/composer.js');
const Taste=require('../src/taste.js');
const Radio=require('../src/radio.js');

const ids=items=>items.map(t=>t.id);
const copy=obj=>JSON.parse(JSON.stringify(obj));
const events=t=>S.events(t.score,0,t.beats);
const recipe=(n,room)=>C.idFor(C.fresh(n,room));

// Only the entropy source changes. The station still ranks, composes, queues,
// serializes and restores real scores, with no global Math.random patch.
function profile(state,Model=Taste) {
  const t=new Model(state);
  const next=t.next.bind(t);
  let seed=739;
  t.next=(upcoming,number)=>next(upcoming,number??seed++);
  return t;
}

function station(composer,album=require('../src/album.js')) {
  const realm={OrbitaScore:S,OrbitaAlbum:album,OrbitaComposer:composer};
  for (const file of ['radio','taste']) {
    runInNewContext(readFileSync(require.resolve('../src/'+file+'.js'),'utf8'),realm);
  }
  return realm;
}

function advance(r) {
  r.taste.remember(r.current);
  const cue=r.cue();
  assert.ok(r.pick(cue.index));
  assert.equal(r.position,0);
  assert.equal(r.current.beats,cue.beats);
  assert.deepEqual(r.current.score,cue.score);
}

test('station advances through many window shifts without skipping or replaying a cue',()=>{
  const t=profile(), r=new Radio(null,t);
  assert.ok(r.tune());
  assert.equal(r.source,'wave');
  assert.equal(r.index,0);
  assert.equal(r.upcoming(-1),0);
  const played=[];
  for (let turn=0;turn<70;turn++) {
    const queue=ids(r.items);
    assert.deepEqual(queue.slice(0,r.index),played.slice(-8));
    assert.equal(r.index,Math.min(8,turn));
    assert.equal(r.length,r.index+4);
    assert.equal(new Set(queue).size,queue.length);
    assert.ok(!played.slice(-60).includes(r.current.id));
    assert.equal(r.cue().index,r.index+1);
    assert.deepEqual(r.cue().score,r.items[r.index+1].score);
    const expected=queue.slice(r.index+1);
    played.push(r.current.id);
    advance(r);
    assert.deepEqual(ids(r.items.slice(r.index,r.index+3)),expected);
  }
  assert.deepEqual(ids(t.recent),played.slice(-60).reverse());
  assert.equal(r.upcoming(-99),0);
  assert.equal(r.upcoming(99),r.length-1);
});

test('back, repeat and a retune preserve the current score and every already played step',()=>{
  const t=profile(), r=new Radio(null,t);
  t.room=2;
  r.tune();
  for (let i=0;i<12;i++) advance(r);
  const latest=r.current;
  assert.ok(r.pick(r.upcoming(-1)));
  assert.deepEqual(r.cue().score,latest.score);
  advance(r);
  assert.equal(r.current,latest);
  r.repeat=true;
  const before=ids(r.items);
  const copyCue=r.cue();
  assert.equal(copyCue.index,r.index);
  copyCue.score.loop.notes.length=0;
  assert.ok(r.current.score.loop.notes.length);
  advance(r);
  assert.equal(r.current,latest);
  assert.deepEqual(ids(r.items),before);
  r.repeat=false;
  r.position=17.375;
  r.paused=true;
  const pending=r.cue();
  const current=r.current;
  const old=ids(r.items.slice(0,r.index+1));
  t.room=4;
  r.extend(true);
  assert.equal(r.current,current);
  assert.equal(r.position,17.375);
  assert.equal(r.paused,true);
  assert.deepEqual(ids(r.items.slice(0,r.index+1)),old);
  const fresh=r.items.slice(r.index+1);
  assert.equal(fresh.length,3);
  assert.ok(fresh.every(x=>C.read(x.id).room===4 && x.score.meter===3));
  assert.ok(fresh.every(x=>!before.includes(x.id)));
  assert.deepEqual(pending.score,Radio.find(before[r.index+1]).score);
  assert.deepEqual(r.cue().score,fresh[0].score);
  const state=r.serialize(true);
  r.extend();
  for (const i of [-1,r.length,null,NaN,1.5,'1']) assert.equal(r.pick(i),false);
  assert.deepEqual(r.serialize(true),state);
});

test('paused playback, ratings, upcoming notes and a private mix survive separate JSON restores',()=>{
  const t=profile(), r=new Radio(null,t);
  const privateScore=S.clone(Radio.night[0].score);
  privateScore.name='Семейный черновик';
  assert.ok(r.only());
  assert.ok(r.add(privateScore));
  const savedTrack=recipe(876,3);
  assert.ok(r.append(savedTrack));
  assert.ok(r.append(savedTrack));
  r.pick(3);
  const mix=r.serialize(true);
  assert.equal(r.mixCode(),null);
  assert.ok(r.tune());
  for (let i=0;i<12;i++) advance(r);
  assert.ok(t.rate(r.items[2],-1));
  assert.ok(t.rate(r.items[3],1));
  t.focus=r.items[3];
  t.discovery=12;
  r.extend(true);
  r.position=r.current.beats-1/960;
  r.paused=true;
  r.autoplay=false;
  r.repeat=true;
  const playback=copy(r.serialize(true)), ratings=copy(t.serialize());
  assert.deepEqual(playback.mix,{items:mix.items,index:3});
  assert.equal(JSON.stringify(playback).split(privateScore.name).length,2);
  assert.ok(!JSON.stringify(ratings).includes(privateScore.name));
  assert.deepEqual(playback.items,ids(r.items));
  assert.deepEqual(JSON.parse(r.exportList()),{orbita:1,queue:ids(r.items)});
  assert.equal(r.mixCode(),ids(r.items).join(','));
  const restoredTaste=profile(copy(ratings));
  const restored=new Radio(copy(playback),restoredTaste);
  assert.deepEqual(restored.serialize(true),playback);
  assert.deepEqual(restoredTaste.serialize(),ratings);
  assert.equal(restoredTaste.value(restored.items[2]),-1);
  assert.equal(restoredTaste.value(restored.items[3]),1);
  assert.deepEqual(restored.cue(),r.cue());
  restored.repeat=r.repeat=false;
  assert.deepEqual(restored.cue(),r.cue());
  advance(restored);
  assert.deepEqual(events(restored.current),events(r.items[r.index+1]));
  assert.ok(restored.load('mix'));
  assert.equal(restored.index,3);
  assert.equal(restored.current.id,savedTrack);
  assert.equal(restored.position,0);
  assert.deepEqual(restored.serialize(true).items,mix.items);
  assert.equal(restored.serialize(true).mix,undefined);
});

test('public station links and JSON queues reproduce only the selected performances',()=>{
  const id=recipe(0xffffffff,4);
  const r=new Radio({items:['water','tram'],index:1},profile());
  assert.ok(r.link(id));
  assert.equal(r.source,'wave');
  assert.equal(r.current.id,id);
  assert.equal(r.length,4);
  assert.ok(r.hasMix);
  const standalone=new Radio();
  assert.ok(standalone.link(id));
  assert.equal(standalone.source,'shared');
  assert.equal(standalone.length,1);
  assert.deepEqual(events(standalone.current),events(r.current));
  const list=['lamps',id,'snow',id,recipe(0,0)];
  assert.ok(r.openMix(list.join(',')));
  assert.equal(r.source,'shared');
  assert.deepEqual(ids(r.items),list);
  assert.ok(r.pick(3));
  assert.equal(r.cue().index,4);
  assert.ok(r.taste.rate(r.current,1));
  r.taste.room=5;
  r.taste.remember(r.current);
  const file=JSON.parse(r.exportList());
  assert.deepEqual(file,{orbita:1,queue:list});
  const receiver=new Radio(null,profile());
  assert.ok(receiver.importList(file));
  assert.equal(receiver.mixCode(),list.join(','));
  assert.deepEqual(receiver.taste.serialize(),new Taste().serialize());
  assert.deepEqual(receiver.items.map(events),r.items.map(events));
  assert.ok(r.load('mix'));
  assert.equal(r.current.id,'tram');
  assert.equal(r.mixCode(),'water,tram');
});

test('recovery drops broken rows, keeps the selected beat, and fills only missing successors',()=>{
  const t=profile(), a=recipe(167,0), b=recipe(321,3), c=recipe(0,1);
  const saved={source:'wave',index:3,items:[a,null,'retired',b,c,'invalid'],position:8.75,
    paused:true,repeat:false,mix:{items:['tram','missing','kite'],index:2}};
  const r=new Radio(saved,t);
  assert.equal(r.source,'wave');
  assert.equal(r.index,1);
  assert.equal(r.position,8.75);
  assert.deepEqual(ids(r.items.slice(0,3)),[a,b,c]);
  assert.equal(r.length,5);
  assert.deepEqual(r.cue().score,Radio.find(c).score);
  const missing=new Radio({...saved,index:2},t);
  assert.equal(missing.current.id,a);
  assert.equal(missing.position,0);
  assert.equal(missing.length,4);
  for (const position of [-1,Infinity,NaN,'7',r.current.beats]) {
    const reset=new Radio({...saved,position},t);
    assert.equal(reset.current.id,b);
    assert.equal(reset.position,0);
  }
  const empty=new Radio({...saved,items:['retired']},t);
  assert.notEqual(empty.source,'wave');
  assert.ok(empty.current);
  for (const radio of [r,missing,empty]) {
    assert.ok(radio.load('mix'));
    assert.equal(radio.current.id,'kite');
    assert.equal(radio.index,1);
  }
});

test('invalid recipes cannot change the active station, ratings or a previously saved list',()=>{
  const t=profile(), r=new Radio({items:['polar','tram'],index:1},t);
  const id=recipe(123,1);
  r.link(id);
  r.position=14.75;
  t.rate(r.current,1);
  const before=copy(r.serialize(true)), profileBefore=copy(t.serialize());
  for (const bad of [false,null,{},'r1',id+'x',id+' ',id.slice(0,-1),id.toUpperCase(),
      'r1'+'z'.repeat(id.length-2),'r2'+id.slice(2)]) {
    assert.equal(r.link(bad),false);
    assert.equal(r.importList({orbita:1,queue:['snow',bad,id]}),false);
    assert.deepEqual(r.serialize(true),before);
    assert.deepEqual(t.serialize(),profileBefore);
  }
});

test('stations are optional and extending never changes a regular album or playlist',()=>{
  const plain=new Radio();
  const start=plain.serialize(true);
  assert.equal(plain.tune(),false);
  assert.deepEqual(plain.serialize(true),start);
  const r=new Radio(null,profile());
  for (const key of ['night','windows','album','all','classic','sketches']) {
    assert.ok(r.load(key));
    assert.ok(r.pick(r.length-1));
    r.position=3;
    const before=r.serialize(true);
    r.extend(true);
    assert.deepEqual(r.serialize(true),before);
    assert.equal(r.cue().index,0);
    assert.equal(r.upcoming(-r.length),r.index);
  }
});

test('editing a generated list freezes the chosen snapshots and stops refilling it',()=>{
  for (const action of [r=>r.only(),r=>r.append('magnet',true),r=>r.move(1,2),r=>r.remove(2)]) {
    const t=profile(), r=new Radio({items:['tram','water']},t);
    r.tune();
    r.position=23.75;
    const playing=r.current;
    assert.ok(action(r));
    assert.equal(r.source,'mix');
    assert.equal(r.current,playing);
    assert.equal(r.position,23.75);
    const saved=copy(r.serialize(true));
    assert.equal(saved.mix,undefined);
    r.extend(true);
    assert.deepEqual(r.serialize(true),saved);
    const restored=new Radio(saved,t);
    assert.deepEqual(restored.serialize(true),saved);
    assert.ok(restored.pick(restored.length-1));
    assert.equal(restored.cue().index,0);
    assert.equal(restored.length,saved.items.length);
  }
});

test('a different catalogue language changes titles but keeps votes, music, position and personal names',()=>{
  const album=copy(require('../src/album.js'));
  for (const track of album.night) track.score.name='Translated '+track.id;
  // Simulate a locale change independently of any specific translated words.
  // Keep the real composer, changing only the public display names.
  const title=seed=>'Track '+seed;
  const realm=station({...C,title,compose(id) {
    const track=C.compose(id);
    if (track) track.score.name=title(track.score.seed);
    return track;
  }},album);
  const t=profile(), r=new Radio(null,t);
  const own={...S.presets[0],name:'Личный набросок'};
  r.only();
  r.add(own);
  r.pick(1);
  t.rate(r.current,1);
  t.rate(Radio.find('tides'),-1);
  r.tune();
  for (let i=0;i<5;i++) advance(r);
  t.focus=r.current;
  t.rate(r.current,1);
  r.position=17.125;
  r.paused=true;
  const playback=copy(r.serialize(true)), ratings=copy(t.serialize());
  const localizedTaste=new realm.OrbitaTaste(copy(ratings));
  const localized=new realm.OrbitaRadio(copy(playback),localizedTaste);
  assert.notEqual(localized.current.score.name,r.current.score.name);
  assert.deepEqual(copy(localized.serialize(true)),playback);
  assert.deepEqual(copy(localizedTaste.serialize()),ratings);
  assert.equal(localizedTaste.value(localized.current),1);
  assert.equal(localizedTaste.value(realm.OrbitaRadio.find('tides')),-1);
  assert.deepEqual(copy(events(localized.current)),events(r.current));
  assert.equal(localizedTaste.next([],12).id,t.next([],12).id);
  assert.ok(localized.load('mix'));
  assert.equal(localized.current.score.name,own.name);
  assert.equal(localizedTaste.value(localized.current),1);
});

test('removing the current station track freezes the remaining order before picking its successor',()=>{
  const r=new Radio(null,profile());
  r.tune();
  for (let i=0;i<10;i++) advance(r);
  const old=ids(r.items);
  const i=r.index;
  r.position=8;
  assert.ok(r.remove(i));
  assert.equal(r.source,'mix');
  assert.equal(r.position,0);
  assert.equal(r.current.id,old[i+1]);
  old.splice(i,1);
  assert.deepEqual(ids(r.items),old);
});

test('a regular album track cannot become an undecodable station seed',()=>{
  const r=new Radio(null,profile());
  const before=r.serialize(true);
  assert.equal(r.tune(Radio.night[0]),false);
  assert.deepEqual(r.serialize(true),before);
});

test('long favourite and history lists keep the selected occurrence through rotation and reload',()=>{
  const t=profile();
  for (let i=0;i<Taste.maxRatings;i++) {
    const track=Radio.find(recipe(i,i%6));
    assert.ok(t.rate(track,1));
    t.remember(track);
  }
  const r=new Radio({items:['snow','water','kite'],index:1},t);
  const initial=copy(t.serialize());
  for (const [source,items] of [['liked',t.likes],['recent',t.recent]]) {
    const order=ids(items);
    assert.ok(items.length>Radio.limit);
    for (const i of [0,Radio.limit-1,Radio.limit,items.length-2,items.length-1]) {
      assert.ok(r.select(source,items,i));
      const expected=Array.from({length:Radio.limit},(_,j)=>order[(i+j)%items.length]);
      assert.equal(r.source,source);
      assert.equal(r.current.id,order[i]);
      assert.deepEqual(ids(r.items),expected);
      r.position=17.125;
      r.paused=true;
      const snapshot=copy(r.serialize(true));
      const back=new Radio(snapshot,t);
      assert.deepEqual(back.serialize(true),snapshot);
      assert.equal(back.current.id,order[i]);
      assert.equal(back.items[back.cue().index].id,expected[1]);
      assert.ok(back.load('mix'));
      assert.equal(back.current.id,'water');
      assert.deepEqual(ids(items),order);
    }
    const before=r.serialize(true);
    for (const i of [items.length,-1,3.5,'1',NaN]) {
      assert.equal(r.select(source,items,i),false);
      assert.deepEqual(r.serialize(true),before);
    }
  }
  assert.deepEqual(t.serialize(),initial);
});

test('restoring and ranking 1,500 public votes only composes a score on first playback access',()=>{
  // Count genuine compositions, so the assertion is independent of CPU,
  // garbage collection and the platform's timing precision.
  const calls=[];
  const {OrbitaRadio:Queue,OrbitaTaste:Model}=station({...C,compose(id) {
    calls.push(id);
    return C.compose(id);
  }});
  const rows=Array.from({length:Model.maxRatings},(_,i)=>recipe(i+200,i%6));
  const saved={...new Taste().serialize(),focus:rows[1],history:rows.slice(-60),
    ratings:rows.map((id,i)=>[id,i%2?1:-1])};
  const t=profile(copy(saved),Model);
  assert.deepEqual(copy(t.serialize()),saved);
  assert.equal(t.likes.length,rows.length/2);
  assert.equal(t.negatives.length,rows.length/2);
  assert.equal(t.value(Queue.find(rows[1])),1);
  const candidate=t.next(t.recent,17);
  assert.ok(C.read(candidate.id));
  assert.equal(t.value(candidate),0);
  assert.equal(t.closest(candidate)?.id,t.focus.id);
  const r=new Queue(null,t);
  assert.ok(r.tune(candidate));
  r.extend(true);
  assert.ok(r.select('liked',t.likes,371));
  const copyState=copy(r.serialize(true));
  const back=new Queue(copyState,t);
  assert.equal(back.mixCode(),copyState.items.join(','));
  assert.deepEqual(JSON.parse(back.exportList()).queue,copyState.items);
  const duration=copyState.items.reduce((seconds,id)=>{
    const {room,bpm}=C.read(id);
    return seconds+(room===4?72:96)*60/bpm;
  },0);
  assert.ok(Math.abs(back.total-duration)<1e-8);
  assert.deepEqual(calls,[]);

  const first=back.current;
  assert.equal(first.score,first.score);
  assert.deepEqual(calls,[first.id]);
  const cue=back.cue();
  cue.score.loop.notes.length=0;
  assert.ok(back.cue().score.loop.notes.length);
  assert.deepEqual(calls,[first.id,back.items[1].id]);
  assert.ok(back.pick(cue.index));
  assert.equal(back.current.beats,back.current.score.loop.length);
  assert.equal(calls.length,2);
});

test('editing a short history queue cannot insert a private score into public history',()=>{
  const t=profile(), r=new Radio(null,t);
  t.remember(Radio.find('snow'));
  t.remember(Radio.find(recipe(123,1)));
  const before=copy(t.serialize());
  assert.ok(r.select('recent',t.recent,1));
  assert.ok(r.add({...S.presets[0],name:'Personal'}));
  assert.ok(r.move(1,0));
  assert.ok(r.remove(1));
  assert.equal(r.source,'mix');
  assert.deepEqual(t.serialize(),before);
  assert.deepEqual(new Taste(copy(t.serialize())).serialize(),before);
});
