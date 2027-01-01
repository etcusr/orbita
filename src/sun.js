/* A rotating photosphere, photospheric granules and loops of plasma.
   Only the visible disc is sampled per frame. Larger, translucent layers
   use independent motions and are prepared once for every size of sky. */
(function () {
  'use strict';
  function rng(seed) {
    return () => {
      seed = Math.imul(1664525, seed) + 1013904223 >>> 0;
      return seed / 4294967296;
    };
  }
  const tau=Math.PI*2;
  const unit=x=>Math.min(1,Math.max(0,x));
  function surface(w,h=w) {
    const canvas=document.createElement('canvas');
    canvas.width=w; canvas.height=h;
    return canvas;
  }

  // The longitude wraps at every frequency. Polar regions rotate more
  // slowly than the equator and the fine texture drifts across the cells.
  function* heatMap() {
    const random=rng(731268);
    const lattice=Float32Array.from({length:65536},random);
    function noise(x,y,n,salt) {
      x*=n;y*=n;
      const i=Math.floor(x),j=Math.floor(y);
      let u=x-i,v=y-j;
      u=u*u*(3-2*u);v=v*v*(3-2*v);
      const a=((i&(n-1))+547*j+salt)&65535;
      const b=(((i+1)&(n-1))+547*j+salt)&65535;
      return ((1-u)*lattice[a]+u*lattice[b])*(1-v)+
        ((1-u)*lattice[(a+547)&65535]+u*lattice[(b+547)&65535])*v-.5;
    }
    function cells(x,y) {
      x*=128;y*=128;
      const i=Math.floor(x),j=Math.floor(y);
      let first=8,second=8;
      for(let m=j-1;m<=j+1;m++)for(let n=i-1;n<=i+1;n++){
        const k=((n&127)+m*367)&65535;
        const u=x-n-lattice[k],v=y-m-lattice[(k+319)&65535];
        const d=u*u+v*v;
        if(d<first){second=first;first=d;}
        else if(d<second)second=d;
      }
      return unit((second-first)*3.2)-.54;
    }
    const heat=new Float32Array(512*256), flow=new Float32Array(512*256);
    for(let j=0,k=0;j<256;j++)for(let i=0;i<512;i++,k++){
      if(!i&&!(j&3))yield;
      const u=i/512,v=j/512;
      const x=u+.045*noise(u,v,16,513)+.012*noise(u,v,32,819);
      const y=v+.045*noise(u,v,16,124)+.012*noise(u,v,32,432);
      const field=noise(x,y,16,1453)+.49*noise(x,y,32,1557);
      const fold=noise(x,y,64,5376)+.45*noise(x,y,128,7189);
      const grain=cells(u+.003*fold,v+.003*field);
      const lane=unit(1-8*Math.abs(field+.17+.18*fold));
      const dark=unit(1-11*Math.abs(field-.09+.31*fold));
      heat[k]=field*179+fold*99+grain*88+lane*98-dark*53+(random()-.5)*36;
      flow[k]=noise(x,y,32,83)*38+noise(x,y,128,78)*61;
    }
    // Sunspots with broken penumbrae, each paired with a smaller spot.
    for(const [x,y,r] of [[214,105,5.7],[223,107,3.6],[229,108,2.3],
      [297,157,4.2],[285,153,2.9],[482,126,6.7],[463,120,3.7],[99,162,5.6],[108,164,3.1]]){
      const size=Math.ceil(r*2);
      for(let j=-size;j<=size;j++)for(let i=-size;i<=size;i++) {
        const k=(y+j)*512+x+i;
        const d=(i*i+j*j*1.6)/(r*r)+flow[k]*.009;
        heat[k]+=42*unit(1-2*Math.abs(d-1.6))-91*unit(1.22-d)-149*unit(1-3.1*d);
      }
    }
    const ramp=[[106,20,20],[189,39,12],[241,77,11],[255,128,16],
      [255,173,30],[255,206,62],[255,230,110],[255,246,171],[255,254,233]];
    const colors=new Uint8ClampedArray(512*4);
    for(let i=0;i<512;i++){
      const q=i/64,n=q|0,f=q-n;
      for(let c=0;c<3;c++)colors[4*i+c]=ramp[n][c]*(1-f)+ramp[n+1][c]*f;
      colors[4*i+3]=255;
    }
    return {heat,flow,colors:new Uint32Array(colors.buffer)};
  }

  const discs=new Map();
  function disc(size) {
    if(discs.has(size))return discs.get(size);
    const canvas=surface(size),c=canvas.getContext('2d');
    const image=c.createImageData(size,size);
    const rgba=new Uint32Array(image.data.buffer);
    const lon=new Float32Array(size*size),light=new Float32Array(size*size);
    const rows=[];
    for(let j=0;j<size;j++){
      const v=(j+.5)*2/size-1,y=128+Math.asin(v)*512/tau;
      let first=-1,last;
      for(let i=0;i<size;i++){
        const k=i+j*size,u=(i+.5)*2/size-1,z=1-u*u-v*v;
        if(z<0)continue;
        if(first===-1)first=k;
        last=k;
        const depth=Math.sqrt(z);
        lon[k]=256+Math.atan2(u,depth)*512/tau;
        light[k]=141+195*depth-34*unit((.32-depth)/.32)+202*unit(1-z*10);
      }
      rows.push({first,last,base:Math.min(y|0,254)*512,f:y%1,spin:3.26-.86*v*v});
    }
    const data={canvas,c,rgba,image,lon,light,rows};
    discs.set(size,data);
    return data;
  }

  function rotate(map,size,time) {
    const data=disc(size);
    if(data.time===time)return data.canvas;
    const {heat,flow,colors}=map;
    const {c,canvas,image,rgba,lon,light,rows}=data;
    for(const {first,last,base,f,spin} of rows){
      const dx=1024-(time*spin)%512;
      const wave=3.25*Math.sin(.82*time+.00048*base)+512-(1.64*time)%512;
      for(let k=first;k<=last;k++){
        const x=lon[k]+dx;
        const a=base+(x&511),b=base+((x+1)&511);
        const u=x-(x|0);
        const t=heat[a]+f*(heat[a+512]-heat[a]);
        const s=heat[b]+f*(heat[b+512]-heat[b]);
        const w=x+wave;
        const p=flow[base+(w&511)],q=flow[base+((w+1)&511)];
        const color=light[k]+t+u*(s-t)+p+(q-p)*(w-(w|0));
        rgba[k]=colors[Math.max(0,Math.min(511,color|0))];
      }
    }
    c.putImageData(image,0,0);
    data.time=time;
    return canvas;
  }

  // Bent streamers have a broad base in the chromosphere and resolve
  // into much finer rays as they leave the limb. Keep the centre hollow.
  function* streamers() {
    const random=rng(38455);
    const size=620,R=size/8,canvas=surface(size),c=canvas.getContext('2d');
    const image=c.createImageData(size,size),data=image.data;
    const knots=Float32Array.from({length:2048},random);
    const plume=new Float32Array(4096);
    for(let i=0;i<4096;i++){
      let weight=.53;
      for(let n=8;n<=1024;n*=2) {
        const u=i*n/4096,j=u|0,t=u-j;
        plume[i]+=weight*(knots[j+n]*(1-t)+knots[((j+1)&(n-1))+n]*t-.5);
        weight*=.82;
      }
      plume[i]=Math.exp(3.24*plume[i]);
    }
    for(let j=0,p=0;j<size;j++)for(let i=0;i<size;i++,p+=4) {
      if(!i&&!(j&7))yield;
      const x=(i+.5-size*.5)/R,y=(j+.5-size*.5)/R;
      const d=Math.sqrt(x*x+y*y)-1;
      if(d<-.08||d>=3)continue;
      const a=Math.atan2(y,x);
      const t=4096+4096/tau*(a+d*.075*Math.sin(5*a)+.013*Math.sin(a*13+d*1.14));
      const n=plume[t&4095],rays=plume[(t*3+548)&4095];
      const stream=.61*n+.39*rays;
      const glow=Math.exp(-d*4.4);
      const tufts=unit((.44-d)*2.8);
      const sparks=tufts*tufts*(random()-.64);
      const alpha=.12*Math.exp(-d*1.54)+.29*glow+.71*Math.exp(-d*18)+
        (.151*stream+.005*n*n)*Math.exp(-d*1.37)+sparks*.34;
      data[p]=255;
      data[p+1]=93+53*glow+17*stream+sparks*95;
      data[p+2]=20+22*unit(stream*.5)+sparks*70;
      data[p+3]=255*unit(alpha)*unit(3-d);
    }
    c.putImageData(image,0,0);
    // Fine jets interrupt the edge of the disc between the larger arches.
    c.globalCompositeOperation='lighter';
    c.translate(size/2,size/2);
    for(let i=0;i<1180;i++) {
      const a=random()*tau;
      const r=R*(.977+.09*random()**3);
      const top=r*(1.025+.16*random()**5);
      const b=a+.036*(random()-.5);
      c.beginPath();c.moveTo(r*Math.cos(a),r*Math.sin(a));
      c.lineTo(top*Math.cos(b),top*Math.sin(b));
      c.strokeStyle=i%4?'#ff8140':'#ffce87';
      c.lineWidth=.25+random()*.86;
      c.globalAlpha=.05+.32*random()**2;
      c.stroke();
    }
    return canvas;
  }

  // Curves in each bundle follow one field line, then split and fork.
  // Leave their ends below the photosphere to keep both feet attached.
  function loop(seed) {
    const canvas=surface(180,240),c=canvas.getContext('2d'),random=rng(seed);
    c.setTransform(200,0,0,200,25,120);
    c.globalCompositeOperation='lighter';
    c.lineJoin='round';
    const side=random()>.5?1:-1;
    const lean=side*(.06+.14*random());
    const height=.43+.11*random();
    const span=.16+.096*random();
    const curl=1+random()*3;
    for(let i=0;i<54;i++){
      const s=random()-.5;
      const arc=height+s*.225;
      const wide=span+random()*.081;
      const phase=random()*tau;
      c.beginPath();
      for(let j=0;j<=42;j++){
        const t=j/42,a=t*Math.PI;
        const k=Math.sin(a);
        const x=arc*k-.055+.028*Math.sin(a*8+phase*.28)*k+.05*s*Math.sin(13*a)+.024*(random()-.5);
        const y=wide*Math.cos(a)+k*(lean+.053*Math.sin(a*curl+phase*.32))+
          .081*s*Math.cos(a*4)+.04*s*Math.sin(a*12)+.017*(random()-.5);
        c.lineTo(x,y);
      }
      c.lineWidth=i<14 ? .104 : .003+.012*random();
      c.strokeStyle=i<14?'rgba(255,60,8,.048)':i%4?'rgba(255,82,16,.17)':'rgba(255,176,68,.32)';
      c.stroke();
    }
    return {canvas,lean,curl,height,span};
  }

  const arcs=[
    [-.48,1.13,1.4],[2.98,.83,2.5],[-2.05,.5,.18],[.77,.58,4.7],
    [-1.23,.38,1.8],[1.88,.59,2.5],[.22,.39,3.3],[-2.55,.59,.28],[2.25,.25,1.2]
  ];
  function prominences(c,loops,r,time,pulse) {
    for(let i=0;i<arcs.length;i++) {
      const [a,size,phase]=arcs[i];
      const f=phase+time*(.49+.07*(i%4));
      const x=size*(.87+.22*Math.sin(f)+.088*pulse);
      const y=size*(1+.1*Math.cos(f*.71));
      c.save();
      c.rotate(a+.011*time+.036*Math.cos(f*.43));
      c.translate(r*.956,0);
      c.transform(x,.21*x*Math.cos(f*.91),0,y,0,0);
      c.globalAlpha=.74+.19*Math.sin(f+.3)+.07*pulse;
      const loop=loops[i%4];
      c.drawImage(loop.canvas,-.125*r,-.6*r,.9*r,1.2*r);
      // A knot of plasma follows the centre of prominent loops.
      if(i<3){
        const t=(phase+time*(.17+.021*i))%1*Math.PI;
        const k=Math.sin(t);
        const x=r*(loop.height*k-.055+.028*Math.sin(8*t+.88)*k);
        const y=r*((loop.span+.04)*Math.cos(t)+k*(loop.lean+.053*Math.sin(t*loop.curl+.48)));
        const d=r*(.118+.032*pulse);
        const glint=c.createRadialGradient(x,y,0,x,y,d);
        glint.addColorStop(0,'#ffecb4');glint.addColorStop(.21,'#ffd174b7');
        glint.addColorStop(.5,'#ff6e2e5e');glint.addColorStop(1,'#ff6e2e00');
        c.globalAlpha=.69*k;
        c.fillStyle=glint;c.fillRect(x-d,y-d,2*d,2*d);
      }
      c.restore();
    }
  }

  function lens(c,r,pulse,time) {
    c.save();
    c.scale(r,r);
    c.rotate(-.021);
    const flare=c.createLinearGradient(-7,0,7,0);
    flare.addColorStop(0,'#ff553000');
    flare.addColorStop(.24,'#ff7b2c26');
    flare.addColorStop(.44,'#ffd891ba');
    flare.addColorStop(.56,'#ffe9b7c8');
    flare.addColorStop(.76,'#ff862e33');
    flare.addColorStop(1,'#ff553000');
    c.fillStyle=flare;
    c.globalAlpha=.57+.28*pulse;
    c.fillRect(-7,-.009,14,.018);
    c.globalAlpha*=.22;
    c.fillRect(-7,-.027,14,.054);
    c.globalAlpha*=.44;
    c.fillRect(-7,-.073,14,.146);
    c.globalAlpha*=.61;
    c.fillRect(-7,-.16,14,.32);
    c.rotate(.39+.032*Math.sin(time*.23));
    for(const [x,radius,color] of [[-5.8,.46,'#ff795e'],[-5.21,.17,'#febb6e'],[2.6,.24,'#fda056'],[3.93,.36,'#58dbbc'],[6.1,.94,'#408ad3']]){
      const g=c.createRadialGradient(x+.08*radius,0,0,x,0,radius);
      g.addColorStop(0,color+'15');g.addColorStop(.73,color+'70');
      g.addColorStop(.87,color+'c4');g.addColorStop(1,color+'00');
      c.globalAlpha=(.092+.094*pulse)*(1+.12*Math.sin(x+time*.33));
      c.fillStyle=g;
      c.fillRect(x-radius,-radius,radius*2,radius*2);
    }
    c.restore();
  }

  // A short-lived fan points at the planet that just sounded. The soft
  // cone is drawn only once and stretched radially as the ejection opens.
  function ejection() {
    const canvas=surface(224,146),c=canvas.getContext('2d');
    const random=rng(3115);
    c.translate(42,73);
    const light=c.createRadialGradient(0,0,0,0,0,68);
    light.addColorStop(0,'#fffada');
    light.addColorStop(.17,'#ffb761c7');
    light.addColorStop(.48,'#ff612e4b');
    light.addColorStop(1,'#ff290000');
    c.fillStyle=light;
    c.fillRect(-68,-68,136,136);
    c.globalCompositeOperation='lighter';
    for(let i=0;i<92;i++){
      const end=52+125*random()**3;
      const y=(random()-.5)*.8*end;
      const width=.36+random()**3*1.7;
      const beam=c.createLinearGradient(0,0,end,y);
      beam.addColorStop(0,'#fffad966');beam.addColorStop(.3,'#ffcb7828');beam.addColorStop(1,'#ff650000');
      c.beginPath();c.moveTo(0,(random()-.5)*14);
      c.quadraticCurveTo(end*.38,y*.24+(random()-.5)*7,end,y);
      c.strokeStyle=beam;c.lineWidth=width;c.stroke();
    }
    return canvas;
  }

  // A camera cue can build a few rows per frame. Drawing at any point
  // finishes the remaining rows, including after a seek or a resize.
  function layer(build) {
    let steps,ready;
    return until=>{
      if(ready)return ready;
      steps??=build();
      while(until==null||performance.now()<until){
        const part=steps.next();
        if(part.done){
          steps=null;
          ready=part.value;
          return ready;
        }
      }
    };
  }
  const plasma=layer(heatMap),corona=layer(streamers);
  const seeds=[357,8821,4379,1530],loops=[];
  function prime(small,until) {
    while(loops.length<seeds.length){
      if(until!=null&&performance.now()>=until)return false;
      loops.push(loop(seeds[loops.length]));
    }
    return small||!!(plasma(until)&&corona(until));
  }
  let flare;
  function sun(c,x,y,r,pulse,time=0,effects=true,flares=[],small=false) {
    if(r<=0)return;
    const thumbnail=small&&OrbitaMiniatures.image;
    if(loops.length<seeds.length)prime(small);
    if(!effects)time=pulse=0;
    c.save();
    c.translate(x,y);
    c.globalCompositeOperation='lighter';
    const halo=c.createRadialGradient(0,0,0,0,0,r*7);
    halo.addColorStop(0,'#ffb05973');
    halo.addColorStop(.26,'#ff73312c');
    halo.addColorStop(.55,'#fc5c240b');
    halo.addColorStop(1,'#fc580e00');
    c.fillStyle=halo;
    c.fillRect(-7*r,-7*r,14*r,14*r);
    const radius=r*(1+pulse*.011);
    if(effects)lens(c,radius,pulse,time);
    c.save();
    c.rotate(time*.023+.027*Math.sin(time*.49));
    const s=radius*(4+.12*pulse);
    c.globalAlpha=.78+.12*pulse;
    if(!small)c.drawImage(corona(),-s,-s,2*s,2*s);
    else if(thumbnail)c.drawImage(thumbnail,0,336,432,432,-s,-s,2*s,2*s);
    c.restore();
    prominences(c,loops,radius,time,pulse);
    c.globalCompositeOperation='source-over';
    c.imageSmoothingQuality='high';
    c.rotate(-.21);
    const {a,b}=c.getTransform();
    const pixels=r*Math.hypot(a,b);
    const d=pixels<=48?112:pixels<=84?192:288;
    if(!small)c.drawImage(rotate(plasma(),d,time),-radius,-radius,2*radius,2*radius);
    else if(thumbnail) {
      c.save();
      const f=time/18,frame=Math.floor(f),p=f-frame;
      c.rotate(.05*Math.sin(time*.19));
      for(const index of [frame,(frame+1)%3]){
        c.drawImage(thumbnail,440+(index%3)*192,336,192,192,-radius,-radius,2*radius,2*radius);
        c.globalAlpha=p*p*(3-2*p);
      }
      c.restore();
    }
    c.globalCompositeOperation='lighter';
    c.rotate(.21+.011*time);
    for(const [a,intensity] of [[-.7,.76],[2.76,.66],[.51,.35]]){
      const theta=a+Math.sin(time*.49+a)*.04;
      const x=.94*radius*Math.cos(theta),y=.94*radius*Math.sin(theta);
      const h=radius*(.37+.09*pulse);
      const g=c.createRadialGradient(x,y,0,x,y,h);
      g.addColorStop(0,'#fffae5');g.addColorStop(.18,'#ffbf5bb0');
      g.addColorStop(.45,'#ff5a2353');g.addColorStop(1,'#ff471100');
      c.globalAlpha=unit((.93+.26*pulse+.19*Math.sin(time+a))*intensity);
      c.fillStyle=g;
      c.fillRect(x-h,y-h,h*2,h*2);
    }
    if(effects&&flares.length) {
      flare??=ejection();
      c.rotate(-.011*time);
      const balance=.94/(1+.17*(flares.length-1));
      for(const {angle,age,power=1} of flares){
        const t=age/.82;
        const reach=radius*(.54+1.29*(1-(1-t)**4));
        c.save();c.rotate(angle);
        c.globalAlpha=balance*power*(1-t)*(1-t);
        c.drawImage(flare,radius*.95-reach*.1875,-radius*.42,reach,radius*.84);
        c.restore();
      }
    }
    c.restore();
  }
  window.OrbitaSun={sun,rng,prime};
})();
