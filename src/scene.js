(function() {
  'use strict';
  const { angleAt, mod, clamp } = window.OrbitaScore;
  const tau = Math.PI*2;
  const radii = [14, 23, 31, 39, 50, 29, 34, 24];
  const distance = (x,y) => Math.hypot(x,y);
  const at = (o,a) => ({
    x:o.x+Math.cos(a*tau)*o.rx,
    y:o.y+Math.sin(a*tau)*o.ry - Math.cos(a*tau)*o.slope
  });
  const turn = (o,x,y) => {
    const u = (x-o.x)/o.rx, v = (y-o.y+o.slope*u)/o.ry;
    return mod(Math.atan2(v,u)/tau, 1);
  };

  function orbitRing(o) {
    const path = new Path2D();
    for (let k=0;k<360;k++) {
      const pt = at(o,k/360);
      if (k===0) path.moveTo(pt.x,pt.y);
      else path.lineTo(pt.x,pt.y);
    }
    path.closePath();
    return path;
  }

  function belt(ctx, o, scale) {
    const rng = OrbitaSun.rng(7341);
    const colors = ['#d3b99f','#c6d3e2','#eedfca','#c7b9a2'];
    for (let i=0; i<2700; i++) {
      const a = rng()*tau;
      const r = 1 + (rng()+rng()+rng()-1.5)*.064;
      const x = Math.cos(a), y = Math.sin(a);
      const size = (.38 + 1.48*rng()**8)*scale;
      ctx.fillStyle=colors[i%colors.length];
      ctx.globalAlpha=.08+rng()*.46;
      ctx.fillRect(o.x+x*r*o.rx, o.y+(y*o.ry-x*o.slope)*r+(rng()-.5)*scale*6, size, size*.89);
    }
    ctx.globalAlpha=1;
  }

  class Sky {
    constructor(container, actions) {
      this.container = container;
      this.actions = actions;
      this.canvas = container.querySelector('canvas');
      this.ctx = this.canvas.getContext('2d');
      this.bodies = container.querySelector('#bodies');
      this.bg = document.createElement('canvas');
      this.space = document.createElement('canvas');
      this.view={overhead:false,nebula:true};
      this.elevation=0;
      this.flight=null;
      this.hover = null;
      this.pointed = null;
      this.selected = null;
      this.names = true;
      this.pulses = new Map();
      this.lights=new OrbitaLights();
      this.mode='constellation';
      this.drag = null;
      this.buttons = new Map();
      this.orbits = [];
      this.motion = actions.renderSize?{matches:false}:window.matchMedia('(prefers-reduced-motion: reduce)');
      if (actions.renderSize) return;
      this.resize = new ResizeObserver(() => this.layout());
      this.resize.observe(container);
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
      this.dpr = this.actions.renderSize?1:Math.min(2, window.devicePixelRatio || 1, Math.max(1, Math.sqrt(5000000 / (w*h))));
      for (const canvas of [this.canvas,this.bg]) {
        if (canvas.width!==Math.round(w*this.dpr)) canvas.width = Math.round(w*this.dpr);
        if (canvas.height!==Math.round(h*this.dpr)) canvas.height = Math.round(h*this.dpr);
        canvas.getContext('2d').setTransform(this.dpr,0,0,this.dpr,0,0);
      }
      if (this.view.nebula) {
        const ratio=Math.min(1.5,this.dpr,Math.sqrt(2190000/(w*h)));
        const key=w+'-'+h+'-'+ratio+'-'+this.palette;
        if (key!==this.spaceKey) {
          this.space.width=Math.round(w*ratio);
          this.space.height=Math.round(h*ratio);
          const c=this.space.getContext('2d');
          c.setTransform(ratio,0,0,ratio,0,0);
          OrbitaNebula.draw(c,w,h,this.palette);
          this.spaceKey=key;
        }
      }
      this.project();
      this.actions.invalidate();
    }

    project() {
      const {w,h,elevation}=this;
      const narrow = w < 700 || this.actions.renderSize?.vertical;
      this.scale = clamp(Math.min(w*.437/590,h/545),narrow?.44:.51,1.56);
      this.scale*=1-elevation*.16;
      this.cx = w/2;
      this.cy = h*(narrow?.5:.5+.024*(1-elevation));
      const count = this.score.planets.length;
      const edgeKind = this.score.planets[count-1].id;
      const padding = radii[edgeKind] * this.scale * (edgeKind===4?1.26:1.09) + 4;
      const flatH=clamp(h-this.cy-padding,h*.36,h*(narrow?.41:.416));
      const flatW=Math.min(w*(narrow?.424:.437),h*1.41);
      const overheadRadius=Math.min(w*.418,h*.42);
      const height=flatH+(overheadRadius-flatH)*elevation;
      const width=flatW+(overheadRadius-flatW)*elevation;
      const slope=Math.min(width*(narrow?.19:.228),height*.62)*(1-elevation);
      const ry = Math.sqrt(height**2 - slope**2);
      const first = Math.max(.2, .308-.014*count);
      this.sunRadius = Math.min(46*this.scale, height*(first-.033), width*.123);
      this.orbits = this.score.planets.map((p,i) => {
        let factor = count===1 ? .65 : first+(1-first)*Math.pow(i/(count-1),1.08);
        if (count===2) factor = [.45,.9][i];
        const o = { id:p.id, x:this.cx, y:this.cy, rx:width*factor, ry:ry*factor, slope:slope*factor };
        o.path = orbitRing(o);
        return o;
      });
      const c = this.bg.getContext('2d');
      c.clearRect(0,0,w,h);
      if (this.view.nebula) c.drawImage(this.space,0,0,w,h);
      const band = Math.max(1, Math.floor(count*.72));
      if (count>=3) {
        const a = this.orbits[band-1], b = this.orbits[band];
        belt(c, {x:this.cx,y:this.cy,rx:(a.rx+b.rx)/2,ry:(a.ry+b.ry)/2,slope:(a.slope+b.slope)/2}, this.scale);
      }
      const gradient = c.createLinearGradient(0,0,0,h);
      gradient.addColorStop(0,'rgba(215,217,225,.19)');
      gradient.addColorStop(.58,'rgba(215,217,225,.34)');
      gradient.addColorStop(1,'rgba(215,217,225,.45)');
      c.strokeStyle=gradient;
      c.lineWidth=.85;
      for (const o of this.orbits) c.stroke(o.path);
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
      return !!this.flight||this.pulses.size>0 || (this.mode!=='off'&&!this.motion.matches&&this.lights.active(now));
    }

    flash(id,live=false,now=performance.now()) {
      this.pulses.set(id,now);
      if (this.mode!=='off'&&!this.motion.matches) this.lights.flash(id,now,live);
      this.actions.invalidate();
    }

    draw(beat, time, now) {
      if (!this.w) return;
      if (this.flight) {
        const {from,to,start}=this.flight;
        const t=this.motion.matches?1:clamp((now-start)/820,0,1);
        this.elevation=from+(to-from)*t*t*t*(t*(t*6-15)+10);
        if (t===1) this.flight=null;
        this.project();
      }
      const c=this.ctx, {w,h,scale}=this;
      c.clearRect(0,0,w,h);
      c.drawImage(this.bg,0,0,w,h);
      const focused=document.body.classList.contains('focused');
      const reduce=this.motion.matches;
      const positions=[];
      let energy=0;
      for (const [id,start] of this.pulses) {
        const age=Math.max(0,now-start)/1000;
        if (age>1.3) this.pulses.delete(id);
        else energy=Math.max(energy,Math.exp(-age*3.4));
      }
      OrbitaSun.sun(c,this.cx,this.cy,this.sunRadius,reduce?0:energy,reduce?0:time);
      for (let i=0; i<this.score.planets.length; i++) {
        const p=this.score.planets[i], o=this.orbits[i], id=p.id;
        const a=angleAt(p,beat);
        const pos=at(o,a);
        const color=PlanetArt.color(id);
        const active=this.selected===id || this.hover?.id===id || this.drag?.id===id || this.pointed===id;
        const muted=p.muted || p.volume===0;
        const depth=Math.sin(a*tau)*o.rx*(1-this.elevation);
        const r0=radii[id]*scale*(1+.105*depth/o.rx);
        const marginX=(w*.5-o.rx-2)/(id===4?2.16:1);
        const marginY=(h-this.cy-Math.hypot(o.ry,o.slope)-2)/(id===4?1.1:1);
        const radius=Math.min(r0,o.ry*.56,marginX,marginY);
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
          for (let j=0;j<20;j++) {
            const point=at(o,a-.007*j), next=at(o,a-.007*(j+1));
            const weight=1-j/20;
            c.beginPath();
            c.moveTo(point.x,point.y);
            const mid=at(o,a-.007*(j+.5));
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
      this.lights.draw(c,positions,now,{cx:this.cx,cy:this.cy,radius:this.sunRadius,scale,mode:this.mode,reduce});
      const labels=[];
      for (const {p,x,y,r,active,muted,color} of [...positions].sort((a,b)=>a.depth-b.depth)) {
        const id=p.id;
        const d=distance(this.cx-x,this.cy-y);
        const age=Math.max(0,now-(this.pulses.get(id)??-1e5))/1000;
        if (age<1.3) {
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
        PlanetArt.draw(c,id,x,y,r,(this.cx-x)/d,(this.cy-y)/d,reduce?0:time);
        c.restore();
        if (this.actions.renderSize) continue;
        const btn=this.buttons.get(id);
        const size=Math.round(Math.max(42,r*2+8));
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
        btn.style.setProperty('--shift',snap(shift)+'px');
        btn.style.setProperty('--align',snap(left-x)+'px');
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
        if (!d) return highlight(this.hit(x,y,e.pointerType!=='mouse'));
        if (e.pointerId!==d.pointerId) return;
        if (distance(x-d.x,y-d.y)>5) d.moved=true;
        if (this.readOnly || !d.body || !d.moved) return;
        const o=this.orbits.find(o=>o.id===d.id);
        if (o) {
          this.actions.drag(d.id,turn(o,x,y),false);
          target.style.cursor='grabbing';
        }
      });
      target.addEventListener('pointerleave',()=>{ if (!this.drag) highlight(null); });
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
