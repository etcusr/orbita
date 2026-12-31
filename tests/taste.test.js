const test=require('node:test');
const assert=require('node:assert/strict');
const S=require('../src/score.js');
const C=require('../src/composer.js');
const Radio=require('../src/radio.js');
const Taste=require('../src/taste.js');

const generated=(seed,room)=>Radio.find(C.idFor(C.fresh(seed,room)));
const custom=(name='Вечер дома')=>Radio.unpack({score:{...S.presets[0],name}});
const ids=items=>items.map(t=>t.id);
const copy=obj=>JSON.parse(JSON.stringify(obj));

// Hear the rendered score, independently of the feature extractor, ranking
// weights and encoded recipe. These six pieces all give row one the lead.
function describe({score,beats}) {
  const row=score.planets[0];
  const notes=S.events(score,0,beats).filter(n=>n.id===row.id);
  assert.ok(notes.length);
  const bar=notes.filter(n=>n.beat<(score.meter||4));
  const attacks=new Set(bar.map(n=>Math.round(n.beat*4)));
  // A new key, tempo, dynamic curve or a few ticks of timing jitter do
  // not qualify as a new melody. Compare the entire transposed line.
  const melody=notes.map(n=>[Math.round(n.beat*4),n.midi-notes[0].midi]);
  return {voice:row.voice,scale:score.scale,bpm:score.bpm,attacks,melody:JSON.stringify(melody)};
}

function agreement(a,b) {
  const common=[...a.attacks].filter(start=>b.attacks.has(start)).length;
  const rhythm=common/Math.max(a.attacks.size,b.attacks.size);
  return ((a.voice===b.voice)+(a.scale===b.scale)+(Math.abs(a.bpm-b.bpm)<=10)+rhythm)/4;
}

test('ratings, discovery and focus audibly change the score without copying the lead',ctx=>{
  const anchors=[...Radio.night,generated(123,1)];
  const count=48;
  function sample(sign,discovery=35,focus=false) {
    let total=0;
    for (const track of anchors) {
      const t=new Taste(), reference=describe(track), themes=new Set();
      t.discovery=discovery;
      if (sign) assert.ok(t.rate(track,sign));
      if (focus) t.focus=track;
      for (let i=0;i<count;i++) {
        // Pair each condition with precisely the same 48 random draws.
        const candidate=t.next([],Math.imul(i+1,0x9e3779b9)>>>0);
        const result=describe(candidate);
        assert.notEqual(candidate.id,track.id);
        assert.ok(result.melody!==reference.melody,'copied lead from '+track.id);
        themes.add(result.melody);
        total+=agreement(reference,result);
      }
      assert.ok(themes.size>=.90*count,'too many identical melodies around '+track.id);
    }
    return total/(anchors.length*count);
  }
  const base=sample(0), liked=sample(1), disliked=sample(-1);
  const close=sample(1,0), explore=sample(1,100), focused=sample(0,100,true);
  ctx.diagnostic('Mean audible agreement over '+(count*anchors.length)+' draws per condition — '+
    Object.entries({base,liked,disliked,close,explore,focused})
      .map(([k,v])=>k+' '+(100*v).toFixed(1)+'%').join(', '));
  assert.ok(liked>base+.20);
  assert.ok(disliked<base-.025);
  assert.ok(close>liked+.06);
  assert.ok(Math.abs(explore-base)<.10);
  assert.ok(focused>liked+.06 && focused>.75);
});

