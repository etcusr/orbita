/* A flight down a corridor of ionised dust. Each condensation occupies
   a different depth. Its neighbours, embedded suns and the near star
   field are projected from the same clock, including after a seek. */
(function(root){
  'use strict';
  const {abs,sin,cos,round,min,max,sqrt,floor,exp,PI}=Math;
  const TAU=2*PI;
  const clamp=x=>x<0?0:x>1?1:x;
  function smooth(a,b,x){
    const t=clamp((x-a)/(b-a));
    return t*t*(3-2*t);
  }
  function random(seed){
    return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  }
  function canvas(w,h=w,alpha=true){
    const s=document.createElement('canvas');
    s.width=w;s.height=h;
    return s.getContext('2d',{alpha});
  }

  const source='/* nursery layers */';
  let atlas,pending,pool,settled=false;
  // There is no worker-only or GPU-only variant. Decode just once, on
  // the first visit or when a movie needs the scene.
  function prepare(){
    return pending??=load().catch(()=>false).finally(()=>{settled=true;});
  }
  async function load(){
    if(!source.startsWith('data:')||typeof Image==='undefined')return false;
    const image=new Image();
    image.decoding='async';
    const ok=new Promise(done=>{
      image.onload=()=>done(true);
      image.onerror=()=>done(false);
    });
    image.src=source;
    if(image.decode){
      try{await image.decode();}
      catch{if(!await ok)return false;}
    }else if(!await ok)return false;
    if(!image.naturalWidth)return false;
    atlas=image;
    return true;
  }
  const tones=['104,166,255','255,157,92','113,237,255','255,93,67'];
  function bloom(colour,spikes=false,dot=false){
    const n=spikes&&!dot?384:128;
    const c=canvas(n),r=n*.5;
    c.translate(r,r);
    const g=c.createRadialGradient(0,0,0,0,0,r);
    const lamp=(opacity)=>'rgba('+colour+','+opacity+')';
    if(spikes){
      g.addColorStop(0,'#ffffff');
      g.addColorStop(.014,'#ffffff');
      g.addColorStop(.023,'#fff9f2');
      g.addColorStop(.049,lamp(.77));
      g.addColorStop(.085,lamp(.46));
      g.addColorStop(.17,lamp(.21));
      g.addColorStop(.28,lamp(.105));
      g.addColorStop(.5,lamp(.045));
    }else{
      g.addColorStop(0,lamp(1));
      g.addColorStop(.18,lamp(.72));
      g.addColorStop(.4,lamp(.34));
      g.addColorStop(.7,lamp(.092));
    }
    g.addColorStop(1,lamp(0));
    c.fillStyle=g;c.fillRect(-r,-r,n,n);
    if(spikes&&!dot){
      c.globalCompositeOperation='lighter';
      c.rotate(.093);
      for(let i=0;i<6;i++) {
        const d=r*(i%3===0?.97:i%3===1?.59:.65);
        const ray=c.createLinearGradient(0,0,d,0);
        ray.addColorStop(0,'#ffffff');
        ray.addColorStop(.105,'#ffffffbd');
        ray.addColorStop(.29,lamp(.48));
        ray.addColorStop(.56,lamp(.3));
        ray.addColorStop(1,lamp(0));
        c.fillStyle=ray;
        c.beginPath();c.moveTo(0,-2.35);c.lineTo(d,0);c.lineTo(0,2.35);c.fill();
        c.fillRect(0,-.55,d*.81,1.1);
        c.rotate(PI/3);
      }
    }
    return c.canvas;
  }
  function stamp(c,img,x,y,r,alpha=1){
    if(!(r>0&&alpha>.001))return;
    c.globalAlpha=min(1,alpha);
    c.drawImage(img,x-r,y-r,2*r,2*r);
  }

  // The smallest members move together. The giants and the surrounding
  // fog each brighten on a different musical voice.
  function swarm(seed,lights){
    const c=canvas(328),rng=random(seed);
    for(let i=0;i<143;i++){
      const d=rng()**1.37*133+6,a=rng()*TAU;
      const x=164+d*cos(a)*1.13,y=164+d*sin(a)*.67-d*cos(a)*.31;
      const k=rng(),cold=rng()>.26;
      if(k>.91)stamp(c,lights[cold?0:1],x,y,13+(k-.91)*242,.73);
      c.fillStyle=cold?'#cbebff':'#ffce99';
      c.globalAlpha=.26+rng()*.69;
      const r=.7+1.23*k**7;
      c.fillRect(x-r*.5,y-r*.5,r,r);
    }
    return c.canvas;
  }
  // A small local substitute if the WebP decoder is missing.
  function mist(halos){
    const c=canvas(648,696),rng=random(16053);
    c.fillStyle='#061024';c.fillRect(0,0,648,336);
    c.save();c.beginPath();c.rect(0,0,648,336);c.clip();
    for(let i=0;i<80;i++)stamp(c,halos[i%4?0:2],180+302*rng(),229*rng(),45+rng()*104,.09);
    c.restore();
    const ash=bloom('14,12,30');
    for(let n=0;n<3;n++){
      c.save();c.translate(216*n,336);
      c.beginPath();c.rect(0,0,216,360);c.clip();
      for(let j=0;j<62;j++){
        const x=141-j*1.71+14*sin(j*.36+n)+23*(rng()-.5);
        const y=58+j*4.8+9*rng();
        const r=28+13*rng()+j*.64;
        stamp(c,halos[n+1],x+4,y-8,r,.65);
        stamp(c,ash,x-4,y+12,r*1.37,.96);
      }
      c.restore();
    }
    ash.width=ash.height=1;
    return c.canvas;
  }
  function brushes(){
    const lights=tones.map(t=>bloom(t,true));
    const halos=tones.map(t=>bloom(t));
    const dots=tones.map(t=>bloom(t,true,true));
    const groups=[18312,8860,12075].map(seed=>swarm(seed,dots));
    if(!atlas)atlas=mist(halos);
    const rng=random(842),count=793,dust=new Float32Array(count*5);
    for(let i=0;i<dust.length;i+=5){
      const a=TAU*rng(),r=.037+.889*rng()**1.19;
      dust[i]=cos(a)*r;dust[i+1]=sin(a)*r;
      dust[i+2]=rng();dust[i+3]=rng();dust[i+4]=rng();
    }
    return {users:0,lights,halos,groups,dust,dots};
  }
  function sound(f,levels){
    levels.fill(0);
    if(f.reduce||f.mode==='off')return;
    for(let i=0;i<8;i++)levels[i]=.7*clamp(f.energy?.[i]||0)+(f.focus===i?.25:0);
    if(f.hits)for(const h of f.hits){
      const k=h.id;
      if(k<0||k>7||h.age<0||h.age>3)continue;
      const life=h.voice===15?6.2:3.3;
      levels[k]=max(levels[k],(h.live?1.62:1.04)*(h.velocity??.8)*exp(-h.age*life));
    }
  }

  // At the back of the cavity, very young, blue-white suns burn through
  // a slower moving sheet of gas. The image covers every roll angle.
  function background(c,s) {
    const {w,h,x,y,t,roll,zoom}=s;
    const a=abs(cos(roll)),d=abs(sin(roll));
    const bw=max(w*1.16,(w*a+h*d)*1.1,h*1.31);
    const bh=max(h*1.13,(h*a+w*d)*1.1,w*.62);
    const z=1.07+.075*(zoom-1)+.018*sin(t*.047);
    const iw=max(bw*z,(s.width+abs(x)*.22+1)/.473);
    const ih=max(bh*z,h*a+w*d+abs(y)*.36+.002*h+2);
    c.drawImage(atlas,0,0,atlas.width,atlas.height*896/1856,
      -.527*iw+x*.22,-.5*ih+.067*h+y*.18,iw,ih);
    c.globalAlpha=1;
  }
  function group(c,s,id,x,y,r,col,power,cluster=true) {
    if(power<.003||abs(x)>s.width+r*1.64||abs(y)>s.height+r*1.64)return;
    const b=s.brushes,L=s.levels[id]+(id===0?s.shine:0),flicker=.926+.045*sin(s.t*1.54+id*8)+.021*cos(s.t*2.7+id);
    c.globalCompositeOperation='lighter';
    if(cluster)stamp(c,b.halos[col],x,y,r*(.86+.25*L),(.13+.27*L)*power);
    if(cluster)stamp(c,b.groups[id%3],x,y,r*1.08,power*.94);
    stamp(c,b.lights[col],x,y,r*(.69+.55*L)*flicker,power);
    stamp(c,b.dots[col],x,y,r*.32,power);
    c.globalCompositeOperation='source-over';
    c.globalAlpha=1;
  }
  function pillar(c,s,o){
    const {w,h,X,Y,x,y,zoom,brushes:b}=s;
    const {z,side,id,pass,kind}=o;
    const perspective=zoom/z;
    const visibility=smooth(.177,.409,z)*smooth(2.92,1.34,z);
    if(visibility<.001)return;
    const phase=pass*4.116+side*1.78;
    const u=.198+.052*sin(phase)+.021*cos(phase*3.23)+.012*side+.131*smooth(.65,.16,z);
    const height=side<0?-.108+.079*sin(phase):.016+.125*cos(phase);
    const ox=(side*u*X+x)*perspective;
    const oy=(height*Y+y)*perspective;
    const dh=min(h*1.38,w*1.61)*perspective*(.97+.16*cos(phase*.88));
    const dw=dh*.6;
    if(abs(ox)>s.width+dw*.9||oy>s.height+.4*dh)return;
    const lens=.177*sin(phase+2.01)+(side>0?.14:0)+.106*sin(pass*2.35);
    const left=side<0?1:-1;
    const v=s.levels[id];
    const power=visibility*smooth(2.15,1.25,z);
    const tx=kind===1?.68:kind===2?.611:.685;
    const ty=kind===1?.175:kind===2?.133:.117;
    // The local light source lies just beyond the illuminated crest.
    if(kind===0)group(c,s,id,ox+.057*dw*left,oy-.029*dh,.084*dh,1,power*.62,false);
    c.save();
    c.translate(ox,oy);
    c.scale(left,1);
    c.rotate(lens);
    c.globalAlpha=visibility;
    const tw=atlas.width/3,th=atlas.height*960/1856;
    c.drawImage(atlas,tw*kind+1,atlas.height-th+1,tw-2,th-2,-tx*dw,-ty*dh,dw,dh);
    if(v>0) {
      stamp(c,b.halos[kind===2?2:1],-.042*dw,.051*dh,min(.131*dh,Y*.169),v*.26*power);
    }
    c.restore();
    // A red protostar still cocooned inside a denser pocket.
    if(power>0&&kind!==2){
      const px=kind===1?.014:-.062,py=kind===1?.161:.101;
      group(c,s,(id+4)%8,ox+left*(px*dw*cos(lens)-py*dh*sin(lens)),oy+py*dh*cos(lens)+px*dw*sin(lens),
        .049*dh,kind===1?3:1,power*.66,false);
    }
  }
  function suns(c,s,o){
    if(o.kind!==3)return pillar(c,s,o);
    const {z,pass,id}=o;
    const phase=2.487*pass+1.93;
    const x=(.142*cos(phase)*s.X+s.x*.84)*s.zoom/z;
    const y=((-0.06+.19*sin(phase))*s.Y+s.y*.72)*s.zoom/z;
    const opacity=smooth(.108,.31,z)*smooth(2.28,1.31,z);
    if(opacity<.003)return;
    const extent=min(s.h,s.w*1.4)*.109*s.zoom/z;
    group(c,s,id,x,y,extent,(pass&1)?1:0,opacity);
    group(c,s,(id+3)%8,x+.28*extent*cos(phase),y+.21*extent*sin(phase),extent*.52,(pass&1)?2:1,opacity*.72,false);
  }
  // Merge nearby points in depth order with the two rows of columns.
  // Advancing the ring index moves each mote towards the camera until
  // it has faded completely. Both ends are invisible at the wrap.
  function project(c,s){
    const {t,w,h,x,y,zoom,brushes:b}=s;
    const targets=[],spacing=.782,travel=.052*t;
    for(const side of [-1,1]){
      const origin=(side<0?.859:.274)-travel;
      for(let pass=Math.ceil((.14-origin)/spacing);;pass++){
        const z=origin+pass*spacing;
        if(z>=2.92)break;
        const id=(pass*3+(side<0?2:4))&7;
        const kind=((pass+(side<0?0:1))%3+3)%3;
        targets.push({side,z,id,pass,kind});
      }
    }
    const start=.946-travel;
    for(let pass=Math.ceil((.108-start)/spacing);;pass++){
      const z=start+pass*spacing;
      if(z>=2.28)break;
      targets.push({pass,z,id:(5*pass+2)&7,kind:3});
    }
    targets.sort((a,b)=>b.z-a.z);
    const D=b.dust,count=D.length/5,path=t*.112;
    const offset=path-floor(path);
    const first=floor(offset*count);
    const scale=max(w,h)*zoom*.83;
    let at=0;
    for(let k=0;k<count;k++){
      const z=3.12*(1-(k+(offset*count-first))/count);
      while(at<targets.length&&targets[at].z>=z)suns(c,s,targets[at++]);
      const j=5*((count-1-k+first)%count);
      if(s.detail<1&&D[j+4]>s.detail&&D[j+2]<.86)continue;
      const u=(D[j]*scale+x*zoom)/z,v=(D[j+1]*scale+y*zoom)/z;
      if(abs(u)>s.width+28||abs(v)>s.height+28)continue;
      const near=smooth(.03,.46,z)*smooth(3.12,2.68,z);
      const bright=D[j+2],colour=D[j+3]>.705?1:0;
      const pulse=s.levels[j&7];
      const r=min(3,.35+(.436+.807*bright**4)/z)*s.stroke*(1+.18*pulse);
      const opacity=near*clamp((.47+.45*bright)*(.92+.08*sin(t*2+D[j+4]*82))+.23*pulse);
      if(bright>.881)stamp(c,(bright>.972?b.lights:b.dots)[colour],u,v,r*21,opacity*.88);
      c.globalAlpha=opacity;
      c.fillStyle=colour?'#ffe5be':'#d5eaff';
      c.fillRect(u-r*.5,v-r*.5,r,r);
    }
    while(at<targets.length)suns(c,s,targets[at++]);
    c.globalAlpha=1;
  }

  class Nursery {
    static get ready(){return prepare();}
    static get loaded(){return settled;}
    constructor(){
      prepare();
      this.levels=new Float32Array(8);
    }
    draw(c,f) {
      const {w,h}=f;
      if(!(w>0&&h>0))return;
      if(!settled)return false;
      if(!this.brushes){
        this.brushes=pool??=brushes();
        this.brushes.users++;
      }
      const b=this.brushes;
      const t=f.reduce?0:(f.time||0),zoom=f.zoom||1;
      const roll=(f.spin||0)+.057*sin(.07*t-.36)+.012*sin(t*.14);
      const X=min(w,h*1.77),Y=min(h,w*1.92);
      const x=(-.043*sin(t*.153)-.018*sin(t*.196)-.161*(f.x||0))*X;
      const y=(.045*sin(t*.099+.14)+.018*sin(.27*t)-.116*(f.y||0))*Y;
      const a=abs(cos(roll)),d=abs(sin(roll));
      sound(f,this.levels);
      let shine=0;
      for(const level of this.levels)shine=max(shine,.21*level);
      const s={w,h,t,zoom,roll,x,y,X,Y,shine,brushes:b,levels:this.levels,
        stroke:max(.85,min(w,h)/578),detail:f.fixed?1:f.detail||1,
        width:(w*a+h*d)*.5,height:(h*a+w*d)*.5+h*.08};
      // Keep the high-frequency source plates for stills and exported
      // frames. Only live playback may use an intermediate, smaller sky.
      const actual=f.pixelRatio||f.dpr||1;
      const limit=max(383000,min(1520000,w*h*1.28))*s.detail;
      const ratio=min(actual,sqrt(limit/(w*h)));
      const display=c;
      if(!f.fixed&&!f.precise&&!f.reduce&&ratio<actual-.08){
        const pw=max(1,round(w*ratio)),ph=max(1,round(h*ratio));
        c=this.layer??=canvas(pw,ph,false);
        if(c.canvas.width!==pw)c.canvas.width=pw;
        if(c.canvas.height!==ph)c.canvas.height=ph;
        c.setTransform(pw/w,0,0,ph/h,0,0);
      }
      c.save();
      c.translate(w*.5,h*.5);
      c.rotate(roll);
      c.translate(0,-.068*h);
      background(c,s);
      const bx=.083*X+x*.45,by=-.142*Y+y*.47;
      const R=min(h,w*1.31)*(.199+.014*cos(t*.13))*sqrt(zoom);
      group(c,s,0,bx,by,R,0,1.05);
      group(c,s,5,bx+.27*R,by+.105*R,R*.42,1,.89,false);
      group(c,s,1,bx-.344*R,by+.177*R,R*.38,2,.69,false);
      group(c,s,6,-.33*X+x*.45,-.25*Y+y*.46,.49*R,1,.85);
      group(c,s,7,.329*X+x*.49,-.091*Y+y*.47,.55*R,2,.9);
      group(c,s,3,-.122*X+x*.57,.109*Y+y*.53,.61*R,0,.81);
      group(c,s,4,.034*X+x*.45,.195*Y+y*.62,.34*R,1,.76,false);
      project(c,s);
      c.restore();
      if(c!==display)display.drawImage(c.canvas,0,0,w,h);
    }
    dispose(){
      const b=this.brushes;
      if(!b)return;
      if(!--b.users){
        for(const img of [...b.groups,...b.lights,...b.halos,...b.dots])img.width=img.height=1;
        pool=null;
      }
      if(this.layer)this.layer.canvas.width=this.layer.canvas.height=1;
      this.layer=this.brushes=null;
    }
  }
  root.OrbitaNursery=Nursery;
})(globalThis);
