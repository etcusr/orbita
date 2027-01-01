const test=require('node:test');
const assert=require('node:assert/strict');
const S=require('../src/score.js');
const Radio=require('../src/radio.js');
const C=require('../src/composer.js');
const answer=require('../src/answer.js');

const bells=[19,11,7,2];
function inspect(score,beat,seed,limit=4) {
  const part=answer(score,beat,seed,limit), second=60/score.bpm;
  assert.ok(part.length>=4&&part.length<=8);
  assert.equal(part[0].offset,0);
  assert.ok(bells.includes(part[0].voice));
  const live=score.planets.filter(p=>!p.muted&&p.volume);
  const melodic=live.filter(p=>p.voice!==15);
  const rows=melodic.length?melodic:live.length?live:score.planets;
  const free=bells.filter(v=>!live.some(p=>p.voice===v));
  if (free.length) assert.ok(free.includes(part[0].voice));
  for (const [i,n] of part.entries()) {
    assert.ok(rows.some(p=>p.id===n.id));
    assert.equal(n.voice,part[0].voice);
    assert.ok(Number.isInteger(n.midi)&&n.midi>=64&&n.midi<=87);
    assert.ok(Number.isInteger(n.strength)&&n.strength>0&&n.strength<=65);
    assert.equal(n.velocity,n.strength/100);
    assert.ok(Math.abs(n.pan)<=1);
    assert.ok(Math.abs(n.beat-(beat+n.offset/second))<1e-8);
    assert.ok(n.hold>0&&n.hold<=.480001&&Math.abs(n.hold-n.gate*second)<1e-8);
    assert.ok(n.offset+n.hold<=Math.min(limit*second,(score.meter||4)*second,2.6)+1e-8);
    if (i) {
      assert.notEqual(n.midi,part[i-1].midi);
      assert.ok(n.offset>part[i-1].offset+part[i-1].hold);
    }
  }
  return part;
}

test('the browser script and Node give the same independent reply without editing the score',()=>{
  const context={OrbitaScore:S};
  require('node:vm').runInNewContext(require('node:fs').readFileSync(require.resolve('../src/answer.js'),'utf8'),context);
  const score=S.clone(Radio.classics[0].score), original=S.clone(score);
  const a=answer(score,17.625,0xffffffff);
  const b=context.OrbitaAnswer(score,17.625,0xffffffff);
  assert.deepEqual(S.clone(b),a);
  const expected=S.clone(a);
  a[0].midi=0;
  assert.notDeepEqual(answer(score,17.625,1),expected);
  assert.deepEqual(answer(score,17.625,0xffffffff),expected);
  assert.deepEqual(score,original);
  for (const end of [0,-1,NaN]) assert.deepEqual(answer(score,0,1,end),[]);
  for (const beat of [-1,NaN,Infinity]) assert.deepEqual(answer(score,beat,0),[]);
  assert.deepEqual(answer({...score,planets:[]},0,0),[]);
});

function catalogue(tracks) {
  let total=0, matched=0, sync=0, resolved=0, phrases=0, varied=0;
  for (const {score,beats,id} of tracks) {
    const events=S.events(score,0,beats);
    for (const [i,beat] of [0,.1875,2.7,3.98,7,12.25,beats/3,beats/2,beats-.375].entries()) {
      const phrase=inspect(score,beat,i*73,beats-beat);
      phrases++;
      if (new Set(phrase.map(n=>n.midi)).size>=3) varied++;
      for (const [j,n] of phrase.entries()) {
        const label=id+' at '+n.beat;
        const chord=events.filter(e=>e.voice!==15&&e.beat<n.beat+n.gate&&
          e.beat+(e.gate??score.bpm/60)>n.beat);
        const agrees=chord.some(e=>e.midi%12===n.midi%12);
        const scale=S.scales[score.scale].intervals;
        assert.ok(agrees||scale.includes(S.mod(n.midi-score.key,12)),label);
        for (const e of chord) {
          const d=Math.abs(n.midi-e.midi);
          assert.ok(d!==1&&d!==13&&(d||n.voice!==e.voice),label);
        }
        total++;
        if (agrees) matched++;
        if (agrees&&j===phrase.length-1) resolved++;
        if (j) {
          assert.ok(Math.abs(n.midi-phrase[j-1].midi)<12,label);
          if(events.some(e=>Math.abs(e.beat-n.beat)<1e-8)) sync++;
        }
      }
    }
  }
  // Aggregate targets allow quiet intros, rests and sparse sketches.
  assert.ok(matched>total*.60);
  assert.ok(resolved>phrases*.68);
  assert.ok(sync>(total-phrases)*.28);
  assert.ok(varied>phrases*.9);
}

