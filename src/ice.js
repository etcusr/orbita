/* A magnetic curtain over the fjord. Every frame is a projection of the
   same seeded sky and a flight path evaluated at the score clock. */
window.OrbitaIceLight = function OrbitaIceLight() {
  'use strict';
  const {min,max,sin,cos,floor,ceil,round,exp,abs,sqrt,PI}=Math;
  const tau=2*PI;
  const clamp=x=>x<0?0:x>1?1:x;
  const ease=x=>x*x*(3-2*x);
  const ramp=(a,b,x)=>ease(clamp((x-a)/(b-a)));
  const mix=(a,b,k)=>a+(b-a)*k;
  const seeded=n=>()=>((n=(Math.imul(1664525,n)+1013904223)>>>0)/4294967296);
  const rnd=seeded(717723);
  const grain=Float32Array.from({length:4096},()=>rnd()*2-1);
  function noise(x) {
    const i=floor(x);
    return mix(grain[i&4095],grain[(i+1)&4095],ease(x-i));
  }
  function layer(w,h,opaque=false) {
    const c=typeof document==='undefined'?new OffscreenCanvas(1,1):document.createElement('canvas');
    c.width=max(1,round(w));c.height=max(1,round(h));
    return c.getContext('2d',{alpha:!opaque});
  }
  function drop(ctx) {
    if(ctx)ctx.canvas.width=ctx.canvas.height=1;
  }
  function stops(g,a) {
    for(let i=0;i<a.length;i+=2)g.addColorStop(a[i],a[i+1]);
    return g;
  }
  function flare(c,x,y,rx,ry,color,power) {
    c.save();
    c.translate(x,y);
    c.scale(rx,ry);
    c.globalAlpha=power;
    c.fillStyle=stops(c.createRadialGradient(0,0,0,0,0,1),
      [0,color,.24,color+'92',.63,color+'28',1,color+'00']);
    c.fillRect(-1,-1,2,2);
    c.restore();
  }

  // A star field slightly wider than the camera. The distant stars stay
  // put while the nearer curtains unfurl and the banks move past.
  function heavens(w,h) {
    const W=round(w*1.23),H=round(h*1.18),sky=layer(W,H,true);
    const rand=seeded(457426),wink=[];
    sky.fillStyle=stops(sky.createLinearGradient(0,0,0,H),[
      0,'#000212',.22,'#020922',.49,'#061935',.69,'#12304d',
      .81,'#264e69',.914,'#5e829e',1,'#7898ab']);
    sky.fillRect(0,0,W,H);
    sky.globalCompositeOperation='lighter';
    flare(sky,W*.61,H*.89,W*.61,H*.43,'#5fa8b3',.24);
    flare(sky,W*.26,H*.32,W*.33,H*.56,'#493393',.15);
    flare(sky,W*.84,H*.30,W*.33,H*.46,'#22578c',.11);
    const n=floor(W*H*.0031);
    const colors=['#c5e0ff','#ffe4ca','#d6e5ff','#bde3ff','#edfaff'];
    for(let i=0;i<n;i++) {
      const x=rand()*W,y=rand()*H;
      const v=y/H,fade=ramp(.96,.43,v);
      if(fade<=0)continue;
      const p=rand(),k=p**22,r=.45+.92*p+.91*k;
      const col=colors[i%colors.length];
      sky.globalAlpha=fade*(.085+.49*p*p+.31*k);
      sky.fillStyle=col;
      sky.fillRect(x,y,r*.72,r*.78);
      if(k<.76)continue;
      const a=rand()**3,size=2+5*a;
      sky.globalAlpha=.43*fade;
      sky.fillRect(x+.37*r-.45,y-size*.5,.69,size);
      sky.fillRect(x-size*.52,y+.39*r-.41,size*.98,.62);
      sky.globalAlpha=.68*fade;
      sky.fillRect(x,y,r*.68,r*.66);
      flare(sky,x+.5,y+.5,size*1.83,size*1.83,col,.08+.26*a);
      if(a>.24)wink.push({u:x/W,v:y/H,r:size,p:i*3.47});
    }
    return {sky,wink};
  }

  // A seamless atlas along the geomagnetic field. The short lower green
  // emission and the taller violet rays have different fine structure.
  // This is the only pixel pass, performed once when the first sky opens.
  const length=1024,atlasHeight=192;
  function rays() {
    const c=layer(length+128,atlasHeight,true);
    const W=c.canvas.width,H=atlasHeight;
    const image=c.createImageData(W,H),pix=image.data;
    const rand=seeded(620773);
    const periodic=(u,n,seed)=>{
      const x=u*n,i=floor(x);
      return mix(grain[(i+seed)&4095],grain[((i+1)%n+seed)&4095],ease(x-i));
    };
    // Sample the altitude falloffs once. Adjacent columns differ in
    // height, energy and colour, but share the same emission spectrum.
    const falloff=new Float32Array(4096*5);
    for(let i=0;i<4096;i++) {
      const h=(i-512)/2048,t=max(0,h),j=i*5;
      falloff[j]=ramp(-.047,.042,h)*exp(-t*9.41);
      falloff[j+1]=ramp(-.022,.009,h)*exp(-t*29);
      falloff[j+2]=ramp(-.066,.12,h)*exp(-t*4.45);
      falloff[j+3]=ramp(.112,.39,h)*exp(-t*2.24);
      falloff[j+4]=exp(-abs(h-.077)*7.1);
    }
    const fade=new Float32Array(H),glow=new Float32Array(H);
    for(let y=0;y<H;y++){
      const d=(H-y-.5)/H;
      fade[y]=ramp(.99,.52,d);
      glow[y]=ramp(0,.05,d);
    }
    for(let x=0;x<length;x++) {
      const u=x/length;
      const slow=periodic(u,11,101),eddy=periodic(u,26,761),ripple=periodic(u,81,556);
      const streak=periodic(u,253,211),fine=periodic(u,561,1703);
      const rare=rand()**6;
      const curtain=.8+.26*slow+.18*eddy+.13*ripple;
      const light=max(.18,.87+streak*.20+fine*.25+.39*rare);
      const tower=max(.27,.76+.21*ripple+.157*streak+.147*fine+.32*rare);
      const foot=.084+.016*eddy+.010*ripple+.003*streak;
      const purple=.79+.47*periodic(u,7,3456)+.19*streak+.3*rare;
      const blue=.52+.53*periodic(u,5,832);
      const hot=curtain*(.47+.53*light),stem=curtain*light;
      const step=2048/(H*tower);
      let h=512.5+(1-.5/H-foot)*2048/tower;
      for(let y=0;y<H;y++,h-=step) {
        const j=min(4095,max(0,floor(h)))*5;
        const footlight=falloff[j],edge=falloff[j+1],body=falloff[j+2];
        const crest=falloff[j+3]*purple*fade[y];
        const base=curtain*falloff[j+4]*glow[y];
        const n=(y*W+x)*4;
        pix[n]=hot*(29*footlight+52*edge)+stem*(171*crest+6*body)+base*3;
        pix[n+1]=hot*(172*footlight+71*edge)+stem*(128*body+13*crest)+base*31;
        pix[n+2]=hot*(88*footlight+21*edge)+stem*((95+32*blue)*body+192*crest)+base*18;
        pix[n+3]=255;
      }
    }
    for(let y=0;y<H;y++)pix.copyWithin((y*W+length)*4,y*W*4,(y*W+128)*4);
    c.putImageData(image,0,0);
    return c;
  }
  // Project a bank of wind-folded sheets. Their lower rims are fixed in
  // the world. The flight brings each rim up from the horizon, overhead
  // and out of view. Adjacent spans share an edge.
  const pulses=new Float32Array(96);
  function music(f) {
    pulses.fill(0);
    if(f.reduce||f.mode==='off')return;
    const pulse=(x,r,a)=>{
      const n=pulses.length-1,lo=max(0,floor((x-r)*n)),hi=min(n,ceil((x+r)*n));
      for(let i=lo;i<=hi;i++) {
        const d=(i/n-x)/r;
        pulses[i]+=a*max(0,1-d*d)**3;
      }
    };
    for(let id=0;id<8;id++) {
      const a=(f.energy?.[id]||0)*.47+(f.focus===id?.28:0);
      if(a>.002)pulse((id+.5)*.125,.133,a);
    }
    for(const k of f.hits||[]) {
      const a=k.velocity*(k.live?1.8:k.voice===15?.32:.83)*exp(-k.age*1.77);
      if(a<.018)continue;
      const x=(k.id+.5)*.125+.042*sin(k.midi*.7+k.age*1.8);
      pulse(x,.05+k.age*.09,a);
    }
  }
  function curtain(v,id,t,p) {
    const {lamp:c,cloth,arc,apex,zoom,vanish,quality}=v;
    const {width:W,height:H}=c.canvas;
    const seed=id*2.446;
    const drift=.61*sin(t*.211+seed)+.26*sin(t*.305+seed*3);
    const wind=.47*sin(.28*t+seed*1.7);
    const loc=3.48-3.64*p;
    const count=round(58+quality*min(121,36+W*.04));
    const width=3.3,span=width/count;
    const base=length*(1.71+noise(id*3.53)*.21);
    const step=span*base;
    const cursor=72+id*251-t*(15+6*sin(seed));
    const bright=ramp(.02,.35,p)*ramp(1,.865,p)*(.27+.65*p);
    if(bright<.01)return;
    const invH=1/v.horizon;
    const offset=.117*sin(t*.126+seed);
    let px,py,activity;
    for(let i=0;i<=count;i++) {
      const u=(i/count-.5)*width;
      const g=u+offset+.017*sin(15*u+.099*t);
      const fold=8.6*g+.76*seed+drift;
      const curl=17*g+.491*seed+wind;
      const x=u*1.43+.125*sin(fold+1.86)+.032*sin(curl+.7)+.008*sin(31*g+seed+drift)+.003*sin(54*g+wind);
      const z=loc+.84*cos(5.71*g+1.13+seed*.82+wind)+.339*cos(11.6*g+.25+seed+drift)+.108*sin(curl+.71)+.038*cos(27*g+seed-drift);
      const inv=zoom/max(.26,z);
      const y=1-.547*inv*invH;
      const sx=vanish+x*inv;
      const mag=apex+(sx-apex)*(1-arc)/max(.4,1-arc*(1-y));
      const q=clamp(sx)*(pulses.length-1),index=min(pulses.length-2,floor(q));
      const hit=min(1.6,mix(pulses[index],pulses[index+1],q-index));
      const xx=W*mag,yy=H*(y+.012*hit);
      if(i&&max(yy,py)>-2&&max(xx,px)>0&&min(xx,px)<W&&abs(xx-px)>.12) {
        const excite=(hit+activity)*.5;
        const du=abs(xx-px)/max(.2,span*W*inv);
        const density=(.569+.395/(.97+du))*(.36+.64*ramp(.02,.58,du));
        const power=bright*density*(.87+.24*sin(14*g+seed+drift)+.125*cos(26*g+t*.31))*(1+.70*excite)*ramp(1.65,1.45,abs(u));
        const height=H*min(1.19,.233+.83*inv)*(1+.093*excite);
        const src=((cursor+(i-1)*step)%length+length)%length;
        c.setTransform(xx-px,yy-py,0,1,px,py);
        c.globalAlpha=clamp(power);
        const fraction=min(1,(max(yy,py)+2)/height+.098);
        c.drawImage(cloth.canvas,src,(1-fraction)*atlasHeight,step,fraction*atlasHeight,
          0,height*(.098-fraction),1,height*fraction);
      }
      px=xx;py=yy;activity=hit;
    }
  }
  function aurora(v,f,t) {
    const {lamp:c,skybox,apex,arc}=v;
    const {width:W,height:H}=c.canvas;
    c.setTransform(1,0,0,1,0,0);
    c.globalAlpha=1;
    c.globalCompositeOperation='source-over';
    c.fillStyle='#000';c.fillRect(0,0,W,H);
    c.globalCompositeOperation='lighter';
    music(f);
    const travel=t*.047+.633;
    const latest=floor(travel*3);
    for(let i=latest;i>=latest-2;i--)curtain(v,i,t,travel-i/3);
    // Two small copies spread the bright filaments into a soft halo.
    const haze=v.haze,bloom=v.bloom;
    haze.drawImage(c.canvas,0,0,haze.canvas.width,haze.canvas.height);
    bloom.drawImage(haze.canvas,0,0,bloom.canvas.width,bloom.canvas.height);
    c.setTransform(1,0,0,1,0,0);
    c.globalAlpha=.41;
    c.drawImage(haze.canvas,0,0,W,H);
    c.globalAlpha=.43;
    c.drawImage(bloom.canvas,0,0,W,H);
    const {width:w,height:h}=skybox.canvas;
    skybox.globalCompositeOperation='lighter';
    // The rays converge towards magnetic north. The source plane was
    // widened by exactly the same projection in curtain(), keeping the
    // lower rim and the peaks stable while the shafts fan out overhead.
    const rows=min(H,ceil(h*.59*(.34+.66*v.quality)));
    let last=0;
    for(let j=1;j<=rows;j++) {
      const y=round(h*j/rows),q=1+arc*.5*(y+last)/h/(1-arc);
      const x=w*apex*(1-q);
      skybox.drawImage(c.canvas,0,H*last/h,W,H*(y-last)/h,x,last,w*q,y-last);
      last=y;
    }
    skybox.globalCompositeOperation='source-over';
  }
  // Frosted plates, small pressure ridges and their dark undersides share
  // a single atlas. The waterline runs through the centre of each tile.
  let ice,swell,gleam;
  function pack() {
    const c=layer(800,288),rand=seeded(16748),grain=seeded(4711);
    function poly(points,color) {
      c.beginPath();c.moveTo(...points[0]);
      for(let i=1;i<points.length;i++)c.lineTo(...points[i]);
      c.closePath();c.fillStyle=color;c.fill();
    }
    function edge(a,b,color,size) {
      c.beginPath();c.moveTo(...a);c.lineTo(...b);
      c.lineWidth=size;c.strokeStyle=color;c.stroke();
    }
    for(let i=0;i<15;i++) {
      c.setTransform(1,0,0,1,(i%5)*160+80,floor(i/5)*96+48);
      flare(c,0,7,78,10,'#010817',.86);
      const n=10+2*(i%3),top=[],flooring=[];
      const thickness=4+rand()*12;
      const peak=rand()**3*29;
      const center=[rand()*43-21,-thickness-peak];
      for(let j=0;j<n;j++) {
        const a=tau*(j+.21*rand()-.11)/n;
        const x=cos(a)*(49+rand()*25),y=sin(a)*(7+rand()*6);
        flooring.push([x*.98,y+4]);
        top.push([x,y-thickness*(.27+.79*rand())-rand()*3]);
      }
      poly(flooring,'#1b4754');
      for(let j=0;j<n/2;j++) {
        const a=flooring[j],b=flooring[j+1];
        const shade=rand();
        const depth=11+10*rand();
        poly([a,b,[b[0]+4,b[1]+depth],[a[0],a[1]+depth]],shade>.55?'#56a3b74a':'#0a1a3672');
        poly([a,b,top[j+1],top[j]],shade>.72?'#5ea6bc':shade>.45?'#36768d':'#234a6d');
        edge(a,b,'#96fcff84',.76);
        poly([top[j],top[j+1],mixPoint(a,b,rand())],'#85ddff4a');
      }
      poly(top,'#96cad8');
      for(let j=0;j<n;j++) {
        const a=top[j],b=top[(j+1)%n];
        const slope=(a[0]+b[0])*.009;
        poly([a,b,center],slope+.69*rand()>.63?'#a4cedc':slope+.33*rand()<-.36?'#608ca8':'#d6f1ee');
        if(rand()<.74)poly([center,a,mixPoint(a,b,.2+rand()*.45)],rand()<.48?'#37678b54':'#f1ffff8f');
        edge(a,b,'#c7fcfead',1.45);
        if(rand()<.36)edge(mixPoint(center,a,.12),mixPoint(center,a,.68),'#1336556b',.7);
      }
      // Crystalline fractures catch the light close to a broken edge.
      for(let j=0;j<n;j++){
        const a=top[j],b=top[(j+1)%n];
        for(let k=0;k<8;k++) {
          const p=mixPoint(a,b,grain());
          const q=mixPoint(p,center,grain()**3*.83);
          const x=q[0]-1-grain()*4,y=q[1]+grain()*3;
          poly([q,[x,y],[x+2+grain()*8,y+grain()*2]],grain()<.38?'#25588060':'#f1ffff8f');
        }
        if(j>=n/2)continue;
        edge(mixPoint(a,b,.2),mixPoint(flooring[j],flooring[j+1],.46),'#b2f3ff7b',grain()*2+.28);
        edge(mixPoint(a,b,.75),mixPoint(flooring[j],flooring[j+1],.68),'#102e496f',grain()*2+.59);
      }
      for(let j=0;j<17;j++) {
        const z=grain();
        c.fillStyle=j%4?'#5ea0c355':'#060d18b3';
        c.fillRect((grain()-.5)*122,13+z*24,7+grain()*13,.7+grain()*2.13);
      }
      for(let j=0;j<20;j++) {
        c.fillStyle=j%3?'#7cc4d24b':'#010d2691';
        c.fillRect((rand()-.5)*122,8+rand()*28,2+rand()*14,.5+rand()*1.04);
      }
    }
    return c;
  }
  function mixPoint(a,b,t){return [mix(a[0],b[0],t),mix(a[1],b[1],t)];}

  function wavelets() {
    const c=layer(936,238),r=seeded(66191);
    for(let i=0;i<3300;i++){
      const d=r(),x=r()*936,y=d*238;
      const a=1+r()**3*48*(.21+d),b=.45+.94*r();
      c.globalAlpha=.055+r()**4*.42;
      c.fillStyle=i%4?'#040b1e':'#8de1e0';
      c.fillRect(x,y,a,b);
    }
    return c;
  }
  function lights() {
    const c=layer(318,80),r=seeded(901716);
    for(let i=0;i<21;i++) {
      const x=159+(r()-.5)*264;
      const len=i?17+r()**2*49:58;
      flare(c,x,.4*len,7,.71*len,'#ff9948',.22);
      for(let j=0;j<len;j+=1+r()*3.8) {
        const width=1+r()*9;
        c.fillStyle=j%3>1?'#ffc677':'#ff9b51';
        c.globalAlpha=(.23+.72*r())*(1-j/len);
        c.fillRect(x-width*.5+(r()-.5)*(3+.14*j),j,width,.6+r()*.9);
      }
    }
    return c;
  }

  // Mirror the same sky the viewer sees, then sample neighbouring heights
  // along waves travelling across the fjord. Nothing is read back from it.
  function lake(v,near,t) {
    const {sea,skybox}=v,W=sea.canvas.width,H=sea.canvas.height;
    const sw=skybox.canvas.width,sh=skybox.canvas.height;
    const factor=min(.96,(1-v.horizon)/v.horizon*1.39);
    sea.setTransform(1,0,0,-1,0,H);
    sea.globalAlpha=1;
    sea.drawImage(skybox.canvas,0,sh*(1-factor),sw,sh*factor,0,0,W,H);
    sea.setTransform(1,0,0,1,0,0);
    for(let i=0;i<H;i++) {
      const d=(i+.5)/H;
      const k=.74+.22*sin(d*187+.77*t);
      const n=.69*noise(d*174-t*1.42)+.47*noise(d*376-t*2.39);
      const dy=d*(1+.064*n+.015*sin(d*121-t*1.7));
      const dx=W*(.0011+.0052*d)*noise(d*213+t*.88);
      const src=max(0,min(sh-1,sh*(1-factor*dy)-1));
      sea.globalAlpha=k;
      sea.drawImage(skybox.canvas,0,src,sw,1,dx-W*.01,i,W*1.02,1);
    }
    sea.globalAlpha=1;
    sea.fillStyle=v.water;
    sea.fillRect(0,0,W,H);
    sea.globalAlpha=.42;
    const d=(t*.051)%1;
    sea.drawImage(swell.canvas,0,(d-1)*H,W,H);
    sea.drawImage(swell.canvas,0,d*H,W,H);
    sea.globalCompositeOperation='lighter';
    for(let i=0;i<2;i++){
      const x=(near[0]+near[2]*(i?.484:.905)/1.4)*W/v.w;
      const size=min(v.w*.016,v.h*.026)*near[2]/(1.4*v.w)*(i?.49:.824);
      const width=size*16*W/v.w,height=size*4.8*H/(v.h-v.shore);
      sea.globalAlpha=i?.26:.48;
      sea.drawImage(gleam.canvas,x-.5*width+1.1*sin(t*1.82),0,width,height*(.95+.061*sin(t*1.26)));
    }
    sea.globalCompositeOperation='source-over';
    sea.globalAlpha=1;
  }
  // One cyclic pool of drifting shards. Traverse it back to front and
  // wrap each shard only when it has passed completely under the camera.
  const banks=Array.from({length:46},(_,i)=>({
    x:(rnd()-.5)*(i%4?2.16:.81),lane:rnd()*.7,z:rnd()*.8,
    size:.047+.168*rnd()**1.48,shape:floor(rnd()*15),phase:tau*rnd()
  }));
  function floes(v,c,t) {
    const {w,h,shore,vanish}=v,L=banks.length,alpha=c.globalAlpha;
    const progress=(t*.053+.024)%1;
    const start=floor((1-progress)*L),side=min(w,h);
    const drift=.031*sin(.51*t)+.06*(vanish-.5);
    for(let j=0;j<L;j++) {
      const i=(j+start)%L,p=banks[i];
      const u=(progress+(i+p.z)/L)%1;
      const d=1/(.64+8.64*(1-u));
      if(d>1.17)continue;
      const x=w*(vanish+(p.x+drift)*d);
      const y=shore+(h-shore)*d+sin(t*.72+p.phase)*side*.0018*d;
      const a=side*d*p.size;
      if(x<-a||x>w+a||a<1)continue;
      c.globalAlpha=alpha*.86*ramp(.11,.35,d);
      const tx=(p.shape%5)*160,ty=floor(p.shape/5)*96;
      const b=a*(.43+.34*p.lane);
      c.drawImage(ice.canvas,tx,ty,160,96,x-a*.5,y-b*.5,a,b);
      if(a>8) {
        const sz=a*(.17+.21*p.lane);
        c.drawImage(ice.canvas,(tx+320)%800,ty,160,96,x+a*.51,y+.053*b,sz,sz*.34);
      }
    }
    c.globalAlpha=alpha;
  }
  let view=null,cloth=null;
  function reset() {
    if(view)for(const k of ['sky','lamp','skybox','sea','haze','bloom'])drop(view[k]);
    view=null;
  }
  function dispose() {
    reset();
    drop(cloth);drop(ice);drop(swell);drop(gleam);
    cloth=ice=swell=gleam=null;
  }
  function create(w,h,dpr,quality) {
    reset();
    if(!cloth){cloth=rays();ice=pack();swell=wavelets();gleam=lights();}
    const scale=min(dpr,sqrt(1.48e6/(w*h)));
    const W=max(2,round(w*scale)),H=max(2,round(h*scale*.68));
    const sw=round(min(1192,max(166,W))),sh=round(min(220,max(37,H*.42))*(.62+.38*quality));
    const lamp=layer(min(1450,max(320,W*1.17))*(.56+.44*quality),min(405,max(110,H*.88))*(.63+.37*quality),true);
    const skybox=layer(W,H,true),sea=layer(sw,sh,true);
    const haze=layer(lamp.canvas.width*.25,lamp.canvas.height*.25,true);
    const bloom=layer(lamp.canvas.width*.044,lamp.canvas.height*.054,true);
    const water=stops(sea.createLinearGradient(0,0,0,sh),[
      0,'#0613233d',.25,'#071c3156',.63,'#0110236d',1,'#00091988']);
    return {...heavens(W,H),cloth,lamp,skybox,sea,haze,bloom,water,w,h,dpr,quality};
  }

  function draw(c,f,tiles,pose) {
    const {w,h}=f;
    if(!(w>0&&h>0))return;
    const dpr=f.pixelRatio||f.dpr||1;
    const quality=f.fixed?1:(f.detail||1);
    if(!view||view.w!==w||view.h!==h||view.dpr!==dpr||view.quality!==quality)view=create(w,h,dpr,quality);
    const v=view,t=f.reduce?0:(f.time||0);
    const {far,near,left,right,shore}=pose;
    const vanish=v.vanish=(far[0]+far[2]*.5+near[0]+near[2]*.5)/(2*w);
    v.shore=shore;v.horizon=shore/h;
    v.zoom=1+((f.zoom||1)-1)*.34;
    v.apex=.54+.053*sin(t*.126)+.052*(f.x||0)+.03*sin(f.spin||0);
    v.arc=.34+.031*sin(t*.113);
    const {sky,skybox:g}=v;
    const W=g.canvas.width,H=g.canvas.height;
    const x0=max(W-sky.canvas.width,min(0,W*(-.115+.42*(vanish-.5)+.011*sin(t*.117))));
    const y0=max(H-sky.canvas.height,H*(-.10+.014*sin(t*.087)));
    g.setTransform(1,0,0,1,0,0);
    g.drawImage(sky.canvas,x0,y0);
    g.fillStyle='#d2e8ff';
    for(const star of v.wink) {
      const x=x0+sky.canvas.width*star.u,y=y0+sky.canvas.height*star.v;
      g.globalAlpha=.22+.20*sin(t*1.37+star.p);
      g.fillRect(x-.36,y-star.r*.65,.75,star.r*1.25);
      g.fillRect(x-star.r*.7,y-.25,star.r*1.4,.69);
    }
    g.globalAlpha=1;
    aurora(v,f,t);
    g.setTransform(W/w,0,0,H/shore,0,0);
    g.drawImage(tiles.far,...far);
    g.drawImage(tiles.near,...near);
    lake(v,near,t);
    c.save();
    // Anchor the seam to a device row so two antialiased image edges
    // cannot leave a translucent hairline across the water.
    const scale=max(1,round(h*dpr))/h,edge=round(shore*scale)/scale;
    c.drawImage(g.canvas,0,0,w,edge);
    c.drawImage(v.sea.canvas,0,edge,w,h-edge);
    floes(v,c,t);
    c.drawImage(tiles.left,...left);
    c.drawImage(tiles.right,...right);
    c.restore();
  }
  return {draw,dispose};
};
