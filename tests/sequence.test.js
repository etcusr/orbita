const test = require('node:test');
const assert = require('node:assert/strict');
const S = globalThis.OrbitaScore = require('../src/score.js');
const Transport = require('../src/transport.js');

const near = (a,b) => assert.ok(Math.abs(a-b)<1e-8, a+' != '+b);
const active = events => events.filter(e => !e.cancelled).sort((a,b) => a.when-b.when);

// Each fixture has a chord on the seam and isolated hits on either side.
function piece(id, bpm) {
  const score = {
    ...S.presets[0], bpm, space: 20 + 10*id,
    planets: [S.createPlanet(id),S.createPlanet(id+1)],
    loop: { ...S.createLoop(), length:4, grid:0, solo:true, notes:[
      {id,beat:0}, {id:id+1,beat:0}, {id,beat:.125}, {id,beat:1}, {id,beat:3.875}
    ] }
  };
  return { score, beats:4 };
}

function player(t, first, handles=true) {
  const notes=[], clicks=[], cancels=[], flashes=[];
  const page=globalThis.document=new EventTarget();
  const audio={
    time:0, now(){return this.time;}, unlock:async()=>{},
    space(value){this.wet=value;},
    play(event,when) {
      const note={event,when:Math.max(this.time,when)};
      notes.push(note);
      if (handles) return ()=>{note.cancelled=true;};
    },
    click(accent,when) {
      const click={accent,when:Math.max(this.time,when)};
      clicks.push(click);
      return ()=>{click.cancelled=true;};
    },
    cancel(from,hard) {
      cancels.push({from,hard});
      for (const note of notes) if (note.when>=from) note.cancelled=true;
    }
  };
  const clock=new Transport(audio,()=>{},err=>{throw err;});
  t.after(()=>{
    clock.pause();
    delete globalThis.document;
  });
  clock.sync(first.score);
  const pump=when=>{audio.time=when; clock.pump();};
  const frame=when=>{
    audio.time=when;
    clock.pulses((id,loop,age)=>flashes.push({id,loop,age}));
  };
  return { clock,audio,page,notes,clicks,cancels,flashes,pump,frame };
}

test('a queued chord crosses the boundary once, before the next timer and without cutting tails',async t=>{
  const a=piece(0,60), b=piece(2,120), c=piece(4,90);
  const {clock,audio,notes,cancels,flashes,pump,frame}=player(t,a);
  const visits=[];
  function advance(next) {
    assert.equal(clock.score,next.score);
    assert.equal(clock.rate,next.score.bpm/60);
    assert.equal(audio.wet,next.score.space/100);
    near(clock.beat,0);
    near(clock.seconds,0);
    visits.push(next);
    if (next===b) clock.sequence(b.beats,c,advance);
  }
  clock.sequence(a.beats,b,advance);
  await clock.play();
  const boundary=clock.startTime+4;
  pump(boundary-.15);
  pump(boundary-.04);
  const chord=notes.filter(n=>n.when===boundary);
  assert.deepEqual(chord.map(n=>n.event.id),[2,3]);
  near(notes.at(-1).when,boundary+.125/2);
  assert.equal(clock.score,a.score);
  assert.deepEqual(visits,[]);
  frame(boundary-.01);
  frame(boundary);
  pump(boundary);
  assert.deepEqual(visits,[b]);
  assert.deepEqual(flashes.map(n=>n.id),[0,2,3]);
  assert.ok(flashes.every(n=>n.loop));
  assert.deepEqual(notes.filter(n=>n.when===boundary),chord);
  assert.ok(notes.every(n=>!n.cancelled));
  pump(boundary+1.94);
  pump(boundary+2);
  assert.deepEqual(visits,[b,c]);
  assert.deepEqual(notes.filter(n=>n.when===boundary+2).map(n=>n.event.id),[4,5]);
  assert.deepEqual(cancels,[]);
});

for (const handles of [true,false]) {
  test('changing or removing the plan retracts only the obsolete suffix '+(handles?'by voice':'by time'),async t=>{
    const a=piece(0,60), b=piece(2,120), c=piece(4,90);
    const {clock,notes,clicks,cancels,pump}=player(t,a,handles);
    const visits=[];
    clock.sequence(4,b,()=>assert.fail('stale callback'));
    clock.setMetronome(true);
    await clock.play();
    const boundary=clock.startTime+4;
    pump(boundary-.15);
    const tail=notes.find(n=>n.event.beat===3.875);
    pump(boundary-.09);
    clock.sequence(4,c,()=>assert.fail('removed callback'));
    assert.deepEqual(active(notes).filter(n=>n.when===boundary).map(n=>n.event.id),[4,5]);
    clock.sequence(null);
    assert.deepEqual(active(notes).filter(n=>n.when===boundary).map(n=>n.event.id),[0,1]);
    clock.sequence(4,b,next=>visits.push(next));
    pump(boundary+.01);
    assert.deepEqual(visits,[b]);
    assert.ok(!tail.cancelled);
    assert.deepEqual(active(notes).filter(n=>n.when===boundary).map(n=>n.event.id),[2,3]);
    assert.equal(active(clicks).filter(n=>n.when===boundary && n.accent).length,1);
    assert.ok(cancels.every(c=>!c.hard && c.from>=boundary));
    pump(boundary+5);
    assert.equal(clock.score,b.score);
    near(clock.beat,10);
    assert.deepEqual(visits,[b]);
  });
}