test('every published piece lends its attacks and harmony to the reply',()=>{
  catalogue([...Radio.night,...Radio.classics,...Radio.windows,...Radio.sketches,...Radio.album]);
});

test('radio answers follow the score of a restored recipe in each room',()=>{
  catalogue(Array.from({length:6*C.rooms.length},(_,i)=>
    Radio.find(C.idFor(C.fresh(Math.imul(0x9e3779b9,i+1)>>>0,i%C.rooms.length)))));
});

function studio(voicing) {
  return {name:'Test',bpm:96,key:0,scale:1,space:42,
    loop:{...S.createLoop(),grid:0,solo:true},
    planets:voicing.map((voice,id)=>({...S.createPlanet(id),voice,degree:0,volume:86}))};
}

test('sustained harmony follows edited chromatic notes and their actual planet ids',()=>{
  const s=studio([3,4,5,11,19]);
  s.planets[3].muted=true;
  s.planets[4].volume=0;
  const chord=[0,4,7];
  for (const at of [0,4]) {
    for (const [id,shift] of [...chord,2,6].entries()) {
      S.putNote(s.loop,id,at,100,{gate:4,shift:shift+at/4});
    }
  }
  for(const beat of [0,4,8,12]) for(let seed=0;seed<12;seed++) {
    for(const n of inspect(s,beat,seed)) assert.equal(n.midi%12,chord[n.id]+beat%8/4);
  }
});

test('a rising or falling lead draws the middle of the reply in contrary motion',()=>{
  for (const shift of [-4,4]) {
    const s=studio([5]);
    s.planets[0].degree=7;
    S.putNote(s.loop,0,0,100,{gate:1});
    S.putNote(s.loop,0,1,100,{gate:1,shift});
    let contour=0;
    for (let seed=0;seed<32;seed++) {
      const a=inspect(s,0,seed), mid=a.length>>1;
      contour+=(a[mid].midi+a[mid-1].midi-a[0].midi-a.at(-1).midi)/2;
    }
    assert.ok(contour*Math.sign(shift)<-32);
  }
});

test('drums contribute swing without turning GM drum numbers into harmony',()=>{
  const s=studio([15]);
  for(const t of [0,.5,1.125,1.5,2,2.5,3.125,3.5]) S.putNote(s.loop,0,t,100,{drum:42});
  const a=inspect(s,.1375,1);
  assert.ok(a.some(n=>n.beat===1.125||n.beat===3.125));
  for(const note of s.loop.notes) note.drum=51;
  assert.deepEqual(answer(s,.1375,1),a);
  s.loop.muted=true;
  assert.notDeepEqual(answer(s,.1375,1).map(n=>n.offset),a.map(n=>n.offset));
  s.planets[0].muted=true;
  for (const n of inspect(s,0,2)) assert.ok(S.scales[s.scale].intervals.includes(n.midi%12));
});

test('studio scores stay monophonic at tempo extremes, tiny limits and full capacity',()=>{
  for (let i=0;i<24;i++) {
    const score=S.generate(C.random(i+1));
    score.bpm=i%2?40:160;
    score.meter=i%3?3:4;
    for(const limit of [1/960,.4,1.125,2.5,4,12]) inspect(score,123.45,-i,limit);
  }
  const s=studio([...bells,3,6,9,15]);
  s.loop.length=4;
  s.loop.notes=Array.from({length:S.maxLoopNotes},(_,i)=>({
    id:i%8,beat:(i>>3)/32,shift:i%24-9,gate:16
  }));
  inspect(S.validate(s),101.24,17);
});
