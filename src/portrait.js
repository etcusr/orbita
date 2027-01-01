/* One planet at arm’s length. The small moons orbit in tilted planes.
   Their distance along the viewing axis determines transit and occultation. */
(function(root){
  'use strict';
  const Tau=2*Math.PI;
  const {sin,cos,min,max,hypot}=Math;
  const periods=[73,58,61,82,49,123,45,-70];
  const colours=[11,4,0,2,7,9,10,1];
  const conjunction=[4.81,6.17,5.75,5.3,5.3,4.92,6.48,5.66];
  const halos=new Map();
  function glow(c,x,y,r,tint,alpha) {
    if (alpha<=0) return;
    let plate=halos.get(tint);
    if (!plate) {
      plate=document.createElement('canvas');
      const d=plate.width=plate.height=148;
      const ctx=plate.getContext('2d');
      const g=ctx.createRadialGradient(d/2,d/2,0,d/2,d/2,d/2);
      g.addColorStop(0,tint);
      g.addColorStop(.24,tint+'77');
      g.addColorStop(.52,tint+'22');
      g.addColorStop(1,tint+'00');
      ctx.fillStyle=g;
      ctx.fillRect(0,0,d,d);
      halos.set(tint,plate);
    }
    c.globalAlpha=alpha;
    c.drawImage(plate,x-r,y-r,2*r,2*r);
    c.globalAlpha=1;
  }
  const smooth=(a,b,x)=>{
    x=min(1,max(0,(x-a)/(b-a)));
    return x*x*(3-2*x);
  };

  function streak(c,x,y,width,height,tint,alpha) {
    if (alpha<=0) return;
    c.save();
    c.translate(x,y);
    c.scale(width,height);
    glow(c,0,0,1,tint,alpha);
    c.restore();
  }

  // Corona streamers. One small cached plate per scene, no readback.
  function corona() {
    const plate=document.createElement('canvas');
    const size=plate.width=plate.height=448;
    const c=plate.getContext('2d'), random=OrbitaSun.rng(781);
    c.translate(size/2,size/2);
    c.globalCompositeOperation='lighter';
    const radius=size/10;
    for(let i=0;i<390;i++) {
      const run=radius*(1.43+random()**3*3.42);
      const bend=(random()-.5)*run*.34;
      const base=radius*(.032+random()**3*.224);
      const g=c.createLinearGradient(radius*.74,0,run,0);
      g.addColorStop(0,'#ffdea352');
      g.addColorStop(.51,'#ffa46619');
      g.addColorStop(1,'#ffbd8100');
      c.rotate(2.39996);
      c.fillStyle=g;
      c.beginPath();
      c.moveTo(radius*.76,-base);
      c.quadraticCurveTo(run*.64,bend*.24,run,bend);
      c.quadraticCurveTo(run*.64,bend*.38,radius*.76,base);
      c.fill();
    }
    return plate;
  }

  function sun(c,x,y,r,level,t,blind,plate) {
    const intensity=1-.78*blind;
    c.save();
    c.globalCompositeOperation='lighter';
    glow(c,x,y,r*13,'#ff7b32',(.35+.1*level)*intensity);
    glow(c,x,y,r*5,'#ffad54',.55*intensity);
    glow(c,x,y,r*2.7,'#ffc471',.6*intensity);
    c.translate(x,y);
    streak(c,0,0,r*(13+2*level),r*.27,'#f78346',.55*intensity);
    streak(c,0,0,r*11,max(.95,r*.069),'#fff3db',.6*intensity);
    c.save();
    c.globalAlpha=.42+.53*blind;
    c.rotate(t*.029);
    c.drawImage(plate,-5*r,-5*r,10*r,10*r);
    c.restore();
    c.globalCompositeOperation='source-over';
    const g=c.createRadialGradient(0,0,0,0,0,r*1.65);
    g.addColorStop(0,'#fffffe');
    g.addColorStop(.41,'#fffef1');
    g.addColorStop(.53,'#fff3b7');
    g.addColorStop(.588,'#ffd978');
    g.addColorStop(.61,'#fff6bcce');
    g.addColorStop(.65,'#ffdf755b');
    g.addColorStop(1,'#ff903b00');
    c.fillStyle=g;
    c.fillRect(-2*r,-2*r,4*r,4*r);
    c.restore();
  }

  // A tilted orbit seen from the observer. Its projected radius equals
  // the solar separation at conjunction, in both wide and tall frames.
  function satellite(id,gap,lx,ly,phase,side) {
    const edge=.265;
    const orbit=max(id===4?2.39:1.426,gap*1.119);
    const start=Math.acos(Math.sqrt(((gap/orbit)**2-edge*edge)/(1-edge*edge)));
    const bearing=Math.atan2(edge*sin(start),cos(start));
    const a=start+phase-.23*sin(phase)-.29*(1-cos(phase));
    const u=orbit*cos(a),v=orbit*edge*sin(a);
    const z=orbit*Math.sqrt(1-edge*edge)*sin(a);
    const along=u*cos(bearing)+v*sin(bearing);
    const across=(u*sin(bearing)-v*cos(bearing))*side;
    return {
      x:lx*along-ly*across,y:ly*along+lx*across,z,
      size:(id===4?.182:id===3?.164:.151)*(1+.12*z),
      kind:[5,5,7,5,5,0,0,5][id]
    };
  }

  function companion(id,t) {
    const ratio=id===4?2.71:1.65;
    const tilt=id===4?-.36:.39;
    const a=Tau*t/(id===4?43:32)+(id===4?3.47:.28);
    const u=ratio*cos(a),v=ratio*.32*sin(a);
    return {x:u*cos(tilt)-v*sin(tilt),y:u*sin(tilt)+v*cos(tilt),
      z:ratio*.9474*sin(a),size:.084*(1+.21*sin(a)),kind:id===4?7:0};
  }

  // A portrait shares the live orbit sheet, including its prelit
  // fallback. The central world and fixed renders use separate maps.
  const orbit={cx:0,cy:0,actions:{invalidate(){}}};
  function moons(near,far,lx,ly,t) {
    const positions=[near,far].filter(Boolean).map(m=>({p:{id:m.kind},x:-lx,y:-ly}));
    OrbitaMiniatures.frame(orbit,positions,t*.72);
  }
  function moon(c,m,cx,cy,r,lx,ly,lz,t,dark=0,live=false,small=false) {
    const x=cx+m.x*r,y=cy+m.y*r,size=r*m.size;
    const d=(lx*m.x+ly*m.y)*Math.sqrt(1-lz*lz)+lz*m.z;
    if (d<0) dark=max(dark,.86*(1-smooth(.83,1.52,m.x*m.x+m.y*m.y+m.z*m.z-d*d)));
    if (dark>0) {
      c.fillStyle='#070816';
      c.beginPath();c.arc(x,y,size,0,Tau);c.fill();
    }
    if (dark<1) {
      c.globalAlpha=1-dark;
      if(small) OrbitaMiniatures.paint(c,m.kind,x,y,size);
      else PlanetArt.draw(c,m.kind,x,y,size,lx,ly,t*.72+6*m.kind,live);
      c.globalAlpha=1;
    }
  }

  // The brightest contact point follows the exposed crescent. Near totality
  // the disk is covered, leaving a still more delicate orange rim.
  function contact(c,moon,cx,cy,r,sx,sy,d,star,light,blind) {
    const x=cx+moon.x*r,y=cy+moon.y*r,m=moon.size*r;
    const a=Math.atan2(sy-y,sx-x);
    const flare=smooth(m-star-.27*star,m-star+.34*star,d)*(1-smooth(m,m+star*1.42,d));
    c.save();
    c.globalCompositeOperation='lighter';
    glow(c,x,y,m*2.45,'#ff7132',.036*blind);
    c.save();
    c.translate(x,y);
    c.rotate(a);
    const edge=c.createLinearGradient(-m,0,m,0);
    edge.addColorStop(0,'#ff76381c');
    edge.addColorStop(.48,'#ff98393d');
    edge.addColorStop(.84,'#ffcf92ac');
    edge.addColorStop(1,'#fffff8');
    c.strokeStyle=edge;
    c.globalAlpha=blind*smooth(0,.35*star,d);
    c.lineWidth=max(.9,m*.045);
    c.beginPath();c.arc(0,0,m,0,Tau);c.stroke();
    c.restore();
    const bx=x+cos(a)*m,by=y+sin(a)*m;
    glow(c,bx,by,m*1.37,'#ffab57',flare*.71);
    glow(c,bx,by,m*.48,'#fffada',flare);
    streak(c,bx,by,m*(5+light),m*.094,'#fffbe0',flare);
    streak(c,bx,by,m*.12,m*1.42,'#ffde8e',flare*.75);
    c.restore();
  }

  function gleam(c,cx,cy,r,lx,ly,light,tint) {
    const x=cx+r*lx,y=cy+r*ly;
    c.save();
    c.globalCompositeOperation='lighter';
    glow(c,x,y,r*.54,tint,.28+light*.21);
    glow(c,x,y,r*.21,'#ffedd4',.36+light*.18);
    streak(c,x,y,r*.68,max(.8,r*.012),'#fff8dd',.37+light*.19);
    c.restore();
  }


  // Lighting, camera motion and the chosen world remain live. Only the
  // shared relief, cloud noise and colour tables travel from the worker.
  const baked=[1,1,1];
  class Portrait {
    static factory=PlanetArt.materials.factory;
    static staticSize=true;
    get size() {return PlanetArt.materials.ready()?baked:null;}
    preflight(w,h,ratio) {
      if(this.started||PlanetArt.materials.ready())return;
      this.started=true;
      OrbitaNebula.prime();
      // One viewport for either a globe or the wider rings, including
      // the automatic camera's approach during this musical phrase.
      const pixels=r=>min(1280,max(224,Math.ceil(r*ratio*1.09/16)*32));
      const sphere=pixels(min(w*.348,h*.376)),ring=pixels(min(w*.207,h*.338));
      PlanetArt.materials.reserve(2*Math.ceil(max(.56*sphere,1.11*ring)),2*Math.ceil(.56*sphere));
    }
    bakeArgs() {return PlanetArt.materials.args();}
    install(maps) {PlanetArt.materials.install(maps);}
    prepare(f,id) {
      const quick=!f.fixed&&!f.reduce&&OrbitaNebula.ready&&!OrbitaNebula.ready();
      const key=id+':'+Math.round(f.w)+':'+Math.round(f.h)+':'+f.dpr+(quick?':quick':'');
      if (key===this.key) return;
      const w=f.w*1.22, h=f.h*1.22;
      const scale=min(f.dpr,Math.sqrt(1760000/(w*h)));
      const bg=this.bg??=document.createElement('canvas');
      bg.width=Math.round(w*scale);
      bg.height=Math.round(h*scale);
      const c=bg.getContext('2d',{alpha:false});
      c.setTransform(scale,0,0,scale,0,0);
      c.fillStyle='#030511';c.fillRect(0,0,w,h);
      const random=OrbitaSun.rng(26795+id*13);
      c.save();
      const wide=w>=h, width=max(w,h), height=min(w,h);
      if (!wide) { c.translate(w,0); c.rotate(Tau/4); }
      OrbitaNebula.draw(c,width,height,colours[id],false,quick);
      c.translate(width*.025,height*.055);
      c.scale(.97,.911);
      c.globalAlpha=.72;
      OrbitaNebula.draw(c,width,height,colours[id],false,quick);
      c.restore();
      for(let j=0;j<w*h/115;j++){
        const s=.2+random()**6*1.35;
        c.fillStyle=['#ffe9d0','#bddcff','#fff','#fef1e3'][j%4];
        c.globalAlpha=.12+random()**4*.85;
        c.fillRect(random()*w,random()*h,s,s);
      }
      this.near=Array.from({length:Math.min(190,Math.ceil(w*h/6900))},()=>({
        u:random(),v:random(),z:.1+random()*.9,phase:random()*Tau
      }));
      this.key=key;
    }
    draw(c,f) {
      if (!(f.w>0&&f.h>0)) return;
      const {w,h,x,y,zoom,spin}=f;
      const id=f.focus??3, t=f.reduce?0:f.time;
      const active=!f.reduce&&f.mode!=='off';
      const energy=active?f.energy[id]:0;
      const light=active?Math.min(1,f.energy.reduce((a,b)=>a+b)/2.5):0;
      const unit=min(w,h),ring=id===4;
      this.prepare(f,id);
      const z=1.2+.034*(zoom-1);
      const ax=(1-z)*.5-x*.049+.019*sin(t*.053);
      const ay=(1-z)*.5-y*.049+.024*cos(t*.041);
      c.save();
      c.drawImage(this.bg,w*ax,h*ay,w*z,h*z);
      c.globalCompositeOperation='lighter';
      for(const s of this.near){
        const px=w*(s.u*1.32-.16-x*.09*s.z+.027*sin(t*.07+s.z));
        const py=h*(s.v*1.32-.16-y*.08*s.z+.044*cos(t*.069+s.z));
        const a=.52+.28*sin(s.phase+t*(.4+s.z));
        c.globalAlpha=a;
        c.fillStyle=s.z<.4?'#ffe3bd':'#d0e7ff';
        const d=.47+1.23*s.z;
        c.fillRect(px,py,d,d);
        if(s.z>.91){
          glow(c,px,py,10*d,'#ebf3ff',a*.54);
          streak(c,px,py,5*d,.69,'#fffae8',a);
          streak(c,px,py,.7,4*d,'#ecf5ff',a);
        }
      }
      c.globalAlpha=1;
      // Keep the solar limb and its satellite clear of the mobile controls.
      const narrow=smooth(.82,1.58,h/w);
      const r=min(h*(ring?.338:.376),w*(ring?.207:.348))*zoom;
      const side=ring||id===0||id===5||id===7?1:-1;
      const cx=w*(ring?.455:.5-side*(.054-.041*narrow))+unit*(.017*sin(t*.088)-x*.063);
      const cy=h*.50+unit*(.017*sin(t*.16+.8)+y*.055);
      const phase=Tau*(t-conjunction[id])/27.5;
      const angle=(ring?.012+.43*narrow:-.34-.431*narrow)+y*1.14+.105*sin(t*.084)+.081*sin(t*.234);
      const lx=side*cos(angle),ly=sin(angle);
      const lz=.025+.31*cos(phase+.51)+.12*ly;
      const gap=max(r*(ring?1.72:1.291),min(w*(ring?.354:.39),h*.85));
      const sx=cx+lx*gap,sy=cy+ly*gap;
      const tint=PlanetArt.color(id);
      const near=satellite(id,gap/r,lx,ly,phase,side);
      const far=ring||id===2?companion(id,t):null;
      const d=hypot(cx+near.x*r-sx,cy+near.y*r-sy);
      const star=r*(ring?.138:.115);
      const blind=1-smooth(near.size*r-star,near.size*r+star,d);
      const dark=1-smooth(near.size*r+star,near.size*r+star*2.7,d);
      glow(c,cx,cy,r*1.84,tint,.31+energy*.19);
      glow(c,cx+lx*r*.92,cy+ly*r*.92,r*.92,tint,.45+light*.23);
      c.globalCompositeOperation='source-over';
      sun(c,sx,sy,star,light,t,blind,this.corona??=corona());
      const small=!f.fixed&&!f.precise&&window.OrbitaMiniatures?.close();
      if(small) moons(near,far,lx,ly,t);
      const pass=m=>{
        moon(c,m,cx,cy,r,lx,ly,lz,t,m===near?dark:0,!f.fixed&&!f.reduce&&f.dpr,small);
        if (m===near&&d<star*2+m.size*r) contact(c,m,cx,cy,r,sx,sy,d,star,light,blind);
      };
      const front=far&&far.z>near.z?far:near;
      const back=front===near?far:near;
      if (back&&back.z<=0) pass(back);
      if (front.z<=0) pass(front);
      const weather={moon:near,depth:lz,time:t,pulse:.65*energy+.35*light,entering:f.entering,small};
      PlanetArt.portrait(c,id,cx,cy,r,lx,ly,spin+Tau*(t/periods[id]+.197*id),f.fixed||f.reduce,weather);
      gleam(c,cx,cy,r,lx,ly,light,tint);

      if (active) {
        c.save();
        c.globalCompositeOperation='lighter';
        // Project narrow arcs onto the sunlit edge, with one longitude per
        // player and the strongest corona attached to the featured voice.
        for(const h of f.hits){
          if (h.age<0||h.age>1.3) continue;
          const weight=(h.id===id?1.18:.57)*h.velocity*Math.exp(-h.age*3.4);
          if(weight<.018) continue;
          const phi=Math.atan2(ly,lx)+sin(h.id*2.4+h.midi*.17)*1.28;
          const width=.06+h.age*.66;
          const radius=r*(1.008+h.age*.018);
          const light=PlanetArt.color(h.id);
          const px=cx+cos(phi)*radius,py=cy+sin(phi)*radius;
          glow(c,px,py,.19*r,light,Math.min(1,weight*.81));
          c.lineWidth=Math.max(.6,r*.004);c.lineCap='round';
          c.strokeStyle=light;
          c.globalAlpha=Math.min(.71,weight);
          c.beginPath();c.arc(cx,cy,radius,phi-width,phi+width);c.stroke();
          if (weight>.14) {
            const a=phi+(h.midi%2?width:-width);
            const sx=cx+cos(a)*radius,sy=cy+sin(a)*radius;
            glow(c,sx,sy,.064*r,light,min(.8,weight));
            streak(c,sx,sy,.21*r,1.28,'#fff6df',min(.89,weight));
          }
        }
        c.restore();
      }
      if (back&&back.z>0) pass(back);
      if (front.z>0) pass(front);
      // A restrained internal lens reflection lies on the optical axis.
      if (sx>0&&sx<w&&sy>0&&sy<h) {
        const dx=w*.5-sx,dy=h*.5-sy;
        c.globalCompositeOperation='lighter';
        for(const [a,d,b] of [[.33,.047,.07],[.48,.018,.12],[1.68,.083,.045],[1.81,.026,.13],[2.12,.14,.08]]) {
          glow(c,sx+dx*a,sy+dy*a,unit*d,a<1?'#ffbf90':'#6aaaff',b*(1-.83*blind));
        }
      }
      c.restore();
    }
    dispose() {
      if (this.bg) this.bg.width=this.bg.height=1;
      this.corona=null;
      this.key=null;
    }
  }
  root.OrbitaPortrait=Portrait;
})(window);