test('pause, paused seek and rapid live scrubbing retain the plan and cancel outdated previews',async t=>{
  const a=piece(0,60), b=piece(2,120);
  const {clock,audio,notes,clicks,pump}=player(t,a);
  let visits=0;
  clock.sequence(4,b,()=>visits++);
  clock.setMetronome(true);
  await clock.play();
  pump(clock.startTime+3.94);
  clock.pause();
  assert.ok(active(notes).every(n=>n.when<audio.time));
  assert.ok(active(clicks).every(n=>n.when<audio.time));
  const count=notes.length;
  clock.seek(-10);
  near(clock.beat,0);
  clock.seek(3);
  pump(audio.time+100);
  near(clock.beat,3);
  near(clock.seconds,3);
  assert.equal(clock.playing,false);
  assert.equal(notes.length,count);
  await clock.play();
  for (const target of [0,3.98,1,3.95]) clock.seek(target);
  assert.ok(clock.playing);
  near(clock.beat,3.95);
  const boundary=clock.startTime+.05;
  const pending=active(notes).filter(n=>n.when>=audio.time);
  assert.deepEqual(pending.map(n=>n.event.id),[2,3]);
  for (const note of pending) near(note.when,boundary);
  assert.equal(active(clicks).filter(n=>n.when>=audio.time).length,1);
  pump(boundary+.02);
  assert.equal(visits,1);
  near(clock.beat,.04);
  near(clock.seconds,.02);
});

test('tempo changes retime the preview, while an explicit restart discards the plan',async t=>{
  const a=piece(0,60), b=piece(2,120), c=piece(4,80);
  const {clock,notes,pump}=player(t,a);
  clock.sequence(4,b,()=>assert.fail('restart retained the plan'));
  await clock.play();
  const end=clock.startTime+4;
  pump(end-.12);
  a.score.bpm=120;
  clock.sync(a.score);
  const chord=active(notes).filter(n=>n.event.id>=2 && n.event.beat===0);
  assert.equal(chord.length,2);
  for (const n of chord) near(n.when,end-.06);
  clock.sync(c.score,true);
  assert.ok(chord.every(n=>n.cancelled));
  near(clock.beat,0);
  near(clock.seconds,0);
  pump(end+5);
  assert.equal(clock.score,c.score);
});

test('one-second background ticks preserve every event across several changes of tempo',async t=>{
  const pieces=[piece(0,157),piece(2,41),piece(4,130),piece(6,160)];
  const {clock,notes,page,pump,clicks}=player(t,pieces[0]);
  const visits=[];
  function plan(i) {
    const j=(i+1)%pieces.length;
    clock.sequence(pieces[i].beats,pieces[j],next=>{visits.push(next);plan(j);});
  }
  plan(0);
  await clock.play();
  clock.setMetronome(true);
  page.hidden=true;
  page.dispatchEvent(new Event('visibilitychange'));
  const origin=clock.startTime, end=origin+40;
  for (let second=1;second<=40;second++) pump(origin+second);
  const expected=[], expectedClicks=[], expectedVisits=[];
  let start=origin;
  for (let i=0; start<=end; i=(i+1)%pieces.length) {
    const {score,beats}=pieces[i];
    if (start>origin) expectedVisits.push(pieces[i]);
    const rate=score.bpm/60;
    for (const event of S.events(score,0,beats)) {
      const when=start+event.beat/rate;
      if (when<=end) expected.push({event,when});
    }
    for (let beat=0;beat<beats;beat++) {
      const when=start+beat/rate;
      if (when<=end) expectedClicks.push({when,accent:beat===0});
    }
    start+=beats/rate;
  }
  assert.deepEqual(visits,expectedVisits);
  assert.deepEqual(active(notes).filter(n=>n.when<=end),expected);
  assert.deepEqual(active(clicks).filter(n=>n.when<=end),expectedClicks);
});

