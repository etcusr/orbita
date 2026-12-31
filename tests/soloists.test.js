const test=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const S=require('../src/score.js');
const C=require('../src/composer.js');
const Radio=require('../src/radio.js');
const Taste=require('../src/taste.js');

const legacy=['r100000000001c0001000','r11z141z35b344e7733g5','r110l0kca14320220x1m4',
  'r11lf8b6d2712y872a0s4','r111d9u8q3321c3107002','r11y0gxe01431c903r0r1'];
const solos=['r100022yg0202cg02d2q3','r10000aln22033h02y145','r10001llw5a12fi72b1m2','r10000tl31001tj0152g5'];
const seed=i=>Math.imul(i+1,0x9e3779b9)>>>0;
const copy=o=>JSON.parse(JSON.stringify(o));

test('all original r1 lead codes still reproduce the complete pre-expansion scores',()=>{
  // Frozen with the original 15-lead composer. Include names, instruments,
  // velocities, gates and every editable note, in their original JSON order.
  const hash=createHash('sha256');
  const ids=legacy.slice();
  for(let room=0;room<6;room++) for(let lead=0;lead<15;lead++) {
    const i=15*room+lead;
    ids.push(C.idFor({seed:seed(i),room,key:i%12,scale:i%4,bpm:[48,82,109,148][i%4],lead,
      changes:i%8,rhythm:[1,room===4?21:85,room===4?63:255][i%3],shape:[0,28,124][i%3],groove:i%6}));
  }
  for(const id of ids) hash.update(JSON.stringify(C.compose(id))).update('\n');
  assert.equal(hash.digest('hex'),'bc9bd7296f50d9edfce582f7cdd63ec497ab688ed83ee7aceee5680225f356c3');
});

test('one r1 digit identifies each extra lead, leaving drums and unknown codes invalid',()=>{
  for (const [i,id] of solos.entries()) {
    const p=C.read(id);
    assert.equal(p.lead,16+i);
    assert.equal(C.idFor(p),id);
    assert.equal(id[14],'ghij'[i]);
    for (const lead of [15,20,35]) {
      const bad=C.idFor({...p,lead});
      assert.equal(C.read(bad),null);
      assert.equal(C.compose(bad),null);
      assert.equal(Radio.find(bad),undefined);
    }
    const radio=new Radio(null,new Taste());
    assert.ok(radio.link(id));
    assert.equal(radio.current.id,id);
    assert.deepEqual(radio.current.score,C.compose(id).score);
  }
  const styles=[[16,18],[19],[16,17],[17],[18,19],[16,18]];
  for(const [room,expected] of styles.entries()) {
    const leads=Array.from({length:512},(_,i)=>C.fresh(seed(i),room).lead);
    const extra=leads.filter(v=>v>=16);
    assert.deepEqual([...new Set(extra)].sort(),expected);
    assert.ok(extra.length>50 && extra.length<256);
  }
});

test('new soloists keep their range, dynamics, breath and tonic across rooms and extreme tempos',()=>{
  const ids=[...solos,'r117blapk1401cg76j0b3'];
  for(let room=0;room<6;room++) for(let lead=16;lead<=19;lead++) {
    ids.push(C.idFor({seed:0,room,lead,key:0,scale:0,bpm:48,rhythm:1,changes:0,shape:0,groove:0}));
    ids.push(C.idFor({seed:0xffffffff,room,lead,key:11,scale:3,bpm:148,
      rhythm:room===4?63:255,changes:7,shape:124,groove:5}));
  }
  for (const id of ids) {
    const {lead,key}=C.read(id);
    const {score,beats}=C.compose(id);
    const [low,high,seconds]=[[56,74,2.4],[52,70,2.12],[54,72,1.75],[65,83,1.6]][lead-16];
    const events=S.events(score,0,beats);
    assert.equal(events.length,score.loop.notes.length);
    assert.deepEqual(S.validate(score),score);
    const line=events.filter(n=>n.id===0);
    assert.equal(line.at(-1).midi%12,key,id);
    assert.ok(line.some(n=>n.velocity>=.68)&&line.some(n=>n.velocity<.68),id);
    for(const [i,n] of line.entries()) {
      assert.equal(n.voice,lead);
      assert.ok(n.midi>=low&&n.midi<=high,id);
      assert.ok(n.hold>.07&&n.hold<=seconds+.001,id);
      if(!i) continue;
      const prev=line[i-1];
      assert.ok(prev.beat+prev.gate<=n.beat+1e-8,id);
      if(n.beat-prev.beat<1.9) assert.ok(Math.abs(n.midi-prev.midi)<=12,id);
    }
  }
});

