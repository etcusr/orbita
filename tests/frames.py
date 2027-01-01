"""Compare offline builds on the same musical passage and viewport.

The browser runs on the host. A phone-sized viewport does not emulate its
processor or thermals. Draw timings measure JS submission, not GPU completion.
"""
import argparse, json, statistics, sys
from pathlib import Path
from playwright.sync_api import sync_playwright
ap=argparse.ArgumentParser()
ap.add_argument('paths',nargs='*',default=['index.html'])
ap.add_argument('-s','--scenes',default='orbits,galaxy,planet,aurora,nursery,ocean,horizon,rise',help='Comma-separated scene names')
ap.add_argument('-t','--seconds',type=float,default=6)
ap.add_argument('-w','--width',type=int,default=390)
ap.add_argument('-H','--height',type=int,default=844)
ap.add_argument('-d','--dpr',type=float,default=3)
ap.add_argument('--profile',action='store_true')
ap.add_argument('--audio',choices=['live','player'],default='live')
ap.add_argument('--cinema',action='store_true',help='Measure the whole window after the player folds away')
ap.add_argument('--desktop',action='store_true',help='Use a desktop viewport and mouse input')
ap.add_argument('--transition',action='store_true',help='Include the approach to the first automatic cut, then sample the next scene for -t seconds')
ap.add_argument('--quality',choices=['auto','smooth','detail'],default='auto')
ap.add_argument('--cpu',action='store_true')
ap.add_argument('--jitless',action='store_true',help='Run without runtime compilation of JavaScript')
ap.add_argument('--json')
args=ap.parse_args()
if args.seconds<1:ap.error('Measure at least one second')
ready="""profile=>{
  const sample=[],tracks={},draw=OrbitaScene.prototype.draw;
  const time=(obj,key,name)=>{
    const old=obj[key];
    if(typeof old!=='function')return;
    obj[key]=function(...args){
      const start=performance.now();
      const ret=old.apply(this,args);
      if(sample.length) tracks[name]=(tracks[name]||0)+(performance.now()-start);
      return ret;
    };
  };
  if(profile) {
    for(const [object,method,key=method] of [[OrbitaLights.prototype,'draw','lights'],[OrbitaSun,'sun'],[OrbitaSky.prototype,'background'],[PlanetArt,'draw','planets'],[window.OrbitaMiniatures||{},'frame','minis'],[window.OrbitaBelt?.prototype||{},'draw','rocks'],[OrbitaSky.prototype,'project']]) time(object,method,key);
  }
  window.startProbe=(sec,from)=>new Promise((res,fail)=>{
    const begin=performance.now(),abort=setTimeout(()=>fail(Error('Missing frames or cut')),sec*1200+(from?35000:5000));
    let cut;
    OrbitaScene.prototype.draw=function(beat,tm,now){
      const t=performance.now();
      if(from&&this.scene!==from)cut??={to:this.scene,index:sample.length};
      const out=draw.call(this,beat,tm,now);
      sample.push([now,t,performance.now()-t]);
      if (from?cut&&now-sample[cut.index][0]>=sec*1000:t-begin>=sec*1000){
        clearTimeout(abort);
        OrbitaScene.prototype.draw=draw;
        res({size:[this.w,this.h,this.dpr],profile:tracks,frames:sample,level:this.tier,cut});
      }
      return out;
    };
  });
}"""
opts=['--mute-audio','--autoplay-policy=no-user-gesture-required']
if args.jitless:opts+=['--js-flags=--jitless']
if args.cpu:opts+=['--disable-webgl','--disable-gpu']
elif sys.platform=='darwin':opts+=['--enable-gpu','--use-angle=metal']
data=[]
with sync_playwright() as pw,pw.chromium.launch(args=opts) as b:
    for scene in args.scenes.split(','):
        for src in args.paths:
            p=b.new_page(viewport=dict(width=args.width,height=args.height),has_touch=not args.desktop,is_mobile=not args.desktop,offline=True,device_scale_factor=args.dpr)
            errors=[]
            p.on('pageerror',lambda e: errors.append(str(e)))
            p.add_init_script('localStorage.setItem("orbita.v1.quality",JSON.stringify('+json.dumps(args.quality)+'))')
            query='?audio='+args.audio+'&auto='+('quick' if args.transition else 'off')+'&scene='+scene
            if args.cinema:query+='&flight=1'
            p.goto(Path(src).resolve().as_uri()+query+'#night')
            p.evaluate('document.fonts.ready')
            if p.is_visible('#listen-start'):
                if args.desktop:p.click('#listen-start')
                else:p.tap('#listen-start')
            # A fast preview can make a still-loading landscape look
            # deceptively smooth. Exclude its crossfade from the sample.
            lead=p.evaluate("""()=>new Promise((resolve,reject)=>{
                 const start=performance.now();
                 const slider=document.querySelector('#seek'),field=document.querySelector('#field');
                 let first,ready;
                 function poll(){
                     const now=performance.now();
                     if(slider.valueAsNumber>0) first??=now;
                     if(field.getAttribute('aria-busy')==='true') ready=null;
                     else ready??=now;
                     if(slider.valueAsNumber>=1.8&&ready&&now-ready>=600)
                         resolve({firstPosition:Math.round(first),ready:Math.round(ready)});
                     else if(now-start>35000)reject(Error('Playback or scene unavailable'));
                     else requestAnimationFrame(poll);
                 }
                 poll();
            })""")
            # The first preflight can start while the player is still folding.
            if args.cinema and not args.transition:p.wait_for_selector('#film-cover[aria-expanded=false]',timeout=35000)
            p.evaluate(ready,args.profile)
            assert p.evaluate('document.querySelector("#field").dataset.scene')==scene
            z=p.evaluate('args=>startProbe(...args)',[args.seconds,scene if args.transition else None])
            assert not errors,errors
            raw=z.pop('frames')
            dt=[b[0]-a[0] for a,b in zip(raw,raw[1:])]
            work=[r[2] for r in raw]
            if args.transition:
                if args.cinema:assert p.is_visible('#film-cover[aria-expanded=false]')
                # Count the interval across the cue, including camera setup.
                # The last samples before it expose stalls moved into preloading.
                cut=z['cut']
                i=cut['index']
                assert i>=2 and cut['to']!=scene,cut
                cut.update(beforeMax=round(max(dt[:i-1]),1),afterMax=round(max(dt[i-1:]),1),
                           firstDraw=round(work[i],1),approach=round((raw[i][0]-raw[0][0])/1000,3))
            else:
                z.pop('cut',None)
            def percentile(arr,frac):return round(sorted(arr)[int(frac*(len(arr)-1))],1)
            z.update(scene=scene,build=src,audio=args.audio,cinema=args.cinema,desktop=args.desktop,lead=lead,fps=round(1000/statistics.mean(dt),1),
                     interval95=percentile(dt,.95),long=sum(d>40 for d in dt),
                     js50=percentile(work,.5),js95=percentile(work,.95),
                     mean=round(statistics.mean(work),2))
            z['profile']={k:round(v/len(work),3) for k,v in z['profile'].items()}
            print(json.dumps(z),flush=True)
            data.append(dict(**z,frames=raw))
            p.close()
if args.json:Path(args.json).write_text(json.dumps(data))
