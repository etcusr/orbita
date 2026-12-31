/* Paint the static mountain layers on a single short-lived worker. The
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
    constructor(invalidate) {
      this.invalidate=invalidate;
      this.off=typeof Worker!=='function'||typeof OffscreenCanvas!=='function'||
        !OffscreenCanvas.prototype.transferToImageBitmap;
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
    prepare(view,size) {
      if(this.off||!view.constructor.factory||size.every((n,i)=>n===view.size?.[i]))return false;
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
        const source='('+paint+')(('+view.constructor.factory+')(self));';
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
        job.timer=setTimeout(fail,4000);
        worker.postMessage(size);
        return true;
      } catch {
        fail();
        return false;
      }
    }
  };
})(window);
