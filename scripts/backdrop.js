/* Re-encode the existing site asset for delivery. Compare with the
   uncompressed RGB data at the same resolution before saving the preview. */
async (quality) => {
  const img=new Image();
  img.src=URL.createObjectURL(document.querySelector('input').files[0]);
  await img.decode();
  const c=document.createElement('canvas');
  c.width=img.naturalWidth;
  c.height=img.naturalHeight;
  const ctx=c.getContext('2d',{alpha:false,willReadFrequently:true});
  if(c.width!==1672||c.height!==941)throw Error('sky dimensions');
  ctx.drawImage(img,0,0);
  const a=ctx.getImageData(0,0,c.width,c.height).data;
  const data=await new Promise(ok=>c.toBlob(ok,'image/webp',quality));
  if(!data||data.type!=='image/webp')throw Error('WebP required');
  const url=URL.createObjectURL(data);
  img.src=url;
  await img.decode();
  ctx.drawImage(img,0,0);
  const b=ctx.getImageData(0,0,c.width,c.height).data;
  let square=0,miss=0,stars=0,max=0,mse=0;
  for(let i=0;i<a.length;i+=4) {
    for(let j=0;j<3;j++)square+=(a[i+j]-b[i+j])**2;
    const y=.2126*a[i]+.7152*a[i+1]+.0722*a[i+2];
    const y1=.2126*b[i]+.7152*b[i+1]+.0722*b[i+2];
    const diff=Math.abs(y-y1);
    mse+=diff*diff;max=Math.max(max,diff);
    if(y>140){stars++;if(y1<.85*y)miss++;}
  }
  const db=v=>Math.round(100*Math.log10(255*255/v))*.1;
  const rgb=db(square/(a.length*.75)),luma=db(mse/(a.length*.25));
  Object.assign(document.createElement('a'),{href:url,download:'sky.webp'}).click();
  return {bytes:data.size,rgb,luma,stars,miss,max:Math.round(max)};
}
