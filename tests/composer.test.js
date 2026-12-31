const test=require('node:test');
const assert=require('node:assert/strict');
const S=require('../src/score.js');
const C=require('../src/composer.js');
const Radio=require('../src/radio.js');

const low={seed:0,room:0,key:0,scale:0,bpm:48,lead:0,changes:0,rhythm:1,shape:0,groove:0};
const high={seed:0xffffffff,room:5,key:11,scale:3,bpm:148,lead:14,changes:7,rhythm:255,shape:124,groove:5};

test('r1 decodes fixed public links and rejects out-of-range fields before scoring',()=>{
  for (const [id,fields] of [['r100000000001c0001000',low],['r11z141z35b344e7733g5',high]]) {
    assert.deepEqual(C.read(id),fields);
    assert.equal(C.idFor(fields),id);
  }
  const id=C.idFor(high);
  const bad=[null,undefined,123,{},[],id+'0',id.slice(1),id.toUpperCase(),'r2'+id.slice(2),
    ' '+id,id+' ',id+'\n',C.idFor({...low,room:4,rhythm:64})];
  for (const field of Object.keys(low)) {
    bad.push(C.idFor({...low,[field]:low[field]-1}),C.idFor({...high,[field]:high[field]+1}));
  }
  for (const invalid of bad) {
    assert.equal(C.read(invalid),null);
    assert.equal(C.compose(invalid),null);
    assert.equal(Radio.find(invalid),undefined);
  }
});

// Check the sounding overlaps, including the hand-off from one bar to the
// next. A held seventh or a short passing note is allowed to add colour.
function harmony(score,events,id) {
  const active=[];
  for (const hit of events) {
    if (hit.voice===15) continue;
    for (let i=active.length-1;i>=0;i--) {
      const first=active[i];
      const end=first.beat+first.gate;
      if (end<=hit.beat) {active.splice(i,1);continue;}
      const d=Math.abs(hit.midi-first.midi);
      const lag=hit.beat-first.beat;
      const seconds=(Math.min(end,hit.beat+hit.gate)-hit.beat)*60/score.bpm;
      const duplicate=d===0&&hit.voice===first.voice&&(lag<.045||lag*60/score.bpm<.045);
      const rub=d===1&&seconds>.26 || d===13&&seconds>.42 ||
        d===2&&Math.min(hit.midi,first.midi)<53&&seconds>.75;
      if (duplicate||rub) assert.fail(id+' at beat '+hit.beat+' with rows '+first.id+' and '+hit.id);
    }
    active.push(hit);
  }
}

function inspect(id) {
  const p=C.read(id), track=C.compose(id);
  const {score:s,beats}=track;
  const meter=p.room===4?3:4;
  assert.equal(track.id,id);
  assert.equal(s.name,C.title(p.seed));
  assert.equal(s.seed,p.seed);
  assert.equal(s.meter,meter);
  assert.equal(beats,24*meter);
  assert.equal(s.loop.length,beats);
  assert.equal(s.bpm,p.bpm);
  assert.equal(s.scale,p.scale);
  assert.equal(s.key,p.key);
  assert.equal(s.planets[0].voice,p.lead);
  assert.equal(s.planets.length,8);
  assert.deepEqual(S.validate(s),s);
  const replay=Radio.find(id);
  assert.equal(Radio.duration(replay),beats*60/s.bpm);
  assert.equal(replay.colour,C.rooms[p.room].colour);
  assert.deepEqual(replay.score,s);
  const events=S.events(s,0,beats);
  assert.equal(events.length,s.loop.notes.length);
  assert.ok(events.length>0&&events.length<=S.maxLoopNotes);
  assert.equal(new Set(events.map(e=>e.id)).size,8);
  assert.equal(events.some(e=>e.voice===15),![1,4].includes(p.room));
  let prev=0;
  for (const e of events) {
    assert.ok(e.beat>=prev && e.beat<beats);
    assert.ok(Math.abs(e.beat*960-Math.round(e.beat*960))<1e-6);
    assert.ok(e.velocity>0&&e.velocity<=1&&Math.abs(e.pan)<=1);
    assert.ok(Number.isInteger(e.midi));
    if (e.voice===15) assert.ok(S.drums.includes(e.midi));
    else {
      assert.ok(e.midi>=27&&e.midi<=83);
      assert.ok(e.gate>=1/32&&e.gate<=16);
      assert.equal(e.hold,e.gate*60/s.bpm);
    }
    prev=e.beat;
  }
  harmony(s,events,id);
  const lead=events.filter(e=>e.id===0);
  assert.equal(lead[0].beat,0);
  assert.equal(lead.at(-1).beat,beats-meter);
  const last=events.filter(e=>e.beat>=beats-meter);
  for (const row of [0,5]) assert.ok(last.some(n=>n.id===row&&n.midi%12===s.key),id);
  const triad=[0,2,4].map(d=>S.midi(s,d)%12);
  assert.ok(last.every(e=>e.voice!==15 && triad.includes(e.midi%12)),id);
  return lead;
}

test('each of the six rooms produces varied and reproducible 24-bar melodies',()=>{
  assert.equal(C.rooms.length,6);
  for (const [room,group] of C.rooms.entries()) {
    const shapes=new Set();
    for (let i=0;i<12;i++) {
      const seed=Math.imul(0x9e3779b9,i*6+room+1)>>>0;
      const p=C.fresh(seed,room);
      assert.equal(p.room,room);
      assert.ok(p.bpm>=group.bpm[0]&&p.bpm<=group.bpm[1]);
      assert.ok(group.voices.includes(p.lead)&&group.modes.includes(p.scale));
      const id=C.idFor(p);
      assert.deepEqual(C.read(id),p);
      const notes=inspect(id);
      assert.ok(new Set(notes.map(e=>e.midi)).size>=5,id);
      assert.ok(new Set(notes.map(e=>e.gate)).size>=3,id);
      assert.ok(new Set(notes.map(e=>Math.round(e.velocity*100))).size>=8,id);
      shapes.add(JSON.stringify(notes.map(e=>[Math.round(e.beat*4),e.midi-notes[0].midi])));
    }
    assert.ok(shapes.size>=11,group.name);
  }
});

test('both recipe extremes in every room and known bass, pad and lead collisions',()=>{
  for (let room=0;room<6;room++) {
    inspect(C.idFor({...low,room}));
    inspect(C.idFor({...high,room,rhythm:room===4?63:255}));
  }
  for (const id of [
    'r110l0kca14320220x1m4','r11lf8b6d2712y872a0s4','r111d9u8q3321c3107002',
    'r11y0gxe01431c903r0r1','r11lntg9d2121c632g2i1','r10oyh2uc1731c34390f3',
    'r1197nze943024030j285','r1083sdyb4402x350z051','r10zik0zj1101c303k000',
    'r100000002631c6001000','r11z141z300044c7733g5','r10g7em8b0232yc35k2s0'
  ]) inspect(id);
});
