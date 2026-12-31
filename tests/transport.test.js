const test = require('node:test');
const assert = require('node:assert/strict');
const S = global.OrbitaScore = require('../src/score.js');
const Radio = require('../src/radio.js');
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

test('an automatic camera change reserves the new score before the first frame',async t=>{
  const {clock,synth}=player(t);
  const radio=new Radio(), first=radio.current, second=radio.items[1];
  clock.sync(first.score);
  clock.sequence(first.beats,radio.cue(),()=>{
    radio.pick(1);
    clock.sequence(second.beats,radio.cue());
    clock.reserve();
  });
  await clock.play();
  const edge=clock.startTime+Radio.duration(first);
  synth.time=edge-.08;
  clock.pump();
  synth.time=edge+.004;
  clock.pulses(()=>{});
  assert.ok(clock.cursor/clock.rate>2.5);
  synth.time=edge+2.35;
  clock.pump();
  assert.ok(clock.cursor/clock.rate<2.7);
  assert.deepEqual(synth.voices.filter(v=>v.when>=edge).map(v=>v.event),S.events(second.score,0,clock.cursor));
});

// Model the player re-arming the next piece synchronously in changeTrack.
// The audio clock crosses the boundary before the main thread gets a turn.
async function lateTransition(t) {
  const {clock,synth}=player(t);
  const radio=new Radio(), visits=[];
  function arm() {
    clock.sequence(radio.current.beats,radio.cue(),next=>{
      radio.pick(next.index);
      visits.push(next.score.name);
      arm();
    });
  }
  clock.sync(S.clone(radio.current.score));
  arm();
  await clock.play();
  const edge=clock.startTime+Radio.duration(radio.current);
  synth.time=edge-.07;
  clock.pump();
  synth.time=edge+.004;
  return {clock,synth,radio,arm,visits,edge};
}

test('a late repeat command cannot overwrite the plan armed by a track change',async t=>{
  const {clock,synth,radio,arm,visits,edge}=await lateTransition(t);
  const second=radio.items[1];
  radio.repeat=true;
  arm();
  assert.deepEqual(visits,[second.score.name]);
  assert.equal(clock.plan.beats,second.beats);
  assert.deepEqual(clock.plan.next,radio.cue());
  near(clock.seconds,.004);
  const chord=S.events(second.score,0,1e-8);
  assert.deepEqual(synth.voices.filter(v=>Math.abs(v.when-edge)<1e-8).map(v=>v.event),chord);
  synth.time=edge+Radio.duration(second);
  clock.pump();
  assert.deepEqual(visits,[second.score.name,second.score.name]);
});

test('advancing before a reorder binds the audible piece to its new slot',async t=>{
  const {clock,synth,radio,arm,visits,edge}=await lateTransition(t);
  const second=radio.items[1], fourth=radio.items[3];
  clock.advance();
  radio.move(1,2);
  arm();
  assert.deepEqual(visits,[second.score.name]);
  assert.equal(radio.index,2);
  assert.deepEqual(clock.score,radio.current.score);
  assert.deepEqual(clock.plan.next,radio.cue());
  synth.time=edge+Radio.duration(second);
  clock.pump();
  assert.deepEqual(visits,[second.score.name,fourth.score.name]);
  assert.equal(radio.current,fourth);
});

test('removing the newly audible slot starts its successor once and clears the old preview',async t=>{
  const {clock,synth,radio,arm,visits}=await lateTransition(t);
  const second=radio.items[1], third=radio.items[2];
  clock.advance();
  radio.remove(radio.index);
  clock.sync(S.clone(radio.current.score),true);
  arm();
  clock.pump();
  assert.deepEqual(visits,[second.score.name]);
  assert.equal(radio.current,third);
  assert.deepEqual(clock.score,third.score);
  assert.deepEqual(clock.plan.next,radio.cue());
  assert.deepEqual(synth.voices.map(v=>v.event),S.events(third.score,0,clock.cursor));
});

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

test('a later audio device error stops the scheduler and allows the same piece to resume',async t=>{
  const {clock,synth,score}=player(t);
  const faults=[];
  clock.onError=error=>faults.push(error);
  await clock.play();
  const play=synth.play;
  const problem=new Error('Audio interrupted');
  synth.play=()=>{throw problem};
  const next=S.events(score,1,32)[0];
  synth.time=clock.startTime+next.beat/clock.rate-.05;
  clock.pump();
  assert.deepEqual(faults,[problem]);
  assert.equal(clock.playing,false);
  const beat=clock.beat;
  synth.play=play;
  await clock.play();
  assert.equal(clock.playing,true);
  near(clock.beat,beat);
  assert.ok(synth.voices.length);
});
