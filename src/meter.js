/* Opt-in diagnostics (?fps=1). Fixed memory per scene, no identifiers,
   clocks outside the page, persistence, network calls or extra frames. */
(function(root){
  'use strict';
  class Meter {
    constructor() {this.clear();}
    clear() {
      this.scenes=new Map();
      this.pause();
    }
    pause() {
      this.last=null;
      this.name=null;
      this.frames=0;
      this.duration=0;
    }
    sample(now,name) {
      if(!name){this.pause();return null;}
      const before=this.last,prior=this.name;
      this.last=now;
      this.name=name;
      if(before==null||before>=now)return;
      // Give transitions their own row. Never blame an incoming shot
      // for a long render in the last frame of the outgoing scene.
      const id=prior===name?name:'cut';
      if(!this.scenes.has(id)){
        this.scenes.set(id,{bins:new Uint32Array(2001),n:0,total:0,worst:0});
      }
      const row=this.scenes.get(id),ms=now-before;
      row.n++;
      row.total+=ms;
      row.worst=Math.max(row.worst,ms);
      row.bins[Math.min(2000,Math.round(ms))]++;
      this.frames++;
      this.duration+=ms;
      if(this.duration<1000)return;
      const fps=Math.round(1000*this.frames/this.duration);
      this.frames=0;
      this.duration=0;
      return fps;
    }
    rows() {
      const out=[];
      for(const [id,r] of this.scenes) {
        let rank=Math.ceil(.95*r.n),p95=0;
        while(p95<2000&&rank>r.bins[p95])rank-=r.bins[p95++];
        out.push({id,frames:r.n,fps:Math.round(1000*r.n/r.total),
          p95,worst:Math.round(r.worst),seconds:r.total/1000});
      }
      return out;
    }
  }
  if(typeof module!=='undefined')module.exports=Meter;
  else root.OrbitaMeter=Meter;
})(globalThis);
