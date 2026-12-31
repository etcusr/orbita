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
        const theta=body.a*tau;
        const angle=Math.atan2(o.ry*Math.cos(theta)+o.slope*Math.sin(theta),-o.rx*Math.sin(theta));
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
        const speed=tau*distance(-o.rx*Math.sin(a*tau),o.ry*Math.cos(a*tau)+o.slope*Math.sin(a*tau));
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
  // belt, planets and labels never shift, including during orbit edits.
  const pad=7;
  function nearStars(w,h,key) {
    const random=OrbitaSun.rng(319+key*253);
    const n=Math.min(124,Math.round(w*h/10400));
    const stars=[];
    for (let i=0;i<n;i++) {
      const x=random()*w,y=random()*h;
      if (x<w*.34&&y<h*.24) continue;
      const z=.2+.8*random()**2;
      stars.push({x,y,z,phase:random()*tau,ink:['#fee7c6','#c7dfff','#fdeeed'][i%3]});
    }
    return stars;
  }

  function foreground(c,stars,pan,time,scale) {
    const size=.68+.32*scale;
    c.save();
    c.globalCompositeOperation='lighter';
    for (const {x,y,z,phase,ink} of stars) {
      const px=x+pan.x*(7+z*13), py=y+pan.y*(5+z*9);
      const pulse=.5+.5*Math.sin(phase+time*(.74+z*.77));
      const d=(.51+.91*z)*size;
      c.fillStyle=ink;
      c.globalAlpha=.16+z*(.41+.34*pulse);
      c.fillRect(px-.5*d,py-.5*d,d,d);
      if (z<.77) continue;
      c.globalAlpha=.14+.25*pulse;
      c.fillRect(px-.33*d,py-2.8*d,.66*d,5.6*d);
      c.fillRect(px-3.8*d,py-.23*d,7.6*d,.46*d);
      const r=9*d;
      const g=c.createRadialGradient(px,py,0,px,py,r);
      g.addColorStop(0,ink+'cd');
      g.addColorStop(.29,ink+'56');
      g.addColorStop(1,ink+'00');
      c.fillStyle=g;
      c.fillRect(px-r,py-r,2*r,2*r);
    }
    c.restore();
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
      this.pan={x:0,y:0,dx:0,dy:0,stamp:null};
      this.lights=new OrbitaLights();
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
          this.space.width=Math.round((w+2*pad)*ratio);
          this.space.height=Math.round((h+2*pad)*ratio);
          const c=this.space.getContext('2d');
          c.setTransform(ratio,0,0,ratio,0,0);
          OrbitaNebula.draw(c,w+2*pad,h+2*pad,this.palette);
          this.stars=nearStars(w,h,this.palette);
          this.spaceKey=key;
        }
      }
      this.project();
      this.actions.invalidate();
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
      c.drawImage(this.space,pan.x*5-pad,pan.y*3-pad,w+2*pad,h+2*pad);
      if (effects) foreground(c,this.stars,pan,time,this.scale);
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
      return !!this.flight||this.pulses.size>0 || (this.mode!=='off'&&!this.motion.matches&&(this.lights.active(now)||this.pan.stamp!==null));
    }

    flash(id,live=false,now=performance.now(),event) {
      this.pulses.set(id,now);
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
        this.project();
      }
      const c=this.ctx, {w,h,scale}=this;
      const reduce=this.motion.matches, effects=!reduce&&this.mode!=='off';
      c.clearRect(0,0,w,h);
      this.background(c,time,now,effects);
      c.drawImage(this.bg,0,0,w,h);
      const focused=document.body.classList.contains('focused');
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
      if (effects&&this.score.loop?.notes.length&&!document.body.classList.contains('echoing')) {
        cues(c,positions,beat,this.score.loop,scale);
      }
      this.lights.draw(c,positions,now,{cx:this.cx,cy:this.cy,radius:this.sunRadius,scale,mode:this.mode,reduce});
      const labels=[];
      for (const {p,x,y,r,active,muted,color} of [...positions].sort((a,b)=>a.depth-b.depth)) {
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
