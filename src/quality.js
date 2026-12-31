/* Adjust the moving layers to the frame intervals this browser actually
   delivers. Measurements belong to one shot and one visit. Only the user's
   preference is persistent. No device identification or network reporting. */
(function(root){
  'use strict';
  class Quality {
    constructor(){
      this.mode='auto';
      this.levels=new Map();
      this.restart();
    }
    restart(){
      this.name=null;
      this.last=null;
      this.clean=0;
      this.reset();
    }
    reset(){
      this.elapsed=0;
      this.slow=0;
      this.lost=0;
      this.count=0;
    }
    choose(mode){
      this.mode=['detail','smooth'].includes(mode)?mode:'auto';
      this.levels.clear();
      this.restart();
    }
    level(name){
      return this.mode==='smooth'?2:this.levels.get(name)||0;
    }
    sample(name,now,moving) {
      if(this.mode!=='auto')return false;
      const dt=now-this.last;
      if(!moving||name!==this.name||this.last===null||dt<=0||dt>200){
        if(this.name!==name||this.last!==null)this.restart();
        if(moving){this.name=name;this.last=now;this.from=now;}
        return false;
      }
      this.last=now;
      // Exclude the first few frames of a cut, layout or resume.
      if(now-this.from<520)return false;
      this.elapsed+=dt;
      this.count++;
      if(dt>22)this.slow++;
      if(dt>36)this.lost++;
      if(this.elapsed<1040||this.count<12)return false;
      const current=this.level(name);
      const slow=this.slow/this.count, lost=this.lost/this.count;
      const mean=this.elapsed/this.count;
      let target=current;
      if((mean>19.5&&slow>.145)||lost>.115){
        target=Math.min(2,current+(mean>32&&lost>.48?2:1));
        this.clean=0;
      }else if(mean<17.8&&slow<.045&&lost<.015) {
        this.clean+=this.elapsed;
        if(this.clean>6800&&current)target=current-1;
      }else this.clean=0;
      this.reset();
      if(target===current)return false;
      this.levels.set(name,target);
      this.clean=0;
      this.from=now;
      return true;
    }
  }
  root.OrbitaQuality=Quality;
  if(typeof module!=='undefined'&&module.exports)module.exports=Quality;
})(globalThis);
