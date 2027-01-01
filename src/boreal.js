/* Magnetic sheets in perspective. A strip is a succession of field lines.
   The altitude and distance of its lower edge control both its height
   in the sky and how the green light folds back on itself. */
(function(root) {
  'use strict';
  const base=`#version 300 es
    precision highp float;
    uniform vec4 lens;     // field width / height, shore, optical axis, zoom
    uniform vec4 phase;    // seconds, drift, intensity, spin
    uniform vec2 size;
    uniform sampler2D seed;
    const float tau=6.28318530718;
    #define time phase.x
    #define ratio lens.x
    #define shore lens.y
    #define origin lens.z
    #define zoom lens.w
    float sat(float x){return clamp(x,0.,1.);}
    float sq(float x){return x*x;}
    float noise(vec2 p){
      vec2 f=fract(p);
      return textureLod(seed,(floor(p)+f*f*(3.-2.*f)+.5)/256.,0.).g;
    }
    vec4 rnd(vec2 p){
      return textureLod(seed,(mod(floor(p),256.)+.5)/256.,0.);
    }
    float hill(vec2 p){
      mat2 m=mat2(1.7,1.31,-1.31,1.7);
      float a=noise(p);
      p=m*p+13.8;a+=.53*noise(p);
      p=m*p-34.;a+=.26*noise(p);
      p=m*p+17.;a+=.13*noise(p);
      return a*.52;
    }
  `;
  const triangle=`#version 300 es
    out vec2 v;
    void main(){
      v=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
      gl_Position=vec4(2.*v-1.,0.,1.);
    }`;

  const celestial=base+`
    in vec2 v;
    out vec4 paint;
    vec3 stars(vec2 q,float cells,float luminosity,float limit) {
      vec2 p=q*cells;
      vec4 r=rnd(p);
      if(r.x<limit)return vec3(0.);
      vec2 d=(fract(p)-.285-.43*r.yz)*(size.y/cells);
      float intensity=sq(sq(sq(r.w)));
      float R=(.327+1.03*intensity)*max(.78,size.y/850.);
      vec2 e=d/R;
      float inside=dot(e,e);
      float core=exp(-inside*1.6)+.14*exp(-inside*.118);
      float glow=.062*exp(-inside*.026);
      float crosshair=exp(-.094*inside-1.6*min(abs(e.x),abs(e.y)));
      float twinkle=.82+.17*sin(r.z*96.+time*(1.9+r.w*.7));
      vec3 tint=mix(vec3(.48,.72,1.),vec3(1.,.84,.62),sq(r.y));
      return tint*(core+.24*crosshair*intensity+glow*intensity)*
        twinkle*(.62+1.5*intensity)*luminosity;
    }
    vec3 night(){
      vec2 uv=vec2(v.x,v.y*shore);
      vec2 q=vec2((uv.x-.5-(origin-.5)*.51)*ratio,uv.y-shore);
      q*=1./zoom;
      q.x+=.028*sin(time*.081)-.043*phase.w;
      q.y-=.008*cos(time*.137);
      float e=sat(uv.y/shore);
      vec3 col=mix(vec3(.008,.015,.052),vec3(.039,.088,.173),e);
      col+=vec3(.16,.27,.39)*exp(-6.3*abs(q.y))*(.44+.56*exp(-1.32*q.x*q.x));
      vec2 cell=vec2(q.x-.48*q.y,.44*q.x+q.y+.71);
      float f=hill(cell*vec2(4.7,9.2));
      float nebula=exp(-sq((cell.y-.28*(f-.5))*6.4));
      float swirl=hill(cell*26.+f*4.);
      float stripe=hill(cell*vec2(61.,156.)+swirl*6.);
      float clouds=sat(.21+.83*(f-.63)+.46*(swirl-.37)+.46*(stripe-.47));
      float gas=nebula*clouds*clouds;
      col+=mix(vec3(.12,.10,.41),vec3(.32,.23,.41),swirl)*gas;
      vec3 sky=stars(q,41.,1.17,.92)+stars(q+1.42,109.,.73,.941)
        +stars(q-.7,248.,.414*(.48+3.1*gas),.946);
      col+=sky*(1.-smoothstep(.65,.97,e));
      // Fine mist above the waterline in the pass between the two ridges.
      float mist=hill(vec2(8.*q.x-time*.025,94.*q.y+7.))+f*.25;
      col+=vec3(.22,.37,.45)*sq(mist)*exp(-sq(q.y*13.));
      return col;
    }`;

  // Light follows a curved path along the auroral oval. A fold exposes
  // several translucent faces to the observer at once. Its lower edge
  // starts below the green line to keep the red fringe soft.
  const ribbons=base+`
    uniform vec2 notes[8];
    out vec4 ray;
    out vec4 current;
    out vec2 air;
    void main(){
      int index=gl_InstanceID;
      float i=float(index);
      float s=float(gl_VertexID>>1)/256.-1.;
      float high=float(gl_VertexID&1);
      float t=time*.36;
      float u=s+.087*sin(.59*t+.57*i)-.065*i;
      float q=8.5*u+t*.62+1.94*i;
      float v=2.24*q-.74*t+2.7*i;
      float coil=.91*sin(v*.73+1.39*t)+.18*cos(v*3.23-.43*t);
      float twist=sin(v*1.41+coil+.5*t);
      float knot=cos(v*1.41+coil+.5*t);
      // A filament is active near a particular note's azimuth. Recorded
      // attacks produce smaller ripples than a touch on the live keyboard.
      float pulse=0.,ring=0.;
      for(int k=0;k<8;k++){
        vec2 n=notes[k];
        float offset=s-(float(k)-3.5)*.117;
        float a=abs(offset)-n.y*.26;
        pulse+=n.x*exp(-sq(offset*8.9));
        ring+=n.x*exp(-sq(34.*a));
      }
      pulse=min(pulse,1.64);
      float drift=.018*sin(v*1.2-t)+.0055*sin(v*3.5+coil+t);
      float fold=.5+.5*cos(u*8.4+t*.6-i*2.35);
      float X=1.72*s+.093*sin(q-.3*t)+.091*twist*(.39+.61*fold)+.27*i-.20+drift;
      float D=1.071+.214*sin(q-.53*t)+.129*knot+.37*i
        +.072*sin(4.7*u-.9*t+i)+.014*cos(5.2*v+.33*t)+.032*sin(.68*t);
      if(index==0){X-=.052;D+=.015;}
      if(index==1){X-=.27;D-=.145;}
      if(index==2){X+=.18;D+=.14;}
      if(index==3){X-=.21;D-=.36;}
      float altitude=(.46-.042*i)*(.90+.09*cos(v*.47+t)+.052*twist)*
        (1.+.118*pulse+.035*ring);
      float a=altitude/D;
      float x=(X/D)*zoom/max(.99,ratio);
      float y=a*zoom;
      float lift=mix(-.12,.95,high);
      float apex=.022+.097*sin(t*.216+.4);
      float driftX=(origin-.5)*.64;
      vec2 uv=vec2(.5+driftX+x+(apex-x)*lift*.887,shore-y-lift);
      uv.x+=.033*sin(phase.w)*y;
      gl_Position=vec4(uv.x*2.-1.,uv.y*2./shore-1.,0.,1.);
      ray=vec4(lift,y,s,i);
      current=vec4(pulse,ring,a,fold);
      air=vec2(knot,twist);
    }`;
  const light=base+`
    in vec4 ray;
    in vec4 current;
    in vec2 air;
    out vec4 paint;
    float filament(float u,float band,float speed){
      return textureLod(seed,vec2(u,band*.119+speed*time),clamp(log2(256.*max(.0001,fwidth(u))),0.,7.)).r;
    }
    void main(){
      float i=ray.w,u=ray.z,timeY=time*.41;
      float moving=u+.023*sin(timeY+9.*u)+.018*cos(.678*timeY+21.*u+i);
      float folds=filament(moving*.124+.032*timeY,2.+i,.0029);
      float twist=air.x+.74*air.y;
      float jac=fwidth(ray.z)*size.y*max(1.,ratio);
      float soft=1.-.86*smoothstep(1.9,8.,jac);
      float edge=.005*(folds-.51)+.0018*sin(186.*u+timeY)+.002*current.y;
      float h=(ray.x+edge)/max(.18,ray.y);
      float wave=sin(29.*moving+.93*timeY+3.*i+1.73*twist);
      float shimmer=.49+.51*cos(72.*u-timeY*2.1+i);
      float curl=filament(moving*.37+.077*i,4.+i,.014);
      float field=moving+.0013*h*sin(u*72.+timeY);
      float a=filament(field*1.8+i,7.+i,.034);
      float b=filament(field*6.57-i,2.*i+1.,.0176);
      float c=filament(field*11.3+2.*i,3.*i,.0061);
      float plume=sat(.49+1.14*(curl-.5)+.47*(a-.5)+.23*wave);
      float threads=.37+.54*a+.34*b+.27*c;
      float flicker=.84+.1*sin(37.*u+timeY*3.+i)+.06*shimmer;
      float width=.265+.61*plume+.158*current.x;
      float opacity=.68+.25*wave+.33*current.w;
      float gain=(.26+.54*folds+.59*curl)*threads*flicker*(.92+.19*twist);
      float baseLight=smoothstep(-.052,.065,h);
      float bottom=exp(-sq((h-.038)/.099));
      float hem=exp(-sq((h+.015)/.026));
      float rays=exp(-max(0.,h)*2.59/width)*baseLight;
      float tops=exp(-sq((h-.52*width)/(.4+width*.29)))*smoothstep(.06,.68,h);
      float diffuse=exp(-sq((h-.055)/.275));
      float end=1.-smoothstep(.635,.939,ray.x);
      end*=smoothstep(-.115,-.027,ray.x)*soft*(1.-smoothstep(.75,.998,abs(u)));
      float intensity=(i<.5?.48:i<1.5?.36:i<2.5?.189:.084);
      float dusk=.5+.5*sin(u*12.+.63*timeY+i*2.3+air.y);
      float rose=.5+.5*cos(u*14.+.92*timeY-i+1.8*wave);
      vec3 low=mix(vec3(.053,1.,.39),vec3(.009,.8,.93),dusk*.89);
      vec3 high=mix(vec3(.13,.19,.73),vec3(.89,.108,.82),rose);
      vec3 trace=mix(low,vec3(.22,.96,.52),.12+.32*folds);
      vec3 col=trace*(.36*bottom+.068*diffuse)+vec3(.91,.132,.43)*.126*hem;
      col+=mix(low,high,smoothstep(.28,.89,h))*(1.11*rays);
      col+=high*(.5+.44*plume)*tops;
      col+=vec3(.10,.28,.19)*exp(-sq((h-.11)/.34))*.185;
      float note=1.+.93*current.x+.35*current.y;
      paint=vec4(col*intensity*gain*opacity*end*note,0.);
    }`;

  const coast=celestial+`
    uniform sampler2D sky;
    uniform sampler2D farRange;
    uniform sampler2D nearRange;
    uniform vec4 farSite;
    uniform vec4 nearSite;
    vec3 screen(vec3 light,vec4 terrain,float altitude) {
      // The bright side of a mountain receives the reflected sky.
      float peaks=terrain.b*.8+terrain.r*.36;
      float warm=smoothstep(.04,.31,terrain.r-terrain.b);
      vec3 shine=textureLod(sky,vec2(v.x,.48),5.).rgb;
      vec3 lit=terrain.rgb+peaks*(.125+.106*altitude)*shine*(1.-warm);
      lit+=terrain.rgb*(phase.z*.11+.08*sin(phase.x*1.72+v.x*68.))*warm;
      return light*(1.-terrain.a)+lit;
    }
    vec4 plate(sampler2D pic,vec4 rect,vec2 p){
      vec2 uv=(p-rect.xy)/rect.zw;
      if(uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.)return vec4(0.);
      return textureLod(pic,uv,0.);
    }
    void main(){
      vec2 point=vec2(v.x,v.y*shore);
      vec3 stars=night();
      vec3 a=textureLod(sky,v,.21).rgb;
      float radius=clamp(size.y/812.,.91,2.4);
      vec2 dx=vec2(radius/size.x,0.);
      vec3 blurred=textureLod(sky,v,1.34).rgb*.28;
      blurred+=.215*(textureLod(sky,v+dx*2.7,1.52).rgb+textureLod(sky,v-dx*2.7,1.52).rgb);
      blurred+=.145*(textureLod(sky,v+dx*5.7,2.09).rgb+textureLod(sky,v-dx*5.7,2.09).rgb);
      vec3 b=textureLod(sky,v,3.8).rgb;
      vec3 d=textureLod(sky,v,5.).rgb;
      float bearing=(v.x-.5-(origin-.5)*.62-.09*sin(.055*time+.4))/(.45+.56*v.y)*max(.97,ratio);
      float u=bearing*.93+.17*sin(.069*time)+.063*sin(bearing*3.9-time*.31);
      float veil=textureLod(seed,vec2(.52*u,time*.007),.34).b;
      float brush=textureLod(seed,vec2(1.75*u+.003*veil,time*.011),.48).g;
      float dust=textureLod(seed,vec2(4.197*u-.001*brush,time*.013),.42).b;
      float detail=.58+.47*veil+.342*brush+.136*dust;
      vec3 col=stars+mix(blurred,a,.149)*detail+.063*b+.48*b*b+.29*d;
      col*=1.+.086*phase.z;
      col=col/(1.+.856*max(vec3(0.),col-.61));
      // Sky light scattering into the lower atmosphere.
      col+=d*.079*exp(-sq((v.y-.43)*2.8));
      col=screen(col,plate(farRange,farSite,point),.64);
      col=screen(col,plate(nearRange,nearSite,point),1.);
      float mist=exp(-sq((point.y-shore)*29.))*exp(-sq((point.x-origin)*6.));
      col=mix(col,vec3(.31,.53,.74),mist*.17);
      paint=vec4(col,1.);
    }`;

  // A camera above a moving plane. Intersect each viewing ray with the
  // lake to obtain a stable world position for the ice and the ripples.
  const finalPass=base+`
    in vec2 v;
    out vec4 paint;
    uniform sampler2D hills;
    uniform sampler2D west;
    uniform sampler2D east;
    uniform vec4 leftBank;
    uniform vec4 rightBank;
    uniform float detail;
    vec3 plate(sampler2D pic,vec4 rect,vec2 p,vec3 under,vec3 edge){
      vec2 uv=(p-rect.xy)/rect.zw;
      if(uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.)return under;
      vec4 land=textureLod(pic,uv,0.);
      return under*(1.-land.a)+land.rgb+land.b*edge*.33;
    }
    vec3 floe(vec2 world,vec3 lake,vec3 radiance,float depth,float sz) {
      vec2 tile=world*sz;
      vec2 cell=floor(tile);
      vec4 a=rnd(cell+vec2(59.,37.));
      vec2 d=fract(tile)-(.32+.36*a.yz);
      if(a.x<.405||dot(d,d)>.133)return lake;
      vec4 b=rnd(cell*3.+vec2(167.,54.));
      float scale=(.039+sq(a.w)*.188)*mix(.86,1.15,b.r);
      float tilt=1.42*(a.x-.74)+.13*sin(time*.27+b.x*tau);
      float c=cos(tilt),s=sin(tilt);
      vec2 p=mat2(c,s,-s,c)*d/scale;
      p.y*=.65+b.w*.54;
      vec2 facet=abs(p);
      vec2 hull=abs(mat2(.8,.6,-.6,.8)*p);
      float rim=max(max(facet.x,facet.y),max(hull.x*.86,hull.y))-.88;
      rim+=.14*(noise(tile*21.+4.87)-.5)+.06*noise(tile*63.);
      float frost=1.-smoothstep(.42,.91,rim);
      if(frost<.0001)return lake;
      float aa=clamp(.65*length(vec2(dFdx(rim),dFdy(rim))),.019,.31);
      float thick=.056+.29*(.5+.5*max(-1.,-p.y));
      float cut=rim+thick;
      float grit=noise(tile*183.);
      vec3 foot=vec3(.039,.15,.23)+.32*radiance;
      vec3 side=mix(vec3(.026,.079,.13),vec3(.26,.54,.72),sat(grit*.26+b.y*.58+.27*p.x));
      vec3 top=vec3(.47,.59,.65)*(.62+.26*noise(tile*69.)+.19*grit)+radiance*.44;
      float face=step(.16,abs(.74*p.x+min(-.32,p.y))+.72*p.y);
      top+=vec3(.093,.1,.132)*face;
      float edge=exp(-sq(cut/(.055+aa)));
      vec3 ice=mix(side,top,1.-smoothstep(-aa,aa,cut))+
         vec3(.21,.28,.31)*edge*(.66+.48*grit);
      lake=mix(lake,foot,.68*exp(-sq(rim*3.1)));
      return mix(lake,ice,(1.-smoothstep(-aa,aa,rim))*
          smoothstep(.032,.118,depth)*(.86+.14*b.z));
    }
    vec3 water(vec2 uv,vec3 skyGlow){
      float d=max(.00001,uv.y-shore);
      float distance=.89*zoom/(d+.0015);
      float range=smoothstep(.002,.193,d);
      float x=(uv.x-origin)*ratio;
      vec2 point=vec2(x*distance, distance);
      float travel=time*.71;
      vec2 flow=vec2(.16*sin(time*.23),-travel);
      vec2 w=vec2(point.x,point.y+travel);
      vec2 r=vec2(point.x*.75,point.y*.62);
      float fade=1.-smoothstep(24.,132.,distance);
      float q=noise(r*3.83-flow*.48);
      float a=noise(r*vec2(9.,19.)-flow*1.12+q*7.);
      float b=noise(r*vec2(16.2,54.1)-flow*2.7+a*2.);
      float big=noise(r*1.79-flow*.32);
      float wave=sin(21.*r.y+time*3.4+q*9.+a*2.1);
      float surf=(.45*(q-.48)+.22*(big-.47)+.19*(a-.5)+.096*(b-.5)+.069*wave)*fade;
      float ripple=(.006+.046*range)*surf;
      vec2 st=vec2(uv.x+.0068*range*(a-.46)+ripple*.125,1.-(d*(1.45+range*.41)+ripple)/shore);
      st.y=1.-abs(1.-st.y);
      vec3 refl=textureLod(hills,st,.48+1.23*range).rgb;
      vec3 glint=textureLod(hills,st+vec2(.0003,ripple*.98),3.7).rgb;
      // Reflections of the village lamps stretch across the ripples.
      float fire=max(0.,glint.r-glint.b);
      vec3 shoreLight=textureLod(hills,vec2(st.x+.009*surf,.974),3.2).rgb;
      float bronze=max(0.,shoreLight.r-shoreLight.b);
      float line=smoothstep(.123,.33,surf+.13*wave);
      vec3 gleam=vec3(1.,.51,.19)*(fire*.91+bronze*line*2.8*exp(-d*10.));
      float fresnel=.67-.23*range;
      vec3 col=mix(refl,glint,.24)*fresnel*vec3(.80,.96,1.11);
      col+=gleam+vec3(.005,.023,.052)*(.58+range);
      col+=.067*skyGlow*range;
      col*=1.+.87*surf;
      col+=vec3(.064,.11,.14)*(line*fade*range*.37);
      col+=vec3(.14,.28,.46)*exp(-d*94.)*.11;
      if(d>.029) {
        col=floe(w*vec2(1.,-1.),col,skyGlow,d,.395);
        if(detail>.57)col=floe((w-vec2(31.,14.))*vec2(1.,-1.),col,skyGlow,d,1.09);
      }
      return col;
    }
    void main() {
      vec2 uv=vec2(v.x,1.-v.y);
      vec3 above=textureLod(hills,vec2(uv.x,.43),5.5).rgb;
      vec3 col=uv.y<shore?textureLod(hills,vec2(uv.x,uv.y/shore),0.).rgb:water(uv,above);
      col=plate(west,leftBank,uv,col,above);
      col=plate(east,rightBank,uv,col,above);
      vec2 p=uv-.5;
      float falloff=sq(dot(p,p));
      col*=1.-1.1*falloff;
      col+=(rnd(gl_FragCoord.xy).x-.5)*.0065;
      paint=vec4(col,1.);
    }`;

  function create() {
    const canvas=document.createElement('canvas');
    const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,depth:false,stencil:false,
      failIfMajorPerformanceCaveat:true,premultipliedAlpha:false,preserveDrawingBuffer:false});
    if(!gl)return null;
    const dispose=()=>gl.getExtension('WEBGL_lose_context')?.loseContext();
    const info=gl.getExtension('WEBGL_debug_renderer_info');
    if(info&&/swiftshader|llvmpipe|software renderer/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL))) {
      dispose();
      return null;
    }
    const parallel=gl.getExtension('KHR_parallel_shader_compile');
    const programs=[];
    function program(vs,fs){
      const p=gl.createProgram();
      for(const [type,source] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]){
        const s=gl.createShader(type);
        gl.shaderSource(s,source);
        gl.compileShader(s);
        gl.attachShader(p,s);
        gl.deleteShader(s);
      }
      gl.linkProgram(p);
      const entry={p};
      programs.push(entry);
      return entry;
    }
    const oval=program(ribbons,light);
    const land=program(triangle,coast),display=program(triangle,finalPass);
    const T=gl.TEXTURE_2D,F=gl.FRAMEBUFFER;
    gl.flush();
    const sampler=['seed','farRange','nearRange','west','east','sky','hills'];
    const images=[],frames=[];
    const locs='phase lens size notes[0] farSite nearSite leftBank rightBank detail';
    function configure(shader) {
      const p=shader.p;
      if(!gl.getProgramParameter(p,gl.LINK_STATUS)){
        const log=gl.getAttachedShaders(p).map(s=>gl.getShaderInfoLog(s));
        throw Error(log.join(' ')+gl.getProgramInfoLog(p));
      }
      gl.useProgram(p);
      for(const key of locs.split(' '))shader[key.split('[')[0]]=gl.getUniformLocation(p,key);
      sampler.forEach((key,i)=>gl.uniform1i(gl.getUniformLocation(p,key),i));
    }
    function bind(unit) {
      gl.activeTexture(gl.TEXTURE0+unit);
      gl.bindTexture(T,images[unit]);
    }
    for(let i=0;i<sampler.length;i++){
      images.push(gl.createTexture());
      bind(i);
      gl.texParameteri(T,gl.TEXTURE_MIN_FILTER,i===0||i>4?gl.LINEAR_MIPMAP_LINEAR:gl.LINEAR);
      gl.texParameteri(T,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      gl.texParameteri(T,gl.TEXTURE_WRAP_S,i===0?gl.REPEAT:gl.CLAMP_TO_EDGE);
      gl.texParameteri(T,gl.TEXTURE_WRAP_T,i===0?gl.REPEAT:gl.CLAMP_TO_EDGE);
      if(i>=5)frames.push(gl.createFramebuffer());
    }
    bind(0);
    const noise=new Uint32Array(65536);
    let wave=138522127;
    for(let i=0;i<noise.length;i++){
      wave^=wave<<13;wave^=wave>>>17;wave^=wave<<5;
      noise[i]=wave;
    }
    gl.texImage2D(T,0,gl.RGBA,256,256,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(noise.buffer));
    gl.generateMipmap(T);
    let ready=false,begun=0,plates=null;
    const levels=new Float32Array(16);
    function draw(c,f,tiles,pose) {
      if(gl.isContextLost())return false;
      if(!ready){
        const now=performance.now();
        if(!begun)begun=now;
        if(!f.fixed&&parallel&&f.entering&&now-begun<1150&&
          programs.some(s=>!gl.getProgramParameter(s.p,parallel.COMPLETION_STATUS_KHR)))return null;
        for(const view of programs)configure(view);
        ready=true;
      }
      if(tiles!==plates) {
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
        for(const [i,key] of ['far','near','left','right'].entries()){
          bind(i+1);
          gl.texImage2D(T,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,tiles[key]);
        }
        plates=tiles;
      }
      const {w,h}=f;
      const t=f.reduce?0:(f.time||0),shift=Math.sin(f.spin||0);
      const detail=f.fixed?1:(f.detail||1),dpr=f.pixelRatio||f.dpr||1;
      const k=f.fixed?dpr:Math.min(dpr,Math.sqrt(1610000/(w*h)));
      const W=Math.max(2,Math.round(w*k)),H=Math.max(2,Math.round(h*k));
      const K=Math.max(2,Math.ceil(H*.81));
      if(canvas.width!==W||canvas.height!==H){
        canvas.width=W;canvas.height=H;
        for(const [i,frame] of frames.entries()) {
          bind(i+5);
          gl.texImage2D(T,0,gl.RGBA,W,K,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
          gl.bindFramebuffer(F,frame);
          gl.framebufferTexture2D(F,gl.COLOR_ATTACHMENT0,T,images[i+5],0);
          if(gl.checkFramebufferStatus(F)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Sky target');
        }
        gl.bindFramebuffer(F,null);
      }
      const shore=pose.shore/h;
      const centre=(pose.far[0]+pose.near[0]+.5*(pose.far[2]+pose.near[2]))*.5/w;
      const gain=1+((f.zoom||1)-1)*.35;
      levels.fill(0);
      let pulse=0;
      if(!f.reduce&&f.mode!=='off') {
        for(const hit of f.hits||[]){
          const j=hit.id*2,age=hit.age||0;
          const value=(hit.velocity??.72)*(hit.live?1.27:.66)*Math.exp(-age*(hit.voice===15?6.7:2.91));
          if(value>levels[j]){levels[j]=value;levels[j+1]=age;}
        }
        for(let i=0;i<8;i++){
          levels[2*i]=Math.min(1.48,Math.max(levels[2*i],(f.energy?.[i]||0)*.62)+(f.focus===i?.36:0));
          pulse+=levels[2*i];
        }
      }
      pulse=Math.min(1.5,pulse*.48);
      function start(view) {
        gl.useProgram(view.p);
        gl.uniform4f(view.lens,w/h,shore,centre,gain);
        gl.uniform4f(view.phase,t,f.x||0,pulse,shift);
        gl.uniform2f(view.size,W,H);
      }
      function rect(location,box) {
        gl.uniform4f(location,box[0]/w,box[1]/h,box[2]/w,box[3]/h);
      }
      // The first pass is the sky only, keeping the glow above the peaks.
      gl.viewport(0,0,W,K);
      gl.bindFramebuffer(F,frames[0]);
      gl.clearColor(0,0,0,1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      start(oval);
      gl.uniform2fv(oval.notes,levels);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE,gl.ONE);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,1026,detail<.52?3:4);
      gl.disable(gl.BLEND);
      gl.bindFramebuffer(F,frames[1]);
      bind(5);gl.generateMipmap(T);
      start(land);
      rect(land.farSite,pose.far);rect(land.nearSite,pose.near);
      gl.drawArrays(gl.TRIANGLES,0,3);
      gl.bindFramebuffer(F,null);
      bind(6);gl.generateMipmap(T);
      gl.viewport(0,0,W,H);
      start(display);
      gl.uniform1f(display.detail,detail);
      rect(display.leftBank,pose.left);rect(display.rightBank,pose.right);
      gl.drawArrays(gl.TRIANGLES,0,3);
      c.drawImage(canvas,0,0,w,h);
      return true;
    }
    return {draw,dispose};
  }
  root.OrbitaBoreal=create;
})(window);
