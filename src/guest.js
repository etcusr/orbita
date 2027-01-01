/* A short-period visitor. The image is a function of its flight clock.
   The narrow plasma stream follows the wind. Slower grains spread into
   a curved fan, then keep travelling when the nucleus is caught. */
(function(root) {
  'use strict';
  const {sin,cos,abs,min,max,sqrt,round,hypot}=Math;
  const tau=Math.PI*2;
  const unit=t=>min(1,max(0,t));
  const ease=t=>{t=unit(t);return t*t*(3-2*t);};
  function random(seed) {
    return ()=>{
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      return seed/4294967296;
    };
  }
  function bitmap(w,h) {
    if(typeof document==='undefined')return new OffscreenCanvas(w,h);
    const c=document.createElement('canvas');
    c.width=w;c.height=h;
    return c;
  }

  // A Gaussian cross section integrated along each sightline.
  const bell=Float32Array.from({length:2048},(_,i)=>Math.exp(-i*i/(2*448*448)));
  const g=x=>abs(x)<4.57?bell[abs(x)*448|0]:0;
  let wind;
  function plasma() {
    if(wind)return wind;
    const rnd=random(16459);
    const table=new Float32Array(256*64);
    for(let i=0;i<table.length;i++)table[i]=.28*(2*rnd()-1);
    // Interpolate vertically at control points, then run across each cell.
    // The easing weights are shared by every row in the octave.
    for(let size=2,weight=.28*1.11;size<=16;size*=2,weight*=1.11){
      const w=256/size,h=64/size;
      const cells=new Float32Array(w*h),slope=new Float32Array(size);
      for(let i=0;i<cells.length;i++)cells[i]=2*rnd()-1;
      for(let i=0;i<size;i++)slope[i]=ease(i/size);
      for(let j=0,p=0;j<64;j++){
        const a=(j/size|0)*w,b=(a+w)%(w*h),v=slope[j&(size-1)];
        let left=cells[a]+v*(cells[b]-cells[a]);
        for(let i=0;i<w;i++){
          const x=(i+1)&(w-1),right=cells[a+x]+v*(cells[b+x]-cells[a+x]);
          const base=weight*left,delta=weight*(right-left);
          for(let k=0;k<size;k++)table[p++]+=base+delta*slope[k];
          left=right;
        }
      }
    }
    return wind=table;
  }
  function cloud(d,width,height) {
    const canvas=bitmap(width,height);
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    const frame=ctx.createImageData(width,canvas.height);
    return {canvas,ctx,frame,d,index:-1,phase:0};
  }
  function atmosphere(d,axis,lead,width,h,p,noise,t,phase) {
    const flow=t*.82+phase,spin=phase*18,run=width-lead;
    p.fill(0);
    for(let i=0;i<width;i++){
      const x=(i+.5-lead)/run,u=max(0,x);
      const front=x<0?g(42*x):1;
      const strength=front*(1-.5*g(u*12));
      if(strength<.002)continue;
      // The rays move at different speeds, shearing and then reconnecting.
      const wave=sin(14*u-flow*2.35),fold=sin(34*u-flow*4.77);
      const psi=sin(7*u-flow*1.52),ember=sin(18*u-flow*2.18);
      const ionY=axis-.5+d*u*(-.115+.016*wave+.004*fold+.012*u);
      const dustY=axis-.5+d*u*(.041+.229*u+.019*psi+.005*ember);
      const ion=d*(.012+u*(.038+.006*wave));
      const dust=d*(.016+u*(.087+.007*ember));
      const invA=1/ion,invB=1/dust;
      const beam=strength*(1-ease((u-.56)/.44))*(.21+1/(1+4.4*u));
      const fan=strength*(1-ease((u-.32)/.54))*(.23+1/(1+6*u));
      const a=.32*wave+.33*sin(8*u-1.69*flow),b=.38*fold-.21*wave;
      const lane1=.31+.32*psi,lane2=-.56+.16*ember;
      // Advect a repeating field independently through each stream.
      const windX=u*84-flow*24+spin;
      const gasX=u*99-flow*15-spin;
      const f=windX-Math.floor(windX),v=gasX-Math.floor(gasX);
      const k=Math.floor(windX)&255,l=Math.floor(gasX)&255;
      const from=max(0,Math.floor(min(ionY-ion*3.24,dustY-dust*3.05)));
      const to=min(h,Math.ceil(max(ionY+ion*2.83,fan>.001?dustY+dust*3.05:0)));
      for(let j=from,z=(j*width+i)*4;j<to;j++,z+=4*width){
        const y=(j-ionY)*invA,q=(j-dustY)*invB;
        let violet=0,blue=0,gold=0,pearl=0;
        if(y> -3.24&&y<2.83&&beam>.001){
          const yl=y*12.3+66,yp=yl|0,w=yl-yp;
          const n=(yp&63)<<8,m=(n+256)&16383,r=(k+1)&255;
          const grain=(noise[n+k]*(1-f)+noise[n+r]*f)*(1-w)+(noise[m+k]*(1-f)+noise[m+r]*f)*w;
          const mid=y+.24*grain;
          const veil=g(y*.83);
          const jet=g((mid-a)*5.89)+.84*g((mid+b)*8.7)+.42*g((mid-.57)*6.91);
          blue=beam*(.49*g(mid*1.65)+.68*jet+.13*veil)*(.94+.31*grain);
          violet=beam*(.6*g((y+.49)*1.17)+.18*veil);
        }
        if(abs(q)<3.05&&fan>.001){
          const yl=q*11.7+49,yp=yl|0,w=yl-yp;
          const n=(yp&63)<<8,m=(n+256)&16383,r=(l+1)&255;
          const grain=(noise[n+l]*(1-v)+noise[n+r]*v)*(1-w)+(noise[m+l]*(1-v)+noise[m+r]*v)*w;
          const drift=q+.16*grain;
          const ribbon=.48*g((drift-lane1)*4.35)+.67*g((drift-lane2)*4.58);
          gold=fan*(.66*g(q*1.04)+.26*g(q*1.86)+.47*ribbon)*(.96+.46*grain);
          pearl=fan*(.27*g((drift+.4)*1.63)+.18*ribbon);
        }
        const red=blue*53+violet*54+gold*251+pearl*125;
        const green=blue*194+violet*79+gold*158+pearl*175;
        const ice=blue*237+violet*207+gold*83+pearl*217;
        const alpha=min(255,max(red,green,ice));
        if(alpha<.72)continue;
        // Correctly premultiplied luminosity even on a transparent layer.
        const gain=255/alpha;
        p[z]=red*gain;p[z+1]=green*gain;p[z+2]=ice*gain;p[z+3]=alpha;
      }
    }
  }

  // Advecting the gas is the costly part. Interpolate two samples of
  // its radiance, never its position. The head, grains, motion of the
  // camera and note timings are evaluated at every displayed frame.
  function tail(c,frames,d,t,phase,hit,age,length,alpha) {
    const rate=20,clock=t*rate,index=Math.floor(clock),f=clock-index;
    // Resolve more samples across the fine filaments than along them.
    const run=round(d*.52),lead=round(.08*run),axis=round(.21*d);
    const w=run+lead,h=round(.57*d),stretch=length/run,scale=length/d;
    let mask;
    if(hit&&age>0){
      // Dissipation is independent of the wind. Even when the caller
      // freezes the flight clock on contact, reuse both cached samples.
      const sheet=frames.sheet??=bitmap(1,1);
      if(sheet.width!==w||sheet.height!==h){sheet.width=w;sheet.height=h;}
      mask=sheet.getContext('2d',{willReadFrequently:true});
      mask.clearRect(0,0,w,h);
      mask.globalCompositeOperation='lighter';
    }
    for(let i=0;i<2;i++){
      const opacity=alpha*(i?f:1-f);
      if(opacity<.001)continue;
      const n=index+i,slot=n&1;
      if(frames[slot]?.d!==d)frames[slot]=cloud(d,w,h);
      const b=frames[slot];
      if(b.index!==n||b.phase!==phase){
        atmosphere(d,axis,lead,w,h,b.frame.data,plasma(),n/rate,phase);
        b.ctx.putImageData(b.frame,0,0);
        b.index=n;b.phase=phase;
      }
      if(mask) {
        mask.globalAlpha=opacity;
        mask.drawImage(b.canvas,0,0);
      } else {
        c.globalAlpha=opacity;
        c.drawImage(b.canvas,-lead*stretch,-axis*scale,w*stretch,h*scale);
      }
    }
    if(mask){
      const x=lead+ease(age/.77)*run;
      const a=mask.createLinearGradient(x-run*.23,0,x,0);
      a.addColorStop(0,'#0000');a.addColorStop(.24,'#0002');
      a.addColorStop(.76,'#000d');a.addColorStop(1,'#000f');
      mask.globalCompositeOperation='destination-in';
      mask.globalAlpha=1;mask.fillStyle=a;
      mask.fillRect(0,0,w,h);
      c.globalAlpha=1;
      c.drawImage(mask.canvas,-lead*stretch,-axis*scale,w*stretch,h*scale);
    }
  }

  // The head is small but has a resolved leading edge, a cyan coma and
  // a white-hot nucleus extending back into the dust stream.
  function coma() {
    const d=144,canvas=bitmap(d,d);
    const c=canvas.getContext('2d',{willReadFrequently:true});
    const scale=2.1,mid=d/2;
    c.translate(mid,mid);c.scale(scale,scale);
    c.globalCompositeOperation='lighter';
    function halo(x,sx,sy,rgb,power){
      c.save();
      c.translate(x,0);
      c.scale(sx,sy);
      const g=c.createRadialGradient(0,0,0,0,0,4.6);
      for(let i=0;i<=24;i++)g.addColorStop(i/24,'rgba('+rgb+','+Math.min(1,power*Math.exp(-.5*(i*4.6/24)**2))+')');
      c.fillStyle=g;
      c.fillRect(-4.6,-4.6,9.2,9.2);
      c.restore();
    }
    halo(0,12.82,12.82,'51,255,243',.206);
    halo(0,8.55,8.55,'51,255,243',.311);
    halo(0,3.125,3.125,'255,233,171',1.06);
    halo(3.75,5.51,2.94,'255,233,171',.553);
    // A parabolic bow shell, offset from the photosphere. Each row moves
    // the same spectral profile along its leading edge.
    const line=c.createLinearGradient(-8,0,16,0);
    for(let i=0;i<=48;i++){
      const s=i*.5-8,arc=g(s*.53),lit=g((s-4)*.37);
      const peak=121*arc+58*lit;
      const red=(34*arc+14*lit)*255/(peak||1),green=(84*arc+66*lit)*255/(peak||1);
      line.addColorStop(i/48,'rgba('+red+','+green+',255,'+peak/255+')');
    }
    c.fillStyle=line;
    for(let j=0;j<d;j++){
      const y=(j+.5-mid)/scale,x=.058*y*y-10.2;
      if(x>=17)continue;
      c.globalAlpha=g(y*.074)*(1-ease((x+8.8)/24));
      c.setTransform(scale,0,0,1,mid+x*scale,j);
      c.fillRect(-8,0,24,1);
    }
    return canvas;
  }
  const hues=['#57bfff','#ffb467','#88ffe7','#fff2c8'];
  function point(index) {
    const canvas=bitmap(96,96),c=canvas.getContext('2d',{willReadFrequently:true});
    const ink=hues[index],stops=[[0,'ff'],[.11,'cc'],[.21,'7a'],[.42,'34'],[.74,'0a'],[1,'00']];
    const gradient=c.createRadialGradient(48,48,0,48,48,48);
    for(const [x,a] of stops)gradient.addColorStop(x,ink+a);
    c.fillStyle=gradient;c.fillRect(0,0,96,96);
    return canvas;
  }
  function light(c,image,x,y,size,alpha){
    if(alpha<.003)return;
    c.globalAlpha=unit(alpha);
    c.drawImage(image,x-size,y-size,size*2,size*2);
  }
  function glint(c,star,x,y,r,alpha,aspect=1) {
    if(alpha<.01||r<.2)return;
    light(c,star,x,y,r*1.81,alpha*.67);
    light(c,star,x,y,r*.79,alpha*.93);
    c.globalAlpha=unit(alpha*.74);
    c.drawImage(star,x-r*1.43*aspect,y-r*.084,r*2.86*aspect,r*.168);
    c.drawImage(star,x-r*.081,y-r,r*.162,r*2);
    light(c,star,x,y,max(.96,r*.32),alpha);
  }
  function grains(seed) {
    const rnd=random(seed^0x2506ca7d);
    return Array.from({length:52},(_,i)=>({
      u:rnd(),s:.22+rnd()*.27,phase:tau*rnd(),speed:1.9+rnd()*3.5,
      spread:rnd()+rnd()+rnd()-1.5,power:.34+.66*rnd(),
      size:.52+1.10*rnd()**3,ice:i%4===0
    }));
  }
  function motes(c,dust,halos,length,size,t,phase,alpha,detail,peel) {
    const count=Math.floor(13+detail*39);
    for(let i=0;i<count;i++){
      const b=dust[i];
      const u=(b.u+t*b.s)%1;
      const travel=u*(.62+.36*u);
      const flow=travel*(b.ice?.99:.86);
      const side=b.ice?-.115+.016*sin(flow*14-t*1.93-phase*2.35):.041+.229*flow;
      const twist=sin(b.phase+u*5.1);
      const offset=b.spread*(b.ice?.068:.17)+twist*.025;
      const x=length*flow,y=x*(side+offset)+size*2*b.spread;
      const k=sin(b.speed*t+b.phase);
      const a=alpha*b.power*ease(u*8.7)*(1-ease((u-.48)*1.93))*(.61+.56*k*k)*
        (peel?ease((u-peel*.77+.16)*6):1);
      if(a<.055)continue;
      const r=size*b.size;
      if(i%11===2)glint(c,halos[b.ice?0:1],x,y,r*3.3,a);
      else {
        light(c,halos[b.ice?0:1],x,y,r*3.1,a*.80);
        c.globalAlpha=unit(a*1.42);
        const dx=r*(1.9+.15*b.speed),dy=r*1.25;
        c.drawImage(halos[3],x-dx,y-dy,2*dx,2*dy);
      }
    }
  }

  // Each route starts at the catching finger and has a distinct silhouette.
  const shapes=[
    [[0,0],[.23,-.27],[.68,-.08],[1,-.38]],
    [[0,0],[.23,.26],[.46,-.13],[.74,.19],[1,-.32]],
    [[0,0],[.28,-.29],[.5,-.1],[.72,-.44],[1,-.16],[.73,.19]],
    [[0,0],[.25,.04],[.44,-.21],[.69,-.09],[1,-.32],[.92,.17],[.63,.32]],
    [[0,0],[.22,-.28],[.49,-.13],[.74,-.45],[1,-.19],[.89,.16],[.64,.35],[.37,.19]]
  ];
  function constellation(w,h,x,y,angle,size,seed,n) {
    const rng=random(seed^14813);
    // Perturb radial distance more than angle. Even the widest figure
    // fits in a corner for any choice of seed and heading.
    const shape=shapes[n-4].map(([x,y])=>{
      const r=.93+.14*rng(),v=.044*(rng()-.5);
      return [x*r-y*v,y*r+x*v];
    });
    const pad=min(22*size,.085*min(w,h));
    const left=min(pad,x),top=min(pad,y),right=max(w-pad,x),bottom=max(h-pad,y);
    const span=min((118+7.5*n)*size,w*.45,h*.41);
    const offset=.19*sin(seed*.012+1.4);
    let best=-Infinity,tx=1,ty=0,spanX=span,flip=1;
    // Keep an asterism near an edge inside the field, without clamping
    // individual stars or distorting the shape.
    for(let i=0;i<64;i++){
      const theta=angle+offset+tau*i/64;
      const a=cos(theta),b=sin(theta);
      for(const f of [-1,1]){
        let reach=span;
        for(const [u,v] of shape){
          const dx=a*u-b*v*f,dy=b*u+a*v*f;
          if(dx>0)reach=min(reach,(right-x)/dx);
          if(dx<0)reach=min(reach,(left-x)/dx);
          if(dy>0)reach=min(reach,(bottom-y)/dy);
          if(dy<0)reach=min(reach,(top-y)/dy);
        }
        const score=reach/span+.185*cos(theta-angle)+.084*f*cos(seed*.75);
        if(score>best){
          best=score;tx=a;ty=b;spanX=max(span*.31,reach);flip=f;
        }
      }
    }
    return shape.map(([u,v])=>[(tx*u-ty*v*flip)*spanX,(ty*u+tx*v*flip)*spanX]);
  }
  function thread(c,a,b,width,hue,alpha){
    const dx=b[0]-a[0],dy=b[1]-a[1];
    const span=hypot(dx,dy);
    if(span<.2||alpha<.004)return;
    c.save();
    c.translate(a[0],a[1]);c.rotate(Math.atan2(dy,dx));
    c.globalAlpha=unit(alpha*.17);
    c.fillStyle=hues[hue];
    c.fillRect(0,-width*1.7,span,width*3.4);
    c.globalAlpha=unit(alpha);
    c.fillStyle=hue===1?'#ffe5bc':'#bdeeff';
    c.fillRect(0,-width*.5,span,width);
    c.restore();
  }
  const notes=[0,.17,.36,.57,.79,1.08];
  function sing(c,stars,t,beats,halos,grain,size,alpha){
    const last=beats[stars.length-1];
    const chorus=g((t-last)/.14);
    for(let i=1;i<stars.length;i++){
      const from=stars[i-1],to=stars[i],start=i===1?0:beats[i-1];
      if(t<start)break;
      const z=unit((t-start)/max(.015,beats[i]-start));
      const k=ease(z);
      const tip=[from[0]+k*(to[0]-from[0]),from[1]+k*(to[1]-from[1])];
      const tail=g((t-beats[i])/.21);
      const a=alpha*(.48+.38*tail+.16*chorus);
      thread(c,from,tip,max(.67,.81*size),i%3?0:1,a);
      if(z<1)glint(c,halos[2],tip[0],tip[1],size*(4+2*sin(z*Math.PI)),a);
    }
    if(stars.length>=6&&t>last){
      const z=ease((t-last)/.155),a=stars.at(-1),b=stars[stars.length===6?2:3];
      thread(c,a,[a[0]+z*(b[0]-a[0]),a[1]+z*(b[1]-a[1])],.66*size,0,.37*alpha);
    }
    for(let i=0;i<stars.length;i++){
      const age=t-beats[i];
      if(age<0)break;
      const [x,y]=stars[i],b=grain[i],hue=i%3===0?1:i%3===1?0:2;
      const hit=g((age-.029)/.097);
      const twinkle=.82+.17*sin(age*7+b.phase);
      const r=size*(7.2+1.5*b.size+hit*7+chorus*3);
      light(c,halos[hue],x,y,r*2.43,alpha*(.16+.33*hit));
      glint(c,halos[hue],x,y,r,alpha*twinkle,1+.84*hit);
      for(let j=0;j<4;j++){
        const k=grain[i*4+j+8],s=age*k.speed;
        if(s>2.87)continue;
        const dist=size*(1+13.2*s*(.42+.4*k.size));
        const dx=dist*cos(k.phase),dy=dist*sin(k.phase)+s*size;
        const power=alpha*k.power*(1-ease((s-.42)/2.45));
        glint(c,halos[hue],x+dx,y+dy,1.85*k.size*size,power*.71);
      }
    }
  }

  root.OrbitaGuest=class {
    draw(c,f) {
      const {x,y,w,h,time=0,life=10,caught=null,vx=0,vy=0,reduce=false}=f;
      if(!(w>0&&h>0)||time<0)return;
      const hit=caught!=null&&caught>=0;
      const beats=f.beats?.length>=4?f.beats:notes;
      const n=min(beats.length,8);
      const end=beats[n-1]+.8;
      if(hit?caught>=end:time>=life)return;
      const seed=f.seed>>>0;
      const size=max(.72,min(1.63,.46+.00072*min(w,h)+.000349*max(w,h)));
      const base=c.globalAlpha;
      const halos=this.halos??=hues.map((_,i)=>point(i));
      c.save();
      c.globalCompositeOperation='lighter';
      c.imageSmoothingEnabled=true;
      c.translate(x,y);
      if(reduce){
        if(hit) {
          const stars=constellation(w,h,x,y,Math.PI,size,seed,n);
          sing(c,stars,beats[n-1]+.16,beats,halos,grains(seed),size,base);
        } else {
          light(c,halos[2],0,0,36*size,base*.69);
          glint(c,halos[3],0,0,21*size,base,1.47);
        }
        c.restore();
        return;
      }
      const detail=unit(f.detail??1);
      const speed=hypot(vx,vy),angle=speed>.001?Math.atan2(-vy,-vx):Math.PI;
      const span=1/hypot(cos(angle)/w,sin(angle)/h);
      const length=min(.55*span,348,max(128*size,160*size+(speed-40)*.37));
      const phase=(Math.imul(seed,2654435761)>>>0)*tau/4294967296;
      if(this.seed!==seed){this.seed=seed;this.dust=grains(seed);this.stars=null;}
      const t=max(time,0);
      const age=hit?caught:0;
      const visibility=base*(hit?1-ease((age-end+.66)/.66):1-ease((t-life+.55)/.55));
      const drift=ease(age/.77);
      const depth=visibility*(1-ease((age-.07)/.72));
      if(depth>.004) {
        const d=detail<.65?108:max(w,h)>910?170:142;
        c.save();
        c.rotate(angle);
        if(seed&1)c.scale(1,-1);
        c.translate(drift*length*.089,0);
        tail(c,this.flow??=[],d,t,phase,hit,age,length,depth);
        motes(c,this.dust,halos,length,size,t,phase,depth,detail,drift);
        c.restore();
      }
      const swell=g((age-.092)/.084)*(hit?1:0);
      const head=visibility*(1-ease(age/.37));
      if(head>.006){
        const pulse=1+.031*sin(t*5.12+phase)+.014*sin(t*13.4);
        const r=size*(pulse+.32*swell);
        light(c,halos[0],0,0,r*54,head*.31);
        light(c,halos[2],0,0,r*72,head*(.108+.29*swell));
        c.save();c.rotate(angle);
        light(c,this.coma??=coma(),0,0,r*34.2857,head);
        c.restore();
        glint(c,halos[3],0,0,r*(15+8*swell),head*.48,2.44);
      }
      if(hit) {
        const key=[w,h,x,y,angle,n].join('/');
        if(this.key!==key||!this.stars){
          this.key=key;
          this.stars=constellation(w,h,x,y,angle,size,seed,n);
        }
        sing(c,this.stars,age,beats,halos,this.dust,size,visibility);
      }
      c.restore();
    }
    dispose(){
      for(const image of [...(this.halos||[]),this.coma,this.flow?.sheet,this.flow?.[0]?.canvas,this.flow?.[1]?.canvas]){
        if(image)image.width=image.height=1;
      }
      this.halos=this.coma=this.flow=this.dust=this.stars=null;
      this.seed=undefined;
    }
  };
})(globalThis);
