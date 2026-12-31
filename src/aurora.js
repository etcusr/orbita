/* A night on the fjord. Distances are in picture heights, angles in radians.
   The sky, ridges and trees are painted only when the viewport changes.
   Curtains and the lake are evaluated at a specific time, including on seeks. */
(function fjord(root) {
  'use strict';
  const {min,max,sin,cos,exp,abs,floor,sqrt,PI}=Math;
  const sat=x=>min(1,max(0,x));
  const mix=(a,b,t)=>a+(b-a)*t;
  const smooth=x=>x*x*(3-2*x);
  function seed(n) {
    return ()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);
  }
  let table;
  function noise(x,y) {
    const i=floor(x),j=floor(y),a=smooth(x-i),b=smooth(y-j);
    const k=(i+j*193)&65535;
    return mix(mix(table[k],table[(k+1)&65535],a),mix(table[(k+193)&65535],table[(k+194)&65535],a),b);
  }
  function fbm(x,y) {
    let v=0, amp=.51;
    for (let i=0;i<5;i++) {
      v+=amp*noise(x,y);
      const u=x;
      x=1.79*u-1.11*y+3.1; y=1.11*u+1.79*y+42.3; amp*=.54;
    }
    return v;
  }
  const pad=.22, span=1+2*pad, above=.17, shore=.693, height=above+shore;
  // The mountains are transparent above the ridgeline. Keep only the
  // bottom strip, and pack the two wooded banks side by side in one atlas.
  const ridgeHeight=.355, bankWidth=pad+.26;
  function layer(width,height,read) {
    const c=root.document?document.createElement('canvas'):new OffscreenCanvas(1,1);
    c.width=Math.ceil(width);c.height=Math.ceil(height);
    return c.getContext('2d',read?{willReadFrequently:true}:undefined);
  }
  function glow(c,x,y,r,color) {
    const g=c.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,color+'ff');g.addColorStop(.085,color+'94');
    g.addColorStop(.32,color+'30');g.addColorStop(1,color+'00');
    c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r);
  }
  function sky(c,w,h) {
    const rnd=seed(93137), width=c.canvas.width,H=c.canvas.height;
    const g=c.createLinearGradient(0,0,0,H);
    for(const [u,col] of [[0,'#040617'],[.24,'#060d23'],[.46,'#0b1833'],[.68,'#123852'],[.85,'#2f6179'],[1,'#91a6b0']])g.addColorStop(u,col);
    c.fillStyle=g;c.fillRect(0,0,width,H);
    const a=layer(min(430,width),min(246,H));
    const data=a.createImageData(a.canvas.width,a.canvas.height),p=data.data;
    const k=w/h;
    for(let i=0,q=0;i<data.height;i++) for(let j=0;j<data.width;j++,q+=4) {
      const x=j*span/data.width-pad, y=i*height/data.height-above;
      const drift=fbm(x*4,y*5-15);
      const v=fbm(x*8+drift,y*8+drift*.7);
      const d=(x-.61+y*.6+drift*.13);
      const band=exp(-19*d*d)*(.54+v*.65)*sat(1-y);
      const dusk=exp(-((x-.3)**2*4+(y-.61)**2*66));
      const haze=exp(-((x-.72)**2*5+(y-.57)**2*35));
      p[q]=band*14+dusk*62;
      p[q+1]=band*17+dusk*17+haze*16;
      p[q+2]=band*35+dusk*19+haze*15;
      p[q+3]=255;
    }
    a.putImageData(data,0,0);
    c.globalCompositeOperation='lighter';
    c.drawImage(a.canvas,0,0,width,H);
    a.canvas.width=1;
    const size=max(.43,min(1.7,(w*h/800000)**.32));
    const count=Math.floor(min(11700,4800*size**1.2*max(.7,min(1.55,k/1.53))));
    const stars=[];
    for (let i=0;i<count;i++) {
      const x=rnd()*width,y=rnd()*H;
      const hot=rnd()**9, dim=sat(3.2-3.1*y/H);
      const r=size*(.37+hot*1.14);
      const tint=['#c2dffe','#c3dafe','#efeeff','#ffdfb8','#d2efff'][i%5];
      c.globalAlpha=(.32+.25*rnd()+.41*hot)*dim;
      c.fillStyle=tint;c.fillRect(x-r*.5,y-r*.5,r,r);
      if (hot>.9 && i%4!==1) {
        const radius=(3+rnd()**3*9)*size;
        c.globalAlpha=.51*dim;glow(c,x,y,radius,tint);
        if (radius>5*size) stars.push({x,y,r:radius,phase:6*rnd(),speed:.46+rnd()*.8});
      }
    }
    c.globalAlpha=1;c.globalCompositeOperation='source-over';
    return stars;
  }

  // The coast forms two unequal headlands with an open pass slightly right of centre.
  const ranges=[
    [[-.3,.2],[-.15,.12],[-.08,.22],[.06,.16],[.24,.13],[.325,.165],[.38,.118],[.41,.148],[.427,.118],[.46,.13],[.485,.101],[.512,.119],[.539,.106],[.568,.133],[.6,.128],[.63,.151],[.67,.121],[.7,.169],[.795,.142],[.911,.176],[1.02,.16],[1.26,.24]],
    [[-.3,.21],[-.13,.14],[-.065,.205],[.022,.135],[.079,.175],[.095,.157],[.126,.21],[.151,.196],[.193,.269],[.212,.233],[.22,.241],[.283,.139],[.318,.16],[.335,.129],[.357,.132],[.386,.091],[.447,.066],[.5,.04],[.552,.037],[.62,.075],[.66,.102],[.686,.152],[.72,.127],[.744,.182],[.78,.154],[.812,.21],[.83,.195],[.854,.224],[.908,.152],[.942,.165],[.973,.148],[1.05,.184],[1.25,.25]]
  ];
  function profile(points,u) {
    let i=1;
    while(i<points.length-1&&u>points[i][0])i++;
    const [x0,y0]=points[i-1],[x1,y1]=points[i];
    return mix(y0,y1,sat((u-x0)/(x1-x0)));
  }
  function mountains(c,w,h,near) {
    const width=c.canvas.width,H=c.canvas.height;
    const factor=min(1,.46+.29*w/h);
    const rnd=seed(987+near), points=ranges[near];
    const rows=max(2,floor(min(near?104:54,.165*h))),maxY=H;
    const terrain=c.createImageData(width,maxY),p=terrain.data;
    const depth=new Float32Array(width), crest=new Float32Array(width+2);
    const angle=new Float32Array(width), norm=new Float32Array(width), texture=new Float32Array(width);
    for(let i=0;i<crest.length;i++) {
      const u=i/w-pad;
      const y=profile(points,u)+fbm(u*28,near*27+.18)*.019+noise(u*121,near*.1)*.003+(rnd()-.5)*.0018;
      crest[i]=y*factor;
      if (i<width) angle[i]=.13*sin(28*u-.35)+.062*sin(u*13+1.3)+.043;
    }
    // Scan a height field back to front. Each new strip hides the geometry
    // behind it. The two terrain derivatives determine light and snow retention.
    depth.fill(-1);
    for(let row=0;row<rows;row++) {
      const z=row/rows;
      for(let x=0;x<width;x++) {
        const u=x/w-pad;
        const t=u+angle[x]*z+.018*sin(26*u+3*z)*z;
        const k=min(width,max(0,(t+pad)*w)),i=floor(k);
        const ridge=mix(crest[i],crest[i+1],k-i);
        const a=t*44+noise(u*23,z*5)*.61+near*27;
        const r=noise(a,z*3.2)+.52*noise(a*2.15+30,z*5.2)+.32*noise(a*4.4,z*13)+.18*noise(a*9,z*36);
        const v=1-abs(r);
        const detail=(v-.52)*.026+noise(a*.43,z*1.84)*.021;
        const elevation=ridge*(1-.83*z)-z*.1+detail*sat(z*21);
        norm[x]=elevation;
        texture[x]=v;
      }
      for(let x=0;x<width;x++) {
        const y=norm[x], b=maxY-1-Math.round(y*h);
        const prev=depth[x];
        depth[x]=y;
        if (b<0||prev<0&&row>0||b>maxY+8) continue;
        const front=row?maxY-1-Math.round(prev*h):b;
        const slope=(norm[min(width-1,x+1)]-norm[max(0,x-1)])*w*.5;
        const fall=row?(prev-y)*rows*4:.7;
        const side=.38+.21*sin(x*17/w+.5)+.28*slope;
        const light=sat(.51+(side+.28*fall-.55)/sqrt(1+slope*slope+fall*fall));
        const ice=sat((y/factor-.073)*6.8+.41*texture[x]-.16*abs(slope)-.12*abs(fall-.9)+.31*noise(x*77/w,row*19/h)+.14);
        const sun=(.4+.6*ice)*light*light;
        const snow=ice*(.14+.92*sun);
        const fog=sat(1-y*6);
        const shade=(.32*sun+snow)*(.78+.14*cos(x*28/w)+.22*rnd())*(near?.86:.53);
        const red=(near?7:26)+fog*27+shade*87;
        const green=(near?17:47)+fog*29+shade*138;
        const blue=(near?34:73)+fog*36+shade*165;
        for(let j=min(b,front);j<=min(maxY-1,b);j++) {
          const index=(j*width+x)*4;
          p[index]=red;p[index+1]=green;p[index+2]=blue;p[index+3]=255;
        }
      }
    }
    const tmp=layer(width,maxY);
    tmp.putImageData(terrain,0,0);
    c.drawImage(tmp.canvas,0,H-maxY);
    tmp.canvas.width=1;
  }
  function fir(c,x,y,size,rand) {
    c.fillRect(x-size*.014,y-size,size*.028,size);
    const n=8+floor(size*.22);
    c.beginPath();
    for(let i=0;i<n;i++) {
      const t=(i+1)/n, b=y-size*(1-.89*t);
      const width=(.04+.13*t)*size*(.6+rand()*.65);
      for(const sign of [-1,1]) {
        const r=width*sign*(.55+rand()*.62);
        c.moveTo(x,b-size*.105);
        c.lineTo(x+r*.68,b-.013*size);
        c.lineTo(x+r,b+.013*size);
        c.lineTo(x+r*.69,b+.013*size);
        c.lineTo(x+r*.84,b+.041*size);
        c.lineTo(x,b+.02*size);
      }
    }
    c.fill();
  }
  function coast(c,w,h) {
    const W=c.canvas.width,H=c.canvas.height, r=seed(849394);
    for(let i=0;i<3;i++) {
      const base=[.017,.008,0][i], top=[.112,.084,.049][i];
      const profile=x=>{
        const u=x/w-pad;
        const h0=(.5+.5*cos((u-.04*i)*PI*2))**1.7;
        return H-h*(base+top*h0+.013*fbm(6*u+i*19,1)+.007*noise(17*u,i)+.006);
      };
      c.fillStyle=['#132c43','#0b1c2f','#081422'][i];
      c.beginPath();c.moveTo(0,H);
      for(let x=0;x<W;x+=1.3) c.lineTo(x,profile(x)-r()*h*.004);
      c.lineTo(W,H);c.fill();
      if (i>0) {
        for(let x=1;x<W;x+=1+r()*h*.003) {
          const y=profile(x);
          fir(c,x,y+2,1.3+h*(.003+r()*.013)*(1+min(1,(H-y)*12/h)),r);
        }
      }
    }
    c.save();
    c.globalCompositeOperation='lighter';
    c.globalAlpha=.2;
    const fog=c.createLinearGradient(0,H-h*.084,0,H);
    fog.addColorStop(0,'#69c2df00');fog.addColorStop(.66,'#76ade1af');fog.addColorStop(1,'#c4deed2b');
    c.fillStyle=fog;c.fillRect(0,H-h*.084,W,h*.084);
    const lights=[];
    const scale=max(.55,min(1.8,h/570));
    for (const [site,n,spread] of [[.27,8,.021],[.413,4,.023],[.575,9,.049],[.645,17,.03],[.714,7,.035],[.89,3,.016]]) {
      for (let i=0;i<n;i++) {
        const u=site+(r()+r()-1)*spread, x=w*(u+pad),y=H-h*(.003+.013*r()**2);
        const b=r()**1.7;
        c.globalAlpha=.21+b*.52;
        glow(c,x,y,scale*(3+11*b),'#ff9542');
        c.globalAlpha=.39+.61*r();
        c.fillStyle=r()<.8?'#ffd293':'#fff4cd';
        const s=(.55+b)*scale;
        c.fillRect(x-s*.6,y-s*.5,s*1.24,s);
        lights.push([u,b]);
      }
    }
    c.restore();
    return lights;
  }
  // Long boughs and short, irregular sprays for trees near the camera.
  function spruce(c,x,y,h,r) {
    if (h<25) return fir(c,x,y,h,r);
    const lean=(r()-.5)*.064*h, aspect=.085+.073*r();
    const count=Math.floor(24+h*.19);
    c.beginPath();
    c.moveTo(x-h*.012,y);c.lineTo(x+lean,y-h);c.lineTo(x+h*.012,y);
    for(let i=0;i<count;i++) {
      const t=(i+1)/count, by=y-h*(.991-.94*t),bx=x+(1-t)*lean;
      for(let d=-1;d<=1;d+=2) {
        const reach=d*h*aspect*sqrt(t)*(.33+r()*.73);
        const drop=h*t*(.013+.09*r());
        const steps=5+floor(abs(reach)*.73);
        c.moveTo(bx,by-h*.026);
        for(let j=1;j<=steps;j++) {
          const u=j/steps;
          const yy=by+drop*(u*.91-.3*sin(6.3*u))-.029*h*u*u;
          const s=.033*h*(.13+r())*(1-u*.58);
          c.lineTo(bx+reach*(u+.04),yy-s);
          c.lineTo(bx+reach*u,yy-.004*h);
        }
        for(let j=steps;j>0;j--) {
          const u=j/steps;
          const yy=by+drop*(u*.91-.3*sin(6.3*u))-.029*h*u*u;
          c.lineTo(bx+reach*(u+.015),yy+h*(.003+.03*r()*(1-u*.65)));
          c.lineTo(bx+reach*(u-.02),yy+h*.009);
        }
        c.lineTo(bx,by+h*.014);
      }
    }
    c.fill();
  }
  function trees(c,w,h) {
    const W=c.canvas.width,H=c.canvas.height,r=seed(34301);
    const unit=min(1,w/h);
    for (let side=0;side<2;side++) {
      c.save();
      if(side){ c.translate(W,0);c.scale(-1,1); }
      for(let i=0;i<2;i++) {
        const reach=(i?.073:.178)*(side?.72:1);
        const base=(i?.247:.132)*(side?1.27:1);
        const edge=x=>{
          const u=x/w-pad;
          return h*(base-(reach-u)*.3+.012*fbm(36*u,i+13+side));
        };
        const end=(reach+pad)*w;
        c.fillStyle=['#061220','#030915'][i];
        c.beginPath();c.moveTo(0,H);
        for(let x=0;x<end;x+=1.3) c.lineTo(x,edge(x)+r()*h*.004);
        for(let x=end;x>=0;x-=.84) {
          const u=(end-x)/w;
          const depth=.006+u*.14+.008*fbm(41*u,i+.15)+r()*.002;
          c.lineTo(x,h*(base+depth));
        }
        c.lineTo(0,H);c.fill();
        for(let x=0;x<end;x+=h*(.003+.006*r())) {
          const fade=sat((reach-x/w+pad)/.134);
          const z=(.016+(.106+.158*i)*r()**1.5*fade)*(.78+.18*unit);
          fir(c,x,edge(x)+.014*h,z*h,r);
        }
        c.save();c.globalAlpha=.75;
        for(let j=0;j<240;j++) {
          const u=reach*r()**.7, y=base+.016+u*.14;
          c.globalAlpha=.26+r()*.62;
          c.fillRect(end-u*w,h*(y+r()*.014),w*(.002+r()*.008),r()*1.1);
        }
        c.restore();
      }
      const face=u=>h*((side?.208:.17)+max(-.045,u)*.88+fbm(18*u,side+11)*.043+max(0,u-.04)**1.5*2.9);
      c.fillStyle='#040914';
      c.beginPath();
      c.moveTo(0,H);
      for(let x=0;x<w*(pad+.26);x+=1.3) c.lineTo(x,face(x/w-pad)+h*(r()-.5)*.009);
      c.lineTo(w*(pad+.26),H);c.lineTo(0,H);c.fill();
      // Keep layers in the cropped margins as the viewer turns.
      const peaks=side?[[-.19,.28],[-.145,.29],[-.118,.22],[-.083,.251],[-.037,.27],[-.012,.12],[.024,.213],[.056,.132]]:
        [[-.19,.277],[-.162,.19],[-.135,.3],[-.09,.185],[-.052,.297],[-.004,.24],[.026,.394],[.071,.149]];
      for(let i=0;i<peaks.length;i++) {
        const [u,h0]=peaks[i];
        spruce(c,(pad+u)*w,face(u)+.03*h,h*h0*(.76+.24*unit),r);
      }
      for(let i=0;i<65;i++) {
        const u=r()*.33-.2;
        fir(c,(pad+u)*w,face(u)+.012*h,h*(.016+r()*.051),r);
      }
      c.restore();
    }
  }
  function react(frame,band) {
    const n=band.length, f=frame.focus;
    const place=id=>[.37,.66,.23,.81,.51,.13,.895,.56][id]??.5;
    band.fill(0);
    if(frame.mode==='off'||frame.reduce) return;
    const pulse=(pos,r,a)=>{
      if(a<=.001) return;
      const lo=max(0,floor((pos-r)*n)),hi=min(n,Math.ceil((pos+r)*n));
      for(let j=lo;j<hi;j++) {
        const d=(j/n-pos)/r;
        band[j]+=a*(1-d*d)**3;
      }
    };
    for(let i=0;i<8;i++) pulse(place(i),.158,(frame.energy?.[i]||0)*.47+(i===f?.16:0));
    for (const {id,midi,age,velocity,live,voice} of frame.hits||[]) {
      if(age<0||age>2.95)continue;
      const strength=velocity*(live?1.9:voice===15?.37:1.04)*exp(-age*1.63);
      const x=place(id)+.048*sin((midi||0)*.68+age*1.4);
      pulse(x,.047+age*.087,strength);
    }
    for(let i=0;i<n;i++) band[i]=min(band[i],2.2);
  }
  // An auroral arc is an optically thin curtain. Project its folded lower
  // edge into columns of equal magnetic direction. Light adds where it doubles
  // back. The lower green and higher blue-violet emissions decay separately.
  function aurora(scene,frame,t,view) {
    const {light,source,band}=scene;
    const {width:W,height:H,data:p}=light;
    const hx=H/view.horizon;
    const vanish=.63+sin((frame.spin||0)*.5)*.045;
    source.fill(0);
    react(frame,band);
    const k=sin(t*.119),j=sin(t*.093+1.6),a=sin(t*.159-.3),b=sin(t*.052+2.3);

    const N=W*3,halo=W*max(1,floor(hx*.008));
    for(let s=0;s<3;s++) {
      const centre=s===0;
      const pace=.8+.24*s;
      const wind=.52*sin(t*.2+s)+s*82;
      const shift=t*.074*pace+7*s;
      for(let i=0;i<N;i++) {
        const u=(i/N-.5)*1.76+.5;
        const v=u+.036*sin(9*u+t*.07+s)+.079*sin(t*.036+s*1.6);
        const fold=12.2*v+1.58+.93*j;
        const curl=35.1*v+.38+sin(7*u+t*.153)+.65*j;
        let x,y;
        if (centre) {
          x=u+.074*sin(fold)+.014*sin(curl)+.058*k;
          y=.243+.201*sin(5.5*v-.41+.72*k)+.063*cos(10*v+2+.5*b)+.015*sin(curl+1.3)+.038*a;
        } else if(s===1) {
          x=u+.058*cos(12*v+2.8+.48*k)+.013*sin(30*u+1.3*a);
          y=.54-.093*u+.054*sin(6.7*v+1.7+.7*j)+.024*sin(16*v+.8*a)+.029*b;
        } else {
          x=u+.052*sin(16*u+.4*j)+.034*sin(25*u+2.1-.6*b);
          y=.17+.093*u-.245*sin(6.5*v-.77+.68*a)+.025*sin(19*u+b)+.031*k;
        }
        const drift=noise(u*13+s*40,wind);
        x+=.014*drift+.005*noise(u*57+shift,wind);
        y+=.022*drift+.006*noise(38*u+wind,shift);
        const px=.5+(x-.5)*view.z+view.dx;
        if(px<-.3||px>1.3) continue;
        const hit=band[max(0,min(W-1,floor(px*W)))];
        y+=.011*hit;
        const bottom=view.horizon+(y-shore)*view.z*.89-.02;
        const q=.105+.79*(vanish+(px-vanish)/(.87+.43*bottom));
        const ry=bottom*hx,iy=floor(ry),fy=ry-iy;
        const rx=q*W,ix=floor(rx),fx=rx-ix;
        if(ix<3||ix>=W-3||iy<2||iy>=H-3)continue;
        const m=u+drift*.019+.012*noise(u*19,shift+.2);
        const global=noise(5*m+wind*.4+52,shift*.51);
        const power=.66+.29*sin(21*v+2.9*s+wind)+.3*global;
        const grain=noise(72*m+wind,shift)+.58*noise(216*m+shift,wind)+.45*noise(487*u+shift*2.7,wind+1);
        const ray=max(.13,1+.57*grain);
        const density=(centre?.294:s===1?.109:.1)*(.31+.86*power)*ray*(1+min(1.7,hit)*1.42);
        const n=iy*W+ix,top=density*(1-fy),foot=density*fy;
        // Give the emitting gas some thickness. A small spread on either
        // side of the main front softens the folds without smearing the rays.
        const l=top*(1-fx),r=top*fx,f=foot*(1-fx),h=foot*fx;
        source[n]+=l*.6;source[n+1]+=r*.6;
        source[n+W]+=f*.6;source[n+W+1]+=h*.6;
        if(n>halo && n+halo+W+1<source.length) {
          source[n-halo]+=l*.2;source[n-halo+1]+=r*.2;
          source[n-halo+W]+=f*.2;source[n-halo+W+1]+=h*.2;
          source[n+halo]+=l*.2;source[n+halo+1]+=r*.2;
          source[n+halo+W]+=f*.2;source[n+halo+W+1]+=h*.2;
        }
      }
    }
    const {tails,rays}=scene;
    tails.fill(0);
    const edge=exp(-1/(hx*.012)),lower=exp(-1/(hx*.044)),middle=exp(-1/(hx*.101)),upper=exp(-1/(hx*.192));

    for(let y=H-1;y>=0;y--) {
      const start=y*W;
      for(let x=2,n=start+2;x<W-2;x++,n++) {
        const d=source[n]*.428+(source[n-1]+source[n+1])*.215+(source[n-2]+source[n+2])*.071;
        const v=d/(1+.56*d);
        const idx=x*4;
        const e=tails[idx]=tails[idx]*edge+v;
        const g=tails[idx+1]=tails[idx+1]*lower+v;
        const m=tails[idx+2]=tails[idx+2]*middle+v;
        const u=tails[idx+3]=tails[idx+3]*upper+v;
        const valley=g-e, veil=m-g, violet=u-m;
        rays[idx]=valley*.26+veil*.073+violet*.72;
        rays[idx+1]=valley*1.96+veil*1.22+violet*.034;
        rays[idx+2]=valley*.95+veil*.98+violet*.96;
      }
      const inv=1/(.87+.43*y/hx);
      let q=W*(.105+.79*vanish*(1-inv));
      for(let x=0,n=start*4;x<W;x++,n+=4,q+=inv*.79) {
        const sample=max(2,min(W-3.01,q)), i=floor(sample),f=sample-i,j=i*4;
        const excite=band[x];
        const r=mix(rays[j],rays[j+4],f);
        const g=mix(rays[j+1],rays[j+5],f);
        const b=mix(rays[j+2],rays[j+6],f);
        p[n]=(255+74*excite)*r/(1.19+r);
        p[n+1]=277*g/(.94+g);
        p[n+2]=(263+28*excite)*b/(1.39+b);
        p[n+3]=255;
      }
    }
    scene.lamp.putImageData(light,0,0);
  }

  // A pair of travelling wave fields sampled in perspective. A ripple
  // displaces the reflected mountains, aurora and shore lights together.
  function ripples(W,H) {
    const fields=new Int8Array(W*H*4);
    for(let y=0,k=0;y<H;y++) {
      const d=(y+.5)/H,v=Math.log(.21+d)*116;
      const freq=34/(.42+d);
      for(let x=0;x<W;x++,k+=4) {
        const u=x/W*freq;
        fields[k]=noise(u,v)*117;
        fields[k+1]=noise(u+7,v+11)*117;
        fields[k+2]=noise(u*3.1,v*1.7)*117;
        fields[k+3]=noise(u*7.42,v*2.3)*117;
      }
    }
    return fields;
  }
  function water(scene,view,t) {
    const {lake,light,base,clear,fire,fields}=scene;
    const W=lake.width,H=lake.height,p=lake.data;
    const L=light.width, maxLight=light.height-1;
    const bw=base.width,bh=base.height,b=base.data,l=light.data;
    const invZ=1/view.z,stepX=bw*invZ/span/W,stepL=L/W;
    const offset=bw*(.5-(.5+view.dx)*invZ/span);
    const scaleY=bh/(height*view.z),scaleL=maxLight/view.horizon;
    for(let j=0,n=0;j<H;j++) {
      const d=(j+.5)/H;
      const sy=(1-view.horizon)*d*1.14;
      const weight=.69-.27*d;
      const drift=.05+1.31*d;
      const strength=exp(-d*20);
      const phase=t*(1.1+d*.5)+d*121;
      const a=cos(phase)/117,b1=sin(phase)/117;
      const u=cos(t*2.4+d*27)/117,v=sin(t*2.4+d*27)/117;
      for(let i=0;i<W;i++,n+=4) {
        const slope=fields[n]*a+fields[n+1]*b1;
        const f=fields[n+2]*u+fields[n+3]*v;
        const wave=slope+.72*f;
        const dx=.0018*wave*drift*W;
        const depth=max(0,sy+.026*wave*drift);
        const gx=(offset+(i+dx)*stepX)|0;
        const gy=bh-1-((depth*scaleY)|0);
        const z=gy*bw+gx;
        const idx=z*4;
        const ly=maxLight-((depth*scaleL)|0);
        const lc=(ly*L+min(L-1,max(0,((i+dx)*stepL)|0)))*4;
        const add=clear[z]/255;
        const value=weight*(1+.092*wave+.084*f);
        const lamp=fire[gx]*strength*(.38+.59*f+.44*slope);
        p[n]=3+value*(b[idx]+add*l[lc])+lamp*190;
        p[n+1]=7+value*(b[idx+1]+add*l[lc+1])+lamp*97;
        p[n+2]=14+value*(b[idx+2]+add*l[lc+2])+lamp*22;
        p[n+3]=255;
      }
    }
    scene.pool.putImageData(lake,0,0);
  }
  function noiseTable() {
    if (table) return;
    const rng=seed(86731);
    table=Float32Array.from({length:65536},()=>rng()*2-1);
  }
  class Aurora {
    static factory=fjord;
    tiles(transfer) {
      const {stars,fields,base,clear,fire,size}=this;
      const result={stars,fields,base,clear,fire,size};
      transfer.push(fields.buffer,base.data.buffer,clear.buffer,fire.buffer);
      for(const key of ['sky','land','fore']) {
        const canvas=this[key].canvas.transferToImageBitmap();
        transfer.push(canvas);
        result[key]={canvas};
      }
      return result;
    }
    install(tiles) {
      this.dispose();
      noiseTable();
      Object.assign(this,tiles);
      this.buffers(...this.size);
    }
    build(w,h,dpr) {
      this.dispose();
      noiseTable();
      const scale=min(dpr,1.4,Math.sqrt(1540000/(w*h)),4096/(w*span),4096/(h*height));
      const a=max(2,Math.round(w*scale)),b=max(2,Math.round(h*scale));
      const skyLayer=this.sky=layer(a*span,b*height,true);
      this.stars=sky(skyLayer,a,b);
      const land=this.land=layer(a*span,b*ridgeHeight,true);
      mountains(land,a,b,0);mountains(land,a,b,1);
      const lights=coast(land,a,b);
      this.fore=layer(2*Math.ceil(a*bankWidth),b*.86);
      this.fore.translate(0,b*.33);trees(this.fore,a,b);
      this.buffers(w,h);
      this.fields=ripples(this.lake.width,this.lake.height);
      const flat=layer(this.lake.width*span,this.lake.height*height/.335,true);
      const bw=flat.canvas.width,bh=flat.canvas.height;
      const strip=bh*ridgeHeight/height;
      flat.drawImage(land.canvas,0,bh-strip,bw,strip);
      const pixels=flat.getImageData(0,0,bw,bh).data;
      this.clear=new Uint8Array(bw*bh);
      for(let i=0;i<this.clear.length;i++)this.clear[i]=255-pixels[4*i+3];
      flat.globalCompositeOperation='destination-over';
      flat.drawImage(skyLayer.canvas,0,0,bw,bh);
      this.base=flat.getImageData(0,0,bw,bh);
      flat.canvas.width=1;
      this.fire=new Float32Array(bw);
      for(const [x,b] of lights) {
        const center=(x+pad)*bw/span;
        for(let i=floor(center)-5;i<center+6;i++)this.fire[i]+=(.45+.4*b)*exp(-.31*(i-center)**2);
      }

      this.size=[w,h,dpr];
    }
    buffers(w,h) {
      const S=min(1.13,925/w,530/h);
      const lamp=this.lamp=layer(max(160,w*S),max(64,h*S*.48));
      this.light=lamp.createImageData(lamp.canvas.width,lamp.canvas.height);
      const W=this.light.width;
      this.band=new Float32Array(W);
      this.source=new Float32Array(W*this.light.height);
      this.rays=new Float32Array(W*4);this.tails=new Float32Array(W*4);
      const pool=this.pool=layer(min(928,max(150,w*1.26)),min(204,max(38,h*.335)));
      this.lake=pool.createImageData(pool.canvas.width,pool.canvas.height);
    }
    draw(c,f) {
      const {w,h,dpr=1}=f;
      if(!(w>0&&h>0))return;
      if(!this.size||this.size[0]!==w||this.size[1]!==h||this.size[2]!==dpr)this.build(w,h,dpr);
      const t=f.reduce?0:(f.time||0);
      const zoom=(f.zoom||1)-1;
      const view={z:1+zoom*.46,dx:.046*(f.x||0)+.022*sin(f.spin||0),horizon:shore+.052*(f.y||0)+zoom*.041};
      const {z,dx,horizon}=view;
      const left=w*(.5+dx-.5*span*z), top=h*(horizon-height*z);
      const width=w*span*z,H=h*height*z;
      const y=h*horizon;
      aurora(this,f,t,view);
      water(this,view,t);
      const alpha=c.globalAlpha;
      c.save();
      c.drawImage(this.sky.canvas,left,top,width,H);
      c.fillStyle='#ddf2ff';
      for(const star of this.stars) {
        const x=left+width*star.x/this.sky.canvas.width;
        const y=top+H*star.y/this.sky.canvas.height;
        const radius=star.r*width/this.sky.canvas.width;
        c.globalAlpha=alpha*(.13+.13*sin(t*star.speed+star.phase));
        c.fillRect(x-.26,y-radius*.6,.52,radius*1.2);
        c.fillRect(x-radius*.5,y-.23,radius,.46);
      }
      c.globalAlpha=alpha;
      c.globalCompositeOperation='lighter';
      c.drawImage(this.lamp.canvas,0,0,w,y);
      c.globalCompositeOperation='source-over';
      const strip=h*z*ridgeHeight;
      c.drawImage(this.land.canvas,left,y-strip,width,strip+.6);
      c.drawImage(this.pool.canvas,0,y,w,h-y+.5);
      const k=z+zoom*.07,bank=this.fore.canvas;
      const edge=w*(.5+dx*1.36-span*.5*k),yy=y-.33*h*k;
      const bw=w*bankWidth*k, bh=h*.86*k;
      const half=bank.width/2;
      if (edge+bw>0) c.drawImage(bank,0,0,half,bank.height,edge,yy,bw,bh);
      const right=edge+span*w*k-bw;
      if (right<w) c.drawImage(bank,half,0,half,bank.height,right,yy,bw,bh);
      c.restore();
    }
    dispose() {
      for(const key of ['sky','land','fore','lamp','pool']) {
        const canvas=this[key]?.canvas;
        if(canvas?.close)canvas.close();
        else if(canvas)canvas.width=canvas.height=1;
      }
      for(const k of Object.keys(this)) this[k]=null;
    }
  }
  root.OrbitaAurora=Aurora;
  return Aurora;
})(window);
