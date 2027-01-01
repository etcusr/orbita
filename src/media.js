/* Playback independent of a live AudioContext. On Safari the same media
   element follows the queue, including radio pieces composed on the device.
   The studio uses the low-latency instrument where available and renders
   short sections locally if the browser supplies only a media decoder. */
(function(root){
  'use strict';
  const S=OrbitaScore;
  const waitLimit=8500, opening=.9;
  const tau=Math.PI*2;
  const apple=OrbitaAudio.tapFirst||/Version\/[\d.]+.*Safari\//.test(navigator.userAgent);
  const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));

  // The same renderer runs on a worker and as a synchronous fallback.
  function recording(events,seconds,space,raw=false,monitor=null,rate=22050) {
    if(rate!==22050&&rate!==44100) throw RangeError('PCM rate');
    if(!(seconds>0&&seconds<=300)) throw RangeError('Track duration');
    const size=Math.round(seconds*rate);
    const bytes=new ArrayBuffer(44+size*4);
    const dv=new DataView(bytes);
    const tag=(i,s)=>{for(let j=0;j<s.length;j++)dv.setUint8(i+j,s.charCodeAt(j));};
    const int=(i,n)=>dv.setUint32(i,n,true);
    const word=(i,n)=>dv.setUint16(i,n,true);
    tag(0,'RIFF');int(4,bytes.byteLength-8);tag(8,'WAVE');tag(12,'fmt ');int(16,16);
    word(20,1);word(22,2);int(24,rate);int(28,4*rate);word(32,4);word(34,16);
    tag(36,'data');int(40,4*size);

    // One PCM16 stereo frame and one Float32 channel both occupy four
    // bytes. Read the right channel before replacing it with the output.
    const left=new Float32Array(size),right=new Float32Array(bytes,44);
    // Cache the interpolated waveform before the envelope, so different
    // note lengths share it. A Float32 store rounds like Math.fround.
    // Cap scratch and cache at the playback budget even at 44.1 kHz.
    // Dense loops can use up to 11 MiB, other pieces at most half that.
    const stems=new Map(),limit=Math.min(size,12*rate);
    let budget=(events.length>S.maxLoopNotes?128*22050:Math.min(size,64*22050))-limit;
    const scratch=new Float32Array(limit);

    function resample(wave,samples,ratio,start,last){
      for(let j=start;j<last;j++){
        const at=j*ratio,i=at|0;
        wave[j]=samples[i]+(samples[i+1]-samples[i])*(at-i);
      }
    }
    function add(L,R,mono,l,r,last,gate,damp){
      const sustain=Math.min(last,gate);
      let j=0,weight=1;
      for(;j<sustain;j++){
        const x=mono[j];
        L[j]+=l*x;
        R[j]+=r*x;
      }
      for(;j<last;j++){
        weight*=damp;
        const x=mono[j]*weight;
        L[j]+=l*x;
        R[j]+=r*x;
      }
    }
    for(const ev of events) {
      if(!(ev.velocity>0&&ev.time>=0&&ev.time<seconds)) continue;
      const {gain,pan,samples,rate:original,hold,release}=OrbitaAudio.sample(ev);
      const begin=Math.round(ev.time*rate),ratio=original/rate;
      const length=Math.min(Math.floor((samples.length-1)/ratio),limit);
      const gate=Math.round(hold*rate);
      const last=Math.min(size-begin,length,gate+Math.round(7*release*rate));
      if(last<=0) continue;
      const damp=Math.exp(-1/(release*rate));
      const l=gain*Math.cos((pan+1)*tau/8),r=gain*Math.sin((pan+1)*tau/8);
      const key=ev.voice*256+ev.midi+(ev.velocity>=.68&&ev.voice>=16?128:0);
      let mono=stems.get(key);
      if(!mono||last>mono.length){
        const keep=!mono&&last<=budget;
        const wave=keep?new Float32Array(last):scratch;
        // A longer strike can reuse even a cropped prefix.
        if(mono)wave.set(mono);
        resample(wave,samples,ratio,mono?.length||0,last);
        if(keep){budget-=last;stems.set(key,wave);}
        mono=wave;
      }
      add(left.subarray(begin),right.subarray(begin),mono,l,r,last,gate,damp);
    }

    // Four unequal delay lines diffuse the room without a convolution bus.
    function finish(left,right,size,space,dv){
      // Preserve the room delays and smoothing times in seconds. Use
      // the original constants at the playback rate for identical PCM.
      const scale=rate/22050;
      const A=1279*scale,B=1867*scale,C=2357*scale,D=2953*scale;
      const cut=scale===1?.032:1-Math.sqrt(.968);
      const damp=scale===1?.54:1-Math.sqrt(.46);
      const decay=scale===1?.99981:Math.sqrt(.99981);
      const a=new Float32Array(A),b=new Float32Array(B),c=new Float32Array(C),d=new Float32Array(D);
      const wet=clamp(space,0,1)*.39;
      const tail=Math.min(.18*size,rate*.12),fade=size-1-tail;
      let low=0,l=0,r=0,level=.36;
      for(let i=0;i<size;i++){
        const x=left[i],y=right[i];
        const p=i%A,q=i%B,u=i%C,v=i%D;
        const aa=a[p],bb=b[q],cc=c[u],dd=d[v];
        const sum=(x+y)*.5;
        low+=cut*(sum-low);
        const input=sum-low,plus=aa+bb,minus=aa-bb;
        a[p]=input+.28*(minus+cc-dd);
        b[q]=input+.26*(plus-cc-dd);
        c[u]=input+.27*(minus-cc+dd);
        d[v]=input+.24*(plus+cc+dd);
        l+=damp*(aa+cc-l);
        r+=damp*(bb+dd-r);
        const vl=x+wet*l,vr=y+wet*r;
        level*=decay;
        if(level<.31)level=.31;
        if(vl>level)level=vl;
        else if(vl<-level)level=-vl;
        if(vr>level)level=vr;
        else if(vr<-level)level=-vr;
        const gain=(i<=fade?29500:(size-1-i)/tail*29500)/(.14+level);
        // One little-endian write packs both signed PCM16 channels.
        dv.setUint32(44+i*4,((vl*gain)&0xffff)|((vr*gain)<<16),true);
      }
    }
    finish(left,right,size,space,dv);
    // Add the same 36 ms metronome as the live instrument to the monitor
    // after the room. These ticks are never score events or exported notes.
    if(monitor){
      const {bpm,meter,from}=monitor;
      const step=rate*60/bpm;
      for(let b=Math.ceil(from);b<from+size/step;b++){
        const start=Math.round((b-from)*step),accent=b%meter===0;
        const pitch=tau*(accent?1460:1030)/rate,peak=32767*(accent?.105:.073);
        for(let i=0;i<.036*rate&&start+i<size;i++){
          const t=i/rate;
          const y=Math.sin(i*pitch)*peak*(t<.001?t*1000:Math.exp((.001-t)*215));
          const at=44+(start+i)*4;
          for(let c=at;c<at+4;c+=2)
            dv.setInt16(c,clamp(dv.getInt16(c,true)+y,-32768,32767),true);
        }
      }
    }
    return raw?bytes:new Blob([bytes],{type:'audio/wav'});
  }

  function monitorFor({score,from=0}){
    return {bpm:score.bpm,meter:score.meter||4,from};
  }
  function notesFor({score,beats,preview,from=0}){
    return preview??S.events(score,from,from+beats);
  }
  const timed=(notes,speed,from=0)=>notes.map(n=>({...n,time:(n.beat-from)/speed}));

  // Some Safari configurations can play AAC but expose neither a WAV
  // decoder nor Web Audio. Keep the original PCM on every other path.
  function needsAAC(){
    if(!root.AudioEncoder||!root.AudioData||!root.OrbitaFilm?.radio)return false;
    const audio=document.createElement('audio');
    return !audio.canPlayType('audio/wav')&&!!audio.canPlayType('audio/mp4; codecs="mp4a.40.2"');
  }
  async function localFile(bytes,signal){
    if(needsAAC()){
      try {return await root.OrbitaFilm.radio(bytes,signal);}
      catch(error){
        if(signal.aborted)return null;
        // canPlayType is advisory. Let the decoder try the PCM itself.
        console.warn('Orbita · AAC',error);
      }
    }
    return new Blob([bytes],{type:'audio/wav'});
  }

  // Only application code is copied into the worker. Notes and samples
  // are sent separately as structured data. On a cold live start, send the
  // opening chord first and prepare the rest while it is already playing.
  function produce(render) {
    self.onmessage=({data})=>{
      if(data.samples){self.ORBIT_SAMPLES=data.samples;return;}
      try {
        // Transfer the PCM once. The document owns the media element and
        // can check which format its decoder accepts.
        if(!data.live){
          const bytes=render(data.events,data.seconds,data.space,true,data.monitor,data.sampleRate);
          return self.postMessage(bytes,[bytes]);
        }
        const rooms=data.rooms?OrbitaAudio.rooms():null;
        let first=true, through=data.opening;
        for(const n of data.events){
          if(n.time>through){
            const banks=OrbitaAudio.bank();
            if(banks.length||first)self.postMessage({banks,ready:first,until:n.time,rooms:first?rooms:null});
            first=false;
            through=n.time+.6;
          }
          OrbitaAudio.sample(n);
        }
        self.postMessage({banks:OrbitaAudio.bank(),ready:true,until:Infinity,rooms:first?rooms:null});
        self.postMessage(true);
      } catch {
        self.postMessage(null);
      }
    };
  }
  class AudioQueue {
    constructor(){
      this.items=[];
      this.off=typeof Worker!=='function';
    }
    open(){
      if(!this.worker){
        const source='const window=self,tau='+tau+',S={maxLoopNotes:'+S.maxLoopNotes+'},clamp='+clamp+';'+
          '('+OrbitaSynth.install+')(self);('+OrbitaAudio.install+')(self);('+produce+')('+recording+');';
        this.url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
        this.worker=new Worker(this.url);
        this.worker.postMessage({samples:ORBIT_SAMPLES});
      }
      return this.worker;
    }
    get(track){ return this.items.find(entry=>entry.track===track); }
    plan(first,next,live,monitor=false){
      if(this.off)return;
      const wanted=[first, next!==first&&next].filter(Boolean);
      const reuse=this.live===live&&this.monitor===monitor;
      for(const entry of this.items) {
        if(reuse&&wanted.includes(entry.track)) continue;
        if(entry===this.job)this.end();
        entry.ready();entry.resolve(null);
      }
      if(!reuse)this.items=[];
      this.live=live;
      this.monitor=monitor;
      this.items=wanted.map(track=>this.get(track)||this.create(track));
      this.pump();
    }
    create(track){
      const entry={track,until:0};
      entry.first=new Promise(resolve=>entry.ready=resolve);
      entry.done=new Promise(resolve=>entry.resolve=resolve);
      return entry;
    }
    end(){
      clearTimeout(this.timer);
      this.job?.encoding?.abort();
      if(this.worker){
        this.worker.onmessage=this.worker.onerror=this.worker.onmessageerror=null;
        this.worker.terminate();
        this.worker=null;
      }
      if(this.url)URL.revokeObjectURL(this.url);
      this.url=this.job=null;
    }
    fail(){
      this.end();
      this.off=true;
      for(const entry of this.items){entry.ready();entry.resolve(null);}
      this.items=[];
    }
    pump(){
      if(this.job||this.off)return;
      const entry=this.items.find(item=>!item.data);
      if(!entry) {
        clearTimeout(this.timer);
        if(this.worker)this.timer=setTimeout(()=>this.end(),3500);
        return;
      }
      clearTimeout(this.timer);
      this.job=entry;
      try {
        const {track}=entry, {score,beats}=track, speed=score.bpm/60;
        const notes=notesFor(track);
        const events=timed(this.live?OrbitaAudio.missing(notes):notes,speed,track.from);
        const rooms=this.live&&OrbitaAudio.cold;
        if(this.live&&!rooms){
          entry.until=events[0]?.time??Infinity;
          if(entry.until>opening){entry.open=true;entry.ready();}
          if(!events.length){
            entry.data=true;
            entry.resolve(true);
            this.job=null;
            return this.pump();
          }
        }
        const worker=this.open();
        worker.onerror=e=>{e.preventDefault();this.fail();};
        worker.onmessageerror=()=>this.fail();
        worker.onmessage=async({data})=>{
          if(this.job!==entry)return;
          if(!data)return this.fail();
          if(data.banks){
            OrbitaAudio.accept(data.banks,data.rooms);
            entry.until=data.until;
            clearTimeout(this.timer);
            this.timer=setTimeout(()=>this.fail(),5000);
            if(data.ready){entry.open=true;entry.ready();}
            return;
          }
          if(data instanceof ArrayBuffer){
            entry.encoding=new AbortController();
            data=await localFile(data,entry.encoding.signal);
            if(this.job!==entry)return;
            entry.encoding=null;
          }
          entry.data=data;
          entry.resolve(entry.data);
          this.job=null;
          this.pump();
        };
        this.timer=setTimeout(()=>this.fail(),this.live?5000:30000);
        worker.postMessage({live:this.live,opening,events,rooms,seconds:beats/speed,space:score.space/100,
          monitor:this.monitor?monitorFor(track):null});
      } catch {this.fail();}
    }
  }

  class Player extends OrbitaTransport {
    static apple=apple;
    static Queue=AudioQueue;
    static recording=recording;

    // A separate worker keeps downloads independent of playback, preview,
    // the monitor click and the device's choice of AAC as a local decoder.
    static async exportWav(events,seconds,space,signal) {
      const sampleRate=44100;
      const queue=new AudioQueue();
      let bytes,abort;
      if(!queue.off&&!signal?.aborted){
        try {
          bytes=await new Promise((resolve,reject)=>{
            abort=()=>resolve(null);
            signal?.addEventListener('abort',abort,{once:true});
            try {
              const worker=queue.open();
              worker.onerror=worker.onmessageerror=e=>{e.preventDefault?.();resolve(null);};
              worker.onmessage=({data})=>resolve(data);
              queue.timer=setTimeout(()=>reject(new DOMException('PCM timeout','TimeoutError')),120000);
              worker.postMessage({events,seconds,space,sampleRate});
            } catch {resolve(null);}
          });
        } finally {
          signal?.removeEventListener('abort',abort);
          queue.end();
        }
      }
      if(signal?.aborted)throw new DOMException('Aborted','AbortError');
      if(bytes instanceof ArrayBuffer&&bytes.byteLength===44+Math.round(seconds*sampleRate)*4)
        return new Blob([bytes],{type:'audio/wav'});
      return recording(events,seconds,space,false,null,sampleRate);
    }

    static localFile=localFile;
    static needsAAC=needsAAC;
    constructor(engine,onState,onError,options) {
      super(engine,onState,onError);
      this.options=options;
      this.prefer=options.prefer??apple;
      this.localOnly=false;
      this.gain=.75;
      this.failures=[];
      this.prepared=new AudioQueue();
    }
    get seconds(){
      if(this.buffering)return this.baseSeconds;
      if(!this.media) return super.seconds;
      const m=this.media;
      if(m.takeAt!=null)return Math.min(m.seconds,this.baseSeconds+(performance.now()-m.takeAt)/1000);
      if(!m.positioned||this.pending) return this.baseSeconds;
      return clamp(this.element.currentTime-m.offset,0,m.seconds);
    }
    get beat(){return this.buffering?this.baseBeat:this.media?this.seconds*this.rate:super.beat;}
    // Keep an already moving view alive while the next file opens. Hold
    // the musical clock at its downbeat until play() actually succeeds.
    get moving(){
      return this.playing||!!(this.media&&this.pending&&
        (this.media.takeAt!=null||performance.now()<this.motionUntil));
    }
    // A cold studio render can outlast several live strikes. Start timing
    // on the first one and join the backing at that exact beat when ready.
    takeBeat(){
      if(this.pending&&this.media?.track.studio)this.media.takeAt??=performance.now();
      return this.beat;
    }
    get available(){return !!this.plan&&!!this.options.current();}
    get native(){return !OrbitaAudio.supported||this.prefer&&this.available&&!this.metronome;}
    get interruptedAtStart(){
      if(!apple||!this.playing||document.hidden||this.media?.sought)return false;
      const elapsed=this.media?this.seconds-this.baseSeconds:this.engine.now()-this.startTime;
      return elapsed<.2;
    }
    device() {
      if(!this.element){
        const el=this.element=document.createElement('audio');
        el.id='orbita-media';
        el.preload='auto';
        el.playsInline=true;
        document.body.append(el);
        el.onpause=()=>{
          // Pause notifications from an earlier src can arrive after play().
          const m=this.media;
          if(!m||!el.paused||el.ended||el.error)return;
          // A pause during load can reject play() with AbortError. Retire
          // this attempt before its rejection can restart another player.
          const early=this.interruptedAtStart;
          this.pause();
          this.options.paused?.();
          if(early)this.onError({player:true,early});
        };
        el.onended=()=>{if(this.media&&el.ended)this.advance();};
        el.ontimeupdate=()=>this.media&&this.advance();
        el.onloadedmetadata=()=>this.position();
        el.onwaiting=el.onstalled=()=>this.watchRange();
        el.addEventListener('playing',()=>this.unwatchRange());
        document.addEventListener('visibilitychange',()=>{
          if(document.hidden)this.watchRange();
          else this.unwatchRange();
        });
      }
      return this.element;
    }
    // Hidden tabs do not draw frames. Only arm a timeout on evidence of
    // a buffering stall. Normal album playback needs no background timer.
    watchRange() {
      const m=this.media,el=this.element;
      if(!m||m.stall||!this.playing||!document.hidden||m.local||
          m.url?.startsWith('blob:')||el.paused||el.readyState>=3)return;
      const at=el.currentTime;
      m.stall=setTimeout(()=>{
        m.stall=null;
        if(this.media!==m||!this.playing||el.paused||!document.hidden||el.readyState>=3)return;
        if(el.currentTime!==at)this.watchRange();
        else m.timeout();
      },waitLimit);
    }
    unwatchRange() {
      if(!this.media?.stall)return;
      clearTimeout(this.media.stall);
      this.media.stall=null;
    }
    // Let Safari's own controls issue a trusted play action when both
    // scripted paths were refused. On success the same element drives the
    // queue and animation, with no second call to play().
    offer(container) {
      if(!this.available||this.media||this.pending||this.playing)return null;
      const track=this.options.current(),el=this.device();
      const picked=this.cached?.track===track?{url:this.cached.url,offset:0}:
        /^https?:$/.test(location.protocol)?this.options.file?.(track):null;
      if(!picked)return null;
      this.dismiss();
      this.manual={track,el};
      container.append(el);
      el.controls=true;
      el.preload='metadata';
      el.onplaying=()=>{
        if(!this.manual||this.options.current()!==track||this.media||this.pending||this.playing)return;
        this.finishTap(el);
        this.dismiss(true);
        this.engine.reset();
        this.prefer=true;
        this.localOnly=picked.url.startsWith('blob:');
        this.options.direct?.();
        this.start(picked);
      };
      el.onloadedmetadata=()=>{
        if(this.manual&&el.readyState)el.currentTime=picked.offset+this.baseSeconds;
      };
      if(el.getAttribute('src')!==picked.url||el.error)el.src=picked.url;
      else if(el.readyState)el.onloadedmetadata();
      return picked.url;
    }
    // On touch WebKit the native control can enter 'playing' before
    // dispatching its click. The panel is gone at that point and the click
    // would pause playback or hit a key underneath. A new tap always wins.
    finishTap(el) {
      const {left,right,top,bottom}=el.getBoundingClientRect();
      const done=()=>{
        clearTimeout(timer);
        window.removeEventListener('click',click,true);
        window.removeEventListener('pointerdown',done,true);
        window.removeEventListener('touchstart',done,true);
      };
      const click=e=>{
        if(!e.detail||e.clientX<left||e.clientX>right||e.clientY<top||e.clientY>bottom)return;
        done();
        e.preventDefault();
        e.stopImmediatePropagation();
      };
      const timer=setTimeout(done,420);
      window.addEventListener('click',click,true);
      window.addEventListener('pointerdown',done,true);
      window.addEventListener('touchstart',done,{capture:true,passive:true});
    }
    dismiss(keepPlaying=false) {
      if(!this.manual)return;
      const el=this.manual.el;
      this.manual=null;
      el.onplaying=null;
      el.onloadedmetadata=()=>this.position();
      el.controls=false;
      if(!keepPlaying&&!el.paused&&!this.media)el.pause();
    }
    setVolume(value) {
      this.gain=value;
      if(this.element) {
        this.element.muted=value===0;
        try {this.element.volume=value;} catch {}
      }
    }
    online(track){
      if(!this.localOnly&&!this.metronome&&track?.id&&/^https?:$/.test(location.protocol)&&navigator.onLine!==false)
        return this.options.file?.(track);
    }
    // Studio patterns can have unrelated periods. Carry the absolute beat
    // across files so no orbit is reset when the next minute begins.
    studioTrack(){
      const beats=Math.max(16,16*Math.round(this.score.bpm/16));
      const from=Math.floor(this.baseBeat/beats)*beats;
      if(this.studio?.[0].from!==from) {
        const score=S.clone(this.score);
        const part=from=>({studio:true,from,score,beats});
        this.studio=[this.studio?.find(t=>t.from===from)??part(from),part(from+beats)];
      }
      this.baseSeconds=this.baseBeat/this.rate;
      return this.studio[0];
    }
    prepare(){
      if(!this.available&&!OrbitaAudio.supported) {
        this.prepared.plan(this.studio?.[0],this.studio?.[1],false,this.metronome);
        return;
      }
      const local=t=>t&&!this.online(t)&&this.cached?.track!==t?t:null;
      const live=!this.native;
      const now=this.available&&this.options.current();
      const next=now&&this.options.queued?.(this.plan.next);
      this.prepared.plan(live?now:local(now),live?next:local(next),live,!live&&this.metronome);
    }
    cachedURL(track,blob){
      this.drop();
      this.cached={track,url:URL.createObjectURL(blob),type:blob.type,blob,monitor:this.metronome};
      return this.cached.url;
    }
    file(track,events,seconds) {
      const release=this.online(track);
      if(release)return release;
      if(this.cached?.track!==track) {
        this.prepare();
        const entry=this.prepared.get(track);
        if(entry&&!entry.data)return {wait:entry.done,offset:0};
        // No worker. Keep the gesture's play() pending during AAC encoding.
        if(!entry&&needsAAC())return {wait:Promise.resolve(null),offset:0};
        this.cachedURL(track,entry?.data||recording(events,seconds,track.score.space/100,false,
          this.metronome?monitorFor(track):null));
      }
      return {url:this.cached.url,offset:0};
    }
    drop() {
      if(this.cached)URL.revokeObjectURL(this.cached.url);
      this.cached=null;
    }
    position(){
      const el=this.element,m=this.media;
      if(!m||m.positioned||!el.readyState)return;
      const at=m.offset+this.baseSeconds;
      if(Math.abs(el.currentTime-at)>.025)el.currentTime=at;
      m.positioned=true;
    }
    // A resumed position can be well beyond the opening chord. Do not
    // arm the clock on the wrong banks, including at a track boundary.
    waitFor(seconds) {
      const [current,next]=this.prepared.items;
      if(!this.prepared.live||!current)return;
      const needs=(entry,start)=>{
        if(entry.until>start+opening)return false;
        const {score,beats}=entry.track, rate=score.bpm/60;
        const notes=S.events(score,start*rate,Math.min(beats,(start+opening)*rate));
        return OrbitaAudio.cold||OrbitaAudio.missing(notes).length>0;
      };
      const left=current.track.beats/this.rate-seconds;
      const wait=needs(current,seconds)?seconds>0?current.done:current.first:null;
      // During playback the next score gets its own scheduling window.
      // Keep the seek anchor if that window is not yet due.
      return left<(this.playing?.155:2.6)&&next&&needs(next,0)?Promise.all([wait,next.first]):wait;
    }
    // Keep an active transport, its timer and its device. Wait only for
    // missing pitches, retaining the original anchor while it is still ahead.
    // A suspended audio clock can schedule synchronously and must never be
    // resumed by a seek or by replacing a queued score.
    retime(action,wait) {
      if(!this.playing){
        if(wait)super.pause();
        action();
        if(wait)super.play(wait);
        return;
      }
      const busy=!!this.buffering;
      // Time spent waiting is not a played tail. A second scrub must
      // not advance through a boundary the listener has never reached.
      if(busy)this.startTime=Math.max(this.startTime,this.engine.now());
      const token=this.buffering=wait&&this.engine.ctx?.state==='running'?{}:null;
      action();
      this.pending=!!token;
      if(token){
        wait.then(()=>{
          if(this.buffering!==token||!this.playing)return;
          this.buffering=null;
          this.pending=false;
          const now=this.engine.now();
          if(this.startTime<now+.004)this.startTime=now+.048;
          this.pump();
          this.onState();
        });
      }
      if(busy!==this.pending)this.onState();
    }
    fill(track,now,limit) {
      // A scene change can request 2.6 seconds before the second packet
      // arrives. Reserve all ready notes; always keep the normal lookahead.
      if(this.prepared.live&&(this.extra||root.document?.hidden)){
        const [current,next]=this.prepared.items;
        const entry=track===this?current:next||current;
        if(Number.isFinite(entry?.until)){
          const normal=track.baseBeat+(now-track.startTime+.155)*track.rate;
          limit=Math.min(limit,Math.max(normal,entry.until*track.rate-1e-8));
        }
      }
      super.fill(track,now,limit);
    }
    play() {
      if(this.playing||this.pending)return;
      this.dismiss();
      if(!this.native){
        this.prepare();
        return super.play(this.waitFor(this.baseSeconds));
      }
      return this.start();
    }
    async start(direct=null,continuation=null){
      const el=this.device();
      const track=this.available?this.options.current():this.studioTrack();
      const seconds=track.beats/this.rate;
      const origin=(track.from||0)/this.rate;
      const events=timed(notesFor(track),this.rate,track.from);
      const m=this.media={track,seconds:origin+seconds,origin,events,index:0,offset:0,sought:!!continuation};
      this.pending=true;
      const fail=err=>{
        if(this.media!==m)return;
        const local=m.local||m.url?.startsWith('blob:');
        const code=el.error?.code;
        const format=local&&this.cached?.type!=='audio/mp4'?'WAV':'M4A';
        this.failures.push(format+' '+(code?'E'+code:err?.name||'Error'));
        if(this.failures.length>2)this.failures.shift();
        const recover=(!direct||this.playing)&&!local&&m.url&&err?.name!=='NotAllowedError';
        this.halt();
        if(recover) {
          this.localOnly=true;
          return this.start();
        }
        this.options.paused?.();
        this.onState();
        this.onError(Object.assign(new Error(err?.message),{name:err?.name||'Error',player:true}));
      };
      try {
        try {
          if(navigator.audioSession) navigator.audioSession.type='playback';
        } catch {}
        const source=direct||continuation||this.file(track,events,seconds);
        m.url=source.url;
        m.offset=source.offset-origin;
        if(!this.cached?.url||m.url!==this.cached.url)this.drop();
        const error=()=>{if(this.media===m&&el.error)fail(new DOMException('Media '+el.error.code,'NotSupportedError'));};
        let first;
        if(source.wait){
          m.local=true;
          el.pause();
          el.removeAttribute('src');
          el.replaceChildren();
          el.load();
          el.onerror=error;
          this.setVolume(this.gain);
          // Keep the original trusted play request pending. Assigning src
          // directly or calling load() after this point would abort it.
          first=el.play();
          first?.catch(()=>{});
          this.onState();
          let ready=await source.wait;
          if(this.media!==m)return;
          if(!ready){
            m.encoding=new AbortController();
            ready=await localFile(recording(events,seconds,track.score.space/100,true,
              this.metronome?monitorFor(track):null),m.encoding.signal);
            if(this.media!==m)return;
            m.encoding=null;
          }
          m.url=this.cachedURL(track,ready);
          const child=document.createElement('source');
          if(el.canPlayType(ready.type))child.type=ready.type;
          child.src=m.url;
          child.onerror=()=>{if(this.media===m)fail(new DOMException('Bad audio','NotSupportedError'));};
          el.append(child);
        } else {
          el.onerror=error;
          const same=(el.getAttribute('src')===m.url||el.firstElementChild?.src===m.url)&&!el.error;
          if(!same){el.replaceChildren();el.src=m.url;}
          this.setVolume(this.gain);
          // On locked iPhones, seeking an ended file before play() can
          // freeze the decoder or produce a second end at the new offset.
          // Let play() rewind first, then select any nonzero chapter.
          const rewind=apple&&same&&el.ended;
          if(!rewind)this.position();
          const running=same&&!el.paused&&!el.ended;
          first=direct||running?Promise.resolve():el.play();
          if(rewind){
            if(m.offset+this.baseSeconds===0)m.positioned=true;
            else this.position();
          }
          this.onState();
        }
        m.timeout=()=>fail(new DOMException('No media response','TimeoutError'));
        m.timer=setTimeout(m.timeout,waitLimit);
        await first;
        if(this.media!==m)return;
        clearTimeout(m.timer);
        if(m.takeAt!=null){
          this.baseSeconds=this.seconds;
          this.cursor=this.baseBeat=this.baseSeconds*this.rate;
          m.takeAt=null;
          m.positioned=false;
          m.sought=true;
        }
        this.position();
        if(el.paused&&!el.ended)return el.onpause();
        this.pending=false;
        this.playing=true;
        if(document.hidden)this.watchRange();
        this.failures=[];
        this.engine.onReady?.();
        // A short remaining tail can finish before play() settles.
        // Hidden tabs have no animation frame to revisit the missed end.
        if(el.ended&&this.advance())return;
        this.onState();
      } catch(err) {fail(err);}
    }
    halt(continuous=false) {
      const m=this.media;
      if(!m)return;
      if(this.playing)this.motionUntil=performance.now()+900;
      this.unwatchRange();
      this.baseSeconds=this.seconds;
      this.baseBeat=this.baseSeconds*this.rate;
      this.cursor=this.baseBeat;
      this.media=null;
      this.epoch++;
      this.pending=this.playing=false;
      m.encoding?.abort();
      clearTimeout(m.timer);
      this.element.onerror=null;
      if(!continuous)this.element.pause();
    }
    pause() {
      if(this.buffering)this.startTime=Math.max(this.startTime,this.engine.now());
      this.buffering=null;
      if(!this.media)return super.pause();
      // Both an OS action and the element's own pause event can precede
      // fulfilment of play(). Save a running decoder's position, keeping
      // the requested anchor while the file is opening or seeking.
      if(this.media.positioned&&!this.element.seeking)this.pending=false;
      // The OS may pause just after a chapter boundary, before timeupdate.
      // Preserve the actual new chapter without issuing another play().
      if(!this.advance(undefined,true))this.halt();
      this.onState();
    }
    advance(now,pausing=false) {
      if(this.buffering)return false;
      const m=this.media;
      if(!m)return super.advance(now);
      const ready=this.playing||pausing&&m.positioned&&!this.pending;
      if(!ready||this.advancing||!this.plan&&!m.track.studio)return false;
      const el=this.element;
      if(!pausing&&el.paused&&!el.ended)return false;
      if(!el.ended&&this.seconds<m.seconds-.0005)return false;
      if(this.holdSong&&this.plan){
        // The instruments panel keeps the original song in place. Its
        // recording is still valid until the listener changes the mix.
        this.halt();
        this.cursor=this.baseBeat=this.baseSeconds=0;
        if(!pausing)this.play();
        return true;
      }
      if(m.track.studio) {
        this.halt();
        this.baseBeat=this.cursor=m.track.from+m.track.beats;
        this.baseSeconds=this.baseBeat/this.rate;
        if(!pausing)this.play();
        return true;
      }
      const plan=this.plan;
      const next=this.options.file?.(plan.next);
      const end=m.offset+m.seconds;
      const continuous=next&&next.url===m.url&&Math.abs(next.offset-end)<.01&&!el.ended;
      const drift=continuous?Math.max(0,el.currentTime-end):0;
      this.halt(!pausing&&continuous);
      this.plan=null;
      this.advancing=true;
      this.score=plan.score;
      this.rate=plan.rate;
      this.baseSeconds=drift;
      this.cursor=this.baseBeat=drift*this.rate;
      this.engine.space(this.score.space/100);
      try {plan.onAdvance?.(plan.next);}
      finally {this.advancing=false;}
      if(!pausing) {
        // The next chapter can be buffered even after the phone goes offline.
        if(continuous)this.start(null,next);
        else this.play();
      }
      return true;
    }
    sync(score,restart=false) {
      this.dismiss();
      const editing=this.media?.track.studio;
      if(this.media)this.halt();
      if(!OrbitaAudio.supported) {
        this.studio=null;
        if(this.cached?.track.studio)this.drop();
        super.sync(score,restart);
        this.baseSeconds=this.baseBeat/this.rate;
        if(editing)this.onState();
        return;
      }
      // A hard change can arrive while the next instruments are still
      // cold. Do not start the new clock until its opening attack is ready.
      const current=restart&&!this.prefer&&(this.pending||this.playing)&&
        !this.prepared.off&&this.options.current();
      if(!current)return super.sync(score,restart);
      this.prepared.plan(current,null,true);
      const entry=this.prepared.get(current);
      this.retime(()=>super.sync(score,restart),entry&&!entry.open&&entry.first);
    }
    setMetronome(on) {
      if(!OrbitaAudio.supported){
        if(this.metronome===on)return;
        const resume=!!this.media;
        if(resume)this.halt();
        this.metronome=on;
        this.drop();
        this.prepare();
        if(resume)this.play();
        return;
      }
      const transfer=on&&this.media;
      if(transfer)this.halt();
      super.setMetronome(on);
      if(transfer)super.play();
    }
    sequence(beats,next,onAdvance) {
      // On the first edit hand the exact beat over to the live instrument.
      const transfer=this.media&&!!this.media.track.studio!==(beats===null);
      if(transfer)this.halt();
      if(beats!==null)this.studio=null;
      super.sequence(beats,next,onAdvance);
      this.prepare();
      if(transfer){
        if(OrbitaAudio.supported)super.play();
        else this.onState();
      }
    }
    performed(note,atBeat){
      if(OrbitaAudio.supported)return super.performed(note,atBeat);
      // Capture the take immediately. A currently playing backing file
      // stays uninterrupted until the take is complete.
      this.studio=null;
    }
    seek(beat) {
      if(!Number.isFinite(beat))return;
      if(!this.media){
        if(this.playing)this.advance(this.engine.now());
        const wait=(this.pending||this.playing)&&this.waitFor(beat/this.rate);
        return this.retime(()=>super.seek(beat),wait);
      }
      if(this.media.track.studio&&(beat<this.media.track.from||beat>=this.media.track.from+this.media.track.beats)){
        this.halt();
        super.seek(beat);
        return this.play();
      }
      this.unwatchRange();
      this.media.takeAt=null;
      this.baseSeconds=clamp(beat/this.rate,0,this.media.seconds);
      this.media.sought=true;
      this.media.index=0;
      this.media.positioned=false;
      this.position();
      this.watchRange();
    }
    pump() {if(!this.media&&!this.buffering)super.pump();}
    reserve() {if(!this.media)super.reserve();}
    pulses(onNote) {
      if(!this.media)return super.pulses(onNote);
      if(!this.playing||this.advance())return;
      const m=this.media,when=this.seconds-m.origin,now=performance.now();
      // A stalled byte range after start or seek never rejects play().
      // Count visible frames only. Re-arm on return from a suspended tab.
      if(document.hidden||m.previous!==when||now-m.observed>1800)m.progress=now;
      else if(now-m.progress>waitLimit)return m.timeout();
      m.previous=when;
      m.observed=now;
      while(m.index<m.events.length&&m.events[m.index].time<=when) {
        const e=m.events[m.index++];
        if(when-e.time<.25)onNote(e.id,!!e.loop,(when-e.time)*1000,e);
      }
    }
  }
  root.OrbitaPlayer=Player;
})(window);