test('the same swung phrase has four distinct articulations',()=>{
  const phrase={...C.fresh(18,2),rhythm:255};
  const [horn,sax,guitar,bell]=[16,17,18,19].map(lead=>{
    const {score}=C.compose(C.idFor({...phrase,lead}));
    return score.loop.notes.filter(n=>n.id===0&&n.beat<1);
  });
  assert.ok(horn[0].gate>sax[0].gate && sax[0].gate>bell[0].gate);
  assert.ok(sax[1].strength>horn[1].strength);
  assert.ok(guitar[1].gate<bell[1].gate && guitar[1].gate<guitar[0].gate/2);
});

test('short links, mixed queues and ratings round-trip across both generations and all Classics',()=>{
  const classics=['nova','iris','meteor','rime','umbra','corona','gold','hour'];
  const ids=[...legacy,...classics,...solos,'cassiopeia','midnight'];
  const radio=new Radio(),taste=new Taste();
  assert.ok(radio.openMix(ids.join(',')));
  assert.equal(radio.mixCode(),ids.join(','));
  const imported=new Radio();
  assert.ok(imported.importList(JSON.parse(radio.exportList())));
  assert.equal(imported.mixCode(),radio.mixCode());
  for(const [i,track] of imported.items.entries()) {
    assert.ok(taste.rate(track,i%2?-1:1));
    taste.remember(track);
  }
  taste.focus=Radio.find(solos[0]);
  const file=copy(taste.serialize());
  const restored=new Taste(file);
  assert.deepEqual(restored.serialize(),file);
  for(const [i,id] of ids.entries()) assert.equal(restored.value(Radio.find(id)),i%2?-1:1);
  assert.deepEqual(classics.map(id=>Taste.features(Radio.find(id)).lead),[0,9,4,19,3,16,0,17]);
});

test('liking or focusing on a soloist favours its sound without duplicating a song',()=>{
  const guitar=Radio.unpack({score:Radio.find(solos[2]).score});
  const anchors=[Radio.find('corona'),Radio.find('hour'),guitar,Radio.find('rime')];
  for(const [i,track] of anchors.entries()) {
    const voice=16+i;
    assert.equal(Taste.features(track).lead,voice);
    const count=48;
    function matching(sign,focus=false) {
      const profile=new Taste();
      if(sign) assert.ok(profile.rate(track,sign));
      if(focus) profile.focus=track;
      const listener=new Taste(copy(profile.serialize()));
      const next=Array.from({length:count},(_,n)=>listener.next([],seed(n)));
      assert.equal(new Set(next.map(t=>t.id)).size,count);
      assert.ok(!next.some(t=>t.id===track.id));
      for(const row of next.slice(0,4)) {
        assert.equal(row.score.planets[0].voice,C.read(row.id).lead);
        assert.notDeepEqual(row.score.loop.notes,track.score.loop.notes);
      }
      return next.filter(t=>C.read(t.id).lead===voice).length;
    }
    const normal=matching(0),liked=matching(1),disliked=matching(-1),focused=matching(0,true);
    assert.ok(liked>normal+count*.30&&disliked<liked-count*.30,voice);
    assert.ok(focused>count*.85,voice);
  }
});

test('changing rooms keeps a slow favourite from slowing down a dance set',()=>{
  for (const [id,room] of [['rime',3],['corona',1],['hour',4]]) {
    const listener=new Taste();
    listener.discovery=0;
    listener.room=room;
    assert.ok(listener.rate(Radio.find(id),1));
    const group=C.rooms[room];
    for(let i=0;i<32;i++) {
      const p=C.read(listener.next([],seed(i)).id);
      assert.equal(p.room,room);
      assert.ok(group.voices.includes(p.lead)&&group.modes.includes(p.scale));
      assert.ok(p.bpm>=group.bpm[0]&&p.bpm<=group.bpm[1]);
    }
  }
});

test('a focused stream returns to its soloist after giving other players a turn',()=>{
  for (const id of ['corona','hour',solos[2],'rime']) {
    const listener=new Taste();
    listener.focus=Radio.find(id);
    const lead=Taste.features(listener.focus).lead;
    const next=listener.next.bind(listener);
    let draw=0, matches=0;
    listener.next=upcoming=>next(upcoming,seed(draw++));
    const radio=new Radio(null,listener);
    assert.ok(radio.tune());
    const titles=new Set();
    for(let i=0;i<48;i++) {
      const p=C.read(radio.current.id);
      titles.add(C.title(p.seed));
      if(p.lead===lead) matches++;
      listener.remember(radio.current);
      assert.ok(radio.pick(radio.upcoming()));
    }
    assert.equal(titles.size,48);
    assert.ok(matches>=32&&matches<=45,[id,matches]);
  }
});
