/* One short key audition on browsers without Web Audio. Keep the listener's
   media element, queue and system playback controls independent. */
(function(root){
  'use strict';
  const duration=1.3, Player=root.OrbitaPlayer;
  class Preview {
    // WebKit can change playbackState even for a detached audio element.
    // Let the real listener publish its own state at both boundaries.
    constructor(refresh){this.refresh=refresh;}
    setVolume(gain){
      this.gain=Math.max(0,Math.min(1,gain));
      if(!this.gain)this.stop();
      if(!this.audio)return;
      this.audio.muted=!this.gain;
      try {this.audio.volume=this.gain;} catch {}
    }
    stop(){
      const job=this.job;
      if(!job)return;
      this.job=null;
      job.controller.abort();
      clearTimeout(job.timer);
      const audio=this.audio;
      audio.onended=audio.onerror=audio.onplaying=audio.onpause=null;
      audio.pause();
      audio.replaceChildren();
      audio.load();
      if(job.url)URL.revokeObjectURL(job.url);
      job.resolve(false);
      this.refresh?.();
    }
    async render(event,space,signal){
      // Replacing a busy queue entry would destroy its worker and copy the
      // sample bank again. Finish that render, then take just the latest key.
      if(this.rendering)await this.rendering;
      if(signal.aborted)return;
      const note={...event,beat:0,time:0};
      const queue=this.queue??=new Player.Queue();
      const track={preview:note,beats:duration,score:{bpm:60,space:space*100}};
      queue.plan(track,null,false);
      const entry=queue.get(track);
      if(entry){
        this.rendering=entry.done;
        const file=await entry.done;
        this.rendering=null;
        if(file||signal.aborted)return file;
      }
      return Player.localFile(Player.recording([note],duration,space,true),signal);
    }
    play(event,space,gain=this.gain??1){
      if(root.OrbitaAudio.supported||!event?.velocity||!(gain>0)){
        this.stop();
        return Promise.resolve(false);
      }
      const {voice,midi,velocity,pan,hold}=event;
      const key=[voice,midi,velocity,pan,hold,space].join('/');
      // Re-striking a sounding note only needs to rewind its decoder.
      if(this.job?.key===key&&!this.audio.paused){
        this.setVolume(gain);
        this.audio.currentTime=0;
        return Promise.resolve(true);
      }
      this.stop();
      const audio=this.audio??=document.createElement('audio');
      if(!audio.canPlayType('audio/wav')&&!Player.needsAAC())
        return Promise.reject(new DOMException('No preview decoder','NotSupportedError'));
      audio.playsInline=true;
      this.setVolume(gain);
      const controller=new AbortController(),{signal}=controller;
      const gesture=root.event;
      return new Promise((resolve,reject)=>{
        const job=this.job={controller,resolve};
        const fail=error=>{
          if(signal.aborted)return;
          reject(error);
          this.stop();
        };
        const badSource=()=>fail(new DOMException('Preview audio','NotSupportedError'));
        audio.onerror=()=>{if(audio.error)badSource();};
        audio.onended=()=>{if(audio.ended)this.stop();};
        audio.onpause=()=>{if(job.key&&audio.paused)this.stop();};
        audio.onplaying=()=>{
          if(audio.paused||audio.currentSrc!==job.url)return;
          clearTimeout(job.timer);
          job.key=key;
          this.refresh?.();
          resolve(true);
        };
        job.timer=setTimeout(()=>fail(new DOMException('Preview timeout','TimeoutError')),6500);
        // Start in the original event. Some touch browsers only grant the
        // gesture at release. Retry playback there without another note hit.
        const start=async retry=>{
          try {await audio.play();}
          catch(error){
            if(signal.aborted)return;
            if(retry||error.name!=='NotAllowedError'||!['pointerdown','pointermove','touchstart'].includes(gesture?.type))
              return fail(error);
            const end=gesture.type==='touchstart'?'touchend':'pointerup';
            const release=e=>{
              if(e.pointerId!==gesture.pointerId)return;
              root.removeEventListener(end,release,true);
              start(true);
            };
            root.addEventListener(end,release,{capture:true,signal});
          }
        };
        start(false);
        this.render(event,space,signal).then(file=>{
          if(signal.aborted)return;
          const source=document.createElement('source');
          if(audio.canPlayType(file.type))source.type=file.type;
          source.src=job.url=URL.createObjectURL(file);
          source.onerror=badSource;
          audio.append(source);
        }).catch(fail);
      });
    }
  }
  root.OrbitaPreview=Preview;
})(window);
