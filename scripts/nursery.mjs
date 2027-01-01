/* Offline volume painter for OrbitaNursery. Run node scripts/nursery.mjs
   nursery.rgba to write an unpremultiplied RGBA atlas, 1728 x 1856.
   Pack with canvas.toBlob(callback, "image/webp", .81).
   The emitters, three ionisation fronts and both light fields are procedural. */
import {writeFile} from 'node:fs/promises';
const {floor,abs,min,max,sqrt,exp,pow,sin,cos,round}=Math;
const unit=x=>x<0?0:x>1?1:x;
function smooth(a,b,x) {
  const v=unit((x-a)/(b-a));
  return v*v*(3-2*v);
}
let state=180541;
const random=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296);
// Value noise on a skewed lattice. Each tower crosses a different part
// of one 3D field, so adjacent slices sample the same gas.
const N=Float32Array.from({length:262144},()=>2*random()-1);
const mask=N.length-1;
function noise(x,y,z) {
  const i=floor(x),j=floor(y),k=floor(z);
  let u=x-i,v=y-j,w=z-k;
  u*=u*(3-2*u);v*=v*(3-2*v);w*=w*(3-2*w);
  const a=i+317*j+13217*k,b=a+13217;
  const p=(1-v)*((1-u)*N[a&mask]+u*N[a+1&mask])+v*((1-u)*N[a+317&mask]+u*N[a+318&mask]);
  const q=(1-v)*((1-u)*N[b&mask]+u*N[b+1&mask])+v*((1-u)*N[b+317&mask]+u*N[b+318&mask]);
  return p+w*(q-p);
}
function billow(x,y,z,n=6,fall=.55) {
  let a=.63,s=0;
  for(let i=0;i<n;i++) {
    s+=a*noise(x,y,z);
    const u=x,v=y;
    x=1.77*u+.96*v-.44*z+6.32;
    y=-.85*u+1.79*v+.59*z-9.16;
    z=.65*u-.31*v+1.93*z+18.47;
    a*=fall;
  }
  return s;
}
const W=576,H=960,skyH=896;
const row=3*W,pixels=new Uint8ClampedArray(row*(skyH+H)*4);
const sq=x=>x*x;
const tone=x=>255*(1-exp(-max(0,x)));
function sky(){
  for(let j=0,k=0;j<skyH;j++)for(let i=0;i<row;i++,k+=4) {
    const x=(i+.5-row*.535)/skyH,y=(j+.5)/skyH-.337;
    const dx=billow(4*x-1,4*y,36.42,5),dy=billow(4*x+31,4*y-4,-23.9,5);
    const X=x+.121*dx,Y=y+.089*dy;
    const q=billow(X*4+21.4,Y*7-1,-6.8,8,.609);
    const r=billow(X*11+q*.69,Y*12-q*.63,30.5,7,.611);
    const t=billow(X*24,Y*27,-20.3,5);
    const u=Y+.15*sin(X*3.5)+.055*r;
    const v=X-.2*Y+.07*q;
    const core=exp(-6*v*v-7.7*u*u);
    const cave=exp(-22*sq(u-.19+v*.39)-2.4*v*v);
    const flow=exp(-8*sq(u+.06)-4.5*v*v);
    const vapour=unit(.51+.54*q+.25*dy+.22*r+.09*t);
    const arch=Y+.164+.31*X-.275*X*X+.09*q+.036*r-.014*t;
    const front=exp(-42*abs(arch))*(.33+.67*vapour);
    const vein=exp(-16*abs(q+.45*dy+.27*r+.25*u))*(.2+.65*vapour);
    const dark=smooth(.19,.62,q+.28*t-.38*r+.08)*(.53+.31*dy);
    const sweep=exp(-8.1*sq(u+.15+.09*sin(X*6)))*(.4+.56*abs(dx));
    const pool=exp(-6.5*v*v-7.9*sq(u+.07));
    const edge=(.1+.92*core+.28*cave);
    const thin=vein*.29+front*.48;
    const film=unit(.51-.32*dx-.2*r+.35*dy+.09*t);
    const blue=(.06+.75*flow+.39*pool)*(1.08-dark)*(.29+.94*vapour+.33*thin);
    const green=(.47*pool+.59*core+.14*sweep)*(1.13-dark)*(.13+.84*film+.37*thin);
    const pink=(.035+sweep*.24+cave*.53+front*.38)*(.24+.76*vapour)*(1.13-dark);
    const gas=billow(X*43+1.6*dx,Y*43+1.2*dy,8.9,5,.65);
    const dust=billow(X*7+1.7*q,Y*6-r*.63,61.2,7,.64);
    const beam=exp(-22*abs(.18+.16*dx+.15*dy+u-.33*v+.063*r+.037*gas));
    const cloud=.41+.28*q+.23*t+.31*dust+.14*gas;
    const glint=exp(-14*abs(.75*cloud-.37+.25*dy+.06*t+.11*dx));
    const ridge=exp(-4.7*abs(u-.2*q+.22*v))*(.63+.42*t+.37*gas);
    const flame=(.57*front+.24*glint+.32*beam+.27*ridge+.52*cloud+.21*gas)*smooth(.14,.61,abs(v)+.62*abs(u));
    const flame1=.42*pink+max(0,flame)*(.27+.77*sweep+.33*cave)+.074*thin;
    const sparks=max(0,(glint+.7*beam+.35*t)*(.18+.28*cloud));
    const mix=unit(1.06-.22*t-.19*r-.35*dust);
    const dist=sqrt(sq(x-.059)+sq(y+.003));
    const a=Math.atan2(y+.003,x-.059);
    const shafts=(.62+.49*noise(cos(a)*14,sin(a)*14,78))*exp(-dist*5.8);
    const shock=exp(-19*abs(.41*cloud+u+.14*v+.09*gas))+exp(-21*abs(.32*cloud+u+.07*v+.19*gas));
    const arc=.21*shock*core*film*(1-.5*dark);
    const blush=exp(-4*sq(x+.41)-6.8*sq(y-.19));
    const light=exp(-sq(dist)*74)*(.24+.54*vapour+.18*billow(21*x,y*34,42,4));
    const wind=light+.43*shafts;
    const grain=(random()-.5)*.021;
    pixels[k]=tone(.014+grain+(.035*blue+.089*green+.158*core)*edge+.379*flame1+.17*sparks*core+.116*wind+.125*arc+.081*blush);
    pixels[k+1]=tone(.024+grain+(.27*blue+.65*green+.081*thin)*edge*mix+.124*flame1+.21*sparks*core+.229*wind+.213*arc);
    pixels[k+2]=tone(.065+grain+(.49*blue+.32*green+.175*thin)*edge*mix+.04*flow+.211*flame1+.26*sparks*core+.316*wind+.318*arc);
    pixels[k+3]=255;
  }
}

