/* The observatory at the edge of the caldera. All surfaces and orbital
   geometry are baked locally on resize. Time, including a movie seek,
   determines the wind, camera drift and guide stars independently. */
(function observatory(root) {
  'use strict';
  const {abs,sin,cos,min,max,sqrt,floor,ceil,exp,PI}=Math, tau=2*PI;
  const sat=x=>x<0?0:x>1?1:x;
  const mix=(a,b,t)=>a+(b-a)*t;
  function ramp(a,b,x) {
    const t=(x-a)/(b-a);
    return t<=0?0:t>=1?1:t*t*(3-2*t);
  }
  const sq=x=>x*x;
  function seed(n) {
    return ()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);
  }
  let table;
  function noise(x,y) {
    const i=floor(x),j=floor(y),u=x-i,v=y-j;
    const a=u*u*(3-2*u),b=v*v*(3-2*v);
    const k=(i+j*193)&65535;
    return (table[k]*(1-a)+table[k+1]*a)*(1-b)+(table[k+193]*(1-a)+table[k+194]*a)*b;
  }
  // Integer latitudes use one lattice row. For terrain on scanlines
  // with a shared latitude the vertical interpolation weights are fixed.
  function lane(x,j) {
    const i=floor(x),u=x-i,a=u*u*(3-2*u),k=(i+j*193)&65535;
    return table[k]*(1-a)+table[k+1]*a;
  }
  function slice(y) {
    const j=floor(y),v=y-j,b=v*v*(3-2*v),row=j*193;
    return x=>{
      const i=floor(x),u=x-i,a=u*u*(3-2*u),k=(i+row)&65535;
      return (table[k]*(1-a)+table[k+1]*a)*(1-b)+(table[k+193]*(1-a)+table[k+194]*a)*b;
    };
  }
  function fbm(x,y,n=4) {
    let a=.52,v=a*noise(x,y);
    for(let i=1;i<n;i++) {
      const u=x;
      x=1.87*u-1.02*y-12; y=1.02*u+1.87*y+39; a*=.52;
      v+=a*noise(x,y);
    }
    return v;
  }
  function layer(width,height,x=0,y=0,opaque=false) {
    const canvas=root.document?document.createElement('canvas'):new OffscreenCanvas(1,1);
    canvas.width=ceil(width);canvas.height=ceil(height);
    const c=canvas.getContext('2d',{alpha:!opaque,willReadFrequently:!!raster});
    c.translate(-x,-y);
    return {canvas,c,x,y};
  }
  function rect(s,a,b,e,f,opaque=false) {
    const x=floor(a*s.w),y=floor(b*s.h);
    const l=layer(ceil(e*s.w)-x,ceil(f*s.h)-y,x,y,opaque);
    l.scale=s.scale||1;return l;
  }
  // Fine silhouettes and machinery use the output grid. Distant relief
  // is deliberately softer. Separate density limits keep a 4K viewport
  // from multiplying the bake time and cache storage of every layer.
  function grid(s,k,area) {
    const scale=min(k,sqrt(area/(s.w*s.h)));
    return {...s,scale,w:s.w*scale,h:s.h*scale};
  }
  function release(l){
    if(l.canvas.close)l.canvas.close();
    else l.canvas.width=l.canvas.height=1;
  }
  function stops(g,list){for(const [v,col] of list)g.addColorStop(v,col);return g;}
  function glow(c,x,y,r,color) {
    const g=c.createRadialGradient(x,y,0,x,y,r);
    stops(g,[[0,color+'ff'],[.075,color+'b5'],[.24,color+'50'],[.55,color+'12'],[1,color+'00']]);
    c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r);
  }
  function disk(c,x,y,r,color) {
    c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,tau);c.fill();
  }
  function smear(c,x,y,r,t,color) {
    c.save();c.translate(x,y);c.scale(r,t);glow(c,0,0,1,color);c.restore();
  }

  // Bake the same optical and terrain fields on a worker GPU when
  // available. The context lives for just this bake. Each result is read
  // into the same 2D layers as the CPU path, so display and replay never
  // depend on a worker-owned GPU resource after transfer.
  let raster;
  function accelerator() {
    if(root.document||typeof OffscreenCanvas!=='function')return;
    let gl,buffer,program;
    try {
      gl=new OffscreenCanvas(1,1).getContext('webgl2',{alpha:false,antialias:false,
        depth:false,stencil:false,failIfMajorPerformanceCaveat:true});
    } catch {return;}
    if(!gl)return;
    const shaders=[],textures=[];
    function dispose(){
      if(gl.isContextLost())return;
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
      gl.useProgram(null);
      if(buffer)gl.deleteFramebuffer(buffer);
      for(const tex of textures)gl.deleteTexture(tex);
      if(program)gl.deleteProgram(program);
      for(const shader of shaders)gl.deleteShader(shader);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
    try {
      const ext=gl.getExtension('WEBGL_debug_renderer_info');
      if(ext&&/swiftshader|llvmpipe/i.test(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL))) {
        dispose();return;
      }
      const vertex=`#version 300 es
        void main(){
          gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);
        }`;
      const preamble=`#version 300 es
        precision highp float;
        precision highp int;
        precision highp sampler2D;
        uniform sampler2D lattice,curve,field;
        // Resolution, horizon x, aspect-dependent framing.
        uniform vec4 world,area,params;
        out vec4 result;
        float sat(float x){return clamp(x,0.,1.);}
        float sq(float x){return x*x;}
        float ease(float x){return x*x*(3.-2.*x);}
        float ramp(float a,float b,float x){return ease(sat((x-a)/(b-a)));}
        float sampleAt(int k){return texelFetch(lattice,ivec2(k&255,(k>>8)&255),0).r;}
        float lane(float x,int j){
          int i=int(floor(x)),k=i+193*j;
          return mix(sampleAt(k),sampleAt(k+1),ease(fract(x)));
        }
        float mist(float x,float y){
          ivec2 ij=ivec2(floor(vec2(x,y)));
          float a=ease(fract(x)),b=ease(fract(y));
          int k=ij.x+193*ij.y;
          return mix(mix(sampleAt(k),sampleAt(k+1),a),mix(sampleAt(k+193),sampleAt(k+194),a),b);
        }
        float fbm(float x,float y,int n){
          float a=.52,v=a*mist(x,y);
          for(int i=1;i<n;i++){
            float u=x;x=1.87*u-1.02*y-12.;y=1.02*u+1.87*y+39.;a*=.52;
            v+=a*mist(x,y);
          }
          return v;
        }
        // Uncorrelated dithering independent of tile order and thread count.
        float grain(ivec2 p){
          uint a=uint(p.x)+65537u*uint(p.y);
          a=(a^(a>>16))*0x7feb352du;
          a=(a^(a>>15))*0x846ca68bu;
          return float(a^(a>>16))*(1./4294967296.);
        }
        vec4 row(int i){return texelFetch(curve,ivec2(i,0),0);}
      `;
      function compile(type,src) {
        const shader=gl.createShader(type);
        shaders.push(shader);
        gl.shaderSource(shader,src);gl.compileShader(shader);
        return shader;
      }
      // Safari can serialize program links in a worker. Uniform dispatch
      // lets the nine fields share one pipeline and avoids repeated links.
      const stages={dawn:0,haze:1,rays:2,planet:3,glacier:4,cliff:5,cliffLight:6,folds:7,ridge:8};
      const vs=compile(gl.VERTEX_SHADER,vertex);
      const fs=compile(gl.FRAGMENT_SHADER,preamble+`
        uniform int pass;
        // Two normalized 16-bit channels keep both relief fields in
        // ordinary RGBA8. Every pass can reuse the same Metal pipeline.
        vec4 packField(vec2 f){
          vec2 n=floor(clamp(f,0.,1.)*65535.+.5);
          return vec4(floor(n/256.),mod(n,256.))/255.;
        }
        vec2 unpackField(ivec2 ij){
          vec4 n=texelFetch(field,ij,0);
          return (256.*n.xy+n.zw)*(1./257.);
        }
        float band(float x,float y,float a,float b){return 1./(1.+a*x*x+b*y*y);}
        void paintDawn(){
          vec2 pos=(area.xy+gl_FragCoord.xy*params.xy/area.zw)/world.xy;
          float u=pos.x,v=pos.y;
          float dx=(u-world.z)*world.x/world.y,dy=v-params.z;
          float veil=ramp(.49,.16,v),stratum=ramp(.12,.34,v)*ramp(.59,.47,v);
          float galaxy=fbm(4.*u+1.,6.*v,4)+.26*fbm(12.*u+9.,13.*v,4);
          float nebula=band(u-.79+.52*v+.19*galaxy,0.,42.,0.)*(.55+.78*galaxy)*veil;
          float air=sat((fbm(6.*u+4.,33.*v+galaxy*1.2,4)+.22)*1.6)*stratum;
          float dawn=band(dx,dy,24.,98.);
          vec3 tone=vec3(8,20,36)*nebula+vec3(82,43,12)*dawn
            +vec3(34,22,8)*band(dx,dy,4.,64.)+vec3(26,22,11)*band(dx,dy,104.,362.)
            +air*(vec3(22,14,24)+vec3(55,31,14)*dawn)+vec3(0,6,14)*band(dx,dy,4.6,4.5);
          result=vec4(tone/255.,1.);
        }
        void paintHaze(){
          vec2 uv=(gl_FragCoord.xy-.5)/area.zw;
          float u=uv.x,v=uv.y,b=fbm(u*6.,v*2.-4.,4);
          float x=u+.02*b,y=v+.18*b+.04*mist(u*31.,v*7.);
          float f=sat(1.-sq((y-.5)*2.1));
          float t=sat(.71+fbm(8.*x,5.*y,4)+.55*mist(17.*u,11.*y)+.17*mist(76.*u,39.*y));
          result=vec4((vec3(207,168,148)+vec3(44,62,69)*t)/255.,
            t*f*sat(8.*v*(1.-v))*ramp(0.,.19,u)*ramp(1.,.83,u));
        }
        void paintRays(){
          vec2 p=gl_FragCoord.xy/area.zw-vec2(.5,.33);
          float x=p.x,y=p.y,d=x*x+.189*y*y,a=atan(x,y*.435);
          float fan=.61*lane(13.*a,81)+.36*lane(39.*a,18)+.27*lane(86.*a,25);
          float pressure=exp(-d*9.)*ramp(.3,.06,d);
          float shafts=ramp(-.18,.063,y)*(.49+.498*fan);
          float light=.35/(1.+d*565.)+.24*pressure*shafts+.12*fan*exp(-d*27.);
          result=vec4(1.,(128.+87.*exp(-d*156.))/255.,(55.+109.*exp(-d*272.))/255.,
            sat(light)*ramp(.661,.418,y)*ramp(-.319,-.093,y));
        }
        float clouds(float x,float y){
          float a=x-.49,b=(y+.041)*1.7;
          float d=a*a+b*b,g=sq(x+.47)+sq(1.9*y-.46);
          float theta=d<.144?4.8*exp(-49.*d):g<.075?-3.4*exp(-97.*g):0.;
          if(abs(theta)>.004) {
            if(theta<0.){a=x+.47;b=(y-.242)*1.9;}
            float c=cos(theta),s=sin(theta);
            x+=a*c+b*s-a;y+=(b*c-a*s-b)*.571;
          }
          float p=fbm(4.6*x,11.*y+3.4,3);
          float q=fbm(12.*x+p,29.*y+p,3);
          float z=y+.018*p+.019*q+.003*mist(x*72.,y*46.);
          return lane(z*9.,8)*.87+lane(z*22.,38)*.36+lane(z*51.,27)*.26+
            lane(z*122.,113)*.14+lane(z*313.,15)*.096+.26*p+.37*q+.055*mist(95.*x,306.*y);
        }
        void paintPlanet(){
          vec2 pos=gl_FragCoord.xy+area.xy;
          vec2 uv=(pos-params.xy)/params.z;
          const float opening=.264;
          float cs=sqrt(1.-sq(opening)),ca=cos(params.w),sa=sin(params.w);
          mat2 turn=mat2(ca,-sa,sa,ca);
          vec2 p=turn*uv;
          vec2 lit=turn*vec2(.633,.47);
          float sz=-sqrt(1.-dot(lit,lit)),ld=-lit.y*cs+sz*opening;
          float x=p.x,y=p.y,d=dot(uv,uv),along=y/opening,rs=x*x+along*along;
          bool bands=rs<5.02&&rs>1.36&&(y>0.||d>1.);
          if(d>1.08&&!bands){result=vec4(0.);return;}
          float limb=abs(d-1.),sun=dot(p,lit),arc=sat(.56+.58*sun);
          vec3 rgb=vec3(0.);
          float alpha=0.;
          if(d<1.){
            float z=sqrt(1.-d),lat=opening*z-cs*y,lon=atan(x,opening*y+cs*z);
            float light=sun+z*sz;
            float belt=sat(.51+.69*clouds(lon,lat)),tint=.3+1.15*belt;
            float direct=ramp(-.134,.31,light)*(.62+.51*max(0.,light));
            float amber=ramp(-.34,.1,light);
            if(lat>0.&&light>-.24){
              float offset=-lat/ld;
              int k=int(3072.*(sqrt(1.+offset*offset+2.*offset*light)-1.)+.5);
              float shadow=row(clamp(k,0,4095)).x;
              direct*=1.-.88*shadow;amber*=1.-.67*shadow;
            }
            float azure=5.+29.*(.357+.45*(1.-z)+.12*y)*tint;
            float milky=.33+.73*belt;
            rgb=vec3(5,10,24)+azure*vec3(.55,1.,1.52)
              +direct*(vec3(161,66,26)+milky*vec3(97,131,95))+amber*vec3(48.*tint,18.*tint,6.)
              +sq(1.-z)*(vec3(22,53,75)+arc*vec3(55,33,20))
              +vec3(.33,.52,.72)*(grain(ivec2(gl_FragCoord.xy))-.5)*8.;
            alpha=1.;
          }
          if(limb<.08){
            float edge=(.58*exp(-limb*136.)+.42*exp(-limb*40.))*(.28+.93*arc);
            rgb+=(d<1.?edge:edge/max(edge,.001))*(vec3(92,160,243)+arc*vec3(158,75,0));
            if(d>=1.)alpha=edge;
          }
          if(bands){
            float t=sqrt(rs),mu=sun+along*cs*sz;
            float shade=mu<0.?ramp(.975,1.14,rs-mu*mu):1.;
            float k=(t-1.)*3072.;
            int i=int(floor(k));
            float base=mix(row(i).y,row(i+1).y,fract(k));
            float density=mix(base,row(i).x,.64*sq(x/t))*(.68+.32*shade);
            float value=174.+78.*shade+23.*lane(t*46.,961)+10.*lane(t*77.,24);
            alpha=alpha*(1.-density)+density;
            rgb=mix(rgb,value*(vec3(.34,.45,.58)+shade*vec3(.66,.37,.1)),density/max(alpha,.00001));
          }
          result=vec4(rgb/255.,sat(alpha)*(1.-.78*ramp(.19,.62,pos.y/world.y)));
        }
        void paintGlacier(){
          vec2 pos=gl_FragCoord.xy-.5;
          float d=.597*pos.y/area.w,v=d+.56;
          float u=(pos.x*params.x/area.z+area.x)/world.x,ratio=world.x/world.y;
          float dx=(u-world.z)*ratio;
          if(abs(dx)>1.35||u<-.06||u>1.06||v>1.09||(v>.914&&abs(u-.5)>.331)){
            result=vec4(vec3(8,15,36)/255.,ramp(.565,.62,v));return;
          }
          float z=1./(d+.063),fog=exp(-d*13.),loss=ramp(.72,1.14,v);
          float bend=(.285*d*sin(d*14.+1.4)-.12*d+.014*sin(d*29.)+.009*sin(d*61.))*min(1.,ratio*1.35);
          float x=(dx-bend)*z;
          float turbulence=mist(dx*z*1.9,z*.82)+mist(dx*z*4.3,z*3.)*.35;
          float folds=mist(dx*z*7.+turbulence,z*3.+turbulence)+.52*mist(x*15.,z*12.);
          float grains=mist(49.*x,z*24.)+.42*mist(x*101.,z*59.);
          float ux=dx*z*(3.26+2.16*world.w)+.39*turbulence+.166*folds;
          float uy=-log(d+.063)*3.95*1.85+.22*turbulence+.092*folds+.025*grains;
          int ix=int(floor(ux)),iy=int(floor(uy));
          float first=8.,next=9.,reflection=0.;
          for(int l=iy-1;l<=iy+1;l++)for(int n=ix-1;n<=ix+1;n++){
            int k=l*59+n;
            float a=ux-float(n)-.5-.46*sampleAt(k),b=uy-float(l)-.5-.46*sampleAt(k+347);
            float dist=a*a+b*b;
            if(dist<first){next=first;first=dist;reflection=sampleAt(k+62);}
            else if(dist<next)next=dist;
          }
          float diff=next-first;
          float crack=sat(1.-diff*31.),edge=sat(1.-abs(diff-.053)*21.);
          float wind=mist(dx*z*26.,z*3.);
          float snow=sat(.29+.46*turbulence+.37*folds+.18*grains+.24*wind);
          float channel=abs(x+turbulence*.071+.024*folds+.006*grains)*(1.+.29*world.w);
          float hollow=ramp(.132,.061,channel);
          float rim=ramp(.176,.081,channel)-hollow;
          float plate=.32+.21*reflection+.43*snow+.22*edge-.29*crack;
          float shade=plate*(1.-.86*hollow)+.055*grains+.05*folds+.04*wind+.21*rim;
          float reflected=exp(-sq(dx/(.022+d*.46))-d*3.91);
          float spark=reflected*sat(.28+.86*reflection+.38*grains+.47*folds+1.62*edge);
          float wave=.65+.23*mist(x*11.,z*42.)+.22*grains;
          float river=hollow*wave*exp(-d*4.67)*ramp(.162,.023,abs(dx));
          float shine=.68*reflected+.67*spark+1.27*river;
          float heat=.64*exp(-sq(dx)*7.4-d*5.)+.15*fog;
          float color=(1.-loss*.82)*(.92+.12*grain(ivec2(pos)))*ramp(1.35,.352,abs(dx));
          vec3 tone=vec3(53,124,154)*shade+vec3(178,56,11)*heat+vec3(204,126,54)*shine
            +vec3(58,45,49)*fog+vec3(0,47,75)*hollow*wave+vec3(0,37,38)*rim;
          result=vec4((vec3(5,15,36)+color*tone)/255.,ramp(.563,.619,v));
        }
        float facet(float x,float y) {
          float a=fract(x),b=fract(y);
          int k=int(floor(x))+193*int(floor(y));
          return a+b<1.? (1.-a-b)*sampleAt(k)+a*sampleAt(k+1)+b*sampleAt(k+193)
            :(a+b-1.)*sampleAt(k+194)+(1.-a)*sampleAt(k+193)+(1.-b)*sampleAt(k+1);
        }
        // Store the fractured rock height and depth for finite differences.
        void paintCliff(){
          result=vec4(0.);
          int kind=int(params.x);
          bool mid=kind==0,east=kind==2;
          vec2 pos=gl_FragCoord.xy-.5;
          float w=world.x,h=world.y;
          float y=(pos.y+area.y)/h,u=(pos.x+area.x)/w,s=u<world.z?1.:-1.;
          float foot=row(int(pos.x)).y;
          if(mid&&y>foot+.014)return;
          float a=u*w/h+params.x*11.;
          float z=mid?s*(y-.65)*.18:east?.036*ramp(.69,.763,y)-.044*ramp(.798,1.036,y):.07*(y-.74);
          bool lip=east&&u<.72&&y>.678;
          float x=pos.x-w*z+(lip?h*(.021*facet(13.*a,43.*y)+.007*facet(y*109.,a*117.)):0.);
          int xi=int(clamp(floor(x),0.,area.z-2.));
          float d=y-mix(row(xi).x,row(xi+1).x,sat(x-float(xi)));
          if(d<-.012)return;
          float shear=mist(19.*a,14.*y)*.005+mist(41.*a,33.*y)*.002;
          d+=shear;
          if(d<=0.)return;
          float o=a+(y-.7)*(.22*s-.067)+shear,q=y+s*a*.137+mist(7.*a,8.*y)*.043;
          float warp=facet(13.*o,q*4.);
          float fault=facet(23.*o+warp*.37,7.*q-2.8*o);
          float ledge=facet(9.*a,31.*q)+.34*facet(24.*a,51.*q);
          float flutes=facet(o*49.+q*7.,fault*.76+q*12.);
          float crack=abs(fault-.29*flutes);
          float grit=facet(97.*o,41.*q)+.55*facet(167.*o-23.*q,129.*q);
          float shelf=sat(4.*ledge+.5);
          float value=.093*warp+.054*(1.-abs(fault))+.024*flutes+.0075*grit+
            .022*sat(crack*8.)+(mid?.004:.006)*shelf+.012*ledge;
          result=packField(vec2(.5+2.*value,d));
        }
        vec2 ledge(ivec2 ij){
          vec2 f=unpackField(ij);
          return vec2((f.x-.5)*.5,f.y);
        }
        void paintCliffLight(){
          ivec2 ij=ivec2(gl_FragCoord.xy);
          vec2 here=ledge(ij);
          if(here.y<=0.){result=vec4(0.);return;}
          float value=here.x,d=here.y;
          vec2 left=ledge(ivec2(max(ij.x-1,0),ij.y));
          vec2 above=ledge(ivec2(ij.x,max(ij.y-1,0)));
          bool mid=params.x==0.;
          float w=world.x,h=world.y;
          float y=(float(ij.y)+area.y)/h,u=(float(ij.x)+area.x)/w,s=u<world.z?1.:-1.;
          float dx=left.y>0.?(value-left.x)*h:0.,dy=above.y>0.?(value-above.x)*h:0.;
          float inv=inversesqrt(1.+dx*dx+dy*dy);
          float slope=(-dx*s+.37*dy-.42)*inv;
          float top=sat(.24+(.86*dy+.33)*inv);
          float edge=sat(1.-d*(mid?39.:45.));
          float fleck=grain(ij+ivec2(int(params.x)*217,0));
          float ambient=sat(.32+2.9*value+.121*fleck+.39*edge);
          // The running shadow equals the largest preceding height minus
          // distance attenuation. No height in the field can exceed .23.
          float shade=-1.,attenuation=0.;
          for(int k=ij.y-1;k>=0;k--){
            vec2 prior=ledge(ivec2(ij.x,k));
            if(prior.y<=0.)continue;
            shade=max(shade,prior.x-attenuation);
            attenuation+=1.4/h;
            if(shade+attenuation>=.23)break;
          }
          if(shade<-.5)shade=value;
          float shadow=sat(.31+4.4*(value-shade)+.21*ambient);
          float face=sat(.52+.51*slope+.29*ambient);
          float lit=ramp(.15,.83,slope)*(.07+.64*shadow+.42*ambient);
          float skylight=sat(.12+.46*ambient+.37*top+.21*shadow);
          float cap=sat(.13+.69*edge+.49*top+.12*fleck);
          float snow=cap*cap*skylight;
          float ice=(.46*top+.23*face+.16*inv+.12*fleck)*skylight;
          float sun=(lit+.54*edge)*ramp(mid?.18:.12,.003,d)*(.47+.53*fleck);
          float bounce=mid?.47+.65*ice:.39*ice;
          float tone=(mid?.39:.31)*bounce+snow*(mid?.6:.47)+ice*(mid?.58:.31);
          float fog=mid?ramp(.42,.73,y)/(1.+sq((u-world.z)*5.5)):0.;
          float haze=mid?ramp(.048,-.008,row(ij.x).y-y):0.;
          float dark=mid?1.:.99-.75*ramp(.72,1.01,y);
          float cool=tone*dark*(.79+.29*fleck),gold=sun*(mid?.83:.99)*dark;
          vec3 rgb=vec3(3,8,17)+vec3(36,87,151)*cool+vec3(179,108,57)*gold
            +vec3(105,64,51)*fog+vec3(23,29,32)*haze;
          result=vec4(rgb/255.,sat(d*h)*(mid?ramp(-.001,.008,row(ij.x).y-y):1.));
        }
        // Project the rift, then resolve visible strips front to back.
        void paintFolds(){
          float w=world.x,h=world.y;
          float index=params.x,z=(gl_FragCoord.y-.5)/params.y;
          bool distant=index<.5;
          float u=(gl_FragCoord.x-.5+area.x)/w;
          float advance=1.-.84*pow(z,1.18),cut=sat(z*14.)*(.86+.14*cos(z*12.));
          float down=.314*z+.05*z*z;
          vec4 profile=row(int(gl_FragCoord.x));
          float q=u+profile.z*down+.007*mist(14.*u,z*2.85)*cut;
          float t=clamp(q*w-area.x,0.,area.z-1.);
          int k=int(floor(t));
          vec2 shape=mix(row(k).xy,row(min(k+1,int(area.z-1.))).xy,fract(t));
          float height=shape.x+(1.-.72*z)*shape.y;
          float a=(distant?23.:16.)*(w/h)*q+index*14.+.49*mist(11.*u+index,z*3.);
          float f=mist(a,z*2.6)+.52*mist(a*2.15+30.,z*5.1)+.28*mist(a*5.31,z*14.)+.13*mist(a*11.,z*39.);
          float cliff=1.-abs(f),fine=.052*mist(a*23.,z*72.);
          float detail=(cliff-.38+fine)*(distant?.019:.032)*(1.-.23*world.w)*cut;
          float relief=height*advance-params.w*z+detail;
          result=packField(vec2(relief+.25,(cliff+fine+1.)/2.1));
        }
        vec4 fold(int i,int j){
          vec2 f=unpackField(ivec2(i,j));
          float r=f.x-.25;
          return vec4(r,f.y*2.1-1.,ceil((params.z-r)*world.y)-area.y,row(i).w);
        }
        vec3 light(int i,int j,vec4 current,vec4 prior){
          float w=world.x,h=world.y,u=(float(i)+area.x)/w;
          bool distant=params.x<.5;
          float slope=(fold(min(int(area.z)-1,i+1),j).x-fold(max(0,i-1),j).x)*h*.5;
          float diff=j>0?(prior.x-current.x)*params.y/params.w*.29:.45;
          float inv=inversesqrt(1.+slope*slope+diff*diff);
          float facing=((u<world.z?-1.:1.)*slope*.88-.04-.54*diff)*inv;
          float frost=sat(.42+inv*.68+.27*current.y-abs(slope)*.21-abs(diff)*.15);
          float edge=sat((current.x-.09)*6.5)*frost;
          float ice=sat(.27*current.y+frost*.56+edge*.44+inv*.17);
          float sun=sq(sat(.12+facing*1.75))*(.45+.56*frost)*(.48+.65*ice);
          float y=(current.z+area.y)/h;
          float haze=1./(1.+sq(5.*(u-world.z)*max(1.38,w/h))+sq((y-.53)*8.6));
          float fog=sq(sat(1.-(current.w-y)/(distant?.128:.155)));
          float cold=ice*(.65+inv*.29+.096*grain(ivec2(i,j)));
          float warm=(distant?.75:1.19)*sun;
          vec3 tone=(distant?vec3(86,56,83):vec3(12,27,49))
            +fog*(distant?vec3(79,36,40):vec3(55,55,48))+cold*vec3(51,80,103)+warm*vec3(162,94,45);
          tone=mix(tone,vec3(303,159,121),(distant?.81:.71)*haze);
          return distant?tone-vec3(0,9,23):tone;
        }
        void paintRidge(){
          result=vec4(0.);
          int i=int(gl_FragCoord.x),rows=int(params.y);
          float y=gl_FragCoord.y-.5;
          vec4 lower=fold(i,rows);
          float bottom=lower.w*world.y+2.-area.y;
          if(y>bottom)return;
          for(int j=rows;j>=0;j--){
            vec4 upper=fold(i,max(0,j-1));
            if(lower.z>=y&&upper.z<=y){
              vec3 rgb=light(i,j,lower,upper);
              if(y<lower.z) {
                for(int k=j-1;k>=0;k--){
                  vec4 prior=fold(i,max(0,k-1));
                  if(upper.z>=0.&&prior.z<=upper.z&&prior.z<=bottom&&prior.z<area.w){
                    float t=(y-fold(i,j-1).z)/(lower.z-fold(i,j-1).z);
                    rgb=mix(light(i,k,upper,prior),rgb,t);
                    break;
                  }
                  upper=prior;
                }
              }
              float fog=ramp(lower.w+.002,lower.w-.011,(y+area.y)/world.y);
              result=vec4((rgb+9.*(grain(ivec2(gl_FragCoord.xy))-.5))/255.,fog);
              return;
            }
            lower=upper;
          }
        }
        void main(){
          if(pass==0)paintDawn();
          else if(pass==1)paintHaze();
          else if(pass==2)paintRays();
          else if(pass==3)paintPlanet();
          else if(pass==4)paintGlacier();
          else if(pass==5)paintCliff();
          else if(pass==6)paintCliffLight();
          else if(pass==7)paintFolds();
          else if(pass==8)paintRidge();
        }`);
      program=gl.createProgram();
      gl.attachShader(program,vs);gl.attachShader(program,fs);
      gl.linkProgram(program);
      buffer=gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER,buffer);
      gl.disable(gl.DITHER);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);
      for(let i=0;i<4;i++){
        const tex=gl.createTexture();
        textures.push(tex);
        gl.activeTexture(gl.TEXTURE0+i);
        gl.bindTexture(gl.TEXTURE_2D,tex);
        for(const tag of [gl.TEXTURE_MAG_FILTER,gl.TEXTURE_MIN_FILTER])gl.texParameteri(gl.TEXTURE_2D,tag,gl.NEAREST);
        for(const tag of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,tag,gl.CLAMP_TO_EDGE);
      }
      gl.activeTexture(gl.TEXTURE0);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.R32F,256,256,0,gl.RED,gl.FLOAT,table.subarray(0,65536));
      if(!gl.getProgramParameter(program,gl.LINK_STATUS)){
        throw Error(gl.getShaderInfoLog(fs)||gl.getProgramInfoLog(program));
      }
      gl.useProgram(program);
      const loc={};
      for(const key of ['lattice','pass','curve','field','world','area','params']){
        loc[key]=gl.getUniformLocation(program,key);
      }
      gl.uniform1i(loc.lattice,0);
      function draw(name,s,out,x=0,y=0,params=[0,0,0,0],profile) {
        const {width:w,height:h,data}=out;
        if(profile){
          gl.activeTexture(gl.TEXTURE1);
          gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA32F,profile.length/4,1,0,gl.RGBA,gl.FLOAT,profile);
        }
        const target=data?3:2;
        gl.activeTexture(gl.TEXTURE0+target);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
        gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,textures[target],0);
        // The second pass reads the previous field and its profile.
        // Never bind the active target as the source of a sampler.
        const lighting=name==='cliffLight'||name==='ridge';
        gl.uniform1i(loc.pass,stages[name]);
        gl.uniform1i(loc.curve,profile||lighting?1:0);
        gl.uniform1i(loc.field,lighting?2:0);
        gl.uniform4f(loc.world,s.w,s.h,s.sx,s.tall);
        gl.uniform4f(loc.area,x,y,w,h);
        gl.uniform4fv(loc.params,params);
        gl.viewport(0,0,w,h);
        gl.drawArrays(gl.TRIANGLES,0,3);
        if(data){
          gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(data.buffer));
          if(gl.isContextLost()||gl.getError()!==gl.NO_ERROR)throw Error('Layer unavailable');
        }
      }
      return {draw,dispose};
    } catch(error) {
      dispose();
      console.warn('Using procedural 2D layers',error);
    }
  }

  // A cool, starry zenith and warm suspended ice close to the terminator.
  function dawn(s) {
    const {w,h,sx,sy,sky:A}=s,{c,x,y,canvas}=A;
    const W=canvas.width,H=canvas.height;
    const gradient=c.createLinearGradient(0,-.12*h,0,.68*h);
    stops(gradient,[[0,'#020514'],[.17,'#030d21'],[.38,'#0e203c'],[.55,'#23345a'],[.67,'#574265'],[.736,'#86506b'],[.824,'#bb5d55'],[.88,'#ac5655'],[1,'#563c55']]);
    c.fillStyle=gradient;c.fillRect(x,y,W,H);
    const r=seed(1262);
    const m=layer(min(345,ceil(W*.39)),min(191,ceil(H*.36)));
    const img=m.c.createImageData(m.canvas.width,m.canvas.height),p=img.data;
    const band=(dx,dy,k,t)=>1/(1+k*dx*dx+t*dy*dy);
    if(raster)raster.draw('dawn',s,img,x,y,[W,H,sy,0]);
    else for(let j=0,n=0;j<img.height;j++) {
      const v=(y+(j+.5)*H/img.height)/h;
      const stratum=ramp(.12,.34,v)*ramp(.59,.47,v),veil=ramp(.49,.16,v);
      for(let i=0;i<img.width;i++,n+=4) {
        const u=(x+(i+.5)*W/img.width)/w;
        const dx=(u-sx)*w/h,dy=v-sy;
        const galaxy=veil||stratum?fbm(4*u+1,6*v)+.26*fbm(12*u+9,13*v):0;
        const nebula=band(u-.79+.52*v+.19*galaxy,0,42,0)*(.55+.78*galaxy)*veil;
        const streaks=stratum?fbm(u*6+4,33*v+galaxy*1.2):0;
        const air=sat((streaks+.22)*1.6)*stratum;
        const dawn=band(dx,dy,24,98), apricot=band(dx,dy,4,64),core=band(dx,dy,104,362);
        const lateral=band(dx,dy,4.6,4.5);
        p[n]=8*nebula+82*dawn+34*apricot+26*core+air*(22+55*dawn);
        p[n+1]=20*nebula+43*dawn+22*apricot+22*core+air*(14+31*dawn)+6*lateral;
        p[n+2]=36*nebula+12*dawn+8*apricot+11*core+air*(24+14*dawn)+14*lateral;
        p[n+3]=255;
      }
    }
    m.c.putImageData(img,0,0);
    c.globalCompositeOperation='lighter';c.drawImage(m.canvas,x,y,W,H);release(m);
    const count=floor(min(9900,max(780,w*h*.0042)));
    const size=max(.43,min(1.6,(w*h/950000)**.32));
    s.stars=[];
    for(let i=0;i<count;i++) {
      const a=x+r()*W,b=y+r()*(h*.49-y);
      const hot=r()**10,z=size*(.46+1.12*hot);
      const intensity=(.22+hot*.85)*ramp(.51,.058,b/h);
      const color=['#ced9ff','#aaccff','#faffff','#ffddb5','#96caff'][i%5];
      c.globalAlpha=intensity;c.fillStyle=color;c.fillRect(a-z*.5,b-z*.5,z,z);
      if(hot>.73) {
        const l=z*(3+r()**4*9);
        c.globalAlpha=intensity*.49;glow(c,a,b,l,color);
        if(hot>.94 && l>6)s.stars.push({a,b,l,phase:i*4});
      }
    }
    c.globalAlpha=.82;glow(c,sx*w,sy*h,.36*h,'#ff8844');
    c.globalAlpha=1;c.globalCompositeOperation='source-over';
  }

  // Optical depth of the rings, from the transparent inner veil
  // through a pair of narrow divisions to the fine outer strands.
  function ring(t) {
    let b;
    if(t<1.17||t>2.24)return 0;
    if(t<1.37)b=.17*ramp(1.17,1.37,t);
    else if(t<1.69)b=.56+.28*ramp(1.41,1.69,t);
    else if(t<1.73)b=.072;
    else if(t<2.043)b=.55-.24*ramp(1.76,2.045,t);
    else if(t<2.062)b=.09;
    else if(t<2.1)b=.58;
    else b=.1*ramp(2.24,2.11,t);
    return b*(.85+.22*lane(53*t,13)+.18*lane(170*t,88)+.11*lane(386*t,122));
  }
  // Differential cloud belts wrap the sphere in longitude and latitude.
  // A pair of cyclones locally winds them into compressed spirals.
  function clouds(x,y) {
    let a=x-.49,b=(y+.041)*1.7;
    const d=a*a+b*b;
    const g=sq(x+.47)+sq(1.9*y-.46);
    const theta=d<.144?4.8*exp(-49*d):g<.075?-3.4*exp(-97*g):0;
    if(abs(theta)>.004) {
      if(theta<0){a=x+.47;b=(y-.242)*1.9;}
      const c=cos(theta),s=sin(theta);
      x+=a*c+b*s-a;y+=(b*c-a*s-b)*.571;
    }
    const p=fbm(4.6*x,11*y+3.4,3);
    const q=fbm(12*x+p,29*y+p,3);
    const z=y+.018*p+.019*q+.003*noise(x*72,y*46);
    return lane(z*9,8)*.87+lane(z*22,38)*.36+lane(z*51,27)*.26+
      lane(z*122,113)*.14+lane(z*313,15)*.096+.26*p+.37*q+.055*noise(95*x,306*y);
  }
  function primary(s) {
    const {w,h,sky:{c},tall}=s;
    const cx=w*mix(.325,.368,tall),cy=h*mix(.156,.241,tall);
    const R=min(h*(.416-.05*tall),w*.476);
    const opening=.264,cs=sqrt(1-opening*opening),tilt=-.245-.096*tall;
    const ca=cos(tilt),sa=sin(tilt);
    const sx=.633,sy=.47,sz=-sqrt(1-sx*sx-sy*sy);
    const lx=sx*ca+sy*sa,ly=-sx*sa+sy*ca,ld=-ly*cs+sz*opening;
    const x0=floor(max(-.128*w,cx-R*2.26)),x1=ceil(min(1.128*w,cx+R*2.26));
    const y0=floor(max(-.131*h,cy-R*1.1)),y1=ceil(min(h*.65,cy+R*1.1));
    const m=layer(x1-x0,y1-y0);
    const img=m.c.createImageData(x1-x0,y1-y0),p=img.data;
    const r=seed(9816);
    // Area filtering prevents the thin gaps turning into stair steps.
    const rings=new Float32Array(4096);
    for(let i=0;i<rings.length;i++)rings[i]=ring(1+i/3072);
    const kernel=min(62,ceil(3072/(2*R*opening)));
    const blurred=new Float32Array(4096);
    for(let i=kernel;i<4096-kernel;i++) {
      let d=0;
      for(let j=-kernel;j<=kernel;j++)d+=rings[i+j];
      blurred[i]=d/(2*kernel+1);
    }
    if(raster){
      const curve=new Float32Array(4096*4);
      for(let i=0;i<4096;i++){
        curve[i*4]=rings[i];
        curve[i*4+1]=blurred[i];
      }
      raster.draw('planet',s,img,x0,y0,[cx,cy,R,tilt],curve);
    }else for(let j=y0,n=0;j<y1;j++) {
      const v=(j+.5-cy)/R,ay=(j+.5)/h;
      const mist=ramp(.19,.62,ay),clear=1-.78*mist;
      for(let i=x0;i<x1;i++,n+=4) {
        const u=(i+.5-cx)/R;
        const x=u*ca+v*sa,y=v*ca-u*sa;
        const d=u*u+v*v;
        const along=y/opening,rs=x*x+along*along;
        const bands=rs<5.02&&rs>1.36&&(y>0||d>1);
        if(d>1.08&&!bands)continue;
        let red=0,green=0,blue=0,alpha=0;
        const limb=abs(d-1),sun=x*lx+y*ly;
        const arc=sat(.56+.58*sun);
        if(d<1) {
          const z=sqrt(1-d),lat=opening*z-cs*y,lon=Math.atan2(x,opening*y+cs*z);
          const light=sun+z*sz;
          const grain=(r()-.5)*8;
          const turbulent=clouds(lon,lat);
          const belt=sat(.51+turbulent*.69);
          const tint=.3+1.15*belt;
          const scattering=sq(1-z);
          let direct=ramp(-.134,.31,light)*(.62+.51*max(0,light));
          let amber=ramp(-.34,.1,light);
          if(lat>0&&light>-.24) {
            const offset=-lat/ld;
            const shadow=ring(sqrt(1+offset*offset+2*offset*light));
            direct*=1-.88*shadow;amber*=1-.67*shadow;
          }
          const bounce=.357+.45*(1-z)+.12*y;
          const azure=5+29*bounce*tint;
          const milky=.33+.73*belt;
          red=5+azure*.55+direct*(161+97*milky)+amber*48*tint;
          green=10+azure+direct*(66+131*milky)+amber*18*tint;
          blue=24+azure*1.52+direct*(26+95*milky)+amber*6;
          red+=scattering*(22+55*arc)+grain*.33;
          green+=scattering*(53+33*arc)+grain*.52;
          blue+=scattering*(75+20*arc)+grain*.72;
          alpha=1;
        }
        // Tangent light in the upper atmosphere and its faint outer halo.
        if(limb<.08) {
          const thin=exp(-limb*136),wide=exp(-limb*40);
          const edge=(.58*thin+.42*wide)*(.28+.93*arc);
          const e=d<1?edge:edge/max(edge,.001);
          red+=e*(92+158*arc);
          green+=e*(160+75*arc);
          blue+=e*243;
          if(d>=1)alpha=edge;
        }
        if(bands) {
          const t=sqrt(rs);
          const dot=x*lx+y*ly+along*cs*sz;
          const shade=dot<0?ramp(.975,1.14,rs-dot*dot):1;
          const k=(t-1)*3072,idx=floor(k);
          const base=mix(blurred[idx],blurred[idx+1],k-idx);
          const density=mix(base,rings[idx],.64*sq(x/t))*(.68+.32*shade);
          const value=174+78*shade+23*lane(t*46,961)+10*lane(t*77,24);
          const opacity=alpha*(1-density)+density;
          const b=density/max(opacity,.00001);
          red=mix(red,value*(.34+.66*shade),b);
          green=mix(green,value*(.45+.37*shade),b);
          blue=mix(blue,value*(.58+.1*shade),b);
          alpha=opacity;
        }
        p[n]=red;p[n+1]=green;p[n+2]=blue;p[n+3]=255*sat(alpha)*clear;
      }
    }
    m.c.putImageData(img,0,0);c.drawImage(m.canvas,x0,y0);release(m);
    s.planet={cx,cy,R};
  }
  function satellite(c,x,y,r,tint,warm) {
    const n=ceil(r+1),img=c.createImageData(n*2,n*2),p=img.data;
    for(let j=-n,k=0;j<n;j++)for(let i=-n;i<n;i++,k+=4) {
      const u=(i+.5)/r,v=(j+.5)/r,t=1-u*u-v*v;
      if(t<0)continue;
      const z=sqrt(t),l=u*tint+v*.74-z*.38;
      const grey=.72+.47*fbm(u*5+z*2,v*6+14)+.26*noise(22*u+z,v*22);
      const lit=ramp(-.05,.34,l)*(.5+.51*max(0,l))*grey;
      const rim=120*sq(sq(1-z));
      p[k]=11+254*lit+rim;p[k+1]=22+188*lit+rim;
      p[k+2]=43+(warm?105:158)*lit+rim;p[k+3]=255*sat(t*r);
    }
    const m=layer(n*2,n*2);m.c.putImageData(img,0,0);
    c.drawImage(m.canvas,x-n,y-n);release(m);
  }
  function heavens(s) {
    const {w,h,unit,tall}=s;
    s.sky=rect(s,-.126,-.118,1.126,.648,true);
    dawn(s);
    primary(s);
    const c=s.sky.c;
    satellite(c,w*(.771+tall*.116),h*(.207-.065*tall),unit*(.047-.012*tall),-.56,true);
    satellite(c,w*(.799+tall*.145),h*(.143-.043*tall),unit*(.011-.003*tall),-.56,false);
  }

  // Project successive strips of a rift. Each layer has its own distance,
  // ridge profile and perspective. Cells nearer the viewer occlude distant
  // slopes. Elevation derivatives provide both skylight and grazing sunlight.
  const ranges=[
    [[-.25,.49],[.01,.473],[.17,.411],[.29,.477],[.328,.427],[.351,.439],[.369,.411],[.4,.463],[.424,.445],[.462,.496],[.489,.489],[.516,.513],[.534,.502],[.553,.527],[.572,.531],[.591,.547],[.604,.541],[.636,.493],[.658,.504],[.689,.456],[.707,.447],[.725,.421],[.766,.465],[.789,.449],[.845,.489],[.885,.43],[.925,.44],[1.04,.38],[1.22,.418]],
    [[-.3,.38],[-.045,.24],[.021,.336],[.04,.288],[.061,.312],[.078,.368],[.117,.295],[.129,.348],[.149,.353],[.193,.423],[.212,.438],[.235,.397],[.246,.427],[.267,.445],[.292,.491],[.316,.506],[.342,.483],[.372,.529],[.403,.526],[.44,.562],[.47,.554],[.506,.573],[.551,.59],[.612,.61],[.657,.558],[.679,.546],[.69,.548],[.728,.521],[.753,.541],[.783,.498],[.828,.521],[.875,.454],[.892,.473],[.919,.437],[.953,.357],[1.012,.413],[1.027,.387],[1.066,.432],[1.3,.28]]
  ];
  function interpolate(points,x) {
    let i=1;
    while(i<points.length-1&&x>points[i][0])i++;
    const [a,b]=points[i-1],[u,v]=points[i];
    return mix(b,v,sat((x-a)/(u-a)));
  }
  function ridge(s,A,index) {
    const {w,h,sx,tall}=s,{c,x:X,canvas}=A;
    const W=canvas.width,ratio=w/h;
    const r=seed(7123+index),far=index===0;
    const profile=ranges[index];
    const base=far?.627:.715,edge=far?.385:.224;
    const top=floor((edge-.04)*h),H=ceil((base+.032)*h)-top;
    const img=c.createImageData(W,H),p=img.data;
    const rows=max(22,ceil(min(far?64:124,(far?.095:.19)*h)));
    const crest=new Float32Array(W+2),sway=new Float32Array(W),silhouette=new Float32Array(W+1);
    const screen=new Float32Array(W),roughness=new Float32Array(W);
    const old=new Float32Array(W),front=new Int32Array(W);
    const colors=new Float32Array(W*3);
    const cutoff=new Float32Array(W);
    const amount=(far?.014:.024)*(1-.24*tall);
    const depth=far?.054:.13;
    const scale=1-.23*tall;
    for(let i=0;i<W;i++) {
      const u=(i+X)/w;
      const x=u<sx?.596*u/sx:.596+.404*(u-sx)/(1-sx);
      const step=noise(117*x,.2)*.24+noise(358*x,3.8)*.16+lane(746*x,8)*.08;
      const value=interpolate(profile,x);
      silhouette[i]=(step+fbm(37*x,3.3*index))*amount;
      const section=far?1:1-.31*ramp(.64,.74,x)*ramp(.93,.78,x);
      crest[i]=(base-value)*scale*section+(base-.57)*(1-scale*section);
      const b=ramp(.047,.6,abs(x-.577))*(.92+.19*lane(13*x,index))+.094*lane(54*x,index);
      cutoff[i]=far?.618:.592+.149*b;
      sway[i]=.58*(.51-x)+.022*sin(51*x+index)+.029*lane(23*x,1);
    }
    const stride=(far?23:16)*ratio;
    const channel=(far?.019:.032)*scale;
    if(raster) {
      const curve=new Float32Array(W*4);
      for(let i=0;i<W;i++){
        curve[i*4]=crest[i];
        curve[i*4+1]=silhouette[i];
        curve[i*4+2]=sway[i];
        curve[i*4+3]=cutoff[i];
      }
      const params=[index,rows,base,depth];
      raster.draw('folds',s,{width:W,height:rows+1},X,top,params,curve);
      raster.draw('ridge',s,img,X,top,params);
    }else for(let j=0;j<=rows;j++) {
      const z=j/rows;
      const advance=1-.84*z**1.18;
      const cut=sat(z*14)*(.86+.14*cos(z*12));
      const erosion=depth*z,down=.314*z+.05*z*z;
      const split=slice(z*2.85),drift=slice(z*3);
      const baseFold=slice(z*2.6),fold1=slice(z*5.1),fold2=slice(z*14),fold3=slice(z*39),detailFold=slice(z*72);
      for(let i=0;i<W;i++) {
        const u=(i+X)/w;
        const q=u+sway[i]*down+.007*split(14*u)*cut;
        const t=max(0,min(W-1,q*w-X)),k=floor(t);
        const height=mix(crest[k],crest[k+1],t-k)+(1-.72*z)*mix(silhouette[k],silhouette[k+1],t-k);
        const a=stride*q+index*14+.49*drift(11*u+index);
        const folds=baseFold(a)+.52*fold1(a*2.15+30)+.28*fold2(a*5.31)+.13*fold3(a*11);
        const cliff=1-abs(folds);
        const fine=detailFold(a*23)*.052;
        const detail=(cliff-.38+fine)*channel*cut;
        screen[i]=height*advance-erosion+detail;
        roughness[i]=cliff+fine;
      }
      for(let i=0;i<W;i++) {
        const height=screen[i],b=ceil((base-height)*h)-top;
        const prev=old[i],first=j?front[i]:b;
        old[i]=height;front[i]=b;
        if(b<0||first>=H||b<first||first+top>cutoff[i]*h+2)continue;
        const u=(i+X)/w;
        const slope=(screen[min(W-1,i+1)]-screen[max(0,i-1)])*w/ratio*.5;
        const diff=j?(prev-height)*rows/depth*.29:.45;
        const inv=1/sqrt(1+slope*slope+diff*diff);
        const dir=u<sx?-1:1;
        const facing=(dir*slope*.88-.04-.54*diff)*inv;
        const frost=sat(.42+inv*.68+.27*roughness[i]-abs(slope)*.21-abs(diff)*.15);
        const light=sq(sat(.12+facing*1.75))*(.45+.56*frost);
        const edgeLight=sat((height-.09)*6.5)*frost;
        const ice=sat(.27*roughness[i]+frost*.56+edgeLight*.44+inv*.17);
        const sun=light*(.48+.65*ice);
        const y=(b+top)/h;
        const haze=1/(1+sq(5*(u-sx)*max(1.38,ratio))+sq((y-.53)*8.6));
        const mist=sq(sat(1-(cutoff[i]-y)/(far?.128:.155)));
        const cold=ice*(.65+inv*.29+.096*r());
        const warm=(far?.75:1.19)*sun;
        let red=(far?86:12)+(far?79:55)*mist+51*cold+warm*162;
        let green=(far?56:27)+(far?36:55)*mist+80*cold+warm*94;
        let blue=(far?83:49)+(far?40:48)*mist+103*cold+warm*45;
        const blush=(far?.81:.71)*haze;
        red=mix(red,303,blush);green=mix(green,159,blush);blue=mix(blue,121,blush);
        if(far){green-=9;blue-=23;}
        const n=i*3;
        for(let l=max(0,first);l<=min(H-1,b);l++) {
          const k=(l*W+i)*4;
          const alpha=b===first?1:(l-first)/(b-first);
          const grain=(r()-.5)*9;
          p[k]=mix(colors[n],red,alpha)+grain;
          p[k+1]=mix(colors[n+1],green,alpha)+grain;
          p[k+2]=mix(colors[n+2],blue,alpha)+grain;
          p[k+3]=255*ramp(cutoff[i]+.002,cutoff[i]-.011,(l+top)/h);
        }
        colors[n]=red;colors[n+1]=green;colors[n+2]=blue;
      }
    }
    const m=layer(W,H);
    m.c.putImageData(img,0,0);c.drawImage(m.canvas,X,top);release(m);
  }

  // Perspective converges on the far lip of the basin. Long, warped
  // crevasses break the reflection into bright seams and rafts of blue ice.
  function glacier(s,A) {
    const {w,h,sx}=s,{c,x:X,canvas}=A;
    const y0=.56*h,Y=1.157*h;
    const W=min(ceil(canvas.width*.791),1024),H=min(ceil((Y-y0)*.874),332);
    const m=layer(W,H),img=c.createImageData(W,H),p=img.data;
    const r=seed(34567);
    if(raster)raster.draw('glacier',s,img,X,0,[canvas.width,0,0,0]);
    else for(let j=0,n=0;j<H;j++) {
      const v=(y0+(Y-y0)*j/H)/h;
      const d=v-.56,z=1/(d+.063);
      const fog=exp(-d*13);
      const loss=ramp(.72,1.14,v);
      const bend=(.285*d*sin(d*14+1.4)-.12*d+.014*sin(d*29)+.009*sin(d*61))*min(1,w/h*1.35);
      const t=-Math.log(d+.063)*3.95;
      const haze=exp(-d*5),shineFall=exp(-d*3.91),riverFall=exp(-d*4.67);
      const alpha=255*ramp(.563,.619,v),margin=255*ramp(.565,.62,v);
      const low=slice(z*.82),high=slice(z*3),lean=slice(z*12),grain1=slice(z*24),grain2=slice(z*59);
      for(let i=0;i<W;i++,n+=4) {
        const u=(i*canvas.width/W+X)/w;
        const dx=(u-sx)*w/h;
        if(abs(dx)>1.35||u<-.06||u>1.06||v>1.09||v>.914&&abs(u-.5)>.331) {
          p[n]=8;p[n+1]=15;p[n+2]=36;p[n+3]=margin;continue;
        }
        const x=(dx-bend)*z;
        const turbulence=low(dx*z*1.9)+high(dx*z*4.3)*.35;
        const folds=noise(dx*z*7+turbulence,z*3+turbulence)+.52*lean(x*15);
        const grains=grain1(49*x)+.42*grain2(x*101);
        const ux=dx*z*(3.26+2.16*s.tall)+.39*turbulence+.166*folds;
        const uy=t*1.85+.22*turbulence+.092*folds+.025*grains;
        const ix=floor(ux),iy=floor(uy);
        let first=8,next=9,reflection=0;
        for(let l=iy-1;l<=iy+1;l++)for(let m=ix-1;m<=ix+1;m++) {
          const k=(l*59+m)&65535;
          const a=ux-m-.5-.46*table[k],b=uy-l-.5-.46*table[k+347];
          const distance=a*a+b*b;
          if(distance<first){next=first;first=distance;reflection=table[k+62];}
          else if(distance<next)next=distance;
        }
        const diff=next-first;
        const crack=sat(1-diff*31);
        const edge=sat(1-abs(diff-.053)*21);
        const wind=high(dx*z*26);
        const snow=sat(.29+.46*turbulence+.37*folds+.18*grains+.24*wind);
        const channel=abs(x+turbulence*.071+.024*folds+.006*grains)*(1+.29*s.tall);
        const hollow=ramp(.132,.061,channel);
        const rim=ramp(.176,.081,channel)-hollow;
        const plate=.32+.21*reflection+.43*snow+.22*edge-.29*crack;
        const shade=plate*(1-.86*hollow)+.055*grains+.05*folds+.04*wind+.21*rim;
        const hue=exp(-sq(dx)*7.4)*haze;
        const reflected=exp(-sq(dx/(.022+d*.46)))*shineFall;
        const spark=reflected*sat(.28+.86*reflection+.38*grains+.47*folds+1.62*edge);
        const wave=hollow?.65+.23*noise(x*11,z*42)+.22*grains:0;
        const river=hollow*wave*riverFall*ramp(.162,.023,abs(dx));
        const shine=.68*reflected+.67*spark+1.27*river;
        const heat=hue*.64+.15*fog;
        const color=(1-loss*.82)*(.92+.12*r())*ramp(1.35,.352,abs(dx));
        p[n]=5+color*(53*shade+178*heat+204*shine+58*fog);
        p[n+1]=15+color*(124*shade+56*heat+126*shine+45*fog+47*hollow*wave+37*rim);
        p[n+2]=36+color*(154*shade+11*heat+54*shine+49*fog+75*hollow*wave+38*rim);
        p[n+3]=alpha;
      }
    }
    m.c.putImageData(img,0,0);c.drawImage(m.canvas,X,y0,canvas.width,Y-y0);release(m);
  }
  function sun(s) {
    const {w,h,sx,sy,sky:{c}}=s;
    const x=sx*w,y=sy*h,r=min(.026*h,.035*w);
    c.save();
    c.globalCompositeOperation='lighter';
    c.globalAlpha=.6;glow(c,x,y,4.7*r,'#ff994a');
    c.globalAlpha=.55;smear(c,x,y,.39*h,.039*h,'#fc913b');
    c.globalAlpha=.31;smear(c,x,y,.061*h,.23*h,'#ef7a36');
    c.globalAlpha=.88;glow(c,x,y,1.56*r,'#ffffb8');
    c.globalAlpha=1;disk(c,x,y,r,'#fffed8');
    c.restore();
  }
  function land(s) {
    sun(s);
    const far=grid(s,.67,413000);
    const peaks=rect(far,-.144,.318,1.144,.68);
    ridge(far,peaks,0);
    const a=1/peaks.scale;
    s.sky.c.drawImage(peaks.canvas,peaks.x*a,peaks.y*a,peaks.canvas.width*a,peaks.canvas.height*a);
    release(peaks);
    const near=grid(s,.874,713000);
    s.ice=rect(near,-.177,.192,1.177,1.15);
    s.ice.sections=[[.184,.192],[.277,.288],[.371,.358],[.886,.395],[1.188,.24]].map(([u,v])=>({
      x:min(s.ice.canvas.width,u*near.w-s.ice.x),y:floor(v*near.h-s.ice.y),bottom:s.ice.canvas.height
    }));
    glacier(near,s.ice);ridge(near,s.ice,1);
  }

  const outcrops=[
    [[-.3,.399],[-.09,.312],[-.05,.447],[.02,.504],[.043,.472],[.061,.514],[.092,.491],[.117,.572],[.133,.548],[.16,.627],[.189,.591],[.199,.602],[.214,.628],[.246,.614],[.251,.594],[.265,.633],[.287,.63],[.302,.655],[.336,.652],[.347,.67],[.386,.7],[.401,.748],[.422,.818],[.485,.87],[.56,.94],[.606,.694],[.648,.633],[.682,.611],[.711,.594],[.72,.563],[.769,.59],[.839,.55],[.904,.512],[.93,.531],[.958,.464],[.986,.499],[1.06,.39],[1.29,.408]],
    [[-.36,.58],[-.14,.57],[-.023,.635],[.044,.686],[.051,.742],[.083,.719],[.109,.694],[.118,.725],[.133,.725],[.145,.791],[.161,.769],[.207,.794],[.22,.84],[.228,.852],[.242,.825],[.251,.813],[.256,.832],[.269,.855],[.275,.931],[.311,.919],[.315,.953],[.351,.962],[.359,.948],[.378,.959],[.39,1.016],[.41,1.015],[.439,1.08],[.54,1.19],[.6,1.42],[.632,1.58]],
    [[.29,1.62],[.49,1.26],[.536,1.13],[.565,1.02],[.571,.988],[.594,.963],[.601,.89],[.63,.876],[.638,.846],[.656,.826],[.666,.805],[.667,.74],[.681,.657],[.714,.656],[.739,.647],[.775,.641],[.805,.643],[.86,.64],[.893,.659],[.914,.645],[.946,.664],[.959,.624],[.973,.634],[1,.585],[1.042,.56],[1.064,.49],[1.12,.541],[1.34,.38]]
  ];
  // Piecewise linear relief gives the two faces of a fractured ice seam
  // distinct normals. Warping the grid keeps it from forming regular rows.
  function facet(x,y) {
    const i=floor(x),j=floor(y),a=x-i,b=y-j;
    const k=(i+j*193)&65535;
    return a+b<1?
      (1-a-b)*table[k]+a*table[k+1]+b*table[k+193]:
      (a+b-1)*table[k+194]+(1-a)*table[k+193]+(1-b)*table[k+1];
  }
  function cliff(s,A,kind) {
    const {w,h,sx,tall}=s,{c,x:X,y:Y,canvas}=A;
    const W=canvas.width,H=canvas.height;
    const r=seed(3216+34*kind);
    const mid=kind===0, east=kind===2;
    const map=outcrops[kind];
    const sections=A.sections=Array.from({length:ceil(W/74)},(_,i)=>({x:min(W,(i+1)*74),y:H,bottom:0}));
    const img=c.createImageData(W,H),p=img.data;
    // A normal needs only its left neighbour and the sample directly
    // above. Shade each point immediately, recycling the previous row.
    const field=new Float32Array(W),depth=new Float32Array(W),shade=new Float32Array(W);
    const crest=new Float32Array(W),foot=new Float32Array(W);
    const mixX=east?.029:mid?0:-.037;
    const height=mid?.023:.026;
    for(let i=0;i<W;i++) {
      const u=(X+i)/w;
      const edge=interpolate(map,u+mixX*tall);
      const flatten=east&&u>.688-.061*tall&&u<.916?.18:1;
      const ridge=height*(fbm(44*u,1.1+kind)+.17*lane(u*364,kind)+.091*(r()-.5))*flatten;
      crest[i]=edge+ridge+(mid?.28*(.66-edge)*tall:east?.042*tall:.038*tall);
      if(mid)foot[i]=.648+.448*abs(.487-u)+.022*lane(u*22,43)+.008*lane(81*u,39);
    }
    const ratio=w/h;
    if(raster) {
      const curve=new Float32Array(W*4);
      for(let i=0;i<W;i++){
        curve[i*4]=crest[i];
        curve[i*4+1]=foot[i];
      }
      const params=[kind,0,0,0];
      raster.draw('cliff',s,{width:W,height:H},X,Y,params,curve);
      raster.draw('cliffLight',s,img,X,Y,params);
      let start=0;
      for(const box of sections){
        for(let y=0;y<H;y++){
          let i=start;
          while(i<box.x&&!p[4*(y*W+i)+3])i++;
          if(i<box.x){box.y=y;break;}
        }
        for(let y=H-1;y>=box.y;y--){
          let i=start;
          while(i<box.x&&!p[4*(y*W+i)+3])i++;
          if(i<box.x){box.bottom=y;break;}
        }
        start=box.x;
      }
    }else for(let j=0,k=0;j<H;j++) {
      const y=(j+Y)/h;
      const f=mid?(y-.65)*.18:east?.036*ramp(.69,.763,y)-.044*ramp(.798,1.036,y):.07*(y-.74);
      const dark=mid?1:.99-.75*ramp(.72,1.01,y),veil=mid?ramp(.42,.73,y):0;
      const shear1=slice(14*y),shear2=slice(33*y),faults=slice(8*y);
      for(let i=0;i<W;i++,k++) {
        const cover=depth[i],previous=field[i];
        depth[i]=0;
        if(mid&&y>foot[i]+.014)continue;
        const u=(i+X)/w;
        const sign=u<sx?1:-1;
        const a=u*ratio+kind*11;
        const z=mid?sign*f:f;
        const lip=east&&u<.72&&y>.678;
        const x=i-w*z+(lip?h*(.021*facet(13*a,43*y)+.007*facet(y*109,a*117)):0);
        const xi=max(0,min(W-2,floor(x)));
        let d=y-mix(crest[xi],crest[xi+1],sat(x-xi));
        if(d<-.012)continue;
        const shear=shear1(19*a)*.005+shear2(41*a)*.002;
        d+=shear;
        if(d<0)continue;
        depth[i]=d;
        d=depth[i];if(!d)continue;
        const o=a+(y-.7)*(.22*sign-.067)+shear;
        const q=y+sign*a*.137+faults(7*a)*.043;
        const warp=facet(13*o,q*4);
        const fault=facet(23*o+warp*.37,7*q-2.8*o);
        const ledge=facet(9*a,31*q)+.34*facet(24*a,51*q);
        const flutes=facet(o*49+q*7,fault*.76+q*12);
        const crack=abs(fault-.29*flutes);
        const grit=facet(97*o,41*q)+.55*facet(167*o-23*q,129*q);
        const shelf=sat(4*ledge+.5);
        const depthStep=mid?.004:.006;
        field[i]=.093*warp+.054*(1-abs(fault))+.024*flutes+.0075*grit+
          .022*sat(crack*8)+depthStep*shelf+.012*ledge;
        const value=field[i],last=i?i-1:W-1;
        const left=depth[last]?field[last]:value;
        const above=cover?previous:value;
        const dx=(value-left)*h,dy=(value-above)*h;
        const inv=1/sqrt(1+dx*dx+dy*dy);
        const slope=(-dx*sign+.37*dy-.42)*inv;
        const top=sat(.24+(.86*dy+.33)*inv);
        const edge=sat(1-d*(mid?39:45));
        const grain=r();
        const ambient=sat(.32+2.9*value+.121*grain+.39*edge);
        const shadow=sat(.31+4.4*(value-(shade[i]||value))+.21*ambient);
        shade[i]=max((shade[i]||value)-1.4/h,value);
        const face=sat(.52+.51*slope+.29*ambient);
        const lit=ramp(.15,.83,slope)*(.07+.64*shadow+.42*ambient);
        const skylight=sat(.12+.46*ambient+.37*top+.21*shadow);
        const cap=sat(.13+.69*edge+.49*top+.12*grain);
        const snow=cap*cap*skylight;
        const ice=(.46*top+.23*face+.16*inv+.12*grain)*skylight;
        const sun=(lit+.54*edge)*ramp(mid?.18:.12,.003,d)*(.47+.53*grain);
        const bounce=mid?.47+.65*ice:.39*ice;
        const tone=(mid?.39:.31)*bounce+snow*(mid?.6:.47)+ice*(mid?.58:.31);
        const fog=mid?1/(1+sq((u-sx)*5.5))*veil:0;
        const haze=mid?ramp(.048,-.008,foot[i]-y):0;
        const albedo=.79+.29*grain;
        const cool=tone*dark*albedo;
        const gold=sun*(mid?.83:.99)*dark;
        p[k*4]=3+36*cool+179*gold+105*fog+23*haze;
        p[k*4+1]=8+87*cool+108*gold+64*fog+29*haze;
        p[k*4+2]=17+151*cool+57*gold+51*fog+32*haze;
        p[k*4+3]=255*sat(d*h)*(mid?ramp(-.001,.008,foot[i]-y):1);
        const box=sections[floor(i/74)];
        if(box.y>j)box.y=j;
        box.bottom=j;
      }
    }
    c.putImageData(img,0,0);
    if(mid) {
      const x=w*.265;
      const pos=floor(x-X);
      const size=min(w*1.22,h)*.013;
      relay(c,x,(crest[pos]+.007)*h,size);
      for(const box of sections)if(box.x>pos-3.5*size&&box.x-74<pos+3.5*size)
        box.y=min(box.y,ceil(crest[pos]*h-4*size-Y));
    }
  }
  function foreground(s) {
    const middle=grid(s,.679,416000);
    s.banks=rect(middle,-.223,.281,1.223,.953);cliff(middle,s.banks,0);
    const front=grid(s,.754,498000);
    s.left=rect(front,-.298,.523,.577,1.235);cliff(front,s.left,1);
    s.right=rect(front,.417,.352,1.298,1.235);cliff(front,s.right,2);
  }

  function ellipse(c,x,y,w,h,color) {
    c.fillStyle=color;c.beginPath();c.ellipse(x,y,w,h,0,0,tau);c.fill();
  }
  function line(c,col,width,...points) {
    c.strokeStyle=col;c.lineWidth=width;
    c.beginPath();c.moveTo(points[0],points[1]);
    for(let i=2;i<points.length;i+=2)c.lineTo(points[i],points[i+1]);
    c.stroke();
  }
  function shape(c,col,...points) {
    c.fillStyle=col;c.beginPath();c.moveTo(points[0],points[1]);
    for(let i=2;i<points.length;i+=2)c.lineTo(points[i],points[i+1]);
    c.closePath();c.fill();
  }
  function steel(c,x0,x1) {
    return stops(c.createLinearGradient(x0,0,x1,0),[[0,'#ffb170'],[.065,'#a26253'],[.24,'#634852'],[.51,'#22314c'],[.74,'#131e33'],[.97,'#0e1929'],[1,'#3b5978']]);
  }
  function lamp(c,x,y,r,tint='#ff711e') {
    c.save();c.globalCompositeOperation='lighter';
    glow(c,x,y,r,tint);disk(c,x,y,r*.084,'#fff6b8');c.restore();
  }
  function tower(c,x,y,k) {
    c.save();c.translate(x,y);c.scale(k,k);
    const metal='#172034';
    line(c,metal,.012,-.55,0,0,-1.7,.67,0);
    for(let i=0;i<8;i++) {
      const t=-i*.19,a=.125-i*.012,b=a-.012;
      line(c,metal,.015,-a,t,b,t-.19,-b,t-.19,a,t);
    }
    line(c,metal,.033,-.126,0,-.013,-1.74,.139,0);
    line(c,'#f5a46f',.008,-.144,0,-.014,-1.74);
    line(c,metal,.021,0,-1.32,0,-2.14);
    line(c,metal,.026,-.156,-1.47,.176,-1.47);
    c.fillStyle='#353246';
    c.fillRect(-.14,-1.68,.04,.235);c.fillRect(.14,-1.65,.043,.245);
    for(const d of [1.34,.87]) {
      c.fillStyle='#18192d';c.fillRect(-.098,-d,.199,.084);
      c.fillStyle='#df5137';c.fillRect(-.06,-d,.081,.038);
      lamp(c,-.045,-d,.15,'#f24626');
    }
    lamp(c,0,-2.13,.205,'#f83d23');
    c.restore();
  }
  function dish(c,x,y,r,turn) {
    c.save();c.translate(x,y);c.scale(r,r);
    const dark='#0e1a2e';
    c.fillStyle=dark;c.fillRect(-.32,-.23,.64,.23);
    shape(c,steel(c,-.26,.26),-.27,-.23,.27,-.23,.131,-.93,-.131,-.93);
    line(c,dark,.082,-.39,-.18,.19,-1.24,.39,-.18);
    c.translate(0,-1.45);c.rotate(turn);
    const bowl=c.createLinearGradient(-1,0,1,.4);
    stops(bowl,[[0,'#ffbd91'],[.29,'#90534c'],[.52,'#534457'],[.8,'#203653'],[1,'#101d33']]);
    c.beginPath();c.moveTo(-1,0);c.bezierCurveTo(-.71,.66,.72,.66,1,0);
    c.closePath();c.fillStyle=bowl;c.fill();
    c.strokeStyle=dark;c.lineWidth=.035;c.stroke();
    for(let i=0;i<13;i++) {
      const x=Math.cos(i*PI/12);
      c.beginPath();c.moveTo(0,.468);
      c.quadraticCurveTo(x*.69,.42,x,0);c.strokeStyle='#142238a0';c.lineWidth=.015;c.stroke();
    }
    ellipse(c,0,0,1,.21,dark);
    ellipse(c,0,-.013,.987,.173,stops(c.createLinearGradient(0,-.16,0,.18),[[0,'#ffffcb'],[.53,'#eda36e'],[1,'#884e52']]));
    for(let i=0;i<10;i++)line(c,'#9b6154',.009,0,.081,cos(i*.32),-.17*sin(i*.32));
    line(c,'#ffe7aa',.035,-1,0,-.76,-.116,-.4,-.17,.23,-.183);
    line(c,dark,.026,-.82,.034,0,-.712,.854,.032);
    line(c,dark,.032,-.21,.13,0,-.712);
    c.fillStyle=dark;c.fillRect(-.076,-.835,.152,.27);
    line(c,'#ffd9a8',.023,-.076,-.835,-.076,-.61);
    disk(c,0,-.79,.075,dark);
    c.restore();
  }
  // Aperture and sliding shutters of the optical telescope. The seams
  // follow arcs on the dome and the gallery wraps its cylindrical base.
  function dome(c) {
    const dark='#0c1527',lit='#ffd287';
    const wrap=steel(c,-1,1);
    c.fillStyle=wrap;c.fillRect(-1,-1.042,2,.77);
    ellipse(c,0,-.28,1,.133,wrap);
    c.fillStyle=dark;c.fillRect(-1,-.737,2,.119);
    c.fillStyle='#131b2e';c.fillRect(-.996,-.524,1.992,.015);
    for(let i=0;i<24;i++) {
      const a=i/24*PI,x=cos(a),v=sin(a),z=cos(a+.091);
      line(c,'#0b182cbb',.011,x,-.918,x,-.275+v*.112);
      c.fillStyle=i%5!==2&&i%7!==1?i<6?'#5e8ead':i%4?'#ffbf6a':'#ffe6a5':'#202c42';
      c.fillRect(x,-.71,z-x,.052);
      if(i%3===0) {
        c.fillStyle='#142032';c.fillRect(z,-.43,v*.092,.093);
        c.fillStyle='#51607a';c.fillRect(z,-.43,v*.092,.011);
      }
    }
    for(let i=0;i<5;i++) {
      const y=-1.145+i*.046;
      c.fillStyle=i%2?'#344158':dark;
      c.fillRect(-1.07,y,2.14,.046);
      ellipse(c,0,y+.045,1.07,.043,c.fillStyle);
    }
    for(let i=0;i<31;i++) {
      const x=cos(PI*i/30),v=sin(PI*i/30);
      line(c,dark,.014,1.098*x,-1+v*.114,1.098*x,-1.145+v*.114);
    }
    for(let i=0;i<2;i++) {
      c.beginPath();c.ellipse(0,-1.153+i*.064,1.105,.114,0,0,PI);
      c.strokeStyle=dark;c.lineWidth=.012;c.stroke();
    }
    c.save();c.translate(0,-1.165);
    const shell=c.createRadialGradient(-.818,-.69,.035,-.78,-.68,1.855);
    stops(shell,[[0,'#ffeac2'],[.106,'#ffbd86'],[.237,'#b07965'],[.438,'#695265'],[.661,'#354667'],[.84,'#202d49'],[1,'#0b172b']]);
    c.save();
    c.beginPath();c.arc(0,0,1.034,PI,2*PI);
    c.bezierCurveTo(.794,.113,-.77,.113,-1.034,0);
    c.closePath();c.fillStyle=shell;c.fill();c.clip();
    for(let i=1;i<17;i++) {
      const d=-cos(i*PI/17)*1.034;
      c.beginPath();c.moveTo(0,-1.044);
      c.bezierCurveTo(.55*d,-1.01,1.01*d,-.58,d,.113);
      c.strokeStyle=i%2?'#0c182b83':'#1920355c';c.lineWidth=.011;c.stroke();
      c.beginPath();c.moveTo(-.005,-1.031);
      c.bezierCurveTo(.55*d-.018,-1.01,1.01*d-.019,-.58,d-.01,.113);
      c.strokeStyle='#e7e8f039';c.lineWidth=.011;c.stroke();
    }
    for(let i=1;i<5;i++) {
      const y=-sin(i*.28);
      c.beginPath();c.ellipse(0,y,1.034,.095,0,0,PI);
      c.strokeStyle='#14223789';c.lineWidth=.012;c.stroke();
    }
    // Open slit in the left half, with a bright edge on the shutter rail.
    c.beginPath();c.moveTo(-.46,-1.14);
    c.bezierCurveTo(-.843,-.82,-.94,-.41,-.935,.02);
    c.lineTo(-.479,.048);
    c.bezierCurveTo(-.54,-.54,-.37,-.92,.039,-1.116);
    c.closePath();c.fillStyle='#080e1b';c.fill();
    c.strokeStyle='#15182b';c.lineWidth=.048;c.stroke();
    c.beginPath();c.moveTo(.026,-1.113);c.bezierCurveTo(-.356,-.943,-.539,-.53,-.469,.032);
    c.strokeStyle='#ffc38c';c.lineWidth=.021;c.stroke();
    c.restore();
    c.beginPath();c.arc(0,0,1.04,PI,PI*1.52);
    c.strokeStyle='#ffdfb3';c.lineWidth=.029;c.stroke();
    c.beginPath();c.arc(0,0,1.035,-PI*.49,-.007);
    c.strokeStyle='#415578';c.lineWidth=.013;c.stroke();
    shape(c,dark,-.51,-.891,-.406,-1.075,.046,-1.083,-.085,-.92);
    line(c,'#ffce98',.022,-.417,-1.087,.041,-1.092);
    c.save();c.translate(-.678,-.443);c.rotate(-.692);
    c.fillStyle=steel(c,-.15,.15);
    c.fillRect(-.136,-.655,.272,.819);
    for(const y of [-.657,-.563,-.115,.096]) {
      c.fillStyle=dark;c.fillRect(-.162,y,.324,.064);
    }
    ellipse(c,0,-.67,.165,.046,dark);
    line(c,'#ffcf89',.017,-.163,-.69,.122,-.705);
    c.fillStyle='#e88544';c.fillRect(-.145,-.429,.269,.03);
    c.restore();c.restore();
    for(const x of [-.84,-.43,.123,.597])lamp(c,x,-.691,.158);
    line(c,lit,.014,-1,-.604,-1,-.856);
  }
  function cabin(c,x,y,w,h) {
    c.save();c.translate(x,y);c.scale(w,h);
    c.fillStyle=steel(c,0,1);c.fillRect(0,-.92,1,.92);
    shape(c,'#46475a',-.04,-.9,.12,-1.14,.91,-1.14,1.04,-.91);
    line(c,'#f5b27c',.033,-.04,-.9,.13,-1.16,.5,-1.16);
    c.fillStyle='#101b30';c.fillRect(0,-.74,1,.35);
    for(let i=0;i<8;i++) {
      c.fillStyle=i%3?'#ffc376':'#c9673c';
      c.fillRect(.03+i*.122,-.66,.08,.157);
    }
    c.fillStyle='#0c1625';c.fillRect(.786,-1.34,.112,.22);
    c.restore();
  }
  // A second radio station is far enough across the rift that only its
  // receiving dish, two tiny domes and the warning lamps are distinct.
  function relay(c,x,y,r) {
    c.save();c.translate(x,y);c.scale(r,r);
    c.fillStyle='#192137';c.fillRect(-2.87,-.221,5.32,.361);
    line(c,'#37405c',.16,-2.62,.48,-2.62,-.166,2.1,-.161,2.1,.89);
    tower(c,-1.692,-.258,1.31);
    dish(c,.85,-.142,.668,.84);
    cabin(c,-.85,-.131,1.02,.52);
    c.fillStyle='#30354b';c.fillRect(1.43,-.55,.79,.43);
    ellipse(c,1.824,-.529,.401,.372,steel(c,1.43,2.21));
    c.fillStyle='#ffd786';c.fillRect(1.415,-.534,.803,.081);
    lamp(c,1.879,-.472,.64);
    line(c,'#d18b66',.054,-2.87,-.24,2.31,-.24);
    for(let i=0;i<8;i++)lamp(c,-2.67+.662*i,-.028,i%3?.26:.481);
    c.restore();
  }
  function platform(c,width) {
    const dark='#10172a';
    c.save();
    // A narrow service bridge enters the settlement from the back.
    if(width>2.91) {
      const end=min(5.31,width),slope=.46/(end-1.98);
      const n=ceil((end-1.9)/.352);
      for(let i=1;i<=n;i++) {
        const a=1.971+(end-1.971)*i/n;
        const y=-.094-(a-1.971)*slope;
        if(i%2===1) {
          line(c,'#1b2435',.057,a,y,a,.356);
          line(c,'#925747',.011,a-.024,y+.03,a-.024,.199);
        }
        line(c,'#101b2c',.016,a,y,a,y-.092);
        lamp(c,a,y-.078,.057);
      }
      line(c,'#1b2435',.081,end,-.569,end,.34);
      line(c,dark,.029,end,-.567,end-.373,-.104);
      line(c,dark,.124,1.965,-.119,end,-.576);
      line(c,'#b67d5f',.026,1.965,-.154,end,-.611);
      line(c,dark,.015,1.965,-.236,end,-.688);
      if(width>3.64) {
        cabin(c,end-.274,-.565,.49,.199);
        tower(c,end+.088,-.627,.387);
        lamp(c,end-.118,-.682,.151);
      }
    }
    const length=[.064,.228,.41,.298,.487,.491,.437,.281,.373,.296,.392,.177];
    c.beginPath();c.moveTo(-2.28,-.109);
    c.bezierCurveTo(-2.067,.425,-1.669,.893,-.557,.067);
    c.strokeStyle=dark;c.lineWidth=.024;c.stroke();
    c.beginPath();c.moveTo(-2.092,-.088);
    c.bezierCurveTo(-1.77,.188,-1.746,.959,-.416,.052);
    c.strokeStyle='#1f2c46';c.lineWidth=.018;c.stroke();
    c.beginPath();c.moveTo(-.32,.061);
    c.bezierCurveTo(.324,.764,1.422,.794,1.767,.106);
    c.strokeStyle='#11182c';c.lineWidth=.025;c.stroke();
    for(let i=-6;i<=5;i++) {
      const u=i*.412,d=length[i+6];
      if(i>-6&&i<5) {
        const grd=steel(c,u-.063,u+.063);
        c.fillStyle=grd;c.fillRect(u-.063,-.04,.126,d);
        c.fillStyle='#11192a';c.fillRect(u-.084,d-.071,.171,.09);
        line(c,'#172335',.032,u,d-.047,u+.412,-.053);
        line(c,'#2c3a53',.02,u,-.058,u+.412,d-.08);
      }
    }
    line(c,dark,.086,-2.68,-.083,-1.53,.511,-1.26,.445);
    line(c,'#54617d',.014,-2.68,-.131,-1.53,.469);
    line(c,'#172034',.098,-1.29,.223,-1.426,.624);
    for(const a of [-1.451,-.621,.207,1.029,1.868]) {
      const beam=stops(c.createLinearGradient(0,.01,0,.7),[[0,'#ffb6666b'],[.47,'#ffa25514'],[1,'#ff782100']]);
      c.globalCompositeOperation='lighter';
      shape(c,beam,a-.014,-.008,a+.014,-.008,a+.18,.72,a-.126,.72);
      lamp(c,a,-.009,.193,'#fd772f');
      c.globalCompositeOperation='source-over';
    }
    c.restore();
  }
  function station(s) {
    const {w,h,unit,tall}=s;
    const r=unit*(.069-.004*tall),x=w*(.789-.009*tall),y=h*(.646+.042*tall);
    s.post={x,y,r};
    const width=(.976*w-x)/r;
    const scope=s.scope=rect(s,(x-3*r)/w,(y-2.95*r)/h,(x+max(3,min(5.66,width+.312))*r)/w,(y+.913*r)/h);
    const c=scope.c;
    c.save();c.translate(x,y);c.scale(r,r);
    const dark='#0a1322';
    const span=2.76;
    platform(c,width);
    tower(c,1.824,-.296,1.085);
    tower(c,2.493,-.216,.515);
    cabin(c,1.046,-.216,1.07,.416);
    dish(c,1.413,-.626,.343,-.54);
    c.fillStyle=dark;c.fillRect(-span,-.19,span+2.41,.18);
    c.fillStyle='#4b4d60';c.fillRect(-span,-.193,span+2.41,.028);
    c.fillStyle='#18273b';c.fillRect(-span,-.08,span+2.41,.017);
    dome(c);
    dish(c,-1.688,-.204,.689,-.735);
    cabin(c,-1.36,-.192,.627,.227);
    cabin(c,.563,-.171,.814,.361);
    cabin(c,2.031,-.171,.442,.316);
    c.fillStyle=dark;c.fillRect(-.402,-.469,.402,.285);
    c.fillStyle='#ffba75';c.fillRect(-.364,-.421,.092,.225);
    c.fillStyle='#773d37';c.fillRect(-.251,-.421,.183,.225);
    lamp(c,-.339,-.319,.29);
    for(let i=0;i<35;i++) {
      const u=-span+i*.15;
      line(c,dark,.013,u,-.212,u,-.329);
      c.fillStyle=i%4?'#734334':'#ffb668';c.fillRect(u,-.139,.053,.045);
      if(i%5===1)lamp(c,u,-.115,.122);
    }
    line(c,dark,.015,-span,-.304,2.387,-.304);
    line(c,'#ffb06e',.012,-span,-.313,-1.153,-.313);
    for(const a of [-2.64,-1.11,.481,2.45]) {
      line(c,dark,.017,a,-.185,a,-.516);
      line(c,dark,.039,a-.059,-.518,a+.049,-.518);
      lamp(c,a,-.503,.169);
    }
    c.restore();
  }

  // Wind shears a few thin sheets of ice crystals at different altitudes.
  // The wisps and light shafts are small, reusable translucent textures.
  function weather(s) {
    const haze=s.haze=layer(342,88);
    const img=haze.c.createImageData(342,88),p=img.data;
    if(raster)raster.draw('haze',s,img);
    else for(let j=0,k=0;j<img.height;j++)for(let i=0;i<img.width;i++,k+=4) {
      const u=i/img.width,v=j/img.height;
      const b=fbm(u*6,v*2-4);
      const x=u+.02*b,y=v+.18*b+.04*noise(u*31,v*7);
      const band=sat(1-sq((y-.5)*2.1));
      const q=fbm(8*x,5*y)+.55*noise(17*u,11*y)+.17*noise(76*u,39*y);
      const l=sat(.71+q);
      p[k]=207+l*44;p[k+1]=168+l*62;p[k+2]=148+l*69;
      p[k+3]=255*l*band*sat(8*v*(1-v))*ramp(0,.19,u)*ramp(1,.83,u);
    }
    haze.c.putImageData(img,0,0);
    const rays=s.rays=layer(432,186);
    const bits=rays.c.createImageData(432,186),q=bits.data;
    if(raster)raster.draw('rays',s,bits);
    else for(let j=0,k=0;j<bits.height;j++)for(let i=0;i<bits.width;i++,k+=4) {
      const x=(i+.5)/bits.width-.5,y=(j+.5)/bits.height-.33;
      const d=x*x+.189*y*y;
      const a=Math.atan2(x,y*.435);
      const fan=.61*lane(13*a,81)+.36*lane(39*a,18)+.27*lane(86*a,25);
      const pressure=exp(-d*9)*ramp(.3,.06,d);
      const shafts=ramp(-.18,.063,y)*(.49+.498*fan);
      const light=(.35/(1+d*565)+.24*pressure*shafts+.12*fan*exp(-d*27));
      q[k]=255;q[k+1]=128+87*exp(-d*156);q[k+2]=55+109*exp(-d*272);
      q[k+3]=255*sat(light)*ramp(.661,.418,y)*ramp(-.319,-.093,y);
    }
    rays.c.putImageData(bits,0,0);
    const c=rays.c;
    c.globalCompositeOperation='lighter';
    c.globalAlpha=.58;smear(c,216,61.38,112,3.8,'#ffd181');
    c.globalAlpha=.71;smear(c,216,61.38,46,19,'#ffc586');
    c.globalAlpha=.32;smear(c,198,62.76,106,1.57,'#ffd592');
    // Keep the veils that cling to the mountain ridges on their atlases.
    // Only the higher, windblown layers need to move at each frame.
    const a=s.sky.c,b=s.ice.c;
    a.save();a.globalCompositeOperation='lighter';
    veil(a,s,-.175,.236,.936,.147,.066);
    a.globalCompositeOperation='source-over';
    veil(a,s,.38,.485,.73,.106,.114);a.restore();
    b.save();b.scale(s.ice.scale,s.ice.scale);
    veil(b,s,.006,.469,.545,.157,.127);
    veil(b,s,.48,.505,.774,.214,.237);
    veil(b,s,.187,.592,.516,.149,.153);
    b.restore();
    const r=seed(346);
    s.wind=Array.from({length:104},()=>({u:r(),v:r(),hot:r()**3,pace:r()*.026+.006,phase:r()*tau}));
    s.respond=new Float32Array(8);
    s.travel=new Float32Array(8);
    s.glints=Array.from({length:92},()=>{
      const y=.583+.208*r()**1.8;
      const x=(r()+r()-1)*(.032+.318*(y-.58));
      return {x,y,length:.57+r()*3.24,phase:r()*tau};
    });
  }
  function veil(c,s,x,y,w,h,opacity) {
    c.globalAlpha=opacity;
    c.drawImage(s.haze.canvas,x*s.w,y*s.h,w*s.w,h*s.h);
  }
  function highWind(c,s) {
    const {h,t,planet:{cx,cy,R}}=s;
    c.globalCompositeOperation='lighter';
    c.fillStyle='#caeeff';
    for(const {a,b,l,phase} of s.stars) {
      if(b>.31*h||sq(a-cx)+sq(b-cy)<R*R*1.1)continue;
      c.globalAlpha=.22+.17*sin(phase+.84*t);
      c.fillRect(a-l*.48,b-.37,l*.95,.74);
      c.fillRect(a-.47,b-l*.69,.94,l*1.38);
    }
    veil(c,s,.517+.091*sin(.093*t),.32,.68,.102,.136);
    c.globalCompositeOperation='source-over';
    veil(c,s,.026+.073*sin(.104*t),.414,.86,.214,.196);
  }
  function lowWind(c,s) {
    const {t,w,h,sx,energy,unit}=s;
    veil(c,s,.171+.07*sin(t*.148),.562,.739,.152,.252);
    c.globalCompositeOperation='lighter';c.fillStyle='#ffcb74';
    const size=max(.43,unit/767);
    for(let i=0;i<s.glints.length;i++) {
      const {x,y,length,phase}=s.glints[i];
      const flash=.5+.5*cos(t*(.95+length*.48)+phase);
      c.globalAlpha=(.28+.57*(energy?.[i&7]||0))*flash*flash;
      c.fillRect(sx*w+h*x,y*h,length*size,.84*size);
    }
  }
  function beams(c,s) {
    const {w,h,sx,sy,t}=s;
    const x=sx*w,y=sy*h,d=min(w*1.31,h*.996);
    c.save();c.globalCompositeOperation='lighter';
    c.globalAlpha=.714+.06*sin(t*.26);
    c.drawImage(s.rays.canvas,x-.5*d,y-.141965*d,d,d*.4302);
    c.globalAlpha=.32;smear(c,x,y,.254*d,.0023*d,'#fff7a4');
    c.restore();
  }
  function frontWind(c,s) {
    const {t}=s;
    veil(c,s,-.127+.087*sin(t*.192),.643,.594,.199,.136);
    veil(c,s,.289+.132*sin(t*.154),.69,.562,.206,.161);
  }
  function sparkle(c,s) {
    const {w,h,t,pan,tilt,unit}=s;
    c.save();c.globalCompositeOperation='lighter';
    const scale=unit/720;
    for(const {u,v,hot,pace,phase} of s.wind) {
      const dx=u+t*pace+pan*(.4+hot)+.017*sin(t*.46+phase);
      const x=(dx-floor(dx))*w;
      const y=(.473+v*.602+tilt*.81+.029*cos(t*.32+phase))*h;
      const k=(.54+.46*sin(t*.79+phase))*(.21+.46*hot)*ramp(.45,.7,y/h);
      c.globalAlpha=k*ramp(0,.052,x/w)*ramp(1,.945,x/w);
      const r=max(.52,scale*(.57+hot*1.21));
      c.fillStyle=v>.5?'#b2dfff':'#fff4d9';
      c.fillRect(x,y,r*1.44,.84*r);
      if(hot>.85)glow(c,x,y,r*4.9,'#7cbaff');
    }
    c.restore();
  }

  // Treat each part as a different artificial guide star. Positions belong
  // to the sky layer, while the emitting pupil moves with the observatory.
  const guides=[[.092,.143],[.172,.224],[.223,.075],[.314,.185],[.372,.087],[.435,.222],[.564,.137],[.656,.189]];
  // In the listening view the upper left is reserved for the current
  // track. Keep the beacons over the open part of the sky on small screens.
  const compact=[[.128,.311],[.187,.388],[.258,.321],[.336,.364],[.392,.289],[.453,.332],[.562,.354],[.646,.268]];
  const wide=[[.127,.254],[.189,.326],[.241,.268],[.304,.335],[.378,.267],[.454,.139],[.56,.225],[.649,.116]];
  function contact(c,s) {
    const {w,h,t,post:{x,y,r},respond,travel,energy,hits,pan,tilt,zoom}=s;
    c.save();c.globalCompositeOperation='lighter';
    const z=1+zoom*.742;
    const originX=(.5+pan*.742)*w+(x-r*1.108-.5*w)*z;
    const originY=(.58+tilt*.742)*h+(y-r*2.131-.58*h)*z;
    const scale=r*z;
    c.globalAlpha=.47+.35*cos(t*2.67);
    glow(c,originX+2.932*scale,originY-.476*scale,.292*scale,'#ff4532');
    if(s.on) {
      respond.fill(0);travel.fill(1);
      if(hits)for(const e of hits) {
        const level=(e.live?1:e.velocity)*ramp(.934,.06,e.age);
        respond[e.id]=max(respond[e.id],level);
        travel[e.id]=min(travel[e.id],e.age/.274);
      }
      let total=0;
      for(let i=0;i<8;i++)total+=max(respond[i],energy?.[i]||0);
      const envelope=min(1,2.38/max(.01,total));
      for(let i=0;i<8;i++) {
        const v=max(respond[i],energy?.[i]||0);
        if(v<.008)continue;
        const [u,q]=s.guides[i];
        const a=w*(.5+pan*.34+(u-.5)*(1+zoom*.34));
        const b=h*(.58+tilt*.34+(q-.58)*(1+zoom*.34));
        const alpha=envelope*sat(.63*v+.6*(energy?.[i]||0));
        const pct=sat(travel[i]);
        const path=c.createLinearGradient(originX,originY,a,b);
        stops(path,[[0,'#83ecff'],[.2,'#9cc6ffbd'],[.52,'#88b2ff54'],[.93,'#9edbffcb'],[1,'#c4f6ff']]);
        c.globalAlpha=alpha*.114;
        line(c,'#b4d2ff',max(1.34,scale*.044),originX,originY,a,b);
        c.globalAlpha=alpha*.55;
        line(c,path,max(.5,scale*.014),originX,originY,a,b);
        if(pct<1) {
          const px=mix(originX,a,pct),py=mix(originY,b,pct);
          c.globalAlpha=.72*alpha;
          line(c,'#b3eeff',max(.6,scale*.016),px,py,mix(px,originX,.084),mix(py,originY,.084));
          glow(c,px,py,.143*scale,'#81ceff');
        }
        c.globalAlpha=alpha;
        glow(c,a,b,.327*scale,'#65ccff');
        disk(c,a,b,.03*scale,'#fdfdff');
        c.globalAlpha=alpha*.76;
        line(c,'#ccf7ff',max(.58,scale*.011),a-.109*scale,b,a+.109*scale,b);
        line(c,'#ccf7ff',max(.58,scale*.011),a,b-.19*scale,a,b+.19*scale);
        glow(c,originX+(.319+.224*i)*scale,originY+1.456*scale,.214*scale,'#ff9944');
      }
      c.globalAlpha=sat(total);
      glow(c,originX,originY,scale*.31,'#70ddff');
      glow(c,originX+.77*scale,originY+1.817*scale,.46*scale,'#ff8230');
    }
    c.restore();
  }

  function build(s) {
    heavens(s);land(s);foreground(s);station(s);weather(s);
  }

  // Cull the empty sky around the irregular cliff silhouettes. Adjacent
  // strips share an integer screen coordinate, including on fractional DPR.
  function blit(c,A) {
    const {canvas,x,y,scale,sections}=A;
    if(!sections) {
      c.drawImage(canvas,x/scale,y/scale,canvas.width/scale,canvas.height/scale);
      return;
    }
    const t=c.getTransform(),unit=t.a/scale,edge=t.e+x*unit;
    let left=0;
    for(const box of sections) {
      const right=min(canvas.width,(Math.round(edge+unit*box.x)-edge)/unit);
      if(box.bottom>box.y&&right>left) {
        const a=max(0,box.y-3),h=min(canvas.height,box.bottom+4)-a;
        c.drawImage(canvas,left,a,right-left,h,(x+left)/scale,(y+a)/scale,(right-left)/scale,h/scale);
      }
      left=right;
    }
  }
  function place(c,s,A,k,paint) {
    const {w,h,pan,tilt,zoom}=s;
    const z=1+zoom*k;
    c.save();
    c.translate((.5+pan*k-.5*z)*w,(.58+tilt*k-.58*z)*h);
    c.scale(z,z);
    if(A)blit(c,A);
    if(paint)paint(c,s);
    c.restore();
  }
  class Rise {
    static factory=observatory;
    tiles(transfer) {
      const {scene,size}=this;
      for(const layer of Object.values(scene))if(layer?.canvas) {
        const c=layer.canvas;
        delete layer.c;
        // GPU-backed worker bitmaps may lose their pixels when the worker
        // is terminated. Transfer the underlying bytes like the fjord does.
        layer.canvas=c.getContext('2d').getImageData(0,0,c.width,c.height);
        transfer.push(layer.canvas.data.buffer);
      }
      return {scene,size};
    }
    install({scene,size}) {
      this.dispose();
      for(const layer of Object.values(scene))if(layer?.canvas?.data) {
        const pixels=layer.canvas,c=document.createElement('canvas');
        c.width=pixels.width;c.height=pixels.height;
        c.getContext('2d').putImageData(pixels,0,0);
        layer.canvas=c;
      }
      this.scene=scene;
      this.size=size;
    }
    // Photographs and offline movies keep the original CPU calculation.
    // Only the live landscape asks the worker for a hardware bake.
    bakeArgs(size,fixed=false){return fixed?size:[...size,true];}
    build(w,h,dpr,fast=false) {
      this.dispose();
      if(!table) {
        const rng=seed(76117);
        // Repeat the first 347 samples at the end so the neighbours of
        // a wrapped cell can all be read without another index wrap.
        table=new Float32Array(65536+347);
        for(let i=0;i<65536;i++)table[i]=rng()*2-1;
        table.set(table.subarray(0,347),65536);
      }
      const scale=min(dpr,1.75,sqrt(1390000/(w*h)),2330/w,1930/h);
      const width=max(2,Math.round(w*scale)),height=max(2,Math.round(h*scale));
      this.scene={w:width,h:height,tall:sat((1.32-w/h)/.76),unit:min(height,width*1.10)};
      const s=this.scene;
      s.sx=mix(.596,.499,s.tall);s.sy=mix(.532,.552,s.tall);
      this.size=[w,h,dpr];
      raster=fast?accelerator():null;
      if(!raster)return build(s);
      try {
        build(s);
        return;
      } catch(error) {
        console.warn('Using procedural 2D layers',error);
      } finally {
        raster.dispose();raster=null;
      }
      this.build(w,h,dpr);
    }
    draw(c,f) {
      const {w,h,dpr=1}=f;
      if(!(w>0&&h>0))return;
      if(!this.size||this.size[0]!==w||this.size[1]!==h||this.size[2]!==dpr)this.build(w,h,dpr);
      const s=this.scene;
      const t=s.t=f.reduce?0:(f.time||0);
      s.zoom=max(-.3,min(.7,(f.zoom||1)-1));
      s.pan=.103*max(-1,min(1,f.x||0))+.021*sin(f.spin||0)+.028*sin(t*.067);
      s.tilt=.079*max(-1,min(1,f.y||0))+.015*sin(t*.151);
      s.on=!f.reduce&&f.mode!=='off';
      s.guides=f.fixed?guides:w<794?compact:wide;
      s.energy=s.on?f.energy:null;
      s.hits=s.on?f.hits:null;
      c.save();c.scale(w/s.w,h/s.h);
      place(c,s,s.sky,.34,highWind);
      place(c,s,s.ice,.48,lowWind);
      place(c,s,null,.34,beams);
      place(c,s,s.banks,.58,frontWind);
      place(c,s,s.left,.742);
      place(c,s,s.right,.742);
      place(c,s,s.scope,.742);
      contact(c,s);sparkle(c,s);
      c.restore();
    }
    dispose() {
      if(this.scene)for(const l of Object.values(this.scene))if(l?.canvas)release(l);
      this.size=this.scene=null;
    }
  }
  root.OrbitaRise=Rise;
  return Rise;
})(window);
