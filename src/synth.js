/* The four electronic instruments are played from short, deterministic
   oscillator banks. Both the live player and the renderer read these waves. */
(function(root){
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
  function oscillator(voice,midi) {
    if (voice===15) return drum(midi);
    const hz=pitch(midi), pad=voice===12, bass=voice===13;
    const duration=pad?5.8:bass?2.45:3.3;
    const data=new Float32Array(Math.round(duration*rate));
    // Suppress high partials before they can fold back on transposition.
    const bright=Math.min(1,1480/hz), soft=Math.min(1,2500/hz);
    for(let i=0;i<data.length;i++) {
      const t=i/rate, a=t*hz;
      let y;
      if(pad) {
        // Slightly different oscillator speeds let the vowels drift while
        // the centre voice stays in tune, even on a long chord.
        const b=a*1.0037+.063*sin(.49*t), c=a*.9965-.053*sin(.64*t);
        y=(.158*sin(a)+.102*sin(b+.11)+.093*sin(c-.17)
          +.071*sin(2*c+.23)+.053*sin(2*b-.1)+.038*sin(3*a+.16)*soft
          +.024*sin(4*b)*soft+.019*sin(5*c+.21)*bright)
          *(1-Math.exp(-9*t))*Math.exp(-.32*t)*(.93+.07*sin(.32*t));
      } else if(bass) {
        const b=a+.031*(1-Math.exp(-82*t));
        const cut=Math.exp(-10*t);
        y=(.288*sin(b)+(.093+.096*cut)*sin(2*b+.052)
          +soft*(.058+.054*cut)*sin(3*b-.08)+soft*.047*cut*sin(4*b)
          +bright*.043*cut*sin(5*b))*Math.exp(-1.45*t);
      } else {
        const b=a+.052*(1-Math.exp(-4*t))*sin(5.1*t);
        const c=b*1.004-.086, d=b*.9967+.132, rise=.6+.4*Math.exp(-9*t);
        y=(.132*sin(b)+.064*sin(c)+.047*sin(d)
          +rise*(.066*sin(2*c+.26)+soft*.058*sin(3*d-.01)+bright*.032*sin(5*b+.1)
          +bright*.021*sin(7*c-.09)+soft*.028*sin(4*b+.12)))*Math.exp(-.71*t);
      }
      data[i]=y*Math.min(1,i/(bass?88:249),(data.length-1-i)/(pad?19400:5800));
    }
    return {data,rate,hz};
  }
  // Half-octave zones maintain the same envelope and chorus rate across
  // registers without retaining a separate five-second pad for every key.
  function zone(voice,midi=60) {
    return voice===15?(keys.includes(midi)?midi:38):6*Math.round(midi/6);
  }
  root.OrbitaSynth={oscillator,zone};
})(window);
