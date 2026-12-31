/* Offline source for the limb in the orbital view. Orthographic rays through
   the north cap of a sphere. Coordinates on the surface are longitude and
   angular distance from the apparent edge, not the flat image coordinates.
   Generate with python3 -B scripts/scenes.py --limb assets. */
import {writeFile} from 'node:fs/promises';
const {sin,cos,hypot,sqrt,min,max,pow,exp,abs,floor,atan2,acos}=Math;
const r=1550,w=2688,h=960,y0=r+128;
const result=Buffer.alloc(w*h*4);
let seed=83739923;
function random() {
  seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;
  return (seed>>>0)/4294967296;
}
const a=Float64Array.from({length:65536},random);
function noise(x,y) {
  const x0=floor(x),y0=floor(y);
  let u=x-x0,v=y-y0;
  u=u*u*(3-2*u);v=v*v*(3-2*v);
  const k=(x0+y0*313)&65535;
  return ((1-u)*a[k]+u*a[k+1&65535])*(1-v)+v*((1-u)*a[k+313&65535]+u*a[k+314&65535]);
}
function sum(x,y,n,drop=.552) {
  let s=0,w=.52;
  for(let i=0;i<n;++i) {
    s+=(noise(x,y)-.5)*w;
    const t=x;
    x=1.692*x-1.159*y+8.06;
    y=1.159*t+1.692*y-3.54;
    w*=drop;
  }
  return s;
}
const unit=x=>max(0,min(1,x));
function ramp(a,b,x) {
  const t=unit((x-a)/(b-a));
  return t*t*(3-2*t);
}
const byte=x=>max(0,min(255,Math.round(x)));
// A few bright trade routes follow the shelf. Smaller towns cluster at
// intersections, away from the mountains in the interior.
const ports=Array.from({length:40},()=>[random()*1.75-.91,.132+pow(random(),1.72)*.495,.009+random()**3*.035]);
const grid=Array.from({length:52},(_,i)=>ports.filter(([x])=>abs((i+.5)/26-1-x)<.132));
function shade(x,y,z) {
  const lon=atan2(x,y),lat=acos(min(1,hypot(x,y)));
  const daylight=unit(.255*y-.244*x-.947*z+.033);
  const dim=exp(-lat*5.2);
  const vx=lon*7.5,vy=lat*7.5;
  const a=sum(vx-4,vy,4),b=sum(vx+2.6*a,vy+27,4);
  const shelf=.017+sum(vx+1.76*b,vy+2.36*a,8,.589)+.061*sin(15*lon+lat*24);
  const land=ramp(-.009,.008,shelf);
  const mountain=ramp(.047,.26,shelf);
  const fine=random()-.5;
  const bank=exp(-37*abs(shelf));
  const feature=noise(vx*67,vy*67);
  const dark=.6+.7*feature+.45*fine;
  const seabed=1-.78*land;
  let R=3+dark*(2+3.1*mountain)+6*bank*seabed;
  let G=6+dark*(4+.6*mountain)+14*bank*seabed;
  let B=14+dark*(7+5*seabed)+13*bank*seabed;
  const day=pow(unit(daylight*3.3),.73);
  R+=day*(15+land*(27+dark*14)+bank*4);
  G+=day*(44+land*22+bank*31);
  B+=day*(54+55*seabed+bank*20);
  let city=0;
  for(const [x,y,r] of grid[floor((lon+1)*26)]||[]) {
    const d=hypot(lon-x,lat-y)/r;
    if(d>3.5)continue;
    const street=pow(abs(sin((lon+lat*.34)*668)*sin((lat-lon*.44)*874)),.14);
    city+=min(2,2.1/(.37+d*d*d))*street;
  }
  city+=1.36*bank*land*(1.2+1.3*a)*(1-.45*mountain);
  city*=ramp(.2,.87,noise(vx*7+6,vy*7))*ramp(.042,.146,lat);
  const windows=pow(unit((feature+.66*random()-.6)*city),4)*1.12;
  const halo=.42*city*noise(vx*34,vy*38);
  R+=windows*355+halo*108;
  G+=windows*(106+139*random())+halo*42;
  B+=windows*81+halo*12;
  // Wind shear folds two different cloud decks into long bands.
  const A=1.63*vy+.25*vx;
  const p=sum(vx*.9+16,A,5),q=sum(vx+2*p,A+p+18,5);
  const cloud=sum(vx*2.7+4.4*q,A*3.8+3.85*p,8,.601);
  const vapour=ramp(.035,.34,p*.73+q*.46+.194*abs(a)+cloud+.031*fine);
  const light=(.67+2.4*cloud-1.3*q+.3*fine)*(.12+day*.71)*(.57+.43*dark);
  const steam=1-.77*vapour;
  R=steam*R+vapour*max(2,light*161);
  G=steam*G+vapour*max(6,light*187);
  B=steam*B+vapour*max(15,light*221);
  // A thin atmosphere is strongly forward-scattering on the sunward side.
  const lens=exp(-((lon+.21)**2)*7.5),bend=1+.09*sin(74*lon)+.025*fine;
  const sky=(.41+.69*lens)*dim*bend;
  R+=37*sky+min(1,exp(-lat*18))*96*lens;
  G+=74*sky+min(1,exp(-lat*14))*123*lens;
  B+=147*sky+min(1,exp(-lat*9))*122*lens;
  const fall=(1-.93*ramp(.34,.96,lat))*(1-.98*ramp(.74,.97,abs(lon)));
  return [R*fall,G*fall,B*fall];
}
for(let j=0,k=0;j<h;j++){
  const y=(y0-j-.5)/r;
  for(let i=0;i<w;i++,k+=4) {
    const x=(i+.5-w/2)/r,d=hypot(x,y),height=d-1;
    const theta=atan2(x,y);
    if(height>.082)continue;
    const exposure=.28+.72*exp(-((theta+.24)**2)*6.13);
    const haze=exp(-max(0,height)*127),thin=exp(-abs(height)*844);
    const air=exp(-abs(height-.0041)*527)*.59;
    const rim=exp(-abs(height-.0107)*2013)*.52;
    const glow=exp(-abs(height-.018)*730)*.17;
    const opacity=height>0?unit((haze*.74+thin+air+.21*rim+.41*glow)*exposure):1;
    if(opacity<.003)continue;
    let [R,G,B]=d<=1?shade(x,y,sqrt(1-d*d)):[9,59,162];
    if(height>0){
      R+=haze*23+thin*180+air*156+rim*31+glow*155;
      G+=haze*69+thin*144+air*154+rim*129+glow*48;
      B+=haze*130;
    }else{
      R+=exposure*(thin*95+air*76);
      G+=exposure*(thin*92+air*80);
      B+=exposure*thin*32;
    }
    const edge=ramp(w*.5-6,w*.5-120,abs(i-w*.5))*ramp(h-2,h-86,j);
    result[k]=byte(R);result[k+1]=byte(G);result[k+2]=byte(B);
    result[k+3]=byte(255*opacity*edge);
  }
}
if(!process.argv[2])throw Error('Provide a target path for the RGBA data');
await writeFile(process.argv[2],result);
