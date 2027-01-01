"""Thumb sheets and GPU/Canvas lighting are local and follow the current track."""
import sys
from browser import ROOT, open_test, ERRORS, NETWORK
from playwright.sync_api import sync_playwright

PROBE=r"""async fallback => {
    const by=id=>document.getElementById(id);
    const M=OrbitaMiniatures;
    const assert=(ok,message)=>{if(!ok)throw Error(message);};
    assert(await M.ready,'maps');
    const icon=document.createElement('canvas');
    icon.width=icon.height=192;
    const ctx=icon.getContext('2d',{willReadFrequently:true});
    const pixels=()=>ctx.getImageData(0,0,192,192).data;
    await OrbitaDebris.ready();
    const belt=new OrbitaDebris();
    const limb={view:{nebula:true},elevation:0,w:192,h:192,full:192,bottom:0,pan:{x:0,y:0}};
    let rim;
    const draw=ctx.drawImage;
    ctx.drawImage=function(image,...args){rim=image;return draw.call(this,image,...args);};
    belt.limb(ctx,limb,0);
    ctx.drawImage=draw;
    assert(rim?.width===2688 && rim.height===960,'missing horizon');
    assert(M.image.width===1024 && M.image.height===1536,'missing miniature sheet');
    if(fallback||!window.createImageBitmap||!HTMLImageElement.prototype.decode)
        assert(rim instanceof Image && M.image instanceof Image,'image fallback');
    else
        assert(rim instanceof ImageBitmap && M.image instanceof ImageBitmap,'decoded textures');
    ctx.clearRect(0,0,192,192);
    belt.dispose();
    ctx.drawImage(M.image,0,336,432,432,0,0,192,192);
    const glow=pixels();
    for (const x of [3,188]) for (const y of [3,188]) {
        assert(glow[4*(y*192+x)+3]===0,'opaque corner around the sun');
    }
    ctx.clearRect(0,0,192,192);
    const art=by('art');
    const order=window.order;
    const slots=new Set(),covers=new Set();
    for(const id of order) {
        const {score}=OrbitaRadio.find(id);
        const key=OrbitaCovers.key(score);
        slots.add(key);
        OrbitaCovers.draw(icon,score);
        const bitmap=icon.toDataURL();
        covers.add(bitmap);
        if(id===order[0])assert(bitmap===art.toDataURL(),'initial cover does not match');
    }
    assert(slots.size===order.length&&covers.size===order.length,'cover slots');
    const keys=Array.from(document.querySelectorAll('#pads canvas'));
    assert(keys.length===8&&new Set(keys.map(k=>k.toDataURL())).size===8,'keyboard artwork');
    const points=Array.from({length:8},(_,id)=>({p:{id},x:70,y:50}));
    const sky={cx:120,cy:50,actions:{invalidate(){}}};
    const shot=()=>{
        ctx.clearRect(0,0,192,192);
        M.frame(sky,points,1.9);
        let active=0,front=0,back=0;
        for(let i=0;i<8;i++){
            const x=24+(i%4)*48,y=48+96*(i>>2);
            M.paint(ctx,i,x,y,i===4?10:17);
        }
        const data=pixels();
        for(let y=0;y<192;y++)for(let x=0;x<192;x++){
            const i=4*(x+y*192),v=data[i]+data[i+1]+data[i+2];
            if(data[i+3]>245)active++;
            if(x%48>=24)front+=v;
            else back+=v;
        }
        assert(active>5700&&active<7600,'missing disks or opaque background '+active);
        return (front-back)/(front+back);
    };
    const f=shot();
    sky.cx=20;
    const b=shot();
    assert(f>.16&&b<-.16,'illumination '+f+' '+b);
    const outgoing=by('art').toDataURL();
    by('next').click();
    OrbitaCovers.draw(icon,OrbitaRadio.find(order[1]).score);
    assert(outgoing!==by('art').toDataURL()&&icon.toDataURL()===by('art').toDataURL(),'skip cover');
    by('sleeve').click();
    const large=by('q-art'),preview=large.toDataURL();
    by('q-view').click();
    assert(large.width===512&&large.toDataURL()!==preview,'cover should be re-rendered at full resolution');
    const full=large.toDataURL();
    by('q-view').click();
    by('q-view').click();
    assert(large.toDataURL()===full,'repeated cover');
    return [slots.size,keys.length,Math.round(f*100),Math.round(b*100)];
}"""