// Each condensation has x, y, depth, width at the head, rate of widening,
// two slopes, and elongation of the head. Trails follow the stellar wind.
const clouds=[
  [
    [.657,.314,-.039,.061,.084,-.363,-.032,1.21],
    [.739,.246,.046,.032,.019,-.476,-.039,1.23],
    [.692,.192,.081,.017,.021,-.327,-.035,1.43],
    [.568,.307,.041,.045,.013,-.238,.023,1.05],
    [.532,.491,.068,.063,.071,-.252,.034,1.33],
    [.411,.644,-.128,.05,.077,-.232,.119,1.05],
    [.338,.554,.061,.037,.023,-.302,.083,1.27],
    [.318,.473,.016,.026,.008,-.372,.037,1.15],
    [.247,.947,.073,.068,.137,-.233,-.03,1.47],
    [.65,1.024,-.062,.044,.048,-.462,.026,1.21],
    [.487,1.172,-.113,.116,.14,-.166,.018,1.34]
  ],
  [
    [.721,.391,.019,.071,.074,-.298,-.042,1.2],
    [.734,.337,-.061,.026,.018,-.376,.042,1.24],
    [.631,.395,-.103,.061,.028,-.417,.024,1.09],
    [.491,.528,.09,.054,.035,-.388,.122,1.28],
    [.307,.673,-.118,.056,.086,-.373,.042,1.1],
    [.198,.516,-.018,.044,.082,-.247,.054,1.32],
    [.183,.429,.083,.026,.02,-.158,.048,1.04],
    [.562,.963,-.113,.138,.152,-.211,.048,1.28],
    [.799,.766,.046,.058,.081,-.346,-.074,.89],
    [.701,1.211,.071,.093,.173,-.31,-.021,1.12]
  ],
  [
    [.766,.645,-.038,.052,.082,-.286,.073,1.32],
    [.668,.503,-.019,.043,.039,-.299,.047,1.05],
    [.578,.437,-.067,.073,.051,-.254,.096,1.21],
    [.602,.283,-.039,.035,.035,-.312,.043,1.35],
    [.562,.389,.15,.037,.047,-.237,-.113,1.05],
    [.421,.502,.087,.078,.164,-.133,-.067,1.62],
    [.217,.371,-.04,.029,.045,-.283,.017,1.17],
    [.291,.698,-.057,.106,.157,-.292,.063,1.06],
    [.723,1.172,.028,.091,.18,-.226,.075,1.03]
  ]
];
function section(n,y) {
  const line=[];
  for(const [x,start,z,r,spread,sx,sz,cap] of clouds[n]){
    const u=max(0,y-start),dy=max(0,start-y)/cap;
    if(dy>r+.23)continue;
    const bend=.024*sin(u*6.4+start*7.2)-.015*sin(u*17.64+z*13);
    const radius=r+u*spread+u*.026*sin(y*13.4+r*46);
    line.push(x+u*sx+bend,z+u*sz,dy*dy,radius);
  }
  return line;
}
function distance(line,x,z) {
  let d=1;
  for(let i=0;i<line.length;i+=4){
    const len=sq(x-line[i])+sq(z-line[i+1])+line[i+2];
    const radius=line[i+3];
    if(len>sq(min(.264,d+.033)+radius))continue;
    const e=sqrt(len)-radius;
    const blend=max(.034-abs(d-e),0);
    d=min(d,e)-blend*blend*7.353;
  }
  return d;
}
function shape(points,x,y,z,shift){
  const u=x+.34*y,v=y*.86;
  let d=distance(points,x,z);
  if(d>.199)return 1;
  const a=billow(u*6+shift,v*4,z*6+23,4);
  const b=billow(u*7-31,v*6-shift,z*7+27,4);
  if(d>.132+.09*(abs(a)+abs(b)))return 1;
  d=distance(points,x+a*.148,z+b*.127);
  if(d>.137)return 1;
  const detail=billow(x*14+b*.65,y*13-a*.72,z*11+shift,6,.558);
  const fiber=billow(u*49-shift+b*2.7,v*14-a*.38,z*9,4,.551);
  return d-.078*detail-.026*fiber+.021*b;
}
// Sweep two light rays through each section from the preceding row. We
// only need four cross-sections, even for optically thick knots a hundred
// samples deep. Integrate the escaping light separately along each camera ray.
function pillar(n) {
  const depth=80, stride=depth+2,length=(W+2)*stride;
  let a=new Float32Array(length).fill(1),b=a.slice(),c=a.slice(),d=a.slice();
  const raw=new Float32Array(W*H*4);
  const sx=.486,sz=.71*depth/W,bx=.69,bz=.44*depth/W;
  const shift=4.231+n*6.13;
  for(let j=0;j<H;j++){
    const y=(j+.5)/W,points=section(n,y);
    let at=(j*W)<<2;
    for(let i=0;i<W;i++,at+=4){
      const x=(i+.5)/W;
      let visibility=1,r=0,g=0,blue=0;
      for(let k=1,m=(i+1)*stride+1;k<=depth;k++,m++){
        const z=(k-.5)/depth-.5;
        const l=(1-sx)*(a[m]*(1-sz)+sz*a[m+1])+sx*(a[m+stride]*(1-sz)+sz*a[m+stride+1]);
        const l2=(1-bx)*(c[m]*(1-bz)+bz*c[m-1])+bx*(c[m-stride]*(1-bz)+bz*c[m-stride-1]);
        const dist=shape(points,x,y,z,shift);
        if(dist>.087){b[m]=l;d[m]=l2;continue;}
        const scatter=noise(x*42+shift,y*36,z*31);
        const body=smooth(.019,-.036,dist)*(.79+.26*scatter);
        const edge=exp(-abs(dist-.009)*159);
        const steam=exp(-abs(dist-.023)*62)*smooth(.086,.048,dist);
        const rho=body+.194*edge+.011*steam;
        b[m]=l*exp(-147*rho/W);
        d[m]=l2*exp(-32*rho/W);
        if(visibility<.001)continue;
        const alpha=1-exp(-83*rho/depth);
        const v=visibility*alpha;
        visibility*=1-alpha;
        const gas=.84+.25*scatter;
        const ion=l*l*(.28+2.7*edge+.91*steam);
        const hot=l*(.57+.61*edge);
        const dust=sqrt(l)*(.23+.12*edge);
        const cool=l2*(.56+.37*steam);
        r+=v*(.029+gas*(.193*cool+.76*hot+1.86*ion+1.46*dust));
        g+=v*(.027+gas*(.203*cool+.15*hot+1.03*ion+.4*dust));
        blue+=v*(.061+gas*(.318*cool+.056*hot+.45*ion+.22*dust));
      }
      raw[at]=r;raw[at+1]=g;raw[at+2]=blue;raw[at+3]=1-visibility;
    }
    const p=a,q=c;a=b;b=p;c=d;d=q;
  }
  colour(raw,n);
}

