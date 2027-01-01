/* A movie owns a separate sky. Its clock is a frame index, so real-time
   playback, scrolling and resizing the export dialog cannot move its stars. */
(function() {
  'use strict';
  function surface(w,h) {
    const canvas=document.createElement('canvas');
    canvas.width=w; canvas.height=h;
    return canvas;
  }

  let image;
  async function artwork() {
    if (!image) {
      const match=document.getElementById('theme').textContent.match(/url\((data:image\/(?:webp|png);base64,[A-Za-z0-9+/=]+)\)/);
      if (!match) throw new Error('В сборке отсутствует звёздное небо');
      image=new Image();
      image.src=match[1];
    }
    await Promise.all([image.decode(),document.fonts.load('46px Prata','Орбита')]);
    return image;
  }

  function backdrop(w,h,img,bg=surface(w,h)) {
    const c=bg.getContext('2d',{alpha:false});
    c.save();
    const scale=Math.max(w/img.naturalWidth,h/img.naturalHeight);
    const iw=img.naturalWidth*scale, ih=img.naturalHeight*scale;
    c.drawImage(img,(w-iw)/2,(h-ih)/2,iw,ih);
    const g=c.createLinearGradient(0,0,0,h);
    g.addColorStop(0,'#00030b99');
    g.addColorStop(.24,'#05080f10');
    g.addColorStop(.63,'#05080f18');
    g.addColorStop(.96,'#03060bc9');
    c.fillStyle=g;
    c.fillRect(0,0,w,h);
    c.translate(w*.5,h*.47);c.scale(w*.75,h*.8);
    const edge=c.createRadialGradient(0,0,.2,0,0,1);
    edge.addColorStop(0,'#060a1400');
    edge.addColorStop(1,'#01020597');
    c.fillStyle=edge;
    c.fillRect(-1,-1,2,2);
    c.restore();
    return bg;
  }

  // Break at the nearest whitespace to the visual centre of a long title.
  function title(c,name,w,y,vertical) {
    const max=w*(vertical?.84:.74);
    let size=vertical?54:47;
    c.font=size+'px Prata,serif';
    let lines=[name];
    if (vertical && c.measureText(name).width>max*1.1) {
      const chars=Array.from(name);
      const positions=chars.map((ch,i)=>ch===' '?i:0).filter(i=>i>chars.length*.29 && i<chars.length*.71);
      const split=positions.sort((a,b)=>Math.abs(a-chars.length/2)-Math.abs(b-chars.length/2))[0]||Math.ceil(chars.length/2);
      lines=[chars.slice(0,split).join('').trim(),chars.slice(split).join('').trim()];
    }
    const width=Math.max(...lines.map(line=>c.measureText(line).width));
    size=Math.min(size,size*max/width);
    c.font=size+'px Prata,serif';
    c.textAlign='center';
    c.fillStyle='#fff7e9';
    c.shadowColor='#03050a'; c.shadowBlur=15;
    lines.forEach((line,i)=>c.fillText(line,w/2,y+size*(.32+(i-(lines.length-1)/2)*1.32),max));
    c.shadowBlur=0;
  }

  // A miniature score under the title. Each bead follows a real onset.
  function beads(c,planets,levels,w,y,now) {
    const distance=w>1000?26:32;
    const edge=distance*(planets.length-1)/2;
    const centre=w*.5;
    c.save();
    for (const sign of [-1,1]) {
      const line=c.createLinearGradient(centre+sign*(edge+17),0,centre+sign*(edge+108),0);
      line.addColorStop(0,'#e7c4919f');
      line.addColorStop(1,'#e7c49100');
      c.fillStyle=line;
      c.fillRect(centre+sign*(edge+17),y-.5,sign*91,1);
    }
    for (const [i,p] of planets.entries()) {
      const x=centre-edge+i*distance;
      const age=now-(levels.get(p.id)??-10);
      const value=age>=0?Math.exp(-age*3.1):0;
      const color=PlanetArt.color(p.id);
      if (value>.02) {
        const g=c.createRadialGradient(x,y,0,x,y,18);
        g.addColorStop(0,color);g.addColorStop(1,color+'00');
        c.globalAlpha=value*.8;
        c.fillStyle=g;c.fillRect(x-18,y-18,36,36);
      }
      c.globalAlpha=(p.muted||!p.volume)?.16:.67+value*.32;
      c.fillStyle=color;
      c.beginPath();c.arc(x,y,2.4+value*2.7,0,Math.PI*2);c.fill();
    }
    c.restore();
  }

  // Cut on a downbeat where the tempo allows it. Crossfades end just
  // after the attack. At most two scenes need drawing for a given frame.
  function itinerary(seconds,piece) {
    const bar=60*(piece.meter||4)/piece.bpm;
    const n=OrbitaScene.names.length;
    const steps=seconds/bar>=2*n?bar:seconds/bar>=n?bar/2:bar/4;
    return OrbitaScene.names.map((scene,i)=>({
      scene,at:Math.round(seconds*i/(n*steps))*steps
    }));
  }

  async function create({piece,events,canvas,seconds,mode='constellation',camera,titled=true,tour=false,reserve}) {
    const {width:w,height:h}=canvas;
    const vertical=h>w;
    const shots=tour?itinerary(seconds,piece):[{at:0,scene:OrbitaScene.valid(camera?.scene)?camera.scene:'orbits'}];
    await Promise.all(shots.map(shot=>OrbitaScene.preload(shot.scene)));
    const background=shots.some(s=>s.scene==='orbits')?backdrop(w,h,await artwork()):null;
    if(background)await OrbitaDebris.ready();
    const c=canvas.getContext('2d',{alpha:false});
    const lettering=surface(w,h);
    if (titled) title(lettering.getContext('2d'),piece.name,w,vertical?1020:630,vertical);
    const levels=new Map();
    let next=0, previous=-1, reserved=-Infinity;
    function open(shot) {
      reserve?.();
      // The planet paths clear the lettering. The horizon and gas clouds
      // cover the whole frame even in a vertical movie.
      const inset=shot.scene==='orbits'&&titled;
      const top=inset&&vertical?104:0;
      const bottom=inset?(vertical?307:114):0;
      const holder=document.createElement('div');
      const view=shot.view=surface(w,h);
      holder.append(view);
      const sky=shot.sky=new OrbitaScene(holder,{
        invalidate(){},readOnly:true,renderSize:{clientWidth:w,clientHeight:h-top-bottom,top,bottom,vertical}
      });
      sky.mode=mode;
      const prefs=tour?{...camera,x:0,y:0,spin:0,zoom:1,speed:1,calm:false}:camera;
      sky.setView({...prefs,scene:shot.scene},true);
      sky.load(piece);
      shot.next=0;
    }
    function close(shot) {
      if(!shot.sky) return;
      shot.sky.dispose();
      shot.sky.space.width=shot.sky.space.height=1;
      shot.view.width=shot.view.height=1;
      shot.sky=shot.view=null;
    }
    function paint(shot,time,opacity,scale) {
      if(!shot.sky) open(shot);
      const {sky,view,scene}=shot;
      while (shot.next<next) {
        const e=events[shot.next++];
        if(e.time>time-5.2) sky.flash(e.id,!!e.loop,e.time*1000,e);
      }
      const dt=time-shot.at;
      const travel=!tour?time:scene==='galaxy'?8+dt*1.86:scene==='planet'?1+dt*1.53:time;
      if(tour&&!sky.motion.matches) {
        if(scene==='galaxy') {
          sky.aimAt.x=.83*Math.cos(dt*.35);
          sky.aimAt.y=-.12+.31*Math.sin(dt*.55);
          sky.aimAt.zoom=1.02+.14*Math.sin(.28*dt-.7);
        } else if (scene==='planet') {
          sky.aimAt.y=.32*Math.sin(dt*.48-.96);
          sky.aimAt.zoom=.85+.25*(.5+.5*Math.sin(.46*dt-1.42));
        } else if (scene==='aurora') {
          sky.aimAt.x=.67*Math.sin(.28*dt-1);
          sky.aimAt.zoom=1+.09*Math.sin(.29*dt-.68);
        } else if (scene==='nursery') {
          sky.aimAt.x=.52*Math.sin(dt*.33-1.11);
          sky.aimAt.y=.32*Math.cos(dt*.5);
          sky.aimAt.zoom=1.02+.13*Math.sin(.28*dt-.32);
        } else if (scene==='ocean') {
          sky.aimAt.x=.59*Math.sin(.29*dt-.96);
          sky.aimAt.y=.23*Math.cos(.38*dt+.71);
          sky.aimAt.zoom=1.06+.08*Math.sin(.41*dt-1.41);
        } else if (scene==='horizon') {
          sky.aimAt.x=.57*Math.cos(.42*dt);
          sky.aimAt.y=.2+.23*Math.sin(.41*dt-.87);
          sky.aimAt.zoom=.94+.2*(.5-.5*Math.cos(.51*dt));
        } else if (scene==='rise') {
          sky.aimAt.x=.69*Math.sin(.31*dt-.86);
          sky.aimAt.y=.25*Math.sin(.23*dt+.45);
          sky.aimAt.zoom=.96+.14*(.5-.5*Math.cos(.46*dt));
        }
      }
      sky.draw(time*piece.bpm/60,travel,time*1000);
      c.save();
      c.globalAlpha=opacity;
      c.translate(w*.5,h*.5);
      c.scale(scale,scale);
      c.translate(-w*.5,-h*.5);
      if(scene==='orbits')c.drawImage(background,0,0);
      c.drawImage(view,0,0);
      c.restore();
    }
    function draw(time) {
      if (time<previous) {
        levels.clear();next=0;
        for(const shot of shots) {
          shot.sky?.clear();
          shot.next=0;
        }
      }
      previous=time;
      if(reserve&&performance.now()-reserved>900){reserve();reserved=performance.now();}
      while (next<events.length && events[next].time<=time+1e-8) {
        const event=events[next++];
        levels.set(event.id,event.time);
      }
      const duration=Math.min(1.33,seconds*.061);
      let i=0;
      while(i+1<shots.length&&time>=shots[i+1].at+.32*duration) i++;
      const a=shots[i],b=shots[i+1];
      const u=b?Math.max(0,Math.min(1,(time-b.at)/duration+.68)):0;
      const mix=u*u*u*(10-15*u+6*u*u);
      for(const s of shots) if(s!==a&&s!==b)close(s);
      paint(a,time,1,1+mix*.19);
      if(mix>0) paint(b,time,mix,1+.065*(1-mix));
      if (titled) {
        const shade=c.createLinearGradient(0,.61*h,0,h);
        shade.addColorStop(0,'#03050a00');shade.addColorStop(1,'#03050aec');
        c.fillStyle=shade;c.fillRect(0,0,w,h);
        c.drawImage(lettering,0,0);
        beads(c,piece.planets,levels,w,vertical?1134:687,time);
      }
      if (seconds-time<1.6) {
        const f=Math.max(0,(seconds-time)/1.6);
        c.globalAlpha=1-f*f*(3-2*f);
        c.fillStyle='#04070c';c.fillRect(0,0,w,h);
        c.globalAlpha=1;
      }
    }
    function dispose(){
      shots.forEach(close);
      lettering.width=lettering.height=1;
      if(background)background.width=background.height=1;
    }
    return {canvas,draw,dispose};
  }

  // Capture the camera, note envelopes and time once. Changing aspect
  // ratio reprojects the same instant even when the song has moved on.
  function exposure(s,clock,overlay) {
    const now=performance.now();
    const beat=clock.beat,seconds=clock.seconds;
    const {scene,mode,planet,elapsed}=s,reduce=s.motion.matches;
    const score=OrbitaScore.clone(s.score);
    const pose={...s.viewpoint()},view={...s.view,scene,planet,calm:reduce};
    const pulses=new Map(s.pulses),strength=s.strength.slice();
    const lights=new Map(s.lights.notes),links=s.lights.links.slice();
    const hits=s.hits.map(hit=>({...hit})),energy=s.energy.slice();
    const focus=scene==='planet'?planet:s.pointed;
    return async (w,h,signal) => {
      const canvas=surface(w,h),c=canvas.getContext('2d',{alpha:false});
      try {
        if(scene==='orbits') {
          await OrbitaDebris.ready();
          backdrop(w,h,await artwork(),canvas);
          const holder=document.createElement('div'),target=surface(w,h);
          holder.append(target);
          const sky=new OrbitaScene(holder,{invalidate(){},readOnly:true,
            renderSize:{clientWidth:w,clientHeight:h,vertical:h>w,photo:true}});
          try {
            sky.mode=mode;
            sky.setView(view,true);
            sky.load(score);
            sky.pulses=new Map(pulses);sky.strength.set(strength);
            sky.lights.notes=new Map(lights);sky.lights.links=links.slice();
            sky.draw(beat,seconds,now);
            c.drawImage(target,0,0);
          } finally {
            sky.dispose();
            for(const image of [target,sky.space])image.width=image.height=1;
          }
        } else {
          await OrbitaScene.preload(scene);
          const renderer=OrbitaScene.renderer(scene);
          try {
            await window.OrbitaScenery?.warm(renderer,w,h,signal);
            if(signal?.aborted)throw new DOMException('Exposure cancelled','AbortError');
            renderer.draw(c,{w,h,dpr:1,score,mode,beat,now,time:elapsed,reduce,
              hits,energy,focus,fixed:true,...pose});
          } finally {renderer.dispose?.();}
        }
        overlay?.(c,w,h);
        return await new Promise((ok,no)=>canvas.toBlob(blob=>blob?ok(blob):no(Error('PNG')),'image/png'));
      } finally {canvas.width=canvas.height=1;}
    };
  }
  window.OrbitaMovie={create,exposure};
})();
