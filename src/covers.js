/* Painted on demand, in a 512-unit square. The same title produces the same
   composition in the queue and in system player artwork. */
(function(root) {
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

  // Match the original paintings across editions, regardless of title language.
  const catalog=new Map([
    ['Синие окна',{paint:blueWindows,seed:3892537273}],
    ['Над крышами',{paint:rooftops,seed:1123243147}], ['Фонари',{paint:streetlights,seed:2650267058}],
    ['Тихая вода',{paint:water,seed:2182751981}], ['Бумажный змей',{paint:kite,seed:2137771217}], ['Балкон на Луну',{paint:balcony,seed:2591581741}],
    ['Радиомаяк',{paint:beacon,seed:310333232}], ['Полярная ночь',{paint:aurora,seed:571883452}], ['Утренний трамвай',{paint:tram,seed:435484493}],
    ['Кассиопея',{paint:cassiopeia,seed:2988423384}], ['Лунный сад',{paint:garden,seed:2326195186}], ['Персеиды',{paint:perseids,seed:3835238026}],
    ['Иней',{paint:frost,seed:51148392}], ['Затмение',{paint:eclipse,seed:2599452809}], ['Гелиос',{paint:helios,seed:665600283}],
    ['Первый свет',{paint:dawn,seed:498914329}], ['После полуночи',{paint:midnight,seed:3145750946}]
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

  // Supersample list thumbnails, retaining only a bounded set of cover
  // surfaces. Selection changes and player refreshes then cost one blit.
  const cache=new Map();
  let pixels=0;
  function draw(canvas,score) {
    const name=String(score?.name || '').normalize('NFC');
    const size=canvas.width<=96?128:canvas.width<=160?224:512;
    const key=size+'_'+name;
    let entry=cache.get(key);
    if(entry) {
      cache.delete(key);
    } else {
      const buffer=document.createElement('canvas');
      buffer.width=buffer.height=size;
      const cover=catalog.get(name);
      const p=new Painting(buffer,cover?.seed??seedOf(name));
      (cover?.paint || generated)(p);
      p.finish();
      entry={buffer,mirror:p.mirror};
      pixels+=size*size;
      while(pixels>3*1024*1024) {
        const oldest=cache.keys().next().value;
        pixels-=cache.get(oldest).buffer.width**2;
        cache.delete(oldest);
      }
    }
    cache.set(key,entry);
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

  root.OrbitaCovers={draw};
})(window);
