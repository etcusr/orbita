/* A static, seeded photosphere and a transparent corona. Rebuilt only on page load. */
(function () {
  'use strict';
  function rng(seed) {
    return () => {
      seed = Math.imul(1664525, seed) + 1013904223 >>> 0;
      return seed / 4294967296;
    };
  }
  function noise2D(random) {
    const table = Float32Array.from({ length: 65536 }, random);
    function at(x,y) { return table[(x & 255) + ((y & 255) << 8)]; }
    return function noise(x,y) {
      const i = Math.floor(x), j = Math.floor(y);
      let u = x-i, v = y-j;
      u = u*u*(3-2*u);
      v = v*v*(3-2*v);
      return (at(i,j)*(1-u)+at(i+1,j)*u)*(1-v) + (at(i,j+1)*(1-u)+at(i+1,j+1)*u)*v;
    };
  }
  function sprite() {
    const canvas = document.createElement('canvas');
    const random = rng(731268);
    const noise = noise2D(random);
    const R = 124, edge = R*10;
    canvas.width = canvas.height = edge;
    const c = canvas.getContext('2d');
    const image = c.createImageData(edge, edge);
    const pixels = image.data;
    const tau = Math.PI*2;
    // Vary the length of the corona by stellar longitude.
    const plume = new Float32Array(4096);
    for (let i=0; i<plume.length; i++) {
      const a = i*tau/plume.length;
      const x=Math.cos(a), y=Math.sin(a);
      plume[i] = .42*noise(x*5,y*5) + .27*noise(x*18,y*18) + .18*noise(x*48,y*48)
        + .09*noise(x*145,y*145) + .04*random();
    }
    for (let y=0, i=0; y<edge; y++) for (let x=0; x<edge; x++, i+=4) {
      const u=(x-edge/2)/R, v=(y-edge/2)/R, r=Math.sqrt(u*u+v*v);
      if (r >= 5) continue;
      const a = Math.atan2(v,u);
      const n = plume[(Math.floor((a/tau+1)*4096)) & 4095];
      const d = Math.max(0, r-1);
      const grain = random()-.5;
      if (r < 1.16) {
        const warp = noise(u*7,v*7)*4;
        const f=.28*noise(u*12+warp,v*12-warp)+.22*noise(u*31,v*31)+.23*noise(u*68,v*68)
          +.15*noise(u*142,v*142)+.12*random()-.5;
        const edgeR = 1+.08*f+.027*(n-.5);
        if (r<edgeR) {
          const heat = 1-Math.pow(r, 2.8);
          pixels[i] = 255;
          pixels[i+1] = 190+heat*68+f*145;
          pixels[i+2] = 93+heat*137+f*285;
          pixels[i+3] = 255;
          continue;
        }
      }
      const density = Math.pow(n+.52, 2.7);
      const flame = d<.45 ? noise(u*48,v*48)*noise(a*18,d*6) : 0;
      const alpha = ((.85+1.5*flame)*Math.exp(-d*16) + (.24*density+.12)*Math.exp(-d*2.7) +
        .135*Math.exp(-d*.86)) * Math.min(1, (5-r)*1.5);
      pixels[i] = 255;
      pixels[i+1] = 133+45*Math.exp(-d*6)+grain*20;
      pixels[i+2] = 49+grain*17;
      pixels[i+3] = alpha*255*(1+grain*.13);
    }
    c.putImageData(image,0,0);
    c.translate(edge/2,edge/2);
    c.globalCompositeOperation = 'lighter';
    for (let i=0; i<3200; i++) {
      const a = tau*random(), r = R*(.991+Math.pow(random(),2.9)*.74);
      c.fillStyle = 'rgba(255,182,85,' + (.02+random()*.7*Math.exp(4.5*(1-r/R))) + ')';
      const w = random()*1.9+.3;
      c.fillRect(Math.cos(a)*r,Math.sin(a)*r,w,w);
    }
    for (let i=0; i<46; i++) {
      const a = tau*random(), h=R*(.04+random()**3*.23);
      c.save();
      c.rotate(a);
      c.beginPath();
      c.moveTo(R-2,0);
      c.bezierCurveTo(R+h*.99,-h*.13, R+h*.92,h*.65, R-3,h*.82);
      c.lineWidth=.5+random()*1.7;
      c.strokeStyle='rgba(255,175,87,'+(.13+random()*.44)+')';
      c.stroke();
      c.restore();
    }
    return canvas;
  }

  let sphere;
  function sun(c,x,y,r,pulse) {
    sphere ??= sprite();
    c.save();
    c.translate(x,y);
    c.globalCompositeOperation='lighter';
    const halo = c.createRadialGradient(0,0,0,0,0,r*7);
    halo.addColorStop(0,'rgba(255,178,81,.32)');
    halo.addColorStop(.24,'rgba(255,146,69,.15)');
    halo.addColorStop(.55,'rgba(240,118,48,.047)');
    halo.addColorStop(1,'rgba(224,102,40,0)');
    c.fillStyle=halo;
    c.fillRect(-7*r,-7*r,14*r,14*r);
    const k=1+pulse*.044;
    c.drawImage(sphere,-5*r*k,-5*r*k,10*r*k,10*r*k);
    const flare = c.createLinearGradient(-r*6,0,r*6,0);
    flare.addColorStop(0,'rgba(250,142,54,0)');
    flare.addColorStop(.42,'rgba(255,196,98,.38)');
    flare.addColorStop(.58,'rgba(255,196,98,.38)');
    flare.addColorStop(1,'rgba(250,142,54,0)');
    c.globalAlpha = .54+pulse*.43;
    c.fillStyle=flare;
    c.fillRect(-6*r,-.5,12*r,1.1);
    c.globalAlpha*=.25;
    c.fillRect(-5*r,-2,10*r,4);
    c.restore();
  }
  window.OrbitaSun = { sun, rng };
})();
