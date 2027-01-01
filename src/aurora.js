/* A fjord at night. All layers share a vanishing point and move with the
   camera, ordered by distance. The sky and water are functions of time,
   so playing a frame again also restores the waves and the ice. */
(function polar(root) {
  'use strict';
  const {min,max,sin,cos,sqrt,round}=Math;
  const keys=['far','near','left','right'];
  function pose(f){
    const w=f.w,h=f.h,t=f.reduce?0:(f.time||0);
    const pan=(f.x||0)+.33*sin(f.spin||0);
    const zoom=(f.zoom||1)-1;
    const slide=.062*pan+.024*sin(t*.126)+.014*sin(t*.29-.64);
    const dy=.064*(f.y||0)+zoom*.043;
    const shore=(.68+dy+.0075*sin(t*.21))*h;
    const a=1+.37*zoom+.047*sin(t*.16-.54);
    const b=1+.52*zoom+.065*sin(t*.145-.29);
    const range=(k,drift)=>[w*(.5+drift-.70*k),shore-.42*h*k,w*1.40*k,.42*h*k];
    function cliff(side) {
      const wind=.47*t+side*1.23;
      const travel=.5+.5*sin(wind);
      const k=1+.41*zoom+.095*travel;
      const edge=side*(.018-.088*travel-.037*zoom)+.99*slide+.028*sin(t*.33);
      const x=side===1?edge-.25*k:1+edge-.23*k;
      return [x*w,shore-.42*h*k+h*(.013+.033*travel),.48*w*k,.68*h*k];
    }
    return {shore,far:range(a,slide*.63),near:range(b,slide),left:cliff(1),right:cliff(-1)};
  }

  class Aurora {
    static factory=polar;
    static terrain=root.OrbitaFjord;
    static pose=pose;
    bakeArgs(size,fixed=false) {
      if(this.gpu===undefined) {
        try {this.gpu=root.OrbitaBoreal?.()||null;}
        catch {this.gpu=null;}
      }
      return fixed?size:[...size,true];
    }
    build(w,h,dpr=1,fast=false) {
      const ratio=min(dpr,1.8,sqrt(1680000/(w*h)),4096/(w*1.4),4096/(h*.68));
      this.release();
      this.layers=root.OrbitaFjord(max(2,round(w*ratio)),max(2,round(h*ratio)),fast);
      this.size=[w,h,dpr];
    }
    tiles(transfer) {
      const layers={};
      for(const key of keys){
        // A texture backed by a worker's GPU context can become invalid
        // between worker termination and the first WebGL upload.
        const c=this.layers[key];
        layers[key]=c.getContext('2d').getImageData(0,0,c.width,c.height);
        transfer.push(layers[key].data.buffer);
      }
      return {layers,size:this.size};
    }
    install({layers,size}) {
      for(const key of keys) {
        const pixels=layers[key];
        if(!pixels.data)continue;
        const c=document.createElement('canvas');
        c.width=pixels.width;c.height=pixels.height;
        c.getContext('2d').putImageData(pixels,0,0);
        layers[key]=c;
      }
      this.release();
      this.layers=layers;this.size=size;
    }
    release() {
      if(!this.layers)return;
      for(const key of keys) {
        const c=this.layers[key];
        if(c?.close)c.close();
        else if(c)c.width=c.height=1;
      }
      this.layers=null;this.size=null;
    }
    draw(c,f) {
      const {w,h,dpr=1}=f;
      if(!(w>0&&h>0))return;
      if(!this.size||this.size[0]!==w||this.size[1]!==h||this.size[2]!==dpr)this.build(w,h,dpr);
      const camera=pose(f);
      if(this.gpu!==null) {
        try {
          if(this.gpu===undefined)this.gpu=root.OrbitaBoreal?.()||null;
          if(this.gpu) {
            const ready=this.gpu.draw(c,f,this.layers,camera);
            if(ready)return;
            if(ready===null)return false;
          }
        }catch(error){
          console.warn('Using the Canvas sky',error);
          this.gpu?.dispose();
          this.gpu=null;
        }
      }
      this.canvas??=root.OrbitaIceLight();
      this.canvas.draw(c,f,this.layers,camera);
    }
    dispose() {
      this.release();
      this.gpu?.dispose();
      this.canvas?.dispose();
      this.gpu=this.canvas=undefined;
    }
  }
  root.OrbitaAurora=Aurora;
  return Aurora;
})(window);
