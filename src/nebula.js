/* Shared uncoloured emission maps. The same generator builds the WebP
   and supplies a procedural fallback when the image is unavailable. */
(function(root) {
  'use strict';
  const fullWidth=928, fullHeight=496;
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
  let density,pending,previewDensity;
  const cache=new Map();
  function cloud(width=fullWidth,height=fullHeight) {
    const field=new Uint8ClampedArray(width*height*5);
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
        for(let i=0,k=j*width*5;i<width;i++,k+=5){
          const x=(i/width-.5)*2, y=(j/height-.5)*2;
          const falloff=clamp((1-y*y)*3.3)*clamp((1-x*x)*4);
          const u=x*3.4, v=y*1.93;
          const f=turbulence(u+2,v);
          const g=turbulence(u+1.86*f,v+1.4*f+65);
          // Both skies share the expensive turbulence field. Preserve the
          // subdued two-channel backdrop used by the close-up camera.
          const scatter=rand();
          {
            const z=y+x*.77+f*.42+g*.35-.065;
            const core=Math.exp(-z*z*5.2);
            const knot=Math.exp(-((x-.51)**2*6+(y+.27)**2*3))+.74*Math.exp(-((x+.61)**2*11+(y-.61)**2*4));
            const d=clamp(.275+f*.82+g*1.75);
            const mist=(.23+.6*d+.63*d*d)*core*(.25+knot);
            const filament=clamp(1-10*Math.abs(.13+g+f*.34))*(.36+.7*sample(u*14,v*15));
            const lane=1-.91*Math.exp(-((z-.16)**2)*96)*clamp(.79-g*2);
            field[k+3]=255*falloff*lane*(mist+.18*filament*core+.06*scatter*core);
            field[k+4]=255*clamp(.32+f*.9+g*.54-x*.66-y*.22);
          }
          // Emission clouds follow the diagonal band of the Milky Way.
          // Their backlit edges border much darker lanes of cool dust.
          const z=y+x*.75+f*.73+g*.31-.06;
          const fine=sample(u*34+g*6,v*27+f*3)-.5;
          const core=Math.exp(-z*z*5.7);
          const outer=Math.exp(-((x-.56)**2*7+(y+.39)**2*2.7))+
            .91*Math.exp(-((x+.62)**2*9+(y-.53)**2*3.1));
          if(core*falloff<.004)continue;
          const gas=clamp(.49+.87*g+1.15*f+.1*fine);
          const billow=.19+.56*gas+.43*gas*gas;
          const warped=z+.35*g+.051*fine;
          const dust=1-.89*Math.exp(-((warped+.04)**2)*51)*clamp(.8-1.7*g);
          const curls=Math.abs(g+.13+f*.48+.035*fine);
          const rim=clamp(1-14*curls);
          const backlight=Math.exp(-((warped-.16)**2)*72)*(.4+.76*gas);
          const clouds=falloff*(.17+.84*outer)*core;
          const grain=(scatter-.5)*.145+.28*fine;
          const mist=(.74*billow*dust+.26*backlight+grain)*clouds;
          const tracery=(rim*rim+.32*backlight)*clouds*(.94+.37*fine);
          field[k]=255*(1-Math.exp(-1.48*(mist+.46*tracery)));
          field[k+1]=255*clamp(.43+f*.83+g*.44-x*.88-y*.19);
          field[k+2]=255*tracery;
        }
        if(until&&performance.now()>=until)break;
      }
      if(row===height)return field;
    };
  }
  const listeners=new Set();
  // The atlas stores uncoloured samples from cloud(), shared by every
  // palette. Its upper strip holds the slowly varying hue mix, then
  // come the bright knots and the full-resolution density.
  let atlas,brush;
  const masks=[];
  function paint(w,h,read=false) {
    const canvas=document.createElement('canvas');
    canvas.width=w;canvas.height=h;
    return canvas.getContext('2d',{willReadFrequently:read});
  }
  function announce() {
    pending=previewDensity=null;
    for(const listener of listeners)listener();
    listeners.clear();
  }
  function maskFor(x) {
    const w=fullWidth,h=fullHeight;
    const mask=paint(w,h*1.5,true);
    mask.drawImage(atlas,x,0,w,h/2,0,0,w,h/2);
    mask.drawImage(atlas,x,1.5*h,w,h,0,h/2,w,h);
    // Shift red into alpha in one native copy. Destination-in ignores
    // the other channels, and no per-texel loop is needed at startup.
    const frame=mask.getImageData(0,0,w,h*1.5);
    frame.data.copyWithin(3,0);
    mask.putImageData(frame,0,0);
    return mask.canvas;
  }
  function prime(orbits=false) {
    const side=orbits?0:1;
    if(atlas?.width)masks[side]??=maskFor(side*fullWidth);
  }
  function tint(key,orbits) {
    const w=fullWidth,h=fullHeight,side=orbits?0:1,x=side*w;
    const alpha=masks[side]??=maskFor(x);
    const [main,edge]=orbits&&key===6?['#fb6f8e','#5795ff']:palettes[key];
    const c=paint(w,h),b=brush??=paint(w,h);
    b.globalCompositeOperation='copy';
    b.drawImage(alpha,0,0,w,h/2,0,0,w,h);
    b.globalCompositeOperation='source-in';
    b.fillStyle=edge;b.fillRect(0,0,w,h);
    c.fillStyle=main;c.fillRect(0,0,w,h);
    c.drawImage(b.canvas,0,0);
    // Reproduce the original brightness ramp on the full-resolution
    // density. The last additive pass lets bright knots exceed unity.
    b.globalCompositeOperation='copy';
    b.drawImage(c.canvas,0,0);
    b.globalCompositeOperation='multiply';
    b.drawImage(atlas,x,1.5*h,w,h,0,0,w,h);
    c.globalCompositeOperation='source-over';
    c.globalAlpha=orbits?.47:.43;
    c.drawImage(b.canvas,0,0);
    c.globalCompositeOperation='lighter';
    if(orbits){c.globalAlpha=.11;c.drawImage(b.canvas,0,0);}
    c.globalAlpha=1;
    c.drawImage(atlas,x,h/2,w,h,0,0,w,h);
    c.globalCompositeOperation='destination-in';
    c.globalAlpha=(orbits?151:99)/255;
    c.drawImage(alpha,0,h/2,w,h,0,0,w,h);
    return c.canvas;
  }
  const layers='/* nebula layers */';
  if(root.document&&root.Image&&layers.startsWith('data:')){
    atlas=new Image();
    atlas.onload=()=>{
      announce();
      // Retain a single decoded source for both the CPU mask and GPU
      // colour passes, even if the first close-up is minutes later.
      root.createImageBitmap?.(atlas).then(bitmap=>{atlas=bitmap;}).catch(()=>{});
    };
    atlas.onerror=()=>{atlas=null;warm();};
    atlas.src=layers;
  }
  function ready() {return !!(density||atlas?.width);}

  function develop(until) {
    pending??=cloud();
    density=pending(until);
    if(density)announce();
  }
  // Direct links to other scenes can leave the entire density field to be
  // calculated on the first camera switch. Work a few rows at a time while
  // the page is idle. A draw at any point completes the identical field.
  function warm(deadline){
    if(ready())return;
    if(root.document.hidden){
      root.document.addEventListener?.('visibilitychange',()=>warm(),{once:true});
      return;
    }
    const budget=deadline?Math.min(3,deadline.timeRemaining()-1):3;
    if(budget>=1||deadline?.didTimeout)develop(performance.now()+Math.max(1,budget));
    if(!density){
      root.setTimeout(warm,5);
    }
  }
  if(!atlas&&root.document&&root.setTimeout)root.setTimeout(()=>{
    if(!density&&root.requestIdleCallback) root.requestIdleCallback(warm,{timeout:160});
    else warm();
  },160);
  function sheet(key,orbits,live) {
    // When the page opens directly on a moving camera the full turbulence
    // field may still be under construction. Cover those first few frames
    // with a small procedural preview until the atlas resolves.
    const quick=(live||!!atlas)&&!ready();
    const id=key+(orbits?palettes.length:0)+(quick?2*palettes.length:0);
    if(cache.has(id))return cache.get(id);
    if(atlas?.width)return remember(id,tint(key,orbits));
    const width=quick?fullWidth/16:fullWidth,height=quick?fullHeight/16:fullHeight;
    if(!density&&!quick)develop();
    const field=quick?(previewDensity??=cloud(width,height)()):density;
    const layer=document.createElement('canvas');
    layer.width=width; layer.height=height;
    const c=layer.getContext('2d');
    const [main,edge]=orbits&&key===6?['#fb6f8e','#5795ff']:palettes[key];
    const colors=Array.from({length:256},(_,i)=>[0,1,2].map(n=>
      (channel(main,n)*(1-i/255)+channel(edge,n)*i/255)));
    const image=c.createImageData(width,height), pixels=image.data;
    const feather=orbits?.49:.61, peak=orbits?196:248;
    for(let i=orbits?0:3,j=0;i<field.length;i+=5,j+=4) {
      const d=field[i]/255;
      const rgb=colors[field[i+1]];
      const lit=Math.max(0,d-feather);
      const hot=lit*lit*peak+(orbits?field[i+2]*.34:0);
      const gain=orbits ? .53+.58*d : .57+.43*d;
      pixels[j]=rgb[0]*gain+hot;
      pixels[j+1]=rgb[1]*gain+hot;
      pixels[j+2]=rgb[2]*gain+hot;
      pixels[j+3]=d*(orbits?151:99);
    }
    c.putImageData(image,0,0);
    return remember(id,layer);
  }
  function remember(id,layer) {
    if(cache.size>=3) cache.delete(cache.keys().next().value);
    cache.set(id,layer);
    return layer;
  }
  function stars(ctx,w,h,key,orbits) {
    const rand=OrbitaSun.rng(8502+key*109);
    const colors=['#d0e7ff','#f2dbc5','#a0d4f5',palettes[key][0],'#fff4db'];
    const size=Math.max(.65,Math.min(1.6,w/1200,h/560));
    const count=Math.floor(orbits?Math.min(6800,w*h*.0054):Math.min(4900,w*h*.0038));
    for(let i=0;i<count;i++) {
      const x=rand()*w, y=rand()*h;
      const power=rand()**11;
      const r=(orbits ? .27+power*.8 : .25+power*.65)*size;
      const tint=colors[i%colors.length];
      ctx.globalAlpha=orbits ? .16+.44*power+rand()*.4 : .14+.46*power+rand()*.36;
      ctx.fillStyle=tint;
      ctx.fillRect(x,y,r*1.32,r*1.32);
      if (i%137!==12 || x<w*.3 && y<h*.24) continue;
      const length=((orbits ? .56 : .48)+rand()**3)*size;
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
    if(!orbits)return;
    // Young clusters in front of the gas share the same parallax.
    const stars=Math.min(1900,Math.round(w*h*.002));
    for(let i=0;i<stars;i++){
      const sign=i%2?1:-1;
      const t=rand()+rand()+rand()-1.5;
      const x=w*(.5+sign*.297+t*.12);
      const y=h*(.5-sign*.223-t*.074+.13*(rand()+rand()+rand()-1.5));
      const d=(.38+.94*rand()**9)*size;
      ctx.fillStyle=colors[i%colors.length];
      ctx.globalAlpha=.24+.52*rand();
      ctx.fillRect(x,y,d,d);
    }
  }
  function draw(ctx,w,h,key,orbits=false,live=false) {
    ctx.save();
    ctx.globalCompositeOperation='lighter';
    ctx.save();
    if (key%3===1) {ctx.translate(w,0);ctx.scale(-1,1);}
    if (key%3===0) {ctx.translate(w,h);ctx.scale(-1,-1);}
    if(orbits&&h>w*1.04) {
      ctx.transform(0,1,1,0,0,0);
      ctx.drawImage(sheet(key,true,live),0,0,h,w);
    }else ctx.drawImage(sheet(key,orbits,live),0,0,w,h);
    ctx.restore();
    stars(ctx,w,h,key,orbits);
    ctx.restore();
  }
  root.OrbitaNebula={draw,palette,ready,prime,
    notify(fn){listeners.add(fn);return ()=>listeners.delete(fn);}};
})(globalThis);
