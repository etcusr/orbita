/* One small draw call for all the live planets. The same source map also
   carries the keyboard icons and a prelit fallback for software browsers.
   The high-resolution renderer is independent of these caches. */
(function(root){
  'use strict';
  const tile=160, tau=2*Math.PI;
  // Let the browser use its asynchronous image decoder before retaining
  // a resident surface for reuse across visits.
  async function texture(src){
    const img=new Image();
    img.decoding='async';
    const loaded=new Promise(resolve=>{
      img.onload=()=>resolve(img);
      img.onerror=()=>resolve(null);
    });
    img.src=src;
    if(root.createImageBitmap&&img.decode){
      try {
        await img.decode();
        return await root.createImageBitmap(img);
      } catch { /* Older engines can still draw the image. */ }
    }
    return loaded;
  }
  // An absent sheet is still loading. Only a failed load uses the full
  // software renderer on small displays.
  let image;
  const ready=texture('/* miniature materials */').then(sheet=>{
    image=sheet;
    return !!image;
  });
  const shader=`#version 300 es
    precision highp float;
    uniform sampler2D maps;
    uniform vec4 axes[8];
    uniform vec3 sunlight[8];
    uniform vec3 air[8];
    out vec4 paint;
    const float tau=6.28318530718;
    float sq(float x){return x*x;}
    float material(float r){
      float a=mix(.22,.94,smoothstep(1.34,1.38,r));
      a=mix(a,.018,smoothstep(1.75,1.79,r));
      a=mix(a,.73,smoothstep(1.83,1.87,r));
      a=mix(a,.14,smoothstep(2.08,2.12,r));
      return a*(.87+.13*sin(r*93.)+.095*cos(r*48.))*
          smoothstep(1.14,1.18,r)*(1.-smoothstep(2.17,2.21,r));
    }
    void main(){
      vec2 uv=vec2(gl_FragCoord.x,${tile*2}.-gl_FragCoord.y)/${tile}.;
      int kind=int(uv.x)+4*int(uv.y);
      bool rings=kind==4;
      vec2 point=(fract(uv)*2.-1.)*(rings?2.24:1.415);
      vec4 shape=axes[kind];
      vec3 sun=sunlight[kind];
      float radius=length(point);
      if(radius>1.41&&!rings){paint=vec4(0);return;}
      mat2 rot=mat2(shape.z,-shape.w,shape.w,shape.z);
      vec2 p=rot*point;
      float s=shape.x,c=sqrt(1.-s*s);
      float depth=.36+sun.y*.20;
      vec3 light=vec3(rot*sun.xy*sqrt(1.-depth*depth),depth);
      float north=c*light.y-s*depth;
      float d=length(point-sun.xy*.12);
      float haze=shape.y;
      float rim=1.-smoothstep(.88,1.28,d);
      float coverage=.55*rim*rim*rim*(.15+haze*.85);
      paint=vec4(air[kind]*coverage,coverage);
      if(radius<1.025){
        float z=sqrt(max(0.,1.-radius*radius));
        float ny=c*p.y-s*z;
        float nz=s*p.y+c*z;
        float lon=fract(.5+atan(p.x,nz)/tau+sun.z);
        float lat=clamp(.5+2.*asin(clamp(ny,-1.,1.))/tau,0.,1.);
        vec2 st=(floor(uv)+vec2(.002+.996*lon,.004+.992*lat))*vec2(.25,.5);
        vec3 base=textureLod(maps,st,0.).rgb;
        float incidence=dot(vec3(p,z),light);
        float day=smoothstep(-.21,.18,incidence);
        if(rings&&north*ny<0.&&abs(north)>.003){
          float t=-ny/north;
          float shadow=material(sqrt(max(0.,1.+t*(2.*incidence+t))));
          day*=1.-.84*shadow*smoothstep(.008,.135,abs(north));
        }
        float direct=.09+.03*z+sqrt(max(.009,.074+incidence))*.915*day;
        float dusk=(13.+haze*(46.+120.*day))*sq(1.-z)*(1.-z)+21.*haze*day*(1.-z);
        vec3 color=base*direct+(.00392157*dusk)*vec3(.69,.90,1.)+vec3(0.,.008,.031);
        if(kind==2||kind==3){
          float glint=pow(clamp((incidence+z)*inversesqrt(2.+2.*depth),0.,1.),16.);
          color+=(.063*glint+.275*sq(sq(glint)))*(1.-.76*base.r)*vec3(1.,.97,.89);
        }
        float alpha=1.-smoothstep(.984,1.016,radius);
        paint=mix(paint,vec4(color,1.),alpha);
      }
      if(rings&&(p.y>=0.||radius>.98)){
        float z=p.y/s*c;
        float r2=dot(p,p)+z*z;
        float band=sqrt(r2);
        float a=material(band);
        if(p.y<0.)a*=smoothstep(.98,1.02,radius);
        float dotSun=min(0.,dot(vec3(p,z),light));
        float lit=smoothstep(.86,1.2,r2-sq(dotSun));
        float ice=(.68+.36*a)*(.11+(.71+.295*sqrt(abs(north)))*lit);
        float tint=.91+.08*cos((band-1.55)*11.)+.13*smoothstep(1.86,2.08,band);
        vec3 color=vec3(1.,.635+.267*tint,.777*tint)*ice;
        paint=mix(paint,vec4(color,1.),clamp(a,0.,1.));
      }
    }`;
  function renderer(bodies) {
    const canvas=document.createElement('canvas');
    canvas.width=tile*4;canvas.height=tile*2;
    const gl=canvas.getContext('webgl2',{alpha:true,antialias:false,depth:false,
      stencil:false,premultipliedAlpha:true,preserveDrawingBuffer:true,failIfMajorPerformanceCaveat:true});
    if(!gl)return null;
    const info=gl.getExtension('WEBGL_debug_renderer_info');
    if(info&&/swiftshader|llvmpipe|software renderer/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL))) {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return null;
    }
    const parallel=gl.getExtension('KHR_parallel_shader_compile');
    const p=gl.createProgram();
    function attach(type,code){
      const s=gl.createShader(type);
      gl.shaderSource(s,code);
      gl.compileShader(s);
      gl.attachShader(p,s);
      gl.deleteShader(s);
    }
    attach(gl.VERTEX_SHADER,`#version 300 es
      void main(){
        gl_Position=vec4(vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.,0.,1.);
      }`);
    attach(gl.FRAGMENT_SHADER,shader);
    gl.linkProgram(p);
    const tex=gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D,tex);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.flush();
    const until=performance.now()+1400;
    let location=null,scheduled=false;
    return (lights,refresh)=>{
      if(gl.isContextLost())return null;
      if(!location){
        if(parallel&&!gl.getProgramParameter(p,parallel.COMPLETION_STATUS_KHR)&&performance.now()<until){
          if(refresh&&!scheduled){scheduled=true;requestAnimationFrame(()=>{scheduled=false;refresh();});}
          return null;
        }
        if(!gl.getProgramParameter(p,gl.LINK_STATUS)){
          const log=gl.getAttachedShaders(p).map(s=>gl.getShaderInfoLog(s)).join(' ');
          gl.getExtension('WEBGL_lose_context')?.loseContext();
          throw Error('Miniatures: '+log);
        }
        // Only the first two rows contain globe maps. A canvas-to-GL
        // upload avoids a synchronous decode of the full sprite sheet.
        const maps=document.createElement('canvas');
        maps.width=1024;maps.height=256;
        maps.getContext('2d',{alpha:false}).drawImage(image,0,0);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,maps);
        maps.width=maps.height=1;
        gl.useProgram(p);
        gl.uniform4fv(gl.getUniformLocation(p,'axes[0]'),bodies.flatMap(b=>
          [b.s,b.haze,Math.cos(b.tilt),Math.sin(b.tilt)]));
        gl.uniform3fv(gl.getUniformLocation(p,'air[0]'),bodies.flatMap(b=>
          [1,3,5].map(i=>parseInt(b.accent.slice(i,i+2),16)/255)));
        location=gl.getUniformLocation(p,'sunlight[0]');
      }
      if(!lights)return null;
      gl.uniform3fv(location,lights);
      gl.drawArrays(gl.TRIANGLES,0,3);
      return canvas;
    };
  }

  let gpu,copy,bodies;
  // Start compiling first. A later preparation frame can upload the map
  // without drawing planets or requesting a repaint of the current scene.
  function warm(){
    if(!bodies)return;
    try {
      if(gpu===undefined)gpu=renderer(bodies);
      else if(gpu&&image)gpu(null);
    } catch (error){gpu=null;console.warn('Using the miniature sheet',error);}
  }
  const lights=new Float32Array(24);
  const close=()=>root.matchMedia?.('(pointer:coarse)').matches||root.innerWidth<=830;
  function active(s,tier=s.tier) {
    return !s.actions.renderSize&&s.quality?.mode!=='detail'&&(tier>0||close())
      &&image!==null;
  }
  function stamp(c,id,angle,x,y,r) {
    const q=(angle/tau+1)*10,i=Math.floor(q),next=(i+1)%10;
    const scale=r/(id===4?22:34),amount=q-i;
    const width=100*scale,h=96*scale;
    // The two exposures are added in premultiplied space over clear pixels.
    c.globalAlpha=1-amount;
    c.drawImage(image,2+(i%10)*102,768+96*id,100,96,x-width/2,y-h/2,width,h);
    c.globalAlpha=amount;
    c.drawImage(image,2+next*102,768+96*id,100,96,x-width/2,y-h/2,width,h);
  }
  const span=id=>id===4?2.24:1.415;
  function paint(c,id,x,y,r) {
    if(!copy)return;
    const k=span(id)*r;
    c.drawImage(copy.canvas,(id%4)*tile,(id>>2)*tile,tile,tile,x-k,y-k,k*2,k*2);
  }
  function frame(s,positions,time) {
    if(!image){
      if(!s.waitMaps)s.waitMaps=ready.then(s.actions.invalidate);
      return;
    }
    if(!copy){
      const canvas=document.createElement('canvas');
      canvas.width=4*tile;canvas.height=2*tile;
      copy=canvas.getContext('2d');
    }
    for(const {p:{id},x,y} of positions){
      const dx=s.cx-x,dy=s.cy-y,d=Math.hypot(dx,dy)||1;
      lights[id*3]=dx/d;lights[id*3+1]=dy/d;
      lights[id*3+2]=(time/bodies[id].period)%1;
    }
    try{
      if(gpu===undefined)warm();
      const canvas=gpu?.(lights,s.actions.invalidate);
      if(canvas){
        copy.globalCompositeOperation='copy';
        copy.drawImage(canvas,0,0);
        return;
      }
    }catch(error){gpu=null;console.warn('Using the miniature sheet',error);}
    copy.clearRect(0,0,tile*4,tile*2);
    copy.globalCompositeOperation='lighter';
    for (const {p:{id}} of positions) {
      const angle=Math.atan2(lights[id*3+1],lights[id*3]);
      stamp(copy,id,angle,tile*(id%4+.5),tile*((id>>2)+.5),tile*.5/span(id));
    }
    copy.globalAlpha=1;
  }
  const badges=new WeakMap();
  function icon(c,id,x,y,r) {
    const scale=r/(id===4?24:29);
    const draw=ok=>{
      if(badges.get(c)!==draw)return;
      badges.delete(c);
      if(ok)c.drawImage(image,id*128,256,128,80,x-64*scale,y-40*scale,128*scale,80*scale);
      else PlanetArt.draw(c,id,x,y,r,-.72,-.69,0);
    };
    badges.set(c,draw);
    if(image!==undefined)draw(!!image);
    else ready.then(draw);
  }
  function rock(c,x,y,r,lx,ly,lz,alpha,seed,time) {
    if(!image)return;
    const side=lz<-.2,type=(seed%6+6)%6;
    const small=r<8,d=small?24:96;
    const sx=440+96*type+(small?32:0),sy=528+(side?120:0)+(small?96:0);
    c.save();
    c.globalAlpha*=Math.min(1,alpha);
    c.translate(x,y);
    c.rotate(Math.atan2(-ly,-lx)+.27*Math.sin(time*.51+seed*3.1));
    if((seed&4)!==0)c.scale(1,-1);
    c.scale(.965+.07*Math.sin(time*.87+seed),1);
    c.drawImage(image,sx,sy,d,d,-r,-r,2*r,2*r);
    c.restore();
  }
  root.OrbitaMiniatures={active,ready,texture,get image(){return image;},frame,paint,icon,rock,close,warm,
    register:entries=>{bodies=entries;}};
})(window);