RELIEF = r"""async () => {
    const assert=(ok,why)=>{if(!ok)throw Error(why)};
    const surface=document.createElement('canvas'), w=402, h=637;
    surface.width=w*2; surface.height=h*2;
    const c=surface.getContext('2d',{alpha:false,willReadFrequently:true});
    c.scale(2,2);
    const proto=HTMLCanvasElement.prototype, get=proto.getContext;
    let device,uploads=0,installs=0,targets=0;
    const view=new OrbitaPortrait();
    proto.getContext=function(...args){
      const ctx=get.apply(this,args);
      if(args[0]==='webgl2')device=ctx;
      return ctx;
    };
    try {view.preflight(w,h,2);}
    finally {proto.getContext=get;}
    const supported=!view.size;
    assert(!supported||device,'No planet context');
    const install=view.install;
    view.install=function(data){installs++;return install.call(this,data)};
    if(supported){
      const check=device.checkFramebufferStatus,upload=device.texImage2D;
      device.checkFramebufferStatus=function(...a){targets++;return check.apply(this,a)};
      device.texImage2D=function(...a){
        if(a[3]===1280&&a[4]===640)uploads++;
        return upload.apply(this,a);
      };
    }
    await OrbitaScenery.warm(view,w,h);
    await OrbitaScenery.warm(new OrbitaPortrait(),h,w);
    assert(installs===+supported,'Shared maps should be installed just once');
    const stamp=()=>device&&[device.canvas.width,device.canvas.height].join('x');
    const size=stamp();
    const seen=new Set();
    function draw(id,zoom=1,fixed=false){
      view.draw(c,{w,h,zoom,dpr:2,x:0,y:0,spin:.2,time:6.23,focus:id,fixed,
        mode:'off',reduce:false,hits:[],energy:Array(8).fill(0)});
    }
    for(const id of [4,0,5,7,3,1,6,2]){
      draw(id,.98);
      draw(id,1.08);
      if(supported)assert(stamp()===size,'The camera reallocated a live viewport');
      const pixels=c.getImageData(w-130,h-2,260,4).data;
      assert(new Set(pixels).size>30,'Flat planet '+id);
      seen.add(pixels.slice(0,200).join(','));
    }
    assert(seen.size===8,'Distinct worlds');
    if(supported){
      assert(uploads===1&&targets===2,'Craters or colour targets allocated more than once');
      // A photograph must return to the same grid after another world
      // fills a larger viewport.
      draw(4,1,true);
      const old=surface.toDataURL();
      draw(3,1.67);
      draw(4,1,true);
      assert(surface.toDataURL()===old,'Prior viewport leaked into a still');
      assert(!device.isContextLost()&&!device.getError(),'WebGL error');
    }
    view.dispose();
    return {worlds:seen.size,installs,uploads,targets};
}"""

def preflight(browser):
    """Warm the two map rows before any orbit can put them on screen."""
    with browser.new_context(offline=True,has_touch=True,is_mobile=True,device_scale_factor=3,
                             viewport=dict(width=402,height=637)) as c:
        p=c.new_page()
        p.on('pageerror',lambda e:ERRORS.append(str(e)))
        p.goto((ROOT/'index.html').as_uri()+'?scene=rise&auto=off&audio=player#night')
        result=p.evaluate("""async ()=>{
          if(document.querySelector('#field').dataset.scene!=='rise')throw Error('unexpected scene');
          const M=OrbitaMiniatures;
          if(!await M.ready)throw Error('missing material sheet');
          let gl,requested=false,uploads=0,draws=0;
          const proto=HTMLCanvasElement.prototype,original=proto.getContext;
          proto.getContext=function(...args){
            const ctx=original.apply(this,args);
            if(args[0]==='webgl2'&&this.width===640&&this.height===320){
              requested=true;
              if(!ctx)return ctx;
              gl=ctx;
              const upload=gl.texImage2D,draw=gl.drawArrays;
              gl.texImage2D=function(...v){
                const src=v.at(-1);
                if(src.width!==1024||src.height!==256)throw Error('unexpected upload');
                uploads++;
                return upload.apply(this,v);
              };
              gl.drawArrays=function(...v){draws++;return draw.apply(this,v)};
            }
            return ctx;
          };
          try {
            M.warm();
            if(!requested)throw Error('missing preflight');
            if(!gl||gl.isContextLost())return 'software';
            const deadline=performance.now()+2400;
            while(!uploads&&performance.now()<deadline){
              await new Promise(resolve=>requestAnimationFrame(resolve));
              M.warm();
            }
            M.warm();
            if(uploads!==1||draws!==0)throw Error('preflight '+[uploads,draws]);
            const points=Array.from({length:8},(_,id)=>({p:{id},x:70,y:50}));
            M.frame({cx:120,cy:50,actions:{invalidate(){}}},points,1.9);
            M.warm();
            if(uploads!==1||draws!==1||gl.getError())throw Error('first frame '+[uploads,draws]);
            return 'one upload before first draw';
          } finally {proto.getContext=original;}
        }""")
        print('Miniature preflight',result,flush=True)

def exercise(browser,lang,mode):
    with browser.new_context(offline=True,has_touch=True,is_mobile=True,device_scale_factor=3,
                             viewport=dict(width=402,height=637)) as c:
        if mode=='fallback':
            if lang:
                c.add_init_script('HTMLImageElement.prototype.decode=undefined;')
            else:
                c.add_init_script("""{
                    const decode=window.createImageBitmap;
                    window.createImageBitmap=(image,...args)=>[1024,2688].includes(image.width)
                      ?Promise.reject(Error('No bitmap decoder')):decode(image,...args);
                }""")
        p=open_test(c,(ROOT/lang/'index.html').as_uri()+'?auto=off&audio=player#night')
        order=(ROOT/'assets/sleeves.txt').read_text().split()
        p.evaluate('ids=>{window.order=ids}',order)
        assert len(order)==len(set(order))==30
        if not lang:
            report=p.evaluate(RELIEF)
            if mode=='fallback':
                assert report['installs']==report['uploads']==report['targets']==0,report
            print(mode,'shared relief and camera sizes',report,flush=True)
        result=p.evaluate(PROBE,mode=='fallback')
        print(mode,lang or 'ru','unique covers, keyboard and directional light',result,flush=True)

if __name__=='__main__':
    args=['--mute-audio','--autoplay-policy=user-gesture-required']
    gpu=['--enable-gpu','--use-angle=metal'] if sys.platform=='darwin' else []
    with sync_playwright() as pw:
        for mode,extra in [('accelerated',gpu),('fallback',['--disable-webgl','--js-flags=--jitless'])]:
            with pw.chromium.launch(args=args+extra) as b:
                if mode=='accelerated':preflight(b)
                for edition in ['', 'en']:
                    exercise(b,edition,mode)
    assert not ERRORS and not NETWORK,(ERRORS,NETWORK)
