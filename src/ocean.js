/* Lunar ocean. A low eye over a travelling wave field. The camera, all
   ripples and the wind in the sails can be revisited at any movie time. */
(function ocean(root,sheet){
  'use strict';
  const {min,max,sin,cos,sqrt,exp,abs,round,floor}=Math;
  const tau=Math.PI*2;
  const sat=x=>x<0?0:x>1?1:x;
  const sq=x=>x*x;
  const ramp=(a,b,x)=>{const u=sat((x-a)/(b-a));return u*u*(3-2*u);};
  function random(seed){
    return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  }
  function layer(w,h,opaque=false){
    const c=typeof document==='undefined'?new OffscreenCanvas(w,h):document.createElement('canvas');
    c.width=w;c.height=h;
    return c.getContext('2d',{alpha:!opaque});
  }
  function texture(pixels){
    const c=layer(pixels.width,pixels.height);
    c.putImageData(pixels,0,0);
    return c.canvas;
  }
  function gradient(g,stops){
    for(let i=0;i<stops.length;i+=2)g.addColorStop(stops[i],stops[i+1]);
    return g;
  }
  function halo(c,x,y,rx,ry,rgb,a){
    c.save();
    c.translate(x,y);c.scale(rx,ry);
    c.globalAlpha*=sat(a);
    c.fillStyle=gradient(c.createRadialGradient(0,0,0,0,0,1),
      [0,rgb,.19,rgb+'9c',.48,rgb+'3a',.77,rgb+'0b',1,rgb+'00']);
    c.fillRect(-1,-1,2,2);
    c.restore();
  }

  // A small toroidal field for coastal haze, the dark lava plains and dust.
  // Interpolation weights are the same in adjacent strips.
  function relief(){
    const rng=random(0xd0ab2),a=new Float32Array(65536);
    for(let n=4;n<=256;n*=2){
      const size=256/n, mask=n-1;
      const weight=.71*(4/n)**.57;
      const z=Float32Array.from({length:n*n},()=>weight*(rng()-.5));
      const smooth=Float32Array.from({length:size},(_,i)=>ramp(0,size,i));
      for(let y=0,k=0;y<256;y++){
        const j=(y/size|0)*n,l=(j+n)&(n*n-1),v=smooth[y&(size-1)];
        for(let x=0;x<256;x++,k++){
          const i=x/size|0,h=(i+1)&mask,u=smooth[x&(size-1)];
          a[k]+=((1-u)*z[j+i]+u*z[j+h])*(1-v)+((1-u)*z[l+i]+u*z[l+h])*v;
        }
      }
    }
    return a;
  }

  // An orthographic sphere. Impact bowls and ejecta rims are projected
  // on the tangent plane of the surface, then lit by the low, hidden sun.
  function moon(field,ice=false){
    const N=ice?230:672,r=N*.5-2,rng=random(ice?27111:381092);
    const relief=new Float32Array(N*N);
    const rays=new Float32Array(N*N);
    function impact(X,Y,size,ray){
      const z=sqrt(max(.002,1-X*X-Y*Y));
      const cx=(X+1)*r+2,cy=(Y+1)*r+2;
      const radius=size*r;
      const outer=(ray?4.7:1.55)*radius;
      const lo=max(1,floor(cx-outer)),hi=min(N-1,cx+outer);
      const end=min(N-1,cy+outer);
      const phase=rng()*tau;
      for(let y=max(1,floor(cy-outer));y<end;y++)for(let x=lo;x<hi;x++){
        const i=y*N+x,u=(x+.5-cx)/radius,v=(y+.5-cy)/radius;
        const d=sqrt(u*u+v*v+sq((u*X+v*Y)/z))+.018*(rng()-.5);
        if(d>1.55&&!ray)continue;
        if(d<1.55){
          const rim=max(0,1-abs(d-.96)*4.45);
          relief[i]+=radius*(.112*rim*rim-.155*sat((.92-d)*2.65)+.076*max(0,1-3.1*d));
          rays[i]+=.089*rim-.08*max(0,1-d);
        }
        if(ray&&d>.95&&d<4.7){
          const a=Math.atan2(u,v)+phase;
          const line=max(0,.41*cos(23*a)+.3*sin(47*a)+.38*cos(14*a)-.32);
          rays[i]+=(.035+.39*line)*(1.26-.26*d);
        }
      }
    }
    for(const crater of [[.46,.545,.048],[.795,.29,.058],[.21,.835,.032],[-.17,.77,.033],[.665,-.043,.021],[.595,.117,.052],[-.61,-.3,.069]])
      impact(...crater,true);
    for(let i=0;i<(ice?740:4160);i++){
      const d=sqrt(rng())*.996,a=tau*rng();
      impact(d*cos(a),d*sin(a),.0021+.048*rng()**8*(i<210?1:.27),false);
    }
    const pic=new ImageData(N,N),p=pic.data;
    const at=(x,y)=>field[((y|0)&255)*256+((x|0)&255)];
    for(let y=1;y<N-1;y++)for(let x=1;x<N-1;x++){
      const i=y*N+x,k=i*4,u=(x+.5-N/2)/r,v=(y+.5-N/2)/r;
      const q=1-u*u-v*v;
      if(q<-.003)continue;
      const z=sqrt(max(0,q));
      const a=123*u+52*z+141,b=126*v+83*z+154;
      const warp=at(a,b);
      const plain=at(1.05*a+37*warp,1.3*b+34*warp);
      const splinter=at(2.7*a+19*plain,2.4*b+12*warp);
      const fine=at(7.5*a-11*splinter,8*b+21*plain);
      const seas=ramp(.077,.24,plain+.53*warp+.34*splinter+.22*fine);
      const rough=1-.71*seas;
      const grain=(rng()-.5)*rough;
      const albedo=.972-.36*seas+.19*warp+.29*splinter+.25*fine+.12*grain+rays[i];
      const slope=(relief[i-1]-relief[i+1])*.71+(relief[i-N]-relief[i+N])*.66;
      const face=ice ? .46*u+.783*v-.39*z : .692*u+.58*v-.43*z;
      const light=max(0,face+(slope*.36+(.067*grain+.083*fine+.085*splinter)*rough)*ramp(-.14,.067,face));
      const glow=sqrt(min(1,light*1.35))*albedo;
      const shadow=(.41+.57*z)*max(.31,albedo+.46*slope);
      const edge=max(0,1-z*5.2);
      const rim=edge*edge*(.28+sat(face)*.84);
      p[k]=6+17*shadow+glow*284+rim*82;
      p[k+1]=9+18*shadow+glow*(161+80*light)+rim*69;
      p[k+2]=22+35*shadow+glow*(69+95*light)+rim*85;
      if(ice){
        p[k]=11+26*shadow+glow*192+rim*92;
        p[k+1]=14+33*shadow+glow*197+rim*112;
        p[k+2]=36+57*shadow+glow*248+rim*162;
      }
      p[k+3]=255*sat(q*r*.5+.5);
    }
    return pic;
  }

  function heavens(field){
    const w=896,h=396,rng=random(191045);
    const img=new ImageData(w,h),p=img.data;
    function noise(x,y){
      const u=floor(x),v=floor(y),a=x-u,b=y-v;
      const k=(v&255)*256,j=((v+1)&255)*256,l=u&255,r=(u+1)&255;
      return (field[k+l]*(1-a)+field[k+r]*a)*(1-b)+(field[j+l]*(1-a)+field[j+r]*a)*b;
    }
    for(let y=0,k=0;y<h;y++)for(let x=0;x<w;x++,k+=4){
      const u=x/w,v=y/h;
      const n=noise(x*.42,y*.44);
      const a=noise(.32*x+n*28,.69*y+n*44+51);
      const b=noise(x*1.3+31*a,y*1.42+22*n);
      const c=noise(x*2.7+22*b,y*3.48+34*a);
      const strip=v-.245-1.36*(.715-u)+.05*sin(13*u+1.5)+.23*n+.12*a+.086*b;
      const wisp=exp(-19*strip*strip),core=exp(-118*strip*strip);
      const gas=sat(.51+.96*a+.88*n+.75*b+.49*c);
      const dust=1-.75*exp(-220*sq(strip-.071+.071*c))*sat(.6-.84*a-b);
      const star=(.18+.85*gas*gas)*(.67*wisp+.56*core)*dust;
      const curl=exp(-86*abs(strip-.14+.03*b+.015*c))*.65;
      const blue=sat(.4+2.7*(u-.56)+.52*a);
      const edge=sat(1.17-2.36*abs(u-.48));
      const dusk=v*v*v*(.59+.47*edge);
      const thin=exp(-6.5*(1-v))*(.4+edge*.63);
      const noiseG=(rng()-.5)*(2.2+star*19);
      const gasLight=(star+curl*gas)*(.9-.48*dusk);
      const fog=dusk*(a+.66*b+.18*c);
      p[k]=5+9*v+36*dusk+152*thin+gasLight*(93-54*blue)+noiseG+12*fog;
      p[k+1]=7+10*v+26*dusk+79*thin+gasLight*(36+14*blue)+noiseG+9*fog;
      p[k+2]=21+31*v+62*dusk+38*thin+gasLight*(76+48*blue)+noiseG+20*fog;
      p[k+3]=255;
    }
    const sky=layer(1792,792,true),low=texture(img);
    sky.drawImage(low,0,0,1792,792);
    for(let i=0;i<9950;i++){
      const u=rng(),v=rng(),a=i<5500?1:exp(-20*sq(v-.245-1.36*(.715-u)));
      const s=.45+.98*rng()**3;
      sky.fillStyle=i%8===0?'#ffc793':i%4?'#d7e8ff':'#ccbffe';
      sky.globalAlpha=sat(a*(.1+.77*rng()**2)*sat(2.34-v*2.7));
      sky.fillRect(1792*u,792*v,s,s);
    }
    sky.globalAlpha=1;
    return sky.getImageData(0,0,1792,792);
  }

  // A passing veil of cloud, thin enough to transmit the moonlight.
  function vapour(field){
    const w=1008,h=148,image=new ImageData(w,h),p=image.data;
    for(let y=0,k=0;y<h;y++)for(let x=0;x<w;x++,k+=4){
      const v=y/h;
      const a=field[((y+32)&255)*256+((x*.28|0)&255)];
      const b=field[((2*y+21*a+129|0)&255)*256+((x*.62+17*a|0)&255)];
      const n=field[((4*y+b*24|0)&255)*256+((1.91*x+18*b|0)&255)];
      const cloud=sat((.14+.72*a+b+.63*n)*2.65);
      const band=sq(1-abs(2*v-1));
      const thin=sat(.56+1.52*a+.68*b);
      p[k]=77+111*thin+15*n;
      p[k+1]=57+52*thin+7*n;
      p[k+2]=92+34*thin;
      p[k+3]=234*cloud*band;
    }
    return image;
  }

  // Components have integer winding numbers, so the displacement and
  // both derivatives wrap without seams. Pack x and z slope and height
  // into three channels, giving them room to interpolate independently.
  function waves(){
    const rng=random(0xdac27),n=256,total=n*n;
    const h=new Float32Array(total),sine=Float32Array.from({length:n},(_,i)=>sin(i*tau/n));
    for(let i=0;i<42;i++){
      const z=2+floor(25*(i/42)**1.5),x=round((rng()-.5)*(.61*z+4))||1;
      const phase=floor(256*rng()),a=(1.03+.7*rng())/(z**1.14);
      for(let y=0,k=0;y<n;y++){
        let angle=y*z+phase;
        for(let j=0;j<n;j++,angle+=x)h[k++]+=sine[angle&255]*a;
      }
    }
    const p=new Uint8ClampedArray(total*4);
    let sx=0,sz=0,sy=0;
    for(let i=0;i<total;i++){
      sx+=sq(h[i]-h[(i&0xff00)|((i+1)&255)]);
      sz+=sq(h[i]-h[(i+256)&65535]);
      sy+=h[i]*h[i];
    }
    sx=20*sqrt(total/sx);sz=20*sqrt(total/sz);sy=41*sqrt(total/sy);
    for(let i=0,k=0;i<total;i++,k+=4){
      const x=h[(i&0xff00)|((i+1)&255)]-h[(i&0xff00)|((i-1)&255)];
      const z=h[(i+256)&65535]-h[(i-256)&65535];
      p[k]=128+x*sx;
      p[k+1]=128+z*sz;
      p[k+2]=128+h[i]*sy;
      p[k+3]=255;
    }
    return new Uint8Array(p.buffer);
  }

  // Bilinear sampling in four-bit fractions. Weighted red and blue live
  // in separate 16-bit lanes. The sum of the four weights is always 256.
  function sample(tex,x,z){
    const U=floor(x*16),V=floor(z*16);
    const u=U&15,v=V&15;
    const i=U>>4&255,j=(i+1)&255,k=V<<4&65280,m=(k+256)&65535;
    const a=tex[k+i],b=tex[k+j],c=tex[m+i],d=tex[m+j];
    const l=(16-u)*(16-v),r=u*(16-v),s=(16-u)*v,t=u*v;
    const rb=((a&0xff00ff)*l+(b&0xff00ff)*r+(c&0xff00ff)*s+(d&0xff00ff)*t)>>>8;
    const g=((a&0xff00)*l+(b&0xff00)*r+(c&0xff00)*s+(d&0xff00)*t)>>>8;
    return (rb&0xff00ff)|(g&0xff00);
  }
  // Render one repeating tile of wave slopes viewed against the crescent.
  // Three octaves of waves perturb the reflection vector. The moon itself
  // is tested at the reflected ray, with the same terminator as in moon().
  const extent=3.34;
  function seaPlate(){
    const wave=waves(),tex=new Int32Array(65536);
    for(let j=0;j<tex.length;j++){
      const i=4*j;tex[j]=wave[i]|wave[i+1]<<8|wave[i+2]<<16;
    }
    const width=1280,height=1088,pic=new ImageData(width,height),buffer=pic.data;
    const d=.254,z=3.14,step=extent/width;
    for(let i=0,k=0;i<height;i++){
      const y=i*256/height;
      for(let j=0;j<width;j++,k+=4){
        const x=(j+.5)*step-.5*extent,q=x*z;
        const p=sample(tex,q*22.2,y);
        const H=((p>>16)-128)/128;
        const m=sample(tex,q*58.3-y,3*y+q*7.42+H*10.4);
        const v=sample(tex,q*184+y,11*y-q*19.53+H*32.1+(m>>16)*.15);
        const nx=(((p&255)-128)*.142+((m&255)-128)*.11+((v&255)-128)*.064)/128;
        const nz=(((p>>8&255)-128)*.26+((m>>8&255)-128)*.18+((v>>8&255)-128)*.11)/128;
        const slope=d-x*nx-nz;
        const bounce=2*slope/(1+nx*nx+nz*nz);
        const depth=1/max(.29,1+bounce*nz);
        const rx=(x+bounce*nx)*depth,ry=(bounce-d)*depth;
        const sky=1/(1+sq((ry-.014)*10.4));
        const reflection=1/(1+sq(rx*2.8));
        const wall=1/(1+sq(x*5.5));
        const crest=H+((m>>16)-128)*.0031;
        const froth=sat((crest-.37)*1.61+3.1*nz);
        const fres=sat(1.09-.97*abs(slope));
        const colour=.52+.22*crest+.19*fres+.19*nz;
        const glaze=sky*fres*(.85+.23*crest);
        const ux=rx/.238+.54,uy=(.284-ry)/.238;
        const radius=1-ux*ux-uy*uy;
        let silver=0;
        if(radius>0){
          silver=sat((.692*ux+.58*uy-.43*sqrt(radius))*3.07+.053);
          silver*=(.61+.39*fres)*sat(radius*5.45);
        }
        const u=(ux-.58)*2.17,w=(uy-.53)*2.06;
        const sparkle=(.43+fres*.48)/(1+sq(u*u+w*w));
        const copper=(.004+glaze*.65)*reflection+.198*wall*colour;
        const sun=silver*.605+sparkle*1.012;
        const white=sq(sat(froth+.6*sparkle))*.36;
        buffer[k]=4+7*colour+glaze*42+108*copper+250*sun+24*white;
        buffer[k+1]=7+12*colour+glaze*34+53*copper+179*sun+69*white;
        buffer[k+2]=22+25*colour+glaze*61+36*copper+95*sun+101*white;
        buffer[k+3]=255;
      }
    }
    return pic;
  }

  function islands(){
    const width=1920,height=154,c=layer(width,height),rng=random(817628);
    const fade=gradient(c.createLinearGradient(0,0,0,height),[0,'#1a1731',.58,'#18152d',1,'#0c1027']);
    function column(x,y,w,h,tint){
      c.fillStyle=tint;c.fillRect(x,y,w,h);
    }
    function outcrop(cx,w,h,near){
      const n=round(w),ridge=Float32Array.from({length:50},()=>rng());
      for(let i=0;i<n;i++){
        const s=i/n,a=2*s-1,u=s*10;
        const x=round(cx-w*.5)+i;
        const mantle=max(0,1-a*a);
        const rock=ridge[u|0]+.31*ridge[(u*4)|0]+.08*rng();
        const top=h*mantle*(.39+.6*rock+.17*sin(13*s)+.17*sin(38*s));
        const hi=round(top),y=height-hi;
        column(x,y,1,hi,near?fade:'#714766');
        if(near){
          if(rng()<.13)column(x,y,1,rng()*hi*.6,'#a55d5819');
          if(rng()<.071)column(x,y,1,min(hi,2),'#e69069');
          if(rng()<.043&&hi>11)column(x,height-4-rng()*6,1.26,.93,'#ed9583');
        }
      }
    }
    for(const args of [[318,318,33],[574,172,26],[1355,262,16],[1630,194,44]])outcrop(...args,false);
    for(const args of [[199,342,112],[386,239,58],[525,63,21],[615,38,12],
      [1400,66,21],[1441,40,9],[1539,89,51],[1690,196,80],[1842,180,112]])outcrop(...args,true);
    // A natural window through a narrow basalt spur.
    for(let j=-38;j<=40;j++){
      const x=436+j,u=j/36;
      const rough=sin(j*3.1)+2.4*sin(.48*j)+.7*sin(j*1.87)+rng()*2;
      const cap=round(67+53*sq(u)+23*u**4+rough+3.1*sin(.31*j)+5*sin(j*.16));
      column(x,cap,1,154-cap,fade);
      if(rng()<.21)column(x,cap,1,rng()*8,'#d58b7e43');
      if(j>=-13&&j<=9){
        const q=(j+2)/12;
        const base=round(107+13*q*q+18*q**8+rough*.52+5*sin(q*2.8));
        c.clearRect(x,base,1,155-base);
      }
    }
    for(const bx of [356,1556]){
      column(bx-3,75,6,46,'#19152c');
      column(bx-4,73,8,2,'#170f21');
      column(bx-2,69,4,4,'#e99467');
      column(bx-3,68,6,1,'#231835');
      column(bx,60,1,8,'#2d1f2c');
      halo(c,bx,71,29,25,'#ff9348',.52);
      column(bx-1,70,2,2,'#fffada');
    }
    return c.getImageData(0,0,width,height);
  }

  // The sail is articulated around a swept mast. Translucent panels,
  // radial battens and tiny deck lights survive the mirrored wake.
  function vessel(){
    const c=layer(800,584);
    function curve(col,w,a,b,x,y,u,v){
      c.strokeStyle=col;c.lineWidth=w;
      c.beginPath();c.moveTo(a,b);c.quadraticCurveTo(x,y,u,v);c.stroke();
    }
    function sail(a,b,d,e,x,y,z,h,stops,n){
      const grad=gradient(c.createLinearGradient(a,b,d,e),stops);
      c.fillStyle=grad;c.beginPath();c.moveTo(a,b);
      c.quadraticCurveTo(x,y,d,e);c.quadraticCurveTo(z,h,a,b);c.closePath();c.fill();
      curve('#ffdead',2.4,a,b,x,y,d,e);
      curve('#ff9e7b',4.4,a,b,z,h,d,e);
      for(let i=1;i<n;i++){
        const u=(i/n)**.85,k=1-u,L=2*u*k;
        const px=a*k*k+d*u*u,py=b*k*k+e*u*u;
        const X=px+x*L,Y=py+y*L,U=px+z*L,V=py+h*L;
        curve(i%3?'#220e324d':'#24102e91',1.55,X,Y,(X+U)*.5+(Y-V)*.18,(Y+V)*.5+L*42,U,V);
        curve(i%3?'#ffe9b657':'#ffe6b594',1,X,Y+2,(X+U)*.5+(Y-V)*.18,(Y+V)*.5+L*42+2,U,V+2);
      }
    }
    const shade=[0,'#ffe9b0',.095,'#ffbb7d',.37,'#e57964',.64,'#922f4d',1,'#361d42'];
    const deep=[0,'#e9c6eb',.15,'#9775ab',.44,'#4e3977',.65,'#352044',1,'#160d29'];
    for(const line of [[124,507,237,325,477,44],[112,506,222,336,318,174],[478,46,572,302,699,476],
      [150,498,405,441,608,171],[401,509,429,344,477,45],[413,503,445,312,627,146]])
      curve('#28162c',2.5,...line);
    // Narrow windward foil, the sunset sail and the violet lee sail.
    sail(331,165,128,458,132,278,308,400,deep,13);
    sail(473,51,215,457,206,222,480,390,shade,19);
    sail(476,58,425,460,617,265,448,281,deep,15);
    sail(620,172,525,459,704,284,586,337,shade,13);
    curve('#160f25',7,413,509,420,311,478,42);
    curve('#ffd99a',2,406,509,414,311,475,42);
    curve('#271328',3,533,498,561,326,621,169);
    curve('#170e23',6,128,462,408,497,692,467);
    curve('#261627',3,85,503,386,483,706,503);
    c.fillStyle='#130f25';c.fillRect(264,481,34,41);
    c.fillRect(313,476,87,28);c.fillRect(401,488,100,21);
    const hull=gradient(c.createLinearGradient(0,489,0,554),[0,'#50304a',.35,'#171326',1,'#090d1e']);
    c.beginPath();c.moveTo(92,489);c.quadraticCurveTo(366,532,710,483);
    c.lineTo(613,542);c.quadraticCurveTo(426,564,224,541);c.closePath();
    c.fillStyle=hull;c.fill();
    curve('#ff9974',4,92,489,366,532,710,483);
    curve('#693b45',2,161,516,398,548,659,510);
    c.globalCompositeOperation='lighter';
    for(let j=0;j<20;j++){
      const x=235+j*19,y=519-.00029*sq(x-382);
      halo(c,x,y,14,9,'#ff843e',.6);
      c.fillStyle='#ffce8b';c.fillRect(x,y,5,4);
    }
    for(const x of [136,685]){
      halo(c,x,491,24,22,'#ffb981',.57);c.fillStyle='#fff4c2';c.fillRect(x,488,8,6);
    }
    halo(c,478,42,38,38,'#9cc9ff',.82);
    c.fillStyle='#fff';c.fillRect(474,39,7,7);
    return c.getImageData(0,0,800,584);
  }

  function lights(){
    const rng=random(0xd4782a);
    const stars=[],bright=[];
    for(let i=0;i<216;i++){
      const u=rng(),v=rng()*.91,phase=tau*rng();
      let r=.35+1.06*rng()**5;
      if(r>1.09){
        if(bright.some(p=>sq((u-p.u)*1.8)+sq(v-p.v)<.022))r*=.53;
        else bright.push({u,v});
      }
      stars.push({u,v,r,phase,id:i%8});
    }
    const dust=Array.from({length:308},(_,i)=>({
      u:rng()*2.9-1.45,z:rng(),r:rng()**2,phase:tau*rng(),id:i%8
    }));
    return {stars,dust};
  }
  function frame(f,pulses){
    const t=f.reduce?0:(f.time||0),w=f.w,h=f.h;
    const pan=(f.x||0)+.21*sin(f.spin||0),tilt=f.y||0;
    const zoom=1+.38*((f.zoom||1)-1),unit=min(h,w*1.46);
    // Bring the satellite down below the controls in a compact player.
    // Ratios keep the view identical when a still is enlarged for export.
    const aspect=h/w;
    const portrait=ramp(.74,1.17,aspect)*(1-ramp(1.81,2.12,aspect));
    const compact=portrait*(1-ramp(1.29,1.53,aspect))*(.34+.66*ramp(1.02,1.29,aspect));
    const wide=1-ramp(.35,.45,aspect);
    const lens=unit*(.92+.036*sin(.121*t))*zoom*(1-.09*compact-.064*wide);
    const dx=.081*pan+.021*sin(t*.122-.36);
    const dpr=f.pixelRatio||f.dpr||1;
    const skyline=.558+.012*portrait+.028*compact+.019*wide;
    const shore=(skyline+tilt*.061+.008*sin(.139*t)+.0022*sin(.83*t))*h;
    const r=lens*.236,cx=w*(.424+dx-.06*(zoom-1));
    const cy=shore-r-lens*(.046+.016*sin(.089*t));
    const satellite=min(.923*w,w*(.793+.044*portrait+dx+.025*cos(.093*t)+.074*(zoom-1)));
    const sm=r*(.156+.014*cos(.09*t));
    const gap=sqrt(max(0,sq(r+1.34*sm)-sq(satellite-cx)));
    const orbit=.67+.12*sin(.077*t)-.61*portrait-.74*compact-.46*wide;
    const sy=max(r*.28,cy-r*orbit-gap*.94);
    const height=lens*(.171+.018*sin(.124*t-.55));
    const ship=min(w-height*.68,w*(.706+1.19*dx+.033*sin(.088*t-.32)+.11*(zoom-1)));
    const deck=shore+height*(.449+.021*cos(1.7*t)+.009*sin(2.84*t));
    pulses.fill(0);
    let warm=0,cold=0;
    if(f.mode!=='off'&&!f.reduce){
      for(const hit of f.hits||[]){
        const id=hit.id;
        if(!(id>=0&&id<8))continue;
        const age=hit.age||0;
        const gain=(hit.velocity??.72)*(hit.live?1.46:1)*exp(-age*(hit.voice===15?5.8:2.51));
        if(gain>pulses[2*id]){
          pulses[2*id]=gain;
          pulses[2*id+1]=age;
        }
      }
      for(let j=0;j<8;j++){
        const a=pulses[j*2]=max(pulses[j*2],(f.energy?.[j]||0)*.91)+(f.focus===j ? .28 : 0);
        if(j%2)cold+=a;else warm+=a;
      }
    }
    const sw=sat(.53*warm),sc=sat(.53*cold);
    return {w,h,t,zoom,lens,pan,shore,unit,r,cx,cy,satellite,sm,sy,ship,height,deck,dx,
      sw,sc,pulses,dpr,fixed:!!f.fixed,precise:!!f.precise,detail:f.detail||1,drift:.37*sin(t*.143)+pan*1.13};
  }
  function sky(c,s,art){
    const {w,t,shore,lens,pulses,dx,zoom}=s;
    const height=shore*(1.17+.25*(zoom-1)),width=max(height*1.82,w*(1.34+.42*(zoom-1)));
    const x0=w*(.5+.64*dx-.032*sin(.06*t+.4))-width*.5;
    c.drawImage(...art.sky,x0,shore-height,width,height+1);
    c.save();
    c.globalCompositeOperation='lighter';
    const scale=lens/655;
    for(const star of art.stars){
      const x=x0+star.u*width,y=shore+(star.v-1)*height;
      if(x<-15||x>w+15||y<-15)continue;
      const response=pulses[star.id*2],power=star.r*(.79+.21*sin(star.phase+t*(.65+star.r))+.69*response);
      const n=(.95+.56*power)*max(.71,scale);
      c.fillStyle=star.id%3?'#bfdfff':'#ffe6c0';
      c.globalAlpha=sat(power);
      c.fillRect(x-.36*n,y-.36*n,.72*n,.72*n);
      if(star.r>1.09){
        halo(c,x,y,9*n,9*n,'#799ce9',.51);
        c.globalAlpha=sat(.31*power);
        c.fillRect(x-.22*n,y-2.7*n,.44*n,5.4*n);
        c.fillRect(x-3.1*n,y-.21*n,6.2*n,.42*n);
      }
    }
    c.restore();
  }

  function moons(c,s,art){
    const {w,t,cx,cy,sm,r,shore,satellite,sy,sw,sc,dx}=s;
    c.save();
    c.drawImage(...art.moon,cx-r,cy-r,2*r,2*r);
    c.drawImage(...art.companion,satellite-sm,sy-sm,2*sm,2*sm);
    c.globalCompositeOperation='lighter';
    const glowX=cx+r*.62,glowY=cy+r*.74;
    halo(c,glowX,glowY,.62*r,.56*r,'#ffb563',.22+.16*sw);
    halo(c,glowX,glowY,.46*r,.058*r,'#ffca97',.17+.12*sw);
    halo(c,satellite+sm*.67,sy+sm*.59,sm*.78,sm*.72,'#b1ceff',.33+.31*sc);
    c.globalCompositeOperation='source-over';
    c.globalAlpha=.6;
    c.drawImage(...art.mist,w*(-.17+1.41*dx+.042*sin(.063*t)),shore-.81*r,1.34*w,.72*r);
    c.globalAlpha=.28;
    c.drawImage(...art.mist,w*(-.28+.85*dx+.11*sin(.034*t+1)),shore-.99*r,1.49*w,.36*r);
    c.restore();
  }

  // The lens scatter has no hard edges. Render this one additive pass
  // at its own resolution before drawing the sharply lit lunar limbs.
  function emission(c,s,view){
    const {w,h,cx,cy,sm,r,shore,satellite,sy,sw,sc}=s;
    const H=h-shore,center=cx+.54*r;
    const step=min(1,(s.fixed?692:328)/max(w,h));
    const W=max(1,round(w*step)),V=max(1,round(h*step));
    const p=view.bloom??=layer(W,V);
    if(p.canvas.width!==W||p.canvas.height!==V){p.canvas.width=W;p.canvas.height=V;}
    p.setTransform(W/w,0,0,V/h,0,0);
    p.clearRect(0,0,w,h);
    p.globalCompositeOperation='lighter';
    halo(p,cx+.37*r,cy+.43*r,2.4*r,2.51*r,'#ee745e',.31+.084*sw);
    halo(p,cx+.41*r,cy+.38*r,1.37*r,1.39*r,'#ffb073',.39+.061*sw);
    halo(p,cx,cy,r*1.52,r*1.5,'#8f78ff',.29+.17*sc);
    halo(p,satellite,sy,3.8*sm,3.85*sm,'#627bff',.54+.34*sc);
    const light=cx+.46*r;
    halo(p,light,shore,3.55*r,.69*r,'#ff844c',.66+.11*sw);
    halo(p,light,shore,1.3*r,.21*r,'#ffb076',.57);
    halo(p,light,shore,2.85*r,.055*r,'#ffc397',.44);
    halo(p,center,shore,r*1.57,.14*H,'#ffb490',.22+.12*sw);
    halo(p,center,shore,r*1.13,.87*H,'#ff8b42',.15+.16*sw);
    halo(p,satellite,shore+.42*H,r*.44,H*.49,'#4869ff',.29+.17*sc);
    c.globalCompositeOperation='lighter';
    c.imageSmoothingEnabled=s.detail>.74||s.fixed||s.precise;
    c.drawImage(p.canvas,0,0,w,h);
    c.imageSmoothingEnabled=true;
    c.globalCompositeOperation='source-over';
  }
  function coast(c,s,art){
    const {w,t,shore,dx,zoom,unit}=s;
    const W=w*(1.39+.18*(zoom-1)),H=min(unit*.173,W*.169);
    const left=w*(.5+1.26*dx)-W*.5;
    c.drawImage(...art.islands,left,shore-H,W,H);
    c.save();
    const [image,sx,sy,width,height]=art.islands,slices=16;
    for(let i=0;i<slices;i++){
      const depth=i/slices;
      const offset=unit*(.00068+depth*.009)*(sin(i*1.8-2.93*t)+.5*sin(5*i+2*t));
      const h=H*.37/slices;
      c.globalAlpha=.62*sq(1-depth);
      c.drawImage(image,sx,sy+height-(i+1)*height/slices,width,height/slices,
        left+offset,shore+h*i,W,h+.48);
    }
    c.restore();
  }

  function boat(c,s,art){
    const {t,ship,deck,height,sw,sc}=s;
    c.save();c.translate(ship,deck);
    c.scale(height/553,height/553);
    const sway=.023*sin(t*1.47-.43)+.012*sin(t*2.7);
    c.save();
    c.globalCompositeOperation='lighter';
    halo(c,-258,5,723,23,'#9777c6',.18);
    halo(c,204,5,218,19,'#ff985e',.29);
    for(let i=0;i<38;i++){
      const travel=(t*.58+i/38)%1;
      const x=238-travel*1040,y=travel*(16*sin(i*8.01)+48)+sin(i*3.47);
      c.globalAlpha=.65*(1-travel);
      c.fillStyle=i%3?'#a6ceff':'#ffb099';
      c.fillRect(x,y,16+51*travel*sin(i*9.85),1.6);
    }
    c.restore();
    // Displace strips independently to break the mast at the wave edges.
    c.save();
    const [image,sx,sy,W,H]=art.vessel,n=39;
    for(let j=0;j<n;j++){
      const u=j/n;
      const z=sin(j*3.42+t*2.15)+.76*cos(j*2.46-1.43*t);
      const x=(6+29*u)*z+u*(sway-.012*sin(t*1.82))*470;
      const dy=420/n;
      const shift=3.6*z;
      c.globalAlpha=(.28+.24*sq(sin(j*.89+t)))*(1-u*.92);
      c.drawImage(image,sx,sy+(553-(j+1)*548/n+shift)*H/584,W,550/n*H/584,
        x-400-u*70,j*dy,800+140*u,dy+2);
    }
    c.restore();
    c.rotate(sway);
    c.transform(1,0,.012*sin(t*1.82),1,0,0);
    c.drawImage(...art.vessel,-400,-553,800,584);
    c.globalCompositeOperation='lighter';
    halo(c,78,-511,67+50*sc,67+54*sc,'#a8cdff',.71);
    halo(c,78,-511,174,6,'#a8daff',.38+.38*sc);
    halo(c,-36,-46,324,52,'#ff7825',.25+.39*sw);
    c.restore();
  }

  // Project the travelling material under a low pinhole camera. The ray
  // slope controls the depth, lateral parallax and vertical footprint of
  // each strip. Swell and wind ripples have different phase velocities.
  function sea(c,s,art){
    const {w,h,t,dpr,shore,lens,r,cx,sw,sc,satellite,drift}=s,H=h-shore;
    const [image,,start,W,V]=art.water;
    const center=cx+.54*r,maxWidth=.47*W/max(center/w,1-center/w);
    const scale=round(h*dpr)/h,row0=round(shore*scale),rows=round(h*dpr)-row0;
    const detail=s.fixed?1.55:s.precise?1:s.detail;
    // Anchor the strip boundaries to the bottom pixel of the frame. The
    // horizon moves continuously without making all the strips jump a row.
    const step=max(1,round(h*dpr)*.44/(241*detail));
    const phase=V*(.69-.046*t);
    const spread=W/extent;
    const front=.17*drift+.12*sin(.87*t+.77);
    const k=1/scale;
    c.save();
    for(let i=0;i<rows;){
      const f=max(0,1-i*k/(h*.44));
      const n=min(rows-i,max(1,round(step*(.52+1.23*f))));
      const dest=h-(i+n)*k;
      const d=max(0,(dest-shore+.5*k*n)/lens);
      const z=1/(.049+d);
      const age=t*.61+.87*z;
      const slope=sin(7.23*z+t*2.35),crest=sin(3.1*z+t*1.87);
      const y=phase-z*119+3.1*sin(3.65*z+t*2.71)+1.4*slope;
      const y0=y-V*floor(y/V);
      const hh=max(.1,min(94,n*k/lens*z*z*119));
      const size=(.83+.56/(.46+f))*(1+.035*sin(age)+.038*crest+.013*slope);
      const srcW=min(maxWidth,w/lens*spread*size);
      const shift=spread*(.029*crest+.008*slope+.052*front)*(.21+.83*f);
      const x0=min(W-srcW,max(0,W*.5-srcW*center/w+shift));
      if(y0+hh<=V){
        c.drawImage(image,x0,start+y0,srcW,hh,0,dest,w,k*n);
      }else{
        const y1=V-y0,rowsA=round(n*y1/hh);
        if(rowsA)c.drawImage(image,x0,start+y0,srcW,y1,0,dest,w,k*rowsA);
        if(rowsA<n)c.drawImage(image,x0,start,srcW,hh-y1,0,dest+k*rowsA,w,k*(n-rowsA));
      }
      i+=n;
    }
    // Wind tears the highlights into short flashes near the light path.
    c.globalCompositeOperation='lighter';
    c.fillStyle='#ffddb8';
    for(let j=0;j<46;j++){
      const a=j*7.781+t*(2.5+.6*sin(3.9*j));
      const glint=max(0,(cos(a)-.61)*2.56);
      if(glint<.01)continue;
      const u=.13+.87*(j+.5)/46;
      const x=center+r*(.29*sin(19.15*j)+.079*sin(1.43*t+j)+.091*u);
      const width=r*(.042+.106*glint)*u;
      const y=shore+H*(u-.048*cos(4.32*j+.93*t));
      c.globalAlpha=glint*glint*(.39+.34*sw);
      c.fillRect(x-width/2,y,width,max(.53,r*u*.009));
      if(glint>.83)halo(c,x,y,width*1.24,width*.5,'#ffb26a',.6);
    }
    // A broken blue reflection under the more distant satellite.
    for(let j=0;j<24;j++){
      const u=(j+.5)/24;
      const phase=t*1.43+j*7.9;
      const v=.063+u*.628+.007*sin(phase);
      const x=satellite+r*(.14*sin(j*9)+.081*sin(1.27*t+j*.42));
      const g=.5+.5*cos(j*3.47+2.6*t);
      const width=r*(.031+.15*g+.08*u);
      c.fillStyle=j%2?'#92acff':'#768fff';
      c.globalAlpha=(.28+.18*sc)*g*(1-u);
      c.fillRect(x-width/2,shore+H*v,width,max(.47,r*(.003+.003*u)));
    }
    c.restore();
  }
  function fireflies(c,s,art){
    const {w,h,t,shore,unit,pulses,cx,r}=s;
    const H=h-shore,base=max(.5,unit/700);
    c.save();
    c.globalCompositeOperation='lighter';
    for(const p of art.dust){
      const z=1/(.64+8.8*(1-(p.z+t*.068)%1));
      if(z>1.13)continue;
      const x=w*.5+(p.u+s.pan*.18+.064*sin(.29*t))*unit*z;
      if(x<-12||x>w+12)continue;
      const wave=sin(p.phase+2.35*t);
      const y=shore+H*z*(.95+.045*wave);
      const moon=abs(x-cx-.46*r)<r*(.62+z*.74);
      const hit=pulses[2*p.id];
      const bright=sat((.14+p.r*.49+hit)*ramp(.11,.47,z)*(1-ramp(.96,1.12,z))*(.6+.4*wave));
      if(bright<.054)continue;
      const radius=base*(.55+z*(.6+.86*p.r));
      c.globalAlpha=bright;
      c.fillStyle=moon?'#ffd383':'#63ccec';
      c.fillRect(x-1.6*radius,y-.34*radius,3.2*radius,.65*radius);
      if(bright>.34){
        const n=radius*(4.8+3*hit);
        halo(c,x,y,1.5*n,n,moon?'#ff8140':'#2ca3ff',.85);
        c.fillStyle='#fffded';c.fillRect(x-.54*radius,y-.5*radius,radius,radius);
      }
    }
    for(let i=0;i<8;i++){
      const glow=pulses[2*i];
      if(glow<.008)continue;
      const u=.13+.74*((i*5)%8)/7;
      const age=pulses[2*i+1],e=1-exp(-age*3.1);
      const x=w*u+.026*unit*cos(t*.27+3*i);
      const d=.29+.087*(i%4)+.053*sin(t*.4+i*8);
      const y=shore+d*H,span=unit*(.033+.154*e);
      c.globalAlpha=sat(glow*.81);
      halo(c,x,y,span*1.83,span*.42,i%2?'#259bf4':'#ff9354',.43);
      for(let j=0;j<20;j++){
        const a=tau*j/20+.46*sin(i+6*j);
        const x1=x+span*cos(a),y1=y+d*.36*span*sin(a);
        c.globalAlpha=sat(glow*(.46+.33*sin(j*4.77+t*11)));
        c.fillStyle=i%2?'#92dbff':'#ffe6ad';
        c.fillRect(x1,y1,base*(2+8*sq(sin(j))),base*(.63+glow*.84));
      }
    }
    c.restore();
  }

  // Only immutable materials live in the sheet. No frames of animation
  // are stored. The same painter is used at build time or offline when
  // the bundled WebP is missing or cannot be decoded by a browser.
  const plates={
    sky:[0,0,1280,536],moon:[0,544,536,536],vessel:[544,544,376,280],
    companion:[928,544,160,160],mist:[544,832,736,112],
    islands:[0,1088,1280,104],water:[0,1200,1280,1088]
  };
  function bake(){
    const field=relief(),c=layer(1280,2288);
    c.imageSmoothingQuality='high';
    function paint(key,pixels){
      const image=texture(pixels);
      c.drawImage(image,...plates[key]);
      image.width=image.height=1;
    }
    paint('sky',heavens(field));
    paint('moon',moon(field));
    paint('companion',moon(field,true));
    paint('mist',vapour(field));
    paint('islands',islands());
    paint('vessel',vessel());
    c.putImageData(seaPlate(),0,plates.water[1]);
    return c.canvas;
  }
  function materials(sheet){
    const art={...lights(),sheet};
    for(const key of Object.keys(plates))art[key]=[sheet,...plates[key]];
    return art;
  }
  const stamp=[1,1,1];
  // Start loading early so a synchronous first still can use the sheet.
  // Ask the browser to prepare pixels during the next camera preflight.
  let atlas,common;
  if(root.Image&&sheet?.startsWith('data:image/')){
    atlas=new root.Image();
    atlas.decoding='async';
    atlas.src=sheet;
  }
  class Ocean {
    static factory=ocean;
    static staticSize=true;
    static bake=bake;
    constructor(){this.pulses=new Float32Array(16);}
    get size(){
      const d=this.acquire();
      const packed=d.image&&(!d.image.complete||d.image.naturalWidth);
      return (d.art||packed)?stamp:null;
    }
    acquire(){
      if(!this.device){
        this.device=common??={users:0,image:atlas};
        this.device.users++;
      }
      return this.device;
    }
    preflight(){
      const d=this.acquire();
      if(!d.requested&&d.image?.decode){
        d.requested=true;
        d.image.decode().catch(()=>{});
      }
    }
    build(){this.data=bake();}
    tiles(transfer){
      const c=this.data;
      const frame=c.getContext('2d').getImageData(0,0,c.width,c.height);
      transfer.push(frame.data.buffer);
      return frame;
    }
    install(pixels){
      const d=this.acquire();
      d.art??=materials(texture(pixels));
    }
    draw(c,f){
      if(!(f.w>0&&f.h>0))return;
      const d=this.acquire();
      if(!d.art){
        if(!f.fixed&&!f.reduce&&d.image&&!d.image.complete)return false;
        d.art=materials(d.image?.naturalWidth?d.image:this.data||bake());
        this.data=null;
      }
      const s=frame(f,this.pulses),art=d.art;
      c.save();
      sky(c,s,art);
      sea(c,s,art);
      emission(c,s,this);
      moons(c,s,art);
      coast(c,s,art);
      boat(c,s,art);
      fireflies(c,s,art);
      c.restore();
    }
    dispose(){
      if(this.device&&!--this.device.users){
        const c=this.device.art?.sheet;
        if(c?.getContext)c.width=c.height=1;
        common=undefined;
      }
      if(this.bloom)this.bloom.canvas.width=this.bloom.canvas.height=1;
      this.device=this.data=this.bloom=null;
    }
  }
  root.OrbitaOcean=Ocean;
  return Ocean;
})(globalThis,'/* ocean sheet */');
