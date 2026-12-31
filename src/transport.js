/* Playback uses AudioContext.currentTime. Animation and the clock read from the
   same anchors. Editing re-anchors the next window without rewinding a beat. */
(function(root) {
  'use strict';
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
      this.epoch=0;
      this.visibility=()=>this.pump();
    }
    get seconds() {
      return this.baseSeconds + (this.playing? Math.max(0,this.engine.now()-this.startTime):0);
    }
    get beat() {
      return this.baseBeat + (this.playing? Math.max(0,this.engine.now()-this.startTime)*this.rate:0);
    }
    async play() {
      if (this.playing || this.pending) return;
      const attempt=++this.epoch;
      this.pending=true;
      try {
        await this.engine.unlock();
        if (attempt!==this.epoch) return;
        this.pending=false;
        this.playing=true;
        this.startTime=this.engine.now()+.048;
        this.cursor=this.baseBeat;
        this.pump();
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
      if (!this.playing) return;
      const now=this.engine.now();
      // After a background-tab stall, skip missed notes instead of playing a burst.
      const current=this.baseBeat+(now-this.startTime)*this.rate;
      const begin=Math.max(this.cursor,current-.025*this.rate);
      // Some background tabs wake their timers only once a second. Fill the
      // longer window on visibilitychange, before the first throttled tick.
      // Even at 160 BPM, leave room for the first repeat of a live note
      // rounded back half a beat in the shortest (four-beat) phrase.
      const end=current+(root.document?.hidden?Math.min(1.4*this.rate,3.45):.155*this.rate);
      if (begin>=end) return;
      if (this.metronome) this.clicks(begin,end);
      // The scheduled cursor can be ahead of the sound by more than a beat.
      // Resuming playback may revisit that window. Retire only audible strikes.
      this.played=this.played.filter(hit=>hit.until>=current-.025*this.rate);
      for (const e of root.OrbitaScore.events(this.score,begin,end)) {
        // The player has already heard this live strike. A forward quantization
        // must not sound it again until the *next* lap.
        if (e.loop && this.played.some(n=>n.id===e.id && Math.abs(e.beat-n.target)<1e-8)) continue;
        const when=this.startTime+(e.beat-this.baseBeat)/this.rate;
        const cancel=this.engine.play(e,when);
        this.queue.push({id:e.id,beat:e.beat,when,loop:!!e.loop,cancel});
      }
      this.cursor=end;
      while (this.queue[0]?.when<now-.3) this.queue.shift();
    }
    clicks(begin,end) {
      const now=this.engine.now();
      this.ticks=this.ticks.filter(c=>c.when>=now);
      for (let b=Math.ceil(begin);b<end;b++) {
        const when=this.startTime+(b-this.baseBeat)/this.rate;
        this.ticks.push({when,cancel:this.engine.click(b%4===0,when)});
      }
    }
    clearClicks() {
      const now=this.engine.now();
      for (const tick of this.ticks) if (tick.when>=now) tick.cancel();
      this.ticks=[];
    }
    setMetronome(on) {
      if (this.metronome===on) return;
      this.metronome=on;
      if (on && this.playing) this.clicks(this.beat,this.cursor);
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
      while (this.queue[0]?.when<=now) {
        const event=this.queue.shift();
        if (now-event.when<.25) onNote(event.id,event.loop,(now-event.when)*1000);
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
      this.anchor(now);
      this.engine.cancel(now,true);
      this.clearClicks();
      this.playing=false;
      this.queue=[];
      clearInterval(this.timer);
      root.document?.removeEventListener('visibilitychange',this.visibility);
      this.onState();
    }
    sync(score, restart=false) {
      const now=this.engine.now();
      this.anchor(now);
      this.score=score;
      this.rate=score.bpm/60;
      this.engine.space(score.space/100);
      if (this.playing || restart) {
        this.clearClicks();
        this.engine.cancel(now,restart);
        this.queue=[];
      }
      if (restart) {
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
