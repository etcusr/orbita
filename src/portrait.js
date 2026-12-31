/* One planet at arm’s length. The small moons orbit in tilted planes.
   Their distance along the viewing axis determines transit and occultation. */
(function(root){
  'use strict';
  const Tau=2*Math.PI;
  const {sin,cos,min,max,hypot}=Math;
  const periods=[73,58,61,82,49,123,45,-70];
  const colours=[11,4,0,2,7,9,10,1];
  function glow(c,x,y,r,tint,alpha) {
    if (alpha<=0) return;
    const g=c.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,tint);
    g.addColorStop(.24,tint+'77');
    g.addColorStop(.52,tint+'22');
    g.addColorStop(1,tint+'00');
    c.fillStyle=g;
    c.globalAlpha=alpha;
    c.fillRect(x-r,y-r,2*r,2*r);
    c.globalAlpha=1;
  }
  function sun(c,x,y,unit,light,t) {
    const radius=unit*(.011+.0013*light);
    c.save();
    c.globalCompositeOperation='lighter';
    glow(c,x,y,unit*.68,'#ffa158',.29+light*.1);
    glow(c,x,y,unit*.25,'#ffc586',.48);
    glow(c,x,y,radius*6,'#ffe9bd',.94);
    c.translate(x,y);
    for(let i=0;i<9;i++){
      const len=radius*(9-i*.55)*(i===0?2.45:1)*(.99+.11*sin(t*.4+i*173));
      const d=radius*(i===0?.34:.17);
      const gradient=c.createLinearGradient(-len,0,len,0);
      gradient.addColorStop(0,'#ffb67300');
      gradient.addColorStop(.5,i===0?'#ffeccfac':'#ffce9389');
      gradient.addColorStop(1,'#ffb67300');
      c.fillStyle=gradient;
      c.beginPath();
      c.moveTo(-len,0);c.lineTo(0,-d);c.lineTo(len,0);c.lineTo(0,d);c.fill();
      c.rotate(i===0?Math.PI/2:.87);
    }
    c.fillStyle='#fffcde';
    c.beginPath();c.arc(0,0,radius,0,Tau);c.fill();
    c.restore();
  }

  function moon(c,m,lx,ly,t) {
    const {x,y,z,kind,size}=m;
    // The primary eclipses a moon only on the far side of the light.
    if (!m.shadow) PlanetArt.draw(c,kind,x,y,size,lx,ly,t*.4+6*kind);
    else {
      c.fillStyle='#040615';
      c.beginPath();c.arc(x,y,size,0,Tau);c.fill();
    }
  }

  class Portrait {
    prepare(f,id) {
      const key=id+':'+Math.round(f.w)+':'+Math.round(f.h)+':'+f.dpr;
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
      const fog=colours[id];
      OrbitaNebula.draw(c,w,h,fog);
      c.fillStyle='#04081745';c.fillRect(0,0,w,h);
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
          c.fillRect(px-3*d,py,7*d,.45);
          c.fillRect(px,py-2*d,.48,5*d);
          glow(c,px,py,10*d,'#ebf3ff',a*.54);
        }
      }
      c.globalAlpha=1;
      const r=min(h*(ring?.304:.354),w*(ring?.196:.341))*zoom;
      const cx=w*(w>h?.55:.515)+unit*(.025*sin(t*.088)-x*.063);
      const cy=h*.494+unit*(.022*sin(t*.16+.8)+y*.055);
      const angle=(w<h?-.8:-.26)+y*1.19+.13*sin(t*.062);
      const lx=-cos(angle),ly=sin(angle);
      const gap=max(r*1.23,min(w*.354,h*.81));
      const sx=cx+lx*gap,sy=cy+ly*gap;
      const tint=PlanetArt.color(id);
      glow(c,cx,cy,r*1.86,tint,.27+energy*.22);
      glow(c,cx+lx*r*.92,cy+ly*r*.92,r*.92,tint,.34+light*.25);
      c.globalCompositeOperation='source-over';
      sun(c,sx,sy,unit,light,t);
      const moons=[];
      for(let j=0;j<(ring||id===2?2:1);j++){
        const ratio=(ring?2.49:1.55)+j*.66;
        const inclination=ring?-.39:sin(id*73.57+3.8)*.49;
        const phase=(j?2.6:.31+id*.058)+Tau*t/((ring?39:28)+id*2.15+j*19);
        const horizontal=cos(phase)*ratio;
        const rise=.25+j*.09;
        const vertical=sin(phase)*rise*ratio;
        const depth=sin(phase)*Math.sqrt(1-rise*rise)*ratio;
        const dx=horizontal*cos(inclination)-vertical*sin(inclination);
        const dy=horizontal*sin(inclination)+vertical*cos(inclination);
        const lz=.36+.2*ly;
        const along=(lx*dx+ly*dy)*Math.sqrt(1-lz*lz)+lz*depth;
        const shadow=along<0&&ratio*ratio-along*along<.93;
        const size=r*(j?.064:id===3?.128:ring?.088:.104)*(1+.12*depth);
        moons.push({x:cx+dx*r,y:cy+dy*r,z:depth,size,shadow,kind:[0,5,7][(j+id)%3]});
      }
      moons.sort((a,b)=>a.z-b.z);
      for(const m of moons) if (m.z<=0) moon(c,m,lx,ly,t);
      PlanetArt.portrait(c,id,cx,cy,r,lx,ly,spin+Tau*(t/periods[id]+.197*id),f.fixed);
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
        }
        c.restore();
      }
      for(const m of moons) if (m.z>0) moon(c,m,lx,ly,t);
      // A restrained internal lens reflection lies on the optical axis.
      if (sx>0&&sx<w&&sy>0&&sy<h) {
        const dx=w*.5-sx,dy=h*.5-sy;
        c.globalCompositeOperation='lighter';
        for(const [a,d,b] of [[.33,.047,.07],[.48,.018,.12],[1.68,.083,.045],[1.81,.026,.13],[2.12,.14,.08]]) {
          glow(c,sx+dx*a,sy+dy*a,unit*d,a<1?'#ffbf90':'#6aaaff',b);
        }
      }
      c.restore();
    }
    dispose() {
      if (this.bg) this.bg.width=this.bg.height=1;
      this.key=null;
    }
  }
  root.OrbitaPortrait=Portrait;
})(window);
