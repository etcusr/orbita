const test = require('node:test');
const assert = require('node:assert/strict');
const S = globalThis.OrbitaScore = require('../src/score.js');
const album = require('../src/album.js');
const Radio = require('../src/radio.js');
const Transport = require('../src/transport.js');

const near = (a,b) => assert.ok(Math.abs(a-b)<1e-8, a+' != '+b);

// Public link, tempo, beats per bar, bar count. The time expectations below
// use the score as written, independently of the player's duration helper.
const program = [
  ['water',72,4,16], ['kite',108,4,24], ['balcony',80,3,24],
  ['beacon',120,4,24], ['polar',48,3,16], ['tram',100,4,24]
];
const blueWindows = [
  ['windows',80,4,16], ['roofs',90,3,24], ['lamps',112,4,24]
];

test('Blue Windows has three complete pieces and features all eight instruments',()=>{
  assert.equal(album.windows.length,blueWindows.length);
  const voices=new Set();
  for (const [i,[id,bpm,meter,bars]] of blueWindows.entries()) {
    const track=album.windows[i], {score,beats}=track;
    assert.equal(track.id,id);
    assert.equal(Radio.find(id),track);
    assert.equal(score.bpm,bpm);
    assert.equal(score.meter,meter);
    assert.equal(beats,bars*meter);
    assert.equal(score.loop.length,beats);
    for (const p of score.planets) assert.equal(beats%p.period,0);
    const notes=S.events(score,0,beats);
    const soloist=[7,5,6][i];
    assert.ok(notes.filter(e=>e.voice===soloist).length>=bars);
    for (const e of notes) voices.add(e.voice);
  }
  assert.deepEqual([...voices].sort(),[0,1,2,3,4,5,6,7]);
  const radio=new Radio();
  radio.load('windows');
  near(radio.total,48+48+96*60/112);
});

test('all six pieces contain a complete performance in whole measures',()=>{
  assert.equal(album.tracks.length,program.length);
  const voices=new Set();
  let seconds=0;
  for (const [i,[id,bpm,meter,bars]] of program.entries()) {
    const track=album.tracks[i];
    const {score,beats}=track;
    assert.equal(track.id,id);
    assert.equal(Radio.find(id),track);
    assert.equal(score.bpm,bpm);
    assert.equal(score.meter,meter);
    assert.equal(beats,bars*meter);
    assert.equal(beats,score.loop.length);
    near(Radio.duration(track),bars*meter*60/bpm);
    seconds+=bars*meter*60/bpm;
    assert.deepEqual(S.parseFile(JSON.stringify({orbita:1,score})),score);
    assert.ok(score.loop.notes.length>bars);
    for (const p of score.planets) {
      voices.add(p.voice);
      assert.equal(beats%p.period,0);
    }
  }
  assert.deepEqual([...voices].sort(),[0,1,2,3,4]);
  near(new Radio().total,seconds);
});

// Build one pass directly from the written parts. At a unison the performed
// strike owns the dynamics and replaces the hit on that planet's orbit.
function written({score,beats}) {
  const notes=new Map();
  for (const p of score.planets) {
    for (const hit of p.hits) {
      const first=(hit-p.offset+p.period)%p.period;
      for (let beat=first;beat<beats;beat+=p.period) {
        notes.set([p.id,beat].join(),S.note(score,p,beat));
      }
    }
  }
  for (const n of score.loop.notes) {
    const p=score.planets.find(p=>p.id===n.id);
    const strike=S.note(score,p,n.beat);
    strike.velocity*=(n.strength??100)/100;
    notes.set([n.id,n.beat].join(),{...strike,loop:true,loopBeat:n.beat});
  }
  return [...notes.values()].sort((a,b)=>a.beat-b.beat || a.id-b.id);
}

test('rolled chords, swing, accents and orbit hits survive scheduling and project round trips',()=>{
  for (const track of [...album.tracks,...album.windows]) {
    const {score,beats}=track;
    const expected=written(track);
    const actual=S.events(score,0,beats);
    assert.deepEqual(actual,expected,track.id);
    assert.equal(actual.filter(n=>n.loop).length,score.loop.notes.length);
    assert.ok(actual.some(n=>!n.loop));
    assert.ok(actual.every(n=>n.velocity>0 && n.velocity<=1));
    assert.ok(new Set(score.loop.notes.map(n=>n.strength??100)).size>=4);
    const skewed=score.loop.notes.filter(n=>!Number.isInteger(n.beat*4));
    assert.ok(skewed.length>0,track.id);
    for (const n of skewed) near(n.beat*960,Math.round(n.beat*960));
    const restored=S.parseFile(JSON.stringify({orbita:1,score}));
    assert.deepEqual(S.events(restored,0,beats),expected);
  }
});

