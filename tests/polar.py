"""Exercise the actual cold-start route, including the hand-off from a gallery
preview to animated scenery, on both the 2D and available GPU paths."""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
# A delayed worker lets us inspect the app while a new landscape is loading.
HOLD = r"""(()=>{
  window.jobs=[];
  window.natives=0;
  window.Worker=class extends Worker {
    postMessage(data,...rest) {
      if(!Array.isArray(data))return super.postMessage(data,...rest);
      const job={size:data,post:()=>super.postMessage(data,...rest)};
      jobs.push(job);
      this.latest=job;
    }
    terminate(){
      if(this.latest)this.latest.stopped=true;
      super.terminate();
    }
  };
})()"""

# Only the live landscape opts into the GPU relief pass. A still must always
# use the full CPU model, even in a browser with OffscreenCanvas and WebGL.
RELIEF = r"""()=>{
  const live=renderer.layers;
  const still=new OrbitaAurora();
  const fixed=still.bakeArgs([...renderer.size],true);
  still.build(...fixed);
  const delta={};
  for(const key of ['far','near','left','right']){
    const bytes=c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data;
    const a=bytes(live[key]),b=bytes(still.layers[key]);
    if(a.length!==b.length)throw Error('Mountain plate size changed');
    let sum=0;
    for(let i=0;i<a.length;i++)sum+=Math.abs(a[i]-b[i]);
    delta[key]=sum/a.length;
  }
  still.dispose();
  return {fast:jobs.find(j=>j.stopped)?.size[3],print:fixed.length,delta};
}"""

INSPECT = r"""name=>{
  const View={aurora:OrbitaAurora,horizon:OrbitaHorizon,galaxy:OrbitaGalaxy}[name];
  const draw=View.prototype.draw,build=View.prototype.build;
  View.prototype.build=function(...args){
    natives++;return build.apply(this,args);
  };
  View.prototype.draw=function(c,f){
    window.renderer=this;
    window.frame=f;
    return draw.apply(this,arguments);
  };
  const host=OrbitaScene.prototype.draw;
  OrbitaScene.prototype.draw=function(...args){
    window.room=this;
    return host.apply(this,args);
  };
  const pending=jobs.filter(e=>!e.stopped);
  if(pending.length!==1)throw Error('Pending scene count '+pending.length);
  pending[0].post();
}"""

RENDER=r"""name=>{
  const {w,h}=frame;
  const canvas=document.createElement('canvas');
  canvas.width=w;canvas.height=h;
  const c=canvas.getContext('2d',{alpha:false,willReadFrequently:true});
  const snap=(time,light=false,reduce=false,x=0)=>{
    const energy=new Float32Array(8).fill(light?.86:0);
    const hits=light?Array.from(energy,(_,id)=>({id,voice:id,age:.13,velocity:.92,midi:60+id})):[];
    renderer.draw(c,{...frame,time,x,hits,energy,reduce,mode:'trails',entering:false});
    return c.getImageData(0,0,w,h).data;
  };
  function difference(a,b,from=0,to=1){
    const first=Math.floor(from*w*h)*4,end=Math.floor(to*w*h)*4;
    let v=0;
    for(let i=first;i<end;i+=4)
      v+=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]);
    return +(v*4/(end-first)).toFixed(3);
  }
  const base=snap(3),later=snap(7),response=snap(3,true),pan=snap(3,false,false,.77);
  const a=snap(1,false,true),b=snap(10,true,true);
  return {motion:difference(base,later),voice:difference(base,response),
    water:difference(base,later,.73,.96),pan:difference(base,pan),
    calm:difference(a,b),device:!!(renderer.gpu||renderer.dev?.gpu||renderer.device?.gpu),
    workers:jobs.length,done:jobs.every(e=>e.stopped),natives};
}"""

def eventually(page,condition):
    for _ in range(240):
        if page.evaluate(condition):return
        page.wait_for_timeout(40)
    raise AssertionError((condition,page.evaluate('jobs.map(x=>[x.size,x.stopped])')))

def visit(browser,scene,errors):
    with browser.new_context(offline=True,viewport=dict(width=402,height=637),is_mobile=True,
                             device_scale_factor=2,has_touch=True) as ctx:
        page=ctx.new_page()
        page.add_init_script(HOLD)
        page.on('pageerror',lambda e: errors.append(str(e)))
        page.on('console',lambda m:errors.append(m.text[:330]) if m.type=='error' or
                'GL_INVALID' in m.text or 'Using 2D terrain' in m.text or 'Using the software' in m.text
                or 'Using the Canvas' in m.text else None)
        page.goto((root/'index.html').as_uri()+'?audio=live&auto=off&scene='+scene+'#night')
        page.evaluate('document.fonts.ready')
        eventually(page,"""()=>{
          const c=document.querySelector('#sky');
          const line=c.getContext('2d').getImageData(0,c.height/2|0,c.width,1).data;
          return jobs.some(x=>!x.stopped)&&new Set(line).size>30;
        }""")
        page.evaluate(INSPECT,scene)
        eventually(page,'!!window.renderer&&!!window.room&&!room.fade&&!room.preview&&!room.scenery.job')
        values=page.evaluate(RENDER,scene)
        print(scene,values,flush=True)
        assert values['motion']>2 and values['pan']>1,values
        assert values['voice']>.035 and values['calm']<.1,values
        if scene=='aurora':
            assert values['water']>2
            relief=page.evaluate(RELIEF)
            print('relief',relief,flush=True)
            assert relief['fast'] and relief['print']==3,relief
            assert max(relief['delta'].values())<.4,relief
        assert not values['natives'] and values['done'],values
        if scene!='aurora':
            page.set_viewport_size(dict(width=428,height=720))
            eventually(page,'frame.w===428')
            assert page.evaluate('jobs.length')==values['workers']
        assert not errors,errors

if __name__=='__main__':
    errors=[]
    with sync_playwright() as pw:
        modes=[['--disable-webgl'],['--enable-gpu']]
        if sys.platform=='darwin':modes[1].append('--use-angle=metal')
        for mode in modes:
            with pw.chromium.launch(args=['--mute-audio','--autoplay-policy=user-gesture-required',*mode]) as browser:
                for scene in ['aurora','galaxy','horizon']:
                    visit(browser,scene,errors)
    assert not errors,errors