test('one vote per piece, in recency order, with reversal, undo and equivalent copies',()=>{
  const t=new Taste(), first=generated(40,2), other=Radio.find('snow');
  const same=Radio.find(first.id);
  assert.notEqual(same,first);
  assert.equal(t.value(first),0);
  assert.ok(t.rate(first,1));
  assert.ok(t.rate(other,1));
  assert.deepEqual(ids(t.likes),[other.id,first.id]);
  assert.ok(t.rate(same,1));
  assert.deepEqual(ids(t.likes),[first.id,other.id]);
  t.focus=first;
  assert.ok(t.rate(same,-1));
  assert.equal(t.focus,null);
  assert.deepEqual(ids(t.likes),[other.id]);
  assert.deepEqual(ids(t.negatives),[first.id]);
  assert.equal(t.value(first),-1);
  const state=t.serialize();
  for (const invalid of [-2,2,.5,'1',false,true,null,NaN]) {
    assert.equal(t.rate(same,invalid),false);
    assert.deepEqual(t.serialize(),state);
  }
  assert.ok(t.rate(first,0));
  assert.equal(t.value(same),0);
  assert.deepEqual(t.negatives,[]);
  assert.deepEqual(t.serialize().ratings,[[other.id,1]]);
});

test('a custom title does not steer the music and a matching title is not a matching score',()=>{
  const a=custom('Rain'), b=custom('Пятница'), c=custom('Rain');
  c.score.bpm+=8;
  const left=new Taste(), right=new Taste();
  assert.ok(left.rate(a,1));
  assert.ok(right.rate(b,1));
  assert.equal(left.value(copy(a)),1);
  assert.equal(left.value(c),0);
  for (let i=0;i<8;i++) assert.equal(left.next([],i).id,right.next([],i).id);
  assert.ok(left.rate(c,-1));
  const restored=new Taste(copy(left.serialize()));
  assert.equal(restored.value(a),1);
  assert.equal(restored.value(c),-1);
});

test('history is bounded, deduplicated and never collects personal scores',()=>{
  const t=new Taste(), played=Array.from({length:66},(_,i)=>generated(i,i%6));
  for (const track of played) t.remember(track);
  const latest=played.slice(-60).reverse();
  assert.deepEqual(t.serialize().history,ids(latest));
  const again=latest.splice(27,1)[0];
  latest.unshift(again);
  t.remember(again);
  t.remember(Radio.find(again.id));
  t.remember(custom('Скрытая работа'));
  const saved=t.serialize();
  assert.deepEqual(saved.history,ids(latest));
  assert.equal(t.restore({...saved,history:ids(played.slice(-61))}),false);
  assert.deepEqual(t.serialize(),saved);
  assert.ok(!JSON.stringify(saved).includes('Скрытая работа'));
  assert.deepEqual(new Taste(copy(saved)).serialize(),saved);
});

test('the same draw excludes a queued, remembered, liked or rejected track',()=>{
  for (const room of [-1,0,1,2,3,4,5]) {
    const t=new Taste();
    t.room=room;
    const track=t.next([],117);
    const next=upcoming=>t.next(upcoming,117);
    assert.equal(next([]).id,track.id);
    assert.notEqual(next([track]).id,track.id);
    if (room!==-1) assert.equal(C.read(track.id).room,room);
    t.remember(track);
    assert.notEqual(next([]).id,track.id);
    const rated=new Taste();
    rated.room=room;
    for (const sign of [-1,1]) {
      assert.ok(rated.rate(track,sign));
      assert.notEqual(rated.next([],117).id,track.id);
    }
  }
});

test('profile backup migrates only its votes, settings, focus and public history',()=>{
  const t=new Taste(), made=generated(43,3), mine=custom(), favourite=Radio.find('transit');
  t.room=2;
  t.discovery=71;
  t.focus=made;
  t.rate(mine,1);
  t.rate(favourite,-1);
  t.rate(made,1);
  for (const item of [favourite,mine,made]) t.remember(item);
  const expected={orbita:1,station:1,room:2,discovery:71,focus:made.id,
    history:[made.id,favourite.id],ratings:[[{score:copy(mine.score)},1],[favourite.id,-1],[made.id,1]]};
  assert.deepEqual(t.serialize(),expected);
  const data=copy(expected), receiver=new Taste();
  data.ratings[0][0].score.extra='private';
  data.ratings[0][0].score.planets[0].extra='private';
  assert.ok(receiver.restore(data));
  data.history.length=0;
  data.ratings[0][0].score.name='changed on sender';
  assert.deepEqual(receiver.serialize(),expected);
  assert.deepEqual(receiver.focus,made);
  assert.equal(receiver.value(copy(mine)),1);
  const detached=receiver.serialize();
  detached.ratings[0][0].score.planets[0].hits.length=0;
  assert.deepEqual(receiver.serialize(),expected);
  for (const seed of [0,5,0xffffffff]) assert.equal(receiver.next([],seed).id,t.next([],seed).id);
  receiver.focus=mine;
  const personal=new Taste(copy(receiver.serialize()));
  assert.deepEqual(personal.focus,mine);
  assert.notEqual(personal.focus.score,mine.score);
  assert.ok(personal.rate(copy(mine),-1));
  assert.equal(personal.focus,null);
});

