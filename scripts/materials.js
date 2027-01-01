/* Build-time only. Make small maps from Orbita's own procedural materials.
   Layout in the 1024 px sheet: two rows of equirectangular maps, eight
   keyboard icons, the corona, plasma, tumbling rocks and shaded CPU views.
   Photos and full-resolution movies still use the original renderers. */
async () => {
  const page=document.createElement('canvas');
  page.width=1024;
  page.height=1536;
  const c=page.getContext('2d');
  const {texture,bodies}=window.materials;
  for(let id=0;id<8;id++) {
    const {tex,colors,stride}=texture(id,bodies[id].w);
    const {w}=bodies[id],step=w/256;
    const frame=c.createImageData(256,128),data=frame.data;
    const sea=id===2||id===3;
    for(let y=0,d=0;y<128;y++) for(let x=0;x<256;x++,d+=4){
      const offset=(y*w+x)*step*stride;
      let red=0,green=0,blue=0;
      for(let j=0;j<step;j++)for(let i=0;i<step;i++) {
        const p=offset+(j*w+i)*stride;
        const tone=Math.round(tex[p])*3;
        const cloud=sea?tex[p+1]:0;
        const bump=stride===4?Math.max(.5,Math.min(1.37,1-.48*tex[p+1]-.31*tex[p+2])):1;
        const fire=id===1?tex[p+3]*74:0;
        red+=bump*(colors[tone]*(1-cloud)+255*cloud)+fire;
        green+=bump*(colors[tone+1]*(1-cloud)+247*cloud)+fire*.28;
        blue+=bump*(colors[tone+2]*(1-cloud)+(id===2?214:237)*cloud);
      }
      data[d]=red/(step*step);data[d+1]=green/(step*step);data[d+2]=blue/(step*step);
      data[d+3]=255;
    }
    c.putImageData(frame,256*(id%4),128*(id>>2));
    PlanetArt.draw(c,id,64+id*128,296,id===4?24:29,-.72,-.69,0);
    // Fallback for devices with neither an accelerated JS engine nor WebGL.
    // Successive illuminations are 36 degrees apart in the plane of the sky.
    for(let i=0;i<10;i++){
      const angle=Math.PI*i/5;
      PlanetArt.draw(c,id,52+102*i,816+96*id,id===4?22:34,Math.cos(angle),Math.sin(angle),0);
    }
  }
  // The live stage is transparent. Opaque black adds alpha too, hiding
  // the stars behind the four corners of the glow.
  c.drawImage(sunLayers.corona(),0,336,432,432);
  const surface=sunLayers.plasma();
  for(let i=0;i<3;i++)c.drawImage(sunLayers.rotate(surface,192,i*18),440+i*192,336);
  const rocks=new OrbitaBelt();
  for(let j=0;j<2;j++)for(let id=0;id<6;id++){
    const x=440+96*id,y=528+j*120;
    for(let k=0;k<2;k++){
      const image=rocks.render(id,160,(k*.36+j*.18+id*.234)%1,-.95,0,j?-.52:.16);
      if(k===0)c.drawImage(image.canvas,x,y,96,96);
      else c.drawImage(image.canvas,x+32,y+96,24,24);
    }
  }
  rocks.dispose();
  const url=URL.createObjectURL(await new Promise(ok=>page.toBlob(ok,'image/webp',.73)));
  Object.assign(document.createElement('a'),{href:url,download:'materials.webp'}).click();
}
