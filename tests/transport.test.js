const test = require('node:test');
const assert = require('node:assert/strict');
const S = global.OrbitaScore = require('../src/score.js');
const Transport = require('../src/transport.js');

function player(t) {
  const synth = {
    time:0, voices:[], now(){return this.time;}, unlock:async()=>{},
    play(event,when){this.voices.push({event,when});},
    space(v){this.wet=v;},
    cancel(at,hard){this.voices=this.voices.filter(e=>!hard && e.when<at);}
  };
  const score=S.clone(S.presets[0]);
  const clock=new Transport(synth,()=>{},err=>{throw err;});
  t.after(()=>clock.pause());
  clock.sync(score);
  return {clock,synth,score};
}
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' != '+b);

test('live lookahead matches the start, order and wall time of exported events',async t=>{
  const {clock,synth,score}=player(t);
  await clock.play();
  const start=clock.startTime, flashes=[];
  for (let i=0;i<1000;i++) {
    synth.time=start+i*.031;
    clock.pump();
    clock.pulses(id=>flashes.push(id));
  }
  const expected=S.events(score,0,clock.beat+1e-6);
  assert.deepEqual(flashes,expected.map(n=>n.id));
  const rendered=synth.voices.filter(n=>n.when<=synth.time);
  assert.equal(rendered.length,expected.length);
  for (let i=0;i<expected.length;i++) {
    near(rendered[i].when-start,expected[i].beat*60/score.bpm);
    assert.deepEqual(rendered[i].event,expected[i]);
  }
});

test('tempo, pause, resume and reset preserve their respective time domains',async t=>{
  const {clock,synth,score}=player(t);
  await clock.play();
  synth.time=clock.startTime+2;
  near(clock.beat,2.4);
  score.bpm=120;
  clock.sync(score);
  near(clock.beat,2.4);
  synth.time+=.7;
  near(clock.beat,3.8);
  clock.pause();
  synth.time+=32;
  near(clock.beat,3.8); near(clock.seconds,2.7);
  await clock.play();
  synth.time=clock.startTime+2;
  near(clock.beat,7.8); near(clock.seconds,4.7);
  clock.sync(score,true);
  near(clock.beat,0); near(clock.seconds,0);
  assert.equal(synth.voices.length,1);
});

test('a late scheduler does not dump missed notes into the current frame',async t=>{
  const {clock,synth}=player(t);
  await clock.play();
  synth.time=900;
  const before=synth.voices.length;
  clock.pump();
  assert.ok(synth.voices.slice(before).every(n=>n.when>=899.975));
  let count=0;
  clock.pulses(()=>count++);
  assert.ok(count<5);
});

test('muting before an onset cancels that pending sound and its flash',async t=>{
  const {clock,synth,score}=player(t);
  await clock.play();
  assert.equal(synth.voices.length,1);
  score.planets.forEach(p=>p.muted=true);
  clock.sync(score);
  assert.equal(synth.voices.length,0);
  synth.time=.15;
  clock.pulses(()=>assert.fail('stale flash'));
});

test('pause during an asynchronous unlock cannot resurrect playback',async t=>{
  const {clock,synth}=player(t);
  let ready;
  synth.unlock=()=>new Promise(resolve=>{ready=resolve;});
  const pending=clock.play();
  clock.pause();
  ready();
  await pending;
  assert.equal(clock.playing,false);
  assert.equal(synth.voices.length,0);
});

test('one-second background timer ticks cover every beat without doubling the visible window',async t=>{
  const {clock,synth,score}=player(t);
  const visibility=new EventTarget();
  global.document=visibility;
  try {
    await clock.play();
    visibility.hidden=true;
    visibility.dispatchEvent(new Event('visibilitychange'));
    for (let i=1;i<=12;i++) {
      synth.time=clock.startTime+i;
      clock.pump();
    }
    visibility.hidden=false;
    visibility.dispatchEvent(new Event('visibilitychange'));
    const expected=S.events(score,0,12*score.bpm/60);
    assert.deepEqual(synth.voices.filter(e=>e.when<synth.time).map(e=>e.event),expected);
  } finally {
    clock.pause();
    delete global.document;
  }
});

test('the practice metronome follows the audio anchor without becoming a score event',async t=>{
  const {clock,synth,score}=player(t);
  const clicks=[];
  synth.click=(accent,at)=>{
    const event={accent,at,removed:false};
    clicks.push(event);
    return ()=>{event.removed=true;};
  };
  const initial=S.clone(score);
  await clock.play();
  assert.equal(clicks.length,0);
  clock.setMetronome(true);
  clock.setMetronome(true);
  const origin=clock.startTime;
  for (let k=0;k<200;k++) {
    synth.time=origin+k*.02;
    clock.pump();
  }
  assert.equal(clicks.length,5);
  for (let i=0;i<5;i++) {
    near(clicks[i].at,origin+i*60/score.bpm);
    assert.equal(clicks[i].accent,i%4===0);
    assert.equal(clicks[i].removed,false);
  }
  assert.deepEqual(score,initial);
  synth.time=origin+5*60/score.bpm-.08;
  clock.pump();
  const waiting=clicks.at(-1);
  assert.ok(waiting.at>synth.time);
  clock.setMetronome(false);
  assert.equal(waiting.removed,true);
  clock.setMetronome(true);
  assert.notEqual(clicks.at(-1),waiting);
  score.bpm=120;
  const before=clicks.at(-1);
  clock.sync(score);
  assert.equal(before.removed,true);
  assert.ok(clicks.at(-1).at<before.at);
  clock.pause();
  assert.equal(clicks.at(-1).removed,true);
  assert.equal(clock.ticks.length,0);
});
