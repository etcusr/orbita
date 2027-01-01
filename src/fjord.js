/* A glacial valley in moonlight. The four transparent plates share a waterline.
   The function is also the constructor passed to the scenery worker. */
function OrbitaFjord(w,h,accelerate) {
  'use strict';
  const {min,max,abs,round,sqrt,floor,sin,cos,exp,ceil,PI}=Math;
  const sat=a=>a<0?0:a>1?1:a;
  const mix=(a,b,t)=>a+(b-a)*t;
  const ease=a=>a*a*(3-2*a);
  const ramp=(a,b,x)=>ease(sat((x-a)/(b-a)));
  const seed=n=>()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);
  w=max(1,round(w));h=max(1,round(h));
  const wide=w/h, ridgeScale=.695+.305*ramp(.4,1.6,wide);
  const water=max(1,round(.42*h));
  function plate(x,y) {
    const c=typeof document==='undefined'?new OffscreenCanvas(1,1):document.createElement('canvas');
    c.width=max(1,round(x));c.height=max(1,round(y));
    return c;
  }
  const arr=new Float32Array(65536),init=seed(81339);
  for(let i=0;i<arr.length;i++)arr[i]=init()*2-1;
  function noise(x,z) {
    const i=floor(x),j=floor(z),n=(i+179*j)&65535;
    x-=i;z-=j;
    const s=x*x*(3-2*x),t=z*z*(3-2*z);
    const a=arr[n],b=arr[(n+179)&65535];
    const c=a+s*(arr[(n+1)&65535]-a);
    return c+t*(b+s*(arr[(n+180)&65535]-b)-c);
  }
  // Bake just the two relief maps in the terrain worker. CPU shading keeps
  // the occlusion order of the snow, shoreline, houses and trees intact.
  function relief() {
    if(typeof document!=='undefined'||typeof OffscreenCanvas!=='function')return;
    if(!new Uint8Array(new Uint16Array([1]).buffer)[0])return;
    let gl,p,buffer;
    const textures=[],shaders=[];
    function dispose(){
      if(!gl||gl.isContextLost())return;
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
      gl.useProgram(null);
      if(buffer)gl.deleteFramebuffer(buffer);
      for(const tex of textures)gl.deleteTexture(tex);
      if(p)gl.deleteProgram(p);
      for(const shader of shaders)gl.deleteShader(shader);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
    try{
      gl=new OffscreenCanvas(1,1).getContext('webgl2',{alpha:false,antialias:false,
        depth:false,stencil:false,failIfMajorPerformanceCaveat:true});
      if(!gl)return;
      const ext=gl.getExtension('WEBGL_debug_renderer_info');
      if(ext&&/swiftshader|llvmpipe/i.test(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL))){
        dispose();return;
      }
      p=gl.createProgram();
      function compile(type,src) {
        const shader=gl.createShader(type);
        shaders.push(shader);
        gl.shaderSource(shader,src);gl.compileShader(shader);
        gl.attachShader(p,shader);
      }
      compile(gl.VERTEX_SHADER,`#version 300 es
        void main(){
          gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);
        }`);
      compile(gl.FRAGMENT_SHADER,`#version 300 es
        precision highp float;
        precision highp int;
        precision highp sampler2D;
        uniform sampler2D lattice,curve;
        uniform vec4 world,params;
        out vec4 result;
        float sampleAt(int k){return texelFetch(lattice,ivec2(k&255,(k>>8)&255),0).r;}
        float ease(float x){return x*x*(3.-2.*x);}
        float field(float x,float z){
          int n=int(floor(x))+179*int(floor(z));
          float s=ease(fract(x)),t=ease(fract(z));
          return mix(mix(sampleAt(n),sampleAt(n+1),s),mix(sampleAt(n+179),sampleAt(n+180),s),t);
        }
        vec4 row(int i){return texelFetch(curve,ivec2(i,0),0);}
        float ridge(vec2 ij){
          float t=ij.y/params.y,z=t*(params.w>0.?1.:1.04),taper=(1.-t)*(1.-.26*t);
          float rib=(1.-t)*(.26+1.57*smoothstep(0.,.29,t));
          vec4 data=row(int(ij.x));
          float u=ij.x/world.x-.2,x=(u+t*data.y)*params.x,off=params.z;
          float arc=field(7.*x,2.1*z+off+1.)*.022+field(21.*x,5.*z+off)*.009;
          float s=x+.61*arc+.0027*field(64.*x,12.*z+off+4.);
          float q=clamp(ij.x+(data.y+arc)*t*world.x,0.,world.z+.999);
          int k=int(floor(q));
          float y=mix(row(k).x,row(k+1).x,fract(q));
          float block=(.40-abs(field(s*18.+off,z*2.7+off)))*.064+
            (.39-abs(field(s*39.+off,z*5.7+off+11.)))*.033+
            (.335-abs(field(s*89.,z*12.+off+8.)))*.014+
            field(s*185.+off,z*17.+off)*.0042+field(s*386.,z*39.+off)*.002+
            field(s*739.,z*111.+off)*.00087;
          float level=y*taper+data.z*rib*block+data.w*t*(1.-t)*2.1;
          return clamp(level,0.,.346)*world.y;
        }
        float granite(vec2 ij){
          float t=(ij.x-1.)/params.x,v=(ij.y-1.-world.w)/params.x,area=params.z;
          float s=t+v*.28+.011*field(t*29.,v*18.)+.002*field(t*111.,v*98.+area);
          float z=v-.24*t+.009*field(t*15.,34.*v+area)+.0018*field(t*131.,v*69.);
          float fault=abs(field(s*13.,z*8.+area)),shards=abs(field(s*27.,z*30.+2.));
          float cracks=abs(field(s*85.,z*46.+area)),veins=field(134.*s,233.*z);
          float stripe=field(48.*s,119.*z+area),blade=abs(field(s*219.,z*92.));
          float relief=.042*fault+.021*shards+.0072*cracks+.0022*blade+
            .004*smoothstep(-.3,.32,stripe)+.0015*stripe+.0011*veins+.00061*field(s*527.,402.*z);
          return params.x*relief;
        }
        void main(){
          vec2 pos=gl_FragCoord.xy-.5;
          float z=params.y>0.?ridge(pos):granite(pos);
          // Transfer floating-point height through a core RGBA8 target
          // so older drivers need no float framebuffer extension.
          uint v=floatBitsToUint(z);
          result=vec4(uvec4(v,v>>8,v>>16,v>>24)&255u)/255.;
        }`);
      gl.linkProgram(p);
      buffer=gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER,buffer);
      gl.disable(gl.DITHER);
      for(let i=0;i<3;i++){
        const tex=gl.createTexture();
        textures.push(tex);
        gl.activeTexture(gl.TEXTURE0+i);
        gl.bindTexture(gl.TEXTURE_2D,tex);
        for(const tag of [gl.TEXTURE_MAG_FILTER,gl.TEXTURE_MIN_FILTER])gl.texParameteri(gl.TEXTURE_2D,tag,gl.NEAREST);
      }
      gl.activeTexture(gl.TEXTURE0);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.R32F,256,256,0,gl.RED,gl.FLOAT,arr);
      if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
      gl.useProgram(p);
      const loc=key=>gl.getUniformLocation(p,key);
      gl.uniform1i(loc('lattice'),0);
      gl.uniform1i(loc('curve'),1);
      const params=loc('params'),world=loc('world');
      function draw(width,height,out,values,profile){
        if(profile){
          gl.activeTexture(gl.TEXTURE1);
          gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA32F,width,1,0,gl.RGBA,gl.FLOAT,profile);
        }
        gl.activeTexture(gl.TEXTURE2);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,width,height,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
        gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,textures[2],0);
        gl.uniform4f(world,w,h,width-2,water);gl.uniform4fv(params,values);
        gl.viewport(0,0,width,height);
        gl.drawArrays(gl.TRIANGLES,0,3);
        gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(out.buffer,out.byteOffset,out.byteLength));
        if(gl.isContextLost()||gl.getError()!==gl.NO_ERROR)throw Error('Missing relief');
      }
      return {draw,dispose};
    } catch(error) {
      dispose();
      console.warn('Using 2D terrain',error);
    }
  }

  function profile(a,x) {
    let i=2;
    while(i<a.length-2&&x>a[i])i+=2;
    return mix(a[i-1],a[i+1],sat((x-a[i-2])/(a[i]-a[i-2])));
  }
  // The fjord opens between two overlapping mountain ranges. Their long
  // headwalls and glacial saddles act as watershed lines for the spurs below.
  const glacier=[
    -.28,.12,-.184,.224,-.096,.16,-.05,.215,.024,.165,.075,.194,.13,.275,
    .171,.205,.207,.244,.24,.21,.272,.219,.292,.191,.322,.24,.332,.216,.345,.231,
    .379,.15,.393,.171,.409,.158,.435,.17,.45,.13,.463,.127,.486,.075,
    .508,.052,.521,.061,.53,.055,.555,.096,.572,.148,.585,.129,.607,.178,
    .623,.169,.644,.226,.669,.19,.695,.238,.703,.211,.71,.216,.731,.167,.772,.21,
    .806,.176,.858,.215,.89,.181,.944,.244,1.01,.184,1.039,.232,1.112,.178,
    1.17,.239,1.28,.13
  ];
  const headlands=[
    -.28,.176,-.162,.24,-.086,.16,-.04,.205,.014,.243,.04,.21,.075,.238,
    .108,.204,.137,.277,.15,.261,.177,.305,.186,.325,.203,.316,.212,.274,
    .224,.23,.237,.241,.25,.237,.267,.194,.276,.145,.299,.162,.335,.087,.355,.099,
    .376,.054,.411,.025,.437,.012,.49,.0,.544,.001,.592,.018,.63,.061,
    .656,.057,.69,.072,.719,.145,.735,.147,.745,.13,.778,.147,.829,.248,.835,.231,
    .856,.246,.879,.264,.888,.282,.891,.276,.912,.259,.919,.269,.94,.228,
    .926,.188,.95,.222,.989,.174,1.04,.285,1.088,.188,1.17,.224,1.28,.146
  ];
  function range(near) {
    const image=plate(1.4*w,water),ctx=image.getContext('2d');
    const W=image.width,H=image.height;
    const points=near?headlands:glacier,off=near?18:93;
    const rnd=seed(998+off);
    const model=min(1.55,max(.61,wide**.68));
    const layers=max(36,round(min(near?252:201,h*(near?.254:.178))));
    const depth=layers/(h*(near?.27:.22));
    const shape=new Float32Array(W+2),drift=new Float32Array(W+2),lighten=new Float32Array(W+2);
    const area=new Float32Array(W+2),shelf=new Float32Array(W+2);
    for(let i=0;i<=W+1;i++) {
      const u=i/w-.2,x=u*model;
      lighten[i]=.925+.12*noise(6*x,23+off);
      const rough=noise(19*x,off)*.014+noise(44*x,off+4)*.009+
        noise(109*x,off)*.004+noise(261*x,off+1)*.0019+noise(596*x,off)*.00089;
      const base=profile(points,u+.006*noise(22*x,off+8)+.0023*noise(61*x,off+3));
      const f=ramp(.001,.08,base);
      shape[i]=min(.345,max(.0003,base+rough*f)*ridgeScale*(near?1:.87));
      area[i]=f;
      const center=near?mix(.176,.85,ramp(.441,.557,u)):u+.11*noise(6*x,off);
      drift[i]=f*(.36*(center-u)+noise(x*7,off+3)*.035);
      shelf[i]=.026*f*(.67+.34*noise(x*14,off+7)+.21*noise(x*34,off));
    }
    const heights=new Float32Array((W+2)*(layers+3));
    const pitch=W+2;
    if(gpu){
      const shapeMap=new Float32Array(pitch*4);
      for(let x=0;x<pitch;x++){
        shapeMap[x*4]=shape[x];shapeMap[x*4+1]=drift[x];
        shapeMap[x*4+2]=area[x];shapeMap[x*4+3]=shelf[x];
      }
      gpu.draw(pitch,layers+1,heights.subarray(pitch,pitch*(layers+2)),[model,layers,off,near?1:0],shapeMap);
    }else for(let j=0;j<=layers;j++) {
      const t=j/layers,z=t*(near?1:1.04),taper=(1-t)*(1-.26*t);
      const rib=(1-t)*(.26+1.57*ramp(0,.29,t));
      const base=(j+1)*pitch;
      for(let i=0;i<=W+1;i++) {
        const u=(i/w-.2);
        const x=(u+t*drift[i])*model;
        const arc=noise(7*x,2.1*z+off+1)*.022+noise(21*x,5*z+off)*.009;
        const s=x+.61*arc+.0027*noise(64*x,12*z+off+4);
        const q=min(W+.999,max(0,i+(drift[i]+arc)*t*w));
        const p=floor(q),y=mix(shape[p],shape[p+1],q-p);
        const block=(.40-abs(noise(s*18+off,z*2.7+off)))*.064+
          (.39-abs(noise(s*39+off,z*5.7+off+11)))*.033+
          (.335-abs(noise(s*89,z*12+off+8)))*.014+
          noise(s*185+off,z*17+off)*.0042+noise(s*386,z*39+off)*.002+
          noise(s*739,z*111+off)*.00087;
        const level=y*taper+area[i]*rib*block+shelf[i]*t*(1-t)*2.1;
        heights[base+i]=max(0,min(.346,level))*h;
      }
    }
    heights.copyWithin(0,pitch,2*pitch);
    // March from the shoreline to the crest. Normals and a running shadow map
    // pick out the snow on upward-facing rock and the dark lee of each peak.
    const raw=ctx.createImageData(W,H),pix=raw.data;
    const line=new Int32Array(W),top=new Float32Array(W);
    const prior=new Float32Array(W*3);
    const air=near?.022:.48;
    for(let j=layers;j>=0;j--) {
      let shade=0;
      const v=j/layers,b=(j+1)*pitch+1;
      for(let x=0;x<W;x++) {
        const k=b+x,a=heights[k];
        shade=max(a,shade-.61);
        top[x]=max(a,top[x]);
        const start=line[x];
        if(a<=start)continue;
        const dx=(heights[k+1]-heights[k-1])*.5;
        const dz=(heights[k-pitch]-heights[k+pitch])*(j>0?.5:1)*depth;
        const ny=1/sqrt(1+dx*dx+dz*dz);
        const nx=dx*ny,nz=dz*ny;
        const shadow=sat((shade-a)/(5+.009*h));
        const moon=sat(.81*nx+.59*ny-.108*nz)*(1-shadow*.90);
        const sky=sat(-.63*nx+.51*ny);
        const u=x/w-.2,z=a/h,xx=u*model;
        const strata=noise(xx*66+v*1.6,z*84+xx*33);
        const scratch=noise(xx*438+z*81,z*131+off);
        const h0=sat((z-.018)*4.91);
        const snowLine=sat((z-.023+strata*.009)*12.7);
        const coat=ramp(.37,.578,ny+h0*.17+strata*.216+scratch*.114-.09*shadow);
        const snow=coat*snowLine;
        const light=sat(.17+moon*.84+sky*.06-shadow*.126);
        const gleam=(light*.91+.11)*snow;
        const texture=.77+.23*strata+.16*scratch;
        const rock=(.045+.094*moon+.052*h0)*(1-shadow*.73)*texture;
        const l=(rock*(1-snow)+gleam);
        const haze=exp(-z*15);
        const fog=sat(air+haze*(near?.30:.63)+noise(9*xx,46*z)*haze*.145);
        const frost=sky*sat((z-.07)*6);
        const lift=lighten[x];
        const red=mix(3+l*148+frost*7,near?55*lift:67*lift,fog);
        const green=mix(8+l*182+frost*29,near?101*lift:116*lift,fog);
        const blue=mix(20+l*226+frost*15,near?156*lift:162*lift,fog);
        const steps=ceil(a)-start,ia=x*3;
        for(let n=start;n<ceil(a);n++) {
          const s=start?(n-start+1)/steps:1;
          const idx=((H-1-n)*W+x)*4;
          const d=(rnd()-.5)*(3+17*l);
          pix[idx]=mix(prior[ia],red,s)+d;
          pix[idx+1]=mix(prior[ia+1],green,s)+d;
          pix[idx+2]=mix(prior[ia+2],blue,s)+d;
          pix[idx+3]=255;
        }
        prior[ia]=red;prior[ia+1]=green;prior[ia+2]=blue;
        line[x]=ceil(a);
      }
    }
    for(let x=0;x<W;x++){
      const n=line[x];
      if(n>0)pix[((H-n)*W+x)*4+3]=255*(top[x]+1-n);
    }
    if(!near) {
      // The white pass is several kilometres beyond the dark glacial saddle.
      // Keep it in the distance plate, so it travels with the outer range.
      const cols=[.271,.06,.37,.09,.392,.126,.419,.107,.441,.125,.451,.14,
        .462,.125,.471,.131,.486,.099,.493,.122,.507,.088,.522,.068,.536,.071,
        .548,.082,.557,.12,.566,.11,.58,.129,.591,.166,.616,.14,.67,.102,.755,.062];
      for(let x=0;x<W;x++){
        const u=x/w-.2;
        if(u<.27||u>.756)continue;
        const a=profile(cols,u)+noise(99*u,55)*.0085+noise(254*u,136)*.0042+noise(512*u,76)*.0023;
        const stop=a*ridgeScale*h*.885;
        for(let y=max(0,line[x]-1);y<stop;y++){
          const dx=(stop-y)/h;
          const i=((H-1-y)*W+x)*4;
          const shape=(u-.29*dx)*model;
          const shade=.55+.35*noise(shape*84,49*dx)+.23*noise(207*shape,33*dx)+.16*noise(u*514,129*dx);
          const snow=.92*ramp(.45,.78,shade)*ramp(.071,0,dx);
          const glow=.5*shade-.11+.1*rnd();
          const bg=pix[i+3]/255;
          const alpha=bg+(1-bg)*sat(stop-y);
          const k=1-bg/alpha;
          pix[i]=mix(pix[i],44+glow*36+snow*34,k);
          pix[i+1]=mix(pix[i+1],85+glow*47+snow*42,k);
          pix[i+2]=mix(pix[i+2],124+glow*49+snow*44,k);
          pix[i+3]=255*alpha;
        }
      }
    }
    ctx.putImageData(raw,0,0);
    ctx.save();
    ctx.globalCompositeOperation='source-atop';
    if(!near){
      ctx.globalAlpha=.326;
      veil(ctx,w*.707,H-2,.296*w,h*.089,'#81bdd8',true);
    }
    for(let i=0;i<42;i++){
      const u=rnd()*1.41-.2;
      ctx.globalAlpha=(near?.078:.096)*(.24+.76*rnd());
      const level=.021+.046*noise(2.4*u,off)+.051*rnd();
      veil(ctx,w*(u+.2),H-h*level,w*(.071+rnd()*.119),h*(.004+rnd()*.024),'#89c8d3',true);
    }
    ctx.globalCompositeOperation='source-over';
    // Short, wind-blown snow plumes on the highest exposed peaks.
    const spacing=round(w*.093)+1;
    for(let i=0;i<W;i+=spacing){
      let point=i;
      for(let j=i+1;j<min(i+spacing,W);j++)if(top[j]>top[point]) point=j;
      const a=top[point];
      if(a<h*(near?.221:.171)*ridgeScale||point-i<3||point-i>spacing-3)continue;
      for(let j=0;j<12;j++){
        const t=rnd(),u=point+t*.035*h;
        const level=H-a+t*.006*h+(rnd()-.61)*.012*h;
        ctx.globalAlpha=.011+rnd()*.024;
        veil(ctx,u,level,h*(.018+rnd()*.047),h*(.003+rnd()*.009),'#a6d9db',true);
      }
    }
    ctx.restore();
    return image;
  }
  function polygon(g,color,pt) {
    g.beginPath();g.moveTo(pt[0],pt[1]);
    for(let i=2;i<pt.length;i+=2)g.lineTo(pt[i],pt[i+1]);
    g.closePath();g.fillStyle=color;g.fill();
  }
  function veil(g,x,y,w,h,color,soft=false) {
    g.save();g.translate(x,y);g.scale(w,h);
    const v=g.createRadialGradient(0,0,0,0,0,1);
    v.addColorStop(0,color+'ff');v.addColorStop(.21,color+(soft?'df':'67'));
    v.addColorStop(.49,color+(soft?'80':'1b'));v.addColorStop(1,color+'00');
    g.fillStyle=v;g.fillRect(-1,-1,2,2);
    g.restore();
  }
  function lantern(g,x,y,size,bright=1) {
    g.save();g.globalCompositeOperation='lighter';
    g.globalAlpha=bright*.45;veil(g,x,y,size*6,size*6,'#ff8521');
    g.globalAlpha=bright*.85;veil(g,x,y,size*1.72,size*1.72,'#ffbe5b');
    const r=max(.52,size*.66);
    g.fillStyle='#ffecb6';g.globalAlpha=bright;
    g.fillRect(x-.5*r,y-.5*r,r,r*1.09);
    g.restore();
  }
  function woods(g,x,y,s,r) {
    g.moveTo(x,y-s);g.lineTo(x+s*(.06+r()*.11),y);
    g.lineTo(x-s*(.07+r()*.15),y);g.lineTo(x-s*.04,y-.6*s);
  }
  function inlet(image) {
    const g=image.getContext('2d'),W=image.width;
    const r=seed(91042),L=min(w*.016,h*.026);
    const edge=(u,layer)=>{
      const side=ramp(.018,.285,abs(u-.503));
      const cap=side*h*(layer?.041:.085);
      const shape=noise(12*u+31,layer+6)*.18+noise(24*u,layer)*.088+noise(59*u,layer)*.051+noise(142*u,layer)*.024;
      return cap*(.67+shape)+side*L*.23;
    };
    const borealHeight=min(water,max(1,ceil(h*.135)));
    const rough=g.createImageData(W,borealHeight),p=rough.data;
    const crest=new Float32Array(W),front=new Float32Array(W);
    for(let i=0;i<W;i++){
      const u=i/w-.2,m=edge(u,0),b=min(edge(u,1),m*.87);
      crest[i]=m;front[i]=b;
      const side=sat((m+b)/(.016*h));
      for(let j=0;j<borealHeight;j++){
        const d0=(m-j)/L,d1=(b-j)/L;
        const clouds=noise(u*8,j/L+32)+.28*noise(u*19,3*j/L+14);
        if(d0< -2) break;
        const tint=noise(i*.074,j*.055)*.62+noise(i*.39,j*.137)*.34+r()*.33;
        const trees=ramp(-.3,.14,d1+.17*tint);
        const glaze=1/(1+abs(d1*.82+.39*clouds+.17*tint)**2*2);
        const distance=.64+.24*clouds+.27*tint+.1*r();
        const frost=glaze*(.49+.07*tint+.16*clouds)*(1-.8*trees);
        const q=((borealHeight-1-j)*W+i)*4;
        const dark=distance*(1-.59*trees);
        p[q]=5+dark*12+frost*54;
        p[q+1]=12+dark*23+frost*94;
        p[q+2]=25+dark*40+frost*111;
        p[q+3]=255*side*ramp(-1.5,.76,d0+tint*.36+.13*clouds);
      }
    }
    const backdrop=plate(W,borealHeight);
    backdrop.getContext('2d').putImageData(rough,0,0);
    g.drawImage(backdrop,0,water-borealHeight);backdrop.width=1;
    for(let j=0;j<4;j++) {
      const col=['#0717338c','#0a1d35b0','#07182cbd','#051325b5'][j];
      const row=j?front:crest;
      g.beginPath();
      for(let x=0;x<W;x+=.29+r()*max(1,L*.109)){
        const base=row[floor(x)],dir=j?.62+.15*j:.78;
        const y=water-base*dir+L*(.37*noise(x/L*.45,j+7)+.13*r());
        if(y>water||base<L*.31)continue;
        const sz=(.037+r()**3*.49)*(j?1:.64)*min(L,(water-y)*1.1);
        woods(g,x,y+sz*.19,sz,r);
      }
      g.fillStyle=col;g.fill();
    }
    g.fillStyle='#5eabc034';
    for(let i=0;i<w*.83;i++){
      const x=r()*W;
      g.fillRect(x,water-L*(.05+.23*r())*min(1,front[floor(x)]/L),L*(.044+.45*r()),L*.032);
    }
    const ridge=(x,y,n)=>{
      const step=n/(10+r()*11);
      g.beginPath();g.moveTo(x-n*.5,y);
      for(let a=-n*.5;a<=n*.5;a+=step) g.lineTo(x+a,y+(.5-r())*L*.104);
      g.lineTo(x+n*.5,y);g.lineTo(x+n*.49,y+L*.112);
      g.lineTo(x-n*.48,y+L*.08);g.fillStyle='#547999';g.fill();
    };
    const homes=['#6f3029','#211e23','#341e27','#193348','#79412f'];
    function hut(x,y,size,church=false) {
      const side=.30+r()*.33,a=.38+r()*.26,b=.29+r()*.24,t=.21+r()*.17;
      const sign=r()<.5?1:-1;
      const color=church?'#ad9c84':homes[floor(r()*homes.length)];
      const windows=[];
      const windowAt=(x,y,k=.082)=>{
        const glow=church||r()>.1;
        g.fillStyle=glow?(r()>.36?'#ffcd72':'#f8923b'):'#251e22';
        g.fillRect(x-k*.5,y-k*.66,k,k*1.45);
        if(glow)windows.push([x,y,k]);
      };
      g.save();g.translate(x,y);g.scale(size*sign,size);
      // Red timber siding, raised walkways and corrugated white roofs.
      g.fillStyle='#0a111f';g.fillRect(-a*.5,-.05,a+side,.19);
      g.fillStyle='#322327';g.fillRect(a*.5,-b,side,b);
      polygon(g,color,[-a*.5,0,-a*.5,-b,0,-b-t,a*.5,-b,a*.5,0]);
      g.fillStyle='#20253b';g.fillRect(-a*.03,-.21,.13,.21);
      g.fillStyle='#1d2341';g.fillRect(side*.6,-b-t-.11,.076,.24);
      polygon(g,'#0e111e',[-.08,-b-t+.01,side,-b-t,a*.5+side+.07,-b+.08,a*.5,-b+.04]);
      polygon(g,'#506f8d',[-.02,-b-t,side,-b-t,a*.5+side+.07,-b,a*.5,-b]);
      polygon(g,'#96b5ce',[-a*.5-.07,-b+.015,0,-b-t-.04,side,-b-t-.04,side+.04,-b-t,
        .03,-b-t,a*.5+.047,-b+.03,a*.5,-b+.027,0,-b-t+.056,-a*.5,-b+.027]);
      windowAt(-a*.29,-b*.57);windowAt(a*.32,-b*.57);
      if(r()>.22)windowAt(0,-b-.072,.066);
      windowAt(a*.5+.12,-b*.59,.071);windowAt(a*.5+side-.115,-b*.59,.072);
      if(church) {
        g.fillStyle='#b4a694';g.fillRect(-.14,-1.06,.28,1.06);
        g.fillStyle='#403341';g.fillRect(.133,-1.06,.135,1.06);
        polygon(g,'#6686a4',[-.2,-1.04,.04,-1.93,.32,-1.04]);
        polygon(g,'#12203a',[-.2,-1.04,.04,-1.93,.129,-1.04]);
        g.fillStyle='#101830';g.fillRect(.03,-2.085,.024,.29);
        g.fillRect(-.034,-2.04,.15,.025);
        g.fillRect(-.067,-.38,.134,.38);g.fillRect(-.063,-.962,.121,.211);
        windowAt(0,-.856,.066);windowAt(.212,-.858,.049);windowAt(.023,-.235,.084);
      }
      g.restore();
      for(const [a,b,k] of windows)lantern(g,x+a*size*sign,y+b*size,size*k*.89,.48+r()*.42);
    }
    function harbor(u,scale,main) {
      const x=w*(u+.2),s=L*scale,base=water-.16*L;
      const spread=main?8:4,m=seed(main?11703:9024);
      const hill=(v)=>base-s*(.72+.126*noise(v*2,7)+.21*noise(v*.48,5)+
        .74*exp(-v*v*.21)+.52*ramp(0,6,v))*ramp(spread+2,spread-2,abs(v));
      const bank=g.createLinearGradient(x,base-1.6*s,x,base+.14*s);
      bank.addColorStop(0,'#1f3041');bank.addColorStop(.51,'#192331');bank.addColorStop(1,'#111620');
      g.beginPath();g.moveTo(x-(spread+2)*s,base);
      for(let v=-spread-2;v<spread+2;v+=.07)g.lineTo(x+v*s,hill(v)-m()*.1*s);
      g.lineTo(x+(spread+2)*s,base);g.fillStyle=bank;g.fill();
      g.beginPath();
      for(let i=0;i<spread*26;i++){
        const v=(m()-.5)*(2*spread+2);
        const y=hill(v)+.15*s;
        woods(g,x+v*s,y,(.14+.72*m()**2)*s,m);
      }
      g.fillStyle='#102234';g.fill();
      for(let i=0;i<spread*18;i++){
        const v=(m()-.5)*(2*spread+1);
        g.fillStyle=m()<.23?'#a1c9da63':'#6788a056';
        g.fillRect(x+v*s,mix(hill(v),base,m()),m()*.53*s,max(.5,.033*s));
      }
      g.save();g.globalCompositeOperation='lighter';
      g.globalAlpha=main?.221:.18;
      veil(g,x,base-.87*s,s*8.6,s*3.1,'#e78434',true);
      g.globalAlpha=.094;
      veil(g,x,base,s*10,s*5.9,'#fe8c33',true);
      g.restore();
      for(let row=main?2:1;row>=0;row--){
        for(let j=-spread;j<=spread;j++){
          const n=(j*.94+(row?.26:0)+r()*.19)*s;
          const cp=main&&row===1&&j===0;
          if(main&&row!==1&&!j||r()<(main?(row===2?.71:.21):.52)&&!cp)continue;
          const py=base-s*(.11+.19*r()+row*(.48+r()*.36))-.13*s*cos(j*.7);
          const y=max(py,hill(n/s)-.13*s);
          const size=(cp?1.25:row===2?.42+r()*.28:row?.47+r()*.32:.54+r()*.59)*s;
          const depth=min(1,(base-y)/size);
          polygon(g,'#142234',[x+n-size*.69,y,x+n+size*.6,y,x+n+size,y+depth*size,x+n-size,y+depth*size]);
          ridge(x+n,y,size*(1.12+r()*.58));
          hut(x+n,y,size,cp);
          if(cp) {
            for(let step=0;step<7;step++){
              const z=step/7,a=x+n+s*z*(.66-z),b=mix(y,base,z);
              g.fillStyle='#7792abb0';g.fillRect(a-.14*s,b,s*(.18+.1*z),.045*s);
              if(step%3===0)lantern(g,a-.19*s,b-.053*s,.083*s,.74);
            }
          }
          if(r()>.65)lantern(g,x+n+r()*s*.67,y+.07*s,s*(.064+r()*.081),.58+r()*.35);
        }
      }
      // A low pier and shoreline lanterns.
      for(let i=0;i<spread*3;i++){
        const a=x-spread*.94*s+i*.62*s;
        g.fillStyle='#111727';g.fillRect(a,base-.047*s,.056*s,.37*s);
        if(r()>.35){g.fillStyle='#93b2bfbb';g.fillRect(a,base,.64*s,max(.5,.034*s));}
        if(i%5===1) {
          g.fillStyle='#25334c';g.fillRect(a,base-.53*s,.047*s,.53*s);
          lantern(g,a,base-.56*s,.146*s);
        }
      }
      for(let i=0;i<spread*2;i++)lantern(g,x+(.88*i-spread)*s,base-.16*s,.055*s,.5+r()*.38);
    }
    harbor(.705,.824,true);
    harbor(.284,.49,false);
    for(let i=0;i<88;i++) {
      const u=(i<22?.302:.767)+(i<22?i:i-22)*.003;
      if(r()<.48)continue;
      const index=(u+.2)*w;
      const ground=front[floor(index)];
      if(!ground)continue;
      const z=ground*(.52+.22*noise(37*u,3)+.15*r());
      lantern(g,index,water-z,L*(.031+.055*r()),.38+r()*.51);
    }
  }
  // Norway spruce. Hanging tips grow in staggered whorls. Snow clings only
  // to the upper side of a bough, leaving gaps in the crown.
  function spruce(g,x,y,height,r,lit) {
    const tilt=(r()-.53)*.066,breadth=(.10+r()*.066)*min(1.04,.82+wide*.15);
    const depth=r()*.4+.6,rows=min(36,ceil(8+height*.105));
    const stem=t=>tilt*(1-t)*(1-t*.58);
    const trunk=r()*.15;
    g.save();g.translate(x,y);g.scale(height,height);
    polygon(g,'#040c19',[-.009,0,tilt,-1.013,.009,0]);
    polygon(g,'#213044',[-.009,0,tilt,-1.01,-.006,0]);
    const dark=['#030c16','#041021','#050e1d','#091423'];
    const green=['#0c1a28','#0c1d2d','#0e2032','#102032'];
    for(let i=0;i<rows;i++){
      const t=(i+1)/rows,y0=-1+t*(.81-trunk);
      const ox=stem(t),width=(.055+.95*t**.79)*breadth;
      for(let j=0;j<3;j++){
        const side=j<2?(j?-1:1):r()>.5?1:-1;
        if(t>.79&&r()<.21)continue;
        const len=width*(.58+r()*.598)*(j<2?1:.53);
        const y=y0+r()*.025-.012;
        const hang=(.012+.027*t+len*.28)*(.56+r()*.97);
        const p=3+floor(height*len*.265),reach=.022+.024*t;
        const edge=[];
        for(let l=0;l<=p;l++){
          const a=l/p;
          const u=ox+side*len*a;
          const v=y+hang*(2.45*a-1.42*a*a)+reach*(.01-.18*r());
          edge.push(u,v);
        }
        g.beginPath();g.moveTo(ox,y);
        for(let l=1;l<edge.length/2;l++)g.lineTo(edge[l*2],edge[l*2+1]);
        for(let l=p;l>=0;l--) {
          const u=edge[l*2],v=edge[l*2+1],a=l/p;
          const m=reach*(.18+r())*(1.1-.64*a);
          g.lineTo(u+side*.009,v+m*.39);
          g.lineTo(u+side*.016,v+m);
          g.lineTo(u,v+m*.67);
          g.lineTo(u-side*.003,v+.44*m);
        }
        g.closePath();g.fillStyle=dark[floor(r()*4)];g.fill();
        if(height<17)continue;
        g.fillStyle=green[floor(r()*4)];
        g.beginPath();
        g.moveTo(edge[0],edge[1]);
        for(let l=1;l<=p;l++) g.lineTo(edge[l*2],edge[l*2+1]);
        for(let l=p-1;l>=0;l--)g.lineTo(edge[l*2]+.01*side,edge[l*2+1]+(.15+r()*.21)*reach);
        g.fill();
        if(r()>.67||height<30)continue;
        const strength=depth*lit*(side===1?.93:.66)*(.51+r()*.49);
        g.globalAlpha=strength;
        g.fillStyle=['#42738c','#43718b','#6688aa','#456283'][floor(r()*4)];
        g.beginPath();
        for(let l=1;l<=p;l++){
          if(r()>.74) continue;
          const o=edge[(l-1)*2],b=edge[(l-1)*2+1];
          const u=edge[l*2],v=edge[l*2+1];
          const d=reach*(.08+r()*.22);
          g.moveTo(o,b+.001);g.lineTo(o,b-d*.42);
          g.lineTo((o+u)*.5,b-d*.57);
          g.lineTo(u,v);g.lineTo((o+u)*.5,v+d*.42);
          g.lineTo(o,b+.002);
        }
        g.fill();g.globalAlpha=1;
      }
    }
    g.restore();
  }
  function crag(left) {
    const image=plate(.48*w,.68*h),g=image.getContext('2d');
    const W=image.width,H=image.height;
    const r=seed(left?24737:19301);
    const end=left?.212:.174;
    const shore=left?
      [-.26,.205,-.084,.24,-.02,.206,.043,.204,.059,.174,.102,.164,.124,.136,.182,.123,end,.098]:
      [-.26,.22,-.15,.236,-.02,.154,.026,.133,.066,.132,.107,.099,.136,.112,.154,.092,end,.074];
    const rim=left?
      [-.26,-.083,-.18,-.045,-.104,-.098,-.034,-.066,.022,-.042,.061,-.028,
       .081,-.008,.109,-.001,.141,.032,.17,.052,.194,.065,end,.098]:
      [-.26,-.088,-.114,-.065,-.01,-.037,.033,-.027,.058,-.019,.089,.009,.118,.02,.147,.05,end,.074];
    const line=new Float32Array(W),edge=new Float32Array(W);
    const stone=g.createImageData(W,H),pix=stone.data;
    const area=left?23:85;
    const side=min(h,w*1.12);
    const height=new Float32Array((W+2)*(H+2)),pitch=W+2;
    const rand=seed(left?531:891);
    for(let x=0;x<W;x++){
      const u=x/w-.25,t=x/side;
      const fade=ramp(end,end-.025,u);
      const hi=water+h*profile(rim,u)+side*fade*
        (.0076*noise(t*48,area)+.003*noise(t*114,area+2)+.0015*noise(t*282,area+1));
      const b=profile(shore,u)+fade*(.008*noise(t*29,area-5)+.0038*noise(t*71,area+5));
      edge[x]=water+h*(.013*(floor(b/.013)+ramp(.21,.83,b/.013-floor(b/.013)))*.76+b*.24);
      line[x]=hi;
    }
    // A second relief, this time viewed face on. Warp the two families of
    // granite fractures together before taking their lighting gradients.
    if(gpu)gpu.draw(pitch,H+2,height,[side,-1,area,0]);
    else for(let x=-1;x<=W;x++){
      const i=min(W-1,max(0,x)),t=x/side;
      if(x/w-.25>end+.01)break;
      const prev=max(0,i-1),next=min(W-1,i+1);
      const y0=max(-1,floor(min(line[i],line[prev],line[next]))-1);
      const y1=min(H,ceil(max(edge[i],edge[prev],edge[next]))+1);
      for(let y=y0;y<=y1;y++){
        const v=(y-water)/side;
        const s=t+v*.28+.011*noise(t*29,v*18)+.002*noise(t*111,v*98+area);
        const z=v-.24*t+.009*noise(t*15,34*v+area)+.0018*noise(t*131,v*69);
        const fault=abs(noise(s*13,z*8+area));
        const shards=abs(noise(s*27,z*30+2));
        const cracks=abs(noise(s*85,z*46+area));
        const veins=noise(134*s,233*z);
        const stripe=noise(48*s,119*z+area);
        const blade=abs(noise(s*219,z*92));
        const relief=.042*fault+.021*shards+.0072*cracks+.0022*blade+
          .004*ramp(-.3,.32,stripe)+.0015*stripe+.0011*veins+.00061*noise(s*527,402*z);
        height[(y+1)*pitch+x+1]=side*relief;
      }
    }
    for(let x=0;x<W;x++){
      if(x/w-.25>end)break;
      const hi=line[x],lo=edge[x];
      let cover=0;
      for(let y=max(0,floor(hi));y<=min(H-1,ceil(lo));y++){
        const i=(y+1)*pitch+x+1;
        const a=height[i],nx=.5*(height[i-1]-height[i+1]),ny=.5*(height[i+pitch]-height[i-pitch]);
        const inv=1/sqrt(1+nx*nx+ny*ny);
        cover=max(cover-.78,a);
        const bright=sat((.63*nx+.72*ny+.22)*inv);
        const occlusion=1-.89*sat((cover-a)/(side*.007));
        const rock=bright*occlusion*(.37+.63*sat(a/(.052*side)));
        const d=(y-hi)/side,b=(lo-y)/side;
        const granules=rand();
        const dust=sat(ny*inv*3-1.82+granules*.24);
        const snowLine=.011+.004*noise(x*75/side,area)+.008*dust+.003*granules;
        const top=ramp(snowLine+.002,snowLine-.002,d);
        const rimIce=ramp(.004,-.002,b);
        const snow=top*(.46+.33*rock+.17*dust+.12*granules)+
          (1-top)*dust*(.2+.22*rock+.16*granules)*occlusion*ramp(.168,.009,d);
        const shine=rock*(.44+.56*granules)*ramp(0,.026,b)+rimIce*.53;
        const idx=(W*y+x)*4;
        pix[idx]=3+36*shine+66*snow;
        pix[idx+1]=8+59*shine+103*snow;
        pix[idx+2]=18+74*shine+128*snow;
        pix[idx+3]=255*sat(min(y-hi,lo-y)+.5);
      }
    }
    g.putImageData(stone,0,0);
    // Wet ledges break up the contact between the rocks and the lake.
    for(let i=0;i<380;i++) {
      const x=rand()*w*(end+.25);
      const b=edge[floor(x)];
      g.globalAlpha=.13+rand()*.45;
      g.fillStyle=rand()<.4?'#020b17':'#5686a4';
      g.fillRect(x,b+side*(rand()*.011-.002),side*(.004+.028*rand()),.5+.0014*side*rand());
    }
    g.globalAlpha=1;
    const scale=min(1,.70+.36*wide);
    // Small trees stand behind the taller edge trees.
    for(let x=0;x<W;x+=r()*max(2,h*.021)+max(1,h*.0036)){
      const u=x/w-.25;
      if(u>end-.045)continue;
      const l=h*(.04+r()*.098)*ramp(end-.048,.014,u)*scale;
      const y=line[floor(x)]+.006*h;
      if(l>2)spruce(g,x,y,l,r,.49);
    }
    const group=left?
      [[-.19,.236],[-.145,.187],[-.126,.31],[-.088,.21],[-.069,.233],[-.032,.245],
       [-.008,.186],[.035,.312],[.052,.143],[.083,.207],[.096,.092],[.108,.158],[.121,.083],[.141,.088],[.151,.064]]:
      [[-.211,.20],[-.152,.213],[-.092,.27],[-.05,.17],[-.031,.235],[-.018,.187],
       [.002,.287],[.038,.171],[.063,.226],[.081,.123],[.098,.089],[.118,.126]];
    for(const [u,l] of group) {
      const x=(u+.25)*w,y=line[min(W-1,floor(x))]+.007*h,size=l*h*scale;
      g.globalAlpha=.55;veil(g,x,y,size*.17,size*.025,'#000611',true);g.globalAlpha=1;
      spruce(g,x,y,size,r,1);
    }
    // Saplings and wind-felled twigs around the exposed roots.
    for(let i=0;i<620;i++){
      const x=rand()*w*(end+.219),size=(.002+rand()**3*.021)*side;
      const y=line[floor(x)]+side*(.003+rand()*.012);
      const dx=size*(rand()-.5);
      const d=max(.3,size*.065);
      polygon(g,rand()<.22?'#7896ac8a':'#08111df4',[x-d,y,x+dx,y-size,x+d,y-.23*size,x+d*3,y-size*.56,x+d,y]);
    }
    if(!left) {
      const flipped=plate(W,H),c=flipped.getContext('2d');
      c.setTransform(-1,0,0,1,W,0);c.drawImage(image,0,0);
      image.width=1;
      return flipped;
    }
    return image;
  }
  const gpu=accelerate?relief():null;
  try {
    const far=range(false),near=range(true);
    inlet(near);
    return {far,near,left:crag(true),right:crag(false)};
  } catch(error) {
    if(!gpu)throw error;
    console.warn('Using 2D terrain',error);
  } finally {gpu?.dispose();}
  return OrbitaFjord(w,h);
}
window.OrbitaFjord=OrbitaFjord;
