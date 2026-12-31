/* A translucent emission nebula. A shared density field is prepared in short slices.
   Changing the key only requires a new color pass over the shared density. */
(function(root) {
  'use strict';
  const width=928, height=496;
  const palettes=[
    ['#2bcfa8','#4b5cce'], ['#9974ed','#b5568f'], ['#36c1dd','#8365c4'],
    ['#e68596','#664ab2'], ['#ff7848','#8e3569'], ['#ad83fe','#257dca'],
    ['#ff9086','#aa52b8'], ['#ff9251','#953e90'], ['#47d1e6','#3656b3'],
    ['#bf7894','#5b55d1'], ['#6b9bff','#43b2ad'], ['#fcab60','#bf5842']
  ];
  const clamp=x=>Math.min(1,Math.max(0,x));
  const smooth=x=>x*x*(3-2*x);
  const channel=(hex,i)=>parseInt(hex.slice(1+i*2,3+i*2),16);
  function palette(s) {
    return s.key===2&&s.scale===1?11:s.key;
  }
  let density,pending;
  const cache=new Map();
  function cloud() {
    const field=new Uint8ClampedArray(width*height*2);
    const rand=OrbitaSun.rng(80222);
    const noise=new Float32Array(65536);
    for(let i=0;i<noise.length;i++)noise[i]=rand();
    const sample=(x,y)=>{
      const i=Math.floor(x), j=Math.floor(y), k=(i+j*193)&65535;
      const a=smooth(x-i), b=smooth(y-j);
      return (noise[k]*(1-a)+noise[(k+1)&65535]*a)*(1-b)+
        (noise[(k+193)&65535]*(1-a)+noise[(k+194)&65535]*a)*b;
    };
    function turbulence(x,y) {
      let sum=0, strength=.465;
      for(let j=0;j<7;j++){
        sum+=strength*(sample(x,y)-.5);
        const t=x;
        x=1.69*x-1.22*y+12.1;
        y=1.22*t+1.69*y+23.4;
        strength*=.57;
      }
      return sum;
    }
    let row=0;
    return until=>{
      while(row<height){
        const j=row++;
        for(let i=0,k=j*width*2;i<width;i++,k+=2){
          const x=(i/width-.5)*2, y=(j/height-.5)*2;
          const falloff=clamp((1-y*y)*3.3)*clamp((1-x*x)*4);
          const u=x*3.4, v=y*1.93;
          const f=turbulence(u+2,v);
          const g=turbulence(u+1.86*f,v+1.4*f+65);
          const z=y+x*.77+f*.42+g*.35-.065;
          const core=Math.exp(-z*z*5.2);
          const knot=Math.exp(-((x-.51)**2*6+(y+.27)**2*3))+.74*Math.exp(-((x+.61)**2*11+(y-.61)**2*4));
          const d=clamp(.275+f*.82+g*1.75);
          const mist=(.23+.6*d+.63*d*d)*core*(.25+knot);
          const filament=clamp(1-10*Math.abs(.13+g+f*.34))*(.36+.7*sample(u*14,v*15));
          const lane=1-.91*Math.exp(-((z-.16)**2)*96)*clamp(.79-g*2);
          field[k]=255*falloff*lane*(mist+.18*filament*core+.06*rand()*core);
          field[k+1]=255*clamp(.32+f*.9+g*.54-x*.66-y*.22);
        }
        if(until&&performance.now()>=until)break;
      }
      if(row===height)return field;
    };
  }
  function develop(until) {
    pending??=cloud();
    density=pending(until);
    if(density)pending=null;
  }
  // Direct links to other scenes can leave the entire density field to be
  // calculated on the first camera switch. Work a few rows at a time while
  // the page is idle. A draw at any point completes the identical field.
  function warm(deadline){
    if(density||root.document.hidden)return;
    const budget=deadline?Math.min(3,deadline.timeRemaining()-1):3;
    if(budget>=1||deadline?.didTimeout)develop(performance.now()+Math.max(1,budget));
    if(!density){
      root.setTimeout(warm,5);
    }
  }
  if(root.document&&root.setTimeout)root.setTimeout(()=>{
    if(!density&&root.requestIdleCallback) root.requestIdleCallback(warm,{timeout:160});
    else warm();
  },160);
  function sheet(key) {
    if (cache.has(key)) return cache.get(key);
    if(!density)develop();
    const layer=document.createElement('canvas');
    layer.width=width; layer.height=height;
    const c=layer.getContext('2d');
    const [main,edge]=palettes[key];
    const colors=Array.from({length:256},(_,i)=>[0,1,2].map(n=>
      (channel(main,n)*(1-i/255)+channel(edge,n)*i/255)));
    const image=c.createImageData(width,height), pixels=image.data;
    for(let i=0,j=0;i<density.length;i+=2,j+=4) {
      const d=density[i]/255;
      const rgb=colors[density[i+1]];
      const hot=Math.max(0,d-.61)**2*248;
      for (let k=0;k<3;k++) pixels[j+k]=rgb[k]*(.57+.43*d)+hot;
      pixels[j+3]=d*99;
    }
    c.putImageData(image,0,0);
    if(cache.size>=3) cache.delete(cache.keys().next().value);
    cache.set(key,layer);
    return layer;
  }
  function stars(ctx,w,h,key) {
    const rand=OrbitaSun.rng(8502+key*109);
    const colors=['#d0e7ff','#f2dbc5','#a0d4f5',palettes[key][0],'#fff4db'];
    const size=Math.max(.65,Math.min(1.6,w/1200,h/560));
    const count=Math.floor(Math.min(4900,w*h*.0038));
    for(let i=0;i<count;i++) {
      const x=rand()*w, y=rand()*h;
      const power=rand()**11;
      const r=(.25+power*.65)*size;
      const tint=colors[i%colors.length];
      ctx.globalAlpha=.14+.46*power+rand()*.36;
      ctx.fillStyle=tint;
      ctx.fillRect(x,y,r*1.32,r*1.32);
      if (i%137!==12 || x<w*.3 && y<h*.24) continue;
      const length=(.48+rand()**3)*size;
      const g=ctx.createRadialGradient(x,y,0,x,y,10*length);
      g.addColorStop(0,'#ffffff');
      g.addColorStop(.14,tint+'77');
      g.addColorStop(.45,tint+'22');
      g.addColorStop(1,tint+'00');
      ctx.fillStyle=g;
      ctx.globalAlpha=.46+.44*rand();
      ctx.fillRect(x-10*length,y-10*length,length*20,length*20);
      ctx.fillStyle=tint;
      ctx.fillRect(x-.28,y-4*length,.56,length*8);
      ctx.fillRect(x-3*length,y-.23,6*length,.46);
    }
  }
  function draw(ctx,w,h,key) {
    ctx.save();
    ctx.globalCompositeOperation='lighter';
    ctx.save();
    if (key%3===1) {ctx.translate(w,0);ctx.scale(-1,1);}
    if (key%3===0) {ctx.translate(w,h);ctx.scale(-1,-1);}
    ctx.drawImage(sheet(key),0,0,w,h);
    ctx.restore();
    stars(ctx,w,h,key);
    ctx.restore();
  }
  root.OrbitaNebula={draw,palette};
})(globalThis);
