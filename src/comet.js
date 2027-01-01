/* A guest in the sky. The flight uses the display clock, the reply and
   the small constellation use the audio clock. No edits to the score. */
(function(root) {
  'use strict';
  const $=id=>document.getElementById(id);
  const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
  const tau=Math.PI*2;
  function hash(id) {
    let n=0x811c9dc5;
    for(const c of String(id))n=Math.imul(n^c.charCodeAt(0),0x1000193);
    return n>>>0;
  }
  class Comet {
    constructor(actions) {
      Object.assign(this,actions);
      this.auto=this.read('comets',true)!==false;
      this.node=$('visitor');
      this.canvas=$('comet');
      this.button=$('catch-comet');
      this.row=$('catch-row');
      this.head=$('comet-head');
      this.view=new OrbitaGuest();
      this.toolbar=this.node.parentElement.querySelector('.toolbar');
      this.last=-Infinity;
      this.head.onpointerdown=e=>{
        if(e.button===0)this.head.setPointerCapture?.(e.pointerId);
      };
      this.button.onclick=this.head.onclick=e=>{
        e.preventDefault();
        if(this.fly)this.action();
      };
      const measure=()=>{this.bounds=null;};
      if(root.ResizeObserver){
        const observer=new ResizeObserver(measure);
        for(const el of [this.node.parentElement,this.toolbar,$('heading'),$('viewfinder'),$('compact')])observer.observe(el);
      }
      root.addEventListener('resize',measure);
      root.addEventListener('pagehide',()=>this.stop());
    }
    track(track) {
      this.stop();
      this.tune=track;
      this.prior=this.clock.beat;
      if(!track)return;
      // Leave space for the opening theme. One passing visitor per song,
      // arriving on a downbeat, never as the result of a scrub.
      this.id=hash(track.id);
      this.cue=(6+this.id%4)*(track.score.meter||4);
    }
    seek(beat) {
      this.stop();
      this.prior=beat;
    }
    stop() {
      const v=this.fly;
      if(!v)return;
      this.fly=null;
      for(const end of v.stops)end?.(true);
      this.releaseCanvas();
    }
    hide() {
      // Saving the constellation needn't cut its phrase short. Leave
      // the release handles attached to the transport until the last
      // note so that pausing or skipping still silences it immediately.
      if(this.fly?.when==null)this.stop();else this.releaseCanvas();
    }
    releaseCanvas() {
      this.node.hidden=true;
      this.node.removeAttribute('data-caught');
      this.canvas.width=this.canvas.height=1;
      this.bounds=null;
    }
    free() {
      return !document.hidden&&!$('dialog').open&&$('sound-recovery').hidden&&
        $('lights-panel').hidden&&$('key-panel').hidden&&this.available();
    }
    life() {
      return clamp((this.score().meter||4)*4*60/this.score().bpm,9,13);
    }
    appear(now,manual) {
      this.stop();
      const {clock,sky}=this;
      const seed=manual?(Math.random()*4294967296)>>>0:this.id;
      const reduce=sky.motion.matches;
      this.fly={seed,manual,reduce,born:now,life:this.life(),playing:clock.playing,
        stops:[],time:0,index:0,caught:null,armed:false};
      this.node.classList.toggle('still',reduce);
      this.node.hidden=false;
      this.last=now;
      this.invalidate();
    }
    async action() {
      if(!this.free())return;
      if(!this.fly||this.node.hidden) {
        this.invited=false;
        this.appear(performance.now(),true);
        return;
      }
      const v=this.fly;
      if(v.armed)return;
      v.armed=true;
      this.node.setAttribute('data-caught','');
      const {clock,audio}=this;
      // A refused instrument must never stop the album that's playing.
      if(!this.muted()) {
        try {
          if(!this.preview)await audio.unlock();
          if(this.fly!==v)return;
          const beat=clock.beat;
          const left=this.tune&&clock.playing?this.tune.beats-beat:Infinity;
          if(left*60/this.score().bpm>=.5) {
            v.reply=OrbitaAnswer(this.score(),beat,v.seed,left);
            v.beats=v.reply.map(n=>n.offset);
            v.start=(this.preview?0:audio.now())+.012;
            if(this.preview&&v.reply.length){
              const notes=v.reply.map(n=>({...n,time:v.start+n.offset}));
              v.clip=this.preview.phrase(notes,this.score().space/100);
              v.stops.push(v.clip.stop);
              if(!await v.clip.ready){
                if(this.fly===v)this.stop();
                return;
              }
            }else for(const n of v.reply)v.stops.push(audio.play(n,v.start+n.offset));
          }
        } catch {
          if(this.fly!==v)return;
          v.clip=v.reply=v.beats=null;
          this.notify('Комету видно, но её голос недоступен');
        }
      }
      if(this.fly!==v)return;
      v.when=performance.now();
      this.invalidate();
    }
    layout() {
      const main=this.node.parentElement.getBoundingClientRect();
      const {width:w,height:h}=main;
      const top=$('compact').hidden?Math.max($('heading').getBoundingClientRect().bottom,$('viewfinder').getBoundingClientRect().bottom)-main.top:0;
      const dock=$('compact').hidden?this.toolbar:$('compact');
      const bottom=clamp(dock.getBoundingClientRect().top-main.top-6,0,h);
      const margin=clamp(w*.08,37,106);
      const button=Math.max(0,bottom-this.row.offsetHeight);
      const low=Math.max(button-16,top+45);
      const a=clamp(top+26,26,Math.max(26,bottom-66));
      const b=clamp(low,a,Math.max(a,bottom-18));
      const dpr=Math.min(devicePixelRatio||1,1.8,Math.sqrt(1050000/Math.max(1,w*h)));
      this.canvas.width=Math.max(1,Math.round(w*dpr));
      this.canvas.height=Math.max(1,Math.round(h*dpr));
      this.ctx=this.canvas.getContext('2d');
      this.ctx.setTransform(dpr,0,0,dpr,0,0);
      this.row.style.top=button+'px';
      this.bounds={w,h,a,b,margin,scene:this.sky.scene,focused:!$('compact').hidden};
    }
    static pose(v,{w,h,a,b,margin},detail=1) {
      const forward=v.seed&1?1:-1;
      const u=v.reduce?.48:clamp(v.time/v.life,0,1);
      const x=margin+(forward>0?u:1-u)*(w-2*margin);
      const bend=v.seed&2?-1:1;
      const y=a+(b-a)*(.35+.25*bend*Math.sin((u-.22)*tau*.64)+.25*(u-.5));
      const vx=forward*(w-2*margin)/v.life;
      const vy=(b-a)*(.25*bend*tau*.64*Math.cos((u-.22)*tau*.64)+.25)/v.life;
      return {w,h,x,y,vx,vy,life:v.life,seed:v.seed,time:v.time,
        caught:v.caught,beats:v.beats,reduce:v.reduce,detail};
    }
    draw(v) {
      if(!this.bounds||this.bounds.scene!==this.sky.scene||this.bounds.focused===$('compact').hidden)this.layout();
      else if(v.reduce&&v.pose&&(v.pose.caught==null)===(v.caught==null))return;
      v.pose=Comet.pose(v,this.bounds,this.sky.detail);
      const {w,h,x,y}=v.pose;
      this.ctx.clearRect(0,0,w+1,h+1);
      this.view.draw(this.ctx,v.pose);
      if(!v.armed)this.head.style.transform=`translate(${x}px,${y}px)`;
    }
    exposure() {
      // Re-render the same visitor at print resolution. Reusing the
      // screen bitmap here would bake in the live quality limit.
      const pose=!this.node.hidden&&this.fly?.pose;
      if(!pose)return;
      return (c,w,h)=>{
        const visitor=new OrbitaGuest();
        const scale=Math.min(w/pose.w,h/pose.h);
        c.save();
        try {
          c.scale(scale,scale);
          visitor.draw(c,{...pose,w:w/scale,h:h/scale,detail:1,
            x:pose.x/pose.w*w/scale,y:pose.y/pose.h*h/scale});
        } finally {visitor.dispose();c.restore();}
      };
    }
    tick(now,beat) {
      const {sky,clock}=this;
      const prev=this.prior;
      this.prior=beat;
      if(!this.fly&&clock.playing&&this.tune) {
        const requested=this.invited;
        const crossing=this.auto&&!sky.motion.matches&&prev<this.cue&&beat>=this.cue&&
          beat-prev<2&&now-this.last>26000&&$('compact').hidden&&
          (this.tune.beats-beat)*60/this.score().bpm>this.life()+1;
        if((requested||crossing)&&!sky.traces.size&&!sky.drag&&this.free()) {
          this.invited=false;
          this.appear(now,!!requested);
        }
      }
      const v=this.fly;
      if(!v)return false;
      if(!this.node.hidden&&!this.free()||v.playing&&!clock.playing||sky.motion.matches&&!v.reduce) {
        this.stop();
        return false;
      }
      if(clock.playing)v.playing=true;
      if(!v.armed) v.time=Math.max(0,(now-v.born)/1000);
      if(v.when!=null) {
        const wall=(now-v.when)/1000;
        // A newly resumed device can report "running" while its clock is
        // still at zero. Hold both the first star and the key until onset.
        const device=v.clip?v.clip.now():v.reply?.length?this.audio.now():null;
        if(v.clip&&device==null){
          this.stop();
          return false;
        }
        const elapsed=v.reply?.length?device-v.start:wall;
        v.caught=elapsed>=0?elapsed:null;
        while(v.reply&&v.index<v.reply.length&&v.reply[v.index].offset<=elapsed) {
          const note=v.reply[v.index++];
          const age=1000*(elapsed-note.offset);
          if(age<260)this.flash(note,now-age);
        }
        if((!v.clip&&wall>4)||elapsed>=(v.beats?.at(-1)??1.32)+.8) {
          this.stop();
          return false;
        }
      } else if(v.time>=v.life||now-v.born>1000*(v.life+3)) {
        this.stop();
        return false;
      }
      if(!this.node.hidden)this.draw(v);
      return true;
    }
  }
  root.OrbitaComet=Comet;
})(window);