test('a long suspension skips missed notes and carries the precise residual time into the new score',async t=>{
  const a=piece(0,60), b=piece(2,120);
  const {clock,notes,pump,frame,flashes}=player(t,a);
  let count=0;
  function advance(next) {
    count++;
    clock.sequence(4,next===a?b:a,advance);
  }
  clock.sequence(4,b,advance);
  await clock.play();
  const wake=clock.startTime+6004.42;
  const before=notes.length;
  pump(wake);
  frame(wake);
  assert.equal(count,2001);
  assert.equal(clock.score,b.score);
  near(clock.seconds,.42);
  near(clock.beat,.84);
  assert.equal(notes.length,before+1);
  near(notes.at(-1).when,wake+.08);
  assert.deepEqual(flashes,[]);
});

test('pausing after a seam advances the visible piece even if no timer has fired',async t=>{
  const a=piece(0,60), b=piece(2,120);
  const {clock,audio}=player(t,a);
  const visits=[];
  clock.sequence(4,b,next=>visits.push(next));
  await clock.play();
  audio.time=clock.startTime+4.4;
  clock.pause();
  assert.deepEqual(visits,[b]);
  assert.equal(clock.playing,false);
  assert.equal(clock.score,b.score);
  near(clock.seconds,.4);
  near(clock.beat,.8);
});

test('disarming the plan at an audible downbeat preserves edits and cannot play a second chord',async t=>{
  const a=piece(0,60), b=piece(2,120), c=piece(4,90);
  const {clock,audio,notes,pump}=player(t,a);
  clock.sequence(4,b,()=>assert.fail('late callback while editing'));
  await clock.play();
  const boundary=clock.startTime+4;
  pump(boundary-.1);
  audio.time=boundary;
  a.score.name='Edit in progress';
  clock.sequence(null);
  assert.equal(clock.score,a.score);
  assert.deepEqual(notes.filter(n=>n.when===boundary).map(n=>n.event.id),[2,3]);
  assert.ok(active(notes).filter(n=>n.when>boundary).every(n=>n.event.id<2));
  pump(boundary+5);
  assert.equal(clock.score,a.score);
  near(clock.beat,9);
  clock.sequence(12,b,()=>assert.fail('late callback during an explicit restart'));
  pump(boundary+7.94);
  audio.time=boundary+8.01;
  clock.sync(c.score,true);
  assert.equal(clock.score,c.score);
  near(clock.beat,0);
});

test('a known short next piece does not queue hits beyond its own endpoint',async t=>{
  const a=piece(0,60), b=piece(2,120), c=piece(4,90);
  b.beats=.125;
  const {clock,notes,pump}=player(t,a);
  clock.sequence(4,b,next=>clock.sequence(next.beats,c,()=>{}));
  await clock.play();
  const boundary=clock.startTime+4;
  pump(boundary-.05);
  assert.deepEqual(notes.filter(n=>n.when>=boundary).map(n=>n.event.id),[2,3]);
  pump(boundary);
  pump(boundary+.0625);
  assert.equal(clock.score,c.score);
  assert.deepEqual(notes.filter(n=>n.when===boundary+.0625).map(n=>n.event.id),[4,5]);
});

test('a repeating piece keeps its next chord when a live strike and metronome toggle land in the preview',async t=>{
  const a=piece(0,120);
  const {clock,notes,clicks,pump}=player(t,a);
  let visits=0;
  const repeat=()=>{visits++;clock.sequence(4,a,repeat);};
  clock.sequence(4,a,repeat);
  await clock.play();
  const boundary=clock.startTime+2;
  pump(boundary-.08);
  clock.performed(a.score.loop.notes[0],clock.beat);
  clock.setMetronome(true);
  assert.equal(active(clicks).length,1);
  clock.setMetronome(false);
  assert.equal(active(clicks).length,0);
  clock.setMetronome(true);
  pump(boundary);
  assert.equal(visits,1);
  assert.deepEqual(active(notes).filter(n=>n.when===boundary).map(n=>n.event.id),[0,1]);
  assert.deepEqual(active(clicks),[{when:boundary,accent:true}]);
  pump(boundary+1.94);
  pump(boundary+2);
  assert.equal(visits,2);
  assert.deepEqual(active(notes).filter(n=>n.when===boundary+2).map(n=>n.event.id),[0,1]);
});

test('seeking to the end while paused waits for unlock and starts the next piece exactly once',async t=>{
  const a=piece(0,60), b=piece(2,120);
  const {clock,notes,pump,audio}=player(t,a);
  let release;
  audio.unlock=()=>new Promise(resolve=>{release=resolve;});
  const visits=[];
  clock.sequence(4,b,next=>visits.push(next));
  clock.seek(400);
  near(clock.beat,4);
  assert.equal(clock.score,a.score);
  assert.equal(notes.length,0);
  const playing=clock.play();
  pump(100);
  assert.deepEqual(visits,[]);
  release();
  await playing;
  const boundary=clock.startTime;
  pump(boundary);
  assert.deepEqual(visits,[b]);
  near(clock.seconds,0);
  assert.deepEqual(notes.filter(n=>n.when===boundary).map(n=>n.event.id),[2,3]);
});
