/* One explicit choice per cinema session. A screen lock belongs to a
   single stretch of visible playback, even if its promise resolves late. */
(function(root) {
  'use strict';
  const drop=async lock=>{
    try { if(lock&&!lock.released)await lock.release(); } catch {}
  };

  class OrbitaAwake {
    constructor(changed=()=>{}) {
      this.changed=changed;
      this.available=this.chosen=this.held=this.failed=false;
      this.playing=this.away=false;
      try {
        this.available=root.isSecureContext!==false&&typeof root.navigator?.wakeLock?.request==='function';
      } catch {}
      if(!this.available)return;
      root.document.addEventListener('visibilitychange',()=>this.sync());
      root.addEventListener('pagehide',()=>{this.away=true;this.sync();});
      root.addEventListener('pageshow',()=>{this.away=false;this.sync();});
    }
    choose(on) {this.sync(this.available&&!!on,true);}
    play(on) {this.playing=!!on;this.sync();}
    leave() {this.choose(false);}

    wanted(chosen) {
      return chosen&&this.playing&&!this.away&&!root.document.hidden&&root.document.visibilityState!=='hidden';
    }
    set(chosen,lock,failed=false) {
      const notify=chosen!==this.chosen||!!lock!==this.held||failed!==this.failed;
      this.chosen=chosen;
      this.lock=lock;
      this.held=!!lock;
      this.failed=failed;
      if(notify)this.changed();
    }
    sync(chosen=this.chosen,retry=false) {
      if(!this.wanted(chosen)) {
        this.pending=null;
        const old=this.lock;
        this.set(chosen,null);
        if(old)drop(old);
      } else if(!this.lock&&!this.pending&&(!this.failed||retry)) {
        const token=this.pending={};
        this.set(chosen,null);
        if(this.pending===token)this.acquire(token);
      }
    }
    async acquire(token) {
      let lock;
      try {lock=await root.navigator.wakeLock.request('screen');} catch {}
      if(this.pending!==token)return drop(lock);
      this.pending=null;
      if(!this.wanted(this.chosen))return drop(lock);
      if(!lock||lock.released)return this.set(true,null,true);
      // A revoked lock is a refusal for this stretch. Never re-request
      // from its release listener, even if the player is still running.
      lock.addEventListener('release',()=>{
        if(this.lock===lock)this.set(this.chosen,null,this.wanted(this.chosen));
      },{once:true});
      this.set(true,lock);
    }
  }
  if(typeof module!=='undefined')module.exports=OrbitaAwake;
  else root.OrbitaAwake=OrbitaAwake;
})(globalThis);
