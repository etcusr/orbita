/* A perspective flight through luminous spiral arms. All coordinates and
   light envelopes are functions of the supplied clock, including on seeks. */
(function galaxy(root){
  'use strict';
  const TAU=Math.PI*2;
  const clamp=(x,lo=0,hi=1)=>x<lo?lo:x>hi?hi:x;
  function random(seed){
    return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  }

  function frameState(f,voices){
    const t=f.reduce?0:(f.time||0), x=f.x||0,y=f.y||0;
    const zoom=f.zoom||1;
    const angle=(f.spin||0)-.311+.104*Math.sin(t*.042);
    const scale=Math.max(f.h*(.646+.108*clamp(f.w/f.h-.36)),f.w*.51)*zoom;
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
    // Each cloud crosses the camera once per half orbit. The eye advances
    // along z, so nearby filaments separate much faster than the horizon.
    function cloud(blue){
      const tick=t/20.5+(blue?.33:.59),pass=Math.floor(tick),age=tick-pass;
      const heading=(blue?.16:Math.PI-.21)+.74*Math.sin(pass*2.39+(blue?-.69:-.32));
      const z=1.15-.98*age;
      const ramp=clamp(Math.min(age/.23,(1-age)/.26));
      const opacity=ramp*ramp*(3-2*ramp);
      return [Math.cos(heading),Math.sin(heading),z,opacity];
    }
    return {f,t,x,y,scale,cx,cy,angle,tilt,zoom,voices,music,warm:cloud(false),cool:cloud(true)};
  }

  // Pass the limb of a planet once in a while. A forward-moving eye sees
  // both the apparent radius and the distance from the apex grow as 1 / z.
  function encounter(s){
    const cycle=41;
    const pass=Math.floor(s.t/cycle);
    const u=(s.t-pass*cycle-4)/24;
    if(!(u>0&&u<1))return;
    const id=(pass%3+3)%3;
    const tall=clamp(1.48-s.f.w/s.f.h);
    // On a tall phone let the ringed planet pass beneath the core. On a
    // wide stage the same encounter can use all of the left-hand wing.
    const dir=s.angle+[.79+.41*tall,3.18-1.11*tall,-.055-.27*tall][id]+.12*Math.sin(pass*2.4);
    const z=1.-u*.982+3.1*Math.max(0,1.-u*2.7)**3;
    const r=[.064,.052,.054][id]/z;
    const orbit=.235-.064*tall;
    const x=(orbit*Math.cos(dir)-.029*s.x)/z+s.cx;
    const y=(orbit*Math.sin(dir)-.029*s.y)/z+s.cy;
    const extent=r*(id===1?2.16:1.55);
    if(Math.abs(x)>s.f.w/(2*s.scale)+extent||Math.abs(y)>s.f.h/(2*s.scale)+extent)return;
    const angle=s.angle+[.42,-.19,.76][id];
    const opacity=clamp(u*5.)*clamp((1.-u)*16);
    return {x,y,r,id,angle,opacity:opacity*opacity*(3-2*opacity)};
  }

  // Catalogue order also sets the draw order around the clouds.
  const core=65000,outer=17400,distant=core+outer,flow=9300,group=449;
  function stars(){
    const rand=random(801915);
    const cloud=()=>rand()+rand()+rand()-1.5;
    const data=new Float32Array((distant+flow+8*group)*8);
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
    for(let i=0;i<outer;i++){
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

void main(){
  float t=view.w;
  vec2 dir=(vec2(uv.x,1.-uv.y)-.5)*view.xy/view.z;
  vec2 q=dir-eye.xy;
  vec2 p=mat2(eye.z,-eye.w,eye.w,eye.z)*q;
  vec3 c=vec3(.004,.006,.019);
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
  vec3 young=mix(vec3(.30,.39,1.26),vec3(.13,.74,1.38),sat(.51+m.x+.84*a.x+p.x*.72));
  vec3 stars=mix(old,young,smoothstep(.15,.83,r+wisps*.1));
  c+=mix(vec3(.091,.054,.134),vec3(.033,.048,.12),sat(.5+p.x))*reach;
  c+=stars*swath*(.16+.94*clumps+.91*knots);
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
  c+=vec3(1.,.73,.42)*oval(p,vec2(.19,.0037))*.49;
  c+=vec3(.92,.56,.27)*oval(p,vec2(.235,.00122))*.38;
  float seam=p.y+.014+.83*p.x*p.x+.247*p.x+.034*m.y+.018*b.y+.007*e.z;
  c*=exp2(-vec3(.66,.93,1.5)*exp2(-sq(seam*114.)-sq((p.x+.18)*5.75))*sat(.62+a.w+b.w));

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
  vec3 red=mix(vec3(1.28,.062,.105),vec3(.52,.087,1.03),sat(.37+1.3*f.w+d.w));
  vec3 blue=mix(vec3(.117,.204,1.03),vec3(.015,1.07,1.39),sat(.55+1.3*f.w+d.w));
  vec3 veil=red*left*(1.+.57*music.x)+blue*right*(1.+.57*music.z);
  float pillar=.31-d.x-f.x*1.17-.43*n.x-.25*j.x;
  c+=veil*(hot*hot*1.59+.42*ridge+.58*hot)*(.88+.59*f.w);
  c+=vec3(.73,.56,.67)*(left+right)*sq(sat(hot-.29))*.66;
  c*=exp2(-3.64*(.42+.65*hot)*sat(pillar)*sat(length(p)*2.));
  c+=veil*exp2(-sq((pillar-.09)*9.))*.69*hot;
  c+=veil*exp2(-sq((pillar-.09)*37.))*.4*hot;

  c*=1.+music.y*.022;
  c=1.-exp2(-1.4*c);
  c*=1.-.41*smoothstep(.22,.94,length((uv-.5)*1.31));
  float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  color=vec4(c+(grain-.5)*.008,1.);
}`;

  const dustFrag=`#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D gas;
uniform vec4 view,eye,camera,warm,cool;
uniform vec3 music;
out vec4 color;

float sat(float v){return clamp(v,0.,1.);}
float sq(float v){return v*v;}
vec4 field(vec2 p){return texture(gas,p)-.5;}

// The luminous edge of a molecular cloud. One side faces the galactic
// centre, while the column of dust behind it shades more distant stars.
vec4 plume(vec2 p,vec4 pane,bool blue){
  vec2 u=mat2(pane.x,-pane.y,pane.y,pane.x)*p;
  vec2 q=u*(blue?vec2(1.,-1.):vec2(1.04,1.));
  q/=max(.68,1.-.26*q.y+.13*q.x);
  float pass=floor(view.w/20.5+(blue?.33:.59));
  vec2 offset=(blue?vec2(.77,.18):vec2(.25,.49))+fract(pass*vec2(.367,.790));
  vec4 a=field(.69*q+offset);
  vec4 b=field(1.94*q+.11*a.xy+.18);
  vec4 c=field(5.87*q+.119*b.xw+.54);
  vec4 d=field(17.4*q+.13*c.xw+.66);
  vec4 f=field(q*1.56-.033*a.xy+offset+vec2(.075*pane.z,-.042*pane.z));
  float veil=a.y+.51*b.y+.255*c.y+.126*d.y;
  float filaments=a.x+.67*b.z+.41*c.y+.22*d.w;
  float shape=q.x-.26-.071*sin(14.*q.y+1.9*a.y)-.24*q.y*q.y;
  float edge=shape+.22*veil+.029*f.x;
  float height=exp2(-3.1*sq(q.y-.01));
  float reach=height*exp2(-7.3*sq(q.x-.317))*pane.w*smoothstep(.072,.245,length(q));
  float dust=reach*sat(.79+.73*b.x+.81*a.z+.69*c.x+.35*d.x);
  float alpha=dust*(.12+.87*smoothstep(-.016,.055,edge));
  float hot=sat(.52+filaments*1.33);
  float light=hot*hot*.83+.189;
  float glow=exp2(-14.6*abs(edge+.046));
  float rim=exp2(-77.*abs(edge))+.31*exp2(-276.*abs(edge));
  float curl=exp2(-95.*abs(edge+.052+.044*b.y+.011*c.z));
  vec3 hue=blue?vec3(.064,.36,1.):vec3(1.14,.067,.17);
  vec3 bright=blue?vec3(.102,1.13,1.56):vec3(1.66,.657,.217);
  vec3 penumbra=blue?vec3(.103,.076,.307):vec3(.39,.052,.408);
  vec3 lightColor=mix(hue,bright,sat(.38+.81*c.w+.97*filaments));
  vec3 front=lightColor*(.55*glow+.089*curl)+bright*.67*rim;
  front+=penumbra*(.35+.59*hot)*exp2(-5.41*abs(edge+.117));
  float shadow=sat(.20-1.6*f.w-.92*a.z-1.29*c.z-.72*d.y);
  front*=1.-shadow*.36;
  front+=vec3(.74,.79,.84)*(.23*rim+.21*curl)*sat(.37+f.z+d.y);
  front+=bright*exp2(-137.*abs(edge+.042+.18*f.w+.11*f.y))*.14*hot;
  front*=light*reach*(1.+(blue?music.z:music.x)*.46);
  front/=1.+front*.28;
  return vec4(front,alpha);
}

void main(){
  float t=view.w;
  vec2 dir=(vec2(uv.x,1.-uv.y)-.5)*view.xy/view.z;
  vec2 p=mat2(eye.z,-eye.w,eye.w,eye.z)*(dir-eye.xy);
  vec2 pan=camera.xy*.087+.026*vec2(sin(t*.31),cos(t*.23));
  vec4 red=plume(p*warm.z+pan,warm,false);
  vec4 blue=plume(p*cool.z+pan,cool,true);
  // At a depth wrap the nearer cloud is already transparent.
  vec4 dust=warm.z<cool.z?red+blue*(1.-red.a):blue+red*(1.-blue.a);
  dust.rgb*=1.-.49*smoothstep(.24,.93,length((uv-.5)*1.31));
  color=dust;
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
    life=.639;
    response*=.57;
  } else if(traits.z>2.5) {
    // Each voice sends an independent pulse through its own open cluster.
    float ring=(voice.y*1.78-d)*6.8;
    float harmonic=.84+.33*sin(25.*phase+voice.w*6.28);
    float echo=exp2(-ring*ring);
    response=voice.x*((1.4+2.55*d)*echo*harmonic+.57)+voice.z*.67;
    if(d==0.)beacon=(id==1||id==2?1.8:.72)+voice.x+.62*voice.z;
    shade=mix(shade,lights[id],.68);
    mass*=1.+.22*response;
    life=.79;
    bright=max(0.,mass-.38);
  } else if(traits.z>1.5){
    // Stars move past the camera in 3D, fading near both clipping planes.
    d=fract(d-(phase<.19?.089:.039)*t);
    life=smoothstep(.04,.152,d)*(1.-smoothstep(.77,1.,d));
    near=1./max(.036,d);
    p=(p-camera.xy*.038-.02*vec2(sin(t*.31),cos(t*.23)))*near;
    mass*=.58+.22*near;
    if(phase<.19)mass*=.69;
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
  float streak=max(0.,near-3.5)*(phase<.19?1.31:.56)*length(delta);
  trail=vec3(delta/max(.001,length(delta)),1./(1.+streak));
  core*=1.+flare*.24+beacon*.69;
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
    float halo=2.2/(10.+.65*r)+.038*exp2(-r*.012);
    float spike=exp2(-min(p.x*p.x,p.y*p.y)*8.-sqrt(r)*.244);
    float cross=exp2(-min((p.x+p.y)*(p.x+p.y),(p.x-p.y)*(p.x-p.y))*4.-sqrt(r)*.39);
    v+=profile.y*halo+profile.z*(.44*spike+.14*cross);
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
float sq(float v){return v*v;}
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
  vec4 w=field(21.*q+.29*v.yw);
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
    float coast=a.w+.52*b.y+.17*v.y+.11*w.x;
    float island=smoothstep(.034,.098,coast);
    float pressure=.81*a.x+.66*b.y+.33*v.w+.29*w.y;
    float strand=sin((lat+.14*b.z+.065*v.w)*49.)*.086;
    float storm=smoothstep(-.13,.34,pressure+strand);
    float shoal=exp2(-sq((coast-.037)*19.));
    vec3 land=mix(vec3(.066,.33,.32),vec3(.78,.67,.41),sat(.51+1.3*a.z+b.y+v.z+w.x));
    rock=mix(vec3(.015,.16,.41)+vec3(.027,.41,.42)*shoal,land,island);
    rock=mix(rock,vec3(.86,.95,1.),sat(.89*storm+ice+.12*w.z));
    float spec=pow(sat(dot(n,normalize(light+vec3(0.,0.,1.)))),58.);
    rock+=vec3(.9,.81,.65)*spec*(1.-storm);
    dark+=vec3(.012,.026,.057)*(storm*.74+ice*.45+.32);
    float lights=field(q*28.).w;
    float cities=smoothstep(.014,.24,lights+v.z*.61+.21*w.z)*island*(1.-storm);
    radiance+=vec3(.72,.39,.093)*pow(cities,3.)*(1.-day);
  } else {
    float rockiness=.53+.42*a.y+.36*b.x+.52*v.w;
    rock=vec3(.78,.32,.19)*rockiness;
    float cracks=abs(a.y+.29*b.y+.11*v.y+.036*w.y);
    float hot=exp2(-cracks*67.)*sat(.49+b.w+v.z)*sat(.66+1.67*a.w);
    float magma=exp2(-cracks*21.)*sat(.28+b.w+v.z*.81+w.y*.59);
    radiance+=vec3(1.17,.43,.045)*hot+vec3(.64,.057,.006)*magma;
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
  // Backlight scatters high above the limb at the closest approach to
  // the source. Keep the point-spread function circular in camera space.
  vec2 edgePoint=axis.zw*.992-uv;
  float size=min(1.,view.z*body.z*.023);
  float glare=.44+.24*sin(view.w*.64+.17);
  float drop=exp2(-length(edgePoint)*9.1);
  float line=exp2(-abs(edgePoint.y)*68.-abs(edgePoint.x)*4.37);
  vec3 lightColor=mix(air,vec3(1.,.956,.84),.59);
  rgb+=lightColor*size*glare*(.55*drop+.6*line);
  color=vec4(rgb,alpha)*fog;
}`;

  // A Canvas-only path for older views, lost contexts and software WebGL.
  // Cache the distant dust and faint stars. The camera, stellar parallax
  // and foreground light still use exactly the same clocks and paths.
  function layer(width,height){
    if(!root.document)return new OffscreenCanvas(width,height);
    const c=document.createElement('canvas');
    c.width=width;c.height=height;
    return c;
  }
  function noiseField(){
    const rand=random(73067);
    const field=new Float32Array(512*512);
    const map=new Float32Array(65536);
    for(let i=0;i<map.length;i++)map[i]=rand()-.5;
    // Horizontal interpolation is identical on every scanline between
    // two lattice rows. Reuse those two rows without rounding to float32.
    let a=new Float64Array(512),b=new Float64Array(512);
    for(let grid=8,amp=.76;grid<=256;grid*=2,amp*=.57){
      const size=grid/512,mask=grid-1,span=512/grid;
      function row(buffer,j){
        for(let x=0;x<512;x++){
          const i=x*size|0;
          let u=x*size-i;
          u=u*u*(3-2*u);
          buffer[x]=map[j+i]*(1-u)+map[j+((i+1)&mask)]*u;
        }
      }
      row(b,0);
      for(let y=0,k=0;y<512;y++){
        const j=y*size|0;
        if(y%span===0){
          const swap=a;a=b;b=swap;
          row(b,((j+1)&mask)*256);
        }
        let v=y*size-j;
        v=v*v*(3-2*v);
        for(let x=0;x<512;x++,k++)field[k]+=amp*(a[x]*(1-v)+b[x]*v);
      }
    }
    return (x,y)=>field[((x*512|0)&511)|(((y*512|0)&511)<<9)];
  }
  // Radiance falls exponentially. A small table shared between the
  // distant sky and both foreground clouds is accurate to a fraction
  // of a channel value in an eight-bit canvas.
  function exposure(){
    const table=new Float32Array(6150);
    for(let i=0;i<table.length;i++)table[i]=Math.exp(-i/512);
    return x=>x>=12?0:table[(x*512+.5)|0];
  }
  function plate(field,fall){
    const w=768,h=464,size=266,sheet=layer(w,h);
    const ctx=sheet.getContext('2d'), data=ctx.createImageData(w,h);
    const pixel=data.data;
    const sq=x=>x*x;
    // Rotate a unit vector through the spiral's logarithmic pitch. The
    // double angle gives two arms and avoids taking atan for every pixel.
    const pitch=new Float32Array(6144);
    for(let i=0;i<3072;i++){
      const a=4.8*Math.log(.048+i/1536)+2.4;
      pitch[i*2]=Math.cos(a);
      pitch[i*2+1]=Math.sin(a);
    }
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
      const r2=u*u+v*v,r=Math.sqrt(r2);
      const reach=fall(1.39*r2);
      let arc=0,dust=1;
      if(r2>0&&r2<3.99){
        const p=2*(r*1536|0);
        const t=.88*n,cos=1-t*t*(.5-t*t/24),sin=t*(1-t*t/6);
        const dx=(u*u-v*v)/r2,dy=2*u*v/r2;
        const x=dx*pitch[p]-dy*pitch[p+1],y=dx*pitch[p+1]+dy*pitch[p];
        const wave=x*cos-y*sin;
        arc=reach*(.12+sq(.5+.5*wave))*Math.max(0,.27+1.34*n);
        const lane=.515*wave-.857*(x*sin+y*cos);
        dust=1-.78*clamp(.62+1.47*m)*sq(.5+.5*lane);
      }
      const core=fall(17*x*x+88*y*y)*(.74+.43*b);
      const knot=fall(63*x*x+394*y*y);
      const bulb=fall(340*x*x+1860*y*y)*5.84;
      const band=1-.79*clamp(.73+.91*m+.42*f)*fall(sq((y-.042+.029*a-.016*b+.29*x*x)*67)+x*x*10);
      let red=(.11*reach+arc*.43+.77*core)*dust+knot*2.65+bulb;
      let green=(.063*reach+arc*.5+.34*core)*dust+knot*1.13+bulb*.88;
      let blue=(.14*reach+arc*.91+.16*core)*dust+knot*.50+bulb*.57;
      const cloud=fall(sq((Math.abs(x)-.54)*3.1)+sq((y-.015)*3.83));
      const plume=cloud*sq(clamp(.51+m+.59*b+.41*e+.19*f))*(.5+.61*e);
      const shroud=(1-.84*clamp(n+.35)*clamp(r*1.8))*band;
      const mist=sq(clamp(.44+m))*clamp(Math.abs(y)*3);
      pixel[k]=rgb((red+plume*(x<0?1.14:.07))*shroud+mist*.059);
      pixel[k+1]=rgb((green+plume*(x<0?.091:.82))*shroud+mist*.044);
      pixel[k+2]=rgb((blue+plume*(x<0?.77:1.19))*shroud+mist*.114);
      pixel[k+3]=255*edge;
    }
    ctx.putImageData(data,0,0);
    return sheet;
  }
  function dustLayer(field,fall,blue){
    const w=304,h=502,image=new ImageData(w,h);
    const pixels=image.data;
    const sq=x=>x*x;
    for(let j=0,k=0;j<h;j++)for(let i=0;i<w;i++,k+=4){
      const x=(i+.5)/w*.76,y=((j+.5)/h-.5)*1.25;
      const taper=clamp(x*8)*clamp((.76-x)*6)*clamp((.625-Math.abs(y))*6);
      if(!taper)continue;
      const u=x+(blue?.33:.17),v=(blue?-y:y)+(blue?.13:.64);
      const a=field(.71*u,.71*v);
      const b=field(1.67*u+.13*a,1.67*v+.157*a);
      const c=field(4.93*u+.111*b,4.93*v+.113*a);
      const d=field(14.1*u+.11*c,14.1*v+.117*a);
      const n=a+.52*b+.23*c+.11*d;
      const m=field(u+.29,.86*v)+.62*field(u*3.6,v*3.6-.12*b)+.37*d;
      const edge=x-.282-.071*Math.sin(13*y+1.61*a)-.24*y*y+.231*n;
      const reach=taper*fall(4.9*sq(x-.31)+2.18*y*y);
      const dust=clamp(.68+.8*m+.76*c+.47*d)*(.16+.84*clamp(.34+edge*14.));
      const halo=fall(Math.abs(edge+.047)*10.4);
      const rim=fall(58*Math.abs(edge))+.28*fall(130*Math.abs(edge+.052+.044*b));
      const penumbra=fall(4.62*Math.abs(edge+.12));
      const hot=.157+.86*sq(clamp(.51+1.46*m));
      const bright=hot*(.48*halo+.76*rim);
      const shade=hot*(.36*penumbra+.33*halo);
      const alpha=clamp(Math.max(.72*shade+bright*1.12,dust));
      const ratio=255/Math.max(.001,alpha);
      pixels[k]=ratio*(blue?.066*shade+.15*bright:.69*shade+1.28*bright);
      pixels[k+1]=ratio*(blue?.19*shade+.88*bright:.071*shade+.56*bright);
      pixels[k+2]=ratio*(blue?.72*shade+1.29*bright:.54*shade+.21*bright);
      pixels[k+3]=255*reach*alpha;
    }
    return image;
  }

  const lamp=['#ffc167','#ff744e','#4df8f3','#6eb5ff','#ffbf70','#cab8ff','#65fadc','#fa6792'];
  function lightAtlas(){
    const c=layer(128*8,128),ctx=c.getContext('2d');
    for(let id=0;id<8;id++){
      const color=lamp[id],x=128*id+64;
      const g=ctx.createRadialGradient(x,64,0,x,64,64);
      g.addColorStop(0,'#ffffff');
      g.addColorStop(.042,'#ffffff');
      g.addColorStop(.087,color+'ca');
      g.addColorStop(.18,color+'3e');
      g.addColorStop(.47,color+'12');
      g.addColorStop(1,color+'00');
      ctx.fillStyle=g;ctx.fillRect(x-64,0,128,128);
      ctx.save();
      ctx.translate(x,64);
      const spike=ctx.createLinearGradient(0,0,60,0);
      spike.addColorStop(0,'#ffffff');
      spike.addColorStop(.31,color+'6e');
      spike.addColorStop(1,color+'00');
      ctx.fillStyle=spike;
      for(let j=0;j<4;j++){
        ctx.beginPath();
        ctx.moveTo(0,-1.23);ctx.lineTo(60,0);ctx.lineTo(0,1.23);ctx.fill();
        ctx.rotate(Math.PI/2);
      }
      ctx.restore();
    }
    return c;
  }
  function backdrop(field,fall,light){
    const background=plate(field,fall);
    const points=stars();
    const sky=layer(1760,1144),ctx=sky.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(background,880-384*624/266,572-232*624/266,768*624/266,464*624/266);
    // Accumulate each distant star in four adjacent pixels in one pass.
    const starsImage=ctx.getImageData(0,0,sky.width,sky.height);
    const pixels=starsImage.data,flares=[];
    const stride=sky.width*4;
    function spot(p,l,r,g,b){
      pixels[p]+=l*r;
      pixels[p+1]+=l*g;
      pixels[p+2]+=l*b;
      pixels[p+3]=Math.max(pixels[p+3],l*255);
    }
    const moving=distant*8;
    for(let k=0;k<moving;k+=8){
      const disc=points[k+6]===0;
      const factor=disc?1/Math.max(.46,1-.346*points[k+1]):1;
      const x=points[k]*factor, y=points[k+1]*(disc?.384:1)*factor;
      const lum=points[k+3],temp=points[k+4];
      const alpha=clamp((.07+lum*lum)*(disc?.61:1.05))*clamp((.87-Math.abs(y))*9)*clamp((1.41-Math.abs(x))*9);
      if(!alpha)continue;
      const i=880+x*624,j=572+y*624,d=.43+lum*.88;
      const col=i|0,row=j|0,fu=i-col,fv=j-row,p=4*(row*sky.width+col);
      if(col<0||col+1>=sky.width)continue;
      const power=alpha*d*d;
      const r=temp>.79?132:255,g=temp>.79?193:temp<.31?160:245,b=temp>.79?255:temp<.31?98:236;
      spot(p,power*(1-fu)*(1-fv),r,g,b);
      spot(p+4,power*fu*(1-fv),r,g,b);
      spot(p+stride,power*(1-fu)*fv,r,g,b);
      spot(p+stride+4,power*fu*fv,r,g,b);
      if(lum>1.16)flares.push(i,j,temp>.79?3:temp<.31?0:5,alpha);
    }
    ctx.putImageData(starsImage,0,0);
    ctx.globalCompositeOperation='lighter';
    for(let i=0;i<flares.length;i+=4){
      ctx.globalAlpha=flares[i+3];
      ctx.drawImage(light,flares[i+2]*128,0,128,128,flares[i]-8,flares[i+1]-8,16,16);
    }
    // Let the scratch pixels and far points go once the plate is ready.
    return {sky,points:points.slice(moving)};
  }
  function canvasTiles(){
    const field=noiseField(),fall=exposure(),light=lightAtlas();
    const red=dustLayer(field,fall,false),blue=dustLayer(field,fall,true);
    const {sky,points}=backdrop(field,fall,light);
    return {sky,red,blue,points};
  }
  function bitmap(image){
    if(!image.data)return image;
    const c=layer(image.width,image.height);
    c.getContext('2d').putImageData(image,0,0);
    return c;
  }
  function renderFallback(tiles=canvasTiles()){
    const {points}=tiles,light=lightAtlas();
    const brightness=new Float64Array(8);
    const orbit={cx:0,cy:0,actions:{invalidate(){}}};
    const sky=bitmap(tiles.sky),red=bitmap(tiles.red),blue=bitmap(tiles.blue);
    const surface=layer(2,2),buffer=surface.getContext('2d',{alpha:false});
    function fallback(target,s){
      const {scale,t,f:{w,h}}=s;
      // Bound the software work even for a full-screen Retina canvas.
      const dpr=Math.min(s.f.dpr||1,Math.sqrt(1120000/(w*h)));
      const width=Math.max(1,Math.round(w*dpr)),height=Math.max(1,Math.round(h*dpr));
      // A normal viewport at or below the pixel budget can be rendered
      // directly. This avoids a forced full-canvas copy in software paths.
      const m=target.getTransform?.();
      const direct=m&&target.canvas.width===width&&target.canvas.height===height&&
        target.globalAlpha===1&&target.globalCompositeOperation==='source-over'&&
        !m.b&&!m.c&&!m.e&&!m.f&&Math.abs(m.a-width/w)<1e-5&&Math.abs(m.d-height/h)<1e-5&&
        (!target.filter||target.filter==='none')&&!target.shadowBlur&&
        !target.shadowOffsetX&&!target.shadowOffsetY&&target.imageSmoothingEnabled;
      const out=direct?target:buffer;
      if(!direct){
        if(surface.width!==width)surface.width=width;
        if(surface.height!==height)surface.height=height;
        out.setTransform(width/w,0,0,height/h,0,0);
      }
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
      function cloud(sheet,plane,phase,music){
        const [cos,sin,z,alpha]=plane;
        if(!alpha)return;
        const k=scale/z;
        const flip=Math.floor(t/20.5+phase)%2?-1:1;
        out.save();
        out.translate(-k*(s.x*.087+.026*Math.sin(t*.31)),-k*(s.y*.087+.026*Math.cos(t*.23)));
        out.transform(k*cos,k*sin,-k*sin*flip,k*cos*flip,0,0);
        out.globalAlpha=clamp(.92+music*.3)*alpha;
        out.drawImage(sheet,0,-.625,.76,1.25);
        out.restore();
      }
      if(s.warm[2]<s.cool[2]){
        cloud(blue,s.cool,.33,s.music[2]);
        cloud(red,s.warm,.59,s.music[0]);
      }else{
        cloud(red,s.warm,.59,s.music[0]);
        cloud(blue,s.cool,.33,s.music[2]);
      }
      out.restore();
      out.save();
      out.globalCompositeOperation='lighter';
      const gain=clamp(scale/548,.38,1),voices=s.voices;
      // The moving stars and open clusters have contiguous ranges. Each
      // cluster shares one voice, one colour and one pulse per frame.
      const fast=t*.089,slow=t*.039;
      for(let j=0;j<8;j++){
        brightness[j]=1+.12*voices[j*4+2]+.19*voices[j*4];
      }
      let lastColor;
      for(let k=0;k<flow*8;k+=8){
        let z=points[k+2]-(points[k+7]<.19?fast:slow);
        z-=Math.floor(z);
        if(z<.04)continue;
        const x=(points[k]+dx)/z,y=(points[k+1]+dy)/z;
        const px=mx+scale*(ax*x-ay*y);
        if(px < -32||px>w+32)continue;
        const py=my+scale*(ay*x+ax*y);
        if(py < -32||py>h+32)continue;
        const m=points[k+3]*((.58+.22/z)*brightness[points[k+5]]);
        // The near and far fade ramps never overlap in [.04, 1).
        const fade=Math.min(1,(z-.04)*9,(1-z)*4.3);
        const power=m*m,temp=points[k+4];
        out.globalAlpha=fade*(power>1?1:power)*gain;
        if(m>.91){
          const r=Math.min(power*5.55,34)*unit;
          const color=temp<.34?0:temp>.77?3:5;
          out.drawImage(light,color*128,0,128,128,px-r,py-r,r*2,r*2);
        }else{
          const d=(.54+m)*unit;
          const color=temp<.34?'#ffbf90':temp>.77?'#96cbff':'#fff0ea';
          if(color!==lastColor)out.fillStyle=lastColor=color;
          out.fillRect(px,py,d,d);
        }
      }
      for(let id=0;id<8;id++){
        const strike=.43*voices[id*4],tone=1+.26*voices[id*4+2];
        const radius=voices[id*4+1]*1.78,note=voices[id*4+3]*6.28;
        const start=(flow+id*group)*8,end=start+group*8;
        out.fillStyle=lamp[id];
        for(let k=start;k<end;k+=8){
          const x=points[k],y=points[k+1];
          const px=mx+scale*(ax*x-ay*y);
          if(px < -32||px>w+32)continue;
          const py=my+scale*(ay*x+ax*y);
          if(py < -32||py>h+32)continue;
          const z=points[k+2];
          let m=points[k+3];
          if(strike){
            const ring=(radius-z)*6.8;
            const harmonic=.84+.33*Math.sin(25*points[k+7]+note);
            m*=tone+strike*(.3+1.4*Math.exp(-ring*ring)*harmonic);
          }else m*=tone;
          if(z===0)m*=id===1||id===2?1.73:1.28;
          const power=m*m;
          out.globalAlpha=(power>1?1:power)*gain;
          if(m>.91){
            const r=Math.min(power*5.55,68)*unit;
            out.drawImage(light,id*128,0,128,128,px-r,py-r,r*2,r*2);
          }else{
            const d=(.54+m)*unit;
            out.fillRect(px,py,d,d);
          }
        }
      }
      out.restore();
      const p=encounter(s);
      if(p&&root.PlanetArt?.draw){
        out.save();
        out.globalAlpha=p.opacity;
        const x=s.cx-p.x,y=s.cy-p.y,len=Math.hypot(x,y);
        const r=p.r*scale,lx=x/len,ly=y/len;
        out.translate(w/2+p.x*scale,h/2+p.y*scale);
        const kind=[3,4,1][p.id],small=root.OrbitaMiniatures;
        if(!s.f.fixed&&!s.f.precise&&small?.image?.width&&(small.close()||s.f.detail<1)){
          small.frame(orbit,[{p:{id:kind},x:-lx,y:-ly}],t);
          small.paint(out,kind,0,0,r);
        }else root.PlanetArt.draw(out,kind,0,0,r,lx,ly,t);
        if(p.id!==1&&typeof Path2D==='function'){
          const shadow=out.createLinearGradient(-r*lx,-r*ly,r*lx,r*ly);
          shadow.addColorStop(0,'#03061111');
          shadow.addColorStop(.25,'#03061196');
          shadow.addColorStop(.56,p.id===2?'#14020873':'#040815ce');
          shadow.addColorStop(.94,'#03061100');
          out.fillStyle=shadow;
          const disk=new Path2D();
          disk.arc(0,0,r*.991,0,TAU);
          out.fill(disk);
        }
        out.globalCompositeOperation='lighter';
        out.globalAlpha=p.opacity*(.44+.24*Math.sin(t*.64+.17));
        const source=p.id===0?3:p.id===1?4:1;
        out.drawImage(light,source*128,0,128,128,r*(lx-.41),r*(ly-.41),r*.82,r*.82);
        out.restore();
      }
      if(!direct)target.drawImage(surface,0,0,w,h);
    }
    fallback.dispose=()=>{
      for(const canvas of [sky,red,blue,light,surface])canvas.width=canvas.height=1;
    };
    return fallback;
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
    function use(state,w,h,planet){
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
      if(uniforms.warm){
        gl.uniform4fv(uniforms.warm,state.warm);
        gl.uniform4fv(uniforms.cool,state.cool);
      }
      if(notes)gl.uniform4fv(notes,state.voices);
      if(planet){
        const {x,y,r,id,angle,opacity}=planet;
        const dx=state.cx-x,dy=state.cy-y,len=Math.hypot(dx,dy);
        gl.uniform4f(body,x,y,r,id);
        gl.uniform4f(axis,Math.cos(angle),Math.sin(angle),dx/len,dy/len);
        gl.uniform1f(fog,opacity);
      }
    }
    use.program=program;
    return use;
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
    const parallel=gl.getExtension('KHR_parallel_shader_compile');
    const bake=compile(gl,quadVert,gasFrag);
    const paint=compile(gl,quadVert,skyFrag,['view','eye','camera','music']);
    const scatter=compile(gl,starsVert,starsFrag,['view','eye','camera','song']);
    const dust=compile(gl,quadVert,dustFrag,['view','eye','camera','music','warm','cool']);
    const globe=compile(gl,flyVert,flyFrag,['view','body','axis','fog']);
    gl.flush();
    const programs=[bake,paint,scatter,dust,globe],started=performance.now();
    let count=0,linked=0;
    function upload(data){
      gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
      for(let n=0;n<2;n++){
        gl.enableVertexAttribArray(n);
        gl.vertexAttribPointer(n,4,gl.FLOAT,false,32,n*16);
      }
      // Resolve links before the first draw. Querying the next link after a
      // draw may block the CPU on Metal's previous pipeline compilation.
      paint();
      scatter();
      dust();
      globe();
      turbulence(gl,bake);
      gl.blendFunc(gl.ONE,gl.ONE);
      count=data.length/8;
    }
    return {
      lost:()=>gl.isContextLost(),
      draw(ctx,s,catalogue){
        if(gl.isContextLost())return false;
        if(!count){
          // A cold Metal pipeline may still be linking when the catalogue
          // arrives. Let the previous frame move until all five are ready.
          if(parallel&&s.f.entering&&!s.f.fixed&&performance.now()-started<1200){
            while(linked<programs.length){
              if(!gl.getProgramParameter(programs[linked].program,parallel.COMPLETION_STATUS_KHR))return null;
              linked++;
            }
          }
          upload(catalogue||stars());
        }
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
        gl.drawArrays(gl.POINTS,0,distant);
        gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
        dust(s,width,height);
        gl.drawArrays(gl.TRIANGLES,0,3);
        gl.blendFunc(gl.ONE,gl.ONE);
        scatter(s,width,height);
        gl.drawArrays(gl.POINTS,distant,count-distant);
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

  // The atlas and the star catalogue do not depend on camera or viewport.
  // Compile programs on the host while the worker calculates their input.
  // Exports and browsers without workers still build the same data inline.
  const unitSize=[1,1,1];
  let common;
  class Galaxy {
    static factory=galaxy;
    static staticSize=true;
    constructor(){
      this.voices=new Float32Array(32);
    }
    acquire(){
      if(!this.device){
        this.device=common??={users:0};
        this.device.users++;
      }
      return this.device;
    }
    get size(){
      const d=this.device||common;
      return d?.slow||((d?.ready||d?.catalogue)&&!d.gpu?.lost())?unitSize:null;
    }
    backend(d){
      if(d.gpu===undefined){
        try{d.gpu=renderGPU()||null;}
        catch(error){console.warn('Using the software galaxy',error);d.gpu=null;}
      }
      if(d.gpu?.lost()){
        d.gpu=null;
        d.ready=false;
        d.catalogue=null;
      }
      return d.gpu;
    }
    bakeArgs(size){
      return [...size,!!this.backend(this.acquire())];
    }
    build(w,h,dpr,gpu){
      this.data=gpu?{catalogue:stars()}:{tiles:canvasTiles()};
    }
    tiles(transfer){
      const {catalogue,tiles}=this.data;
      if(catalogue)transfer.push(catalogue.buffer);
      else {
        // Transfer plain bytes. A worker-owned GPU surface can expire
        // immediately after termination, even before the first host blit.
        const {sky,red,blue,points}=tiles;
        tiles.sky=sky.getContext('2d').getImageData(0,0,sky.width,sky.height);
        transfer.push(tiles.sky.data.buffer,red.data.buffer,blue.data.buffer,points.buffer);
      }
      return this.data;
    }
    install({catalogue,tiles}){
      const d=this.acquire();
      if(this.size)return;
      if(catalogue){
        // A context lost during the bake will request Canvas layers next.
        if(this.backend(d))d.catalogue=catalogue;
      }else d.slow=renderFallback(tiles);
    }
    draw(ctx,f){
      if(!(f.w>0&&f.h>0))return;
      const state=frameState(f,this.voices),d=this.acquire();
      const gpu=this.backend(d);
      if(gpu){
        try{
          const ready=gpu.draw(ctx,state,d.catalogue);
          if(ready===null)return false;
          if(ready){
            d.catalogue=null;
            d.ready=true;
            return;
          }
        }catch(error){console.warn('Using the software galaxy',error);}
        gpu.dispose();
        d.gpu=null;
        d.ready=false;
        d.catalogue=null;
      }
      d.slow??=renderFallback();
      d.slow(ctx,state);
    }
    dispose(){
      if(!this.device)return;
      if(!--this.device.users){
        this.device.gpu?.dispose();
        this.device.slow?.dispose();
        common=undefined;
      }
      this.device=undefined;
    }
  }
  root.OrbitaGalaxy=Galaxy;
  return Galaxy;
})(globalThis);
