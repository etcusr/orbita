/* The camera runs independently of the sequencer. An exported movie instead
   asks for a particular time, so that frame 80 draws the same after a seek. */
(function(root) {
  'use strict';
  const {clamp}=OrbitaScore;
  const types={galaxy:OrbitaGalaxy,planet:OrbitaPortrait,aurora:OrbitaAurora,
    nursery:OrbitaNursery,ocean:OrbitaOcean,horizon:OrbitaHorizon,rise:OrbitaRise};
  const names=['orbits',...Object.keys(types)];
  const base=()=>({x:0,y:0,spin:0,zoom:1});
  const valid=(n,lo,hi,fallback=0)=>Number.isFinite(n)?clamp(n,lo,hi):fallback;
  const smooth=t=>t*t*t*(t*(t*6-15)+10);
  const fields=['x','y','spin','zoom'];

  class Scene extends OrbitaSky {
    static names=names;
    static valid=name=>names.includes(name);
    static renderer=name=>new types[name]();
    static preload=name=>types[name]?.ready;
    constructor(container,actions) {
      super(container,actions);
      this.scene='orbits';
      this.cold=true;
      if(!actions.renderSize) container.dataset.scene='orbits';
      this.planet=4;
      this.automatic=false;
      this.calm=false;
      this.speed=1;
      this.renderers=new Map();
      this.camera=base();
      this.aimAt=base();
      this.hits=[];
      this.taps=[];
      this.energy=new Float32Array(8);
      this.elapsed=0;
      this.moving=false;
      this.traces=new Map();
      this.systemMotion=this.motion;
      const self=this;
      this.motion={get matches(){return self.calm||self.systemMotion.matches;}};
      if (!this.actions.renderSize) this.gestures();
    }
    get alternate(){return this.scene!=='orbits';}
    setView(options,instant=false) {
      super.setView(options,instant);
      if (options?.scene) this.configure(options,instant);
    }
    configure(options={},instant=true) {
      if(!options) return;
      this.calm=options.calm===true;
      this.automatic=options.automatic===true;
      this.speed=valid(options.speed,.25,2,1);
      const planet=Number.isInteger(options.planet)?valid(options.planet,0,7,4):4;
      this.go(Scene.valid(options.scene)?options.scene:'orbits',instant,planet);
      this.aimAt={x:valid(options.x,-1,1),y:valid(options.y,-1,1),zoom:valid(options.zoom,.7,1.7,1),spin:valid(options.spin,-32,32)};
      this.camera={...this.aimAt};
    }
    settings() {
      const o=this.aimAt;
      return {scene:this.scene,planet:this.planet,automatic:this.automatic,calm:this.calm,
        speed:this.speed,x:o.x,y:o.y,zoom:o.zoom,spin:o.spin%(Math.PI*2)};
    }
    snapshot() {
      if(!this.alternate&&!this.calm) return {...this.view};
      const {automatic,...appearance}=this.settings();
      return {...this.view,...appearance};
    }
    renderer(name=this.scene) {
      if(!this.renderers.has(name)) this.renderers.set(name,Scene.renderer(name));
      return this.renderers.get(name);
    }
    density(name,w,h) {
      const cap=name==='rise'?1480000:['aurora','nursery','ocean','horizon'].includes(name)?1850000:2820000;
      return this.actions.renderSize?1:Math.min(2,window.devicePixelRatio||1,Math.sqrt(cap/(w*h)));
    }
    prepareOrbits() {
      if(this.orbitsPrimed)return;
      // Advance the same caches used by a direct visit. Small screens
      // skip both full-resolution planet maps and asteroid meshes.
      const tier=this.quality.level('orbits');
      const small=OrbitaMiniatures.active(this,tier);
      const until=performance.now()+2;
      if(this.view.nebula) {
        this.debris.prepare(this);
        if(performance.now()>=until)return;
        OrbitaNebula.prime(true);
        if(performance.now()>=until)return;
      }
      if(small)OrbitaMiniatures.warm();
      if(!OrbitaSun.prime(small,until))return;
      if(!small&&this.view.nebula&&!this.debris.art.prime(until))return;
      if(!small&&!PlanetArt.prime(this.score.planets.map(p=>p.id),until))return;
      if(this.view.nebula&&OrbitaNebula.ready())
        this.backdrop(this.w,this.h,this.orbitRatio(this.w,this.h,tier));
      this.orbitsPrimed=true;
    }
    prepare(name) {
      // Reuse a single decoder for live views, postcards and stills.
      // Keep the previous frame visible during a cold load, even on pause.
      const View=types[name];
      if(View?.loaded===false) {
        if(this.decoding!==View) {
          this.decoding=View;
          View.ready.then(()=>{
            if(this.decoding!==View)return;
            this.decoding=null;
            if(this.scene===name){this.still=null;this.actions.invalidate();}
          });
        }
        return true;
      }
      if(!this.scenery||!this.w||!this.h)return false;
      if(name!==this.scene&&this.scenery.job&&this.scenery.job.view===this.renderers.get(this.scene))return false;
      if(name==='orbits'&&this.alternate)this.prepareOrbits();
      if(!types[name]?.factory)return false;
      const h=this.alternate?this.h:this.full;
      const size=types[name].staticSize?[1,1,1]:[this.w,h,this.density(name,this.w,h)];
      const view=this.renderer(name);
      view.preflight?.(this.w,h,this.density(name,this.w,h));
      return this.scenery.prepare(view,size);
    }
    poster() {
      // The gallery shows Atlas. Avoid briefly showing rings when a
      // direct link selects a different world.
      if(this.scene==='planet'&&this.planet!==4)return null;
      return this.scenery?.poster(this.scene);
    }
    graphics(mode) {
      this.quality.choose(mode);
      this.layout();
    }
    busy(value) {
      if(this.actions.renderSize||this.loading===value)return;
      this.loading=value;
      this.container.setAttribute('aria-busy',String(value));
    }
    layout() {
      this.cold=true;
      this.busy(!!types[this.scene]?.factory||types[this.scene]?.loaded===false);
      this.tier=this.actions.renderSize?0:this.quality.level(this.scene);
      this.detail=[1,.72,.44][this.tier];
      this.quality.restart();
      this.orbitsPrimed=false;
      if(!this.alternate) return super.layout();
      if(!this.score) return;
      const {clientWidth:w,clientHeight:h}=this.actions.renderSize||this.container;
      if(!w||!h) return;
      this.w=w;this.h=h;
      if(!this.actions.renderSize){
        this.canvas.style.removeProperty('height');
        this.canvas.style.removeProperty('top');
      }
      this.sourceDpr=this.density(this.scene,w,h);
      this.dpr=this.pixelRatio(this.sourceDpr,w,h);
      const width=Math.round(w*this.dpr),height=Math.round(h*this.dpr);
      if(this.canvas.width!==width) this.canvas.width=width;
      if(this.canvas.height!==height) this.canvas.height=height;
      this.ctx.setTransform(width/w,0,0,height/h,0,0);
      this.orbits=this.score.planets.map(p=>({id:p.id}));
      this.positions=[];
      this.actions.invalidate();
    }
    load(score) {
      super.load(score);
      if (!score.planets.some(p=>p.id===this.planet)) {
        this.planet=score.planets[0].id;
        this.cold=true;
      }
    }
    endFade() {
      // Only a captured canvas belongs to this transition. The preview
      // image may be used again by the scenery loader.
      if(this.fade&&this.fade.kind!=='preview'){
        const c=this.fade.frame;
        c.width=c.height=1;
      }
      this.fade=null;
    }
    // A copy of the old canvas lets the outgoing camera keep travelling
    // while the new renderer takes over, without running two heavy scenes.
    capture(kind) {
      this.endFade();
      if (this.motion.matches||this.actions.renderSize||!this.painted||!this.w) return;
      const c=document.createElement('canvas');
      const scale=Math.min(1,Math.sqrt(1760000/(this.canvas.width*this.canvas.height)));
      c.width=Math.round(this.canvas.width*scale);
      c.height=Math.round(this.canvas.height*scale);
      const ctx=c.getContext('2d',{alpha:false});
      ctx.fillStyle='#070a10';ctx.fillRect(0,0,c.width,c.height);
      ctx.drawImage(this.canvas,0,0,c.width,c.height);
      this.fade={frame:c,start:undefined,kind};
    }
    go(name,instant=false,planet=this.planet) {
      if(!Scene.valid(name)) return;
      if(this.score&&!this.score.planets.some(p=>p.id===planet)) planet=this.score.planets[0].id;
      if(name===this.scene&&(name!=='planet'||planet===this.planet)){
        this.planet=planet;
        return;
      }
      if(!instant) {
        this.actions.reserve?.();
        this.capture(name===this.scene?'near':name==='orbits'?'back':'in');
      } else this.endFade();
      const pending=this.scenery?.job;
      if(pending&&(!this.fade||pending.view!==this.renderers.get(name)))this.scenery.cancel();
      this.scene=name;
      this.preview=null;
      this.ride=null;
      this.planet=planet;
      this.aimAt=base();
      this.camera=base();
      this.traces.clear();
      this.moving=false;
      this.flight=null;this.elevation=Number(this.view.overhead);
      this.hover=null;this.drag=null;
      this.actions.hint?.(null);
      this.last=null;
      this.clear();
      const host=this.container;
      if (!this.actions.renderSize) {
        this.bodies.hidden=this.alternate;
        host.dataset.scene=name;
        host.classList.toggle('cinema',this.alternate);
        host.style.cursor=this.alternate?'grab':'';
      }
      this.layout();
      this.actions.invalidate();
    }
    // A slow arc through a musical phrase. It never writes the user's
    // zoom or pan, and settles back into the hand-operated camera on touch.
    traverse(seconds,visit,flyby) {
      if(this.fade) this.fade.duration=clamp(120000/this.score.bpm,1100,1840);
      if(!this.alternate||this.motion.matches)return;
      if(this.scene==='galaxy')this.elapsed=41*flyby+clamp(20-seconds*.52,6,16);
      this.ride={start:this.elapsed,duration:Math.min(seconds,32),dir:visit%3===1?-1:1,amount:1};
    }
    settle() {
      if(this.ride)this.ride.releasing=true;
    }
    viewpoint() {
      const r=this.ride;
      if(!r||this.motion.matches)return this.camera;
      const {x,y,spin,zoom}=this.camera;
      const q=clamp((this.elapsed-r.start)/r.duration,0,1);
      const arc=Math.sin(q*Math.PI),a=r.amount,rise=.5-.5*Math.cos(q*Math.PI);
      const range=this.scene==='planet'?.11:this.scene==='aurora'?.23:.17;
      return {
        x:x+a*r.dir*(rise-.43)*.45,
        y:y+a*(arc-.36)*.21,
        spin:spin+a*r.dir*(rise-.5)*(this.scene==='planet'?.49:.091),
        zoom:zoom*(1+a*range*(rise-.22))
      };
    }
    lookAt(id) {
      if (this.scene!=='planet'||this.planet===id||!this.score.planets.some(p=>p.id===id)) return;
      const zoom=this.aimAt.zoom;
      this.go('planet',false,id);
      this.camera.zoom=this.aimAt.zoom=zoom;
      this.actions.camera?.();
    }
    clear() {
      super.clear();
      this.hits.length=0;
      this.taps.length=0;
      this.energy.fill(0);
    }
    active(now) {
      if (this.fade) return true;
      if (!this.alternate) return super.active(now);
      return this.moving||!!this.hits.length||!!this.taps.length;
    }
    flash(id,live=false,now=performance.now(),event) {
      if (!this.alternate) return super.flash(id,live,now,event);
      if(this.motion.matches||this.mode==='off') return;
      const p=this.score.planets.find(t=>t.id===id);
      if(!p) return;
      const e=event||OrbitaScore.note(this.score,p,0);
      this.hits.push({id,start:now,live:live&&!e.loop,voice:e.voice,
        midi:e.midi,velocity:clamp(e.velocity??.72,0,1),age:0});
      if(this.hits.length>96) this.hits.shift();
      this.actions.invalidate();
    }
    advance(now,time) {
      const render=!!this.actions.renderSize;
      const dt=this.last==null?0:clamp((now-this.last)/1000,0,.1);
      this.last=now;
      const reduce=this.motion.matches;
      if(this.ride?.releasing) {
        this.ride.amount*=Math.exp(-dt*8);
        if(this.ride.amount<.002||reduce)this.ride=null;
      }
      if (render) this.elapsed=time*this.speed;
      else if(this.actions.running?.()&&!reduce) this.elapsed+=dt*this.speed;
      const rate=reduce||render?1:1-Math.exp(-Math.max(.003,dt)*(this.traces.size?22:11));
      this.moving=false;
      for(const field of fields) {
        const d=this.aimAt[field]-this.camera[field];
        if (rate===1||Math.abs(d)<.0006) this.camera[field]=this.aimAt[field];
        else {this.camera[field]+=d*rate;this.moving=true;}
      }
      const on=!reduce&&this.mode!=='off';
      this.energy.fill(0);
      if(!on) this.hits.length=this.taps.length=0;
      this.hits=this.hits.filter(hit=>{
        const age=hit.age=Math.max(0,(now-hit.start)*.001)/(this.mode==='trails'?1.72:1);
        if(age>2.96) return false;
        const {id,voice,velocity,live}=hit;
        const a=velocity*(live?1.8:1.32)*Math.exp(-age*(voice===15?6.7:voice===12?2:3.64));
        this.energy[id]=Math.min(1,Math.max(a,this.energy[id]));
        return true;
      });
    }
    draw(beat,time,now) {
      if(!this.w) return;
      if(!this.actions.renderSize&&this.quality.sample(this.scene,now,
          !this.cold&&!this.fade&&!this.flight&&!this.traces.size&&!this.motion.matches&&
          !document.hidden&&this.actions.running?.()))this.layout();
      if(this.cold) {
        this.cold=false;
        this.still=null;
        this.actions.reserve?.();
      }
      if(!this.alternate) super.draw(beat,time,now);
      else {
        this.advance(now,time);
        const {w,h,dpr,ctx:c,score,mode,hits,energy}=this;
        const reduce=this.motion.matches;
        if(this.prepare(this.scene)) {
          if(this.fade&&!reduce)this.blend(now,true);
          else {
            this.preview=this.poster();
            if(this.preview) {
              const {naturalWidth:x,naturalHeight:y}=this.preview;
              const k=Math.max(w/x,h/y);
              c.drawImage(this.preview,(w-k*x)/2,(h-k*y)/2,k*x,k*y);
              this.painted=true;
            }
          }
          return;
        }
        // A fast worker may finish before the first image decode callback.
        // In that case the first shader link can still be in flight.
        const opening=!this.painted&&!this.fade&&!reduce&&!!this.scenery;
        if(opening&&types[this.scene].factory)this.preview??=this.poster();
        if(this.preview) {
          if(!reduce){
            this.endFade();
            this.fade={frame:this.preview,kind:'preview',duration:510};
          }
          this.preview=null;
        }
        const key=reduce&&!this.fade?fields.map(k=>this.camera[k]).join(':'):null;
        if(key!==null && this.still===key) return;
        this.still=key;
        c.save();
        const focus=this.scene==='planet'?this.planet:this.pointed;
        // Keep static mountain textures independent of the animated layer.
        // A temporary drop in frame rate must not start another worker.
        const view=types[this.scene];
        const ratio=view.factory&&!view.staticSize?this.sourceDpr:dpr;
        const ready=this.renderer().draw(c,{w,h,dpr:ratio,pixelRatio:dpr,detail:this.detail,score,mode,beat,now,time:this.elapsed,reduce,
          hits,energy,focus,fixed:!!this.actions.renderSize,precise:this.quality.mode==='detail',
          entering:!!this.fade||opening,...this.viewpoint()});
        if(ready===false) {
          c.restore();
          this.still=null;
          if(this.fade)this.blend(now,true);
          else this.actions.invalidate();
          return;
        }
        if(this.taps.length) this.trails(c,now);
        c.restore();
      }
      if(this.fade) this.blend(now);
      this.busy(false);
      this.painted=true;
    }
    blend(now,waiting=false) {
      const {w,ctx:c,fade}=this;
      const h=this.alternate?this.h:this.full;
      const near=fade.kind==='near',back=fade.kind==='back',preview=fade.kind==='preview';
      if(waiting)fade.wait??=now;
      else fade.start??=now;
      const q=waiting?0:this.motion.matches?1:clamp((now-fade.start)/(fade.duration||(near?540:1010)),0,1);
      if(q===1){ this.endFade();return; }
      const k=smooth(q);
      const fit=Math.max(w/fade.frame.width,h/fade.frame.height);
      const width=fit*fade.frame.width,height=fit*fade.frame.height;
      c.save();
      if(!this.alternate)c.translate(0,-this.top);
      const drift=fade.wait==null?0:.09*(1-Math.exp((fade.wait-now)/850));
      const scale=1+drift+(preview?.025:near?.057:back?.13:.31)*k;
      c.globalAlpha=1-k;
      c.translate(w*.5+(near?-w*.07*k:0),h*.5);
      c.scale(scale,scale);
      c.drawImage(fade.frame,-width*.5,-height*.5,width,height);
      if(!near&&!preview) {
        c.globalAlpha=.13*Math.sin(Math.PI*k);
        c.globalCompositeOperation='lighter';
        const r=Math.max(w,h)*.6;
        const g=c.createRadialGradient(0,0,0,0,0,r);
        g.addColorStop(0,'#ffe7be');g.addColorStop(.28,'#7399e589');g.addColorStop(1,'#494c8500');
        c.fillStyle=g;c.fillRect(-w,-h,2*w,2*h);
      }
      c.restore();
    }
    trails(c,now) {
      c.save();
      c.globalCompositeOperation='lighter';
      this.taps=this.taps.filter(({u,v,color,start})=>{
        const q=Math.max(0,(now-start)/990);
        if(q>=1)return false;
        const x=u*this.w,y=v*this.h;
        const r=(.18+.82*(1-(1-q)**3))*Math.min(92,this.w*.18,this.h*.16);
        const g=c.createRadialGradient(x,y,0,x,y,r);
        g.addColorStop(0,'#fffada');
        g.addColorStop(.12,color+'ca');
        g.addColorStop(.6,color+'30');
        g.addColorStop(1,color+'00');
        c.globalAlpha=(1-q)**2;c.fillStyle=g;
        c.fillRect(x-r,y-r,2*r,2*r);
        c.strokeStyle=color;
        c.lineWidth=1.1*(1-q);
        c.globalAlpha=.55*(1-q)**2;
        c.beginPath();c.arc(x,y,r*.92,0,2*Math.PI);c.stroke();
        for(let i=0;i<17;i++){
          const a=i*2.4+q*.5;
          const len=r*(.37+(i*3%13)/16);
          c.fillStyle=i%3?color:'#fff7ed';
          c.globalAlpha=(1-q)**2;
          c.fillRect(x+len*Math.cos(a)-1,y+len*Math.sin(a)-1,1.7,1.7);
        }
        return true;
      });
      c.restore();
    }
    tap(x,y) {
      const u=x/this.w,v=y/this.h, list=this.score.planets;
      const id=this.scene==='planet'?this.planet:list[clamp(Math.floor(u*list.length),0,list.length-1)].id;
      if(!this.motion.matches&&this.mode!=='off') {
        this.taps.push({u,v,start:performance.now(),color:PlanetArt.color(id)});
        if(this.taps.length>12) this.taps.shift();
      }
      this.actions.strike?.(id);
      this.actions.invalidate();
    }
    zoom(k) {
      if (!this.alternate) return;
      this.aimAt.zoom=clamp(this.aimAt.zoom*k,.7,1.7);
      this.actions.invalidate();
    }
    centre() {
      this.aimAt=base();
      this.actions.camera?.();
      this.actions.invalidate();
    }
    gestures() {
      const host=this.container;
      // Capture before the orrery's drag handlers. A camera gesture cannot
      // write a rhythm marker, even if the pointer leaves the canvas.
      const bind=(type,fn)=>host.addEventListener(type,e=>{
        if(!this.alternate) return;
        e.stopImmediatePropagation();
        const r=host.getBoundingClientRect();
        fn(e,e.clientX-r.left,e.clientY-r.top);
      },{capture:true,passive:false});
      const pinch=()=>{
        const [a,b]=this.traces.values();
        return Math.max(12,Math.hypot(a.x-b.x,a.y-b.y));
      };
      bind('pointerdown',(e,x,y)=>{
        if(e.button!==0||this.traces.size>=2)return;
        this.settle();
        this.traces.set(e.pointerId,{x,y,x0:x,y0:y,moved:false});
        host.setPointerCapture(e.pointerId);
        host.style.cursor='grabbing';
        if (this.traces.size===2) {
          this.distance=pinch();
          for(const d of this.traces.values())d.moved=true;
        }
      });
      bind('pointermove',(e,x,y)=>{
        const d=this.traces.get(e.pointerId);
        const p=this.aimAt;
        if(!d) {
          if(e.pointerType==='mouse'&&!this.motion.matches&&!this.traces.size&&this.scene!=='planet') {
            p.x=clamp((x/this.w-.5)*1.12,-1,1);
            p.y=clamp((y/this.h-.5)*1.12,-1,1);
            this.actions.invalidate();
          }
          return;
        }
        const dx=x-d.x,dy=y-d.y;
        d.x=x;d.y=y;
        if (Math.hypot(x-d.x0,y-d.y0)>5) d.moved=true;
        if (this.traces.size===2) {
          const dist=pinch();this.zoom(dist/this.distance);this.distance=dist;
        } else if (d.moved) {
          if (this.scene==='planet') p.spin-=dx/Math.min(this.w,this.h)*4.65;
          else p.x=clamp(p.x-dx/this.w*3,-1,1);
          p.y=clamp(p.y+dy/this.h*2.6,-1,1);
          this.actions.invalidate();
        }
      });
      bind('pointerleave',e=>{
        if(e.pointerType==='mouse'&&e.target===host&&!this.traces.size&&this.scene!=='planet') {
          this.aimAt.x=this.aimAt.y=0;this.actions.invalidate();
        }
      });
      const up=(e,x,y)=>{
        const d=this.traces.get(e.pointerId);
        if (!d) return;
        this.traces.delete(e.pointerId);
        if (!d.moved&&e.type==='pointerup'&&Math.hypot(x-d.x0,y-d.y0)<=5) this.tap(x,y);
        if(!this.traces.size) {
          host.style.cursor='grab';
          if(d.moved) this.actions.camera?.();
        }
      };
      for(const end of ['pointerup','pointercancel','lostpointercapture']) bind(end,up);
      bind('wheel',e=>{
        if(e.ctrlKey||e.metaKey||!e.deltaY)return;
        e.preventDefault();
        this.zoom(Math.exp(-clamp(e.deltaY*(e.deltaMode===1?15:1),-110,110)*.003));
        clearTimeout(this.saveTimer);
        this.saveTimer=setTimeout(()=>this.actions.camera?.(),160);
      });
    }
    dispose() {
      this.decoding=null;
      this.scenery?.cancel();
      this.debris.dispose();
      this.ready?.();
      clearTimeout(this.saveTimer);
      this.resize?.disconnect();
      for(const renderer of this.renderers.values()) renderer.dispose?.();
      this.renderers.clear();
      this.endFade();
    }
  }
  root.OrbitaScene=Scene;
})(window);
