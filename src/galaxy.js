/* A perspective flight through luminous spiral arms. All coordinates and
   light envelopes are functions of the supplied clock, including on seeks. */
(function(root){
  'use strict';
  const TAU=Math.PI*2;
  const clamp=(x,lo=0,hi=1)=>Math.min(hi,Math.max(lo,x));
  function random(seed){
    return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  }

  function frameState(f,voices){
    const t=f.reduce?0:(f.time||0), x=f.x||0,y=f.y||0;
    const zoom=f.zoom||1;
    const angle=(f.spin||0)-.311+.104*Math.sin(t*.042);
    const scale=Math.max(f.h*.80,f.w*.51)*zoom;
    const cx=.077*Math.sin(.056*t+.73)-.14*x;
    const cy=-.049*Math.cos(.042*t)-.114*y;
    const tilt=.384+.067*Math.sin(.041*t);
    const sound=f.mode!=='off'&&!f.reduce;
    voices.fill(0);
    if(sound){
      for(let j=0;j<8;j++){
        voices[4*j+2]=clamp(f.energy?.[j]||0)*.62+(f.focus===j?.28:0);
      }
      if(f.hits) for(const h of f.hits){
        const i=h.id*4;
        const age=h.age*(h.voice===15?1.6:1);
        if(age<0||age>3||!(i>=0&&i<32))continue;
        const strength=(h.live?1.38:.97)*(h.velocity??.82)*Math.exp(-age*3.1);
        if(strength>voices[i]){
          voices[i]=strength;
          voices[i+1]=age;
          voices[i+3]=(h.midi||0)/12;
        }
      }
    }
    const music=[0,0,0];
    for(let i=0;i<8;i++){
      const v=voices[i*4]+voices[i*4+2];
      music[i%2?0:2]+=v*.13;
      music[1]+=v*.15;
    }
    return {f,t,x,y,scale,cx,cy,angle,tilt,zoom,voices,music};
  }

  // Pass the limb of a planet once in a while. A forward-moving eye sees
  // both the apparent radius and the distance from the apex grow as 1 / z.
  function encounter(s){
    const cycle=41;
    const pass=Math.floor(s.t/cycle);
    const u=(s.t-pass*cycle-4)/24;
    if(!(u>0&&u<1))return;
    const id=(pass%3+3)%3;
    const dir=s.angle+[.77,3.18,-.22][id]+.12*Math.sin(pass*2.4);
    const z=1.-u*.982+3.1*Math.max(0,1.-u*2.7)**3;
    const r=[.054,.043,.039][id]/z;
    const x=(.244*Math.cos(dir)-.029*s.x)/z+s.cx;
    const y=(.244*Math.sin(dir)-.029*s.y)/z+s.cy;
    const extent=r*(id===1?2.16:1.55);
    if(Math.abs(x)>s.f.w/(2*s.scale)+extent||Math.abs(y)>s.f.h/(2*s.scale)+extent)return;
    const angle=s.angle+[.42,-.19,.76][id];
    const opacity=clamp(u*5.)*clamp((1.-u)*16);
    return {x,y,r,id,angle,opacity:opacity*opacity*(3-2*opacity)};
  }

  function stars(){
    const rand=random(801915);
    const cloud=()=>rand()+rand()+rand()-1.5;
    const core=65000, sky=17400, flow=9300, group=449;
    const data=new Float32Array((core+sky+flow+8*group)*8);
    let at=0;
    const point=(x,y,z,lum,temp,type,id)=>{
      data[at++]=x;data[at++]=y;data[at++]=z;data[at++]=lum;
      data[at++]=temp;data[at++]=id;data[at++]=type;data[at++]=rand();
    };
    for(let i=0;i<core;i++){
      const r=rand()**1.25*1.61;
      const a=i%2*Math.PI+cloud()*(i%3?.53:1.75)-2.4*Math.log(.048+r)-1.2;
      point(r*Math.cos(a),r*Math.sin(a),0,.11+.59*rand()**4,.15+r*.36+rand()*.48,0,i%8);
    }
    for(let i=0;i<sky;i++){
      point(cloud()*1.94,cloud()*1.29,0,.24+rand()*.35+rand()**19*.93,rand(),1,i%8);
    }
    for(let i=0;i<flow;i++){
      const a=rand()*TAU,r=rand()**.68;
      point(r*Math.cos(a),r*Math.sin(a),rand(),.37+rand()**3*.81,rand(),2,i%8);
    }
    const centers=[[-.358,.015],[-.562,-.106],[.317,.165],[.561,.038],
                   [.191,-.178],[-.197,-.217],[.407,-.106],[-.148,.237]];
    centers.forEach(([x,y],id)=>{
      for(let i=0;i<group;i++){
        const a=rand()*TAU,r=i===0?0:.025+rand()**1.34;
        const u=r*Math.cos(a),v=r*Math.sin(a);
        const lum=i===0?1.38+rand()*.28:.14+rand()**4*.62+rand()**47*.5;
        point(x+u*.121+v*.025,y+v*.073,r,lum,rand(),3,id);
      }
    });
    return data;
  }

  const quadVert=`#version 300 es
out vec2 uv;
void main(){
  vec2 p=vec2(gl_VertexID==1?2.:0.,gl_VertexID==2?2.:0.);
  uv=p;
  gl_Position=vec4(p*2.-1.,0.,1.);
}`;

  const gasFrag=`#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D seed;
out vec4 color;

vec4 lattice(vec2 q){
  vec2 p=floor(q), s=fract(q);
  s=s*s*(3.-2.*s);
  return texture(seed,(p+s+.5)/8.);
}
void main(){
  vec2 q=uv*8.;
  vec4 v=vec4(0.);
  float a=.49;
  for(int j=0;j<7;j++){
    v+=a*(lattice(q)-.5);
    a*=.57;
    q=mat2(2.,-1.,1.,2.)*q+vec2(.82,3.54);
  }
  color=clamp(.5+v*1.43,0.,1.);
}`;

  const skyFrag=`#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D gas;
uniform vec4 view, eye, camera;
uniform vec3 music;
out vec4 color;

float sat(float v){return clamp(v,0.,1.);}
float sq(float v){return v*v;}
float oval(vec2 p,vec2 size){vec2 z=p/size;return exp2(-dot(z,z));}
vec4 field(vec2 p){return texture(gas,p)-.5;}

// Nearby translucent layers move through the eye at different depths.
// Hide their wrap points in the far and near clipping haze.
vec3 crossing(vec3 c,vec2 p,float tick,vec3 tint){
  float age=fract(tick);
  float z=.98-.78*age;
  float opacity=16.*sq(age*(1.-age));
  vec2 u=(p*z-camera.xy*.089)+vec2(.65,.39)*floor(tick);
  vec4 k=field(u+.21);
  vec4 m=field(u*2.7+.17*k.xw+.43);
  vec4 v=field(u*7.5+.24*m.zw);
  float shape=k.y+.67*m.y+.31*v.y;
  float outer=smoothstep(.22,.69,length(p));
  float detail=exp2(-sq((shape-.18)*12.));
  float wall=opacity*outer*sat(.28+k.x+.53*m.x);
  float density=wall*sat(.56+shape*2.81);
  c*=exp2(-density*vec3(1.7,1.52,1.38));
  c+=wall*(.22+.46*detail+sat(1.-7.*abs(shape+.016)))*tint;
  return c;
}

void main(){
  float t=view.w;
  vec2 dir=(vec2(uv.x,1.-uv.y)-.5)*view.xy/view.z;
  vec2 q=dir-eye.xy;
  vec2 p=mat2(eye.z,-eye.w,eye.w,eye.z)*q;
  vec3 c=vec3(.008,.010,.030);
  // A tilted sheet of dust and newborn stars.
  float tilt=camera.w;
  vec2 disc=vec2(p.x,p.y/tilt)/max(.29,1.+p.y*.9);
  float yaw=.42*sin(.046*t);
  disc=mat2(cos(yaw),sin(yaw),-sin(yaw),cos(yaw))*disc;
  vec4 m=field(disc*.28+vec2(.182,.743));
  vec4 a=field(disc*.71+.053*m.xy+.13);
  vec4 b=field(disc*2.7+.2+m.zw*.118);
  vec4 e=field(disc*8.15+.185*a.xy);
  vec2 g=disc+.105*m.xy+.047*a.zw+.013*b.xy;
  float r=length(g);
  float phase=atan(g.y,g.x)+2.4*log(.048+r)+1.2;
  float curl=phase+.45*a.x+.27*b.x+.32*m.z;
  float wave=.5+.5*cos(curl*2.);
  float reach=exp2(-1.85*r*r);
  float swath=reach*(.09+wave*wave);
  float wisps=.76*m.y+.55*a.y+.34*b.y+.23*e.y;
  float clumps=max(0.,.39+wisps*1.75);
  float lane=exp2(-17.*sq(sin(curl+.57+.43*wisps)));
  float dust=reach*sat(.45+.85*a.w+.77*m.w+.63*b.w+.27*e.w)*(.38+lane);
  float knots=sq(sat(.25+1.9*(wisps+.3*m.w)));
  vec3 old=vec3(.82,.46,.31);
  vec3 young=mix(vec3(.33,.36,1.15),vec3(.18,.83,1.16),sat(.51+m.x+.84*a.x+p.x*.72));
  vec3 stars=mix(old,young,smoothstep(.15,.83,r+wisps*.1));
  c+=mix(vec3(.091,.054,.134),vec3(.033,.048,.12),sat(.5+p.x))*reach;
  c+=stars*swath*(.21+.87*clumps+.73*knots);
  c+=vec3(1.18,.13,.28)*reach*wave*sq(sat((m.w+.6*a.w+.26*b.w+.20*e.x-.06)*2.1))*.68;
  c+=vec3(.48,.21,.115)*exp2(-r*3.1)*(1.+wisps);
  c+=vec3(.65,.39,.2)*oval(p,vec2(.25,.067))*(.8+wisps*.57);
  c*=exp2(-vec3(2.68,3.7,4.35)*dust);

  // The galactic bulge has a cool outer halo and a warm, dense nucleus.
  vec2 h=p+.009*a.xy+.006*b.zw;
  c+=vec3(.51,.20,.095)*oval(h,vec2(.189,.10))*(.81+.38*m.y);
  c+=vec3(1.,.61,.3)*oval(h,vec2(.109,.043))*(1.9+.43*b.y);
  c+=vec3(1.,.85,.64)*oval(p,vec2(.048,.019))*2.2;
  float line=p.y-.041-.053*m.x+.016*b.w+.011*e.z+.26*p.x*p.x;
  float opacity=exp2(-sq(line*72.)-sq(p.x*2.7))*sat(.68+a.x+.53*b.z+.41*e.x);
  c*=exp2(-opacity*vec3(1.7,2.,2.8));
  c+=vec3(1.,.73,.42)*oval(p,vec2(.19,.0037))*.43;

  // Large patches of ionised gas on this side of the galaxy.
  vec2 z=p-.063*camera.xy+.013*vec2(sin(t*.055),cos(t*.043));
  vec4 d=field(.43*z+vec2(.281,.56));
  vec4 f=field(z*1.43+.139*d.zw);
  vec4 n=field(z*4.42+.19*f.xy+.33);
  vec4 j=field(z*12.23+.32*f.xy+.55);
  float filament=d.y+.62*f.y+.31*n.y+.18*j.y;
  float ridge=exp2(-sq((filament-.165)*18.));
  float hot=max(0.,.41+filament);
  float left=oval(z-vec2(-.57,.013),vec2(.286,.253));
  float right=oval(z-vec2(.525,.072),vec2(.317,.223));
  vec3 red=mix(vec3(.74,.08,.28),vec3(.43,.11,.86),sat(.37+1.3*f.w+d.w));
  vec3 blue=mix(vec3(.12,.22,.74),vec3(.02,.88,1.18),sat(.55+1.3*f.w+d.w));
  vec3 veil=red*left*(1.+music.x)+blue*right*(1.+music.z);
  float pillar=.31-d.x-f.x*1.17-.43*n.x-.25*j.x;
  c+=veil*(hot*hot*1.37+.24*ridge+.72*hot)*(.84+.59*f.w);
  c+=vec3(.73,.56,.67)*(left+right)*sq(sat(hot-.29))*.66;
  c*=exp2(-2.87*(.42+.65*hot)*sat(pillar)*sat(length(p)*2.));
  c+=veil*exp2(-sq((pillar-.09)*8.))*.39*hot;

  c=crossing(c,p,t*.039+.29,vec3(.11,.074,.27));
  c=crossing(c,p,t*.039+2.79,vec3(.086,.145,.32));
  c*=1.+music.y*.022;
  c=1.-exp2(-1.4*c);
  c*=1.-.41*smoothstep(.22,.94,length((uv-.5)*1.31));
  float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  color=vec4(c+(grain-.5)*.008,1.);
}`;

  const starsVert=`#version 300 es
precision highp float;
layout(location=0) in vec4 star;
layout(location=1) in vec4 traits;
uniform vec4 view, eye, camera;
uniform vec4 song[8];
out vec3 flux;
out vec3 profile;
out vec3 trail;
const vec3 lights[8]=vec3[](
  vec3(1.,.72,.38),vec3(1.,.31,.14),vec3(.18,.95,.93),vec3(.21,.56,1.),
  vec3(1.,.71,.46),vec3(.73,.65,1.),vec3(.31,1.,.81),vec3(1.,.32,.56)
);
void main(){
  int id=int(traits.y);
  vec4 voice=song[id];
  float t=view.w;
  float mass=star.w, d=star.z, life=1.;
  float phase=traits.w;
  float temp=traits.x;
  vec2 p=star.xy;
  float scale=clamp(sqrt(view.z/750.),.54,1.9);
  float near=0.,bright=0.,beacon=0.;
  float response=voice.x*(.52+.48*sin(6.283*phase+voice.y*13.))+voice.z;
  vec3 shade=mix(vec3(1.,.51,.24),vec3(.99,.93,.84),smoothstep(.0,.55,temp));
  shade=mix(shade,vec3(.33,.63,1.),smoothstep(.51,.91,temp));
  if(traits.z<.5) {
    // Spiral arms, tilted towards the observer. The near side is larger.
    float yaw=.42*sin(.046*t);
    p=mat2(cos(yaw),-sin(yaw),sin(yaw),cos(yaw))*p;
    p.y*=camera.w;
    p/=max(.46,1.-.9*p.y);
    life=.71;
    response*=.57;
  } else if(traits.z>2.5) {
    // Each voice sends an independent pulse through its own open cluster.
    float ring=(voice.y*1.78-d)*6.8;
    float harmonic=.84+.33*sin(25.*phase+voice.w*6.28);
    float echo=exp2(-ring*ring);
    response=voice.x*((1.4+2.55*d)*echo*harmonic+.57)+voice.z*.67;
    if(d==0.)beacon=voice.x+voice.z*.57;
    shade=mix(shade,lights[id],.68);
    mass*=1.+.22*response;
    life=.79;
    bright=max(0.,mass-.38);
  } else if(traits.z>1.5){
    // Stars move past the camera in 3D, fading near both clipping planes.
    d=fract(d-.023*t);
    life=smoothstep(.04,.152,d)*(1.-smoothstep(.77,1.,d));
    near=1./max(.036,d);
    p=(p-camera.xy*.038-.02*vec2(sin(t*.31),cos(t*.23)))*near;
    mass*=.58+.18*near;
    bright=mass;
    shade=mix(shade,lights[id],min(.41,.34*response));
  } else {
    bright=max(0.,mass-.52);
  }
  float flicker=.88+.12*sin(t*(1.+phase*2.)+phase*212.);
  vec2 delta=mat2(eye.z,eye.w,-eye.w,eye.z)*p;
  gl_Position=vec4(((delta+eye.xy)*view.z/view.xy)*vec2(2.,-2.),0.,1.);
  float power=(.045+mass*mass)*life*flicker*(1.+response*.89);
  float density=clamp(view.z/604.,.065,1.);
  flux=shade*min(2.03,power)*mix(density,sqrt(density),smoothstep(.65,1.43,mass));
  float core=(.31+.42*mass)*scale;
  float flare=smoothstep(.45,1.47,bright)*min(1.84,.49+response*.26);
  float diff=(.37+.63*phase)*smoothstep(.75,1.46,bright);
  float streak=max(0.,near-3.5)*.24*length(delta);
  trail=vec3(delta/max(.001,length(delta)),1./(1.+streak));
  core*=1.+flare*.25+beacon*.71;
  diff+=beacon*.64;
  flare+=beacon*.51;
  float dim=ceil(core*(5.2+51.*flare+42.*diff+streak*4.));
  gl_PointSize=clamp(dim,3.,230.);
  profile=vec3(gl_PointSize/core,flare,diff);
}`;

  const starsFrag=`#version 300 es
precision mediump float;
in vec3 flux;
in vec3 profile;
in vec3 trail;
out vec4 color;
void main(){
  vec2 p=(gl_PointCoord-.5)*profile.x;
  float r=dot(p,p);
  float d=dot(p,trail.xy);
  float l=r-d*d*(1.-trail.z*trail.z);
  float v=exp2(-l*1.14)*sqrt(trail.z);
  if(profile.y>.008){
    float halo=2.2/(10.+.62*r)+.031*exp2(-r*.014);
    float spike=exp2(-min(p.x*p.x,p.y*p.y)*8.-sqrt(r)*.244);
    v+=profile.y*halo+profile.z*.34*spike;
    v*=1.-smoothstep(.387,.5,length(gl_PointCoord-.5));
  }
  color=vec4(flux*v,1.);
}`;

  const flyVert=`#version 300 es
uniform vec4 view, body;
out vec2 uv;
void main(){
  vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);
  uv=p*2.35;
  gl_Position=vec4((body.xy+uv*body.z)*view.z/view.xy*vec2(2.,-2.),0.,1.);
}`;

  const flyFrag=`#version 300 es
precision highp float;
uniform vec4 view, body, axis;
uniform float fog;
uniform sampler2D gas;
in vec2 uv;
out vec4 color;

float sat(float v){return clamp(v,0.,1.);}
vec4 field(vec2 p){return texture(gas,p)-.5;}
float ring(float r,float px){
  float inner=smoothstep(1.19-px,1.28+px,r);
  float outer=1.-smoothstep(2.07-px,2.095+px,r);
  float gap=1.-.91*smoothstep(1.77-px,1.79+px,r)*(1.-smoothstep(1.84-px,1.86+px,r));
  return inner*outer*gap;
}
void main(){
  mat2 rotate=mat2(axis.x,-axis.y,axis.y,axis.x);
  vec2 p=rotate*uv;
  vec3 light=normalize(vec3(rotate*axis.zw,-.46));
  float r=length(p);
  float px=.65/(view.z*body.z);
  bool atlas=abs(body.w-1.)<.1;
  bool sea=body.w<.1;
  vec3 n=vec3(p,sqrt(max(0.,1.-r*r)));
  float facing=dot(n,light);
  float glow=pow(sat(dot(normalize(p),light.xy)*.5+.5),2.);
  float day=smoothstep(-.095,.055,facing);
  vec3 air=sea?vec3(.17,.61,1.):atlas?vec3(.9,.53,.27):vec3(.75,.23,.15);
  float tau=6.2831853;
  float lat=dot(n,vec3(0.,.97,-.243));
  float lon=atan(n.x,dot(n,vec3(0.,.243,.97)))/tau+view.w*.011;
  vec2 q=vec2(lon,.37*lat);
  if(!atlas)q=vec2(lon*2.,.31*lat-.17);
  vec4 a=field(q),b=field(3.*q+.09*a.xy);
  vec4 v=field(9.*q+.18*b.xy);
  vec3 rock;
  vec3 dark=vec3(.008,.010,.023);
  vec3 radiance=vec3(0.);
  if(atlas){
    float h=lat+.017*a.y+.011*b.x+.008*v.w;
    float strip=.46+.26*sin(h*31.)+.17*sin(h*51.)+.14*sin(h*178.)+.12*a.y;
    rock=mix(vec3(.52,.263,.14),vec3(.98,.85,.67),strip);
    rock+=.12*v.z+.09*b.w;
    float dist=(n.z*.25-n.y)/(light.y-light.z*.25+.0001);
    vec3 hit=n+dist*light;
    float shadow=ring(length(hit),px+.02);
    day*=1.-.58*shadow*smoothstep(.03,.13,dist);
  } else if(sea) {
    float ice=smoothstep(.76,.93,abs(lat)+.24*b.x);
    float island=smoothstep(.034,.12,a.w+.52*b.y+.17*v.y);
    float storm=smoothstep(-.073,.28,.8*a.x+.76*b.y+.41*v.w+.063*sin(lat*37.));
    rock=mix(vec3(.022,.17,.42),vec3(.072,.61,.53),island);
    rock=mix(rock,vec3(.88,.96,.96),sat(.81*storm+ice));
    float spec=pow(sat(dot(n,normalize(light+vec3(0.,0.,1.)))),58.);
    rock+=vec3(.9,.81,.65)*spec*(1.-storm);
    dark+=vec3(.012,.026,.057)*(storm*.74+ice*.45+.32);
    float lights=field(q*28.).w;
    float cities=smoothstep(.06,.27,lights+v.z*.61)*island*(1.-storm);
    radiance+=vec3(.49,.26,.073)*pow(cities,3.)*(1.-day);
  } else {
    float rockiness=.53+.42*a.y+.36*b.x+.52*v.w;
    rock=vec3(.78,.32,.19)*rockiness;
    float cracks=abs(a.y+.29*b.y+.11*v.y);
    float hot=exp2(-cracks*67.)*sat(.49+b.w+v.z)*sat(.66+1.67*a.w);
    radiance+=vec3(1.,.34,.04)*hot;
    dark+=vec3(.033,.008,.003)*rockiness;
  }
  float limb=sat(1.-n.z);
  vec3 surface=dark+rock*day*(.27+.76*sqrt(max(0.,facing)))*vec3(1.,.91,.81);
  surface+=radiance+air*(.13+.73*glow)*pow(limb,2.3);
  surface+=vec3(1.,.82,.65)*glow*pow(limb,5.2);
  surface+=air*pow(limb,1.42)*.084;
  float disc=1.-smoothstep(1.-px,1.+px,r);
  float d=max(0.,r-1.);
  float alpha=disc+(1.-disc)*sat(.11+.91*glow)*(.68*exp2(-d*62.)+.17*exp2(-d*10.));
  vec3 rgb=surface*disc+(air+.27*glow)*(alpha-disc);
  if(atlas) {
    vec3 samplePoint=vec3(p,p.y*4.);
    float radius=length(samplePoint);
    float density=ring(radius,.7*fwidth(radius));
    float shadow=dot(samplePoint,light);
    float inShadow=smoothstep(.96,1.06,radius*radius-min(0.,shadow)*min(0.,shadow));
    // Filter the narrowest ringlets in their projected pixel footprint.
    float ds=fwidth(radius);
    float bands=.61+.085*sin(radius*28.)+.13*sin(radius*51.)*exp2(-380.*ds*ds);
    bands+=.14*sin(radius*128.)*exp2(-1900.*ds*ds)+.12*sin(radius*271.)*exp2(-7300.*ds*ds);
    float front=step(0.,p.y);
    float opacity=clamp(bands,.23,.85)*density*(1.-disc+disc*front);
    vec3 glitter=mix(vec3(.054,.035,.038),vec3(.94,.77,.56),inShadow);
    rgb=mix(rgb,glitter,opacity);
    alpha+=opacity*(1.-alpha);
  }
  color=vec4(rgb,alpha)*fog;
}`;

  // A Canvas-only path for older views, lost contexts and software WebGL.
  // Cache the distant dust and faint stars. The camera, stellar parallax
  // and foreground light still use exactly the same clocks and paths.
  function layer(width,height){
    const c=document.createElement('canvas');
    c.width=width;c.height=height;
    return c;
  }
  function noiseField(){
    const rand=random(73067);
    const field=new Float32Array(512*512);
    const map=Float32Array.from({length:65536},()=>rand()-.5);
    for(let grid=8,amp=.76;grid<=256;grid*=2,amp*=.57){
      const size=grid/512,mask=grid-1;
      for(let y=0,k=0;y<512;y++){
        const j=(y*size)|0;
        const row=j*256,next=((j+1)&mask)*256;
        let v=y*size-j;
        v=v*v*(3-2*v);
        for(let x=0;x<512;x++,k++){
          const i=(x*size)|0,r=(i+1)&mask;
          let u=x*size-i;
          u=u*u*(3-2*u);
          const a=map[row+i]*(1-u)+map[row+r]*u;
          const b=map[next+i]*(1-u)+map[next+r]*u;
          field[k]+=amp*(a*(1-v)+b*v);
        }
      }
    }
    return (x,y)=>field[((x*512|0)&511)|(((y*512|0)&511)<<9)];
  }
  function plate(){
    const w=1024,h=620,size=354, sheet=layer(w,h);
    const ctx=sheet.getContext('2d'), data=ctx.createImageData(w,h);
    const pixel=data.data;
    const field=noiseField(),sq=x=>x*x;
    const rgb=x=>255*x/(1+x);
    for(let j=0,k=0;j<h;j++)for(let i=0;i<w;i++,k+=4){
      const x=(i-w*.5)/size,y=(j-h*.5)/size;
      const edge=clamp((1.42-Math.abs(x))*4)*clamp((.86-Math.abs(y))*5);
      if(!edge)continue;
      const u=x/(1+y*.8),v=y/(.38+y*.304);
      const a=field(x*.58+.12,y*.58+.26);
      const b=field(x*1.36+.19*a,y*1.36+.51);
      const e=field(x*3.2+.22*b,y*3.2+.32*a);
      const f=field(x*7.1+.19*a,y*7.1+.4);
      const n=a+.57*b+.31*e+.18*f;
      const m=field(x*.72+.36,y*.72+.78)+.52*field(x*2.7+.13*a,y*2.7+.18);
      const r=Math.sqrt(u*u+v*v);
      const phase=Math.atan2(v,u)+2.4*Math.log(.048+r)+1.2+.44*n;
      const wave=sq(.5+.5*Math.cos(2*phase));
      const reach=Math.exp(-1.39*r*r);
      const arc=reach*(.12+wave)*Math.max(0,.27+1.34*n);
      const dust=1-.78*clamp(.62+1.47*m)*sq(.5+.5*Math.cos(phase*2+1.03));
      const core=Math.exp(-17*x*x-88*y*y)*(.74+.43*b);
      const knot=Math.exp(-63*x*x-394*y*y);
      const bulb=Math.exp(-340*x*x-1860*y*y)*5.84;
      const band=1-.79*clamp(.73+.91*m+.42*f)*Math.exp(-sq((y-.042+.029*a-.016*b+.29*x*x)*67)-x*x*10);
      let red=(.11*reach+arc*.43+.77*core)*dust+knot*2.65+bulb;
      let green=(.063*reach+arc*.5+.34*core)*dust+knot*1.13+bulb*.88;
      let blue=(.14*reach+arc*.91+.16*core)*dust+knot*.50+bulb*.57;
      const cloud=Math.exp(-sq((Math.abs(x)-.54)*3.1)-sq((y-.015)*3.83));
      const plume=cloud*sq(clamp(.51+m+.59*b+.41*e+.19*f))*(.5+.61*e);
      const shroud=(1-.84*clamp(n+.35)*clamp(r*1.8))*band;
      const mist=sq(clamp(.44+m))*clamp(Math.abs(y)*3);
      pixel[k]=rgb((red+plume*(x<0?.96:.07))*shroud+mist*.071);
      pixel[k+1]=rgb((green+plume*(x<0?.13:.75))*shroud+mist*.054);
      pixel[k+2]=rgb((blue+plume*(x<0?.62:1.04))*shroud+mist*.127);
      pixel[k+3]=255*edge;
    }
    ctx.putImageData(data,0,0);
    return sheet;
  }
  const lamp=['#ffc167','#ff744e','#4df8f3','#6eb5ff','#ffbf70','#cab8ff','#65fadc','#fa6792'];
  function lightAtlas(){
    const c=layer(128*8,128),ctx=c.getContext('2d');
    for(let id=0;id<8;id++){
      const color=lamp[id],x=128*id+64;
      const g=ctx.createRadialGradient(x,64,0,x,64,64);
      g.addColorStop(0,'#ffffff');
      g.addColorStop(.065,color);
      g.addColorStop(.18,color+'5a');
      g.addColorStop(.47,color+'16');
      g.addColorStop(1,color+'00');
      ctx.fillStyle=g;ctx.fillRect(x-64,0,128,128);
      ctx.fillStyle='#fff';ctx.fillRect(x-4,60,8,8);
      ctx.fillStyle=color+'7a';ctx.fillRect(x-.65,21,1.3,86);ctx.fillRect(x-43,63.35,86,1.3);
    }
    return c;
  }
  function renderFallback(){
    const background=plate(), light=lightAtlas();
    const points=stars();
    const sky=layer(1760,1144),ctx=sky.getContext('2d',{willReadFrequently:true});
    const surface=layer(2,2), out=surface.getContext('2d',{alpha:false});
    ctx.drawImage(background,880-512*624/354,572-310*624/354,1024*624/354,620*624/354);
    ctx.globalCompositeOperation='lighter';
    let moving=0;
    for(let k=0;k<points.length;k+=8){
      if(points[k+6]>=2){moving=k;break;}
      const disc=points[k+6]===0;
      const factor=disc?1/Math.max(.46,1-.346*points[k+1]):1;
      const x=points[k]*factor, y=points[k+1]*(disc?.384:1)*factor;
      const lum=points[k+3],temp=points[k+4];
      const alpha=clamp((.07+lum*lum)*(disc?.61:1.05))*clamp((.87-Math.abs(y))*9)*clamp((1.41-Math.abs(x))*9);
      if(!alpha)continue;
      const i=880+x*624,j=572+y*624,d=.43+lum*.88;
      ctx.fillStyle=temp>.79?'#84c1ff':temp<.31?'#ffa062':'#fff5ec';
      ctx.globalAlpha=alpha;
      ctx.fillRect(i,j,d,d);
      if(lum>1.16)ctx.drawImage(light,(temp>.79?3:temp<.31?0:5)*128,0,128,128,i-8,j-8,16,16);
    }
    return function fallback(target,s){
      const {scale,t,f:{w,h}}=s;
      // Bound the software work even for a full-screen Retina canvas.
      const dpr=Math.min(s.f.dpr||1,Math.sqrt(1120000/(w*h)));
      const width=Math.max(1,Math.round(w*dpr)),height=Math.max(1,Math.round(h*dpr));
      if(surface.width!==width)surface.width=width;
      if(surface.height!==height)surface.height=height;
      out.setTransform(width/w,0,0,height/h,0,0);
      const unit=clamp(Math.sqrt(scale/650),.54,1.9);
      const mx=w*.5+s.cx*scale,my=h*.5+s.cy*scale;
      const ax=Math.cos(s.angle),ay=Math.sin(s.angle);
      const dx=-s.x*.038-.02*Math.sin(t*.31),dy=-s.y*.038-.02*Math.cos(t*.23);
      out.save();
      out.fillStyle='#03040b';
      out.fillRect(0,0,w,h);
      out.translate(mx,my);
      out.rotate(s.angle);
      const unitSky=scale/624;
      out.drawImage(sky,-880*unitSky,-572*unitSky,1760*unitSky,1144*unitSky);
      out.restore();
      out.save();
      out.globalCompositeOperation='lighter';
      for(let k=moving;k<points.length;k+=8){
        const id=points[k+5],group=points[k+6]===3;
        let x=points[k],y=points[k+1],m=points[k+3],z=points[k+2];
        let fade=1;
        const strike=s.voices[id*4],tone=s.voices[id*4+2];
        if(group){
          const ring=(s.voices[id*4+1]*1.78-z)*6.8;
          const harmonic=.84+.33*Math.sin(25*points[k+7]+s.voices[id*4+3]*6.28);
          m*=1+.28*tone+.48*strike*(.3+1.4*Math.exp(-ring*ring)*harmonic);
        }else{
          z-=t*.023;z-=Math.floor(z);
          if(z<.04)continue;
          x=(x+dx)/z;y=(y+dy)/z;
          fade=clamp((z-.04)*9)*clamp((1-z)*4.3);
          m*=(.58+.18/z)*(1+.12*tone+.19*strike);
        }
        const px=mx+scale*(ax*x-ay*y),py=my+scale*(ay*x+ax*y);
        if(px < -32||py < -32||px>w+32||py>h+32)continue;
        out.globalAlpha=fade*clamp(m*m)*clamp(scale/548,.38,1);
        if(m>.91){
          const r=m*m*4.9*unit;
          out.drawImage(light,id*128,0,128,128,px-r,py-r,r*2,r*2);
        }else{
          const d=(.54+m)*unit;
          out.fillStyle=lamp[id];
          out.fillRect(px,py,d,d);
        }
      }
      out.restore();
      const p=encounter(s);
      if(p&&root.PlanetArt?.draw){
        out.save();
        out.globalAlpha=p.opacity;
        const x=s.cx-p.x,y=s.cy-p.y,len=Math.hypot(x,y);
        root.PlanetArt.draw(out,[3,4,1][p.id],w/2+p.x*scale,h/2+p.y*scale,p.r*scale,x/len,y/len,t);
        out.restore();
      }
      target.drawImage(surface,0,0,w,h);
    };
  }


  // Queue every link before querying any status or uniform. ANGLE can
  // compile while the CPU places stars, even without the KHR extension.
  function compile(gl,vertex,fragment,names=[]){
    const program=gl.createProgram();
    function attach(stage,source){
      const shader=gl.createShader(stage);
      gl.shaderSource(shader,source);
      gl.compileShader(shader);
      gl.attachShader(program,shader);
      gl.deleteShader(shader);
    }
    attach(gl.VERTEX_SHADER,vertex);
    attach(gl.FRAGMENT_SHADER,fragment);
    gl.linkProgram(program);
    let uniforms;
    return function use(state,w,h,planet){
      if(!uniforms){
        if(!gl.getProgramParameter(program,gl.LINK_STATUS)){
          const message=gl.getAttachedShaders(program).map(s=>gl.getShaderInfoLog(s)).join(' ');
          throw Error(message+' '+gl.getProgramInfoLog(program));
        }
        uniforms={};
        for(const name of names)uniforms[name]=gl.getUniformLocation(program,name);
      }
      const {view:v,eye:e,camera:cam,music:c,song:notes,body,axis,fog}=uniforms;
      gl.useProgram(program);
      if(!state)return;
      gl.uniform4f(v,w,h,state.scale*w/state.f.w,state.t);
      if(e)gl.uniform4f(e,state.cx,state.cy,Math.cos(state.angle),Math.sin(state.angle));
      if(cam)gl.uniform4f(cam,state.x,state.y,state.zoom,state.tilt);
      if(c)gl.uniform3fv(c,state.music);
      if(notes)gl.uniform4fv(notes,state.voices);
      if(planet){
        const {x,y,r,id,angle,opacity}=planet;
        const dx=state.cx-x,dy=state.cy-y,len=Math.hypot(dx,dy);
        gl.uniform4f(body,x,y,r,id);
        gl.uniform4f(axis,Math.cos(angle),Math.sin(angle),dx/len,dy/len);
        gl.uniform1f(fog,opacity);
      }
    };
  }
  function newTexture(gl,side,pixels=null){
    const target=gl.TEXTURE_2D;
    const texture=gl.createTexture();
    gl.bindTexture(target,texture);
    gl.texImage2D(target,0,gl.RGBA,side,side,0,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
    gl.texParameteri(target,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(target,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    return texture;
  }
  // Bake four independent, tileable turbulence fields in the same texture.
  function turbulence(gl,bake){
    const side=1024,rand=random(71428);
    const framebuffer=gl.createFramebuffer();
    const texture=newTexture(gl,side);
    gl.bindFramebuffer(gl.FRAMEBUFFER,framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture,0);
    const base=newTexture(gl,8,Uint8Array.from({length:256},()=>rand()*255));
    bake();
    gl.viewport(0,0,side,side);
    gl.drawArrays(gl.TRIANGLES,0,3);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    gl.deleteFramebuffer(framebuffer);
    gl.deleteTexture(base);
    gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  }
  function renderGPU(){
    const surface=document.createElement('canvas');
    const gl=surface.getContext('webgl2',{alpha:false,antialias:false,depth:false,stencil:false,failIfMajorPerformanceCaveat:true});
    if(!gl)return;
    const debug=gl.getExtension('WEBGL_debug_renderer_info');
    if(debug&&/swiftshader|llvmpipe|software renderer/i.test(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL))){
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return;
    }
    gl.getExtension('KHR_parallel_shader_compile');
    const bake=compile(gl,quadVert,gasFrag);
    const paint=compile(gl,quadVert,skyFrag,['view','eye','camera','music']);
    const scatter=compile(gl,starsVert,starsFrag,['view','eye','camera','song']);
    const globe=compile(gl,flyVert,flyFrag,['view','body','axis','fog']);
    gl.flush();
    const data=stars();
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
    for(let n=0;n<2;n++){
      gl.enableVertexAttribArray(n);
      gl.vertexAttribPointer(n,4,gl.FLOAT,false,32,n*16);
    }
    turbulence(gl,bake);
    gl.blendFunc(gl.ONE,gl.ONE);
    const count=data.length/8;
    return {
      draw(ctx,s){
        if(gl.isContextLost())return false;
        const {w,h,dpr=1}=s.f;
        const px=Math.min(dpr,Math.sqrt(2350000/(w*h)));
        const width=Math.max(1,Math.round(w*px)),height=Math.max(1,Math.round(h*px));
        if(surface.width!==width)surface.width=width;
        if(surface.height!==height)surface.height=height;
        gl.viewport(0,0,width,height);
        paint(s,width,height);
        gl.drawArrays(gl.TRIANGLES,0,3);
        gl.enable(gl.BLEND);
        scatter(s,width,height);
        gl.drawArrays(gl.POINTS,0,count);
        const p=encounter(s);
        if(p){
          gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
          globe(s,width,height,p);
          gl.drawArrays(gl.TRIANGLES,0,3);
          gl.blendFunc(gl.ONE,gl.ONE);
        }
        gl.disable(gl.BLEND);
        ctx.drawImage(surface,0,0,w,h);
        return true;
      },
      dispose(){gl.getExtension('WEBGL_lose_context')?.loseContext();}
    };
  }

  // A thumbnail, the interactive view and a video render may coexist.
  // They share the costly GPU resources but never share camera state.
  let common;
  root.OrbitaGalaxy=class {
    constructor(){
      this.voices=new Float32Array(32);
    }
    draw(ctx,f){
      if(!(f.w>0&&f.h>0))return;
      const state=frameState(f,this.voices);
      if(!this.device){
        this.device=common??={users:0};
        this.device.users++;
      }
      const dev=this.device;
      try{
        if(dev.gpu===undefined)dev.gpu=renderGPU()||null;
        if(dev.gpu&&dev.gpu.draw(ctx,state))return;
      }catch(error){
        console.warn('Using the software galaxy',error);
        dev.gpu?.dispose();
        dev.gpu=null;
      }
      dev.slow??=renderFallback();
      dev.slow(ctx,state);
    }
    dispose(){
      if(!this.device)return;
      if(!--this.device.users){
        this.device.gpu?.dispose();
        common=undefined;
      }
      this.device=undefined;
    }
  };
})(globalThis);
