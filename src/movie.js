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
      const match=document.getElementById('theme').textContent.match(/url\((data:image\/png;base64,[A-Za-z0-9+/=]+)\)/);
      if (!match) throw new Error('В сборке отсутствует звёздное небо');
      image=new Image();
      image.src=match[1];
    }
    await Promise.all([image.decode(),document.fonts.load('46px Prata','Орбита')]);
    return image;
  }

  function backdrop(w,h,img) {
    const bg=surface(w,h);
    const c=bg.getContext('2d',{alpha:false});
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
    c.save();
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

  async function create({piece,events,canvas,seconds,mode='constellation',camera,titled=true}) {
    const {width:w,height:h}=canvas;
    const vertical=h>w;
    const background=backdrop(w,h,await artwork());
    const c=canvas.getContext('2d',{alpha:false});
    const holder=document.createElement('div');
    const viewHeight=vertical?(titled?790:872):(titled?610:704);
    const viewTop=vertical?(titled?136:200):(titled?1:-8);
    // Portrait prints keep the rings broad enough to see the innermost moon.
    const view=surface(w,viewHeight);
    holder.append(view);
    const sky=new OrbitaSky(holder,{
      invalidate(){},readOnly:true,renderSize:{clientWidth:w,clientHeight:viewHeight,vertical}
    });
    sky.mode=mode;
    sky.setView(camera,true);
    sky.load(piece);
    const lettering=surface(w,h);
    if (titled) title(lettering.getContext('2d'),piece.name,w,vertical?1020:630,vertical);
    const levels=new Map();
    let next=0, previous=-1;
    function draw(time) {
      if (time<previous) {
        levels.clear(); sky.clear(); next=0;
      }
      previous=time;
      while (next<events.length && events[next].time<=time+1e-8) {
        const event=events[next++];
        sky.flash(event.id,!!event.loop,event.time*1000);
        levels.set(event.id,event.time);
      }
      sky.draw(time*piece.bpm/60,time,time*1000);
      c.drawImage(background,0,0);
      c.drawImage(view,0,viewTop);
      if (titled) {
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
    return {canvas,draw};
  }
  window.OrbitaMovie={create};
})();
