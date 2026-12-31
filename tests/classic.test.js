const test=require('node:test');
const assert=require('node:assert/strict');
const S=globalThis.OrbitaScore=require('../src/score.js');
const standard=require('../src/standard.js');
const album=require('../src/album.js');
const Radio=require('../src/radio.js');
const Transport=require('../src/transport.js');
const Midi=require('../src/midi.js');

const titles=['Кассиопея','Лунный сад','Персеиды','Иней','Затмение','Гелиос','Первый свет','После полуночи'];
const arranged=['nova','iris','meteor','rime','umbra','corona','gold','hour'];
const sketches=['cassiopeia','garden','perseids','frost','eclipse','helios','light','midnight'];
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-8,x+' != '+y);

test('Classics opens with Cassiopeia and leaves the eight original sketches intact',()=>{
  assert.equal(album.classicName,'Классика');
  assert.equal(album.classic,standard);
  assert.equal(Radio.classics,standard);
  assert.deepEqual(standard.map(t=>t.id),arranged);
  assert.deepEqual(standard.map(t=>t.score.name),titles);
  assert.deepEqual(Radio.sketches.map(t=>t.id),sketches);
  assert.deepEqual(Radio.sketches.map(t=>t.beats),[96,72,96,48,72,96,72,64]);
  assert.deepEqual(Radio.sketches.map(t=>t.score.bpm),[72,60,112,48,84,96,68,64]);
  assert.deepEqual(Radio.all,[...album.tracks,...album.windows]);
  const radio=new Radio();
  assert.ok(radio.load('classic'));
  assert.equal(radio.name,album.classicName);
  assert.equal(radio.mixCode(),arranged.join(','));
  for (const [i,track] of standard.entries()) {
    const original=Radio.sketches[i];
    assert.equal(original.score,S.presets[i]);
    assert.equal(original.score.name,titles[i]);
    const oldNotes=S.events(original.score,0,original.beats);
    assert.equal(oldNotes.length,[137,98,195,59,87,192,105,128][i]);
    assert.notDeepEqual(S.events(track.score,0,track.beats),oldNotes);
    assert.notEqual(track.score,original.score);
    assert.equal(Radio.find(original.id),original);
    assert.equal(Radio.find(track.id),track);
    assert.match(track.colour,/^#[a-f0-9]{6}$/i);
  }
});

test('each arrangement retains its notes, articulations and MIDI timing after a project round trip',()=>{
  for (const {score,beats,id} of standard) {
    const notes=S.events(score,0,beats);
    assert.equal(beats,score.loop.length,id);
    assert.equal(beats%score.meter,0,id);
    assert.equal(notes.length,score.loop.notes.length,id);
    assert.ok(notes.length>beats,id);
    assert.equal(notes[0].beat,0,id);
    assert.ok(notes.at(-1).beat>=beats-2*score.meter,id);
    assert.ok(new Set(notes.map(n=>n.voice)).size>=2,id);
    assert.ok(new Set(notes.map(n=>n.velocity)).size>=4,id);
    for (const n of notes) {
      assert.ok(n.loop && n.beat>=0 && n.beat<beats,id);
      near(n.beat*960,Math.round(n.beat*960));
      assert.ok(n.velocity>0 && n.velocity<=1 && Math.abs(n.pan)<=1,id);
      assert.ok(Number.isInteger(n.midi) && n.midi>=24 && n.midi<=96,id);
      if (n.voice===15) assert.ok(S.drums.includes(n.midi),id);
      if (n.gate!==undefined) near(n.hold,n.gate*60/score.bpm);
    }
    const saved=S.parseFile(JSON.stringify({orbita:1,score},null,2));
    const restored=S.events(saved,0,beats);
    assert.deepEqual(restored,notes,id);
    assert.deepEqual(Midi.encode(saved,restored,beats),Midi.encode(score,notes,beats),id);
  }
});

// Check every attack and all eight boundaries quickly. tests/playthrough.py
// measures the browser's actual Web Audio starts over the full running time.
for (const [source,order] of [['classic',arranged],['sketches',sketches]]) {
  test(source+' schedules a complete cycle and the first returning chord exactly once',async t=>{
    const radio=new Radio();
    assert.ok(radio.load(source));
    const actual=[], expected=[], visits=[];
    const audio={
      time:0, now(){return this.time;}, async unlock(){}, space(){}, cancel(){},
      play(event,when){actual.push({event,when:Math.max(this.time,when)});}
    };
    const clock=new Transport(audio,()=>{},error=>{throw error;});
    t.after(()=>clock.pause());
    function plan() {
      clock.sequence(radio.current.beats,radio.cue(),next=>{
        assert.ok(radio.pick(next.index));
        assert.deepEqual(clock.score,radio.current.score);
        assert.notEqual(clock.score,radio.current.score);
        visits.push({id:radio.current.id,start:clock.startTime});
        plan();
      });
    }
    clock.sync(S.clone(radio.current.score));
    plan();
    await clock.play();
    let time=clock.startTime;
    const boundaries=[];
    for (const [i,id] of order.entries()) {
      const {score,beats}=Radio.find(id);
      for (const event of S.events(score,0,beats))
        expected.push({event,when:time+event.beat*60/score.bpm});
      time+=beats*60/score.bpm;
      boundaries.push({id:order[(i+1)%order.length],start:time});
    }
    near(time-clock.startTime,radio.total);
    for (const event of S.events(Radio.find(order[0]).score,0,1e-8))
      expected.push({event,when:time});
    while (audio.time<time+.001) {
      audio.time=Math.min(time+.001,audio.time+.083);
      clock.pump();
    }
    assert.equal(visits.length,boundaries.length);
    for (const [i,visit] of visits.entries()) {
      assert.equal(visit.id,boundaries[i].id);
      near(visit.start,boundaries[i].start);
    }
    assert.equal(radio.index,0);
    const played=actual.filter(n=>n.when<=time+1e-8);
    assert.equal(played.length,expected.length);
    for (const [i,{event,when}] of played.entries()) {
      assert.deepEqual(event,expected[i].event);
      near(when,expected[i].when);
    }
  });
}
