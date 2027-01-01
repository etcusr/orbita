/* Painted on demand, in a 512-unit square. The same score produces the same
   composition in the queue and in system player artwork. */
(function covers(root,print) {
  'use strict';
  const SIZE = 512, PI = Math.PI, TAU = 2 * PI;
  const clamp = x => Math.min(1, Math.max(0, x));
  const mix = (a,b,t) => a + (b-a)*t;
  const smooth = t => t*t*(3-2*t);
  const rgb = color => [1,3,5].map(i => parseInt(color.slice(i,i+2),16));

  function seedOf(name) {
    let n=901;
    for (const c of name) n=Math.imul(n ^ c.codePointAt(0),16777619) >>> 0;
    // Consecutively numbered saves should not get near-identical layouts.
    n=Math.imul(n^(n>>>16),0x7feb352d);
    n=Math.imul(n^(n>>>15),0x846ca68b);
    return (n^(n>>>16))>>>0;
  }
  function random(seed) {
    return () => {
      seed=(Math.imul(seed,1664525)+1013904223) >>> 0;
      return seed/4294967296;
    };
  }
  const lattice = Float32Array.from({length:65536}, random(98213));
  function noise(x,y) {
    const u=Math.floor(x), v=Math.floor(y);
    const a=smooth(x-u), b=smooth(y-v);
    const n=(u+v*173) & 65535;
    return mix(mix(lattice[n],lattice[(n+1)&65535],a),
      mix(lattice[(n+173)&65535],lattice[(n+174)&65535],a),b)-.5;
  }
  function cloud(x,y) {
    return noise(x,y) + .54*noise(2.1*x,2.1*y) + .3*noise(4.3*x,4.3*y)
      + .16*noise(8.7*x,8.7*y) + .09*noise(17*x,17*y);
  }

  // Impact depressions. A crater's inner wall and raised outer ridge
  // catch light on opposite sides. The off-centre craters foreshorten.
  function crater(x,y,lx,ly) {
    const u=Math.floor(x), v=Math.floor(y);
    const hash=(u+173*v)&65535;
    const r=.11+.29*lattice[hash]**2;
    const a=x-u-.41-.18*lattice[(hash+37)&65535];
    const b=y-v-.41-.18*lattice[(hash+73)&65535];
    const d=Math.sqrt(a*a+b*b)/r;
    if(d>1.17) return 0;
    const light=(lx*a+ly*b)/r;
    const rim=clamp(1-Math.abs(1-d)*6);
    return rim*(.20+.28*light) - (.05+.4*light)*clamp((1-d)*5);
  }

  class Painting {
    constructor(canvas,seed) {
      this.n = canvas.width;
      this.k = SIZE/this.n;
      this.c = canvas.getContext('2d',{willReadFrequently:true});
      this.c.scale(1/this.k,1/this.k);
      this.rand = random(seed);
      this.salt = this.rand()*155;
    }

    // The soft atmosphere, topography and surface detail are sampled on the
    // output pixel grid. Crisp silhouettes and highlights use vector paths.
    pixels(x,y,w,h,paint) {
      const {k,c,n}=this;
      const left=Math.max(0,Math.floor(x/k)), top=Math.max(0,Math.floor(y/k));
      const width=Math.min(n,Math.ceil((x+w)/k))-left;
      const height=Math.min(n,Math.ceil((y+h)/k))-top;
      if (width<1 || height<1) return;
      const image=c.getImageData(left,top,width,height), data=image.data;
      for (let j=0,p=0;j<height;j++) {
        const yy=(j+top+.5)*k;
        for (let i=0;i<width;i++,p+=4) paint((i+left+.5)*k,yy,data,p);
      }
      c.putImageData(image,left,top);
    }

    gradient(y,h,...colors) {
      const g=this.c.createLinearGradient(0,y,0,y+h);
      colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));
      return g;
    }
    rect(x,y,w,h,ink) {
      this.c.fillStyle=ink;
      this.c.fillRect(x,y,w,h);
    }
    shape(points,ink,stroke=0) {
      const c=this.c;
      c.beginPath();
      c.moveTo(points[0],points[1]);
      for (let i=2;i<points.length;i+=2) c.lineTo(points[i],points[i+1]);
      if (stroke) {
        c.lineWidth=stroke;
        c.strokeStyle=ink;
        c.stroke();
      } else {
        c.fillStyle=ink;
        c.closePath();
        c.fill();
      }
    }
    oval(x,y,rx,ry,ink,tilt=0) {
      const c=this.c;
      c.beginPath();
      c.ellipse(x,y,rx,ry,tilt,0,TAU);
      c.fillStyle=ink;
      c.fill();
    }
    glow(x,y,r,ink,alpha=1,aspect=1) {
      const c=this.c;
      c.save();
      c.translate(x,y);
      c.scale(1,aspect);
      c.globalAlpha=alpha;
      c.globalCompositeOperation='lighter';
      const g=c.createRadialGradient(0,0,0,0,0,r);
      g.addColorStop(0,ink);
      g.addColorStop(.24,ink+'92');
      g.addColorStop(.57,ink+'38');
      g.addColorStop(1,ink+'00');
      this.rect(-r,-r,2*r,2*r,g);
      c.restore();
    }
    star(x,y,r,color='#ffe2ab') {
      this.glow(x,y,r*3.4,color,.33);
      this.glow(x,y,r,color,.90);
      this.oval(x,y,r*.2,r*.2,'#fff9e2');
      const w=r*.092;
      this.shape([x-r*1.6,y,x-w,y-w,x,y-r,x+w,y-w,x+r*1.6,y,x+w,y+w,x,y+r,x-w,y+w],'#fff9e4');
    }

    sky(top,base,horizon,mist,stars=.55) {
      const {salt,rand,c}=this;
      this.rect(0,0,SIZE,SIZE,this.gradient(0,horizon,top,base,mist));
      const slope=rand()*1.14-.57;
      this.pixels(0,0,SIZE,horizon,(x,y,data,p)=>{
        const h=y/horizon;
        const lane=(y-horizon*.52-slope*(x-256))/horizon;
        const a=cloud(x*.009+salt,y*.013);
        const b=cloud(x*.017+salt+1.6*a,y*.043+1.4*a);
        const dust=(a+.7*b+.32)*Math.exp(-16*(lane+.12*a)**2);
        const v=stars*dust*42 + h*(a*29+b*18);
        data[p]+=v;
        data[p+1]+=v*.84;
        data[p+2]+=v*.88;
      });
      const limit=Math.round(1500*stars);
      c.fillStyle='#ffedde';
      for(let i=0;i<limit;i++) {
        const x=rand()*SIZE, y=rand()*horizon;
        const s=.62+rand()**7*2.7;
        c.globalAlpha=(.28+.67*rand())*clamp(1.38-y/horizon);
        if(s<1.6 || this.n<300) c.fillRect(x,y,s,s);
        else this.oval(x,y,s*.49,s*.49,'#fff2e3');
      }
      c.globalAlpha=1;
    }

    // A view-space sphere with scattering at the limb. The ring plane
    // passes behind the far hemisphere and casts shadows in both directions.
    planet(x,y,r,colors,heading,depth,kind='rock',tilt=0,ring=0) {
      const [dark,mid,light]=colors.map(rgb);
      const s=this.salt+this.rand()*80, k=this.k;
      const lx=Math.cos(heading)*Math.sqrt(1-depth*depth);
      const ly=Math.sin(heading)*Math.sqrt(1-depth*depth);
      const cs=Math.cos(tilt), sn=Math.sin(tilt);
      const axis=Math.sqrt(1-ring*ring), sunY=ly*cs-lx*sn;
      const dPlane=axis*sunY-ring*depth;
      const gas=kind==='gas', hot=kind==='sun';
      const span=(ring ? 2.19 : 1.02)*r+2;
      this.glow(x+lx*r*.27,y+ly*r*.27,r*1.8,colors[2],hot ? .55 : .24);
      this.pixels(x-span,y-span,span*2,span*2,(px,py,data,p)=>{
        const u=(px-x)/r, v=(py-y)/r;
        const rr=u*u+v*v;
        const a=u*cs+v*sn, b=v*cs-u*sn;
        const d=Math.sqrt(rr);
        if (d<1+k/r) {
          const z=Math.sqrt(Math.max(0,1-rr));
          const t=b*axis-ring*z;
          const normal=u*lx+v*ly+depth*z;
          const edge=(1-z)**3;
          const warp=cloud(5*a+s,t*4);
          const flow=cloud(13*a+warp+s,13*t+.86*warp);
          const grain=noise(px*.77,py*.77+s);
          let texture, shade=Math.sqrt(Math.max(0,normal+.036));
          if (gas) {
            const belt=t+.05*warp+.035*flow;
            texture=.52+.19*Math.sin(36*belt)+.18*Math.cos(19*belt)+
              .5*cloud(a*3+s,57*belt)+.20*flow;
            if (ring && t*dPlane<0 && normal>0) {
              const length=-t/dPlane;
              const hit=Math.sqrt(1+length*(length+2*normal));
              if(hit>1.3 && hit<2.1) shade*=hit>1.68 && hit<1.78 ? .86 : .56;
            }
          } else if (hot) {
            texture=.69+.38*flow+.50*cloud(39*a+2.6*flow,34*t+warp+s)+.32*grain-.47*edge;
            shade=1;
          } else {
            const grainField=cloud(32*a+flow+s,35*b+1.2*warp);
            texture=.54+.52*warp+.44*flow+.27*grainField+.14*grain;
            if (kind==='sea') {
              texture=.35+.44*warp+.27*flow+.64*smooth(clamp((grainField+.5*flow)*1.62));
            } else {
              const stretch=1.36/(z+.36);
              texture+=.63*crater(u*stretch*5+s,v*stretch*5,lx,ly)
                + .51*crater(u*stretch*18,v*stretch*18+s,lx,ly);
            }
          }
          const m=clamp(texture);
          const ambient=hot?0:.09;
          const alpha=clamp(.5+(1-d)*r/k);
          const rim=hot?0:(.12+.67*clamp(normal+.3))*edge;
          for(let ch=0;ch<3;ch++) {
            const albedo=m<.5 ? mix(dark[ch],mid[ch],m*2) : mix(mid[ch],light[ch],2*m-1);
            const value=albedo*(ambient+.96*shade)+light[ch]*rim+dark[ch]*(1-shade)*.47;
            data[p+ch]=mix(data[p+ch],value,alpha);
          }
        }
        if(!ring || (rr<1 && b<=0)) return;
        const z=b*axis/ring;
        const radial=Math.sqrt(rr+z*z);
        if(radial<1.11 || radial>2.16) return;
        const dot=u*lx+v*ly+depth*z;
        const shadow=dot<0 ? smooth(clamp((1.12-radial*radial+dot*dot)*4)) : 0;
        const density=radial<1.32 ? .26 : radial<1.69 ? .91 : radial<1.78 ? .08 : radial<2.08 ? .69 : .20;
        const variation=.78+.12*Math.sin(radial*73)+.25*noise(radial*121,s);
        for(let ch=0;ch<3;ch++) {
          const material=mix(mid[ch],light[ch],.7)*variation;
          data[p+ch]=mix(data[p+ch],material*(1.04-.85*shadow),density);
        }
      });
    }

    ridge(y,amp,ink,slope=0) {
      const phase=this.rand()*72;
      const points=[0,SIZE];
      for(let x=0;x<=SIZE;x+=2) {
        const v=cloud(x/117,phase)+.1*noise(x/3,phase);
        points.push(x,y+amp*v+slope*(x-256));
      }
      points.push(SIZE,SIZE);
      this.shape(points,ink);
    }

    mist(y,color) {
      this.glow(250,y,420,color,.4,.15);
    }
    finish() {
      const rand=this.rand;
      this.pixels(0,0,SIZE,SIZE,(x,y,d,p)=>{
        const edge=((x-256)**2+(y-256)**2)/131072;
        const grain=(rand()+rand()-1)*12;
        const light=1-.30*edge*edge;
        d[p]=d[p]*light+grain;
        d[p+1]=d[p+1]*light+grain;
        d[p+2]=d[p+2]*light+grain;
      });
    }
  }

  const silver = ['#54567a','#cfbfbe','#fff4d0'];
  const copper = ['#7c302e','#e18753','#fff1b1'];
  const ice = ['#185089','#73d8ed','#edffff'];
  const gold = ['#65413d','#e4a462','#fff4cf'];

  function skyline(p,y,height,width,ink,lights) {
    const {rand}=p;
    for(let x=-15;x<512;) {
      const w=(.58+rand())*width, h=height*(.26+rand()**2*.74);
      const top=y-h;
      p.rect(x,top,w+1,512-top,ink);
      p.rect(x+w*.16,top-5,w*.56,6,ink);
      p.rect(x+w*.2,top-rand()*h*.22,1.3,h*.26,ink);
      p.rect(x+w*.7,top,.3*w,h,'#03081b36');
      if(lights) {
        for(let i=top+6;i<y;i+=8)
          for(let j=x+3;j<x+w-7;j+=6)
            if(rand()<.24) p.rect(j,i,3,3.8,rand()<.4?lights:lights+'63');
      }
      x+=w;
    }
  }

  function pine(p,x,y,h,ink) {
    const {rand}=p;
    p.rect(x-.014*h,y-h,.028*h,h,ink);
    for(let j=1;j<=11;j++) {
      const a=y-h+j*h*.085;
      const w=(j+1)*h*.014;
      p.shape([x,a-h*.15,x-w*(1+rand()*.3),a,x,a-h*.023,x+w*(1+rand()*.3),a],ink);
    }
  }

  // A rippled reflection uses the painted sky, including its little sun.
  function water(p) {
    const {rand,c,k,n}=p, horizon=325;
    p.sky('#071733','#0c6778',horizon,'#ffecb9',.44);
    p.planet(249,202,147,['#146677','#69e6e1','#ffffdb'],-.59,.66,'sea',-.18);
    p.mist(295,'#b4ecd4');
    p.ridge(299,33,'#315969',-.049);
    p.ridge(318,28,'#0e3344',.056);
    p.star(367,277,25);
    p.glow(367,277,182,'#ffc980',.6,.18);
    const sky=c.getImageData(0,0,n,n).data;
    p.pixels(0,horizon,512,512-horizon,(x,y,d,i)=>{
      const f=(y-horizon)/188;
      const v=noise(x*.022,y*.56);
      const dx=(8+50*f)*(v+.28*noise(x*.23,y*.9));
      const xx=Math.floor(clamp((x+dx)/512)*(n-1));
      const yy=Math.floor((2*horizon-y+dx*.27)/k);
      const j=4*(xx+yy*n), a=(.77-.48*f)*(1+.38*v);
      const light=220*clamp(v*3+.25)*Math.exp(-((x-367+dx)**2)/970);
      d[i]=sky[j]*a+light;
      d[i+1]=sky[j+1]*a+light*.80+11;
      d[i+2]=sky[j+2]*a+light*.54+20;
    });
    for(let j=0;j<260;j++) {
      const x=rand()*512,y=326+rand()*184;
      p.rect(x,y,rand()*34,.5+rand()*1.7,j%3?'#00223752':'#a0f4e669');
    }
    const ink='#071629';
    p.shape([159,382,204,381,196,389,166,389],ink);
    p.shape([185,330,185,378,161,378],ink);
    p.shape([189,346,190,377,200,377],ink);
    p.rect(185,327,1,55,ink);
    p.oval(181,394,19,3,'#021526b0');
    p.glow(186,373,14,'#ffb044',.5);
    p.oval(186,373,2,2,'#ffeb99');
  }

  function kite(p) {
    const {rand}=p;
    p.sky('#472357','#df6175',406,'#ffd991',.23);
    p.planet(296,226,185,['#ff926b','#ffdd98','#fffbc4'],-1.7,.96,'gas',.35);
    p.mist(381,'#ff8053');
    p.ridge(400,55,'#943950',-.03);
    for(let x=-42;x<512;x+=49) {
      const y=433+rand()*33, w=46+25*rand();
      p.rect(x,y,w,97,'#752338');
      p.shape([x-3,y,x+w*.44,y-23,x+w+3,y],'#5c2331');
      p.rect(x+w*.7,y-23,6,25,'#5c2331');
      if(rand()<.4) p.rect(x+8,y+8,6,9,'#ffb05b');
    }
    p.ridge(467,31,'#29132a',-.08);
    // A silk ribbon, twists and knots, and the lighter flying line.
    const ribbon=[];
    for(let j=0;j<=60;j++) {
      const t=j/60, x=212-138*t+41*Math.sin(6.6*t), y=299+132*t;
      ribbon.push(x,y);
      if(j%11===5) {
        const ink=j%2?'#9a1032':'#df272c';
        p.shape([x-13,y+10,x-14,y-3,x+1,y],ink);
        p.shape([x+13,y-10,x+14,y+3,x-1,y],ink);
      }
    }
    p.shape(ribbon,'#831438',2.6);
    const line=[];
    for(let j=0;j<=42;j++) {
      const t=j/42;
      line.push(284-238*t,166+346*t-99*t*(1-t));
    }
    p.shape(line,'#510b29ad',1.8);
    const apex=[347,44], l=[181,121], r=[387,205], b=[212,299], m=[284,163];
    p.shape([...apex,...l,...b,...r],'#d81432');
    p.shape([...apex,...m,...l],'#ff5631');
    p.shape([...m,...l,...b],'#940e36');
    p.shape([...apex,...m,...r],'#ab092e');
    p.shape([...b,...m,266,155],'#771137');
    p.shape([...b,...m,307,172],'#ff421c');
    p.shape([...apex,...m,...b],'#ffe18b9e',2.2);
    p.shape([...l,...m,...r],'#59112c',2.5);
    p.shape([...l,...apex,...r],'#ffd582',2.5);
    p.star(386,205,15);
  }

  function balcony(p) {
    const ink='#0b0a23';
    p.sky('#0c082e','#66509c',385,'#fdb49b',.5);
    p.planet(254,199,151,['#a88eae','#ffdeb9','#fffada'],-1.92,.91);
    p.mist(302,'#ffac88');
    skyline(p,410,85,19,'#78547f');
    skyline(p,431,119,42,'#37315b','#ffd494');
    p.glow(130,363,205,'#fe8745',.25,.4);
    skyline(p,515,125,56,'#14132f','#ffb976');
    p.rect(0,340,512,19,ink);
    p.rect(0,340,512,2,'#ffbc89');
    for(let x=14;x<538;x+=54) {
      p.rect(x,351,7,166,ink);
      p.oval(x+3.5,372,10,9,ink);
      p.oval(x+3.5,481,10,9,ink);
      p.shape([x+3,379,x+25,417,x+3,472,x-19,417,x+3,379],ink,4);
    }
    // A cat perched on the cast-iron railing.
    p.oval(251,316,37,29,ink);
    p.oval(255,298,25,40,ink,-.22);
    p.oval(245,254,26,23,ink);
    p.shape([220,250,218,217,241,239,250,240,269,214,270,254],ink);
    p.shape([221,246,218,217,231,228],'#ffcd82',1.8);
    const c=p.c;
    c.beginPath();
    c.moveTo(272,324);
    c.bezierCurveTo(332,344,274,414,317,429);
    c.bezierCurveTo(343,439,366,416,351,399);
    c.lineCap='round';
    c.lineWidth=15;
    c.strokeStyle=ink;
    c.stroke();
    p.star(98,130,14,'#e3dbff');
  }

  function beacon(p) {
    const {c}=p, ink='#170d20';
    p.sky('#2b122c','#b74533',390,'#ffb453',.35);
    p.planet(173,171,221,copper,.30,.71,'gas',-.44);
    p.mist(327,'#ff6832');
    p.ridge(377,87,'#8e3435',.05);
    p.ridge(429,84,'#4e202b',-.08);
    p.ridge(450,59,ink,-.15);
    p.shape([208,431,302,284,390,431,353,431,301,341,242,431],ink);
    p.shape([257,384,340,391,299,349,255,386,360,411,256,413],ink,7);
    p.rect(198,421,198,91,ink);
    p.oval(295,302,33,36,ink);
    c.save();
    c.translate(264,238);
    c.rotate(-.64);
    c.beginPath();
    c.moveTo(-145,0);
    c.quadraticCurveTo(0,183,145,0);
    c.fillStyle=ink;
    c.fill();
    p.oval(0,0,145,20,ink);
    p.oval(0,0,139,14,p.gradient(-14,28,'#421e2a','#ea632f'));
    for(const x of [-122,-35,32,115]) p.shape([x,7,0,-103],ink,5);
    p.rect(-10,-117,20,33,ink);
    p.rect(-2,-132,4,19,ink);
    p.star(0,-134,14,'#ff3731');
    c.restore();
    p.rect(444,274,5,160,ink);
    p.shape([412,427,446,297,478,429],ink,2);
    p.rect(431,303,32,4,ink);
    p.star(446,271,16,'#ff3928');
    p.glow(446,271,45,'#ff280c',.85);
    p.ridge(468,34,'#0c0919',-.04);
  }

  function aurora(p) {
    const {rand}=p;
    p.sky('#040c29','#0c2753',390,'#8eabdf',.83);
    p.planet(351,144,82,['#182153','#a4a8f2','#f8f6ff'],-.86,-.42);
    p.pixels(0,0,512,369,(x,y,d,i)=>{
      const x1=x+.25*(y-135), t=x1*.014;
      const edge=170+63*Math.sin(t)+35*Math.cos(1.7*t)+21*noise(t,0);
      const h=edge-y;
      const band=Math.exp(-Math.abs(h)/(h>0?69:8));
      const ripple=1+.38*noise(x1*.31,25)+.6*noise(x1*.062,4);
      const a=band*ripple, b=Math.exp(-Math.abs(h+35-19*Math.cos(t*2))/(h>0?81:19));
      d[i]+=a*42+b*12;
      d[i+1]+=a*197+b*92;
      d[i+2]+=a*106+b*70;
    });
    p.ridge(348,111,'#97d4eb',-.026);
    p.ridge(354,98,'#264e7a',-.04);
    p.ridge(387,54,'#0d2843');
    p.mist(373,'#58ebce');
    for(let j=0;j<90;j++) {
      const x=rand()*512;
      pine(p,x,424,43+rand()*44+Math.abs(x-253)*.35,'#0c2036');
    }
    p.ridge(422,20,'#72aec4',-.05);
    p.ridge(464,25,'#143057',.14);
    p.ridge(490,19,'#061729',-.08);
    const ink='#051528';
    p.rect(200,383,83,42,ink);
    p.shape([189,387,223,362,269,362,294,387],ink);
    p.shape([219,363,270,363,293,386,243,386],'#afd4dd');
    p.rect(253,351,9,21,ink);
    for(const x of [211,225,249,262]) p.rect(x,397,9,15,'#ffcf6a');
    p.glow(238,405,72,'#ff7231',.79,.57);
    p.glow(239,429,86,'#ffcd80',.47,.16);
    for(const x of [42,96,429,492]) pine(p,x,489,116+rand()*146,ink);
  }

  function tram(p) {
    const {c}=p, ink='#37172a';
    p.sky('#297797','#d7867c',355,'#ffe79d',.13);
    p.planet(322,192,159,['#ed8651','#ffdd88','#fffec3'],-1.44,.95,'gas',-.22);
    skyline(p,365,136,35,'#ad5551');
    skyline(p,381,119,54,'#742e37','#ffe1a3');
    p.mist(329,'#ffab51');
    p.rect(0,366,512,146,p.gradient(366,146,'#a24e45','#34162b'));
    for(const x of [-179,105,235,431]) {
      p.shape([441,352,x,512,x+23,512],ink);
      p.shape([441,352,x+12,512,x+16,512],'#ffbb7a');
    }
    for(const x of [36,476]) {
      p.rect(x,93,9,309,ink);
      p.rect(x-14,108,33,5,ink);
    }
    p.shape([0,24,201,101,512,156],ink,4);
    p.shape([0,142,201,101,512,56],ink,2);
    p.shape([46,114,470,114],ink,2);
    p.shape([171,178,227,137,198,101,150,99,188,135,138,178],ink,7);
    p.shape([137,101,250,101],ink,6);
    p.shape([81,401,388,351,402,369,106,452,11,460],ink);
    p.shape([162,170,256,175,402,253,402,381,225,424,140,423],ink);
    p.shape([221,188,400,260,400,362,223,402],p.gradient(197,185,'#8a1627','#ea4226','#821830'));
    p.shape([239,204,397,262,397,328,239,326],'#ffd790');
    for(let i=0;i<5;i++) {
      const a=1-(1-i/5)**1.37, b=1-(1-(i+1)/5)**1.37;
      const x=241+a*156, w=(b-a)*156-5;
      const y=212+a*56;
      p.shape([x,y,x+w,y+w*.36,x+w,318,x,318],ink);
      p.shape([x+4,y+4,x+w-2,y+4+w*.36,x+w-2,y+23,x+4,308],'#ffac6a');
    }
    p.shape([245,386,401,356,401,361,245,395],'#ffb875');
    const box=(x,y,w,h,r,fill)=>{
      c.beginPath();
      if(c.roundRect) c.roundRect(x,y,w,h,r);
      else c.rect(x,y,w,h);
      c.fillStyle=fill;
      c.fill();
    };
    box(62,170,190,255,30,ink);
    box(65,179,187,222,22,p.gradient(176,218,'#ffcd87','#ffd891','#ec2e19','#a61121'));
    box(65,208,187,109,9,p.gradient(208,109,'#ffe0a3','#ffbd6d'));
    box(113,181,90,20,5,ink);
    box(119,185,77,11,3,'#ffd889');
    for(const x of [74,163]) {
      box(x,213,81,92,7,ink);
      box(x+5,217,72,78,6,p.gradient(215,87,'#673040','#fb9661'));
      p.shape([x+5,221,x+43,217,x+14,280,x+5,288],'#ffe7996b');
      p.rect(x+2,238,77,4,ink);
      p.rect(x+63,218,3,82,ink);
    }
    p.rect(65,313,187,6,'#ffd585');
    p.rect(66,385,185,7,'#ffce87');
    p.rect(106,424,104,10,ink);
    p.rect(75,411,167,9,'#200e1b');
    p.rect(90,427,32,14,'#170c15');
    p.rect(193,427,32,14,'#170c15');
    for(const [x,y,r] of [[255,415,21],[280,410,19],[356,390,13],[373,386,12]]) {
      p.oval(x,y,r*.54,r,'#1a0d19');
      p.oval(x+3,y,r*.3,r*.72,'#703033');
    }
    for(const x of [96,222]) {
      p.oval(x,356,18,18,ink);
      p.star(x,356,27);
      p.oval(x,356,12,12,'#fffada');
      p.glow(x,356,76,'#ff8026',.72);
    }
    p.rect(143,335,29,4,'#ffbd76');
    p.glow(403,324,145,'#ffba52',.86);
    p.star(402,328,22);
  }

  function cassiopeia(p) {
    p.sky('#050927','#311b39',512,'#0e122f',.94);
    p.glow(420,136,246,'#ff9944',.29);
    p.planet(253,269,147,gold,-.64,.21,'gas',-.51,.29);
    p.planet(395,413,39,silver,-.64,.1);
    const stars=[42,78,100,122,131,66,182,89,201,23];
    p.shape(stars,'#ffd9a689',1.8);
    for(let i=0;i<stars.length;i+=2) p.star(stars[i],stars[i+1],i%4?9:14);
    p.star(340,148,19);
  }

  function garden(p) {
    const {rand}=p;
    p.sky('#08242b','#4a885b',408,'#fbed96',.6);
    p.planet(256,209,146,['#174238','#d3e390','#fffeb8'],-.59,-.36);
    p.planet(95,99,39,['#4a5542','#f8cb6a','#fff2ab'],-.59,.23);
    p.ridge(368,56,'#41744d');
    p.ridge(414,65,'#143f38');
    p.mist(359,'#e1ac35');
    for(let j=0;j<20;j++) {
      const x=rand()*538-12, dir=x>256?-1:1;
      const h=78+rand()*99+Math.abs(x-256)**2/264;
      const w=dir*(21+rand()*67), stem=[], ink=j<8?'#13352a':'#051e23';
      for(let k=0;k<=11;k++) {
        const f=k/11, cx=x+w*f*f, cy=528-f*h;
        const sign=k%2?-1:1;
        const reach=(1.34-f)*67;
        stem.push(cx,cy);
        if(k===11) {
          p.glow(cx,cy,34,'#f7b534',.54);
          p.oval(cx+dir*6,cy-7,7,14,'#ffb34e',dir*.77);
          p.oval(cx-dir*3,cy-6,5,11,'#ffd85d',-dir*.41);
          p.oval(cx+dir,cy-4,4,9,'#fffa8a',dir*.53);
        } else {
          p.oval(cx+sign*reach*.45,cy-reach*.39,reach*.74,reach*.24,ink,-sign*.69);
        }
      }
      p.shape(stem,ink,4);
    }
    for(let i=0;i<60;i++) {
      const x=rand()*512,y=240+rand()*270,s=rand()**3*3.1+1;
      p.oval(x,y,s,s,'#ffeda1');
      p.glow(x,y,s*6,'#ffae22',.52);
    }
    p.star(344,93,15);
  }

  function perseids(p) {
    const {rand,c}=p;
    p.sky('#080933','#42206c',480,'#ff6355',.85);
    p.planet(462,510,211,['#531f4b','#b13d62','#ffb764'],-2.36,-.58);
    p.glow(287,344,256,'#e7266d',.25,.44);
    const meteor=(x,y,r)=>{
      c.save();
      c.translate(x,y);
      c.rotate(-.77+.09*(x-256)/512);
      c.scale(r,r);
      c.globalCompositeOperation='lighter';
      const trail=(size,from,to)=>{
        const grad=c.createLinearGradient(0,0,456,0);
        grad.addColorStop(0,from);
        grad.addColorStop(1,to);
        p.shape([0,-size,456,-size*.12,456,size*.12,0,size],grad);
      };
      trail(18,'#ff646430','#fa617409');
      trail(9,'#fe883371','#ff755900');
      trail(4,'#ffe9c9','#ff857800');
      for(let j=0;j<110;j++) {
        const t=rand();
        p.rect(t*277,(rand()-.5)*(8+t*37),6*rand(),1,'#ffb6868f');
      }
      p.glow(0,0,96,'#ff762a',.61);
      p.star(0,0,28);
      c.restore();
    };
    for(let j=0;j<8;j++) meteor(rand()*515,rand()*352,rand()*.12+.045);
    meteor(63,215,.3);
    meteor(305,235,.41);
    meteor(160,280,1.04);
    p.ridge(460,91,'#471638',.24);
    p.ridge(497,83,'#170e2d',.14);
  }

  function frost(p) {
    const {rand}=p;
    p.sky('#0a3688','#62b8ed',369,'#f6ffff',.49);
    p.planet(269,191,126,ice,-2.37,.37,'sea',-.12);
    p.ridge(338,110,'#528fcd');
    p.mist(337,'#bbfaff');
    for(let j=0;j<48;j++) {
      const x=rand()*565-31, y=515;
      const h=94+rand()*141+Math.abs(x-256)*.52;
      const w=h*(.08+rand()*.14), a=x+(240-x)*rand()*.34, b=y-h;
      const top=[a,b], side=[a+w*.81,b+w*1.41], crease=[a-w*.29,b+w*1.9];
      const left=[a-w,b+w*1.25], foot=[x-w*.19,y];
      p.shape([...left,...crease,...foot,x-w,y],p.gradient(b,h,'#76daef','#19579a','#141f5c'));
      p.shape([...side,...crease,...foot,x+w,y],p.gradient(b,h,'#d7ffff','#56abda','#173271'));
      p.shape([...top,...side,...crease,...left],'#edffff');
      p.shape([...top,...left,...crease],'#84c6e7');
      p.shape([...top,...side,x+w,y],'#d2ffff',1.5);
      if(j===21) p.mist(387,'#d3fffc');
    }
    for(let i=0;i<270;i++) {
      const s=.62+rand()**7*3;
      p.oval(rand()*512,rand()*512,s,s,'#ffffffaa');
    }
    p.star(161,120,23,'#d6faff');
  }

  function eclipse(p) {
    const x=249,y=241,r=159;
    p.sky('#0a0514','#330d1f',512,'#0a0c22',.29);
    p.pixels(0,0,512,512,(u,v,d,i)=>{
      const dx=u-x, dy=v-y, h=Math.sqrt(dx*dx+dy*dy)-r;
      if(h<-2) return;
      const angle=Math.atan2(dy,dx);
      const n=cloud(dx*.016,dy*.016)+.22*noise(angle*79,h*.02);
      const corona=(1+.66*n)*(1-.55*Math.cos(angle-.34));
      const ray=1+.64*noise(angle*218,h*.013);
      const flame=Math.exp(-h/(56*corona))*corona*ray;
      const edge=clamp(1-h/(12+9*n));
      d[i]+=162*flame+265*edge;
      d[i+1]+=57*flame+215*edge;
      d[i+2]+=21*flame+155*edge;
    });
    p.oval(x,y,r,r,p.gradient(82,318,'#170917','#050819','#0f0b20'));
    p.glow(132,131,95,'#ff9821',.88);
    p.glow(132,131,237,'#ff9b53',.76,.05);
    p.star(132,131,37);
    p.star(151,115,8);
    p.glow(356,359,51,'#ff7032',.55);
  }

  function helios(p) {
    const {c,rand}=p;
    p.sky('#250617','#831618',512,'#f24a07',.42);
    p.glow(230,280,380,'#ff550c',.76);
    c.save();
    c.globalCompositeOperation='lighter';
    for(let j=0;j<176;j++) {
      const k=rand(), wobble=rand()*8;
      c.beginPath();
      c.moveTo(110+k*57+wobble,185);
      c.bezierCurveTo(159+k*97,-17+k*112,357+k*35,-8+k*62,271+k*31+wobble,245);
      c.lineWidth=.6+rand()**3*5;
      c.strokeStyle=j%3?'#fe350114':'#ffb01415';
      c.stroke();
    }
    c.restore();
    p.planet(96,448,307,['#cb1c01','#ff850c','#ffff8a'],0,1,'sun');
    p.planet(357,257,61,['#290916','#540d05','#ff9d26'],1.91,-.97);
    p.glow(338,314,62,'#ff5d10',.57);
    p.star(338,314,11);
  }

  function dawn(p) {
    const {rand}=p;
    p.sky('#040824','#141933',512,'#0b0921',.62);
    p.planet(134,126,48,silver,.64,-.51);
    // The atmosphere and dark surface are a highly magnified planetary limb.
    p.pixels(0,0,512,512,(x,y,d,i)=>{
      const a=x-568, b=y-909;
      const h=735-Math.sqrt(a*a+b*b);
      if(h < -170) return;
      const rim=Math.exp(-Math.abs(h)/(h>0?9:27));
      if(h>0) {
        const land=cloud(x*.014,y*.036);
        const wisps=cloud(x*.033+land,y*.099+2*land);
        const value=(land+wisps*.63+.58)*(1-.62*clamp(h/251));
        const city=land>.24 && wisps<.12&&noise(x*.37,y*.31)>.32 ? 196:0;
        d[i]=5+value*27+city;
        d[i+1]=12+value*55+city*.65;
        d[i+2]=29+value*77+city*.22;
      }
      const light=Math.exp(-Math.abs(h)/3)*175;
      d[i]+=33*rim+light;
      d[i+1]+=151*rim+light;
      d[i+2]+=252*rim+light;
    });
    p.glow(276,231,207,'#ff4a0f',.98);
    p.glow(276,231,157,'#ff7b05',.84,.49);
    p.glow(276,231,274,'#ffb543',.84,.058);
    p.star(276,231,55);
    for(let j=0;j<8;j++) {
      const t=rand();
      p.glow(276-211*t,231+236*t,6+rand()*32,'#ff6352',.12);
    }
  }

  function midnight(p) {
    const {rand}=p;
    p.sky('#090633','#4832a1',350,'#ff8e9f',.87);
    p.planet(162,160,103,['#271a6d','#f69ecc','#fff7cb'],-2.64,-.32);
    p.planet(281,77,27,silver,-2.64,-.38);
    skyline(p,380,114,19,'#71378b','#ffccb8');
    p.mist(328,'#ff6384');
    skyline(p,418,161,39,'#321c6c','#ffbeab');
    skyline(p,517,192,50,'#12123c','#ffac7e');
    const ink='#0b0924';
    for(const [x,y,w] of [[85,292,69],[378,159,83],[283,294,46]]) {
      p.rect(x-w/2,y,w,512-y,ink);
      p.rect(x-w*.3,y-24,w*.6,26,ink);
      p.rect(x-7,y-42,14,30,ink);
      p.rect(x-1.6,y-78,3,44,ink);
      p.star(x,y-78,8,'#ff4463');
      p.rect(x-w*.28,y-20,w*.56,3,'#fe8c72');
      p.rect(x-w*.42,y+10,w*.84,4,'#e5627b');
      for(let i=y+28;i<512;i+=12) {
        for(let j=x-w*.39;j<x+w*.41;j+=10) {
          if(rand()>.36) p.rect(j,i,6,6,rand()>.42?'#ffc483':'#825690');
        }
      }
    }
    p.glow(379,162,100,'#ed4d6e',.31);
    p.star(379,81,12,'#ff4549');
  }

  function blueWindows(p) {
    const ink='#050c27';
    p.sky('#050e3b','#174caa',340,'#f49c81',.77);
    p.planet(311,177,147,['#7896d6','#dee6ff','#fff3cc'],-1.92,.84);
    p.star(93,114,13,'#bcdfff');
    p.glow(153,231,214,'#ed85a4',.36,.1);
    skyline(p,356,111,24,'#2d4382','#ffc681');
    p.mist(286,'#fe8559');
    skyline(p,376,121,42,'#122258','#ffad5c');

    // Slate, raised seams and chimney caps in the blue hour.
    p.rect(0,369,512,143,ink);
    p.shape([0,318,512,223,512,384,0,479],p.gradient(238,236,'#254895','#112458',ink));
    for(let x=0;x<576;x+=24) {
      const y=318-.185*x;
      p.shape([x,y,x-45,y+169],'#081938',5);
      p.shape([x+3,y,x-42,y+169],'#5d97e751',2);
    }
    for(const [x,y] of [[21,223],[158,198],[457,121]]) {
      p.rect(x,y,25,326-.185*x-y,ink);
      p.rect(x+19,y,6,320-.185*x-y,'#233c73');
      p.rect(x-4,y,33,9,ink);
      p.rect(x+2,y-18,8,18,ink);
      p.rect(x+15,y-14,8,14,ink);
    }
    p.shape([0,318,512,223],ink,9);
    p.shape([0,313,512,218],'#7eb4fd',2);
    p.shape([0,479,512,384],'#315590',5);
    for(let i=0;i<8;i++) {
      const x=21+64*i, y=504-.185*x, warm=i===4||i===7;
      p.rect(x,y,37,85,warm?'#ffba58':'#1c469e');
      p.rect(x+16,y,5,85,ink);
      p.rect(x,y+17,37,5,ink);
      if(warm) p.glow(x+18,y+28,65,'#fe712b',.42);
    }

    // A vibraphone rehearsal in the one lit attic.
    for(const x of [89,249,409]) {
      const y=297-.185*x, warm=x===249;
      p.shape([x-55,y,x,y-54,x+55,y,x+55,y+140,x-55,y+140],ink);
      p.shape([x-73,y+8,x,y-56,x+65,y+5],ink,12);
      p.shape([x-74,y,x,y-64,x+69,y],'#8dbdff',3);
      p.rect(x-43,y+8,86,117,warm ? p.gradient(y,128,'#fb7324','#ffdd75','#ffaa46')
        : p.gradient(y,128,'#153fbb','#287ff3','#6adaff'));
      p.shape([x-43,y+38,x+10,y+8,x+33,y+8,x-43,y+66],'#e8ffff29');
      p.rect(x-44,y+36,88,6,ink);
      if(warm) {
        p.oval(x-5,y+57,9,10,ink,-.36);
        p.oval(x-10,y+77,12,16,ink,.12);
        p.shape([x-14,y+70,x-23,y+79,x-18,y+82],ink,5);
        p.shape([x-19,y+82,x-28,y+75],ink,2);
        p.oval(x-28,y+75,3,3,ink);
        p.shape([x-4,y+70,x+5,y+80,x+15,y+77],ink,5);
        p.shape([x+14,y+78,x+25,y+66],ink,2);
        p.oval(x+25,y+66,3,3,ink);
        p.shape([x-17,y+86,x-4,y+86,x,y+126,x-6,y+126,x-11,y+102,x-15,y+126,x-21,y+126],ink);
        p.rect(x-34,y+87,68,6,ink);
        for(let i=0;i<11;i++) p.rect(x-31+i*6,y+93,4,22-i);
        for(const dx of [-32,27]) p.rect(x+dx,y+91,5,36,ink);
        p.glow(x+24,y+62,92,'#ff8530',.31);
      } else {
        p.rect(x-3,y+7,6,119,ink);
        p.glow(x,y+94,78,'#2083fd',.43);
      }
      p.rect(x-60,y+132,120,7,'#162b59');
      p.rect(x-60,y+132,120,2,warm?'#feaf68':'#67bdff');
    }
    p.star(451,236,10,'#75caff');
  }

  function rooftops(p) {
    const {c}=p;
    p.sky('#483873','#b495da',367,'#ffefcc',.43);
    p.planet(249,183,126,['#d398b3','#ffdab9','#fff8d8'],-1.3,.86);
    p.glow(247,223,352,'#ffc4c7',.30,.68);
    p.glow(364,141,196,'#ffb8d2',.58,.08);
    p.star(424,72,12,'#ffc4de');
    const tower=(x,y,w,ink,shade)=>{
      c.save();
      c.translate(x,y);
      c.scale(w/100,w/100);
      p.rect(-42,0,84,560,ink);
      p.rect(9,0,33,560,shade);
      c.fillStyle=ink;
      c.beginPath();
      c.moveTo(-49,0);
      c.bezierCurveTo(-49,-61,-19,-44,0,-94);
      c.bezierCurveTo(19,-44,49,-61,49,0);
      c.fill();
      c.fillStyle=shade;
      c.beginPath();
      c.moveTo(20,0);
      c.bezierCurveTo(20,-58,10,-49,0,-94);
      c.bezierCurveTo(19,-44,49,-61,49,0);
      c.fill();
      p.rect(-52,-3,104,8,ink);
      p.rect(-2,-132,4,45,ink);
      p.oval(0,-95,7,7,ink);
      p.rect(-48,52,96,6,ink);
      for(const i of [-30,-10,10,30]) {
        p.rect(i-5,22,10,22,'#ffbb6e');
        p.oval(i,22,5,9,'#ffdf95');
      }
      p.glow(0,29,76,'#ff9749',.43,.62);
      c.restore();
    };
    skyline(p,427,101,17,'#89669f','#ffdf94');
    for(const [x,y,w] of [[37,303,54],[174,338,62],[223,306,35],[324,278,56],[482,234,41]]) {
      tower(x,y,w,'#9774a7','#735b9a');
    }
    p.glow(255,353,401,'#ffa77c',.20,.16);
    p.ridge(392,42,'#69508a',-.07);
    tower(403,328,113,'#514082','#2b285f');
    p.glow(352,417,316,'#f694a3',.53,.39);
    skyline(p,487,68,38,'#47356f','#ffbe6e');
    tower(99,296,151,'#2c2664','#14133e');
    p.star(99,98,8,'#ffcf94');
    p.ridge(482,53,'#19163b',.08);
    // Swifts against the luminous sky, the left wing catching the dawn.
    for(const [x,y,s,a] of [[269,145,1,-.31],[191,92,.53,.19],[347,109,.41,-.49],[211,192,.35,-.18]]) {
      c.save();
      c.translate(x,y);
      c.rotate(a);
      c.scale(s,s);
      c.fillStyle='#231b4e';
      c.beginPath();
      c.moveTo(-58,-26);
      c.bezierCurveTo(-24,-22,-9,-18,0,-6);
      c.bezierCurveTo(15,-21,34,-23,54,-21);
      c.bezierCurveTo(30,-18,12,-7,4,5);
      c.lineTo(-7,16);
      c.bezierCurveTo(0,-4,-27,-16,-58,-26);
      c.fill();
      c.restore();
    }
  }

  function streetlights(p) {
    const {c,rand}=p, ink='#1b1022';
    p.sky('#330e25','#b04427',308,'#ffcb71',.39);
    p.planet(340,148,104,['#a83322','#e88435','#ffe6a4'],-.8,-.25);
    p.glow(322,221,243,'#ff8853',.53,.66);
    skyline(p,330,109,33,'#a5402d','#ffcd7a');
    p.mist(295,'#ffa539');
    const vx=283, vy=290;
    p.rect(0,vy,512,222,p.gradient(vy,222,'#ffac49','#943631','#361628',ink));
    p.shape([0,318,vx,vy,0,467],'#3d172b');
    p.shape([512,310,vx,vy,512,455],'#431929');
    p.glow(vx,vy,172,'#ffbc53',.66,.61);
    for(const [x,y,w] of [[253,382,33],[162,462,22],[409,451,29]]) {
      p.glow(x,y,w,'#ff9426',.72,5);
    }
    for(let i=0;i<820;i++) {
      const y=vy+8+rand()*213, x=rand()*512;
      const d=(y-vy)/222;
      const light=Math.abs(x-254)<d*55 || Math.abs(x-162)<d*41 || Math.abs(x-412)<d*37;
      p.rect(x,y,rand()*d*22+1,rand()*d*2.7+.4,light?'#ffbf637a':'#160c2173');
    }
    // Foreshortened cast-iron lamps in alternating pools of amber fog.
    function lamp(x,y,s,dir) {
      c.save();
      c.translate(x,y);
      c.scale(s*dir,s);
      p.shape([-10,0,-6,-282,6,-282,10,0],ink);
      p.rect(-18,-28,36,28,ink);
      p.rect(-12,-52,24,30,ink);
      p.rect(-12,-282,24,10,ink);
      c.strokeStyle=ink;
      c.lineWidth=11;
      c.beginPath();
      c.moveTo(0,-253);
      c.bezierCurveTo(0,-390,128,-379,128,-308);
      c.stroke();
      p.shape([0,-244,73,-355],ink,5);
      p.oval(128,-307,8,11,ink);
      p.shape([94,-277,128,-307,162,-277,151,-275,144,-220,112,-220,105,-275],ink);
      p.shape([108,-274,148,-274,140,-229,116,-229],'#fff4a8');
      p.rect(126,-275,4,47,'#c96931');
      p.oval(128,-216,6,9,ink);
      p.glow(128,-250,142,'#ff6c14',.80);
      p.glow(128,-254,47,'#ffdc63',.78);
      c.restore();
    }
    for(const s of [.07,.12,.20,.39,1]) {
      lamp(vx-243*s,vy+146*s,s,1);
      lamp(vx+207*s,vy+127*s,.82*s,-1);
      if(s<1) p.glow(vx,vy,150,'#ff9b48',.19);
    }
    // The last musician walking home with a double bass.
    p.shape([234,399,266,399,222,455,159,512,82,512],'#170c2180');
    p.oval(250,401,32,5,'#160d20');
    p.oval(255,308,9,10,ink);
    p.oval(255,301,16,3,ink,.12);
    p.shape([245,301,248,289,264,291,265,302],ink);
    p.shape([236,325,255,314,271,321,277,351,271,353,266,338,270,373,233,376],ink);
    p.shape([249,323,223,340,216,329],ink,7);
    p.oval(274,354,3,6,ink,.2);
    p.shape([239,368,250,368,246,402,233,402,239,397],ink);
    p.shape([252,367,264,367,267,390,273,394,261,396],ink);
    c.save();
    c.translate(223,346);
    c.rotate(-.27);
    p.rect(-4,-79,8,66,ink);
    p.oval(0,-77,6,9,ink);
    p.oval(0,-14,17,15,ink);
    p.shape([-14,-10,12,-10,10,1,16,10,-16,11,-10,0],ink);
    p.oval(0,20,21,21,ink);
    p.shape([-15,-21,0,-28,14,-20],'#e98d52',1.8);
    p.rect(0,-62,2,80,'#8e4b42');
    p.rect(-8,12,16,3,'#cf6c38');
    c.restore();
  }

  function curve(p,points,ink,width=0) {
    const {c}=p;
    c.beginPath();
    c.moveTo(points[0],points[1]);
    for(let i=2;i<points.length;i+=6)
      c.bezierCurveTo(points[i],points[i+1],points[i+2],points[i+3],points[i+4],points[i+5]);
    if(width) {
      c.lineWidth=width;
      c.strokeStyle=ink;
      c.stroke();
    } else {
      c.fillStyle=ink;
      c.fill();
    }
  }

  // Night Line. Follow the copper rails from the foot of the picture to
  // the train. Its last carriage vanishes in the blue haze across the river.
  function transit(p) {
    const {c,rand}=p, ink='#080d29';
    p.sky('#060823','#173196',291,'#e56b64',.57);
    p.planet(249,183,152,['#333376','#9c91df','#ffe7bd'],-.60,.53,'gas',-.22,.124);
    p.glow(250,220,313,'#5c39c2',.34,.29);
    p.star(385,101,12,'#ffc386');
    skyline(p,293,106,16,'#3f387e','#ffcf7e');
    p.mist(251,'#e8543c');
    skyline(p,354,157,31,'#151946','#ffaf68');
    for(const [x,y,w] of [[-8,134,59],[36,173,43],[433,158,43],[474,85,51]]) {
      p.rect(x,y,w,403,ink);
      p.rect(x+11,y-13,w-23,13,ink);
      p.rect(x+w*.52,y-52,2,41,ink);
      p.oval(x+w*.52,y-52,2,2,'#ff553d');
      for(let j=0;j<21;j++)for(let i=0;i<4;i++)if(rand()<.55)
        p.rect(x+5+i*(w-6)/4,y+12+j*11,w*.115,6,rand()<.44?'#ff8b4e':'#334c96');
    }
    p.rect(0,320,512,192,p.gradient(320,192,'#291848','#050818'));
    for(let i=0;i<230;i++) {
      const x=rand()*512, y=321+rand()**1.6*191;
      p.rect(x,y,rand()*15+2,1.3,rand()<.52?'#4963d980':'#fc64374f');
    }
    // A long exposure picked up both the rail reflections and nearby traffic.
    for(const dx of [-206,-177,-149,-58,51,116,225,279]) {
      const line=[538,276+dx*.05,373,308+dx*.19,197+dx*.47,333,dx+104,535];
      for(const [width,col] of [[29,'#fd2c1029'],[12,'#ff37138c'],[5,'#ff6e19'],[1.9,'#ffec92']])
        curve(p,line,col,width);
    }
    // The amber streaks are picked up by the puddles between the rails.
    for(let i=0;i<196;i++) {
      const t=rand(), y=398+122*t;
      const x=rand()<.5?313+rand()*152-18*t:28+rand()*178-63*t;
      p.oval(x,y,2+rand()**2*16,.44+rand()*.83,i%2?'#ff8b2887':'#535ab46f');
    }
    p.glow(429,288,116,'#ff4625',.55,.29);
    for(const [x,y,s] of [[77,150,1],[418,192,.65],[496,213,.43]]) {
      p.rect(x,y,5*s,180*s,ink);
      p.rect(x,y+3,104*s,3*s,ink);
      p.shape([x,y+40*s,x+48*s,y+4],ink,3*s);
      p.star(x+101*s,y+5,9*s);
    }
    curve(p,[0,110,235,194,327,191,533,200],ink,2);
    curve(p,[0,178,180,136,260,184,540,217],ink,2);
    p.shape([152,243,210,204,154,166,229,167,251,204,196,242],ink,5);
    p.rect(140,164,92,4,ink);

    p.shape([172,220,263,225,484,242,484,286,242,393,167,384],ink);
    p.shape([236,231,476,246,476,278,236,359],p.gradient(235,114,'#fe6d34','#af2431','#381338'));
    p.shape([242,235,474,247,474,267,242,316],ink);
    for(let i=0;i<12;i++) {
      const a=1-(1-i/12)**1.56, b=1-(1-(i+1)/12)**1.56;
      const x=249+222*a,u=246+222*b;
      p.shape([x,243+8*a,u,243+8*b,u,302-35*b,x,302-35*a],i%4?'#ffba53':'#ffeb99');
      if(i%3===0) p.shape([x,244+9*a,x,348-72*a],ink,4-2*a);
      if(i<7 && i!==2) {
        const d=1-.74*a, h=291-29*a;
        p.oval(x+8*d,h-2*d,4*d,5*d,'#7f2c38');
        p.oval(x+9*d,h+9*d,7*d,7*d,'#7f2c38');
      }
    }
    p.shape([259,347,477,278],'#ffa445',4);
    p.shape([260,324,475,272],'#ffcc7b',1.7);
    p.shape([262,318,469,269],'#60142b',3);
    for(const x of [271,339,421]) {
      const s=(x-271)/183;
      p.oval(x,367-74*s,7-s*4,17-10*s,ink,.1);
      p.oval(x+2,367-74*s,3-s,9-6*s,'#352140',.1);
    }
    p.shape([214,228,480,244],'#cbcbff',3);
    const box=(x,y,w,h,r,fill)=>{
      c.beginPath();
      c.roundRect(x,y,w,h,r);
      c.fillStyle=fill;
      c.fill();
    };
    box(104,218,156,176,29,ink);
    box(109,224,145,151,27,p.gradient(222,148,'#fcaa6b','#ff6417','#d11d27'));
    box(114,231,135,90,20,ink);
    box(122,250,119,63,12,p.gradient(250,62,'#121945','#3251a4','#bb6291'));
    box(149,235,66,9,3,'#ffac34');
    p.rect(157,236,48,2,'#ffed97');
    for(let i=0;i<9;i++)p.rect(157+6*i,240,3,2,'#fff5b4');
    p.rect(129,225,104,2,'#fff3c8');
    p.shape([149,251,190,251,135,308,124,305],'#91ccff4d');
    p.shape([164,310,149,300,149,277,156,277,156,271,166,271,166,290,173,291,173,310],'#13133288');
    p.shape([190,282,239,254,239,262,190,290],'#e8ffff23');
    p.rect(179,250,5,64,ink);
    p.shape([123,293,241,293,241,314,123,314],'#172048ac');
    p.oval(218,289,6,7,ink);
    p.oval(218,305,13,12,ink);
    p.rect(121,311,121,5,ink);
    p.rect(116,331,133,4,'#ffbc71');
    p.rect(125,368,114,9,ink);
    p.rect(164,359,36,5,'#ffb967');
    p.rect(137,381,95,2,'#545470');
    for(let i=0;i<3;i++)p.rect(160,339+i*4,44,2,'#b52e1b');
    p.rect(119,315,127,2,'#bb5d63');
    for(const x of [132,230]) {
      p.oval(x,347,15,14,ink);
      p.glow(x,347,96,'#ff5e0e',.74);
      p.star(x,347,23,'#ffb350');
      p.oval(x,347,9,8,'#ffffcd');
      p.glow(x,347,133,'#ffc75e',.48,.036);
    }
    p.glow(141,414,142,'#fe3316',.4,.46);
  }


  function citrus(p) {
    const {rand,c}=p;
    const leaf=(x,y,r,a,ink)=>{
      c.save();
      c.translate(x,y);
      c.rotate(a);
      curve(p,[0,0,r*.18,-r*.36,r*.65,-r*.23,r,0,r*.65,r*.18,r*.42,r*.36,0,0],ink);
      curve(p,[1,0,r*.34,r*.021,r*.72,-r*.066,r*.91,-1],'#e1e57178',1.7);
      c.restore();
    };
    const lemon=(x,y,r,a)=>{
      c.save();
      c.translate(x,y);
      c.rotate(a);
      c.scale(r,r);
      const g=c.createRadialGradient(.38,-.6,.02,.28,-.38,1.56);
      ['#fff8a0','#ffe631','#ffbf08','#ef7013'].forEach((col,i)=>g.addColorStop(i/3,col));
      curve(p,[0,-1.23,.17,-1.07,.91,-1.05,.94,-.12,
        .97,.59,.65,.92,.17,1.12,.01,1.32,-.17,1.31,-.23,1.11,
        -.68,.87,-.99,.64,-.91,-.26,-.85,-.89,-.27,-1.08,0,-1.23],g);
      for(let j=0;j<82;j++) {
        const a=rand()*TAU,d=.87*Math.sqrt(rand());
        p.oval(Math.sin(a)*d,Math.cos(a)*d,.013,.022,j%2?'#f68c0069':'#fff7b289');
      }
      p.oval(.48,-.51,.086,.2,'#fffdd388',-.55);
      p.oval(.37,-.69,.06,.04,'#fffde6');
      p.shape([0,-1.16,-.21,-.97,.01,-1.025,.18,-.93],'#62620e');
      c.restore();
    };
    p.sky('#083579','#097ad8',272,'#b4f1ef',0);
    for(let i=0;i<76;i++) {
      const x=rand()*512;
      p.oval(x,192-26*Math.sin(x*.021)-rand()*19,6+rand()*43,1+rand()*9,'#fffae764');
    }
    p.planet(291,120,33,['#3478ba','#abedef','#ffffc7'],-1.12,.73);
    for(const [x,y,w] of [[231,188,12],[257,162,9],[195,198,7]]) {
      curve(p,[x-w,y-5,x-7,y-7,x-4,y,x,y,x+2,y-6,x+w*.7,y-9,x+w,y-8],'#1b577d',1.72);
    }
    p.glow(338,87,98,'#7dcdf8',.52);
    p.ridge(248,34,'#519fb9',-.04);
    p.rect(0,256,512,134,p.gradient(256,126,'#1266af','#039fc2','#6bcbbb'));
    for(let i=0;i<350;i++) p.rect(rand()*512,256+93*rand(),3+18*rand(),.6+rand()*1.7,'#fcfff782');
    p.shape([165,263,165,286,148,286],'#fff9d8');
    p.shape([168,270,175,286,168,286],'#fff9d8');
    p.shape([146,288,177,288,173,292,151,292],'#1b436b');
    for(let i=0;i<11;i++) {
      const x=234+rand()*170, y=271+rand()*34, h=62+rand()*49;
      p.oval(x,y-.5*h,h*.061,h*.51,'#155448',rand()*.1);
    }
    for(let j=0;j<2;j++)for(let x=215;x<430;x+=34) {
      const y=243+j*38+rand()*25;
      p.rect(x,y,46,74,j?'#fcb173':'#fff5cf');
      p.rect(x,y,12,74,'#c4613d');
      p.shape([x-6,y,x+21,y-17,x+51,y,x+45,y+3,x,y+3],'#dc4c26');
      p.rect(x+17,y+14,9,16,'#164c66');
    }
    // Sunlit campanile above the village.
    p.rect(311,177,38,128,'#fff4d3');
    p.rect(311,177,12,128,'#e4945e');
    p.rect(329,243,12,19,'#29567a');
    p.rect(303,301,52,5,'#b35133');
    p.rect(304,306,52,29,'#ffe9b2');
    p.oval(330,324,9,10,'#b86033');
    p.rect(321,324,18,11,'#b86033');
    p.rect(326,319,11,16,'#86442e');
    p.rect(311,309,39,3,'#fffbd9');
    p.oval(330,181,20,20,'#eb7438');
    p.oval(334,178,14,16,'#ffe26e');
    p.rect(305,180,51,7,'#ae432b');
    p.rect(307,213,47,5,'#c26949');
    p.rect(328,146,3,18,'#803735');
    p.rect(324,150,12,2,'#803735');
    p.oval(336,197,6,9,'#203c55');
    p.rect(330,196,12,12,'#203c55');
    p.rect(0,336,512,176,p.gradient(336,175,'#ffecbb','#ffaf64','#df814d'));
    for(let x=-254;x<820;x+=88)p.shape([258+(x-258)*.17,336,x,512],'#ffeaac',2);
    for(const y of [347,361,382,413,456])p.rect(0,y,512,2,'#fff5c3');
    for(let i=0;i<4;i++) {
      p.rect(89+22*i,336+14*i,224-37*i,15,'#ed9963');
      p.rect(89+22*i,336+14*i,224-37*i,4,'#ffefc0');
    }
    p.shape([0,317,119,330,300,512,0,512],'#603b4870');
    p.shape([504,321,403,320,241,512,512,512],'#5e3d4d70');

    // The opening is painted around the view; its tiles follow the arch.
    const vault=(r,ink)=>{
      const points=[0,512,0,0,512,0,512,512,255+r,512];
      for(let i=0;i<=72;i++)points.push(255+r*Math.cos(i*PI/72),220-r*Math.sin(i*PI/72));
      p.shape([...points,255-r,512],ink);
    };
    vault(166,'#9b5038');
    vault(181,'#175798');
    vault(194,'#ffe79a');
    vault(227,p.gradient(0,512,'#faca75','#fff0ad','#ce5a2c'));
    for(let i=0;i<32;i++) {
      const a=i/32*PI;
      p.oval(255+187*Math.cos(a),220-187*Math.sin(a),3.7,6,'#ffe89b',-a);
      p.shape([255+195*Math.cos(a),220-195*Math.sin(a),255+227*Math.cos(a),220-227*Math.sin(a)],'#cf894e',1.7);
    }
    for(const x of [25,459]){
      p.rect(x-23,217,72,17,'#ac5934');
      p.rect(x-24,210,74,9,'#fff8c7');
    }
    for(let j=0;j<9;j++)p.shape([420,372,384+j*14,301-29*Math.sin(j)],'#124f44',5);
    for(let j=0;j<85;j++) {
      const x=370+rand()*139, y=241+rand()*126;
      leaf(x,y,16+rand()*36,rand()*TAU,j%3?'#154f41':'#3e883a');
      if(j%2)p.oval(x,y,6,9,j%4===1?'#e83356':'#ff7770',rand()*PI);
    }
    p.oval(381,481,92,11,'#73292f51',-.062);
    p.shape([366,368,479,368,462,475,390,475],p.gradient(380,90,'#036fb4','#122671'));
    p.rect(362,363,122,16,'#fff9d4');
    p.rect(376,404,94,5,'#ffd847');
    p.rect(383,442,83,4,'#fffde8');
    for(let i=0;i<5;i++)p.shape([388+i*16,425,396+i*16,415,404+i*16,425,396+i*16,435],'#fff7c0');

    curve(p,[-42,194,95,66,110,24,280,-18],'#3e341c',19);
    for(let i=0;i<96;i++) {
      const x=rand()*309, y=rand()*(236-.74*x)-22;
      leaf(x,y,26+rand()*82,rand()*TAU,['#04342e','#075340','#107041','#529232'][i%4]);
    }
    for(const [x,y,r,a] of [[37,100,36,.61],[191,104,48,-.22],[268,39,29,-.84],[88,213,51,.34]]) {
      leaf(x,y-.81*r,r*1.72,-.34,'#246632');
      lemon(x,y,r,a);
      leaf(x+7,y-r,r*1.4,-2.62,'#408333');
    }
    for(const [x,y] of [[148,158],[127,145],[236,39],[34,246],[187,20]]) {
      for(let j=0;j<5;j++) {
        const a=TAU*j/5;
        p.oval(x+6*Math.cos(a),y+6*Math.sin(a),6,3.8,'#fffad3',a);
      }
      p.oval(x,y,4,4,'#ffb007');
    }
    p.glow(195,114,106,'#ffc429',.13);
  }


  function magnet(p) {
    const {c,rand}=p, ink='#120e36';
    p.sky('#10072f','#552487',512,'#0e305a',.91);
    p.glow(26,230,366,'#b224a2',.58,.51);
    p.star(249,72,9,'#fe8cb4');
    p.star(434,352,16,'#92f3ff');
    for(let i=0;i<62;i++) {
      const x=rand()*512,y=rand()*512, d=rand()**3*107;
      p.shape([x,y,x+.98*d,y-d],'#ffc6ff68',1+rand()*1.7);
    }

    p.planet(109,89,113,['#402570','#be46c9','#ffd8f7'],1.11,-.18,'gas',.1);
    c.save();
    c.translate(288,211);
    c.rotate(-.767);
    // Opposite magnetic poles draw two luminous ribbons in the exhaust.
    for(const dir of [-1,1]) {
      const beam=(width,bow)=>[-523,-dir*bow,-316,dir*(134+bow),-277,dir*(13+width),-78,dir*(48+width)];
      for(let j=0;j<39;j++) {
        const t=rand();
        const col=j%3?'#4efbfc62':'#bc67ff7a';
        curve(p,beam((t-.5)*8,rand()*243-97),col,rand()*2.9+.9);
      }
      for(const [w,col] of [[85,'#2fd9ff17'],[54,'#14faff18'],[26,'#11f5ed62'],[15,'#2afdee'],[6,'#ddfffc']])
        curve(p,beam(0,5),col,w);
      p.glow(-126,dir*48,158,'#03edff',.63,.37);
    }
    curve(p,[-477,-23,-267,43,-252,-29,-54,0],'#f550f659',27);
    p.glow(-214,-4,122,'#f315e2',.46,.17);
    for(let i=0;i<106;i++) {
      const x=-137-rand()*265,y=rand()*57-24;
      p.oval(x,y,rand()*3.5,.4+rand()*.81,i%3?'#ffc9fc99':'#ffffefdc');
    }
    curve(p,[-477,-23,-267,43,-252,-29,-54,0],'#ffd1f4',5);

    // Delta fins, recessed turbofans and brushed metal fuselage.
    const wing=(dir)=>{
      c.save();
      c.scale(1,dir);
      p.shape([77,9,-91,124,-138,129,-72,9],ink);
      p.shape([61,19,-91,117,-129,124,-53,18],dir<0?'#aaa1f9':'#8960b7');
      p.shape([58,19,-86,117,-98,118,-39,31],'#f3dffc');
      p.shape([-49,54,-109,89,-129,124,-114,116,-50,64],'#da235d');
      p.shape([-71,32,-105,59,-91,91,16,30],'#4d2779');
      p.shape([-93,110,-92,96,-51,74],'#332865',1.7);
      p.shape([-103,91,-70,38],'#ffc6d1',1.5);
      p.shape([-101,33,-99,62,-55,62,47,18],ink);
      p.shape([-88,36,-88,59,-59,59,32,25],p.gradient(33,28,'#7c57a5','#fffce7','#693780'));
      p.rect(-99,37,8,22,'#1ccce8');
      p.oval(-99,48,4,10,'#c6fff7');
      p.star(-101,48,17,'#00edff');
      p.oval(-131,124,3,3,'#ff4963');
      p.glow(-131,124,24,'#ff294f',.73);
      c.restore();
    };
    wing(-1);
    wing(1);
    const hull=[-88,-23,18,-67,88,-35,191,0,66,34,-8,64,-88,23,-96,4,-96,-7,-88,-23];
    curve(p,hull,ink,10);
    curve(p,hull,p.gradient(-42,84,'#69ffff','#fff5dc','#deb5e9','#53459a','#1b205b'));
    curve(p,[-67,-24,24,-47,123,-26,182,-1,102,-10,-15,2,-67,-24],'#fbf8de');
    curve(p,[-57,14,15,37,116,14,182,1,86,32,4,54,-57,14],'#24215d');
    curve(p,[34,-30,73,-50,104,-34,139,-10,94,-8,51,-11,34,-30],ink);
    curve(p,[46,-29,66,-41,101,-34,125,-14,94,-13,55,-16,46,-29],
      p.gradient(-36,24,'#8affff','#168cb1','#182568'));
    curve(p,[77,-35,89,-36,103,-29,112,-23],'#f5fff0',2);
    p.shape([87,-36,69,-17],ink,3);
    p.shape([130,-12,182,0,137,9],'#ea3459');
    curve(p,[115,-21,128,-13,130,-1,119,15],'#684d8f',1.1);
    curve(p,[11,-34,41,-26,45,17,14,34],'#594782',1.4);
    curve(p,[63,22,92,15,113,8,121,3],'#a0fdfd',1.4);
    p.shape([60,-3,68,6,82,1,71,10,63,10],'#db2f67');
    p.shape([-39,28,-27,22,17,22],'#423273',1.6);
    for(let i=0;i<4;i++) {
      p.oval(9-16*i,9,6,6,ink);
      p.oval(9-16*i,9,3,3,'#87ffe7');
    }
    p.shape([-68,-11,-141,-30,-120,-4,-27,-4],ink);
    p.shape([-73,-15,-134,-26,-123,-9,-51,-7],'#f04c63');
    p.star(-96,1,19,'#ff7ac4');
    p.star(111,-23,12,'#8cefff');
    c.restore();
  }


  function snow(p) {
    const {rand}=p, ink='#0b1633';
    p.sky('#121f4a','#3871af',286,'#b3ecff',.24);
    p.glow(232,176,302,'#8bd9fd',.43);
    p.planet(145,106,65,['#5076bc','#b5ddff','#f4f4ff'],-1.03,.82);
    p.mist(167,'#90caff');
    p.ridge(212,124,'#4e71a0',-.12);
    p.ridge(233,98,'#274979',.12);
    for(let i=0;i<130;i++) pine(p,rand()*512,301+rand()*53,51+rand()*101,'#1c3964');
    p.mist(252,'#5b87ba');
    for(let i=0;i<28;i++) {
      const x=rand()*512;
      pine(p,x,336+rand()*41,(.36+Math.abs(x-258)/138)*(41+rand()*81),'#091c39');
    }
    curve(p,[-15,312,115,300,182,367,540,291,540,391,540,439,540,512,300,512,120,512,-15,512],
      p.gradient(305,208,'#c7e4ff','#769cd8','#173264'));
    // Smoke warms the blue of the far slope.
    for(let i=0;i<15;i++) {
      const t=i/15;
      curve(p,[333,165,307+52*t,106,432+47*t,105,396+78*t,10],'#b3d2e811',3+7*t);
    }
    p.rect(319,168,28,101,ink);
    p.rect(325,178,4,50,'#455281');
    for(let i=0;i<4;i++) p.rect(320,180+i*6,20,1,'#5771a4');
    p.rect(315,165,36,9,ink);
    p.oval(333,165,19,4,'#e1faff');
    p.shape([120,355,253,139,407,310,407,359],ink);
    p.shape([264,148,348,214,439,339,360,338],'#204171');
    p.shape([138,348,263,164,373,347],p.gradient(194,152,'#101532','#512440'));
    for(let i=0;i<19;i++) {
      const d=4+i*5.68, y=182+8.9*i;
      p.rect(258-d,y,d*2,2,'#0f102de3');
    }
    p.shape([253,133,343,186,449,337,375,337],'#abc9f7');
    p.shape([253,133,247,146,366,328,375,339,395,337],'#6483b9');
    p.shape([94,340,250,134,402,349,355,349,254,191,133,354],ink);
    p.shape([88,334,244,125,262,135,407,342,385,344,252,159,118,341],'#c0deff');
    for(let j=0;j<28;j++) {
      const x=j*5.56;
      p.oval(93+x,330-x*1.31,7,9,'#def4ff',.51);
      p.oval(258+x*.93,133+x*1.32,7,8,'#a7c9f4',-.51);
    }
    p.shape([281,152,327,177,351,201],'#668ac1',1.8);
    p.shape([269,146,304,168,315,181],'#efffff',1.5);
    for(let j=0;j<7;j++)p.shape([282+20*j,171+22*j,310+19*j,174+25*j],'#668ac151',1.5);
    p.glow(252,294,149,'#ff5428',.52);
    p.shape([191,352,191,278,253,203,315,278,315,352],ink);
    p.shape([200,353,200,282,253,217,306,282,306,353],
      p.gradient(221,132,'#f97525','#ffb332','#ffed8d'));
    p.rect(195,275,116,7,'#67352b');
    for(const x of [214,250,285])p.rect(x,279,5,72,'#70362e');
    p.rect(250,220,5,57,'#763c31');
    p.rect(199,335,107,17,'#52202b');
    // A reader silhouetted in the window, and a cat on the sill.
    p.oval(269,303,9,11,'#3b1a2c',-.35);
    p.oval(272,328,11,19,'#3b1a2c',-.1);
    p.shape([274,316,262,326,248,316],'#3b1a2c',5);
    p.shape([240,310,256,316,259,323,244,319],'#3b1a2c');
    p.oval(229,331,11,6,'#3b1a2c');
    p.oval(235,325,6,6,'#3b1a2c');
    p.shape([229,325,230,316,235,321,240,316,241,325],'#3b1a2c');
    p.glow(251,276,88,'#ff830d',.54);
    p.glow(245,343,129,'#fa5921',.48,.29);
    curve(p,[-5,351,79,312,180,359,237,348,344,356,412,302,522,319,525,349,530,360,540,372,326,376,131,383,-5,393],
      p.gradient(326,65,'#d7f0ff','#81a5de','#7599d400'));
    p.glow(240,374,182,'#fe8835',.89,.44);
    p.glow(238,358,125,'#ffba33',.79,.15);
    p.shape([207,348,297,348,411,506,75,533],'#ffb77046');
    for(let i=0;i<14;i++) {
      const t=i/14;
      p.oval(230+51*Math.sin(5*t)+(i%2?7:-7)*(1+t),367+164*t**1.4,4+8*t,2+3*t,'#412f678a',-.31+.5*t);
    }
    pine(p,-10,502,341,ink);
    pine(p,474,444,242,ink);
    p.ridge(480,53,'#284074',-.16);
    for(let j=0;j<47;j++) {
      const x=rand()<.5?rand()*24:512-rand()*23,y=rand()*512;
      p.oval(x,y,1+rand()*5,11+rand()*19,'#b4e2ff15',x<50?.5:-.5);
    }
    for(let j=0;j<500;j++) {
      const x=rand()*512,y=rand()*512,r=.48+rand()**5*3.1;
      p.oval(x,y,r*.79,r*1.33,'#f0fcffad',.43);
    }
    // A few fernlike ice crystals sit on the near glass.
    for(const [x,y,r] of [[23,90,51],[461,91,23],[404,470,72],[91,410,28]]) {
      p.glow(x,y,r*1.4,'#c1f6ff',.28);
      for(let j=0;j<6;j++) {
        const a=j*PI/3+r, u=Math.cos(a)*r,v=Math.sin(a)*r;
        p.shape([x,y,x+u,y+v],'#e8ffffba',r*.045);
        for(const t of [.29,.59,.78])for(const dir of [-1,1]) {
          const s=.26*(1-t)*dir;
          p.shape([x+t*u,y+t*v,x+(t+.15)*u+s*v,y+(t+.15)*v-s*u],'#ecffffb8',r*.038);
        }
      }
    }
  }


  function tides(p) {
    const {rand}=p;
    p.sky('#733886','#fa727a',267,'#ffdea6',.18);
    p.glow(170,165,242,'#ff9b40',.53);
    p.planet(166,169,102,['#ff9174','#ffd889','#fffac5'],-1.7,.76,'sun');
    for(let i=0;i<80;i++) {
      const x=rand()*512,y=115+rand()*129;
      p.oval(x,y,rand()*73+11,rand()*3,i%4?'#ef737926':'#ffffbe41',-.013);
    }
    p.glow(202,235,216,'#ffb158',.49,.14);
    p.ridge(248,37,'#d27781',-.041);
    p.ridge(271,42,'#874b73',-.093);
    p.rect(0,261,512,251,p.gradient(261,251,'#fc977f','#814875','#007486','#074364'));
    for(let i=0;i<620;i++) {
      const x=rand()*512, y=263+rand()**1.4*227;
      const light=Math.abs(x-174)<(146+rand()*116-y*.26);
      p.rect(x,y,2+rand()*33,rand()*2.2+.63,light?'#fff5b66e':'#ffe1cf4f');
    }
    p.glow(183,283,185,'#ffb25b',.59,.23);
    p.shape([512,123,459,139,446,130,414,153,399,216,382,224,372,278,318,306,373,322,512,318],
      p.gradient(137,170,'#37193e','#692846','#31173e'));
    p.shape([446,130,422,146,416,199,409,240,386,286,400,234,397,212,413,152],'#f07762');
    for(let i=0;i<23;i++) {
      const x=415+rand()*93,y=155+rand()*109;
      p.shape([x,y,x+12,y-11,x+4,y+38,x-13,y+54],i%4?'#3510307d':'#f892665e');
    }
    p.shape([375,313,387,287,403,284,432,250,449,277,493,235,512,245,512,323],'#170f32');
    curve(p,[454,147,447,108,436,115,419,96,431,114,466,114,464,141],'#200f32');
    p.shape([445,123,439,101,465,82],'#190e32',6);
    p.shape([451,124,430,119,415,105,390,108],'#1f1131',4);
    p.shape([444,114,467,107,478,96],'#271232',4);
    for(let i=0;i<86;i++) {
      const x=385+rand()*126, y=87+rand()*21-.14*(x-427)+6*Math.sin(x*.175);
      p.oval(x,y,rand()*14+6,1+rand()*5,'#201235',-.05);
    }
    for(const [x,y,w] of [[292,164,18],[334,127,13],[280,92,9]]) {
      curve(p,[x-w,y-4,x-w*.6,y-6,x-5,y-3,x,y+2,x+4,y-8,x+w*.7,y-14,x+w,y-11],'#401637',w*.15);
    }
    curve(p,[138,533,292,422,402,426,536,346,538,422,532,479,536,528],
      p.gradient(354,172,'#f8c799','#f6877d','#9c4273'));
    for(let i=0;i<4;i++)curve(p,[133,520-i*8,300,408-i*6,385,421-i*5,528,349-i*9],
      i?'#ffe7df83':'#753155',i?2.3:12);

    // Curl of the incoming breaker. Darker arcs roll under the translucent
    // crest, with whitecaps blowing back into the last light.
    curve(p,[-24,287,44,327,167,229,245,243,302,250,343,294,339,340,
      289,275,208,295,220,359,237,411,386,397,525,321,496,397,229,500,130,532,-12,532,-9,488,-24,213],
      p.gradient(245,254,'#99ffe9','#06b7c1','#006184','#152452'));
    curve(p,[-11,362,113,333,142,252,268,266,75,305,273,465,521,326,409,419,256,443,108,516,55,520,14,514,-11,519],
      p.gradient(300,215,'#107b9c','#063b68','#151d4a'));
    for(let j=0;j<68;j++) {
      const t=rand();
      const f=rand()*22;
      curve(p,[-10,330+185*t+f,118-76*t,307+f+64*t,138-27*t,252+7*f*t,238+65*t,255+f+9*t],
        j%4?'#4ef3ed42':'#eafddc68',.72+rand()*3);
    }
    for(let j=0;j<46;j++) {
      const t=rand();
      curve(p,[295,270+8*t,155-93*t,240+t*43,145-141*t,497+t*18,510,344+26*t],
        j%3?'#1cb8cf3c':'#bbfffb5a',.6+rand()*2.4);
    }
    curve(p,[-3,300,88,292,171,210,262,240,309,258,335,290,341,345,
      301,278,245,238,167,275,90,305,55,327,-8,331],p.gradient(238,103,'#fff6d8','#9efee6','#fff6da'));
    for(let j=0;j<390;j++) {
      const a=rand()*3.05-.23,d=rand()**2*46;
      const x=230+(103+d)*Math.cos(a),y=341-(103+d)*Math.sin(a)-d*.52;
      if(a>2.42)continue;
      p.oval(x,y,1+rand()*6,1+rand()*5,j%3?'#fffadfae':'#bcfff694',a);
    }
    for(let j=0;j<176;j++) {
      const x=rand()*512,y=404+.12*(320-x)-.0006*(x-267)**2+rand()*21;
      p.oval(x,y,5+rand()*17,1+rand()*4,j%3?'#fffbe6b2':'#58ebff9a',-.16);
    }
    curve(p,[168,272,237,239,299,261,321,308],'#fffdda',3.3);
    for(let j=0;j<620;j++) {
      const t=rand(), h=rand()**3;
      const x=331-319*t+rand()*22, y=326-89*Math.sin(t*3.86)-15*t*t-26*h;
      if(t<.51)p.oval(x,y,rand()*3+1,rand()*2+1,'#fff2dc9f',.55);
      else p.oval(x,253+92*(t-.5)-h*16,rand()*6+.6,rand()*1.7+.3,'#fffcddcb',-.37);
    }
    curve(p,[130,535,229,504,496,402,525,325],'#4b17474f',21);
    for(const [w,col] of [[15,'#067284'],[11,'#57dacf'],[6,'#ffe9d6']])
      curve(p,[130,532,229,500,496,397,525,321],col,w);
    for(let i=0;i<600;i++){
      const t=rand(), a=1-t, x=130*a**3+687*a*a*t+1488*a*t*t+525*t**3;
      const y=532*a**3+1500*a*a*t+1191*a*t*t+321*t**3;
      p.oval(x,y+rand()**2*19-10,rand()*6+1,rand()*1.6+.5,'#fff8dfc7',-.45);
    }
    for(let i=0;i<69;i++){
      const x=284+rand()*240,y=614-x*.456+rand()*72;
      p.oval(x,y,rand()*8+.8,.7+rand()*.7,i%3?'#ffe0ce92':'#da5f66',-.19);
    }
    p.glow(234,231,124,'#ffda78',.43);
  }


  // Match the original paintings across editions, regardless of title language.
  // Reflect the already-painted shoreline in the pool below it. Short
  // cross waves interrupt the image and stretch each light into a ribbon.
  function reflection(p,horizon,bottom,ink,amount,skew=0) {
    const {c,n,k,rand}=p;
    const source=c.getImageData(0,0,n,n).data;
    const tone=rgb(ink);
    p.pixels(0,horizon,512,bottom-horizon,(x,y,d,i)=>{
      const f=clamp((y-horizon)/(bottom-horizon));
      const ripple=noise(x*.034+y*.002,y*.42)+.47*noise(x*.15,y*.96);
      const shift=(8+f*62)*ripple;
      const u=Math.floor(clamp((x+shift+f*skew)/512)*(n-1));
      const v=Math.floor(clamp((2*horizon-y+shift*.19)/512)*(n-1));
      const j=4*(u+n*v);
      const brightness=(1-.54*f)*amount*(1+.29*ripple);
      for(let channel=0;channel<3;channel++)
        d[i+channel]=mix(tone[channel],source[j+channel],brightness);
      d[i+3]=255;
    });
    for(let i=0;i<170;i++){
      const x=rand()*512,y=horizon+rand()*(bottom-horizon);
      p.rect(x,y,rand()*25+1,.37+rand()*1.35,i%3?ink+'53':'#ffedd138');
    }
  }

  // A chamber recital in the open air. The two instruments share a low
  // amber light. The five stars of Cassiopeia hang above the soundboard.
  function cassiopeiaSuite(p) {
    const {rand,c}=p;
    p.sky('#050927','#383177',350,'#ffb07c',.97);
    p.glow(445,45,338,'#3b5efa',.36);
    p.glow(115,208,239,'#c6437e',.31);
    p.planet(343,159,129,['#442965','#b96572','#fff4ba'],2.26,.59,'gas',-.35,.295);
    p.glow(265,251,146,'#ff7829',.48);
    p.star(249,231,11);
    const w=[27,86,74,130,103,63,160,90,189,29];
    p.shape(w,'#ffe9b791',1.73);
    for(let j=0;j<w.length;j+=2)p.star(w[j],w[j+1],j%4?16:11,'#ffd680');

    p.mist(283,'#ff976c');
    p.ridge(296,76,'#b86a84',-.049);
    p.ridge(309,49,'#845080',.043);
    p.ridge(325,55,'#402962',-.02);
    p.glow(316,320,173,'#ffac53',.47,.23);
    for(let j=0;j<110;j++){
      const x=rand()*512,y=318+rand()*16;
      p.rect(x,y,rand()*3+1,1+rand()*2,j%4?'#ffbf6a':'#ffeea0');
    }
    reflection(p,335,401,'#271a55',.93);
    p.glow(295,343,234,'#ff963f',.57,.14);
    for(let j=0;j<57;j++){
      const y=339+rand()*57,x=286+(rand()-.5)*(y-319)*2;
      p.rect(x,y,rand()*33,rand()*1.4+.55,'#ffe2a786');
    }
    p.rect(0,394,512,118,p.gradient(394,118,'#ac6370','#462c57','#160e30'));
    for(let j=-4;j<=5;j++){
      const x=51*j+243;
      p.shape([x,394,3.8*x-731,512],'#150e2e8c',1.8);
    }
    for(const y of [394,413,442,491]) {
      p.rect(0,y,512,2,'#0e0a268c');
      p.rect(0,y+2,512,1,'#ffbe735e');
    }
    p.glow(290,394,213,'#ff7429',.69,.36);
    for(let i=0;i<45;i++){
      const x=296+(rand()-.5)*122,y=397+rand()*99;
      p.rect(x,y,rand()*37+3,rand()*1.16+.42,'#ffb56630');
    }
    p.oval(81,436,73,9,'#0e061e84');
    p.oval(224,432,211,21,'#210f3882',-.01);
    p.oval(220,435,165,11,'#07092097',-.02);

    const black='#0a081e',wood='#2e162e',brass='#e79e58';
    const leg=(x,y,len,s)=>{
      p.shape([x-9*s,y,x+12*s,y,x+5*s,y+len,x-3*s,y+len],black);
      p.shape([x+9*s,y,x+13*s,y,x+6*s,y+len,x+4*s,y+len],brass);
      p.rect(x-4*s,y+len-8,11*s,7,brass);
      p.oval(x+2*s,y+len+2,6*s,4*s,black);
      p.oval(x+4*s,y+len+2,2*s,2*s,'#f8bc6d');
      p.shape([x-4,y+len+4,x+7,y+len+4,x+9,y+len+67,x-14,y+len+66],'#10082063');
    };
    leg(124,320,95,.83);leg(337,310,105,.93);leg(183,340,104,1.14);
    p.shape([214,342,216,392,227,393,233,337],black);
    p.shape([199,391,229,391,234,403,196,403],black);
    p.shape([184,402,217,398,216,404],brass);
    p.shape([184,409,224,401,225,406],'#ffda79');

    // Raised lid, copper rim, harp and lid prop.
    curve(p,[147,181,212,182,323,236,378,269,382,274,375,278,365,277,
      306,275,239,263,186,242,173,226,159,204,147,181],p.gradient(182,93,'#111333','#080919'));
    curve(p,[147,181,214,181,325,236,378,269],'#ffcc7b',3.3);
    curve(p,[149,187,209,196,271,229,304,247],'#48294a',1.5);
    p.shape([189,243,365,277,309,280,198,251],wood);
    p.shape([184,240,362,276],brass,2.4);
    p.shape([185,241,199,292,204,292,190,242],black);
    p.shape([190,242,204,291],'#f4af69',1.7);
    curve(p,[119,281,194,284,239,264,292,268,377,266,404,280,387,301,
      362,323,266,334,167,331,146,316,132,296,119,281],black);
    curve(p,[132,281,203,286,242,268,294,271,339,272,385,275,371,289,
      361,302,279,313,173,318,159,305,143,289,132,281],p.gradient(269,47,'#743426','#e3893b','#fff091'));
    for(let j=0;j<24;j++)p.shape([160+1.36*j,290+j,336-.83*j,273+j*.64],
      j%4?'#7130299b':'#fbe68c',.9);
    p.shape([173,292,258,288,296,297],'#784128',5);
    p.shape([175,289,257,286,292,294],'#ffcf71',2);

    curve(p,[172,313,278,307,374,297,390,281,394,291,393,310,389,318,
      369,346,284,354,168,361,169,348,171,326,172,313],p.gradient(302,61,'#241334','#07081c','#121131'));
    curve(p,[171,313,277,308,372,300,390,282],'#ffce87',2);
    curve(p,[168,352,281,346,370,334,389,314],'#6b3652',2);
    curve(p,[344,314,353,308,375,301,383,294,388,304,376,323,359,325],'#a750442f');
    curve(p,[213,317,235,315,287,311,305,309,293,319,244,326,218,341],'#98618e32');
    curve(p,[187,317,221,316,262,313,302,309],'#d9917e',.86);
    p.shape([94,301,121,282,181,308,181,358,158,358,94,328],black);
    p.shape([95,306,117,292,177,315,159,334],'#ffdcac');
    for(let j=0;j<19;j++){
      const u=j/19;
      p.shape([95+u*64,306+u*28,117+u*60,292+u*23],'#211431',.91);
      if(![0,3].includes(j%7))p.shape([103+u*64,299+u*27,118+u*60,292+u*23],black,2.7);
    }
    p.shape([94,309,159,337,159,345,94,317],wood);
    p.shape([94,308,159,336],'#ffd882',1.66);
    p.shape([154,337,169,319,183,319,183,361,155,357],black);
    p.shape([169,320,179,321,177,353],'#3b224a');
    p.rect(119,276,6,19,black);
    p.shape([118,256,166,272,160,309,112,289],black);
    p.shape([121,258,139,261,133,296,114,289],'#fff4c9');
    p.shape([139,261,162,271,156,304,133,296],'#fbba6e');
    for(let j=0;j<5;j++)p.shape([119-j,264+j*5.2,156-j,276+j*5.9],'#5b3246',.72);

    for(let j=0;j<20;j++){
      const u=rand(),v=rand();
      p.oval(120+34*u-5*v,265+12*u+20*v,1.9,.95,'#352034',.29);
    }
    // Low velvet bench and the violin, propped against the piano.
    for(const x of [35,74,108])p.shape([x,375,x+7,374,x+4,438,x-6,438],black);
    p.shape([24,364,91,352,128,368,125,381,67,392,24,380],black);
    p.shape([24,364,91,352,128,368,66,379],p.gradient(352,26,'#ba5147','#71263a'));
    p.shape([24,364,66,379,128,368],'#ee995d',1.53);
    c.save();
    c.translate(371,397);c.rotate(-.43);
    p.oval(0,28,18,3,'#21152b');
    for(let i=0;i<2;i++){
      c.save();c.scale(i?-1:1,1);
      const body=[0,-31,17,-34,19,-18,11,-11,6,-6,9,0,14,2,
        25,8,22,25,11,27,6,28,4,27,-1,27];
      curve(p,body,i?p.gradient(-28,56,'#9b3422','#c94e14','#742036'):p.gradient(-28,56,'#f5a338','#bd4216','#ea772b'));
      curve(p,body,'#ffb85a',1.7);
      curve(p,[9,-10,5,-11,9,3,6,5],black,1.7);
      p.oval(9,-10,1.4,1.6,black);
      p.oval(6,5,1.4,1.6,black);
      p.shape([0,-54,8,-54],'#391729',2);
      p.oval(8,-54,2.5,2,black);
      p.shape([0,-60,7,-60],'#391729',2);
      p.oval(7,-60,2.5,1.9,black);
      c.restore();
    }
    p.shape([-5,-8,-2,-66,2,-66,5,-8],black);
    p.oval(0,-67,4,5,'#c4672a');
    p.rect(-6,-1,12,2,'#ffe39e');
    p.shape([-6,6,6,6,2,24,-2,24],black);
    for(let j=-1;j<2;j++)p.shape([j,-57,j*2.35,11],'#ffe19d',.69);
    p.oval(-10,19,7,4,black,.23);
    c.restore();
    p.shape([348,339,386,423],black,2.6);
    p.shape([349,337,389,422],'#ffe892',1.14);
    p.star(386,289,9);
  }

  // Summer waltz. The glass pavilion plays the role of a small lantern,
  // with the last dancers visible against the light behind them.
  function gardenSuite(p) {
    const {c,rand}=p;
    const dark='#07232b', leaf='#154337', near='#041d22';
    p.sky('#021b30','#0d5f73',360,'#a8eab9',.71);
    p.glow(136,169,231,'#34c98e',.61);
    p.planet(201,150,129,['#113943','#b2e0c3','#fffcca'],2.66,-.16);
    p.glow(127,214,105,'#ffee8c',.4);
    p.star(310,54,10,'#c6ffe9');
    p.star(109,83,8,'#fff78b');
    p.ridge(279,58,'#32716a',-.17);
    p.ridge(306,54,'#155352',-.046);
    for(let i=0;i<64;i++){
      const x=rand()*512,y=319+rand()*22,k=rand()*52+18;
      p.oval(x,y,k,k*1.5,i%2?'#164d42':'#1f6754');
    }
    p.glow(301,285,204,'#dee14f',.82,.77);
    p.glow(314,318,172,'#ffb03f',.68,.64);
    p.glow(310,294,103,'#ffdb81',.81,.81);

    // Lantern roof and its gilded ribs.
    p.rect(305,106,3,44,dark);
    p.oval(306.5,124,5,7,'#78502c');
    p.oval(305,121,3,3,'#ffed91');
    p.shape([292,144,307,125,321,144],dark);
    curve(p,[182,222,247,210,231,141,307,137,383,141,367,210,432,222,
      367,240,247,240,182,222],p.gradient(138,97,'#102b30','#092629','#153c32'));
    for(let i=-3;i<=3;i++){
      curve(p,[307+i*2,139,307+i*21,142,307+i*17,195,307+i*38,225-1.6*i*i],
        i<1?'#83b478':'#426a4b',2.2);
    }
    for(let j=1;j<=4;j++){
      const y=144+j*15;
      const r=26+j*11.3;
      curve(p,[307-r,y,304-r*.37,y+5,310+r*.37,y+5,307+r,y],'#5f9a735e',.98);
    }
    for(let j=0;j<2;j++)curve(p,[187,220+j*5,232,230+j*5,381,230+j*5,427,220+j*5],j?'#edb75d':'#ba8647',2);
    curve(p,[185,222,256,236,358,236,429,222],dark,8);
    for(let j=0;j<25;j++) {
      const x=193+j*9.5,y=232-.00067*(x-307)*(x-307);
      p.oval(x,y,2,2.1,'#ffcb71');
    }
    for(let i=0;i<11;i++){
      const x=211+17*i;
      curve(p,[x,232,x+1,239,x+15,239,x+17,232],'#14322c',1.5);
    }
    const column=(x,y,w,ink)=>{
      p.rect(x-w/2,y,w,350-y,ink);
      p.rect(x-w*.75,y,w*1.5,11,ink);
      p.rect(x-w*.78,332,w*1.56,13,ink);
      p.rect(x-w*.77,y+7,w*1.54,2,'#ac873e');
      p.rect(x-1,y+10,1.3,320-y,'#cdb866');
    };
    for(const x of [241,368])column(x,231,6,'#44613c');
    for(const x of [207,405])column(x,224,11,dark);
    for(const x of [210,403]){
      const d=x<307?1:-1;
      curve(p,[x,283,x+1*d,244,x+21*d,233,x+68*d,233],dark,4.7);
      curve(p,[x,268,x+7*d,242,x+36*d,252,x+22*d,245],dark,2.1);
      const lantern=x+22*d;
      p.rect(lantern-1,240,2,23,dark);
      p.glow(lantern,266,45,'#ff9b21',.88);
      p.oval(lantern,267,7,10,'#ffe078');
      p.oval(lantern-1,265,3,7,'#fffdd1');
      p.shape([lantern-8,260,lantern,256,lantern+8,260],dark);
    }
    // A turn under their raised hands.
    const dress=p.gradient(288,50,'#161c32','#4b2041','#861e42');
    p.oval(285,277,6.1,7.2,dark,-.3);
    p.oval(279,272,4.4,4,dark);
    p.oval(279,269,2,1.7,'#ffad78');
    p.shape([285,279,294,276,289,281,287,282,288,287,282,287],dark);
    p.shape([283,285,273,286,263,280,251,281,263,283,275,291,286,290],dark);
    p.shape([286,286,292,279,292,270,300,260,295,270,295,282,289,292],dark);
    p.shape([281,321,286,321,280,340,270,340,277,337],dark);
    p.shape([288,318,294,337,302,340,292,340,285,323],dark);
    curve(p,[280,285,283,289,289,287,291,285,294,294,286,297,290,304,
      294,314,307,318,316,320,290,335,271,333,246,325,
      259,322,277,312,281,302,284,294,279,290,280,285],dress);
    curve(p,[246,325,275,332,284,329,309,323],'#e74957',1.9);
    curve(p,[260,324,278,318,282,312,283,306],'#ff956864',2.5);
    p.oval(320,270,6.8,8.5,dark,.24);
    p.shape([314,268,311,273,315,274,318,282,325,278,324,271],dark);
    p.shape([316,278,309,271,301,259,297,258,300,265,310,281,316,286],dark);
    p.oval(299,260,2.7,2,dark,-.2);
    p.shape([316,277,309,288,312,301,309,313,328,309,326,299,331,280,324,275],dark);
    p.shape([317,280,321,281,313,295],'#f4d296');
    p.shape([319,281,322,282,321,286,325,286,315,296],'#135049');
    p.shape([315,280,320,282,318,284],'#b64249');
    p.shape([327,279,340,287,341,293,331,299,326,297,335,291,326,286],dark);
    p.shape([312,303,322,307,313,323,308,339,298,339,303,336,306,321],dark);
    p.shape([319,306,326,306,334,324,347,337,346,341,339,338,326,326],dark);

    p.shape([192,340,417,340,432,347,182,347],dark);
    p.rect(185,347,244,11,'#245040');
    p.rect(171,354,273,6,near);
    p.rect(184,347,245,2,'#d69950');
    reflection(p,359,512,'#042d38',.90,9);
    p.glow(294,374,143,'#ffb43f',.62,.31);
    for(let i=0;i<80;i++){
      const x=311+(rand()-.5)*146,y=359+rand()**1.6*136;
      p.rect(x,y,rand()*25+1,rand()*1.7+.35,i%3?'#ffc8696e':'#ffedb9c9');
    }

    // Arching branches, flowering vines and fireflies.
    curve(p,[534,-6,453,12,414,60,319,20,390,72,434,59,541,23],near);
    curve(p,[-8,4,91,16,104,97,-13,245,43,123,55,47,-10,38],dark);
    for(let side=0;side<2;side++)for(let i=0;i<91;i++){
      const x=side?309+rand()*223:rand()*151-29;
      const y=rand()*75-(side?.0037*(x-399)**2:.004*x*x);
      p.oval(x,y,12+rand()*26,5+rand()*7,i%4?near:leaf,rand()*2.2-.99);
    }
    for(let h=0;h<10;h++){
      const x=350+rand()*159, y=32+rand()*47, len=32+rand()*78;
      curve(p,[x,21,x+1,y,x-13,y+len*.5,x-8,y+len],dark,1.8);
      for(let j=0;j<15;j++){
        const f=j/15;
        const xx=x-6*f+(j%2?7:-7)*(1-f);
        const yy=y+len*f,wn=3+rand()*4*(1-f),h=6+rand()*5;
        p.oval(xx,yy,wn,h,j%3?'#713574':'#aa4e89',j%2?-.49:.49);
        p.oval(xx+wn*.31,yy+h*.36,wn*.83,h*.59,j%3?'#d0659e':'#ffb6c6',j%2?-.89:.89);
        if(j%3)p.oval(xx+wn*.52,yy+h*.52,2.3,1.8,'#ffc1c8');
        p.oval(xx-1,yy-3,1.23,1.3,'#f4bc6a');
      }
    }
    for(let i=0;i<72;i++){
      const x=rand()**1.65*222,y=261+rand()*194;
      p.oval(x,y,4+rand()*11,26+rand()*41,i%4?dark:leaf,rand()*2.8-1.4);
    }
    for(let i=0;i<70;i++){
      const x=i%2?rand()**1.7*242:512-rand()**1.9*142;
      const y=391+rand()*156,r=8+rand()*48;
      p.oval(x,y,r,r*.39,i%3?leaf:'#0c6b51',rand()*.77-.38);
      p.oval(x+2,y+5,r,r*.37,i%2?near:dark,rand()*.47-.22);
    }
    const lotus=(x,y,s)=>{
      p.glow(x,y-11*s,s*74,'#ee3861',.58);
      c.save();
      c.translate(x,y);
      c.scale(s,s);
      for(let j=0;j<11;j++){
        const a=(j-5)*.24;
        const len=j%2?33:48;
        c.save();c.rotate(a);
        curve(p,[0,0,-12,-15,-9,-34,0,-len,8,-33,15,-11,0,0],
          p.gradient(-len,len,j%2?'#f978a1':'#ffd5ca','#ff6090','#991f53'));
        curve(p,[0,-len,-6,-37,-11,-20,0,-3],'#ffe7c0a3',.9);
        c.restore();
      }
      for(let j=-4;j<=4;j++){
        const a=j*.34;
        c.save();c.rotate(a);
        curve(p,[0,8,-13,-5,-9,-21,0,-29,13,-21,12,-4,0,8],
          p.gradient(-29,37,'#ff8b9b',j%2?'#ff336f':'#e64789','#941841'));
        c.restore();
      }
      p.oval(0,-14,13,6,'#ffd44e');
      for(let j=-2;j<=2;j++)p.oval(j*5,-17+Math.abs(j),2.3,4,'#ffffa0',j*.18);
      c.restore();
    };
    lotus(53,339,.59);
    lotus(165,384,.69);
    lotus(457,415,.89);
    lotus(85,460,1.53);
    for(let i=0;i<81;i++){
      const x=i%3?rand()*198:397+rand()*125,y=127+rand()*358,r=rand()**3*2.7+.65;
      p.glow(x,y,r*6,'#ffe338',.52);
      p.oval(x,y,r,r,'#fffcad');
    }
  }

  // Two blankets on the van roof and a front-row seat for the Perseids.
  function perseidsSuite(p) {
    const {c,rand}=p;
    const night='#060e26',rock='#112050',gold='#ffd890';
    p.sky('#050824','#203aa0',337,'#ff934d',1.18);
    p.glow(449,47,318,'#1eaeea',.42);
    p.glow(81,172,244,'#ab36e9',.34);
    c.save();
    c.translate(209,126);c.rotate(-.64);
    p.glow(0,0,320,'#608cfc',.61,.22);
    for(let i=0;i<990;i++){
      const x=rand()*664-332,y=(rand()+rand()-1)*68;
      const r=rand()**5*1.63+.36;
      p.oval(x,y,r,r,i%6?'#c5d5ff71':'#ffe6c3e1');
    }
    c.restore();
    for(let j=0;j<20;j++)p.star(rand()*512,rand()*249,rand()**2*6+2,'#83d6ff');
    const streak=(x,y,len,r,angle,ink)=>{
      c.save();c.translate(x,y);c.rotate(angle);
      const tail=c.createLinearGradient(0,0,len,0);
      tail.addColorStop(0,'#fff5b1');tail.addColorStop(.21,ink);
      tail.addColorStop(.74,ink+'5f');tail.addColorStop(1,ink+'00');
      p.glow(len*.4,0,len*.71,ink,.5,r*6/len);
      p.glow(len*.13,0,len*.27,ink,.88,r*3.1/len);
      p.shape([0,-r*.37,len*.18,-r*.52,len,0,len*.14,r*.49,0,r*.39],tail);
      p.shape([0,-r*.23,len*.71,0,0,r*.29],'#fffdde');
      p.glow(0,0,r*7,ink,.54);
      for(let j=0;j<Math.ceil(r*6);j++){
        const d=rand()**1.8*len*.62,h=r*(rand()-.5)*5*Math.sqrt(d/len);
        p.oval(d,h,rand()*r*.4+.55,rand()*.65+.44,ink+'dc',0);
      }
      p.star(0,0,r*1.9,'#ffbd50');
      c.restore();
    };
    for(let j=0;j<13;j++){
      const x=rand()*512,y=rand()*259;
      const len=55+rand()*142, size=rand()*1.84+.5,a=-.35-rand()*.23;
      if(Math.abs(y-177+(x-143)*.53)>12)streak(x,y,len,size,a,'#8bdcfb');
    }
    streak(52,106,235,3.8,-.4,'#ff9251');
    streak(306,203,271,6.1,-.60,'#ffae43');
    streak(399,102,192,3,-.67,'#ffd978');
    streak(143,177,478,12.5,-.492,'#ff8938');
    p.mist(293,'#ff635c');
    p.ridge(298,78,'#ac5278',.012);
    p.ridge(308,72,'#703f85',-.096);
    p.shape([0,283,66,235,92,245,115,237,204,312,281,326,391,289,441,252,486,269,532,220,
      532,458,0,458],rock);
    p.shape([0,283,66,235,92,245,115,237,93,258,58,249,43,275,45,259],'#cf778b');
    p.shape([115,237,204,312,166,294,123,256,152,274,126,259],'#fa9d8b');
    p.shape([441,252,405,286,443,269,451,280,455,267,486,269],'#b886a2');
    p.ridge(350,73,'#151834',.016);
    for(let j=0;j<61;j++){
      const x=rand()*536-12;
      pine(p,x,387,47+rand()*61+Math.abs(x-228)*.18,night);
    }
    pine(p,-6,391,219,night);pine(p,488,392,178,night);
    p.glow(244,280,113,'#ffb579',.4,.62);
    p.rect(0,382,512,130,p.gradient(382,131,'#111531','#43223a','#10102b'));
    p.glow(191,436,247,'#e55122',.67,.29);
    p.oval(266,443,181,14,'#03081f');
    for(let j=0;j<124;j++){
      const x=rand()*512,y=423+rand()*92;
      p.oval(x,y,rand()*9+2,rand()*2.2,j%4?'#040a243d':'#fe87364e');
    }

    // The light coming through the curtains also falls on the ground.
    const cream=p.gradient(311,109,'#ffe6aa','#fb9951','#b12924');
    curve(p,[139,323,152,315,357,316,385,319,405,320,407,402,398,417,
      368,425,136,425,108,421,96,378,108,354,139,323],cream);
    p.shape([108,384,395,381,400,417,108,423],p.gradient(380,45,'#fe532d','#b31e25','#731731'));
    p.rect(114,386,286,5,'#ffbc5c');
    p.rect(108,412,291,4,'#501532');
    p.shape([116,370,142,332,200,331,199,370],night);
    p.shape([121,366,145,336,155,336,142,365],'#89a5ce');
    p.shape([148,366,161,336,195,336,195,366],p.gradient(335,31,'#334474','#c55948'));
    p.shape([152,364,168,336,177,336,158,364],'#ffceb766');
    for(let j=0;j<3;j++){
      const x=212+j*58;
      p.rect(x,330,53,43,night);
      p.rect(x+3,334,47,35,p.gradient(334,34,'#f77a26','#ffd346','#ffec99'));
      if(j===1){
        p.rect(x+3,334,47,9,'#bd3b2b');
        p.rect(x+4,336,45,2,'#d66523');
        p.rect(x+26,340,2,29,'#602730');
        p.shape([x+15,366,x+20,355,x+17,350,x+22,350,x+22,345,x+25,350,x+31,351,x+34,369],'#8c352c');
      }else{
        p.shape([x+3,333,x+18,333,x+10,353,x+16,369,x+3,369],'#a6322d');
        p.shape([x+50,333,x+37,333,x+45,354,x+37,369,x+50,369],'#cf4824');
        for(let l=0;l<2;l++)p.shape([x+7+l*5,334,x+7+l,352,x+9+l*3,367],'#ffaa444f',1.31);
      }
      p.glow(x+24,352,43,'#ff8728',.5);
    }
    p.rect(269,377,12,3,night);
    p.rect(165,376,13,3,night);
    p.shape([205,329,204,413,322,413,322,329],'#942631',1.58);
    p.rect(96,404,21,13,'#21204a');
    p.rect(381,408,29,12,rock);
    p.oval(395,393,5,8,'#ff681e');
    p.oval(111,389,7,9,'#ffffa0');
    p.glow(111,390,51,'#ff7b32',.88);
    p.shape([109,385,91,386,-10,444,108,402],'#ffc24838');
    for(const x of [161,351]){
      p.oval(x,422,28,30,night);
      p.oval(x,424,17,18,'#51617b');
      p.oval(x,426,12,12,rock);
      p.oval(x,421,7,5,'#ba9b86');
      p.oval(x-3,420,4,3,gold);
    }
    p.rect(148,311,243,8,'#18142f');
    p.rect(149,317,239,3,'#ffdd9c');
    p.shape([158,312,170,306,206,305,224,312],'#bc4150');
    p.shape([185,312,191,303,240,302,250,312],gold);

    // Silhouettes against the last strip of daylight.
    p.oval(231,262,9,10,night,-.35);
    p.oval(238,267,7,6,night);
    p.shape([223,270,240,268,248,303,248,313,214,311],night);
    p.shape([227,271,210,293,206,309,212,310,217,294,228,286],night);
    p.shape([228,272,200,253,181,231,177,234,194,258,223,285],night);
    p.shape([183,234,179,229,174,225,171,220,172,227,177,234,182,236],night);
    p.shape([180,233,180,228,178,228,178,232],night);
    curve(p,[234,253,229,247,218,254,217,264,218,257,220,253,222,266],night);
    p.oval(260,259,10,11,night,.12);
    p.shape([249,270,266,267,276,312,247,313,241,281],night);
    p.shape([252,268,242,271,228,269,218,276,234,273,250,281],'#080e20');
    p.shape([264,269,278,289,291,309,286,312,269,296],night);
    p.shape([250,263,259,265,252,266,248,270],'#ffa874');
    p.shape([262,251,265,263,271,259],night);
    curve(p,[254,260,254,248,260,247,266,251],'#f68f62',1.05);
    p.shape([227,277,236,282,244,276,243,279,236,285],'#52213d');
    p.rect(229,309,41,7,night);
    p.oval(156,305,13,6,'#ed4b32');
    p.star(111,389,9,'#ffd15e');
  }

  // Hoarfrost on rowan. The only warm colours are the fruit and the
  // winter plumage of a bullfinch, outlined against a blue moon.
  function frostSuite(p) {
    const {c,rand}=p,ink='#10182e';
    p.sky('#083375','#499fd1',363,'#e3f5ff',.53);
    p.glow(172,136,278,'#74c5ff',.53);
    p.planet(201,170,135,['#597eaf','#cceafa','#fcffff'],-2.16,.83);
    p.glow(137,101,197,'#96edff',.19);
    p.mist(251,'#9cc8ff');
    p.ridge(292,98,'#80a9d8',.19);
    p.ridge(342,112,'#487abd',-.15);
    for(let i=0;i<42;i++){
      const x=rand()*544-16,h=95+rand()*123;
      pine(p,x,466,h,'#3763a1');
    }
    p.mist(321,'#d7f0ff');
    for(let i=0;i<40;i++){
      const x=rand()*544-16,h=77+rand()*145;
      pine(p,x,542,h,'#1c4172');
      pine(p,x+2,538,h*.99,'#608ec2');
    }
    p.mist(430,'#5385db');
    curve(p,[-30,477,205,524,410,491,530,431,518,506,521,524,530,547,312,561,50,584,-30,477],
      p.gradient(438,101,'#8ebcee','#6b9edd','#3859a8'));
    p.glow(235,472,291,'#b7cdff',.19,.25);
    const twig=(x,y,u,v,thick)=>{
      p.shape([x,y,u,v],'#243761',thick);
      p.shape([x,y-thick*.52,u,v-thick*.52],'#e8ffff',thick*.48);
      for(let j=0;j<thick*7;j++){
        const f=rand(),px=mix(x,u,f),py=mix(y,v,f)-thick*.71;
        const h=rand()*11+.7;
        p.shape([px,py,px-h*.6,py-h],'#e4fffd',.93);
        p.oval(px,py,rand()*3+1,rand()*3+1,'#e5f7ff');
      }
    };
    const berries=(x,y,s)=>{
      c.save();c.translate(x,y);c.scale(s,s);
      for(let j=0;j<20;j++){
        const qx=rand()*98-49,qy=rand()*57+.28*qx;
        p.shape([0,-34,qx,qy],'#592143',1.8);
        p.oval(qx,qy,9,10,'#7c1838');
        p.oval(qx-1,qy-2,8,7.3,'#ea263a');
        p.oval(qx-4,qy-4,2.4,1.9,'#ffd6ad',-.6);
        p.oval(qx,qy+7,2,1.5,'#5d1028');
        if(j%3)p.oval(qx-1,qy-8,8.5,4,'#deffff',.21);
      }
      c.restore();
    };
    twig(527,15,381,67,13);
    twig(429,48,379,135,6);
    twig(390,60,318,27,6);
    twig(364,48,347,92,3);
    twig(463,37,407,-15,6);
    twig(430,49,467,112,5);
    twig(467,112,457,117,3);
    twig(379,135,378,140,3);
    berries(457,147,.93);berries(378,162,.71);
    // Snow has collected on the upper side of the main branch.
    curve(p,[-21,416,147,345,378,355,543,291,503,310,447,355,359,357,
      186,381,74,434,0,456],p.gradient(323,104,'#101735','#27395f','#151b37'));
    curve(p,[-14,419,126,356,412,363,540,296],'#93c4e3',22);
    curve(p,[-14,409,126,346,412,353,540,286],'#f4fcff',14);
    for(let i=0;i<262;i++){
      const t=rand(),u=1-t;
      const x=-14*u**3+3*126*t*u*u+3*412*t*t*u+540*t**3;
      const y=405*u**3+3*342*t*u*u+3*349*t*t*u+282*t**3+rand()*9;
      p.oval(x,y,rand()*7+1,rand()*5+1,'#def4ff');
      if(i%2)p.shape([x,y-2,x-6,y-9-rand()*12],'#f4ffff',.83);
    }
    twig(-12,377,88,247,11);
    twig(65,275,32,220,4);
    twig(81,253,134,242,6);
    twig(71,276,101,261,4);
    berries(101,287,.74);
    twig(87,402,164,481,6);twig(123,439,224,445,4);
    twig(150,442,173,468,4);
    berries(173,492,.73);

    // Claws, tail feathers, pale rump and crimson breast.
    for(const [x,y] of [[245,352],[292,348]]){
      p.shape([x+14,y-34,x,y,x+12,y+5],ink,4.2);
      p.shape([x,y,x-13,y+1,x-16,y+7],ink,2.6);
      p.shape([x,y,x-3,y+8],ink,1.8);
    }
    p.shape([296,275,352,278,455,360,431,378,341,326],ink);
    p.shape([314,281,452,359,449,368,358,315],'#263462');
    p.shape([335,304,432,370,350,326],'#4b6191');
    curve(p,[201,245,206,173,297,177,351,248,367,269,382,296,420,325,
      359,305,327,353,247,328,207,315,198,271,201,245],p.gradient(184,155,'#e0ebf9','#5671a4','#edf7fc'));
    curve(p,[180,216,199,191,247,211,278,245,298,281,292,320,327,320,
      279,345,209,329,186,294,169,269,165,242,180,216],
      p.gradient(214,124,'#ffb06e','#fe472e','#ef2529','#92213e'));
    curve(p,[182,222,162,251,181,292,221,311,198,284,190,258,198,229],'#ff965654');
    for(let i=0;i<260;i++){
      const a=rand()*TAU,r=Math.sqrt(rand());
      const x=228+Math.cos(a)*51*r,y=270+Math.sin(a)*44*r;
      p.oval(x,y,rand()*.78+.35,rand()*4+.9,i%4?'#ffcd742f':'#9d183755',-.51-.38*rand());
    }
    // A broad white wing bar and the long dark outer vanes.
    curve(p,[248,237,268,203,320,222,340,247,367,277,376,291,407,316,
      361,312,299,303,272,281,255,269,242,247,248,237],
      p.gradient(219,89,'#94aec8','#475680','#121932'));
    for(let i=0;i<8;i++){
      const x=293+i*6,y=244+i*2;
      curve(p,[x,y,x+20,y+19,341+i*6,276+i*3,393+i*2,311-i*.7,
        367,315,301+i*3,301,x-6,y+20],i%2?'#0c1731':'#213050');
    }
    curve(p,[254,233,260,271,310,279,352,265,321,277,284,290,266,267,
      254,257,247,244,254,233],p.gradient(232,47,'#c7e2e8','#f9feff'));
    curve(p,[247,238,265,199,310,226,344,253,315,253,280,265,247,238],
      p.gradient(218,40,'#91aac9','#4f638b'));
    for(let i=0;i<53;i++){
      const x=257+rand()*62,y=227+rand()*16+(x-257)*.15;
      p.oval(x,y,3.8,1.17,'#cee5fc39',.51);
    }
    curve(p,[172,215,173,164,230,149,264,190,275,202,277,210,283,217,
      242,190,217,224,189,239,181,237,176,224,172,215],
      p.gradient(168,72,'#1d2843','#0e1930','#080e21'));
    curve(p,[173,209,182,168,224,157,256,183],'#7a92b1',1.9);
    p.oval(200,201,6.6,6.5,'#65758b');
    p.oval(200,201,5.9,5.8,'#02091a');
    p.oval(198,199,2,2,'#fbffff');
    curve(p,[176,204,161,201,151,207,144,220,162,228,175,226,183,216],ink);
    p.shape([146,219,177,213,167,216],'#a2bccf');
    p.shape([153,210,167,205,172,208],'#496792');

    for(let i=0;i<215;i++){
      const x=rand()*512,y=rand()*512,r=.78+rand()**5*3.1;
      if((x-238)**2+(y-242)**2>103**2)p.oval(x,y,r,r,'#fafcffae');
    }
    for(const [x,y,s] of [[55,144,12],[344,88,7],[135,237,8],[370,375,12],[212,446,6]])p.star(x,y,s,'#b6f5ff');
  }

  // Solo for cello. A narrow edge of sunlight traces the player, bow
  // and polished ribs of the instrument against the eclipsed sun.
  function eclipseSuite(p){
    const {c,rand}=p,x=316,y=165,r=135;
    const dark='#09071b',red='#9b1d30',gold='#ffd07e';
    p.sky('#12051d','#61152a',432,'#ed3520',.38);
    p.glow(199,226,223,'#fb4324',.51);
    p.pixels(0,0,512,380,(u,v,d,k)=>{
      const dx=u-x,dy=v-y,t=Math.sqrt(dx*dx+dy*dy)-r;
      if(t<0)return;
      const a=Math.atan2(dy,dx);
      const n=cloud(u*.018,v*.018);
      const v1=.86+.83*n+.33*noise(a*69,t*.023)+.24*noise(a*213,t*.017);
      const q=Math.max(0,v1);
      const arc=q*q*Math.exp(-t/53);
      const jet=Math.exp(-.32*t+.87*n);
      d[k]+=259*arc+334*jet;
      d[k+1]+=86*arc+247*jet;
      d[k+2]+=20*arc+148*jet;
    });
    p.oval(x,y,r+1.6,r+1.6,'#ffe9a7');
    p.oval(x,y,r,r,p.gradient(28,281,'#280921','#0c071b','#1c081e'));
    p.glow(414,72,92,'#ffb330',.98);
    p.glow(414,72,216,'#ff7429',.64,.075);
    p.star(414,72,31,'#ffaf3d');
    p.star(401,59,8);
    for(let i=0;i<195;i++){
      const a=rand()*6.28,d=r+rand()*117;
      const u=x+d*Math.cos(a),v=y+d*Math.sin(a);
      const s=.68+rand()**3*1.76;
      p.oval(u,v,s,s*.62,i%3?'#ffc08994':'#fffbb0',a);
    }
    for(let i=0;i<10;i++){
      const x=rand()*512;
      curve(p,[x,500,x+63,427,x+128,362,x+185,253],'#ffdd8640',rand()*2.2);
    }
    p.rect(0,407,512,105,p.gradient(407,105,'#ab2130','#380c26','#0a071e'));
    for(let i=0;i<60;i++){
      p.rect(rand()*512,412+rand()*76,rand()*96,rand()*2+.5,i%2?'#e833224c':'#61122673');
    }

    // A long diagonal from the bow hand to the scroll.
    curve(p,[133,233,166,224,234,232,264,251,302,276,271,365,286,385,
      348,425,401,455,506,524,386,579,81,565,-32,502,
      55,469,111,396,136,343,148,314,102,252,133,233],dark);
    curve(p,[149,360,138,434,68,470,11,483,125,474,138,422,161,386],'#55112f');
    curve(p,[198,366,199,398,155,477,133,506,159,459,171,383,198,366],'#281133');
    curve(p,[269,361,285,444,400,495,495,513,411,474,360,436,334,411],
      p.gradient(360,150,'#380e34','#bc1435','#5f0d31'));
    curve(p,[276,367,326,429,397,470,486,495],'#f43832',2.8);
    // Her raised left elbow opens a triangle of light.
    p.shape([241,247,264,253,340,288,297,220,305,210,366,281,372,303,357,316,
      264,293,231,283],dark);
    p.shape([302,219,308,216,364,280,327,246],'#bd2931');
    p.shape([283,270,334,302,357,313,327,304],'#51102b');
    curve(p,[324,238,330,242,355,276,370,287],'#f87933',1.72);
    curve(p,[191,231,236,237,239,254,262,255],'#ea5c2d',1.46);
    p.shape([144,238,167,210,162,183,187,190,194,225,222,239,210,277],dark);
    p.shape([188,208,188,223,204,238,173,228],'#731232');
    // Wind catches a few locks of hair, lit at the edges.
    curve(p,[194,129,140,103,127,162,118,184,96,226,54,211,29,212,
      74,225,104,235,142,206,132,226,109,245,80,252,
      137,250,156,214,177,188],dark);
    curve(p,[183,135,125,91,144,227,35,195],'#4c1230',4);
    curve(p,[128,178,114,221,89,250,55,247],dark,4);
    curve(p,[118,188,106,210,61,212,37,206],'#ff732f',1.8);
    // Profile and the little point of light at an earring.
    curve(p,[149,169,149,120,204,111,220,156,224,171,209,187,205,202,
      201,215,185,207,167,187],dark);
    curve(p,[190,147,208,140,221,150,217,162,215,169,215,173,218,180,
      219,184,213,181,212,184,208,195,206,207,198,205,182,201,174,183,170,176],
      p.gradient(148,58,'#190821','#541229','#aa2b2c'));
    p.shape([214,173,218,181,212,183],'#ff8b3c');
    curve(p,[216,159,214,177,223,181,212,182],'#ff983e',1.8);
    p.shape([211,188,207,193,201,189],'#e53835');
    curve(p,[210,191,205,211,199,205,190,202],'#ff7641',2.24);
    curve(p,[219,157,197,155,196,183,165,175,138,166,157,119,189,129],dark);
    curve(p,[192,132,208,136,215,145,219,158],'#ff8931',2.4);
    curve(p,[199,167,202,171,208,172,212,168],dark,2.6);
    curve(p,[198,162,202,162,207,164,210,165],'#a22535',1.5);
    curve(p,[184,214,186,224,193,232,206,239],'#eb4c34',1.7);
    p.oval(173,180,4.7,7,'#832139',-.41);
    p.shape([173,184,172,198],gold,1.3);
    p.oval(172,198,2.4,4.5,'#ffac49');
    p.glow(172,198,12,'#fc5c23',.81);

    // F-holes, bridge, tailpiece, pegs and strings.
    c.save();c.translate(230,393);c.rotate(.376);
    p.rect(-3,62,6,104,dark);
    p.rect(0,77,2,70,'#bd5431');
    p.shape([-14,-65,-6,-249,6,-249,14,-65],dark);
    p.oval(0,-267,11,16,'#a33128');
    p.oval(0,-269,8,11,'#3f1022');
    p.oval(2,-271,5,8,'#ea7331');
    const maple=p.gradient(-99,201,'#ae2423','#f98530','#ea311e','#861429');
    for(let j=0;j<2;j++){
      c.save();c.scale(j?-1:1,1);
      p.shape([0,-263,8,-263,6,-213,0,-203],red);
      for(const y of [-247,-226]){
        p.rect(0,y,15,4,'#4e1932');
        p.oval(16,y,4.8,7,dark,.24);
      }
      const body=[-1,-99,18,-99,44,-95,52,-63,54,-51,47,-39,61,-28,
        46,-31,39,-10,47,3,51,13,58,14,66,8,
        60,31,86,42,72,71,63,92,42,100,-1,100];
      curve(p,body,maple);
      curve(p,body,'#441027',5.7);
      curve(p,body,j?'#f1813b':'#ffd35e',2.2);
      for(let i=0;i<29;i++){
        const d=rand()*40;
        p.shape([d,-81+rand()*56,d+rand()*2-1,86-rand()*45],i%3?'#6c13242e':'#ffb1554a',.91);
      }
      curve(p,[49,26,70,43,69,76,45,87,56,70,60,57,49,26],j?'#7c142c':'#ffce658a');
      curve(p,[27,-26,40,-26,17,18,31,21],dark,3.8);
      p.oval(27,-26,3.4,3.7,dark);
      p.oval(32,21,3.4,3.8,dark);
      p.shape([21,1,33,-2],dark,1.7);
      c.restore();
    }
    p.shape([-17,-31,-5,-214,5,-214,17,-31],dark);
    p.shape([-3,89,-18,36,18,36,3,89],dark);
    p.rect(-21,8,42,6,'#ffd680');
    for(let j=-1.5;j<2;j++)p.shape([j*2.7,-235,j*5,10,j*5,45],'#ffe4a3',1.22);
    c.restore();
    // Fingertips wrap around the neck. The bow crosses just above the bridge.
    p.oval(302,216,10,15,'#491128',-.24);
    for(let j=0;j<4;j++)curve(p,[304,208+j*5,301,204+j*5,294,204+j*5,291-j*2,210+j*5],'#df4933',3.65);
    p.shape([131,232,74,305,68,327,84,345,139,371,145,356,96,321,146,276],dark);
    p.shape([88,315,112,283,88,328,127,346,75,328],'#54122b');
    curve(p,[69,321,58,307,115,268,131,232],'#ea3a26',2.4);
    p.shape([103,368,411,337,410,343,103,374],dark);
    p.shape([119,381,410,347,409,340],gold,2.7);
    p.oval(146,365,15,9.3,'#50152e',.24);
    for(let j=0;j<4;j++)p.oval(138+j*6,368,2.8,7,j%2?'#a32930':'#cb412e',-.13);
    p.star(238,354,8,'#ff9331');
  }

  // A break between sets on the waterfront. Sunlight runs through the
  // polished tubing of the horn and into the sea behind the bandstand.
  function heliosSuite(p) {
    const {c,rand}=p;
    const palm='#13243b',shade='#42203b';
    p.sky('#c33353','#ff8323',259,'#fff78f',.09);
    p.glow(187,151,257,'#ffb800',.88);
    p.planet(195,153,113,['#e8681e','#ffb937','#fffca7'],-1.7,.67,'sun');
    p.glow(193,149,150,'#fdac12',.42);
    for(let i=0;i<54;i++){
      const x=rand()*512,y=102+rand()*129;
      p.oval(x,y,rand()*75+12,1+rand()*2.9,i%2?'#f4362929':'#fff39457',-.034);
    }
    p.ridge(238,39,'#bf4251',-.048);
    p.ridge(244,26,'#713451',-.057);
    p.glow(186,226,179,'#ff982d',.54,.21);
    p.rect(0,248,512,172,p.gradient(248,140,'#27b8b2','#12839f','#005782'));
    for(let i=0;i<690;i++){
      const x=rand()*512,y=249+rand()**1.5*145;
      const hot=Math.abs(x-191)<(96-y*.12)*rand();
      p.rect(x,y,rand()*24+2,.69+rand()*2.1,hot?'#ffeb8cd1':i%4?'#98ffda5f':'#0e577d86');
    }
    p.glow(185,252,174,'#ff923f',.75,.31);
    // Small old houses run around the far side of the bay.
    for(let x=307;x<511;){
      const w=17+rand()*33,h=30+rand()*49;
      const y=255-h;
      const color=['#f3923b','#fb5952','#ffcf69','#63c7b1','#efa69a'][Math.floor(rand()*5)];
      p.rect(x,y,w,h,color);
      p.rect(x+w*.67,y,w*.34,h,'#69275391');
      p.rect(x-1,y-2,w+2,3,'#ffdc84');
      p.rect(x+2,y-5,w*.68,3,color);
      p.rect(x+w*.7,y-14,1.35,12,'#713451');
      for(let j=0;j<3;j++){
        for(let i=0;i<2;i++){
          const a=x+4+i*w*.33,b=y+5+j*15;
          if(b+10>254)continue;
          p.rect(a,b,w*.18,10,shade);
          p.rect(a+1,b+3,w*.06,7,'#eb8454');
          if(j===1)p.rect(a-1,b+9,w*.25,1.8,'#fcaf59');
        }
      }
      x+=w;
    }
    p.shape([298,253,512,250,512,272,312,258],shade);
    p.shape([304,253,512,250],'#ffcd72',2.4);
    // A broad golden sail catches the same light as the trumpet.
    p.shape([63,291,149,286,136,298,79,302],palm);
    p.rect(107,201,2,91,shade);
    curve(p,[105,206,96,238,79,273,66,286,83,283,94,283,105,282],
      p.gradient(208,79,'#fffcc5','#ffbd5b'));
    p.shape([112,226,145,281,112,282],'#fff4bf');
    p.shape([107,200,125,203,107,208],'#dd2630');
    p.oval(106,304,42,2,'#20416694');
    for(let i=0;i<4;i++){
      const x=47+rand()*278,y=97+rand()*61,r=7+rand()*7;
      curve(p,[x-r,y,x-r*.42,y-1,x-3,y+1,x,y+5,x+4,y-2,x+r*.57,y-3,x+r,y-3],shade,2);
    }
    // Split fronds. Each leaf follows the curve of its central rib.
    const tree=(x,y,s,tilt)=>{
      c.save();c.translate(x,y);c.rotate(tilt);c.scale(s,s);
      curve(p,[-6,0,-13,64,43,188,11,308,55,323,55,316,72,303,
        78,216,10,69,6,0],palm);
      curve(p,[-6,3,-11,75,43,179,11,309],'#a94937',4);
      for(let j=0;j<10;j++){
        const a=j*.64-1.42;
        const len=107+rand()*82;
        const dx=Math.cos(a)*len,dy=Math.sin(a)*len*.65;
        const bend=50+rand()*47;
        const color=j%3?palm:'#193d47';
        curve(p,[0,0,dx*.33,dy*.54-bend*.38,dx*.75,dy*.5-bend*.41,dx,dy+bend*.65],color,4);
        for(let k=0;k<19;k++){
          const t=k/19,u=1-t;
          const px=dx*(.99*u*u*t+2.25*u*t*t+t**3);
          const py=3*t*u*u*(dy*.54-bend*.38)+3*t*t*u*(dy*.5-bend*.41)+t*t*t*(dy+bend*.65);
          const f=(1-t)*rand()*33+11;
          const sign=Math.sign(dx);
          p.shape([px-sign*3,py,px+sign*7,py-5,px+sign*f,py+f*1.8,px+sign*4,py+9],color);
        }
      }
      for(let j=0;j<5;j++)p.oval(rand()*24-12,rand()*18+2,9,13,j%2?'#2d293b':'#4a2836',j-1);
      c.restore();
    };
    tree(408,62,1.21,-.19);
    tree(-26,152,.79,.18);
    p.shape([0,386,512,311,512,512,0,512],p.gradient(343,167,'#ae2441','#601434','#230f2e'));
    p.shape([0,386,512,311,512,325,0,399],'#ffac53');
    for(let j=0;j<13;j++){
      const x=j*44;
      p.shape([x,386-x*.14,x+11,385-x*.14,x-45,512,x-77,512],j%4?'#de384638':'#ffb74762');
    }
    p.oval(254,440,209,24,'#290d2d88',-.075);

    // Brass trumpet with parallel return tubes, valves and ivory buttons.
    c.save();c.translate(263,392);c.rotate(-.083);
    const brass=p.gradient(-63,129,'#fff093','#fea11a','#ffda66','#b95114','#7a2520');
    const pipe=(path,r)=>{
      for(const [color,width] of [['#73211f',r+4],['#f5a928',r],['#fff2a2',r*.23]]){
        curve(p,path,color,width);
      }
    };
    pipe([6,0,35,0,76,1,98,-2,149,-5,146,49,100,49,50,48,32,50,-32,50],13);
    pipe([104,-9,94,-8,87,-8,78,-8,66,-8,64,33,83,34,112,35,145,23,113,2],9);
    pipe([53,23,24,24,-19,24,-45,24,-82,24,-83,48,-46,50,-33,50,-16,50,-4,50],10);
    p.shape([-9,-31,159,-31,159,-18,-9,-18],shade);
    p.rect(-10,-29,174,9,'#ffae22');
    p.rect(-10,-28,173,2,'#fff8b6');
    p.shape([151,-27,173,-34,174,-16,151,-22],brass);
    pipe([133,-22,157,-22,167,10,140,10,132,10,129,8,129,6],7.2);
    p.rect(99,-33,6,16,'#ffc554');
    p.rect(90,-33,4,16,'#ffa633');
    p.rect(173,-36,7,23,'#ffd267');
    for(let i=0;i<3;i++){
      const x=3+i*27;
      p.rect(x,-43,18,87,'#813021');
      p.rect(x+2,-41,12,84,'#eca322');
      p.rect(x+4,-40,4,82,'#fff792');
      p.rect(x+5,-57,8,15,'#f2b83d');
      p.rect(x-2,-61,24,7,'#ac3b24');
      p.oval(x+10,-61,12,3,'#fffcc4');
      p.rect(x-2,-42,21,5,'#ffdf67');
      p.rect(x-2,33,20,7,'#ffbc27');
    }
    curve(p,[-153,-97,-119,-27,-38,-19,8,-17,9,-14,9,-3,8,1,
      -57,6,-112,20,-154,80],brass);
    curve(p,[-152,-89,-117,-21,-44,-14,10,-13],'#fff196',6);
    curve(p,[-152,63,-122,21,-51,-1,8,-7],'#9c2a15',5);
    p.oval(-156,-9,46,89,'#ffab25');
    p.oval(-157,-9,41,84,p.gradient(-93,168,'#ed7717','#9f271c','#48162c','#ff841e'));
    p.oval(-150,-8,24,59,'#5d19279e');
    curve(p,[-130,-58,-109,-31,-117,21,-146,44,-122,10,-129,-18,-130,-58],'#ff773024');
    curve(p,[-143,-91,-174,-114,-199,-62,-200,-15],'#fff6af',5);
    p.star(-168,-96,14,'#ffe582');
    p.star(103,48,7);
    c.restore();
    // Hibiscus and waxy leaves in the corner of the table.
    for(let i=0;i<7;i++){
      const a=i*.78;
      p.oval(490+Math.cos(a)*51,479+Math.sin(a)*31,57,17,i%3?'#184234':'#146252',a);
      p.shape([490,479,490+Math.cos(a)*103,479+Math.sin(a)*77],'#72b4638f',1.52);
    }
    for(let i=0;i<5;i++){
      const a=i*TAU/5;
      p.oval(448+Math.cos(a)*22,458+Math.sin(a)*18,25,17,i%2?'#fe4a29':'#dc1e31',a);
    }
    p.oval(448,458,12,10,'#7d1125');
    p.shape([448,458,432,442,413,441],'#ffba31',2.7);
    for(let i=0;i<17;i++)p.oval(410+rand()*19,436+rand()*9,2,1.9,'#ffda56');
  }

  // A first flight over a sea of cloud. Each strip of the envelope
  // follows the same pair of Bézier arcs from the crown to the burner.
  function dawnSuite(p) {
    const {c,rand}=p;
    const dark='#332147';
    p.sky('#383178','#e58197',335,'#ffe792',.46);
    p.planet(374,152,112,['#bb84a6','#fbb492','#fff5c3'],1.11,-.36);
    p.rect(0,0,512,322,p.gradient(0,322,'#7367c122','#f7a5a46b','#ffcb927d'));
    p.glow(406,237,204,'#ffb66d',.23);
    p.glow(390,190,154,'#fa9f98',.18);
    for(let i=0;i<53;i++){
      const x=rand()*581-20,y=139+rand()*177;
      p.oval(x,y,rand()**1.5*119+8,rand()*3+.6,i%2?'#ffcdad84':'#ffb69e6e',.025);
    }
    const dawn='#fff7c0';
    p.glow(346,273,175,'#ffc056',.74);
    p.oval(346,273,39,39,dawn);
    p.ridge(296,56,'#da7384',-.07);
    p.ridge(318,112,'#945997',-.12);
    p.ridge(351,96,'#634473',.08);
    p.glow(343,290,243,'#ff9b32',.88,.47);
    p.glow(343,287,194,'#ffe474',.75,.063);
    for(let i=0;i<34;i++){
      const x=rand()*660-100;
      p.shape([345,277,x,512,x+rand()*44,512],'#ffbb7a1a');
    }
    // Warm crests and blue shadows of the lower cloud deck.
    p.pixels(0,272,512,240,(x,y,d,i)=>{
      const u=x*.012,v=y*.022;
      const a=cloud(u+2,v),b=cloud(u*2.7+.61*a,v*3.1+a*.46);
      const n=a+.35*b;
      const dist=(y-339+32*n+Math.abs(x-280)*.116)/105;
      const alpha=clamp(dist*5);
      const light=clamp(1.17-.74*dist+.37*n);
      const east=clamp(1-Math.abs(x-346+n*13)*.0054);
      d[i]=mix(d[i],64+170*light+53*east,alpha);
      d[i+1]=mix(d[i+1],48+88*light+59*east*light+17*n,alpha);
      d[i+2]=mix(d[i+2],124+42*light+14*n,alpha);
    });
    p.pixels(0,359,512,153,(x,y,d,i)=>{
      const u=x*.009,v=y*.022;
      const puff=cloud(u+28,v);
      const detail=cloud(u*3.1+puff,v*2.7+.3*puff);
      const n=puff+.43*detail;
      const h=y-434+Math.abs(x-296)*.113+29*n;
      const alpha=clamp(h*.17);
      const light=clamp(.65+n-h*.006);
      const rim=clamp(1-Math.abs(7-h)/7);
      const east=clamp(1-Math.abs(x-347)*.0042);
      d[i]=mix(d[i],67+122*light+75*rim+52*east,alpha);
      d[i+1]=mix(d[i+1],53+77*light+36*rim+32*east,alpha);
      d[i+2]=mix(d[i+2],122+53*light+11*rim,alpha);
    });
    p.glow(368,418,205,'#f77e45',.26,.4);

    const balloon=(x,y,s,main)=>{
      c.save();c.translate(x,y);c.scale(s,s);
      for(const dx of [-23,-16,16,23])p.shape([dx,138,dx*.81,191],dark,1.8);
      p.rect(-20,156,40,4,dark);
      p.rect(-10,151,20,11,'#842232');
      const colors=main?[
        ['#631940','#40123c','#912644'],['#dc3a37','#981b41','#e15328'],
        ['#ffcc7b','#f17f35','#ffdd75'],['#ed462f','#d82d20','#ffac3a'],
        ['#ffd983','#ffeb97','#ffc753'],['#fd6944','#fd341f','#ffa729'],
        ['#fff0bb','#ffe186','#ffcc6c'],['#ff7741','#fa412c','#ffd36c'],
        ['#ffd775','#ffbd4c','#ffee9a']
      ]:[['#494286','#4e3572','#5e2651'],['#f5c49f','#a48099','#ffb768']];
      const count=main?9:7;
      const envelope=(a,b)=>[a*23,-132,113*a,-126,125*a,-54,117*a,0,
        107*a,65,57*a,81,23*a,145,
        8*a,146,8*b,146,23*b,145,
        57*b,81,107*b,65,117*b,0,
        125*b,-54,113*b,-126,b*23,-132,
        b*19,-134,a*19,-134,a*23,-132];
      curve(p,envelope(-1,1),'#aa262f');
      for(let j=0;j<count;j++){
        const a=-Math.cos(j*PI/count),b=-Math.cos((j+1)*PI/count);
        curve(p,envelope(a,b),p.gradient(-132,277,...colors[j%colors.length]));
        curve(p,[a*23,-132,113*a,-126,125*a,-54,117*a,0,107*a,65,57*a,81,23*a,145],
          '#a33c3775',1.8);
      }
      const round=c.createRadialGradient(61,-57,8,50,-42,182);
      round.addColorStop(0,'#fff7b24a');
      round.addColorStop(.51,'#f67d200b');
      round.addColorStop(1,'#32154d86');
      curve(p,envelope(-1,1),round);
      curve(p,[23,-132,113,-126,125,-54,117,0,107,65,57,81,23,145],'#fff4c2',2);
      p.oval(0,-132,23,4,'#833142');
      curve(p,[-117,-22,-76,-9,73,-9,117,-22],'#ad3f344f',2);
      curve(p,[-98,45,-57,61,55,61,98,45],'#9838367f',2);
      curve(p,[-102,-76,-53,-70,53,-70,102,-76],'#edc07c66',1.8);
      curve(p,[-67,88,-44,93,44,93,67,88],'#ffda6f8e',2.2);
      p.oval(0,145,22,6,'#a92620');
      p.oval(0,145,17,3,'#ffcf51');
      p.glow(0,130,61,'#ff8134',.73);
      p.glow(0,146,23,'#ffd459',.74);
      p.shape([-5,153,0,134,5,153],'#fff2a1');
      p.oval(-8,172,4.6,5.6,dark);
      p.oval(7,171,5,6,dark);
      p.shape([-15,190,-12,177,-5,176,2,182,4,176,12,175,16,189],dark);
      p.shape([10,178,19,171,24,164],dark,2.4);
      p.shape([-23,184,23,184,18,202,-17,202],'#773333');
      p.rect(-24,184,48,5,dark);
      for(let j=0;j<4;j++)p.rect(j*6-7,189,1.6,11,'#ffc05f');
      p.rect(5,198,13,2,'#ffd174');
      c.restore();
    };
    balloon(440,296,.22,false);
    balloon(180,184,1.06,true);
    p.star(455,47,7,'#ffefdf');
    for(let j=0;j<6;j++){
      const x=326+rand()*165,y=160+rand()*93,s=3+rand()*8;
      curve(p,[x-s,y,x-s*.8,y-2,x-3,y,x,y+3,x+3,y,x+7,y-5,x+s,y-3],'#68395f',1.6);
    }
  }

  // The last set has ended. A saxophone made of neon, a red umbrella
  // and a little pool of sodium light on the wet pavement.
  function midnightSuite(p) {
    const {c,rand}=p;
    const night='#060922',indigo='#121333',berry='#740b3c';
    p.sky('#080c38','#1260a1',334,'#9bfcf1',.58);
    p.glow(284,162,210,'#0797e5',.69);
    p.planet(254,131,105,['#3468be','#56c4eb','#e4ffff'],-1.13,.77);
    p.glow(207,183,154,'#57dfff',.35);
    skyline(p,329,158,24,'#2776a3','#96dfff');
    skyline(p,346,146,34,'#163965','#e9c27b');
    p.mist(295,'#33a2cc');
    // Setbacks and the glowing crown of the Art Deco tower.
    const windows=(x,y,w,h,ink)=>{
      for(let j=0;j<h-9;j+=15)for(let k=0;k<w-6;k+=11){
        p.rect(x+k,y+j,5.2,9,rand()<.37?ink:'#10244d');
      }
    };
    p.shape([311,339,311,132,324,132,324,93,331,93,331,72,341,72,346,45,351,72,
      361,72,361,93,369,93,369,132,382,132,382,342],indigo);
    p.rect(345,24,2,45,night);
    for(let i=0;i<5;i++){
      const x=329+i*8,y=72+Math.abs(i-2)*12;
      p.rect(x,y,3,155-y,i%3?'#57dcee':'#51adb8');
    }
    windows(318,159,61,163,'#53bed5');
    p.star(346,24,5,'#ff6165');
    p.shape([371,342,371,109,410,85,461,95,461,353],night);
    windows(379,113,47,194,'#ffa14c');
    p.shape([418,344,418,45,465,-11,530,-11,530,376],night);
    p.rect(428,29,3,261,'#1b67af');
    for(let i=0;i<8;i++){
      const y=49+i*33;
      p.shape([444,y,512,y-32,512,y-9,444,y+15],'#141944');
      p.shape([444,y+15,512,y-9,512,y-6,444,y+17],'#243672');
    }
    p.glow(390,310,153,'#137dc4',.51);
    // Warm walls of the club and a scalloped awning.
    p.shape([0,394,0,0,74,0,150,71,150,352],p.gradient(24,350,night,'#361139','#190f32'));
    windows(7,12,68,124,'#792e53');
    p.shape([0,238,137,264,137,349,0,388],p.gradient(247,131,'#8e173c','#ff8645','#9d2048'));
    for(let j=0;j<4;j++){
      const x=14+j*34;
      p.shape([x,242+j*6,x+6,244+j*6,x+6,383-j*10,x,386-j*10],indigo);
      p.oval(x+11,277+j*2,4,8,'#fff49a');
    }
    p.shape([0,174,157,221,173,273,0,251],berry);
    for(let j=0;j<8;j++){
      const x=j*22;
      p.shape([x*.94,176+x*.28,x*.94+12,179+x*.28,x+5,248+x*.14,x-9,246+x*.14],'#e12a50');
      p.oval(x+8,249+3*j,12,7,j%2?'#a21c59':'#dc2848');
    }
    p.shape([0,245,173,268],'#ff8b55',3.3);
    p.shape([0,261,175,281],'#f65944',1.7);
    p.glow(76,279,128,'#ff5826',.59);
    p.rect(94,53,24,5,night);p.rect(97,179,29,6,night);
    p.oval(113,116,49,82,night);
    p.oval(113,116,45,78,'#f6235a');
    p.oval(113,116,42,74,'#270c37');
    p.glow(115,114,97,'#ed1452',.52);
    c.save();c.lineCap='round';c.lineJoin='round';
    const horn=[87,72,99,68,107,74,104,89,101,110,85,144,107,155,
      130,166,135,138,129,117];
    for(const [color,width] of [['#f65a18',9],['#fff675',3]]){
      curve(p,horn,color,width);
      p.shape([130,122,116,111,139,104,130,122],color,width);
    }
    for(let j=0;j<4;j++)p.oval(113-j*2,94+j*11,2.4,2.4,'#ffe792');
    c.restore();
    p.glow(112,114,63,'#ff8c18',.43);

    p.shape([0,397,181,345,336,345,512,413,512,512,0,512],
      p.gradient(347,165,'#164778','#183060','#0f0b2d'));
    p.rect(0,387,512,125,p.gradient(387,125,'#24305c','#0c1132','#1b0d2f'));
    for(let j=0;j<970;j++){
      const x=rand()*512,y=370+rand()*152;
      const ink=x<130?'#fe633790':x>363?'#5681f676':'#44dbf187';
      p.oval(x,y,rand()**3*16+1,rand()*1.28+.32,j%2?ink:'#100f39bb',-.07);
    }
    p.glow(265,365,136,'#2adaef',.7,.31);
    p.glow(77,419,84,'#fd4326',.59,.88);
    p.glow(443,397,33,'#f88541',.52,2.45);
    p.shape([0,383,183,344,193,347,0,404],indigo);
    p.shape([0,386,183,345],'#ffb970',2.4);
    for(let j=-4;j<5;j++){
      const x=257+j*43;
      p.shape([x,420,x+24,420,1.91*x-193,511,1.91*x-238,511],'#75a0c55c');
    }
    // Distant traffic seen through fine rain.
    p.shape([319,343,333,324,438,321,468,334,467,363,319,363],night);
    p.shape([333,324,357,295,421,295,445,325],night);
    p.shape([343,320,359,298,419,298,435,320],'#12628d');
    p.shape([348,318,378,299,396,299,366,318],'#5fcffe5b');
    p.rect(326,355,19,15,night);p.rect(431,355,19,15,night);
    for(let i=0;i<4;i++)p.rect(362,339+i*3,45,1.3,'#506c9c');
    p.rect(325,354,121,3,'#264579');
    for(const x of [340,430]){
      p.oval(x,343,11,7,'#fffec7');
      p.glow(x,343,53,'#ff8625',.89);
      p.glow(x,343,78,'#ffa855',.64,.09);
    }
    // Lamp on the corner.
    p.rect(469,228,6,148,night);
    curve(p,[472,229,475,202,456,184,430,190],night,5);
    p.glow(429,207,88,'#ff7b32',.88);
    p.oval(430,205,10,14,'#ffeb8f');
    p.oval(428,202,6,11,'#ffffbe');
    p.shape([413,197,428,186,446,197],night);
    p.rect(465,340,14,42,night);
    for(let i=0;i<310;i++){
      const x=rand()*532,y=rand()*423;
      p.shape([x,y,x-5,y+rand()*27+9],i%3?'#a5eaff38':'#f6fff94b',.65+rand()*.78);
    }

    // One person crossing, with an instrument case in their right hand.
    p.oval(237,427,51,7,'#120d2a');
    p.glow(230,455,65,'#d41d4f',.42,1.57);
    for(let j=0;j<95;j++){
      const x=232+(rand()-.5)*(45+87*rand()),y=433+rand()*83;
      p.rect(x,y,4+rand()*16,.73+rand()*1.46,j%3?'#f934476a':'#12163799');
    }
    p.shape([214,347,232,349,216,392,223,422,210,424,201,388],night);
    p.shape([239,352,254,355,253,389,267,416,276,425,254,425,236,395],night);
    p.oval(231,278,15,20,night);
    curve(p,[201,292,211,274,248,275,262,294,260,329,251,342,275,381,
      246,374,207,380,187,372,203,344,207,321,201,292],night);
    p.shape([194,370,214,311,207,375],'#252350');
    p.shape([205,292,185,334,193,347,202,326,222,310],night);
    p.shape([253,288,273,328,288,350,282,356,256,336,245,303],night);
    p.shape([258,300,262,325,282,348],'#975664');
    p.shape([267,362,269,353,292,349,295,357],night,4);
    p.shape([254,363,309,352,317,396,263,407],night);
    p.shape([257,365,310,355,315,393,263,404],'#854964',1.4);
    p.oval(284,363,2.5,2.4,'#edac68');
    p.shape([193,339,214,224],night,3.8);
    p.shape([201,288,177,280,151,284,174,276,204,282],'#ed2140');
    p.shape([201,288,166,292,152,290,167,297,198,294],'#a81140');
    curve(p,[137,290,149,190,293,155,347,253,327,245,287,249,277,265,
      248,253,218,263,208,277,190,266,157,268,137,290],p.gradient(194,95,'#ff5a37','#f11431','#9f0641'));
    curve(p,[211,203,170,215,143,242,137,290,157,268,190,266,208,277,
      197,253,193,232,211,203],'#bf0d3a');
    curve(p,[214,201,271,184,319,204,347,253,327,245,287,249,277,265,
      266,235,246,217,214,201],'#f93b29');
    curve(p,[137,290,149,190,293,155,347,253],'#ff9b61',3.1);
    curve(p,[213,203,196,219,196,247,208,277],'#f96548',1.4);
    curve(p,[215,202,246,215,262,237,277,265],'#9c0f42',1.7);
    p.shape([214,204,212,190],night,3.8);
    p.glow(204,208,48,'#ff6c30',.47);
    for(let i=0;i<75;i++){
      const x=rand()*512,y=398+rand()*111;
      p.oval(x,y,rand()*11,rand()*1.45,'#ffd7bc5d');
    }
  }

  const catalog=new Map([
    ['Ночная линия',{paint:transit,seed:3031934078}],
    ['Сицилийский дворик',{paint:citrus,seed:4186401127}],
    ['Магнитный след',{paint:magnet,seed:10491483}],
    ['Снег на стекле',{paint:snow,seed:1752643079}],
    ['Прилив',{paint:tides,seed:1179258864}],
    ['Синие окна',{paint:blueWindows,seed:3892537273}],
    ['Над крышами',{paint:rooftops,seed:1123243147}], ['Фонари',{paint:streetlights,seed:2650267058}],
    ['Тихая вода',{paint:water,seed:2182751981}], ['Бумажный змей',{paint:kite,seed:2137771217}], ['Балкон на Луну',{paint:balcony,seed:2591581741}],
    ['Радиомаяк',{paint:beacon,seed:310333232}], ['Полярная ночь',{paint:aurora,seed:571883452}], ['Утренний трамвай',{paint:tram,seed:435484493}],
    ['Кассиопея',{paint:cassiopeia,arranged:cassiopeiaSuite,seed:2988423384}], ['Лунный сад',{paint:garden,arranged:gardenSuite,seed:2326195186}], ['Персеиды',{paint:perseids,arranged:perseidsSuite,seed:3835238026}],
    ['Иней',{paint:frost,arranged:frostSuite,seed:51148392}], ['Затмение',{paint:eclipse,arranged:eclipseSuite,seed:2599452809}], ['Гелиос',{paint:helios,arranged:heliosSuite,seed:665600283}],
    ['Первый свет',{paint:dawn,arranged:dawnSuite,seed:498914329}], ['После полуночи',{paint:midnight,arranged:midnightSuite,seed:3145750946}]
  ]);

  function generated(p) {
    const {rand}=p;
    const pick=list=>list[Math.floor(rand()*list.length)];
    const palette=[ice,copper,silver,gold,['#154440','#65d093','#f8ffc2'],
      ['#29144f','#ac5fb0','#ffddbf'],['#47213e','#ee786f','#ffecb3']];
    const colors=pick(palette), moon=pick(palette);
    const sky=pick(['#51205d','#112a6e','#135554','#6c1d37','#742c2b','#191c35']);
    const kind=pick(['gas','sea','rock']), layout=Math.floor(rand()*5);
    const tilt=rand()*2.9-1.45, ring=.14+rand()*.28;
    const h=rand()-.85, depth=rand()*.9-.41;
    // Canvas transforms do not affect pixel operations, so mirror the
    // completed scene just once, when compositing the painted square.
    p.mirror=rand()<.5;
    p.sky('#040622',sky,layout===0?408:512,layout===0?moon[1]:'#070c1e',.71);
    if(layout===0) {
      p.star(405+rand()*54,70+rand()*79,14);
      p.planet(190+rand()*83,175+rand()*49,103+rand()*53,colors,h,depth,'gas',tilt,ring);
      p.mist(342,moon[1]);
      p.ridge(392,103,moon[0],.09);
      p.ridge(448,137,'#0c0b21',-.23);
    } else if(layout===1) {
      p.star(56+rand()*49,138+rand()*54,10+rand()*13);
      p.planet(437+rand()*52,34+rand()*68,194+rand()*98,colors,2.2,depth,kind,tilt);
      p.planet(108+rand()*58,342+rand()*44,69+rand()*65,moon,2.2,.51,'gas',.67+rand()*.8,ring);
    } else if(layout===2) {
      p.star(402+rand()*42,74+rand()*71,17+rand()*13);
      p.planet(155+rand()*84,197+rand()*93,153+rand()*34,colors,h,depth,'gas',tilt,ring);
      p.planet(409+rand()*38,349+rand()*78,28+rand()*35,moon,h,.35);
    } else if(layout===3) {
      const x=198+104*rand(), y=213+68*rand(), a=rand()*1.14-1.04;
      const dx=158*Math.cos(a), dy=158*Math.sin(a);
      p.glow(x+dx,y+dy,247,moon[1],.64);
      p.planet(x,y,158,colors,a,-.64,kind,tilt);
      p.star(x+dx,y+dy,36);
      p.planet(x-dx,y-dy,45+rand()*28,moon,a,.61);
    } else {
      const x=206+126*rand(), y=121+52*rand(), radius=79+rand()*38;
      p.planet(x,y,radius,colors,h,.31,kind,tilt);
      p.planet(x-radius-37,y+82,23+rand()*19,moon,h,.28);
      p.planet(-129+411*rand(),797+46*rand(),487,moon,-1.23,depth-.37,'sea');
      p.star(416+48*rand(),203+rand()*79,20);
    }
  }

  // A station can be translated, retitled or resumed without changing the
  // artwork. Zero is a valid seed. Older scores still use the original title.
  const hasSeed=score=>Number.isInteger(score?.seed)&&score.seed>=0&&score.seed<=0xffffffff;
  const title=score=>hasSeed(score)?'radio.'+score.seed:String(score?.name||'').normalize('NFC');
  // Legacy links and orbital sketches keep their original illustrations.
  // An expressive performance of the same piece has its own cache entry.
  function arranged(score,name) {
    const notes=score?.loop?.notes;
    return catalog.get(name)?.arranged && Array.isArray(notes) &&
      notes.some(n=>n.shift!==undefined || n.gate!==undefined);
  }
  const key=score=>{
    const name=title(score);
    return (hasSeed(score)?'r:':arranged(score,name)?'a:':'t:')+name;
  };

  // A reusable transparent grain plate avoids a full canvas readback
  // whenever a new radio piece starts.
  let grainPlate;
  function finishStation(p) {
    if(!p.c.drawImage) return p.finish();
    if(!grainPlate) {
      grainPlate=square(256);
      const c=grainPlate.getContext('2d',{willReadFrequently:true});
      const img=c.createImageData(256,256);
      for(let y=0,i=0;y<256;y++)for(let x=0;x<256;x++,i++) {
        const d=((x-128)**2+(y-128)**2)/32768;
        const v=16*(lattice[i]-.5)-72*d*d;
        const c=v>0?255:0;
        img.data[i*4]=img.data[i*4+1]=img.data[i*4+2]=c;
        img.data[i*4+3]=Math.abs(v);
      }
      c.putImageData(img,0,0);
    }
    p.c.drawImage(grainPlate,0,0,SIZE,SIZE);
  }

  // Draw only the visible arc of each ringlet, at the exact output size.
  function orbit(p,x,y,r,tilt,k,colors) {
    const {c}=p;
    const step=Math.max(3.2,p.k*.86)/r;
    c.save();
    c.translate(x,y);
    c.rotate(tilt);
    c.scale(1,k);
    const g=c.createLinearGradient(-r*2,0,r*2,0);
    g.addColorStop(0,colors[2]);
    g.addColorStop(.33,colors[1]);
    g.addColorStop(.69,colors[2]);
    g.addColorStop(1,colors[1]);
    c.strokeStyle=g;
    c.lineWidth=step*r*1.25;
    for(let d=1.19;d<2.1;d+=step) {
      const arc=Math.acos(Math.sqrt((1/(d*d)-k*k)/(1-k*k)));
      const a=d<1.38?.23:d<1.68?.93:d<1.77?.035:d<2.03?.72:.22;
      c.globalAlpha=a*(.8+.18*Math.cos(d*79));
      c.beginPath();
      c.ellipse(0,0,r*d,r*d,0,-arc,PI+arc);
      c.stroke();
    }
    c.restore();
  }

  function broadcast(p,score) {
    const {rand,c}=p, ink='#090f27';
    const pick=list=>list[Math.floor(rand()*list.length)];
    const [sky,light,trim]=pick([
      ['#442278','#ff8a84','#ffdc78'],['#126b93','#ffb768','#f2644c'],
      ['#2355b0','#9ee4fa','#fbab66'],['#164e6b','#6dedcd','#f4709e'],
      ['#9f3c62','#ffbc82','#ff6b4a'],['#62317a','#e594f7','#55e5eb'],
      ['#0c6171','#aedd77','#ffdb62'],['#9b3641','#f5a657','#ac8cfa']
    ]);
    const colors=pick([ice,gold,copper,silver,[sky,light,'#ffffcb'],['#411f5e',trim,'#fff6eb']]);
    const layout=(score.seed^(score.seed>>>12)^(score.seed>>>23))&7;
    const dir=rand()*1.28-1.42, depth=rand()*.77-.14, angle=rand()*.9-.63;
    const ring=.12+rand()*.19;
    const [x,y,r]=[[356,204,120],[166,191,126],[443,34,192],[233,219,147],
      [346,142,88],[222,173,111],[218,231,173],[270,222,145]][layout];
    const px=x+rand()*42-21,py=y+rand()*44-22;
    const horizon=layout===5?311:386;
    p.mirror=rand()<.5;
    // Render distant clouds only at the resolution their detail needs.
    // Foreground shapes and highlights stay sharp on the system player.
    let far=p;
    const detail=p.n>224?176:128;
    if(p.n>detail&&c.drawImage) {
      const buffer=square(detail);
      far=new Painting(buffer,0);
      far.rand=rand;
      far.salt=p.salt;
    }
    far.sky('#050824',sky,horizon,light,.57);
    if(layout===3) far.glow(px,py,r*1.68,light,1.1);
    far.planet(px,py,r,colors,dir,layout===3?-.84:depth,
      [0,2,4,6].includes(layout)?'rock':'gas',angle);
    if(layout===7)far.planet(75,84,38+rand()*17,ice,dir,.44);
    if(far!==p) {
      c.imageSmoothingQuality='low';
      c.drawImage(far.c.canvas,0,0,SIZE,SIZE);
    }
    const u=Math.cos(dir),v=Math.sin(dir);
    const rim=c.createLinearGradient(px-r*u,py-r*v,px+r*u,py+r*v);
    rim.addColorStop(0,colors[0]+'48');
    rim.addColorStop(.51,colors[1]+'55');
    rim.addColorStop(1,colors[2]+'e9');
    c.strokeStyle=rim;
    c.lineWidth=2.1;
    c.beginPath();
    c.ellipse(px,py,r,r,0,0,TAU);
    c.stroke();
    if([1,5,7].includes(layout))orbit(p,px,py,r,angle,ring,colors);
    const beaconX=px<240||layout===7?416:98;
    p.star(beaconX,57+rand()*93,8+rand()*12,light);
    if(layout===0) {
      // Observatory. The focus of the dish points at a signal in the sky.
      p.ridge(339,85,sky,.14);
      p.ridge(426,65,ink,-.16);
      p.shape([83,463,163,318,211,451],ink,22);
      p.shape([97,441,193,395,137,374,207,432],ink,7);
      c.save();
      c.translate(167,299);
      c.rotate(.28+rand()*.46);
      curve(p,[-149,-25,-110,111,117,99,149,-25],ink);
      p.oval(0,-25,149,20,light);
      p.oval(0,-19,141,16,sky);
      for(let j=0;j<7;j++) {
        const d=(j-3)*34;
        curve(p,[d,-7,d*.88,19,d*.67,37,d*.45,52],sky,1.4);
      }
      for(const d of [-106,-30,105])p.shape([d,-19,0,-137],ink,5);
      p.rect(-10,-142,20,24,ink);
      p.star(0,-148,13,trim);
      c.strokeStyle=light+'aa';
      for(const d of [29,49,76]) {
        c.beginPath();
        c.lineWidth=2.1;
        c.ellipse(0,-148,d,d,0,-2.36,-.78);
        c.stroke();
      }
      c.restore();
    } else if(layout===1) {
      p.ridge(372,50,sky,.07);
      p.rect(0,356,512,156,p.gradient(356,156,sky,ink));
      for(let j=0;j<115;j++)p.rect(rand()*512,356+rand()*123,rand()*39,1.3,light+'61');
      p.ridge(416,51,ink,-.47);
      p.shape([330,429,359,206,394,206,419,429],ink);
      p.shape([358,211,368,211,358,354,343,374],trim);
      p.shape([365,239,397,233,400,265,364,271],trim);
      p.shape([360,304,401,298,404,331,357,337],trim);
      p.rect(378,278,8,13,light);
      p.rect(339,193,74,14,ink);
      p.rect(340,181,72,2,ink);
      for(let x=341;x<414;x+=14)p.rect(x,181,1.7,14,ink);
      p.rect(354,158,44,37,ink);
      p.rect(360,165,32,28,'#fff3a7');
      p.shape([347,159,376,126,406,159],ink);
      const beam=c.createLinearGradient(375,175,-30,97);
      beam.addColorStop(0,'#ffffe9d8');
      beam.addColorStop(1,light+'2f');
      p.shape([376,175,-45,15,-32,145],beam);
      p.star(375,176,26,light);
    } else if(layout===2) {
      for(let i=0;i<5;i++) {
        const a=63+rand()*282, b=119+rand()*163;
        const tail=c.createLinearGradient(a,b,a+220,b-221);
        tail.addColorStop(0,'#fffae5');
        tail.addColorStop(1,light+'00');
        p.shape([a,b,a+405,b-412,a+9,b-1],tail);
        p.star(a,b,rand()*12+9,trim);
      }
      skyline(p,436,158,31,sky,light);
      p.mist(351,light);
      skyline(p,490,132,62,ink,trim);
    } else if(layout===3) {
      p.star(px+r*u,py+r*v,48,light);
      for(const d of [1.05,1.31,1.6]) {
        c.strokeStyle=light+'85';
        c.beginPath();
        c.lineWidth=1.7;
        c.ellipse(px,py,r*d,r*d,0,0,TAU);
        c.stroke();
      }
      p.mist(py+r*v,light);
      p.ridge(372,90,sky,.06);
      p.ridge(419,38,ink,.12);
      p.oval(221,339,12,12,ink);
      p.shape([206,352,229,349,240,393,229,395,232,426,222,427,218,396,212,427,200,427],ink);
      p.shape([226,361,244,369,256,351],ink,8);
      p.shape([204,355,197,381,187,372],ink,7);
      p.shape([204,362,202,391,189,389,192,361],ink);
      p.oval(226,336,5,6,light+'bb');
      p.shape([221,348,215,356,187,339,164,345,200,335],trim);
    } else if(layout===4) {
      p.ridge(343,85,sky,-.27);
      p.mist(381,trim);
      p.ridge(419,67,ink,.23);
      p.shape([123,280,149,325,186,325,209,279],ink,3);
      p.rect(150,325,34,23,ink);
      for(const [w,col] of [[105,ink],[84,trim],[47,light],[19,sky]]) {
        curve(p,[167,68,167+w*1.47,69,167+w*1.27,221,167+w*.26,292,
          167,297,167-w*.31,292,167-w*.26,292,167-w*1.27,221,167-w*1.47,69,167,68],col);
      }
      for(const d of [141,167,193]) p.shape([d,291,167,316],ink,1.6);
      p.rect(144,325,45,5,trim);
      p.star(168,312,15,light);
    } else if(layout===5) {
      p.rect(0,horizon,512,201,p.gradient(311,200,light,sky,ink));
      for(let i=0;i<78;i++) {
        const t=i/78;
        const w=r*Math.sqrt(Math.max(0,1-((horizon-py-202*t)/r)**2));
        if(w>1) p.rect(px-w+17*rand(),312+201*t,2*w*(.83+rand()*.16),1+rand()*2.9,colors[2]+'56');
      }
      p.mist(horizon,light);
      for(let i=0;i<249;i++) {
        const t=rand();
        p.rect(rand()*512,312+t*196,rand()*45,1.5+rand(),i%4?sky+'97':light+'bb');
      }
      p.ridge(418,55,ink,-.45);
      for(const x of [381,417,456,492])pine(p,x,412-(x-381)*.48,90+rand()*158,ink);
    } else if(layout===6) {
      p.mist(354,light);
      p.ridge(419,55,sky,-.12);
      p.ridge(478,124,ink,.18);
      const h=244+rand()*51;
      curve(p,[-70,h+240,303,h+132,-3,h+37,149,h-5],light+'d6',2);
      p.shape([46,h-44,450,h-104,174,h+38,158,h,72,h-13],ink);
      p.shape([46,h-44,450,h-104,156,h-4],light);
      p.shape([161,h-4,446,h-103,176,h+12],trim);
      p.star(157,h-3,23,light);
    } else {
      p.ridge(339,112,sky,.05);
      p.mist(345,trim);
      p.ridge(417,105,ink,-.14);
      for(let x=-15;x<540;x+=36)pine(p,x,495,56+rand()*145,ink);
    }
  }

  const small=224;
  function square(size) {
    if(!print)return new OffscreenCanvas(size,size);
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=size;
    return canvas;
  }

  function paint(score,size) {
    const buffer=square(size),name=title(score);
    const cover=hasSeed(score)?{paint:broadcast,seed:seedOf(name)}:catalog.get(name);
    const p=new Painting(buffer,cover?.seed??seedOf(name));
    const draw=arranged(score,name)?cover.arranged:cover?.paint;
    (draw || generated)(p,score);
    if(hasSeed(score)) finishStation(p);
    else p.finish();
    return {buffer,mirror:p.mirror};
  }

  // The worker needs only the radio seed. The printed album sheet stays
  // outside the function copied to the worker, as does the listener's score.
  if(!print){
    root.onmessage=({data:seed})=>{
      const {buffer,mirror}=paint({seed},small);
      const image=buffer.getContext('2d').getImageData(0,0,small,small);
      root.postMessage({image,mirror},[image.data.buffer]);
    };
    return;
  }

  // Print the original covers once at build time for lists and the compact
  // player. Work out the slots by stable track ID, not by translated name.
  // Large artwork, the PNG download and all broadcasts are still painted.
  const cards=new Map(),pending=new WeakMap();
  const {ids}=print;
  let sheet;
  if(ids.length) {
    for(const [i,id] of ids.entries())cards.set(key(root.OrbitaRadio.find(id).score),i);
    sheet=new Image();
    sheet.src=print.sheet;
  }
  function thumbnail(canvas,score,updated) {
    const i=cards.get(key(score));
    if(i===undefined)return false;
    const finish=()=>{
      if(sheet.naturalWidth) {
        const c=canvas.getContext('2d');
        c.imageSmoothingQuality='high';
        c.drawImage(sheet,(i%5)*192,Math.floor(i/5)*192,192,192,0,0,canvas.width,canvas.height);
      }else draw(canvas,score,false);
    };
    if(sheet.complete)finish();
    else {
      const waiting=()=>{
        sheet.removeEventListener('load',waiting);
        sheet.removeEventListener('error',waiting);
        if(pending.get(canvas)!==waiting)return;
        pending.delete(canvas);
        finish();
        updated?.();
      };
      pending.set(canvas,waiting);
      sheet.addEventListener('load',waiting);
      sheet.addEventListener('error',waiting);
    }
    return true;
  }

  // Supersample list thumbnails, retaining only a bounded set of cover
  // surfaces. Selection changes and player refreshes then cost one blit.
  const cache=new Map();
  let pixels=0;
  function remember(slot,entry) {
    if(cache.has(slot))cache.delete(slot);
    else pixels+=entry.buffer.width**2;
    cache.set(slot,entry);
    while(pixels>3*1024*1024) {
      const oldest=cache.keys().next().value;
      pixels-=cache.get(oldest).buffer.width**2;
      cache.delete(oldest);
    }
  }

  // Keep one speculative job at most. A normal draw always wins, even
  // when the user skips twice before the worker sends the first result.
  let job,unavailable=false;
  function cancel() {
    if(!job)return;
    const {worker,timer,url}=job;
    job=null;
    clearTimeout(timer);
    if(worker){
      worker.onmessage=worker.onerror=worker.onmessageerror=null;
      worker.terminate();
    }
    if(url)URL.revokeObjectURL(url);
  }
  function warm(score) {
    const slot=hasSeed(score)?small+'_'+key(score):null;
    if(job?.slot===slot)return true;
    cancel();
    if(!slot)return false;
    if(cache.has(slot))return true;
    if(unavailable||typeof Worker!=='function'||typeof OffscreenCanvas!=='function')return false;
    const task=job={slot};
    const fail=event=>{
      event?.preventDefault?.();
      if(job!==task)return;
      unavailable=true;
      cancel();
    };
    try {
      const source='('+covers+')(self);';
      task.url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
      const worker=task.worker=new Worker(task.url);
      worker.onerror=worker.onmessageerror=fail;
      worker.onmessage=({data})=>{
        if(job!==task)return;
        try {
          if(data?.image?.width!==small||data.image.height!==small)return fail();
          const buffer=square(small);
          buffer.getContext('2d',{willReadFrequently:true}).putImageData(data.image,0,0);
          remember(slot,{buffer,mirror:data.mirror});
          cancel();
        } catch {fail();}
      };
      task.timer=setTimeout(fail,6000);
      worker.postMessage(score.seed);
      return true;
    } catch {fail();return false;}
  }

  function draw(canvas,score,compact=canvas.width<=small,updated) {
    pending.delete(canvas);
    if(compact&&sheet&&thumbnail(canvas,score,updated))return canvas;
    const size=canvas.width<=96?128:compact?small:512;
    const slot=size+'_'+key(score);
    if(job?.slot===slot)cancel();
    const entry=cache.get(slot)||paint(score,size);
    remember(slot,entry);
    const c=canvas.getContext('2d');
    c.save();
    c.setTransform(entry.mirror?-1:1,0,0,1,entry.mirror?canvas.width:0,0);
    c.globalAlpha=1;
    c.globalCompositeOperation='source-over';
    c.imageSmoothingEnabled=true;
    c.imageSmoothingQuality='high';
    c.drawImage(entry.buffer,0,0,canvas.width,canvas.height);
    c.restore();
    return canvas;
  }

  root.OrbitaCovers={draw,key,warm};
})(window,{ids:/* print order */[],sheet:'/* small print */'});
