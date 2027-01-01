/* The synthesized instruments are played from short, deterministic
   oscillator banks. Both the live player and the renderer read these waves. */
(function install(root){
  'use strict';
  const rate=32000, tau=2*Math.PI;
  const sine=Float32Array.from({length:16384},(_,i)=>Math.sin(i*tau/16384));
  const sin=x=>sine[Math.floor(x*16384)&16383];
  const pitch=midi=>440*2**((midi-69)/12);
  const keys=[36,38,42,46,37,39,45,51];
  const kit=[.69,.42,.13,.69,.19,.39,.62,1.9];

  // Each drum has a membrane or an inharmonic plate, plus a separate
  // stick/noise transient. A fixed seed keeps the exported kit identical.
  function drum(midi) {
    const j=Math.max(0,keys.indexOf(midi));
    const data=new Float32Array(Math.round(rate*kit[j]));
    let seed=10579+midi, slow=0, fast=0;
    for(let i=0;i<data.length;i++) {
      const t=i/rate;
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const white=seed/2147483648-1;
      slow+=.19*(white-slow);
      fast+=.69*(white-fast);
      const air=white-fast,body=fast-slow;
      let y;
      if(j===0) {
        const a=t*53+2.55*(1-Math.exp(-41*t))+.34*(1-Math.exp(-440*t));
        y=(.662*sin(a)+.082*sin(2*a+.13))*Math.exp(-8.3*t)+
          (.28*body+.065*sin(1420*t))*Math.exp(-280*t);
      } else if(j===1) {
        const a=t*181+.71*(1-Math.exp(-85*t));
        y=(.307*sin(a)+.098*sin(1.86*a))*Math.exp(-25*t)+.42*body*Math.exp(-18*t)+
          .32*air*Math.exp(-24*t)+.11*sin(1239*t)*Math.exp(-185*t);
      } else if(j===2||j===3||j===7) {
        const ride=j===7;
        const x=t*(ride?1:.87);
        const sheen=sin(5037*x+.5*sin(1911*x))+sin(7217*x+.62*sin(3021*x))+sin(9833*x);
        const bell=ride?(.077*sin(2087*t)+.044*sin(3219*t)+.028*sin(4184*t))*Math.exp(-3.9*t):0;
        y=(air*.56+sheen*(ride?.025:.031)+body*.074)*Math.exp(-t*(ride?4.7:j===2?54:10.1))
          +bell+body*.112*Math.exp(-t*112);
      } else if(j===4) {
        y=(.25*sin(535*t)+.18*sin(920*t)+.069*sin(2120*t))*Math.exp(-69*t)+.25*body*Math.exp(-184*t);
      } else if(j===5) {
        const z=t<.033?t%.011:t-.033;
        y=(body*.43+air*.27+slow*.23)*Math.exp(-z*(t<.033?160:17));
      } else {
        const a=t*112+1.35*(1-Math.exp(-21*t));
        y=(.54*sin(a)+.12*sin(1.58*a)+.054*sin(2.22*a))*Math.exp(-9*t)+body*.29*Math.exp(-155*t);
      }
      data[i]=y*Math.min(1,i/10,(data.length-1-i)/512);
    }
    return {data,rate,hz:pitch(midi)};
  }
  // New instruments use a second articulation on accented notes. Nothing in
  // a note depends on the order in which the player visits the keys.
  function random(seed) {
    return () => {
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      return seed/2147483648-1;
    };
  }
  function finish(data,hz) {
    const n=Math.round(.42*rate);
    let sum=0,peak=0;
    for(let i=0;i<data.length;i++){
      if (i<n) sum+=data[i]*data[i];
      peak=Math.max(peak,Math.abs(data[i]));
    }
    const gain=Math.min(.16/Math.sqrt(sum/n),.86/peak);
    const tail=Math.round(rate*.13);
    for(let i=0;i<data.length;i++){
      const end=Math.min(1,(data.length-1-i)/tail);
      data[i]*=gain*end*end*(3-2*end);
    }
    return {data,hz,rate};
  }

  // A rounded brass bell and a single reed share an air stream. Build the
  // open and covered spectra at each pitch, with the formants fixed in Hz.
  // Lip pressure changes the blend continuously through the attack and tail.
  function wind(hz,reed,accent) {
    const rnd=random(Math.round(1000*hz)+(reed?971:71));
    const data=new Float32Array(Math.round(rate*(reed?3.11:3.37)));
    const soft=new Float32Array(1025),edge=new Float32Array(1025);
    const band=(f,centre,width)=>Math.exp(-((f-centre)**2)/(width*width));
    const maximum=Math.min(reed?38:29,Math.floor(11700/hz));
    for(let h=1;h<=maximum;h++) {
      const f=hz*h;
      const shape=reed ?
         .61+.81*band(f,480,250)+1.24*band(f,990,385)+1.23*band(f,2080,470)+.91*band(f,3240,530) :
        .43+.59*band(f,570,380)+.64*band(f,865,590)+.28*band(f,1730,670);
      const colour=reed?[1,1.16,.83,.68,.85,.58,.74,.56][(h-1)&7]:1;
      const mass=h===1?1:shape*colour*h**(reed?-.59:-1.08)*Math.exp(-f/(reed?6200:2800));
      const muted=mass*(h===1?1:Math.exp(-(h-1)*(reed?.19:.25)-f/(reed?3100:2300)));
      const bright=mass*(h===1?1:(reed?1:1.04));
      const phi=(reed?.181:.046)*rnd()+h*(reed?.108:.036);
      for(let i=0;i<1024;i++){
        const s=sin(i*h/1024+phi);
        soft[i]+=muted*s;
        edge[i]+=(bright-muted)*s;
      }
    }
    soft[1024]=soft[0];edge[1024]=edge[0];
    const cycle=(reed?5.41:4.89)+.23*rnd(), offset=.5*rnd();
    let phase=0,level=0,colour=0,air=0,speed=hz/rate;
    let low=0,high=0,flutter=0,drift=0,jet=0;
    // Control curves run at 500 Hz. Interpolating both pressure and pitch
    // keeps the changes smooth without expensive transcendentals per sample.
    for(let i=0;i<data.length;i+=64) {
      const t=(i+64)/rate;
      flutter=.72*flutter+.28*rnd();
      drift=.974*drift+.026*rnd();
      const breathe=1-Math.exp(-Math.max(0,t-(reed?.009:.002))*(reed?64:39)*(accent?1.36:1));
      const delayed=1-Math.exp(-Math.max(0,t-.16)*(reed?4.7:3.6));
      const vib=delayed*sin(cycle*t+offset+.068*sin(1.17*t)+.019*sin(2.07*t));
      const cents=(reed?-88:-32)*Math.exp(-t*(reed?26:40))+
        (reed?11:4)*Math.exp(-t*9)+(reed?19:8)*vib+17*drift+3*flutter;
      const breath=breathe*breathe*(1+.045*sin(1.19*t+offset)+.05*drift+.018*flutter+(reed?.047:.023)*vib);
      const end=Math.max(0,t-(reed?1.82:2.06));
      const sustain=Math.exp(-(reed?.47:.42)*t-3.4*end*end);
      const attack=Math.exp(-9*t);
      const bloom=reed?1-.14*band(t,.23,.14)+.087*band(t,.67,.28):.91+.14*band(t,.42,.27);
      const amp=breath*sustain*bloom*(1+(accent?.17:.09)*attack);
      const tone=Math.min(1,Math.max(0,breath*((accent?.96:.63)*Math.exp(-.54*t)+(reed?.37:.11)*attack)+(reed?.079:.033)*flutter));
      const noise=(1-Math.exp(-145*t))*sustain*((reed?.32:.08)+(reed?.88:.26)*Math.exp(-53*t));
      const da=(amp-level)/64,dc=(tone-colour)/64,dn=(noise-air)/64;
      const ds=(hz/rate*2**(cents/1200)-speed)/64;
      for(let j=i;j<Math.min(i+64,data.length);j++) {
        const white=rnd();
        low+=.138*(white-low);
        high+=.589*(white-high);
        jet+=.027*(white-jet);
        const k=phase|0,x=phase-k;
        const body=soft[k]+(soft[k+1]-soft[k])*x;
        const lip=edge[k]+(edge[k+1]-edge[k])*x;
        const tone=body+colour*lip;
        data[j]=level*tone+air*((high-low)*(.8+.34*body)+jet*(reed?.56:.19)*lip);
        phase+=1024*speed;
        if(phase>=1024) phase-=1024;
        level+=da;colour+=dc;air+=dn;speed+=ds;
      }
    }
    return finish(data,hz);
  }

  // Karplus–Strong with a fractional all-pass delay. Its phase at the
  // fundamental makes up the fraction of a sample missing from the loop.
  // A symmetric low-pass damps the high modes without changing the tuning.
  function nylon(hz,accent) {
    const rnd=random(79021+Math.round(hz*11));
    const duration=Math.min(4.1,3.8*(260/hz)**.16);
    const data=new Float32Array(Math.round(rate*duration));
    const period=rate/hz,n=Math.floor(period),omega=tau/period;
    const frac=Math.tan(.5*omega*(period-n))/Math.tan(.5*omega);
    const ap=(1-frac)/(1+frac);
    const loss=Math.exp(-(1.24+.64*Math.sqrt(hz/330))/hz);
    const k=Math.min(.46,.104/(hz*(1-Math.cos(omega))));
    const line=new Float32Array(n);
    const point=(accent?.172:.213)+rnd()*.028;
    const modes=Math.min(64,Math.floor(11200/hz));
    for(let h=1;h<=modes;h++) {
      const weight=sin(point*h*.5)*h**(accent?-1.37:-1.55)*Math.exp(-((h*hz/4450)**2));
      const phase=.045*rnd();
      for(let i=0;i<n;i++) line[i]+=weight*sin(i*h/n+phase);
    }
    let previous=line[n-1],prevIn=previous,prevOut=previous,air=0,index=0;
    for(let i=0;i<data.length;i++) {
      const x=line[index],next=index+1===n?0:index+1;
      const filtered=x+k*((previous+line[next])*.5-x);
      const delay=prevIn+ap*(filtered-prevOut);
      prevIn=filtered;prevOut=delay;previous=x;
      line[index]=delay*loss;
      index=next;
      air+=.39*(rnd()-air);
      const click=i<2400?(air*(accent?.25:.164)+.147*sin(i*182/rate)+.071*sin(i*293/rate))*Math.exp(-i/396):0;
      data[i]=(x+click+.07*sin(i*1.003/period+.12)*Math.exp(-i*1.67/rate))*Math.min(1,i/94);
    }
    // Air cavity, top and bridge. The large modes are fixed to the body,
    // so the strings resonate differently on either side of the sound hole.
    for(const [f,width,gain] of [[99,23,.44],[188,42,.53],[281,63,.31],[471,130,.26],[833,250,.22]]) {
      const r=Math.exp(-Math.PI*width/rate);
      const a=2*r*Math.cos(tau*f/rate),b=r*r,g=(1-r)*gain;
      let y1=0,y2=0,x1=0,x2=0;
      for(let j=0;j<data.length;j++) {
        const x=data[j],y=a*y1-b*y2+g*(x-x2);
        data[j]+=y;
        x2=x1;x1=x;y2=y1;y1=y;
      }
    }
    return finish(data,hz);
  }

  // A felt hammer on a steel bar over a wooden resonator. The nearly
  // coincident mode blooms as the higher, inharmonic modes die away.
  function celesta(hz,accent) {
    const rnd=random(Math.round(2900*hz));
    const data=new Float32Array(Math.round(rate*Math.min(4.06,3.45*(520/hz)**.21)));
    const damp=.77+.23*Math.sqrt(hz/520);
    const hard=accent?1.16:.83;
    for (const [ratio,amp,decay] of [
      [1,1,1.62],[1.0028,.18,1.73],[2.995,.46*hard,3.8],[5.413,.31*hard,5.6],
      [8.92,.225*hard,8.4],[13.17,.16*hard,18],[18.22,.091*hard,27]
    ]) {
      const f=ratio*hz;
      if(f>11500)continue;
      const omega=tau*f/rate,r=Math.exp(-decay*damp/rate);
      const a=2*r*Math.cos(omega),b=r*r;
      const start=amp*Math.exp(-f/9000);
      let u=0,v=-Math.sin(omega)*start;
      for(let i=0;i<data.length;i++) {
        const y=a*u-b*v;
        data[i]+=y;v=u;u=y;
      }
    }
    let hammer=0;
    for(let i=0;i<Math.min(1630,data.length);i++){
      hammer+=.22*(rnd()-hammer);
      const knock=.11*hammer+.078*sin(i*782/rate)+.062*sin(i*487/rate);
      data[i]=(data[i]+knock*Math.exp(-i/245))*Math.min(1,i/(accent?51:82));
    }
    return finish(data,hz);
  }
  function oscillator(voice,midi,accent=false) {
    if (voice===16||voice===17) return wind(pitch(midi),voice===17,accent);
    if (voice===18) return nylon(pitch(midi),accent);
    if (voice===19) return celesta(pitch(midi),accent);
    if (voice===15) return drum(midi);
    const hz=pitch(midi), pad=voice===12, bass=voice===13;
    const duration=pad?5.8:bass?2.45:3.3;
    const data=new Float32Array(Math.round(duration*rate));
    // Suppress high partials before they can fold back on transposition.
    const bright=Math.min(1,1480/hz), soft=Math.min(1,2500/hz);
    // Scale phases once into the power-of-two sine table. Positive phases
    // truncate exactly as floor; signed drift offsets retain floor explicitly.
    // Avoid millions of tiny lookups through a function on non-JIT devices.
    const size=sine.length, mask=size-1;
    for(let i=0;i<data.length;i++) {
      const t=i/rate, a=t*hz*size;
      let y;
      if(pad) {
        const b=a*1.0037+.063*size*sine[.49*t*size&mask];
        const c=a*.9965-.053*size*sine[.64*t*size&mask];
        y=(.158*sine[a&mask]+.102*sine[b+.11*size&mask]+.093*sine[Math.floor(c-.17*size)&mask]
          +.071*sine[2*c+.23*size&mask]+.053*sine[Math.floor(2*b-.1*size)&mask]+.038*sine[3*a+.16*size&mask]*soft
          +.024*sine[4*b&mask]*soft+.019*sine[5*c+.21*size&mask]*bright)
          *(1-Math.exp(-9*t))*Math.exp(-.32*t)*(.93+.07*sine[.32*t*size&mask]);
      } else if(bass) {
        const b=a+.031*size*(1-Math.exp(-82*t));
        const cut=Math.exp(-10*t);
        y=(.288*sine[b&mask]+(.093+.096*cut)*sine[2*b+.052*size&mask]
          +soft*(.058+.054*cut)*sine[Math.floor(3*b-.08*size)&mask]+soft*.047*cut*sine[4*b&mask]
          +bright*.043*cut*sine[5*b&mask])*Math.exp(-1.45*t);
      } else {
        const b=a+.052*size*(1-Math.exp(-4*t))*sine[5.1*t*size&mask];
        const c=b*1.004-.086*size, d=b*.9967+.132*size, rise=.6+.4*Math.exp(-9*t);
        y=(.132*sine[b&mask]+.064*sine[Math.floor(c)&mask]+.047*sine[d&mask]
          +rise*(.066*sine[Math.floor(2*c+.26*size)&mask]+soft*.058*sine[Math.floor(3*d-.01*size)&mask]+bright*.032*sine[5*b+.1*size&mask]
          +bright*.021*sine[Math.floor(7*c-.09*size)&mask]+soft*.028*sine[4*b+.12*size&mask]))*Math.exp(-.71*t);
      }
      data[i]=y*Math.min(1,i/(bass?88:249),(data.length-1-i)/(pad?19400:5800));
    }
    return {data,rate,hz};
  }
  // Half-octave zones maintain the same envelope and chorus rate across
  // registers without retaining a separate five-second pad for every key.
  function zone(voice,midi=60) {
    if(voice===16||voice===17) return 4*Math.round(midi/4);
    return voice===15?(keys.includes(midi)?midi:38):6*Math.round(midi/6);
  }
  root.OrbitaSynth={oscillator,zone,install};
})(window);
