/* Listen and answer. A round remembers the order of the planets, never how
   fast the player found them. Only an explicit transfer changes the score. */
(function(root) {
  'use strict';
  const rounds=5;
  const rhythms=[
    [0,1,2,3.5,4,5,6.5],
    [0,1.5,2.5,3,4,5.5,7],
    [0,1,2.5,3.5,4.5,6,7],
    [0,1,2,3,4,5,6]
  ];

  function phrase(score,rng=Math.random) {
    const pool=score.planets.filter(p=>!p.muted && p.volume>0);
    if (pool.length<2) return [];
    const choose=list=>list[Math.floor(rng()*list.length)];
    const timing=choose(rhythms), result=[];
    let last;
    for (const [i,beat] of timing.entries()) {
      // Start with a clear interval. Later steps favour nearby notes, and
      // return to familiar keys so eight planets never feel like a password.
      let choices=pool.filter(p=>p!==last);
      if (last) {
        const different=choices.filter(p=>p.degree!==last.degree);
        if (different.length) choices=different;
        const near=choices.filter(p=>Math.abs(p.degree-last.degree)<9);
        if (near.length>1 && rng()<.78) choices=near;
      }
      if (i===2 && choices.length>1) choices=choices.filter(p=>p.id!==result[0].id);
      if (i>2 && rng()<.46) {
        const familiar=choices.filter(p=>result.some(n=>n.id===p.id));
        if (familiar.length) choices=familiar;
      }
      last=choose(choices);
      result.push({id:last.id,beat});
    }
    return result;
  }

  function merge(score,notes) {
    const S=root.OrbitaScore;
    const loop=S.clone(score.loop||S.createLoop());
    const grid=loop.grid;
    if (loop.length===4 && notes.some(n=>n.beat>=4)) {
      if (loop.notes.length*2>S.maxLoopNotes) return null;
      const repeat=loop.notes.map(n=>({...n,beat:n.beat+4}));
      loop.length=8;
      loop.notes.push(...repeat);
    }
    loop.grid=.25;
    loop.muted=false;
    for (const n of notes) {
      // A duplicate is safe. A full grid must not accept only half a phrase.
      if (loop.notes.length===S.maxLoopNotes && !S.duplicate(loop,n.id,n.beat)) return null;
      S.putNote(loop,n.id,n.beat);
    }
    loop.grid=grid;
    return loop;
  }

  class Echo {
    constructor({sound,preview,enter,leave,paint,highlight,invalidate,error}) {
      Object.assign(this,{sound,preview,enter,leave,paint,highlight,invalidate,error});
      this.phase='idle';
      this.generation=0;
      this.ear=false;
    }
    get active() { return this.phase!=='idle'; }
    get playing() { return this.phase==='listen'; }
    get done() { return this.phase==='solved'; }
    get length() { return this.round+2; }
    get steps() { return this.sequence.slice(0,this.length); }

    start(score) {
      const sequence=phrase(score);
      if (!sequence.length) return false;
      if (!this.active) this.enter();
      this.score=score;
      this.sequence=sequence;
      this.round=1;
      this.replay();
      return true;
    }

    async replay() {
      const generation=++this.generation;
      this.phase='prepare';
      this.index=0;
      this.help=false;
      this.miss=false;
      this.paint();
      try {
        if (!this.preview) {
          this.sound.cancel(this.sound.now(),true);
          await this.sound.unlock();
          if (generation!==this.generation) return;
        }
        const start=(this.preview?0:this.sound.now())+.34;
        const notes=[];
        this.queue=[];
        const speed=Math.min(120,Math.max(58,this.score.bpm))/60;
        for (const step of this.steps) {
          const p=this.score.planets.find(t=>t.id===step.id);
          const time=start+step.beat/speed;
          const note=root.OrbitaScore.note(this.score,p,step.beat);
          if (this.preview) notes.push({...note,time});
          else this.sound.play(note,time);
          this.queue.push({id:step.id,time});
        }
        if (this.preview) {
          this.clip=this.preview.phrase(notes,this.score.space/100);
          const ready=await this.clip.ready;
          if (generation!==this.generation) return;
          if (!ready) return this.suspend();
        }
        this.phase='listen';
        this.paint();
        this.invalidate();
      } catch(e) {
        if (generation!==this.generation) return;
        if (this.preview) this.suspend();
        else this.stop();
        this.error(e);
      }
    }

    tick() {
      if (!this.playing) return;
      const now=this.clip?this.clip.now():this.sound.now();
      if (now==null) return this.suspend();
      while (this.queue[this.index]?.time<=now) {
        const note=this.queue[this.index++];
        if (!this.ear) this.highlight(note.id,now-note.time);
        this.paint();
      }
      if (now>=this.queue.at(-1).time+.45) {
        this.phase='answer';
        this.index=0;
        this.paint();
      }
    }

    answer(id) {
      if (this.phase!=='answer') return;
      const expected=this.sequence[this.index].id;
      this.miss=expected!==id;
      if (this.ear && this.miss) {
        const a=this.score.planets.find(p=>p.id===id);
        const b=this.score.planets.find(p=>p.id===expected);
        // Two planets can be tuned to an indistinguishable pitch and voice.
        const S=root.OrbitaScore;
        if (a&&!a.muted&&a.volume&&a.voice===b.voice&&S.sounding(this.score,a)===S.sounding(this.score,b)) this.miss=false;
      }
      if (!this.miss) {
        this.help=false;
        if (++this.index===this.length) this.phase='solved';
      }
      this.paint();
    }

    next() {
      if (this.done) {
        if (this.round===rounds) return this.start(this.score);
        this.round++;
      }
      this.replay();
    }
    suspend() {
      if (!['prepare','listen'].includes(this.phase)) return;
      this.generation++;
      if (this.preview) this.clip?.stop();
      else this.sound.cancel(this.sound.now(),true);
      this.phase='hold';
      this.index=0;
      this.paint();
    }
    stop(resume=true) {
      this.generation++;
      if (this.preview) this.preview.stop();
      else this.sound.cancel(this.sound.now(),true);
      this.phase='idle';
      this.leave(resume);
    }
  }
  Echo.rounds=rounds;
  Echo.phrase=phrase;
  Echo.merge=merge;
  if (typeof module!=='undefined') module.exports=Echo;
  else root.OrbitaEcho=Echo;
})(globalThis);
