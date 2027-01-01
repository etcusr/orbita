/* Playback uses AudioContext.currentTime. Animation and the clock read from the
   same anchors. Editing re-anchors the next window without rewinding a beat. */
(function(root) {
  'use strict';
  const timeAt=(track,beat)=>track.startTime+(beat-track.baseBeat)/track.rate;

  class Transport {
    constructor(engine, onState, onError) {
      this.engine=engine;
      this.onState=onState;
      this.onError=onError;
      this.playing=false;
      this.pending=false;
      this.startTime=0;
      this.baseBeat=0;
      this.baseSeconds=0;
      this.cursor=0;
      this.queue=[];
      this.played=[];
      this.metronome=false;
      this.ticks=[];
      this.plan=null;
      this.epoch=0;
      this.visibility=()=>this.pump();
    }
    get seconds() {
      return this.baseSeconds + (this.playing? Math.max(0,this.engine.now()-this.startTime):0);
    }
    get beat() {
      return this.baseBeat + (this.playing? Math.max(0,this.engine.now()-this.startTime)*this.rate:0);
    }
    async play(ready) {
      if (this.playing || this.pending) return;
      const attempt=++this.epoch;
      this.pending=true;
      try {
        // Open the device in the gesture. Set the downbeat only after
        // the opening notes are prepared, and honour a pause in between.
        const launch=this.engine.unlock(ready&&ready.then(()=>attempt===this.epoch));
        if(ready){this.onState();await Promise.all([launch,ready]);}
        else await launch;
        if (attempt!==this.epoch) return;
        this.pending=false;
        this.playing=true;
        this.startTime=this.engine.now()+.048;
        this.cursor=this.baseBeat;
        this.pump();
        if (!this.playing) return;
        this.timer=setInterval(()=>this.pump(),28);
        root.document?.addEventListener('visibilitychange',this.visibility);
        this.onState();
      } catch(err) {
        if (attempt!==this.epoch) return;
        this.pause();
        this.onError(err);
      }
    }
    pump() {
      if (!this.playing || this.advancing) return;
      this.advance(this.engine.now());
      if (!this.playing) return;
      const now=this.engine.now();
      const plan=this.plan;
      try {
        this.fill(this,now,plan?.beats??Infinity);
        if (plan && this.cursor>=plan.beats) {
          // The next downbeat belongs to the new score, even if a background
          // timer only wakes up a second later. Keep its own tempo and cursor.
          plan.startTime=timeAt(this,plan.beats);
          this.fill(plan,now,plan.next.beats??Infinity);
        }
      } catch (error) {
        this.pause();
        this.onError(error);
        return;
      } finally {
        this.extra=false;
      }
      while (this.queue[0]?.when<now-.3) this.queue.shift();
    }
    // Reserve a little extra audio before compiling a shader or changing a
    // large scene. Keep normal playback, recording and editing low latency.
    reserve() {
      if (!this.playing) return;
      this.extra=true;
      // An automatic camera change can originate inside onAdvance. Keep
      // the request until the outer pump actually fills the new score.
      if (!this.advancing) this.pump();
    }
    fill(track,now,limit) {
      // After a background-tab stall, skip missed notes instead of playing a burst.
      const {rate}=track;
      const current=track.baseBeat+(now-track.startTime)*rate;
      const begin=Math.max(track.cursor,current-.025*rate);
      // Some background tabs wake their timers only once a second. Fill the
      // longer window on visibilitychange, before the first throttled tick.
      // Even at 160 BPM, leave room for the first repeat of a live note
      // rounded back half a beat in the shortest (four-beat) phrase.
      const ahead=this.extra?Math.min(2.6*rate,(track.score.loop?.length||4)-.55):
        root.document?.hidden?Math.min(1.4*rate,3.45):.155*rate;
      const end=Math.min(limit,current+ahead);
      if (begin>=end) return;
      if (this.metronome) this.clicks(track,begin,end);
      // The scheduled cursor can be ahead of the sound by more than a beat.
      // Resuming playback may revisit that window. Retire only audible strikes.
      if (track===this) this.played=this.played.filter(hit=>hit.until>=current-.025*rate);
      for (const e of root.OrbitaScore.events(track.score,begin,end)) {
        // The player has already heard this live strike. A forward quantization
        // must not sound it again until the *next* lap.
        if (track===this && e.loop && this.played.some(n=>n.id===e.id && Math.abs(e.beat-n.target)<1e-8)) continue;
        const when=timeAt(track,e.beat);
        const cancel=this.engine.play(e,when);
        track.queue.push({id:e.id,beat:e.beat,when,loop:!!e.loop,cancel,note:e});
      }
      track.cursor=end;
    }
    // Keep already sounding voices on the same reverb bus. A changed plan
    // invalidates only the scheduled suffix, including its metronome clicks.
    trim(track,beat) {
      if (track.cursor<=beat) return;
      const now=this.engine.now(), from=timeAt(track,beat);
      let first=Infinity;
      const keep=event=>{
        if (event.when<from) return true;
        if (event.when>now) {
          if (typeof event.cancel==='function') event.cancel();
          else first=Math.min(first,event.when);
        }
        return false;
      };
      track.queue=track.queue.filter(keep);
      track.ticks=track.ticks.filter(keep);
      if (first<Infinity) this.engine.cancel(first,false);
      track.cursor=beat;
    }
    sequence(beats,next,onAdvance) {
      if (beats!==null && (!Number.isFinite(beats) || beats<=0 || !next?.score)) {
        throw new RangeError('Недопустимый переход между пьесами.');
      }
      // Disarming a playlist for editing must never swap out the edited score,
      // even between a scheduled downbeat and a late UI frame.
      const now=this.engine.now();
      // These arguments describe the piece that was current on entry. If its
      // boundary passed, onAdvance has already chosen the new piece's plan.
      if (beats!==null && this.advance(now)) return this.pump();
      const old=this.plan;
      if (beats===null) {
        if (!old) return;
        if (old.queue[0]?.when<=now || old.ticks[0]?.when<=now) {
          // A downbeat has already sounded. Resume strictly after it.
          this.cursor=Math.max(this.cursor,this.beat+1e-8);
        }
      }
      if (old && old.beats===beats && old.score===next.score && old.rate===next.score.bpm/60 &&
          old.next.beats===next.beats) {
        old.next=next;
        old.onAdvance=onAdvance;
        return;
      }
      if (old) this.trim(old,0);
      this.plan=null;
      if (beats!==null) {
        if (this.playing) this.trim(this,beats);
        this.plan={beats,next,onAdvance,score:next.score,rate:next.score.bpm/60,
          baseBeat:0,cursor:0,queue:[],ticks:[]};
      }
      this.pump();
    }
    // Queue controls call this before moving or removing a slot, while the
    // indices in an already audible transition still identify the right song.
    advance(now=this.engine.now()) {
      if (this.advancing || !Number.isFinite(now)) return false;
      let advanced=false;
      // Re-arm synchronously in onAdvance. A long suspension can span several
      // pieces: carry the original audio time through them without recursion.
      while (this.playing && this.plan) {
        const plan=this.plan;
        const boundary=timeAt(this,plan.beats);
        if (now<boundary) break;
        advanced=true;
        this.plan=null;
        this.startTime=boundary;
        this.baseBeat=this.baseSeconds=0;
        this.score=plan.score;
        this.rate=plan.rate;
        this.cursor=plan.cursor;
        this.queue=plan.queue;
        this.ticks=plan.ticks;
        this.played=[];
        this.engine.space(this.score.space/100);
        this.advancing=true;
        try { plan.onAdvance?.(plan.next); }
        finally { this.advancing=false; }
      }
      return advanced;
    }
    clicks(track,begin,end) {
      const now=this.engine.now();
      track.ticks=track.ticks.filter(c=>c.when>=now);
      for (let b=Math.ceil(begin);b<end;b++) {
        const when=timeAt(track,b);
        track.ticks.push({when,cancel:this.engine.click(b%(track.score.meter||4)===0,when)});
      }
    }
    clearClicks() {
      const now=this.engine.now();
      for (const track of [this,this.plan]) {
        if (!track) continue;
        for (const tick of track.ticks) if (tick.when>=now) tick.cancel();
        track.ticks=[];
      }
    }
    setMetronome(on) {
      if (this.metronome===on) return;
      this.metronome=on;
      if (on && this.playing) {
        this.advance(this.engine.now());
        this.clicks(this,this.beat,this.cursor);
        if (this.plan) this.clicks(this.plan,0,this.plan.cursor);
      }
      if (!on) this.clearClicks();
    }
    performed(note,atBeat) {
      const length=this.score.loop.length;
      const target=note.beat+Math.round((atBeat-note.beat)/length)*length;
      this.played.push({id:note.id,target,until:target+1e-8});
      const now=this.engine.now();
      this.queue=this.queue.filter(event=>{
        if (event.id!==note.id || Math.abs(event.beat-target)>1e-8 || event.when<now) return true;
        event.cancel?.();
        return false;
      });
    }
    pulses(onNote) {
      const now=this.engine.now();
      if (this.playing && this.plan && now>=timeAt(this,this.plan.beats)) this.pump();
      while (this.queue[0]?.when<=now) {
        const event=this.queue.shift();
        if (now-event.when<.25) onNote(event.id,event.loop,(now-event.when)*1000,event.note);
      }
    }
    anchor(now) {
      if (!this.playing) return;
      const dt=Math.max(0,now-this.startTime);
      this.baseSeconds+=dt;
      this.baseBeat+=dt*this.rate;
      this.startTime=Math.max(this.startTime,now);
    }
    pause() {
      this.epoch++;
      this.pending=false;
      const now=this.engine.now();
      this.advance(now);
      this.anchor(now);
      this.engine.cancel(now,true);
      this.clearWindows();
      this.playing=false;
      clearInterval(this.timer);
      root.document?.removeEventListener('visibilitychange',this.visibility);
      this.onState();
    }
    clearWindows() {
      this.clearClicks();
      this.queue=[];
      if (this.plan) {
        this.plan.queue=[];
        this.plan.cursor=0;
      }
    }
    seek(beat) {
      if (!Number.isFinite(beat)) return;
      this.advance(this.engine.now());
      if (this.playing) {
        this.trim(this,0);
        if (this.plan) this.trim(this.plan,0);
      }
      this.played=[];
      this.cursor=this.baseBeat=Math.max(0,Math.min(beat,this.plan?.beats??Infinity));
      this.baseSeconds=this.baseBeat/this.rate;
      this.startTime=this.engine.now()+.048;
      this.pump();
    }
    sync(score, restart=false) {
      const now=this.engine.now();
      this.anchor(now);
      this.score=score;
      this.rate=score.bpm/60;
      this.engine.space(score.space/100);
      if (this.playing || restart) {
        this.clearWindows();
        this.engine.cancel(now,restart);
      }
      if (restart) {
        this.plan=null;
        this.played=[];
        this.baseBeat=this.baseSeconds=0;
        this.startTime=now+.048;
      }
      this.cursor=this.baseBeat;
      this.pump();
    }
  }
  if (typeof module!=='undefined') module.exports=Transport;
  else root.OrbitaTransport=Transport;
})(globalThis);
