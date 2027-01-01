/* Light paths around a non-spinning compact object. The thin disc is a
   musical instrument: one radius per part, with knots of light carried
   along by differential rotation. Distances are in Schwarzschild radii.
   Colour, beaming and the optical depth are artistic choices. */
(function lens(root){
  'use strict';
  const TAU=Math.PI*2, CRIT=Math.sqrt(27)/2;
  const COLS=1537, ROWS=481;
  const clamp=(n,lo=0,hi=1)=>Math.min(hi,Math.max(lo,n));
  function random(seed){
    return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  }
  function layer(w,h){
    if(typeof document==='undefined')return new OffscreenCanvas(w,h);
    const c=document.createElement('canvas');
    c.width=w;c.height=h;
    return c;
  }

  // The geodesic lies in a plane through the centre and the camera.
  // Tabulate u=1/r at successive polar angles. One angular sweep gives
  // both intersections with the disc and the direction back to the sky.
  // Squaring the address gives extra resolution near the photon orbit.
  function rays(){
    const table=new Uint8Array(2*COLS*ROWS);
    const sky=new Uint8Array(COLS*4);
    const h=3*Math.PI/(ROWS-1);
    const acc=x=>x*(1.5*x-1);
    for(let i=0;i<COLS;i++){
      const s=6*i/(COLS-1)-1;
      const b=CRIT*(1+s*Math.abs(s));
      let u=0,v=1/Math.max(.0001,b),escape=0;
      for(let j=1,k=2*(COLS+i);j<ROWS;j++,k+=2*COLS){
        if(!escape&&u<1) {
          const a=acc(u),p=v+h*a*.5;
          const c=acc(u+h*v*.5),q=v+h*c*.5;
          const d=acc(u+h*p*.5),w=v+h*d;
          const next=u+h*(v+2*p+2*q+w)/6;
          v+=h*(a+2*c+2*d+acc(u+h*q))/6;
          if(next<=0)escape=h*(j-1+u/(u-next));
          u=clamp(next);
        }
        const code=Math.round(u*65025),hi=Math.floor(code/255);
        table[k]=hi;table[k+1]=code-hi*255;
      }
      const dx=Math.round((.5+.5*Math.sin(escape))*65025);
      const dz=Math.round((.5+.5*Math.cos(escape))*65025);
      sky.set([Math.floor(dx/255),dx%255,Math.floor(dz/255),dz%255],4*i);
    }
    return {table,sky};
  }

  function state(f,tracks) {
    const t=f.reduce?0:f.time||0;
    const {w,h}=f,x=f.x||0,y=f.y||0;
    const scale=Math.min(w*.194,h*.201)*(f.zoom||1)*(1+.079*Math.sin(.142*t+.22));
    const roll=.247+.097*Math.sin(.106*t-.5)+x*.38+(f.spin||0);
    const tilt=.197+.115*Math.sin(.19*t+.32)+.38*y;
    const cx=w*.5+scale*(.128*Math.sin(.182*t)-.54*x);
    const cy=h*.495+scale*(.082*Math.cos(.17*t)-.24*y);
    tracks.fill(0);
    let warm=0,cold=0;
    if(!f.reduce&&f.mode!=='off'){
      for(const hit of f.hits||[]){
        const i=hit.id;
        if(!(i>=0&&i<8))continue;
        const age=hit.age||0;
        const value=(hit.velocity??.72)*(hit.live?1.42:1)*Math.exp(-age*(hit.voice===15?6.6:2.6));
        if(value>tracks[i*4]){
          tracks[i*4]=value;
          tracks[i*4+1]=age;
        }
      }
      for(let i=0;i<8;i++){
        const level=tracks[i*4]=Math.min(1.45,Math.max(tracks[i*4],.77*(f.energy?.[i]||0))+(f.focus===i?.32:0));
        if(i%2)cold+=level;else warm+=level;
      }
    }
    return {w,h,t,scale,roll,tilt:clamp(tilt,.049,.68),cx,cy,x,y,warm:clamp(warm*.5),cold:clamp(cold*.5),
      tracks,dpr:f.dpr||1,fixed:f.fixed,detail:f.detail};
  }

  // A seamless, band-limited noise field. The different scales share a
  // texture so radial filaments and compact eddies can be sampled together.
  function grain(){
    const rng=random(0xd34b0);
    const data=new Uint8ClampedArray(512*512*4);
    for(let i=0;i<data.length;i+=4) data[i]=rng()*255;
    for(let n=4;n<=256;n*=2){
      const size=512/n,mask=n-1;
      const field=Float32Array.from({length:n*n},()=>rng());
      const a=n===4?.36:n===8?.29:n===16?.18:n===32?.09:n===64?.05:n===128?.02:.01;
      const b=n===32?.4:n===64?.32:n===128?.19:n===256?.09:0;
      const c=n===8?.14:n===16?.13:n===32?.22:n===64?.22:n===128?.16:n===256?.13:0;
      const step=Float32Array.from({length:size},(_,i)=>{const u=i/size;return u*u*(3-2*u);});
      for(let y=0,k=0;y<512;y++){
        const j=(y/size|0)*n,l=(j+n)&(n*n-1),t=step[y&(size-1)];
        for(let x=0;x<512;x++,k+=4){
          const i=x/size|0,o=(i+1)&mask,s=step[x&(size-1)];
          const v=255*((1-t)*((1-s)*field[j+i]+s*field[j+o])+t*((1-s)*field[l+i]+s*field[l+o]));
          data[k+1]+=a*v;data[k+2]+=b*v;data[k+3]+=c*v;
        }
      }
    }
    return new Uint8Array(data.buffer);
  }

  // This is a full celestial sphere, not a screen-aligned star overlay.
  // Some points can be seen on both sides of the shadow at once.
  function heavens(){
    const rng=random(51309);
    const field=layer(2048,1024),c=field.getContext('2d',{alpha:false});
    c.globalCompositeOperation='lighter';
    for(let i=0;i<21600;i++){
      const u=rng(),v=rng(),bright=rng();
      const x=u*field.width,y=v*field.height;
      const k=rng(),size=.41+.65*bright+.82*bright**28;
      c.globalAlpha=.061+.88*bright**5;
      c.fillStyle=k<.51?'#c5dbff':k<.63?'#ffba80':k<.89?'#e7e4ff':'#87b6ff';
      c.fillRect(x,y,size,size);
      if(bright<.992)continue;
      c.globalAlpha=.24;
      const r=4+9*rng();
      const g=c.createRadialGradient(x+size*.5,y+size*.5,0,x+size*.5,y+size*.5,r);
      g.addColorStop(0,k<.6?'#9cadff':'#ffc590');
      g.addColorStop(.21,k<.6?'#6478c252':'#ffb68052');
      g.addColorStop(1,'#00000000');
      c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2);
      if(r<11)continue;
      c.fillStyle='#fffbec';c.globalAlpha=.29;
      c.fillRect(x-5,y+.5,12,.64);
      c.fillRect(x+.5,y-7,.74,16);
    }
    return field;
  }

  const vs=`#version 300 es
    precision highp float;
    out vec2 uv;
    void main() {
      uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
      gl_Position=vec4(uv*2.-1.,0.,1.);
    }`;
  const render=`#version 300 es
    precision highp float;
    precision highp sampler2D;
    uniform sampler2D route;
    uniform sampler2D exits;
    uniform sampler2D field;
    uniform sampler2D stars;
    uniform vec4 viewport;
    uniform vec4 eye;
    uniform vec4 sound;
    uniform vec4 part[8];
    in vec2 uv;
    out vec4 pixel;
    const float PI=3.14159265359, TAU=2.*PI;
    const float CRIT=2.59807621135;
    float sq(float x){return x*x;}
    float sat(float x){return clamp(x,0.,1.);}
    float unpack16(vec2 rg){return dot(rg,vec2(1.,1./255.));}
    float path(float x,float phase) {
      return unpack16(textureLod(route,vec2(x,(phase*(160./PI)+.5)/481.),0.).rg);
    }
    vec3 canopy(float x,vec2 n,float radius) {
      vec4 pair=textureLod(exits,vec2(x,.5),0.);
      vec2 dir=vec2(unpack16(pair.rg),unpack16(pair.ba))*2.-1.;
      // Finite viewing distance supplies parallax outside the Einstein ring.
      float perspective=-atan(radius*.111);
      float so=sin(perspective),co=cos(perspective);
      dir=mat2(co,-so,so,co)*dir;
      vec3 starDir=vec3(n*dir.x,dir.y);
      float angle=.147*sin(eye.z*.096)+sound.z*.21;
      float s=sin(angle);
      float c=sqrt(1.-s*s);
      starDir.yz=mat2(c,s,-s,c)*starDir.yz;
      vec2 p=vec2(atan(starDir.x,-starDir.z)/TAU,asin(clamp(starDir.y,-1.,1.))/PI)+.5;
      p.x+=.053+eye.z*.00113+.034*sound.w;
      vec2 u=vec2(p.x*3.,p.y*.81);
      vec4 a=texture(field,u);
      vec4 b=texture(field,vec2(p.x*7.+a.g*.22,p.y*3.+a.a*.085));
      float cloud=max(0.,a.g*.84+.68*b.g+.46*b.a-.916);
      float stream=max(0.,1.-abs(starDir.y+.18*starDir.x+.1+(a.g-.5)*.51)*2.1);
      vec3 s0=vec3(.002,.004,.012)+vec3(.025,.051,.131)*a.a*.12;
      vec3 haze=mix(vec3(.103,.14,.245),vec3(.18,.044,.18),sat(1.7*b.g-.52));
      vec3 sky=s0+cloud*(.16+1.23*stream)*haze;
      float sharp=smoothstep(.03,1.3,radius-1.);
      sky+=texture(stars,3.*p,-.73).rgb*(.105+1.28*sharp);
      return sky*smoothstep(.996,1.04,radius);
    }

    // The azimuth is measured in the plane of the disc. Use integral
    // windings for every texture so the seam of atan is always invisible.
    vec4 disc(float inv,float turn,float side,float order,float foot) {
      if(inv<=.036 || inv>=.48)return vec4(0.);
      float r=1./inv;
      float mip=log2(max(1.,foot*r*210.));
      float time=eye.z;
      float omega=1.36*pow(3.*inv,1.5);
      float lr=log(r);
      float phi=turn/TAU;
      float a=phi-time*.039+lr*.27;
      float v=lr*.637;
      float p=phi-omega*mod(time,25.)/TAU;
      // Two counter-faded coordinate charts prevent endless winding of
      // the flow while preserving the local speed of each orbit.
      float q=phi-omega*(mod(time+12.5,25.)-12.5)/TAU;
      float mixPhase=smoothstep(.15,.43,abs(fract(time*.04)-.5));
      vec4 eddy=mix(textureLod(field,vec2(p+lr*.44,v),mip),
                    textureLod(field,vec2(q+lr*.44,v),mip),mixPhase);
      vec4 grain=textureLod(field,vec2(a,v*.62),max(0.,mip-.8));
      float w=v+.034*(eddy.g-.5)+.018*(grain.a-.5);
      float offset=sin(TAU*(a-lr*.53)+time*.14)*.007;
      vec4 lanes=textureLod(field,vec2(a+eddy.g*.032,w*2.35+offset),mip+.54);
      vec4 fine=textureLod(field,vec2(2.*a+v+.148*eddy.g,w*4.49-.036*eddy.a),mip+1.12);
      float matter=(eddy.g-.48)*1.23+(lanes.b-.5)*.81+(lanes.g-.5)*1.07+
                   (fine.a-.5)*.68+(grain.a-.5)*.61+(fine.r-.5)*.13;
      float edge=r+.48*(eddy.g-.5)+.22*(lanes.g-.5);
      float start=smoothstep(2.79,3.28,edge);
      float skirt=1.-smoothstep(8.,16.8,edge);
      float fade=pow(3./max(r,3.),2.3);
      float heat=fade*start*skirt*max(.015,.99+matter*2.34);
      float doppler=side*sqrt(3.*inv);
      float rim=exp(-abs(edge-3.18)*6.8);
      float wave=0.;
      for(int i=0;i<8;i++){
        vec2 hit=part[i].xy;
        if(hit.x>.002){
          float k=float(i);
          float source=3.085+k*.594;
          float d=r-source-hit.y*.85;
          float theta=turn-2.39996*k-hit.y*1.68;
          float ring=1./(1.+d*d*85.);
          wave+=hit.x*ring*(.28+2.35*pow(sat(.5+.5*cos(theta)),7.));
        }
      }
      float speed=1./max(.47,1.+.44*doppler);
      float light=(.005*skirt*start+heat*(.917+.19*sound.x)+.70*rim+wave*1.10)*speed*speed;
      float inner=sat((inv-.12)*4.88);
      float blue=smoothstep(-.24,.99,-doppler+.15*(eddy.g-.5));
      vec3 deep=mix(vec3(.98,.17,.079),vec3(.074,.21,.92),blue);
      vec3 white=mix(vec3(1.,.446,.105),vec3(.238,.72,1.42),blue);
      vec3 sun=mix(deep,white,sat(inner+.31*light));
      sun=mix(sun,vec3(1.13,1.02,.872),sat(.64*rim+.19*light)*.64);
      sun+=wave*vec3(.13,.185,.21);
      float occlusion=skirt*start*sat(.42+heat*2.7+matter*.62);
      return vec4(sun*(light+.001)*order,occlusion);
    }

    void main(){
      vec2 pos=(uv*viewport.xy-viewport.zw)/eye.x;
      float s=sin(eye.y),c=cos(eye.y);
      pos=mat2(c,-s,s,c)*pos;
      float radius=max(1e-5,length(pos));
      vec2 n=pos/radius;
      float diff=radius-1.;
      float x=(.5+256.*(1.+sign(diff)*sqrt(abs(diff))))/1537.;
      vec3 color=canopy(x,n,radius);
      float ci=sin(eye.w),si=cos(eye.w);
      float phase=atan(ci,-n.y*si);
      float phi=atan(n.y,n.x*ci);
      float edge=max(.0014,.48/eye.x);
      float d=abs(diff);
      vec3 u=vec3(path(x,phase),path(x,phase+PI),path(x,phase+TAU));
      vec3 footprint=fwidth(u);
      if(radius>.975&&radius<1.17){
        vec4 back=disc(u.z,phi,n.x,.37,footprint.z);
        color=color*(1.-back.a)+back.rgb;
      }
      float ring=exp(-d/(edge*2.5))*.86+exp(-d/.038)*.12+exp(-d/.12)*.032;
      color+=mix(vec3(1.,.36,.097),vec3(.27,.657,1.),.5-.46*n.x)*ring;
      if(radius>.88&&radius<2.1){
        vec4 far=disc(u.y,phi+PI,-n.x,.75,footprint.y);
        color=color*(1.-far.a)+far.rgb;
      }
      vec4 front=disc(u.x,phi,n.x,1.,footprint.x);
      color=color*(1.-front.a)+front.rgb;
      vec3 haze=mix(vec3(1.,.28,.074),vec3(.26,.538,1.),sat(.45-.45*n.x));
      color+=haze*(.009+.011*sound.y)*exp(-1.3*d)*smoothstep(.59,.96,radius);
      // A sublinear transfer leaves room for the halo pass in RGBA8.
      pixel=vec4(sqrt(clamp(color*.34,0.,1.)),1.);
    }`;

  const finish=`#version 300 es
    precision highp float;
    uniform sampler2D picture;
    uniform float span;
    in vec2 uv;
    out vec4 pixel;
    vec3 glow(float level) {
      float r=exp2(level);
      vec2 k=.58*r/vec2(textureSize(picture,0));
      vec3 a=textureLod(picture,uv+k,level).rgb;
      vec3 b=textureLod(picture,uv-k,level).rgb;
      vec3 c=textureLod(picture,uv+vec2(-k.x,k.y),level).rgb;
      vec3 d=textureLod(picture,uv+vec2(k.x,-k.y),level).rgb;
      return .25*(a*a+b*b+c*c+d*d);
    }
    void main() {
      vec3 raw=textureLod(picture,uv,0.).rgb;
      vec3 tight=glow(max(.8,span-4.9));
      vec3 wide=glow(max(2.,span-2.1));
      vec3 bleed=glow(max(3.,span-.65));
      vec3 value=(raw*raw+tight*.26+wide*.36+bleed*.21)*2.79;
      float gain=1.-.39*dot(uv-.5,uv-.5);
      vec3 v=1.-exp(-value*gain*1.35);
      v=pow(v,vec3(.943));
      float dither=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
      pixel=vec4(clamp(v+(dither-.5)/255.,0.,1.),1.);
    }`;

  function program(gl,fragment,names){
    const p=gl.createProgram();
    function attach(type,source){
      const shader=gl.createShader(type);
      gl.shaderSource(shader,source);
      gl.compileShader(shader);
      gl.attachShader(p,shader);
      gl.deleteShader(shader);
    }
    attach(gl.VERTEX_SHADER,vs);
    attach(gl.FRAGMENT_SHADER,fragment);
    gl.linkProgram(p);
    return {p,names};
  }
  function bindProgram(gl,loc){
    if(!gl.getProgramParameter(loc.p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(loc.p));
    for(const n of loc.names)loc[n]=gl.getUniformLocation(loc.p,n);
  }
  function release(device){
    device?.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
  function screenDevice(){
    const screen=layer(1,1);
    let gl;
    try {
      gl=screen.getContext('webgl2',{alpha:false,antialias:false,depth:false,stencil:false,
        failIfMajorPerformanceCaveat:true});
      return gl?link(gl,screen):null;
    } catch(error) {
      if(gl)release({gl});
      console.warn('Using the software horizon',error);
      return null;
    }
  }
  function link(gl,screen){
    // Start both links while the worker is integrating the ray table.
    const parallel=gl.getExtension('KHR_parallel_shader_compile');
    const scene=program(gl,render,['route','exits','field','stars','viewport','eye','sound','part']);
    const post=program(gl,finish,['picture','span']);
    gl.flush();
    const start=performance.now();
    const waiting=()=>parallel&&performance.now()-start<1800&&
      (!gl.getProgramParameter(scene.p,parallel.COMPLETION_STATUS_KHR)||
       !gl.getProgramParameter(post.p,parallel.COMPLETION_STATUS_KHR));
    return {gl,screen,scene,post,waiting};
  }
  function gpu(data,{gl,screen,scene,post}){
    bindProgram(gl,scene);
    bindProgram(gl,post);
    gl.disable(gl.DITHER);
    gl.useProgram(scene.p);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);
    function texture(i,mip=false,wrap=false) {
      const t=gl.createTexture();
      gl.activeTexture(gl.TEXTURE0+i);
      gl.bindTexture(gl.TEXTURE_2D,t);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,wrap?gl.REPEAT:gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,wrap?gl.REPEAT:gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,mip?gl.LINEAR_MIPMAP_LINEAR:gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      return t;
    }
    texture(0);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RG8,COLS,ROWS,0,gl.RG,gl.UNSIGNED_BYTE,data.table);
    gl.uniform1i(scene.route,0);
    texture(1);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,COLS,1,0,gl.RGBA,gl.UNSIGNED_BYTE,data.sky);
    gl.uniform1i(scene.exits,1);
    texture(2,true,true);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,512,512,0,gl.RGBA,gl.UNSIGNED_BYTE,data.grain||grain());
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.uniform1i(scene.field,2);
    texture(3,true,true);
    const sphere=data.sphere||heavens();
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,sphere);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.uniform1i(scene.stars,3);
    if(!data.sphere)sphere.width=sphere.height=1;
    data.grain=data.sphere=null;
    const fb=gl.createFramebuffer(),color=texture(4,true);
    gl.useProgram(post.p);
    gl.uniform1i(post.picture,4);
    return {
      draw(c,f){
        if(gl.isContextLost())return false;
        const {w,h,t,scale,cx,cy,roll,tilt,tracks}=f;
        const dpi=Math.min(f.dpr,Math.sqrt(1760000/(w*h)),4096/Math.max(w,h));
        const width=Math.max(2,Math.round(w*dpi)),height=Math.max(2,Math.round(h*dpi));
        gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
        if(screen.width!==width||screen.height!==height){
          screen.width=width;screen.height=height;
          gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,width,height,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
          gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,color,0);
          if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Missing horizon colour buffer');
          gl.viewport(0,0,width,height);
        }
        gl.useProgram(scene.p);
        gl.uniform4f(scene.viewport,w,h,cx,h-cy);
        gl.uniform4f(scene.eye,scale,roll,t,tilt);
        gl.uniform4f(scene.sound,f.warm,f.cold,f.x,f.y);
        gl.uniform4fv(scene.part,tracks);
        gl.drawArrays(gl.TRIANGLES,0,3);
        gl.bindFramebuffer(gl.FRAMEBUFFER,null);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.useProgram(post.p);
        gl.uniform1f(post.span,Math.log2(scale*dpi));
        gl.drawArrays(gl.TRIANGLES,0,3);
        c.drawImage(screen,0,0,w,h);
        return true;
      },
      dispose(){gl.getExtension('WEBGL_lose_context')?.loseContext();}
    };
  }

  // A software renderer follows the same ray table. A pair of symmetric
  // pixels shares one ray and two different Doppler factors. Work in a
  // camera-aligned rectangle around the disc so an ultrawide display
  // doesn't multiply the cost. The outer star field extends beyond it.
  function fallback(data) {
    const rng=random(0x5ca7ed);
    const bg=layer(1440,1440),g=bg.getContext('2d',{alpha:false});
    const sky=g.createRadialGradient(720,720,130,720,720,690);
    sky.addColorStop(0,'#000105');
    sky.addColorStop(.33,'#17132c');
    sky.addColorStop(.7,'#060915');
    sky.addColorStop(1,'#04050b');
    g.fillStyle=sky;g.fillRect(0,0,1440,1440);
    for(let i=0;i<13800;i++){
      const d=(.97+Math.sqrt(rng())*4.74)*139;
      const theta=rng()*TAU,s=rng();
      const magnify=1+3.6/(.17+Math.abs(d-417));
      const size=.6+s*s*1.14;
      const k=rng();
      g.fillStyle=k<.7?'#dce4ff':k<.8?'#fbcea7':'#98bdff';
      g.globalAlpha=(.03+.86*s**4)*clamp((d-146)*.012);
      g.save();
      g.translate(720+d*Math.cos(theta),720+d*Math.sin(theta));
      g.rotate(theta);
      g.fillRect(-size*.37,-size*magnify*.5,size*.66,size*magnify);
      if(s>.996){
        g.globalAlpha=.13;
        g.fillRect(-size*2,-.55,size*4,1.1);g.fillRect(-.55,-size*4,1.1,size*8);
      }
      g.restore();
    }
    const N=2048,I=3072,limit=1170;
    const table=new Float32Array(COLS*ROWS);
    for(let i=0;i<table.length;i++)table[i]=(data.table[2*i]+data.table[2*i+1]/255)*I/255;
    const phi=new Int32Array(N+1),weight=new Float32Array(N+1);
    const cs=new Float32Array(N+1),sn=new Float32Array(N+1);
    const theta=new Int32Array(N+1);
    for(let i=0;i<=N;i++){const a=(i/N-.5)*Math.PI;cs[i]=Math.cos(a);sn[i]=Math.sin(a);}
    // A tile of plasma, indexed by inverse radius and azimuth. Its rows
    // are advected at independent angular velocities.
    const texture=new Float32Array(limit*512);
    const drift=new Int32Array(limit),heat=new Float32Array(limit),wave=new Float32Array(limit);
    const color=new Float32Array(limit*6),shade=new Float32Array(limit);
    const palette=new Uint8ClampedArray(3072);
    for(let i=0;i<palette.length;i++)palette[i]=255*(1-Math.exp(-i*.00245))**.998;
    let fleck=0,wake=0;
    for(let j=76;j<limit;j++){
      const r=I/j;
      const fog=clamp((15-r)*.15)*clamp((r-2.67)*1.98);
      const core=clamp(3/r);
      const rim=Math.exp(-Math.abs(r-3.18)*7);
      const edge=clamp((j-305)*.00136);
      const ca=261*Math.log(r);
      fleck=.84*fleck+.16*rng();
      wake=.946*wake+.054*rng();
      heat[j]=fog*(.007+.75*core**2.57)+rim*.68;
      shade[j]=clamp(.24+heat[j]*2.7)*fog;
      const at=j*6;
      color[at]=.19+.24*edge; color[at+1]=.225+.49*edge;color[at+2]=.8+.38*edge;
      color[at+3]=.94; color[at+4]=.165+.33*edge; color[at+5]=.042+.12*edge;
      let fuzz=.5;
      const band=.67+fleck*.82+(wake-.5)*1.83+(rng()-.5)*.49;
      for(let i=0;i<512;i++){
        const angle=i*TAU/512;
        const swirl=.63*Math.sin(angle*3+ca*.029)+.34*Math.sin(angle*7+ca*.017)+.23*Math.sin(angle+ca*.22);
        const u=.13*ca+swirl;
        fuzz=.92*fuzz+.08*rng();
        const flow=.18*Math.sin(u)+.14*Math.sin(u*2.7+swirl)+.145*Math.sin(u*4.37+angle*5)
                  +.22*Math.sin(u*.39+angle*2)+.066*Math.cos(angle*13+2*swirl+ca)+.93*(fuzz-.5);
        texture[j*512+i]=Math.max(.05,band*.726+1.23*flow+(rng()-.5)*.145);
      }
    }
    const plate=layer(1,1),p=plate.getContext('2d',{alpha:false});
    const glass=layer(1,1),cg=glass.getContext('2d',{alpha:false});
    const wide=layer(1,1),cw=wide.getContext('2d',{alpha:false});
    let resolution=0,grid,field,angles,radial,halves,mid,reach;
    function project(k){
      if(k===resolution)return;
      resolution=k;
      mid=Math.ceil(k*5.25);
      reach=Math.ceil(k*3.1);
      const w=2*mid,h=2*reach;
      plate.width=w;plate.height=h;
      glass.width=Math.round(w/6);glass.height=Math.round(h/6);
      wide.width=Math.round(w/19);wide.height=Math.round(h/19);
      field=p.createImageData(w,h);
      grid=new Uint16Array(mid*h);angles=new Uint16Array(grid.length);
      radial=new Float32Array(grid.length);halves=new Float32Array(grid.length);
      for(let y=0,index=0;y<h;y++){
        const dy=(reach-y-.5)/k;
        for(let x=0;x<mid;x++,index++){
          const dx=(x+.5)/k,d=Math.sqrt(dx*dx+dy*dy);
          const s=d-1;
          const slot=256*(1+Math.sign(s)*Math.sqrt(Math.abs(s)));
          angles[index]=Math.round((Math.atan2(dy,dx)/Math.PI+.5)*N);
          grid[index]=slot;
          halves[index]=slot-(slot|0);
          radial[index]=d;
        }
      }
      for(let i=3;i<field.data.length;i+=4)field.data[i]=255;
    }
    function map(index,f,row,weight){
      const offset=row+index;
      const a=table[offset]+(table[offset+1]-table[offset])*f;
      const b=table[offset+COLS]+(table[offset+COLS+1]-table[offset+COLS])*f;
      return (a+(b-a)*weight+.5)|0;
    }
    function paint(out,k,r,angle,dx,dir,order){
      if(r<=181||r>=1148)return;
      const l=dir*Math.sqrt(r*(3/I))*dx;
      const scale=1+.37*l;
      const u=(angle-drift[r])&511;
      const flow=texture[r*512+u];
      const flash=wave[r];
      const value=order*(heat[r]*flow+flash)/(scale*scale);
      const tone=value*781;
      const ke=clamp(.48-l*.966);
      const a=ke*ke*(3-2*ke);
      const c=r*6;
      const damping=1-shade[r];
      const white=clamp(value*.19)*.49;
      const power=tone*(1-white);
      const light=tone*white;
      const red=light+power*(color[c]*a+color[c+3]*(1-a));
      const green=light+power*(color[c+1]*a+color[c+4]*(1-a));
      const blue=light+power*(color[c+2]*a+color[c+5]*(1-a));
      out[k]=out[k]*damping+palette[Math.min(red|0,3071)];
      out[k+1]=out[k+1]*damping+palette[Math.min(green|0,3071)];
      out[k+2]=out[k+2]*damping+palette[Math.min(blue|0,3071)];
    }
    return {
      draw(c,f) {
        const {t,tilt,roll,scale,cx,cy,w,h,tracks}=f;
        const si=Math.cos(tilt),ci=Math.sin(tilt);
        project(f.fixed?138:w>750?70:60);
        for(let j=0;j<=N;j++){
          const s=Math.atan2(ci,-si*sn[j])*160/Math.PI;
          phi[j]=(s|0)*COLS;weight[j]=s-(s|0);
          theta[j]=Math.round(Math.atan2(sn[j],cs[j]*ci)*512/TAU);
        }
        const allRows=COLS*160;
        for(let j=181;j<1148;j++){
          const r=I/j;
          drift[j]=Math.round(t*1.36*(3/r)**1.5*512/TAU);
          let power=0;
          for(let i=0;i<32;i+=4){
            const strength=tracks[i];
            if(strength) {
              const d=r-3.085-i*.1485-tracks[i+1]*.85;
              power+=.68*strength/(1+85*d*d);
            }
          }
          wave[j]=power;
        }
        const out=field.data;
        new Uint32Array(out.buffer).fill(0xff000000);
        const factor=resolution/scale;
        const halfW=(Math.abs(Math.cos(roll))*w+Math.abs(Math.sin(roll))*h)*.5;
        const halfH=(Math.abs(Math.sin(roll))*w+Math.abs(Math.cos(roll))*h)*.5;
        const margin=Math.abs(cx-w*.5)+Math.abs(cy-h*.5);
        const count=Math.min(mid,Math.ceil((halfW+margin)*factor+5));
        const start=Math.max(0,reach-Math.ceil((halfH+margin)*factor+5));
        for(let y=start;y<2*reach-start;y++){
          const i=y*mid;
          let right=4*(i*2+mid),left=right-4;
          for(let j=i;j<i+count;j++,right+=4,left-=4){
            const rad=radial[j];
            if(rad<.145)continue;
            const key=angles[j],slot=grid[j],dx=cs[key];
            const row=phi[key],k=weight[key],a=theta[key],half=halves[j];
            if(rad>.89&&rad<2.1){
              const back=map(slot,half,row+allRows,k);
              paint(out,right,back,a+256,dx,-1,.78);
              paint(out,left,back,-a,dx,1,.78);
            }
            const r=map(slot,half,row,k);
            paint(out,right,r,a,dx,1,1);
            paint(out,left,r,256-a,dx,-1,1);
          }
        }
        p.putImageData(field,0,0);
        c.save();
        c.fillStyle='#03050b';c.fillRect(0,0,w,h);
        c.translate(cx,cy);
        c.save();
        c.rotate(-roll*.65+.009*t);
        const size=scale*1440/139;
        c.drawImage(bg,-size/2,-size/2,size,size);
        c.restore();
        c.rotate(-roll);
        c.fillStyle='#010106';c.beginPath();c.arc(0,0,scale*1.015,0,TAU);c.fill();
        const g=c.createLinearGradient(-scale,0,scale,0);
        g.addColorStop(0,'#95ceff');g.addColorStop(.5,'#fffada');g.addColorStop(1,'#ffa258');
        c.globalAlpha=.74;c.strokeStyle=g;c.lineWidth=Math.max(.75,scale*.005);
        c.beginPath();c.arc(0,0,scale,0,TAU);c.stroke();
        c.globalAlpha=1;
        const tileW=mid/factor,tileH=reach/factor;
        c.globalCompositeOperation='lighter';
        cg.drawImage(plate,0,0,glass.width,glass.height);
        cw.drawImage(glass,0,0,wide.width,wide.height);
        p.globalCompositeOperation='lighter';
        p.globalAlpha=.199;
        p.drawImage(glass,0,0,plate.width,plate.height);
        p.globalAlpha=.226;
        p.drawImage(wide,0,0,plate.width,plate.height);
        c.drawImage(plate,-tileW,-tileH,tileW*2,tileH*2);
        c.restore();
      },
      dispose(){ for(const c of [plate,glass,wide,bg]) c.width=c.height=1; }
    };
  }


  // Invert the same optical table once for a set of rings. In the 2D
  // player we project their boundaries, instead of tracing a separate
  // light path for every pixel of every film frame.
  const bands=128;
  const radius=i=>2.79+13.22*(i/bands)**2.12;
  function paths(data) {
    const u=data.table;
    const ring=new Float32Array((bands+1)*ROWS);
    for(let i=0;i<=bands;i++){
      const target=65025/radius(i);
      for(let j=1;j<ROWS;j++){
        let lo=0,hi=COLS-1;
        const row=2*j*COLS;
        while(hi-lo>1){
          const m=lo+hi>>1,k=row+m*2;
          if(u[k]*255+u[k+1]>target)lo=m;
          else hi=m;
        }
        const index=row+lo*2;
        const v=u[index]*255+u[index+1],w=u[index+2]*255+u[index+3];
        const s=(lo+clamp((v-target)/(v-w||1)))/256-1;
        ring[i*ROWS+j]=1+s*Math.abs(s);
      }
    }
    return ring;
  }
  function ribbons(data) {
    const map=data.curves||paths(data);
    const rng=random(0xec1eb);
    const bg=layer(1136,1136);
    const sky=bg.getContext('2d',{alpha:false});
    const space=sky.createRadialGradient(568,568,57,568,568,557);
    space.addColorStop(0,'#000002');space.addColorStop(.31,'#151326');
    space.addColorStop(.7,'#060815');space.addColorStop(1,'#03050b');
    sky.fillStyle=space;sky.fillRect(0,0,1136,1136);
    for(let i=0;i<6100;i++){
      const angle=rng()*TAU,d=108+Math.sqrt(rng())*546;
      const light=rng(),k=.56+light*light*1.05;
      sky.fillStyle=i%4?'#d2daff':'#ffb078';
      sky.globalAlpha=.036+.76*light**5;
      const x=568+d*Math.cos(angle),y=568+d*Math.sin(angle);
      sky.fillRect(x,y,k,k);
      if(light>.99){sky.globalAlpha=.18;sky.fillRect(x-2,y+.5,6,1);sky.fillRect(x+.5,y-2,1,6);}
    }
    const plate=layer(1,1),p=plate.getContext('2d',{alpha:false});
    const bloom=layer(58,36),l=bloom.getContext('2d');
    const material=[];
    let streak=0;
    for(let i=1;i<=bands;i++) {
      const r=radius(i);
      const inner=clamp((r-2.79)*4.25);
      const edge=clamp((15.5-r)*.25);
      const hot=Math.exp(-Math.abs(r-3.18)*7);
      streak=.86*streak+.14*rng();
      const flux=(.46+.47*streak+.55*rng())*edge*inner*((3/r)**2.1+.59*hot);
      const chase=1.36*(3/r)**1.5;
      material.push({r,flux,chase,phase:rng()*TAU,swirl:4.7*Math.log(r)+rng()*.52});
    }
    const N=96,rows=new Uint16Array(N),weights=new Float32Array(N);
    const cs=new Float32Array(N),sn=new Float32Array(N),azimuth=new Float32Array(N);
    for(let i=0;i<N;i++) {
      const u=i*TAU/N,theta=u-.35*Math.sin(2*u);
      cs[i]=Math.cos(theta);
      sn[i]=Math.sin(theta);
    }
    const xs=new Float32Array(N),ys=new Float32Array(N);
    const beam=p.createLinearGradient(-1.75,0,1.75,0);
    beam.addColorStop(0,'#628bff');beam.addColorStop(.21,'#8dc6ff');
    beam.addColorStop(.4,'#aca8fa');beam.addColorStop(.55,'#ffb886');
    beam.addColorStop(.78,'#f97429');beam.addColorStop(1,'#b1451f');
    function lap(f,order,end,step){
      const si=Math.cos(f.tilt),ci=Math.sin(f.tilt);
      const n=end+1;
      for(let j=0;j<N;j+=step){
        const arg=Math.atan2(ci,-si*sn[j])*160/Math.PI+order*160;
        rows[j]=arg;weights[j]=arg-rows[j];
        azimuth[j]=Math.atan2(sn[j],cs[j]*ci)+order*Math.PI;
      }
      const stride=order?6:(f.w<720||f.detail<.85?2:1);
      for(let i=0;i<n;i+=stride){
        const k=i*ROWS;
        const old=i>0;
        if(old){
          p.beginPath();
          p.moveTo(xs[0],ys[0]);
          for(let j=N-step;j>0;j-=step)p.lineTo(xs[j],ys[j]);
          p.lineTo(xs[0],ys[0]);
        }
        for(let j=0;j<N;j+=step){
          const at=rows[j]+k;
          const d=map[at]+weights[j]*(map[at+1]-map[at]);
          xs[j]=cs[j]*d;ys[j]=-sn[j]*d;
          if(old)p.lineTo(xs[j],ys[j]);
        }
        if(!old)continue;
        p.lineTo(xs[0],ys[0]);
        const {flux,r,chase,phase,swirl}=material[i-1];
        const twist=chase*f.t;
        const shape=1+.14*Math.sin(twist+phase)+.12*Math.sin(2.5*twist+swirl);
        let hit=0;
        for(let j=0;j<32;j+=4){
          if(!f.tracks[j])continue;
          const d=r-3.085-j*.1485-f.tracks[j+1]*.85;
          hit+=.75*f.tracks[j]/(1+80*d*d);
        }
        const intensity=clamp((flux*shape+hit)*(order?.65:1));
        p.globalAlpha=intensity;
        p.fillStyle=beam;
        p.fill();
        p.strokeStyle=beam;
        if(order||i%(2*stride)===0)continue;
        p.beginPath();
        let start=false;
        for(let j=0;j<N;j+=step){
          const a=azimuth[j]-twist;
          const u=Math.sin(3*a+swirl)+.55*Math.cos(8*a+phase);
          if(u<.28){start=false;continue;}
          if(!start)p.moveTo(xs[j],ys[j]);else p.lineTo(xs[j],ys[j]);
          start=true;
        }
        p.globalAlpha=clamp(intensity*.35);
        p.lineWidth=.014;
        p.stroke();
      }
    }
    return {
      draw(c,f) {
        const {cx,cy,w,h,scale,roll,t}=f;
        const raw=f.detail||1;
        const k=Math.round(Math.min(w<720?100:148,Math.min(w,h)*.198*(f.dpr||1))*Math.sqrt(raw));
        const size=Math.max(32,k);
        if(plate.width!==size*10){plate.width=size*10;plate.height=size*6;}
        p.setTransform(size,0,0,size,5*size,3*size);
        p.globalAlpha=1;
        p.globalCompositeOperation='source-over';
        p.fillStyle='#000';p.fillRect(-5,-3,10,6);
        p.globalCompositeOperation='lighter';
        lap(f,1,108,2);
        lap(f,0,bands,raw<.64?2:1);
        p.setTransform(1,0,0,1,0,0);
        l.drawImage(plate,0,0,bloom.width,bloom.height);
        p.globalAlpha=.22;
        p.drawImage(bloom,0,0,plate.width,plate.height);
        c.save();
        c.fillStyle='#03050b';c.fillRect(0,0,w,h);
        c.translate(cx,cy);
        c.save();
        c.rotate(-roll*.65+.009*t);
        c.drawImage(bg,-scale*5.25,-scale*5.25,scale*10.5,scale*10.5);
        c.restore();
        c.rotate(-roll);
        c.fillStyle='#010106';c.beginPath();c.arc(0,0,scale*1.013,0,TAU);c.fill();
        c.globalAlpha=.88;c.strokeStyle='#ffdeb8';c.lineWidth=Math.max(.75,scale*.005);
        c.beginPath();c.arc(0,0,scale,0,TAU);c.stroke();
        c.globalAlpha=1;
        c.globalCompositeOperation='lighter';
        c.drawImage(plate,-5*scale,-3*scale,10*scale,6*scale);
        c.restore();
      },
      dispose(){ for(const c of [plate,bloom,bg]) c.width=c.height=1; }
    };
  }


  let shared;
  const stamp=[1,1,1];
  class Horizon {
    static factory=lens;
    static staticSize=true;
    constructor(){
      this.tracks=new Float32Array(32);
    }
    get size() {return this.ready||shared?stamp:null;}
    bakeArgs(size) {
      if(this.device===undefined)this.device=screenDevice();
      return [...size,!!this.device];
    }
    build(w,h,dpr,webgl=true) {
      const data=this.ready=rays();
      if(webgl){
        data.grain=grain();
        const field=heavens();
        data.sphere=field.getContext('2d').getImageData(0,0,field.width,field.height);
      }else {
        data.curves=paths(data);
      }
    }
    tiles(transfer) {
      const data=this.ready;
      transfer.push(data.table.buffer,data.sky.buffer);
      if(data.grain)transfer.push(data.grain.buffer,data.sphere.data.buffer);
      if(data.curves)transfer.push(data.curves.buffer);
      return data;
    }
    install(data) {
      if(!shared)this.ready=data;
    }
    draw(c,f){
      if(!(f.w>0&&f.h>0))return;
      if(!this.dev){
        // A snapshot can arrive while the incoming camera is waiting
        // for its programs to link. Share that pending context as well.
        if(shared)release(this.device);
        this.dev=shared??={users:0,rays:this.ready||rays(),device:this.device};
        this.device=undefined;
        this.dev.users++;
        this.ready=null;
      }
      const dev=this.dev;
      const frame=state(f,this.tracks);
      try {
        if(dev.gpu===undefined){
          if(dev.device===undefined)dev.device=screenDevice();
          if(f.entering&&!f.fixed&&dev.device?.waiting())return false;
          dev.gpu=dev.device?gpu(dev.rays,dev.device):null;
          dev.device=undefined;
        }
        if(dev.gpu?.draw(c,frame))return;
      } catch(error) {
        console.warn('Using the software horizon',error);
        release(dev.device);
        dev.device=undefined;
        dev.rays.grain=dev.rays.sphere=null;
        dev.gpu?.dispose();
        dev.gpu=null;
      }
      if(!f.fixed&&!f.precise) {
        dev.light??=ribbons(dev.rays);
        dev.light.draw(c,frame);
        return;
      }
      dev.cpu??=fallback(dev.rays);
      dev.cpu.draw(c,frame);
    }
    dispose(){
      this.ready=null;
      release(this.device);
      this.device=undefined;
      if(!this.dev)return;
      if(!--this.dev.users) {
        release(this.dev.device);
        this.dev.gpu?.dispose();
        this.dev.cpu?.dispose();
        this.dev.light?.dispose();
        shared=undefined;
      }
      this.dev=undefined;
    }
  }
  root.OrbitaHorizon=Horizon;
  return Horizon;
})(globalThis);
