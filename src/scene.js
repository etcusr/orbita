(function() {
  'use strict';
  const { angleAt, mod, clamp } = window.OrbitaScore;
  const tau = Math.PI*2;
  const radii = [14, 23, 31, 39, 50, 29, 34, 24];
  const distance = (x,y) => Math.hypot(x,y);
  const {point:at,turn,tangent}=OrbitaTrajectory;

  // Loop notes are sorted by beat. Look up only the two short slices
  // straddling playhead and loop seam, even for a thousand-note take.
  function upcoming(loop, beat, visit) {
    if (!loop || loop.muted || !loop.notes.length || !Number.isFinite(beat)) return;
    const {notes, length}=loop;
    const cycle=Math.floor(beat/length)*length;
    let lo=0, hi=notes.length;
    while (lo<hi) {
      const mid=(lo+hi)>>1;
      if (notes[mid].beat+cycle<beat) lo=mid+1;
      else hi=mid;
    }
    for (let i=lo; i<lo+notes.length; i++) {
      const n=notes[i%notes.length];
      const when=cycle+n.beat+(i>=notes.length?length:0);
      if (when>=beat+2) break;
      visit(n,when,when-beat);
    }
  }

  // The cue stays fixed at the actual point of contact. The planet covers
  // it on arrival. Four-pointed lights distinguish it from editable stops.
  function cues(c,positions,beat,loop,scale) {
    const size=clamp(.54+.46*scale,.74,1.26);
    c.save();
    c.globalCompositeOperation='lighter';
    upcoming(loop,beat,(note,when,lead)=>{
      const body=positions.find(v=>v.p.id===note.id);
      if (!body||body.muted||body.active||body.cues>=4) return;
      const {p,orbit:o,color}=body;
      const a=angleAt(p,when);
      if (!loop.solo&&p.hits.length) {
        const step=Math.round(a*p.period);
        if (Math.abs(a*p.period-step)<.04&&p.hits.includes(step%p.period)) return;
      }
      const {x,y}=at(o,a);
      const gap=distance(body.x-x,body.y-y)-body.r;
      const t=1-lead*.5;
      const power=.53+.47*Math.sqrt(p.volume*(note.strength??100)/10000);
      // The centre crossing can be several tenths of a beat after the
      // occultation. Carry the last glow to the leading limb until impact.
      if (lead<.51&&gap<6*size&&!body.arriving) {
        body.arriving=true;
        const v=tangent(o,body.a);
        const angle=Math.atan2(v.y,v.x);
        const u=(1-lead/.51)*clamp((6*size-gap)/(8*size),0,1);
        const px=body.x+body.r*Math.cos(angle),py=body.y+body.r*Math.sin(angle);
        const r=(10+11*u)*size;
        const g=c.createRadialGradient(px,py,0,px,py,r);
        g.addColorStop(0,'#ffecbb');g.addColorStop(.24,color+'8d');g.addColorStop(1,color+'00');
        c.globalAlpha=power*u*.84;
        c.fillStyle=g;
        c.fillRect(px-r,py-r,2*r,2*r);
        const dx=.62*u*body.r*Math.sin(angle),dy=-.62*u*body.r*Math.cos(angle);
        const edge=c.createLinearGradient(px-dx,py-dy,px+dx,py+dy);
        edge.addColorStop(0,color+'00');edge.addColorStop(.5,'#fff6d2');edge.addColorStop(1,color+'00');
        c.strokeStyle=edge;
        c.lineWidth=1.56*size;
        c.beginPath();
        c.arc(body.x,body.y,body.r+size*.66,angle-.66*u,angle+.66*u);
        c.stroke();
      }
      if (gap<0 || (body.cues && distance(body.lastX-x,body.lastY-y)<9*size)) return;
      const light=power*clamp(t*4,0,1)*clamp(gap/(5*size),0,1)*(.51+.49*t);
      if (light<.016) return;
      const first=!body.cues;
      body.cues=(body.cues||0)+1;
      body.lastX=x;
      body.lastY=y;
      // A sliver of illuminated orbit points into the next cue.
      if (first) {
        const v=tangent(o,a);
        const speed=tau*distance(v.x,v.y);
        const span=Math.min(.085,lead/p.period,(15+37*t)*size/speed);
        const start=at(o,a-span);
        const ink=c.createLinearGradient(start.x,start.y,x,y);
        ink.addColorStop(0,color+'00');
        ink.addColorStop(.75,color);
        ink.addColorStop(1,'#ffecb3');
        c.beginPath();
        c.moveTo(start.x,start.y);
        for(let i=1;i<=8;i++) {
          const pt=at(o,a-span*(1-i/8));
          c.lineTo(pt.x,pt.y);
        }
        c.strokeStyle=ink;
        c.globalAlpha=light*.76;
        c.lineWidth=1.55*size;
        c.stroke();
      }
      const r=size*(first?12+6*t:9);
      const haze=c.createRadialGradient(x,y,0,x,y,r);
      haze.addColorStop(0,color);
      haze.addColorStop(.24,color+'79');
      haze.addColorStop(1,color+'00');
      c.globalAlpha=light*(first?.81:.59);
      c.fillStyle=haze;
      c.fillRect(x-r,y-r,2*r,2*r);
      const s=size*(first?3.4+3.1*t:3.3), k=s*.22;
      c.globalAlpha=light;
      c.fillStyle='#ffedc5';
      c.beginPath();
      c.moveTo(x,y-s);c.lineTo(x+k,y-k);c.lineTo(x+s*1.24,y);c.lineTo(x+k,y+k);
      c.lineTo(x,y+s);c.lineTo(x-k,y+k);c.lineTo(x-s*1.24,y);c.lineTo(x-k,y-k);
      c.fill();
      c.globalAlpha=Math.min(1,1.48*light);
      c.beginPath();
      c.arc(x,y,size*(first?1.85+.9*t:1.75),0,tau);
      c.fill();
    });
    c.restore();
  }

  // A sparse near layer moves farther than the distant star field. The
  // steady parallax does not disturb an orbit edit.
  const pad=24;
  const starSprites=[];
  function stellar(tint) {
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=72;
    const c=canvas.getContext('2d');
    c.translate(36,36);
    const g=c.createRadialGradient(0,0,0,0,0,36);
    g.addColorStop(0,'#fffcf6');g.addColorStop(.052,tint+'e8');
    g.addColorStop(.19,tint+'57');g.addColorStop(.53,tint+'13');g.addColorStop(1,tint+'00');
    c.fillStyle=g;c.fillRect(-36,-36,72,72);
    c.globalCompositeOperation='lighter';
    c.rotate(-.16);
    for(let j=0;j<6;j++){
      const size=j%3?27:36;
      const ray=c.createLinearGradient(0,0,size,0);
      ray.addColorStop(0,'#ffffff');ray.addColorStop(.39,tint+'99');ray.addColorStop(1,tint+'00');
      c.beginPath();c.moveTo(0,-1.65);c.lineTo(size,0);c.lineTo(0,1.65);
      c.fillStyle=ray;c.fill();c.rotate(tau/6);
    }
    c.fillStyle='#fff9ed';c.beginPath();c.arc(0,0,2.85,0,tau);c.fill();
    return canvas;
  }

  function nearStars(w,h,key) {
    const random=OrbitaSun.rng(319+key*253);
    const n=Math.min(176,Math.max(32,Math.round(w*h/6900)));
    const lights=[];
    if(!starSprites.length)starSprites.push(...['#ffb478','#83c6ff','#c6bdff'].map(stellar));
    for(let i=0;i<n;i++) {
      const x=random()*w,y=random()*h;
      if(x<w*.38&&y<h*.24 || x>w*.78&&y<h*.12)continue;
      const z=.2+.8*random()**2;
      lights.push({x,y,z,phase:random()*tau,ink:['#fee7c6','#c7dfff','#fdeeed'][i%3],sprite:starSprites[i%3]});
    }
    return lights;
  }

  function foreground(c,lights,pan,time,scale,orbits) {
    const size=.6+.4*scale;
    c.save();
    c.globalCompositeOperation='lighter';
    for (const {x,y,z,phase,ink,sprite} of lights) {
      const px=x+pan.x*(7+z*13), py=y+pan.y*(5+z*9);
      const pulse=.5+.5*Math.sin(phase+time*(.74+z*.77));
      const d=(.52+1.17*z)*size;
      c.fillStyle=ink;
      c.globalAlpha=.16+z*(.41+.34*pulse);
      c.fillRect(px-.5*d,py-.5*d,d,d);
      if (z<.77)continue;
      // Keep background diffraction spikes clear of the note markers.
      let gap=12;
      for(const o of orbits) {
        const u=(px-o.x)/o.rx,v=(py-o.y+o.slope*u)/o.ry;
        gap=Math.min(gap,Math.abs(Math.sqrt(u*u+v*v)-1)*o.ry);
      }
      c.globalAlpha=(.51+.43*pulse)*z*(.15+.85*gap/12);
      const r=d*(5.2+6.6*z**9);
      c.drawImage(sprite,px-r,py-r,2*r,2*r);
    }
    c.restore();
  }

  // A faint foreground layer with a shorter orbital period close to the
  // star. The absolute playback time keeps postcard and movie frames alike.
  const grain=OrbitaSun.rng(8625);
  const grains=Array.from({length:94},()=>{
    const radius=1.2+5.9*grain()**1.57;
    return {radius,angle:tau*grain(),speed:.29/radius**1.5,tilt:.29+.37*grain(),
      r:.5+grain()**3,alpha:.14+.4*grain(),phase:tau*grain()};
  });
  function dust(ctx,x,y,r,scale,time,pan,elevation) {
    const n=scale<.62?47:grains.length;
    ctx.save();
    ctx.globalCompositeOperation='lighter';
    ctx.fillStyle='#ffcb8b';
    ctx.translate(x+pan.x*4,y+pan.y*3);
    const size=.62+.38*scale;
    for(let i=0;i<n;i++){
      const g=grains[i],a=g.angle+time*g.speed,d=r*g.radius;
      const u=Math.cos(a),v=Math.sin(a);
      const px=d*u,py=d*(v*(g.tilt+elevation*(1-g.tilt))-u*.21*(1-elevation));
      const s=size*g.r;
      ctx.globalAlpha=g.alpha*(.66+.34*Math.sin(g.phase+time*1.7));
      ctx.fillRect(px,py,s,s);
    }
    ctx.restore();
  }

  class Sky {
    constructor(container, actions) {
      this.container = container;
      this.actions = actions;
      this.canvas = container.querySelector('canvas');
      this.ctx = this.canvas.getContext('2d');
      this.bodies = container.querySelector('#bodies');
      this.space = document.createElement('canvas');
      this.view={overhead:false,nebula:true};
      this.elevation=0;
      this.flight=null;
      this.hover = null;
      this.pointed = null;
      this.selected = null;
      this.names = true;
      this.pulses = new Map();
      this.strength = new Float32Array(8);
      this.pan={x:0,y:0,dx:0,dy:0,stamp:null};
      this.lights=new OrbitaLights();
      this.debris=new OrbitaDebris();
      this.quality=new OrbitaQuality();
      this.mode='constellation';
      this.drag = null;
      this.buttons = new Map();
      this.orbits = [];
      this.motion = actions.renderSize?{matches:false}:window.matchMedia('(prefers-reduced-motion: reduce)');
      if (actions.renderSize) return;
      this.resize = new ResizeObserver(() => this.layout());
      this.resize.observe(container);
      this.motion.addEventListener?.('change',()=>this.actions.invalidate());
      this.input();
    }

    setView(options={},instant=false) {
      const {overhead,nebula}=this.view;
      this.view={overhead:options?.overhead===true,nebula:options?.nebula!==false};
      if (overhead!==this.view.overhead) {
        const to=Number(this.view.overhead);
        if (instant||this.motion.matches||!this.w) {
          this.flight=null;
          this.elevation=to;
        } else {
          this.flight={start:performance.now(),from:this.elevation,to};
        }
      }
      if (this.score && (nebula!==this.view.nebula||overhead!==this.view.overhead)) this.layout();
    }

    layout() {
      if (!this.score) return;
      const {clientWidth:w,clientHeight:h} = this.actions.renderSize||this.container;
      if (!w || !h) return;
      this.w = w;
      this.h = h;
      // Keep input, planet labels and the editing area on their inset
      // rectangle, but let the night sky continue behind the player and keys.
      const screen=!this.actions.renderSize&&this.container.closest('main');
      const box=screen&&this.container.getBoundingClientRect();
      const bounds=screen&&screen.getBoundingClientRect();
      this.top=screen?Math.max(0,box.top-bounds.top):this.actions.renderSize?.top||0;
      this.bottom=screen?Math.max(0,bounds.bottom-box.bottom):this.actions.renderSize?.bottom||0;
      const full=this.full=h+this.top+this.bottom;
      const canvas=this.canvas;
      if(screen) {
        canvas.style.top=-this.top+'px';
        canvas.style.height=full+'px';
      }
      this.dpr=this.actions.renderSize?1:this.orbitRatio(w,full);
      if(canvas.width!==Math.round(w*this.dpr))canvas.width=Math.round(w*this.dpr);
      if(canvas.height!==Math.round(full*this.dpr))canvas.height=Math.round(full*this.dpr);
      this.ctx.setTransform(this.dpr,0,0,this.dpr,0,this.top*this.dpr);
      // A new score can take us straight from orbits to a different
      // scene. Keep the first view ready, then tint a replacement sky
      // only if an actual orbital frame will use it.
      this.spaceDirty=true;
      if(this.view.nebula&&!this.spaceKey)this.paintSpace();

      // On very small phones the upper-right orbit can run under the
      // scene picker. Measure once per layout, never on a playback frame.
      const picker=!this.actions.renderSize&&document.getElementById('scenes');
      this.picker=null;
      if(picker) {
        const b=picker.getBoundingClientRect(),box=this.container.getBoundingClientRect();
        if(b.width&&b.bottom>box.top) this.picker={left:b.left-box.left-4,bottom:b.bottom-box.top+10};
      }
      this.project(this.pose?.phase||0,this.lastMove);
      this.debris.layout(this);
      this.actions.invalidate();
    }

    orbitRatio(w,full,tier=this.tier) {
      const density=Math.min(2,window.devicePixelRatio||1,Math.max(1,Math.sqrt(4240000/(w*full))));
      return this.pixelRatio(density,w,full,tier);
    }

    paintSpace() {
      const {w,h,full}=this;
      this.spaceDirty=false;
      this.backdrop(w,full,this.dpr);
      // The player can inset the near stars without changing the sky.
      if(!this.stars||this.starHeight!==h) {
        this.stars=nearStars(w,h,this.palette);
        this.starHeight=h;
      }
    }

    backdrop(w,full,dpr) {
      const ratio=Math.min(1.5,dpr,Math.sqrt(2190000/(w*full)));
      const quick=!this.actions.renderSize&&!this.motion.matches&&!OrbitaNebula.ready();
      const key=w+'-'+full+'-'+ratio+'-'+this.palette+'-'+quick;
      if(key!==this.spaceKey){
        this.space.width=Math.round((w+2*pad)*ratio);
        this.space.height=Math.round((full+2*pad)*ratio);
        const c=this.space.getContext('2d');
        c.setTransform(ratio,0,0,ratio,0,0);
        const W=w+2*pad,H=full+2*pad;
        const night=c.createRadialGradient(.5*W,.53*H,0,.5*W,.5*H,.59*Math.max(W,H));
        night.addColorStop(0,'#0e1226aa');
        night.addColorStop(.55,'#0b102b75');night.addColorStop(1,'#080d1626');
        c.fillStyle=night;c.fillRect(0,0,W,H);
        OrbitaNebula.draw(c,W,H,this.palette,true,quick);
        if(quick&&!this.ready) this.ready=OrbitaNebula.notify(()=>{
          this.ready=null;
          if(!this.alternate&&this.view.nebula) this.layout();
        });
        this.stars=null;
        this.spaceKey=key;
      }
    }

    pixelRatio(dpr,w,h,tier=this.tier) {
      if(tier!==2)return dpr;
      return Math.min(dpr,Math.max(.8,Math.min(Math.max(1,dpr*.75),Math.sqrt(1080000/(w*h)))));
    }

    aim(x=this.w/2,y=this.h/2) {
      if (!this.w||!this.view.nebula||this.motion.matches||this.mode==='off') return;
      const pan=this.pan;
      const dx=clamp(1-2*x/this.w,-1,1),dy=clamp(1-2*y/this.h,-1,1);
      if (dx===pan.dx&&dy===pan.dy) return;
      pan.dx=dx;
      pan.dy=dy;
      pan.stamp??=performance.now();
      this.actions.invalidate();
    }

    background(c,time,now,effects) {
      const {w,h,pan}=this;
      if (!effects||!this.view.nebula) {
        pan.x=pan.y=pan.dx=pan.dy=0;
        pan.stamp=null;
      }
      if (!this.view.nebula) return;
      if(this.spaceDirty)this.paintSpace();
      if (pan.stamp!==null) {
        const k=1-Math.exp(-clamp(now-pan.stamp,0,160)/126);
        pan.x+=(pan.dx-pan.x)*k;
        pan.y+=(pan.dy-pan.y)*k;
        pan.stamp=now;
        if (distance(pan.dx-pan.x,pan.dy-pan.y)<.002) {
          pan.x=pan.dx;
          pan.y=pan.dy;
          pan.stamp=null;
        }
      }
      const {drift,rise,dolly}=this.pose;
      const W=w+2*pad,H=this.full+2*pad,zoom=1+.025*(1+dolly);
      c.drawImage(this.space,pan.x*5-pad-14*drift-W*(zoom-1)*.5,
        pan.y*3-pad+9*rise-this.top-H*(zoom-1)*.5,W*zoom,H*zoom);
      if (effects) foreground(c,this.stars,pan,time,this.scale,this.orbits);
    }


    project(time=0,move=false) {
      const {w,h,elevation}=this;
      const narrow=w<700||this.actions.renderSize?.vertical;
      const pose=this.pose=OrbitaTrajectory.camera(time,move,elevation);
      this.scale=clamp(Math.min(w*.437/590,h/545),narrow?.43:.53,1.56)
        *(1-elevation*.16)*(1.08+pose.dolly*.046);
      const count=this.score.planets.length,edge=this.score.planets[count-1].id;
      const padding=radii[edge]*this.scale*(edge===4?1.31:1.04)+5;
      const tracks=OrbitaTrajectory.tracks({w,h,count,padding,elevation,narrow,pose});
      const {cx,cy,width,height,first,orbits}=tracks;
      this.cx=cx;this.cy=cy;
      this.sunRadius=Math.min(53*this.scale,height*(first-.014),width*.144);
      this.orbits=orbits;
      for(let i=0;i<count;i++){
        const o=orbits[i];
        o.id=this.score.planets[i].id;
        o.path=OrbitaTrajectory.path(o);
      }
    }

    plane(c,move) {
      const {w,h,pose,view,orbits}=this;
      const detail=this.detail??1;
      const t=move?pose.phase:0;
      if(view.nebula) {
        this.debris.stream(c,this,t,detail);
        if(move)this.debris.particles(c,this,t,detail);
      }
      const g=c.createLinearGradient(w*.36,h*.03,w*.64,h);
      g.addColorStop(0,'#83abd838');
      g.addColorStop(.42,'#e3eff349');
      g.addColorStop(.65,'#ffded858');
      g.addColorStop(1,'#fed8b888');
      c.strokeStyle=g;
      c.lineWidth=.85;
      for(const o of orbits)c.stroke(o.path);
    }

    load(score) {
      const old = this.orbits.map(o=>o.id).join('-');
      this.score = score;
      const palette=this.palette;
      this.palette=OrbitaNebula.palette(score);
      const shape = score.planets.map(p=>p.id).join('-');
      if (this.actions.renderSize) {
        this.layout();
        return;
      }
      if (old!==shape) {
        this.clear();
        this.hover=null;
        this.actions.hint?.(null);
        this.bodies.replaceChildren();
        this.buttons.clear();
        for (const p of score.planets) {
          const btn = document.createElement('button');
          btn.type='button';
          btn.className='body';
          btn.dataset.planet=p.id;
          const name=document.createElement('span');
          const info=document.createElement('small');
          btn.append(name, info);
          btn.addEventListener('click', e => {
            if (e.detail===0) this.actions.choose(p.id);
          });
          this.bodies.append(btn);
          this.buttons.set(p.id,btn);
        }
      }
      if (old!==shape || palette!==this.palette) this.layout();
      for (const p of score.planets) {
        const btn = this.buttons.get(p.id);
        const description = OrbitaScore.noteLabel(score,p);
        btn.setAttribute('aria-label',p.name+', '+OrbitaScore.voices[p.voice]+', '+description+(p.muted?', без звука':''));
        btn.firstChild.textContent = p.name;
        btn.lastChild.textContent = p.muted ? 'Выкл.' : description;
        btn.classList.toggle('muted',p.muted);
      }
      // An off-screen WebKit view can take a snapshot before its first RAF.
      if (document.hidden && old!==shape) this.draw(0,0,performance.now());
      this.actions.invalidate();
    }

    clear() {
      this.pulses.clear();
      this.lights.clear();
    }

    active(now) {
      return !!this.flight||this.pulses.size>0 || (this.mode!=='off'&&!this.motion.matches&&(this.lights.active(now)||this.pan.stamp!==null));
    }

    flash(id,live=false,now=performance.now(),event) {
      this.pulses.set(id,now);
      this.strength[id]=live?1:Math.sqrt(clamp(event?.velocity??.76,0,1));
      if (this.mode!=='off'&&!this.motion.matches) this.lights.flash(id,now,live,event??this.score?.planets.find(p=>p.id===id));
      this.actions.invalidate();
    }

    draw(beat, time, now) {
      if (!this.w) return;
      if (this.flight) {
        const {from,to,start}=this.flight;
        const t=this.motion.matches?1:clamp((now-start)/820,0,1);
        this.elevation=from+(to-from)*t*t*t*(t*(t*6-15)+10);
        if (t===1) this.flight=null;
      }
      const c=this.ctx, {w,h}=this;
      const reduce=this.motion.matches, effects=!reduce&&this.mode!=='off';
      const move=effects&&this.view.nebula;
      const phase=move?time*(this.speed||1):0;
      if(!this.drag||this.flight||!this.pose) {
        if(this.pose?.phase!==phase||this.flight||this.lastElevation!==this.elevation||this.lastMove!==move) {
          this.project(phase,move);
          this.lastElevation=this.elevation;
          this.lastMove=move;
        }
      }
      const {scale}=this;
      c.clearRect(0,-this.top,w,this.full);
      this.background(c,time,now,effects);
      this.plane(c,move);
      const focused=document.body.classList.contains('focused');
      const positions=[];
      let energy=0;
      const flares=[];
      for (const [id,start] of this.pulses) {
        const age=Math.max(0,now-start)/1000;
        if (age>1.3) this.pulses.delete(id);
        else if(effects) {
          const power=this.strength[id];
          energy=Math.max(energy,power*Math.exp(-age*3.4));
          if(age>.82)continue;
          const i=this.score.planets.findIndex(p=>p.id===id);
          if(i<0)continue;
          const p=this.score.planets[i],o=this.orbits[i];
          const target=at(o,angleAt(p,beat));
          const angle=Math.atan2(target.y-o.y,target.x-o.x);
          flares.push({angle,age,power});
        }
      }
      if(effects&&this.view.nebula) dust(c,this.cx,this.cy,this.sunRadius,scale,time,this.pan,this.elevation);
      const small=OrbitaMiniatures.active(this);
      OrbitaSun.sun(c,this.cx,this.cy,this.sunRadius,energy,time,effects,flares,small);
      for (let i=0; i<this.score.planets.length; i++) {
        const p=this.score.planets[i], o=this.orbits[i], id=p.id;
        const a=angleAt(p,beat);
        const pos=at(o,a);
        const color=PlanetArt.color(id);
        const active=this.selected===id || this.hover?.id===id || this.drag?.id===id || this.pointed===id;
        const muted=p.muted || p.volume===0;
        const near=Math.sin(a*tau)*(1-this.elevation);
        const depth=near*o.rx;
        const r0=radii[id]*scale*(1+.21*near)/(1-o.k*near*.52);
        // Only the nearby viewport edge can occlude a disc. This also
        // avoids shrinking the whole orbit to fit the rings of Atlas.
        const marginX=(Math.min(pos.x,w-pos.x)-2)/(id===4?1.87:1);
        const marginY=(Math.min(pos.y,h-pos.y)-2)/(id===4?1.07:1);
        const radius=Math.min(r0,o.ry*.67,marginX,marginY);
        positions.push({p,a,orbit:o,...pos,depth,r:Math.max(7,radius),active,muted,color});
        c.save();
        if (active) {
          c.strokeStyle=color;
          c.globalAlpha=.72;
          c.lineWidth=1.15;
          c.stroke(o.path);
        }
        if (!muted && !reduce) {
          // A tapering arc shows direction of travel, even before the first note.
          c.lineCap='round';
          const segments=this.tier===2?9:this.tier===1?14:20;
          const step=.14/segments;
          for (let j=0;j<segments;j++) {
            const point=at(o,a-step*j), next=at(o,a-step*(j+1));
            const weight=1-j/segments;
            c.beginPath();
            c.moveTo(point.x,point.y);
            const mid=at(o,a-step*(j+.5));
            c.lineTo(mid.x,mid.y);
            c.lineTo(next.x,next.y);
            c.strokeStyle=color;
            c.lineWidth=(.82+weight*1.45);
            c.globalAlpha=weight*.76;
            c.stroke();
          }
        }
        c.globalAlpha=1;
        for (let j=0; j<p.period; j++) {
          const hit=p.hits.includes(j), hover=this.hover?.step===j && this.hover.id===id;
          if (!hit && !hover && !active) continue;
          const pt=at(o,j/p.period);
          c.beginPath();
          c.arc(pt.x,pt.y,(hit?2.45:1.75)*clamp(scale,.85,1.3),0,tau);
          c.fillStyle=hit?(muted||this.score.loop?.solo?'#857e76':active?color:'#f9e3bf'):'#85898f';
          c.shadowBlur=hit && !muted&&!this.score.loop?.solo?7:0;
          c.shadowColor=active?color:'#f5be7f';
          c.fill();
          c.shadowBlur=0;
          if (hover) {
            c.beginPath();
            c.arc(pt.x,pt.y,7,0,tau);
            c.strokeStyle=color;
            c.lineWidth=1.1;
            c.stroke();
          }
        }
        c.restore();
      }
      if (effects&&this.score.loop?.notes.length&&!document.body.classList.contains('echoing')) {
        cues(c,positions,beat,this.score.loop,scale);
      }
      this.lights.draw(c,positions,now,{cx:this.cx,cy:this.cy,radius:this.sunRadius,scale,mode:this.mode,reduce});
      this.debris.limb(c,this,this.pose.phase,energy);
      if(move)this.debris.encounter(c,this,this.pose.phase,this.detail??1);
      if(small)OrbitaMiniatures.frame(this,positions,reduce?0:time);
      const labels=[];
      for (const {p,x,y,r,active,muted,color,depth} of [...positions].sort((a,b)=>a.depth-b.depth)) {
        const id=p.id;
        const d=distance(this.cx-x,this.cy-y);
        const age=Math.max(0,now-(this.pulses.get(id)??-1e5))/1000;
        if (!effects&&age<1.3) {
          const opacity=1-age/1.3;
          c.save();
          c.strokeStyle=color;
          c.lineWidth=1.65;
          c.globalAlpha=.74*opacity*opacity;
          c.beginPath();
          c.arc(x,y,r+5+(reduce?0:(1-opacity**3)*42*scale),0,tau);
          c.stroke();
          c.restore();
        }
        if (active) {
          c.beginPath();c.arc(x,y,r+6,0,tau);
          c.strokeStyle=color;c.lineWidth=1;c.stroke();
        }
        c.save();
        if (muted) c.globalAlpha=.45;
        if(depth<0&&d<this.sunRadius+r*(id===4?2.16:1.04)){
          c.beginPath();
          c.rect(0,-this.top,w,this.full);
          c.arc(this.cx,this.cy,this.sunRadius,0,tau);
          c.clip('evenodd');
        }
        if(small)OrbitaMiniatures.paint(c,id,x,y,r);
        else PlanetArt.draw(c,id,x,y,r,(this.cx-x)/d,(this.cy-y)/d,reduce?0:time,this.actions.renderSize?false:this.dpr);
        c.restore();
        if (this.actions.renderSize) continue;
        const btn=this.buttons.get(id);
        const size=Math.round(Math.max(42,radii[id]*scale*2+8));
        if (btn.style.width!==size+'px') btn.style.width=btn.style.height=size+'px';
        const snap=value=>Math.round(value*this.dpr)/this.dpr;
        btn.style.transform='translate3d('+snap(x-size/2)+'px,'+snap(y-size/2)+'px,0)';
        const above=y<this.cy-8 && p.id!==4;
        const width=p.name.length*(w<721?3.5:4.5)+3;
        let left=clamp(x,width+4,w-width-4);
        const delta=r+(w<721?13:17)+(id===4?r*.13:0);
        let shift=(above?-1:1)*delta;
        const blocked = dy => {
          const cy=y+dy;
          if (this.picker&&cy<this.picker.bottom&&left+width>this.picker.left)return true;
          if (cy<9 || cy>h-9 || distance(Math.max(0,Math.abs(left-this.cx)-width),cy-this.cy)<this.sunRadius+10) return true;
          if (labels.some(l=>Math.abs(l.x-left)<l.w+width+4 && Math.abs(l.y-cy)<17)) return true;
          return positions.some(q=>{
            if (q.p.id===id) return false;
            const dx=left-q.x,dy=cy-q.y;
            if (distance(Math.max(0,Math.abs(dx)-width),dy)<q.r+10) return true;
            // Text beside Atlas also has to clear its inclined rings.
            return q.p.id===4 && Math.abs(dx)<q.r*1.94+width &&
              Math.abs(dy+dx*.38)<q.r*.4+width*.38+6;
          });
        };
        if (blocked(shift) && !blocked(-shift)) shift=-shift;
        if (blocked(shift)&&!active&&!muted&&id!==4&&btn!==document.activeElement) {
          // On tighter orbits a label can often fit beside the planet.
          const anchor=left, sign=x<this.cx?-1:1;
          for (const dir of [sign,-sign]) {
            left=x+dir*(width+r+5);
            if (left>width+5&&left<w-width-5&&!blocked(0)) { shift=0;break; }
            left=anchor;
          }
        }
        const label=(this.names && !focused && !blocked(shift)) || active || (p.muted&&!focused);
        if (label) labels.push({x:left,y:y+shift,w:width});
        const sy=snap(shift),sx=snap(left-x);
        if(btn.sy!==sy) {btn.style.setProperty('--shift',sy+'px');btn.sy=sy;}
        if(btn.sx!==sx) {btn.style.setProperty('--align',sx+'px');btn.sx=sx;}
        btn.classList.toggle('label',label);
        btn.classList.toggle('active',active);
      }
      this.positions=positions;
    }

    hit(x,y,isTouch=false) {
      const limit=isTouch ? 23:16;
      let best=null, smallest=Infinity;
      for (const p of this.positions||[]) {
        const dist=distance(x-p.x,y-p.y);
        if (dist<Math.max(limit,p.r+5) && dist<smallest) {
          best={id:p.p.id,body:true};
          smallest=dist;
        }
      }
      if (best || this.readOnly) return best;
      for (let i=0; i<this.orbits.length; i++) {
        const o=this.orbits[i], p=this.score.planets[i];
        const a=turn(o,x,y);
        const j=Math.round(a*p.period)%p.period;
        const pt=at(o,j/p.period);
        const path=at(o,a);
        const prox=distance(pt.x-x,pt.y-y);
        const dist=Math.min(prox,distance(path.x-x,path.y-y)+2);
        if (dist<(isTouch?15:10) && dist<smallest) {
          best={id:p.id,step:j};
          smallest=dist;
        }
      }
      return best;
    }

    get readOnly() {
      return this.actions.readOnly || this.actions.isRecording?.() || document.body.classList.contains('focused');
    }

    input() {
      const target=this.container;
      const coords=e=>{
        const rect=target.getBoundingClientRect();
        return [e.clientX-rect.left,e.clientY-rect.top];
      };
      const highlight=hit=>{
        if (this.hover?.id!==hit?.id || this.hover?.step!==hit?.step) {
          this.hover=hit;
          this.actions.hint?.(hit);
          this.actions.invalidate();
        }
        target.style.cursor=hit?.body&&!this.readOnly?'grab':hit?'pointer':'default';
      };
      target.addEventListener('pointermove',e=>{
        const [x,y]=coords(e);
        const d=this.drag;
        if (!d) {
          if (e.pointerType==='mouse') this.aim(x,y);
          return highlight(this.hit(x,y,e.pointerType!=='mouse'));
        }
        if (e.pointerId!==d.pointerId) return;
        if (distance(x-d.x,y-d.y)>5) d.moved=true;
        if (this.readOnly || !d.body || !d.moved) return;
        const o=this.orbits.find(o=>o.id===d.id);
        if (o) {
          this.actions.drag(d.id,turn(o,x,y),false);
          target.style.cursor='grabbing';
        }
      });
      target.addEventListener('pointerleave',()=>{
        this.aim();
        if (!this.drag) highlight(null);
      });
      target.addEventListener('pointerdown',e=>{
        if (e.button!==0 || !e.isPrimary || this.drag) return;
        const [x,y]=coords(e);
        const hit=this.hit(x,y,e.pointerType!=='mouse');
        this.drag={x,y,pointerId:e.pointerId,...hit};
        target.setPointerCapture(e.pointerId);
        highlight(hit);
      });
      const release=e=>{
        if (this.drag?.pointerId!==e.pointerId) return;
        const d=this.drag;
        this.drag=null;
        if (d.moved && d.body && !this.readOnly) this.actions.drag(d.id,null,true);
        else if (!d.moved && e.type==='pointerup') {
          if (d.body) this.actions.choose(d.id);
          else if (d.id!==undefined) this.actions.toggle?.(d.id,d.step);
          else this.actions.blank?.();
        }
        highlight(null);
      };
      for (const event of ['pointerup','pointercancel','lostpointercapture']) target.addEventListener(event,release);
    }
  }
  window.OrbitaSky = Sky;
})();
