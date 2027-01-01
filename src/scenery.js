/* Prepare static scene data on a single short-lived worker. The
   script consists entirely of our bundled renderer, without score or user
   data. Postcards, movies and browsers without workers paint them inline. */
(function(root) {
  'use strict';
  function paint(Renderer) {
    self.onmessage=({data})=>{
      try {
        const view=new Renderer();
        view.build(...data);
        const transfer=[];
        const tiles=view.tiles(transfer);
        self.postMessage(tiles,transfer);
      } catch {
        self.postMessage(null);
      }
    };
  }
  root.OrbitaScenery=class {
    // A reframed photograph needs its own mountain layers. Its preparation
    // must not cancel the camera's next shot or survive closing the dialog.
    static warm(view,w,h,signal) {
      if(!view.constructor.factory)return;
      return new Promise((ok,no)=>{
        const done=()=>{
          signal?.removeEventListener('abort',cancel);
          ok();
        };
        const worker=new OrbitaScenery(done);
        const cancel=()=>{
          worker.cancel();
          no(new DOMException('Exposure cancelled','AbortError'));
        };
        if(signal?.aborted)return cancel();
        signal?.addEventListener('abort',cancel,{once:true});
        if(!worker.prepare(view,view.constructor.staticSize?[1,1,1]:[w,h,1],true))done();
      });
    }
    constructor(invalidate,previews={}) {
      this.invalidate=invalidate;
      this.previews=previews;
      this.off=typeof Worker!=='function'||typeof OffscreenCanvas!=='function';
    }
    // At a direct link there is no previous shot. The small gallery still
    // can fill the sky while the mountain layers are drawn off the UI thread.
    poster(name) {
      if(!this.previews[name])return null;
      if(this.last!==name){
        this.last=name;
        const image=this.image=new Image();
        image.onload=this.invalidate;
        image.src=this.previews[name];
      }
      return this.image.naturalWidth?this.image:null;
    }
    cancel() {
      const job=this.job;
      if(!job)return;
      this.job=null;
      clearTimeout(job.timer);
      if(job.worker) {
        job.worker.onmessage=job.worker.onerror=job.worker.onmessageerror=null;
        job.worker.terminate();
      }
      if(job.url)URL.revokeObjectURL(job.url);
    }
    prepare(view,size,fixed=false) {
      const current=view.size;
      if(this.off||!view.constructor.factory||size.every((n,i)=>n===current?.[i]))return false;
      if(this.job?.view===view&&size.every((n,i)=>n===this.job.size[i]))return true;
      this.cancel();
      const job=this.job={view,size};
      const fail=()=>{
        if(this.job!==job)return;
        this.off=true;
        this.cancel();
        this.invalidate();
      };
      try {
        const terrain=view.constructor.terrain;
        const setup=terrain?'self.OrbitaFjord=('+terrain+');':'';
        const source=setup+'('+paint+')(('+view.constructor.factory+')(self));';
        job.url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
        const worker=job.worker=new Worker(job.url);
        worker.onerror=e=>{e.preventDefault();fail();};
        worker.onmessageerror=fail;
        worker.onmessage=({data})=>{
          if(this.job!==job)return;
          if(!data)return fail();
          try {view.install(data);}
          catch {return fail();}
          this.cancel();
          this.invalidate();
        };
        job.timer=setTimeout(fail,24000);
        worker.postMessage(view.bakeArgs?.(size,fixed)??size);
        return true;
      } catch {
        fail();
        return false;
      }
    }
  };
})(window);