test('strength edits preserve older note data and reject invalid dynamics or meters',()=>{
  const score=S.clone(album.tracks[0].score);
  const loop=score.loop={...S.createLoop(),grid:0,length:96,solo:true};
  assert.deepEqual(S.putNote(loop,0,0),{id:0,beat:0});
  assert.deepEqual(S.putNote(loop,0,1,100),{id:0,beat:1});
  assert.ok(S.putNote(loop,0,35.04,1));
  assert.ok(S.putNote(loop,1,71.8,53));
  const saved=S.clone(loop);
  for (const strength of [0,-1,101,43.5,'80',null,Infinity,NaN]) {
    assert.equal(S.putNote(loop,0,4,strength),null);
    assert.throws(()=>S.validate({...score,loop:{...loop,notes:[{id:0,beat:4,strength}]}}));
  }
  assert.deepEqual(loop,saved);
  for (const meter of [0,2,3.5,5,'4',null]) assert.throws(()=>S.validate({...score,meter}));
  S.setLoopLength(loop,16);
  loop.grid=.25;
  S.quantizeLoop(loop);
  assert.deepEqual(loop.notes.slice(2),[{id:0,beat:3,strength:1},{id:1,beat:7.75,strength:53}]);
  const part=S.events(S.validate(score),0,16);
  assert.equal(part.length,4);
  near(part[2].velocity,S.note(score,score.planets[0],3).velocity*.01);
  near(part[3].velocity,S.note(score,score.planets[1],7.75).velocity*.53);
});

for (const [source,order] of [['album',program],['windows',blueWindows],['all',[...program,...blueWindows]]]) {
  test('Radio and Transport loop '+source+' with exact timing and dynamics',t=>cycle(t,source,order));
}
async function cycle(t,source,order) {
  const radio=new Radio();
  radio.load(source);
  const before=S.clone(album);
  const audio={
    time:0, played:[], clicks:[], cuts:0,
    now(){return this.time;}, unlock:async()=>{},
    space(value){this.wet=value;},
    cancel(){this.cuts++;},
    play(event,when){this.played.push({event,when:Math.max(this.time,when)});},
    click(accent,when) {
      this.clicks.push({accent,when:Math.max(this.time,when)});
      return ()=>{};
    }
  };
  const clock=new Transport(audio,()=>{},error=>{throw error;});
  t.after(()=>clock.pause());
  const visits=[], flashes=[];
  function plan() {
    const cue=radio.cue();
    clock.sequence(radio.current.beats,cue,next=>{
      assert.equal(next,cue);
      assert.equal(next.score,clock.score);
      assert.equal(radio.pick(next.index),true);
      assert.deepEqual(clock.score,radio.current.score);
      assert.notEqual(clock.score,radio.current.score);
      near(clock.rate,radio.current.score.bpm/60);
      near(audio.wet,radio.current.score.space/100);
      near(clock.seconds,audio.now()-clock.startTime);
      near(clock.beat,clock.seconds*clock.rate);
      visits.push({id:radio.current.id,start:clock.startTime});
      plan();
    });
  }
  clock.sync(S.clone(radio.current.score));
  clock.setMetronome(true);
  plan();
  await clock.play();

  const notes=[], clicks=[], transitions=[];
  let time=clock.startTime;
  for (const [i,track] of radio.items.entries()) {
    const secondsPerBeat=60/order[i][1];
    for (const event of written(track)) notes.push({event,when:time+event.beat*secondsPerBeat});
    for (let beat=0;beat<track.beats;beat++) {
      clicks.push({when:time+beat*secondsPerBeat,accent:beat%track.score.meter===0});
    }
    time+=track.beats*secondsPerBeat;
    transitions.push({id:order[(i+1)%order.length][0],start:time});
  }
  const end=time;
  // Neither the frame rate nor the timer divides any bar length exactly.
  for (let i=0;audio.time<end+.001;i++) {
    audio.time=Math.min(end+.001,audio.time+.017+(i%5)*.003);
    if (i%2===0) clock.pump();
    clock.pulses((id,loop,age)=>flashes.push({id,loop,when:audio.time-age/1000}));
  }
  assert.equal(visits.length,order.length);
  for (const [i,visit] of visits.entries()) {
    assert.equal(visit.id,transitions[i].id);
    near(visit.start,transitions[i].start);
  }
  assert.equal(radio.index,0);
  assert.equal(audio.cuts,0);
  const onePass=list=>list.filter(n=>n.when<end-1e-8);
  assert.equal(onePass(audio.played).length,notes.length);
  assert.equal(onePass(flashes).length,notes.length);
  for (const [i,{event,when}] of notes.entries()) {
    assert.deepEqual(audio.played[i].event,event);
    near(audio.played[i].when,when);
    assert.equal(flashes[i].id,event.id);
    assert.equal(flashes[i].loop,!!event.loop);
    near(flashes[i].when,when);
  }
  assert.equal(onePass(audio.clicks).length,clicks.length);
  for (const [i,{when,accent}] of clicks.entries()) {
    near(audio.clicks[i].when,when);
    assert.equal(audio.clicks[i].accent,accent);
  }
  near(audio.played[notes.length].when,end);
  assert.deepEqual(audio.played[notes.length].event,notes[0].event);
  assert.deepEqual(album,before);
}