function soften(data,r){
  const copy=new Float32Array(W*H),result=new Float32Array(W*H);
  const size=2*r+1;
  for(let j=0;j<H;j++){
    let sum=0;
    for(let i=-r,k=j*W-r;i<W;i++,k++){
      if(i+r<W)sum+=data[k+r];
      if(i>r)sum-=data[k-r-1];
      if(i>=0)copy[k]=sum/size;
    }
  }
  for(let i=0;i<W;i++){
    let sum=0;
    for(let j=-r,k=i-r*W;j<H;j++,k+=W){
      if(j+r<H)sum+=copy[k+r*W];
      if(j>r)sum-=copy[k-(r+1)*W];
      if(j>=0)result[k]=sum/size;
    }
  }
  return result;
}
function colour(field,n) {
  const radiance=new Float32Array(W*H);
  for(let i=0;i<W*H;i++)radiance[i]=field[4*i];
  const wide=soften(soften(radiance,24),17);
  const halo=soften(soften(radiance,6),4);
  const fine=soften(radiance,2);
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
    const p=y*W+x,k=4*p;
    const fall=smooth(0,.15,x/W)*smooth(.998,.93,x/W)*smooth(.998,.796,y/H);
    const alpha=field[k+3],detail=radiance[p]-fine[p];
    const glow=.082*wide[p]+.132*halo[p];
    const cover=unit(alpha+glow*1.52);
    if(cover*fall<.011)continue;
    const edge=detail*(.92+.83*alpha);
    const i=((y+skyH)*row+n*W+x)*4;
    const grit=1+.073*(random()-.5);
    const point=x/W+.3*y/W;
    const drift=billow(point*9+21*n,y/W*5.1,17,5);
    const fil=billow(point*34+drift*4,y/W*17,8*n,6,.62);
    const stripe=billow(x/W*9+.93*drift+.4*fil,y/W*9+1.57*drift,13,6,.63);
    const glass=.28*abs(stripe+fil*.37)+.15*fil+.095*drift;
    const metal=exp(-9*abs(drift+.46*fil-.19*stripe));
    const ink=alpha*(.162*glass+.094*metal*max(.25,.33+stripe*.63))*smooth(.69,.17,radiance[p]);
    const relief=unit(1.17+.28*fil+.19*drift+.12*stripe);
    const r=(field[k]*relief+glow+edge)*grit+ink*1.52;
    const g=(field[k+1]*relief+.51*glow+.6*edge)*grit+ink*.92;
    const b=(field[k+2]*relief+.29*glow+.34*edge)*grit+ink*.64;
    if(n===0){
      pixels[i]=tone(r)/cover;
      pixels[i+1]=tone(g*.95)/cover;
      pixels[i+2]=tone(b*.92)/cover;
    }else if(n===1){
      pixels[i]=tone(.92*r+.11*g)/cover;
      pixels[i+1]=tone(.87*g+.08*b)/cover;
      pixels[i+2]=tone(b*1.19+.03*r)/cover;
    }else {
      pixels[i]=tone(.81*r+.19*b)/cover;
      pixels[i+1]=tone(.59*g+.238*r+.03*b)/cover;
      pixels[i+2]=tone(.93*b+.19*r+.23*g)/cover;
    }
    pixels[i+3]=sq(round(sqrt(cover*fall)*52)/52)*255;
  }
}
if(!process.argv[2])throw Error('Provide the target RGBA file');
// Only the unresolved background stars are baked into the gas. Moving
// groups, diffraction spikes and glowing foreground grains are live.
function specks(){
  const source=(i,v,warm)=>{
    pixels[i]+=v*(warm?1:.76);
    pixels[i+1]+=v*(warm?.85:.91);
    pixels[i+2]+=v*(warm?.68:1);
  };
  for(let i=0;i<8320;i++){
    const x=random()*row,y=random()*skyH;
    const size=.21+.29*random()**3;
    const heat=pow(random(),3);
    const brightness=(.27+heat)*(.78+.51*random());
    const warm=random()<.22;
    const hero=i<141;
    const d=hero?13:2;
    for(let j=floor(y)-d;j<=y+d;j++){
      if(j<0||j>=skyH)continue;
      for(let k=floor(x)-d;k<=x+d;k++){
        if(k<0||k>=row)continue;
        const r2=sq(x-k)+sq(y-j);
        const point=hero?244*exp(-r2/1.49)+41*exp(-r2/12)+11*exp(-r2/65):119*exp(-r2/(size*1.52));
        source(4*(j*row+k),point*brightness,warm);
      }
    }
  }
}
sky();specks();
for(let i=0;i<3;i++)pillar(i);
await writeFile(process.argv[2],pixels);