test('a bad profile never partially replaces an existing preference or vote',()=>{
  const t=new Taste(), item=generated(9,1);
  t.rate(item,1);
  t.remember(item);
  t.room=5;
  t.discovery=88;
  t.focus=item;
  const before=copy(t.serialize()), defaults=new Taste().serialize();
  const valid={...defaults,ratings:[['transit',1]],history:['roofs']};
  const silent=custom().score;
  silent.planets.forEach(p=>p.muted=true);
  const bad=[
    null,[],{},false,'{}',{...valid,orbita:2},{...valid,station:'1'},
    ...[-2,6,'3',.5,null].map(room=>({...valid,room})),
    ...[-1,101,.5,'99',null].map(discovery=>({...valid,discovery})),
    ...[undefined,'retired',{},[item.id],{id:item.id},{score:silent}].map(focus=>({...valid,focus})),
    ...[null,'roofs',[null],['unknown'],[item.id,item.id],Array(61).fill('water')]
      .map(history=>({...valid,history})),
    ...[null,'water',[[item.id,0]],[[item.id,'-1']],[[item.id,-1,1]],[[item.id,-1],null],
      [[item.id,-1],[item.id,1]],[[{score:custom().score},1],[{score:custom().score},-1]],
      [['water',1],['unknown',-1]],[[{score:silent},1]],[[{score:{}},1]],
      Array(Taste.maxRatings+1).fill(['tram',1])].map(ratings=>({...valid,ratings}))
  ];
  for (const data of bad) {
    assert.equal(t.restore(data),false);
    assert.deepEqual(t.serialize(),before);
    assert.equal(t.value(item),1);
    assert.deepEqual(new Taste(data).serialize(),defaults);
  }
});

test('a full profile permits changing and removing votes without silently dropping the oldest',()=>{
  const t=new Taste(), extra=Radio.find('transit'), first=Radio.find('snow');
  t.rate(first,1);
  for (let i=1;i<Taste.maxRatings;i++) assert.ok(t.rate(custom('Take '+i),1));
  assert.equal(t.rate(extra,1),false);
  assert.equal(t.value(first),1);
  assert.ok(t.rate(first,-1));
  assert.equal(t.value(first),-1);
  assert.equal(t.serialize().ratings.length,Taste.maxRatings);
  assert.ok(t.rate(first,0));
  assert.ok(t.rate(extra,1));
  assert.equal(t.value(extra),1);
  const full=copy(t.serialize());
  const restored=new Taste(full);
  assert.equal(restored.restore({...full,ratings:[...full.ratings,[first.id,1]]}),false);
  assert.equal(restored.value(extra),1);
  assert.equal(restored.value(first),0);
  assert.equal(restored.serialize().ratings.length,Taste.maxRatings);
});

test('focus takes precedence over unrelated votes and discovery, explicit rooms still set the meter',()=>{
  const t=new Taste(), anchor=Radio.find('snow');
  t.rate(Radio.find('magnet'),1);
  t.discovery=100;
  t.focus=anchor;
  const near=t.next([],307);
  assert.equal(t.closest(near)?.id,anchor.id);
  assert.equal(t.closest(anchor),null);
  assert.equal(near.score.meter,3);
  assert.equal(t.value(anchor),0);
  t.focus=Radio.find('magnet');
  t.room=4;
  for (const seed of [0,1,7,23,0xffffffff]) {
    const changed=t.next([],seed);
    assert.equal(changed.score.meter,3);
    assert.equal(C.read(changed.id).room,4);
  }
  t.focus=null;
  t.rate(Radio.find('magnet'),0);
  assert.equal(t.closest(near),null);
});

