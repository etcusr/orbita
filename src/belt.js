/* A spinning belt of minor planets. In the body's own coordinates each
   horizontal cut is a closed, irregular contour. Rotation changes the
   silhouette, surface visibility, relief lighting and the shadow map. */
(function(root) {
  'use strict';
  const {sin,cos,sqrt,max,min,ceil,floor,abs,imul}=Math;
  const tau=Math.PI*2,unit=16384;
  const sat=x=>min(1,max(0,x));
  const cubic=x=>x*x*(3-2*x);
  function hash(x) {
    x=imul(x^(x>>>16),0x7feb352d);
    x=imul(x^(x>>>15),0x846ca68b);
    return (x^(x>>>16))>>>0;
  }
  function random(seed){
    let value=seed;
    return ()=>{ value=imul(value,1664525)+1013904223>>>0;return value/4294967296; };
  }
  const randomStone=random(4576);
  const field=Float32Array.from({length:32768},()=>randomStone()-.5);
  function noise(x,y,n,m,offset){
    x*=n;y*=m;
    const i=floor(x),j=floor(y);
    const u=cubic(x-i),v=cubic(y-j);
    const a=offset+j*229;
    const l=a+(i&(n-1)),r=a+((i+1)&(n-1));
    return (field[l&32767]*(1-u)+field[r&32767]*u)*(1-v)
      +(field[(l+229)&32767]*(1-u)+field[(r+229)&32767]*u)*v;
  }

  // Polar and equatorial radii, squareness of the ends, waist, erosion,
  // warmth of the exposed rock, and colour of the unlit regolith.
  const varieties=[
    [.76,1.05,.86,2.4,.035,.92, 250,212,166, 35,41,57],
    [.95,.73,.92,2.5,.086,1.23, 254,175,121, 37,35,45],
    [.71,.96,1.02,3.8,.012,1.10, 248,229,205, 37,48,65],
    [.99,.67,.63,2.3,.337,1.17, 246,186,141, 41,35,46],
    [.82,1.02,.92,2.1,.00,1.31, 218,215,208, 33,41,63],
    [.61,.91,1.07,3.1,.076,1.12, 255,197,135, 38,39,49]
  ];

  // A bowl surrounded by an irregular ejecta ridge. Write in the material
  // coordinates so even very small pits stay attached to the rotating rock.
  function impacts(radial,stone,w,h,type){
    const rng=random(8421+type*43);
    for(let i=0;i<148;i++) {
      const large=i<5;
      const cx=(large?(i+.21+.52*rng())/5:rng())*w;
      const cy=h*(large?.21+.58*rng():.09+.82*rng());
      const size=(large?.144+.143*rng():.022+.152*rng()/sqrt(1+(i-5)*.11));
      const rx=w*size/(tau*.81),ry=h*size*.61*(.83+.31*rng());
      const depth=size*(.269+.065*rng());
      if (min(rx,ry)<.86) continue;
      const X=floor(cx),Y=floor(cy),shear=sin(i*4.12)*.172;
      const L=radial[Y*w+(floor(cx-rx)&(w-1))],R=radial[Y*w+(floor(cx+rx)&(w-1))];
      const U=radial[max(0,floor(cy-ry))*w+X],D=radial[min(h-1,floor(cy+ry))*w+X];
      const datum=(L+R+U+D)*.25;
      for(let y=max(0,floor(cy-1.42*ry));y<=min(h-1,cy+1.42*ry);y++){
        const dy=(y-cy)/ry;
        for(let x=floor(cx-1.42*rx);x<=cx+1.42*rx;x++){
          const dx=(x-cx)/rx;
          const k=y*w+(x&(w-1));
          const t=sqrt(dx*dx+dy*dy+shear*dx*dy)+.054*(stone[k]-.64);
          if (t>1.38) continue;
          const bowl=1-cubic(sat((t-.14)/.87));
          const rim=1-cubic(sat(abs(t-.94)/.26));
          const floorR=datum+.5*((R-L)*dx+(D-U)*dy);
          radial[k]+=depth*(.31*rim-bowl)+(floorR-radial[k])*.61*cubic(sat((1.1-t)*1.8));
          stone[k]*=1-.36*bowl+rim*.25;
        }
      }
    }
  }

  function crust(type,d) {
    const profile=varieties[type];
    const [height,wide,deep,exponent,pinch,erosion]=profile;
    const scale=d*.45;
    const h=2*max(4,Math.round(scale*height));
    const w=d*1.6;
    const rng=random(506+type*781);
    const planes=new Float32Array(13*4);
    for(let i=0;i<13;i++){
      const a=tau*(i+rng())/13;
      planes.set([sin(a),cos(a),(rng()-.5)*.82,.79+.27*rng()],i*4);
    }
    const radial=new Float32Array(w*h),stone=new Float32Array(w*h);
    const roll=rng()*tau, salt=type*3137+407;
    const radii=new Float32Array(h),caps=new Float32Array(h);
    for(let j=0;j<h;j++){
      const v=(j+.5)/h,y=v*2-1;
      const waist=1-pinch*max(0,1-(y+.127)**2*5.82)**2;
      caps[j]=(1-abs(y)**exponent)**(1/exponent);
      radii[j]=caps[j]*waist*(.98+.114*sin(y*2.7+roll));
    }
    const edge=new Float32Array(26);
    for(let i=0;i<w;i++){
      const u=i/w, sx=sin(tau*u),sz=cos(tau*u);
      const oval=1/sqrt((sx/wide)**2+(sz/deep)**2);
      let count=0;
      for(let f=0;f<planes.length;f+=4){
        const projection=planes[f]*sx+planes[f+1]*sz;
        if(projection*oval*1.1<planes[f+3]-abs(planes[f+2]))continue;
        edge[count++]=planes[f+3]/projection;
        edge[count++]=planes[f+2]/projection;
      }
      for(let j=0;j<h;j++) {
        const k=j*w+i,v=(j+.5)/h,y=v*2-1,cap=caps[j];
        let width=oval*radii[j];
        for(let f=0;f<count;f+=2) width=min(width,edge[f]-edge[f+1]*y);
        const mass=noise(u,v,8,4,salt), ridge=noise(u,v,16,7,salt+76);
        const bend=u+.041*mass+.012*ridge;
        const v1=v+.083*ridge+.054*mass;
        const plate=noise(bend,v1,32,14,salt+100);
        const chip=noise(u,v1,64,32,salt+531);
        const gravel=noise(bend,v,128,64,salt+871);
        const sand=noise(u,v,256,128,salt+540);
        const fault=1-sat(abs(ridge+.41*plate+.2*chip+.11*mass)*11);
        const ridgeLine=abs(plate+.47*chip+.26*gravel);
        const bed=.166*mass+.088*ridge+.053*ridgeLine+.029*chip+.014*gravel+.007*sand;
        radial[k]=width/cap+erosion*(bed-.019*fault);
        stone[k]=.715+.29*mass+.22*plate+.25*chip+.25*gravel+.21*sand-.26*fault;
      }
    }
    return {w,h,roll,radial,stone};
  }

  // Subdivide the larger relief twice. New fragments contain higher
  // frequencies only, anchored to the same material for all camera sizes.
  function refine(type,smaller,close) {
    const {w:W,h:H,radial:r,stone:s,roll}=smaller;
    const w=2*W,h=close?2*Math.round(H*.8):2*H;
    const radial=new Float32Array(w*h),stone=new Float32Array(w*h);
    const scale=1.93*varieties[type][5]/w;
    const offset=2167*type+w*11;
    for(let j=0;j<h;j++){
      const t=(j+.5)*H/h-.5,y=floor(t),u=t-y,v=1-u;
      const p=max(0,y)*W,q=min(H-1,y+1)*W;
      let a=v*r[p]+u*r[q],b=v*s[p]+u*s[q];
      const row=j*w;
      for(let i=0;i<W;i++){
        const right=(i+1)&(W-1);
        const c=v*r[p+right]+u*r[q+right];
        const e=v*s[p+right]+u*s[q+right];
        const k=row+i*2;
        const n=(k+offset+23*j)&32767;
        const chip=field[n],grit=field[(n+1)&32767];
        radial[k]=a+chip*scale;
        radial[k+1]=.5*(a+c)+grit*scale;
        stone[k]=b+chip*.129;
        stone[k+1]=.5*(b+e)+grit*.129;
        a=c;b=e;
      }
    }
    return {roll,w,h,radial,stone};
  }

  function rock(type,d,surface) {
    const {w,h}=surface,profile=varieties[type],scale=d*.45;
    const xDir=new Float32Array(w),zDir=new Float32Array(w);
    // Positions, normals and two material channels share signed Q14 storage.
    const table=new Int16Array(7*w*h),center=new Float32Array(2*h);
    for(let i=0;i<w;i++){
      const u=tau*i/w;
      xDir[i]=sin(u);zDir[i]=cos(u);
    }
    return {model:{d,h,w,scale,profile,center,table,gain:0},
      type,surface,xDir,zDir,phase:0,row:0,extent:0};
  }

  function positions(task) {
    const {xDir,zDir,surface,model}=task;
    const {w,h,profile,center,scale,table}=model;
    const {radial,roll}=surface;
    const last=min(h,task.row+64);
    let extent=task.extent;
    for(let j=task.row;j<last;j++){
      const v=(j+.5)/h,y=v*2-1;
      const cap=(1-abs(y)**profile[3])**(1/profile[3]);
      const x=center[2*j]=.097*sin(v*4.4+roll)+.104*(v-.5);
      const z=center[2*j+1]=.078*cos(v*5.7+roll);
      for(let i=0;i<w;i++){
        const k=j*w+i,r=max(.035,cap*radial[k]);
        const sx=xDir[i]*r,sz=zDir[i]*r;
        table[k*7]=sx*unit;
        table[k*7+1]=sz*unit;
        extent=max(extent,(sx+x)**2+(sz+z)**2);
      }
    }
    task.row=last;task.extent=extent;
    if(last===h) {
      model.gain=scale/max(.981,sqrt(extent));
      for(let i=0;i<center.length;i++) center[i]*=model.gain;
      task.phase=2;task.row=0;
    }
  }

  function advance(task) {
    const {model,surface}=task;
    const {radial,stone}=surface;
    const {w,h,center,scale,table,gain}=model;
    if(task.phase===0){
      impacts(radial,stone,w,h,task.type);
      task.phase=1;return false;
    }
    if(task.phase===1){positions(task);return false;}
    const ratio=gain/unit,last=min(h,task.row+36);
    // Neighbouring surface points form the actual local tangent basis.
    for(let j=task.row;j<last;j++){
      const prev=max(0,j-1),next=min(h-1,j+1);
      const xm=(center[next*2]-center[prev*2])/ratio;
      const zm=(center[next*2+1]-center[prev*2+1])/ratio;
      for(let i=0;i<w;i++){
        const k=j*w+i,p=k*7;
        const a=j*w+((i-1)&(w-1)),b=j*w+((i+1)&(w-1));
        const l=prev*w+i,r=next*w+i;
        const nx=table[a*7+1]-table[b*7+1],nz=table[b*7]-table[a*7];
        const dy=-(nx*(table[r*7]-table[l*7]+xm)+nz*(table[r*7+1]-table[l*7+1]+zm))*ratio/(next-prev);
        const length=unit/sqrt(max(.00001,nx*nx+dy*dy+nz*nz));
        table[p+2]=nx*length;
        table[p+3]=dy*length;
        table[p+4]=nz*length;
        const cut=scale*(.25*(radial[a]+radial[b]+radial[l]+radial[r])-radial[k]);
        table[p+5]=min(1.95,max(.22,stone[k]))*(1-.39*sat(cut*1.6))*unit;
        table[p+6]=(1-.61*sat(cut*2.1))*unit;
      }
    }
    task.row=last;
    return last===h;
  }
  function buffer(d) {
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=d;
    const c=canvas.getContext('2d',{willReadFrequently:true});
    const frame=c.createImageData(d,d);
    let veil;
    if(d>=80){
      const haze=document.createElement('canvas');
      haze.width=haze.height=Math.round(d/5);
      veil=haze.getContext('2d',{willReadFrequently:true});
      veil.lineJoin='round';
    }
    const pad=ceil(d*.148)+2,stride=d+2*pad;
    return {canvas,c,frame,data:frame.data,pad,stride,veil,
      depth:new Float32Array(stride*stride),light:new Float32Array(d*d),
      cool:new Float32Array(d*d),hot:new Float32Array(d*d),
      start:new Int32Array(d),end:new Int32Array(d)};
  }

  // Along a row the nearest intersection of a ray is the first angle
  // reaching that x, measured from the front towards either limb. Behind
  // each crag only the as-yet uncovered intervals need to be shaded.
  function project(b,model,turn,lx,ly,lz) {
    const {d,h,w,scale,center,table:m,gain}=model;
    const {data,pad,stride,depth,light,cool,hot,start,end}=b;
    const c=cos(tau*turn),s=sin(tau*turn),front=floor(turn*w);
    const cx=c*gain/unit,szx=s*gain/unit;
    const sx=c*lx+s*lz,sz=c*lz-s*lx;
    const half=1/sqrt(max(.041,2+2*lz));
    const forward=.1+.83*sat(.14-lz);
    const steps=ceil(w*.381),invR=1/scale;
    data.fill(0);
    if (d>=80) depth.fill(-d);
    for(let j=0;j<h;j++) {
      const row=j+((d-h)>>1), offset=row*d;
      const base=(row+pad)*stride+pad;
      const x0=d*.5+center[j*2]*c-center[j*2+1]*s;
      const z0=center[j*2]*s+center[j*2+1]*c;
      const first=ceil(x0-.5),y=j+.5-h*.5;
      for(let dir=-1;dir<=1;dir+=2){
        let col=first-(dir<0?1:0);
        const initial=col;
        let t=(col+.5-x0)*dir;
        let index=front+(dir<0?1:0);
        let a=7*(j*w+(index&(w-1)));
        let x=dir*(m[a]*cx-m[a+1]*szx),peak=0;
        for(let i=0;i<steps;i++){
          index+=dir;
          const p=7*(j*w+(index&(w-1)));
          const xx=dir*(m[p]*cx-m[p+1]*szx);
          if(xx>peak) {
            peak=xx;
            while(t<xx) {
              const u=(t-x)/(xx-x)/unit,v=1/unit-u;
              const nx=m[a+2]*v+m[p+2]*u;
              const ny=m[a+3]*v+m[p+3]*u;
              const nz=m[a+4]*v+m[p+4]*u;
              const albedo=m[a+5]*v+m[p+5]*u;
              const ao=m[a+6]*v+m[p+6]*u;
              const incidence=nx*sx+ny*ly+nz*sz;
              const sight=sat(nx*s+nz*c);
              const z=((v*m[a]+u*m[p])*s+(v*m[a+1]+u*m[p+1])*c)*gain+z0;
              const horizon=((col+.5-d*.5)*lx+y*ly+z*lz)*invR;
              const day=cubic(sat((horizon+.31)*2.12));
              const rim=1-sight;
              const dust=rim*rim*(.37+.63*rim);
              let reflection=sat((incidence+sight)*half);
              reflection*=reflection;
              reflection*=reflection;
              reflection*=reflection;
              const g=offset+col;
              const direct=sqrt(max(0,incidence+.023));
              light[g]=albedo*direct*(.13+.97*day);
              cool[g]=(.46+.57*albedo-.223*ny)*ao+.14*dust;
              hot[g]=(.18*reflection*reflection+forward*dust)*day*direct;
              depth[base+col]=z;
              data[g*4+3]=255;
              col+=dir;t+=1;
            }
          }
          a=p;x=xx;
        }
        // Fractional edge coverage keeps the outline smooth under rotation.
        if (col!==initial) {
          const delta=peak-t+.5, last=offset+col-dir;
          if (delta>0) {
            const p=offset+col;
            light[p]=light[last];cool[p]=cool[last];hot[p]=hot[last]+.04;
            depth[base+col]=depth[base+col-dir];
            data[p*4+3]=255*delta;
            col+=dir;
          } else data[last*4+3]=255*(1+delta);
        }
        if(dir<0) start[row]=col+1;
        else end[row]=col;
      }
    }
  }

  function paint(b,model,lx,ly,lz) {
    const {d,h,scale,profile:p}=model;
    const {data,pad,stride,depth,light,cool,hot,start,end}=b;
    const projected=sqrt(lx*lx+ly*ly);
    const cast=d>=80&&projected>.11;
    const step=max(1.7,scale*.027)/max(.11,projected);
    const ax=step*lx,ay=step*ly,az=step*lz;
    const m1=Math.round(ax)+Math.round(ay)*stride;
    const m2=Math.round(3*ax)+Math.round(3*ay)*stride;
    const m3=Math.round(8*ax)+Math.round(8*ay)*stride;
    for(let row=(d-h)>>1;row<(d+h)>>1;row++){
      const offset=row*d,base=(row+pad)*stride+pad;
      for(let x=start[row];x<end[row];x++) {
        const g=offset+x;
        const ambient=cool[g];
        let f=light[g],glint=hot[g];
        if (cast&&f>0) {
          const k=base+x,z=depth[k];
          const near=depth[k+m1]-z-az;
          const middle=depth[k+m2]-z-3*az;
          const far=depth[k+m3]-z-8*az;
          const vis=1-.93*sat(max((near-.56)*.67,(middle-.97)*.45,(far-1.42)*.24));
          f*=vis;
          glint*=vis;
        }
        data[g*4]=p[6]*f+p[9]*ambient+glint*246;
        data[g*4+1]=p[7]*f+p[10]*ambient+glint*223;
        data[g*4+2]=p[8]*f+p[11]*ambient+glint*206;
      }
    }
    b.c.putImageData(b.frame,0,0);
    if(b.veil)scatter(b,d,h,lx,ly,lz,projected);
  }

  // Forward scattering in sunlit dust beyond the limb. A soft sub-resolution
  // image avoids a filter, a hard outline and another full-sized raster pass.
  function scatter(b,d,h,lx,ly,lz,projected){
    const {c,veil:v,start,end}=b;
    const r=d*.1,inv=r/max(.001,projected);
    const dx=projected>.001?lx*inv:r,dy=ly*inv;
    const q=v.createLinearGradient(r-dx,r-dy,r+dx,r+dy);
    const bright=.095+.61*sat(.15-lz);
    const dim=.16*sat(-lz)*(1-projected)**2;
    const forward=bright*sat(projected*3.1);
    q.addColorStop(0,'rgba(255,142,82,'+dim+')');
    q.addColorStop(.52,'rgba(255,142,82,'+dim+')');
    q.addColorStop(.75,'rgba(255,167,93,'+(dim+.26*forward)+')');
    q.addColorStop(1,'rgba(255,207,133,'+(dim+forward)+')');
    v.clearRect(0,0,v.canvas.width,v.canvas.height);
    v.beginPath();
    const top=(d-h)>>1,bottom=top+h-1;
    v.moveTo(start[top]*.2,(top+.5)*.2);
    for(let i=top+3;i<bottom;i+=3) v.lineTo(start[i]*.2,(i+.5)*.2);
    v.lineTo(start[bottom]*.2,(bottom+.5)*.2);
    v.lineTo(end[bottom]*.2,(bottom+.5)*.2);
    for(let i=bottom-3;i>top;i-=3)v.lineTo(end[i]*.2,(i+.5)*.2);
    v.lineTo(end[top]*.2,(top+.5)*.2);
    v.closePath();
    v.lineWidth=1.3;
    v.strokeStyle=q;
    v.stroke();
    c.globalCompositeOperation='lighter';
    c.drawImage(v.canvas,0,0,d,d);
  }

  root.OrbitaBelt=class {
    constructor(){
      this.models=new Map();
      this.pending=new Map();
      this.images=new Map();
      this.materials=new Map();
    }
    surface(type,d) {
      if(d<80)return crust(type,d);
      let base=this.materials.get(type);
      if(!base){
        base=crust(type,80);
        this.materials.set(type,base);
      }
      if(d===80)return {...base,radial:base.radial.slice(),stone:base.stone.slice()};
      const fine=refine(type,base,false);
      return d===160?fine:refine(type,fine,true);
    }
    // A few rows at a time as the object grows. A seek or a fixed video
    // frame can request the complete model immediately with the same result.
    model(type,d,required){
      const key=d*8+type;
      let ready=this.models.get(key);
      if(ready)return ready;
      let task=this.pending.get(key);
      if(!task){
        task=rock(type,d,this.surface(type,d));
        this.pending.set(key,task);
        if(!required)return;
      }
      let done;
      do { done=advance(task); } while(required&&!done);
      if(done){
        this.pending.delete(key);
        this.models.set(key,task.model);
        return task.model;
      }
    }
    // The small fragments that fill the belt recur on every visit.
    // The larger rocks still refine on demand as they approach.
    prime(until) {
      for(const d of [20,40,80])for(let type=0;type<6;type++) {
        do {
          if(performance.now()>=until)return false;
        } while(!this.model(type,d,false));
      }
      return true;
    }
    render(type,d,turn,u,v,w){
      const model=this.model(type,d,true);
      let image=this.images.get(d);
      if(!image){image=buffer(d);this.images.set(d,image);}
      project(image,model,turn,u,v,w);
      paint(image,model,u,v,w);
      return image;
    }
    draw(ctx,{x,y,r,time=0,seed=0,lx=-1,ly=0,lz=.16,alpha=1}) {
      if (!(r>0&&alpha>0)) return;
      if(this.fast&&OrbitaMiniatures.image!==null)return OrbitaMiniatures.rock(ctx,x,y,r,lx,ly,lz,alpha,seed,time);
      const type=((seed|0)%6+6)%6,serial=hash(seed+74821);
      const turn=((serial&1023)/1024+time*(.016+((serial>>>11)&255)*.000084)*(serial&0x400?1:-1))%1;
      const angle=tau*(serial>>>20)/4096 + time*(serial&0x80000?.052:-.063);
      const c=cos(angle),s=sin(angle);
      const len=sqrt(lx*lx+ly*ly+lz*lz)||1;
      const u=(lx*c+ly*s)/len,v=(ly*c-lx*s)/len,w=lz/len;
      const d=r<9?20:r<19?40:r<40?80:r<87?160:256;
      const image=this.render(type,d,turn,u,v,w);
      let result=image.canvas;
      if(d<256){
        const next=d===160?256:d*2;
        const weight=d===160?(r-74)/13:d===80?(r-33)/7:d===40?(r-16)/3:(r-7)/2;
        if(weight>0){
          const large=this.render(type,next,turn,u,v,w);
          if(!large.blend){
            const canvas=document.createElement('canvas');
            canvas.width=canvas.height=next;
            large.blend=canvas.getContext('2d',{willReadFrequently:true});
          }
          // Blend premultiplied colours before applying the caller's opacity.
          const mix=large.blend,amount=cubic(weight);
          mix.globalCompositeOperation='copy';
          mix.globalAlpha=1-amount;
          mix.drawImage(result,0,0,next,next);
          mix.globalCompositeOperation='lighter';
          mix.globalAlpha=amount;
          mix.drawImage(large.canvas,0,0);
          result=mix.canvas;
        }else if(r>d*.277)this.model(type,next,false);
      }
      ctx.save();
      ctx.translate(x,y);
      ctx.rotate(angle);
      ctx.globalAlpha*=sat(alpha);
      ctx.drawImage(result,-r,-r,r*2,r*2);
      ctx.restore();
    }
    dispose() {
      for(const {canvas,veil,blend} of this.images.values()){
        canvas.width=canvas.height=1;
        if(veil)veil.canvas.width=veil.canvas.height=1;
        if(blend)blend.canvas.width=blend.canvas.height=1;
      }
      this.images.clear();this.models.clear();
      this.pending.clear();this.materials.clear();
    }
  };
})(window);
