/* Through the main belt. Only the smallest grains live on a sheet.
   Closer objects have individual orbits, spin axes and sunlight directions.
   Foreground bodies follow rays whose size and speed grow with 1 / depth. */
(function(root){
  'use strict';
  const {min,max,sin,cos,hypot,abs,PI}=Math;
  const {point,ellipse}=OrbitaTrajectory;
  const tau=PI*2;
  const unit=t=>min(1,max(0,t));
  const ease=t=>unit(t)**2*(3-2*unit(t));
  const rand=OrbitaSun.rng(9684);
  const fragments=Array.from({length:34},(_,i)=>({
    seed:i+2,a:(i*.618033988+.02)%1,r:1.75+rand()**3*5.31,
    track:1+.095*(rand()-.5),speed:.0043+rand()*.0025,z:(rand()-.5)*.064
  }));
  const sparks=Array.from({length:224},(_,i)=>{
    const a=rand()*tau,d=.4+.53*rand();
    return {start:rand(),speed:.038+rand()*.073,x:d*cos(a),y:d*sin(a),grade:rand(),light:i%5};
  });
  const tones=['#ffe9c9','#ffb96a','#dbecff','#9dccf5','#ecebff'];
  // px, py are fractions of the safe viewport. tau is the instant
  // when the body crosses its reference point on the edge of the frame.
  const passes=[
    {seed:5,tau:2.22,px:-.465,py:.38,r:.158},
    {seed:8,tau:7.92,px:.425,py:.485,r:.112},
    {seed:13,tau:12.48,px:.472,py:-.447,r:.138},
    {seed:15,tau:17.44,px:-.465,py:-.224,r:.119},
    {seed:4,tau:22.42,px:.475,py:.24,r:.185},
    {seed:6,tau:28.81,px:-.34,py:.49,r:.128},
    {seed:3,tau:32.05,px:.356,py:-.484,r:.081}
  ];
  function sheet(small,canvas) {
    canvas??=document.createElement('canvas');
    const size=canvas.width=canvas.height=small?704:1344;
    const c=canvas.getContext('2d'),R=size*.443;
    const rnd=OrbitaSun.rng(7341);
    c.translate(size*.5,size*.5);
    const g=c.createRadialGradient(0,0,R*.91,0,0,R*1.09);
    g.addColorStop(0,'#deb88b00');g.addColorStop(.28,'#b7967107');
    g.addColorStop(.5,'#c7b5b910');g.addColorStop(.78,'#f8d59e08');g.addColorStop(1,'#c7b5b900');
    c.strokeStyle=g;c.lineWidth=R*.18;
    c.beginPath();c.arc(0,0,R,0,tau);c.stroke();
    for(let i=0,n=small?2040:5060;i<n;i++){
      const a=rnd()*tau,x=cos(a),y=sin(a),f=(1+.3*y);
      const lane=i%4,t=rnd()+rnd()+rnd()-1.5;
      const r=R*(1+(lane===0?-.036:lane===1?.036:0)+t*(lane?.032:.055));
      const clumps=.79+.27*sin(a*7)+.21*sin(a*19);
      const d=(.51+1.62*rnd()**5)*(small?1:1.29)*f;
      c.globalAlpha=unit((.2+.63*rnd())*clumps*f);
      c.fillStyle=tones[i%5];
      c.fillRect(x*r,y*r,d,2.1*d);
    }
    return canvas;
  }
  // A low pass above the night side of the observer's planet. Roll
  // the exposed cap about the sphere centre while the viewing angle
  // changes. The luminous edge, cities and clouds move together.
  function limb(c,s,time,energy=0) {
    if(!hemisphere?.naturalWidth||s.elevation>=.995)return;
    const {w,h,full,top,bottom,pan,pose}=s;
    const amount=unit((full/w-.56)*1.12);
    const rise=cos(.225*time-.26);
    const R=min(w*1.28,full*1.66)*(1.02+.14*rise);
    const tilt=.54-.285*amount+.073*sin(time*.24)-.057*pan.x;
    const spin=.24*sin(time*.21-.56)+.072*pan.x;
    const px=w*(.845-.226*amount)+pan.x*14;
    const dy=(.195+.13*amount)*(.21+.79*rise)+.038*pan.y;
    const py=h+bottom-(min(full,w*1.16)*dy);
    if(py-full>R)return;
    const x=px+R*sin(tilt),y=py+R*cos(tilt);
    c.save();
    c.globalAlpha=ease(1-s.elevation);
    c.translate(x,y);
    c.rotate(-tilt+spin);
    c.fillStyle='#030610';
    c.beginPath();c.arc(0,0,R-.5,0,tau);c.fill();
    c.scale(R/1550,R/1550);
    c.drawImage(hemisphere,-1344,-1678);
    const a=-.21-spin*.53;
    c.translate(1554*sin(a),-1554*cos(a));
    c.rotate(a);
    c.scale(1,.165);
    const glow=c.createRadialGradient(0,0,0,0,0,382);
    glow.addColorStop(0,'#e0fdffb8');glow.addColorStop(.24,'#81c9ff60');
    glow.addColorStop(.58,'#458ef627');glow.addColorStop(1,'#338bff00');
    c.globalCompositeOperation='lighter';
    c.globalAlpha*=.55+.45*energy;
    c.fillStyle=glow;c.fillRect(-382,-382,764,764);
    c.restore();
  }
  let hemisphere,loading;
  function ready() {
    if(!loading) {
      hemisphere=new Image();
      loading=new Promise(resolve=>{
        hemisphere.onload=hemisphere.onerror=()=>resolve();
        hemisphere.src='/* planet limb */';
      });
    }
    return loading;
  }
  class Debris {
    static ready=ready;
    limb(c,s,time,energy) {
      if(s.view.nebula)limb(c,s,time,energy);
    }
    constructor(){
      this.art=new OrbitaBelt();
    }
    layout(s) {
      if(s.view.nebula&&!hemisphere?.complete)ready().then(s.actions.invalidate);
      this.small=s.w<740&&!s.actions.renderSize;
      this.art.fast=OrbitaMiniatures.active(s);
      if(s.orbits.length<3||!s.view.nebula||this.dust&&this.small===this.dim)return;
      this.dim=this.small;
      this.dust=sheet(this.small,this.dust);
    }
    stream(c,s,time,detail=1) {
      const n=s.orbits.length;
      if(n<3||!this.dust)return;
      const i=Math.max(1,Math.floor(n*.72)),a=s.orbits[i-1],b=s.orbits[i];
      const o={x:a.x,y:a.y,rx:(a.rx+b.rx)*.5,ry:(a.ry+b.ry)*.5,
        slope:(a.slope+b.slope)*.5,k:(a.k+b.k)*.5};
      const e=ellipse(o),f=1/.443;
      c.save();
      c.transform(e.rx,-e.slope,0,e.ry,e.x,e.y);
      c.rotate(time*.013);
      c.globalAlpha=.87;
      c.drawImage(this.dust,-.5*f,-.5*f,f,f);
      c.restore();
      const count=Math.floor((this.small?13:fragments.length)*detail);
      const size=min(1.46,max(.73,s.scale));
      for(let j=0;j<count;j++){
        const d=fragments[j],phase=d.a+d.speed*time;
        const pt=point(o,phase),x=(pt.x-o.x)*d.track,y=(pt.y-o.y)*d.track+d.z*o.ry;
        const z=sin(tau*phase)*(1-s.elevation),r=d.r*size*(1+.36*z);
        const length=hypot(x,y);
        this.art.draw(c,{x:o.x+x,y:o.y+y,r,time,seed:d.seed,
          lx:-x/length,ly:-y/length,lz:-z*.52+.12,alpha:.82+z*.13});
      }
    }
    particles(c,s,time,detail) {
      const k=(1-s.elevation)*detail;
      if(k<.005)return;
      const {cx,cy,w,h,pan,pose}=s;
      const dim=min(w,h*1.5),size=.52+s.scale*.48;
      const count=Math.floor((this.small?85:sparks.length)*detail);
      c.save();
      c.globalCompositeOperation='lighter';
      for(let i=0;i<count;i++){
        const g=sparks[i];
        const u=(g.start+time*g.speed)%1;
        const depth=1/(1.32-u*1.22);
        const x=g.x*w*.225+(pan.x-pose.drift)*13;
        const y=g.y*h*.274+(pan.y+pose.rise)*8;
        const px=cx+x*depth,py=cy+y*depth;
        if(px<0||py<-s.top||px>w||py>h+s.bottom)continue;
        const glow=unit((hypot(px-cx,py-cy)-s.sunRadius*1.6)/(dim*.35));
        const radius=size*(.35+.37*g.grade)*(.6+depth*.46);
        c.globalAlpha=(.19+.57*g.grade)*glow*ease(u*8)*ease(11-11*u)*k;
        c.fillStyle=tones[g.light];
        if(depth<2.35)c.fillRect(px,py,radius,radius);
        else{
          const l=depth*depth*g.speed*.047;
          c.strokeStyle=tones[g.light];c.lineWidth=radius;c.lineCap='round';
          c.beginPath();c.moveTo(px,py);c.lineTo(px-l*x,py-l*y);c.stroke();
        }
      }
      c.restore();
    }
    encounter(c,s,time,detail) {
      if(s.elevation>.99||!detail)return;
      const {cx,cy,w,h,pan,pose}=s;
      const size=min(w*.96,h*1.19);
      for(const path of passes){
        const dt=((time-path.tau+30)%36+36)%36-30;
        if(dt< -6.2||dt>1.82)continue;
        const depth=1/(1-dt*.42);
        const dx=(w*path.px+(pan.x-pose.drift)*size*.063)*depth;
        const dy=(min(h,w*1.32)*path.py+(pan.y+pose.rise)*size*.045)*depth;
        const r=min(this.small?70:166,size*path.r*depth);
        const x=cx+dx,y=cy+dy;
        if(x< -r*1.5||x>w+r*1.5||y< -s.top-r*1.5||y>h+s.bottom+r*1.5)continue;
        const d=hypot(dx,dy),fade=ease((dt+6.2)/2.65)*ease((1.82-dt)*2.1);
        const alpha=fade*(1-s.elevation)*ease((depth-.226)*2.9);
        if(alpha<.012)continue;
        this.art.draw(c,{x,y,r,time,seed:path.seed,lx:-dx/d,ly:-dy/d,
          lz:-.78+.39*min(depth,1.52),alpha});
        const cut=1.38+depth*.11;
        for(let i=0;i<(this.small?2:5);i++){
          const a=path.seed+2.42*i+time*(.063-.016*i),scale=cut+i*.22;
          const vx=r*scale*cos(a),vy=r*scale*sin(a);
          this.art.draw(c,{x:x+vx,y:y+vy,r:r*(i===0?.146:i===1?.077:.047),time:time*1.5,seed:3+i+path.seed,
            lx:-dx/d,ly:-dy/d,lz:-.32,alpha});
        }
      }
    }
    dispose(){
      this.art.dispose();
      if(this.dust)this.dust.width=this.dust.height=1;
      this.dust=null;
    }
  }
  root.OrbitaDebris=Debris;
})(window);
