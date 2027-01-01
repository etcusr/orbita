/* Build-time only. Each half of the sheet uses the same procedural sky
   as the fallback. Preserve luminance at full resolution and subsample
   the slower hue transitions vertically. Keep the maps uncoloured so
   the player can still follow each key, including user scores. */
async () => {
  const {cloud,fullWidth:w,fullHeight:h}=window.nebulaLayers;
  const field=cloud()();
  const layer=(width,height)=>{
    const canvas=document.createElement('canvas');
    canvas.width=width;canvas.height=height;
    return canvas.getContext('2d',{alpha:false});
  };
  const page=layer(2*w,h*2.5),source=layer(w,h);
  const frame=source.createImageData(w,h),pixels=frame.data;
  for(const orbits of [true,false]){
    const x=orbits?0:w;
    for(let channel=0;channel<3;channel++){
      for(let i=orbits?0:3,p=0;i<field.length;i+=5,p+=4){
        const d=field[i]/255;
        const lit=Math.max(0,d-(orbits?.49:.61));
        const hot=lit*lit*(orbits?196:248)+(orbits?field[i+2]*.34:0);
        const value=channel===0?field[i+1]:channel===1?hot:field[i];
        pixels[p]=pixels[p+1]=pixels[p+2]=value;
        pixels[p+3]=255;
      }
      source.putImageData(frame,0,0);
      if(channel===0) page.drawImage(source.canvas,x,0,w,h/2);
      else page.drawImage(source.canvas,x,(channel-.5)*h,w,h);
    }
  }
  const blob=await new Promise(done=>page.canvas.toBlob(done,'image/webp',.88));
  if(blob?.type!=='image/webp')throw Error('WebP unavailable');
  const url=URL.createObjectURL(blob);
  Object.assign(document.createElement('a'),{href:url,download:'nebula.webp'}).click();
  setTimeout(()=>URL.revokeObjectURL(url),20000);
}