test('focus cannot select its own source even with the same draw and locked room',()=>{
  const t=new Taste();
  for (const room of [0,1,2,3,4,5]) {
    t.room=room;
    t.focus=t.next([],23);
    assert.notEqual(t.next([],23).id,t.focus.id);
    t.focus=null;
  }
});

test('a vote keeps a validated snapshot when the caller edits its own score later',()=>{
  const t=new Taste(), draft=custom(), original=copy(draft);
  draft.score.extra='private';
  draft.score.planets[0].extra='private';
  assert.ok(t.rate(draft,1));
  draft.score.name='Revised';
  draft.score.planets[0].hits.length=0;
  assert.equal(t.value(original),1);
  assert.equal(t.value(draft),0);
  assert.deepEqual(t.serialize().ratings,[[{score:original.score},1]]);
  assert.equal(new Taste(copy(t.serialize())).value(original),1);
});

test('a backup cannot focus the station on a rejected piece',()=>{
  const t=new Taste(), rejected=generated(13,2);
  assert.ok(t.rate(rejected,-1));
  const saved={...t.serialize(),focus:rejected.id};
  assert.equal(t.restore(saved),false);
  assert.equal(t.value(rejected),-1);
  assert.ok(t.focus===null);
});

test('malformed or silent entries cannot be rated or replace existing votes',()=>{
  const t=new Taste();
  assert.ok(t.rate(generated(22,4),1));
  const before=copy(t.serialize());
  const silent=custom();
  for (const p of silent.score.planets) p.muted=true;
  for (const bad of [null,false,'water',{},[],{score:null},{score:{}},{id:'missing'},silent]) {
    assert.equal(t.rate(bad,1),false);
    assert.deepEqual(t.serialize(),before);
  }
});

function reverseKeys(value) {
  if (Array.isArray(value)) return value.map(reverseKeys);
  if (!value || typeof value!=='object') return value;
  return Object.fromEntries(Object.entries(value).reverse().map(([k,v])=>[k,reverseKeys(v)]));
}

test('reordered JSON keys preserve custom scores, votes and focus through unpack and restore',()=>{
  const raw={score:copy(generated(1776,2).score)};
  raw.score.name='Домашняя запись';
  const heard=Radio.unpack(raw), imported=Radio.unpack(reverseKeys(raw));
  assert.ok(Taste.same(heard,imported));
  const t=new Taste();
  assert.ok(t.rate(imported,1));
  t.focus=imported;
  const saved=copy(t.serialize());
  const receiver=new Taste();
  assert.ok(receiver.restore(reverseKeys(saved)));
  assert.equal(receiver.value(heard),1);
  assert.equal(receiver.value(imported),1);
  assert.ok(Taste.same(heard,receiver.focus));
  assert.deepEqual(receiver.serialize(),saved);
  const reordered=reverseKeys(heard);
  assert.equal(receiver.value(reordered),1);
  assert.ok(Taste.same(heard,reordered));
  receiver.focus=reordered;
  const queue=new Radio();
  assert.ok(queue.importList({orbita:1,queue:[reverseKeys(raw)]}));
  assert.equal(receiver.value(queue.current),1);
  assert.ok(receiver.rate(heard,-1));
  assert.equal(receiver.value(queue.current),-1);
  assert.equal(receiver.value(reordered),-1);
  assert.ok(receiver.focus===null);
  assert.ok(new Taste().restore(copy(receiver.serialize())));
  assert.equal(receiver.serialize().ratings.length,1);
  assert.ok(receiver.rate(imported,0));
  assert.deepEqual(receiver.serialize().ratings,[]);
  const conflict={...saved,ratings:[[raw,1],[reverseKeys(raw),-1]]};
  assert.equal(receiver.restore(conflict),false);
  assert.equal(receiver.value(heard),0);
});
