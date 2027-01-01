"""Asynchronous landscape builds and synchronous fallback, offline."""
from playwright.sync_api import sync_playwright,expect
from browser import ROOT, ERRORS
from touch_audio import until
from worlds import painted

PROBE = r"""()=>{
    const report=window.report={installs:[],sync:[],closed:[],opened:[]};
    const save=URL.createObjectURL, clear=URL.revokeObjectURL;
    URL.createObjectURL=function(b){
        const id=save.call(this,b);
        if(b.type==='text/javascript')report.opened.push(id);
        return id;
    };
    URL.revokeObjectURL=function(id){
        if(report.opened.includes(id))report.closed.push(id);
        clear.call(this,id);
    };
    for(const [name,View] of [['aurora',OrbitaAurora],['rise',OrbitaRise]]) {
        const {install,build}=View.prototype;
        View.prototype.install=function(tiles) {
            install.call(this,tiles);
            report.installs.push([name,...this.size]);
        };
        View.prototype.build=function(...params) {
            report.sync.push([name,...params]);
            return build.apply(this,params);
        };
    }
    const draw=OrbitaScene.prototype.draw;
    OrbitaScene.prototype.draw=function(...args){
        window.world=this;return draw.apply(this,args);
    };
}"""


def travel(browser, failure):
    with browser.new_context(offline=True,viewport=dict(width=940,height=626)) as ctx:
        if failure:
            ctx.add_init_script("window.Worker=class {constructor(){throw Error('No worker')}}")
        p=ctx.new_page()
        p.on('pageerror',lambda e: ERRORS.append(str(e)))
        p.goto((ROOT/'index.html').as_uri()+'?auto=off&scene=planet#night')
        p.evaluate(PROBE)
        for key in ['aurora','rise']:
            p.keyboard.press('c')
            p.click('#scene-'+key)
            try:
                until(p,'window.world&&world.scene==="'+key+'"&&!world.fade')
            except AssertionError:
                print(p.evaluate('({report,scene:world.scene,waiting:!!world.scenery.job,disabled:world.scenery.off,fade:!!world.fade})'),ERRORS[:2])
                raise
            assert p.evaluate("""()=>{
                const {ctx:c,canvas:{width:w,height:h}}=world;
                const line=c.getImageData(0,Math.floor(h*.55),w,2);
                return new Set(line.data).size>30;
            }""")
        summary=p.evaluate('report')
        key='sync' if failure else 'installs'
        assert [x[0] for x in summary[key]]==['aurora','rise'],summary
        assert not summary['installs' if failure else 'sync'],summary
        assert summary['closed']==summary['opened'] and len(summary['opened'])==(1 if failure else 2),summary
        if not failure:
            # A ready flag and a colourful pixel strip can also describe
            # the gallery preview. Confirm that the actual observatory
            # survived worker termination, including its foreground.
            assert p.evaluate("""()=>{
                const scene=world.renderer('rise').scene;
                return ['sky','ice','banks','scope'].every(key=>{
                    const source=scene[key].canvas, c=document.createElement('canvas');
                    c.width=c.height=64;
                    const ctx=c.getContext('2d');
                    ctx.drawImage(source,0,0,64,64);
                    return source instanceof HTMLCanvasElement &&
                        new Set(ctx.getImageData(0,0,64,64).data).size>30;
                });
            }""")
            p.evaluate("""()=>{
                world.go('horizon',true);
                world.renderer('rise').dispose();
                if(!world.prepare('rise')) throw Error('Expected preload');
                world.go('orbits');
            }""")
            assert p.evaluate('report.closed.length===3&&report.opened.length===3&&!world.scenery.job')
        print('Landscape fallback' if failure else 'Worker frames, ownership and cancellation',summary[key])


def cold_nursery(browser):
    # Hold the real atlas after its decoder has run. The gallery poster
    # can appear, but neither a film nor a PNG may capture that preview.
    with browser.new_context(offline=True,reduced_motion='reduce',viewport=dict(width=940,height=626)) as ctx:
        ctx.add_init_script("""(()=>{
          const gate=window.gate={requests:0},decode=HTMLImageElement.prototype.decode;
          const hold=new Promise(ok=>gate.release=ok);
          HTMLImageElement.prototype.decode=async function(...args){
            await decode.apply(this,args);
            if(this.naturalWidth===1728&&this.naturalHeight===1856){
              gate.requests++;
              await hold;
            }
          };
        })()""")
        p=ctx.new_page()
        p.on('pageerror',lambda e: ERRORS.append(str(e)))
        p.goto((ROOT/'index.html').as_uri()+'?auto=off&scene=nursery#studio')
        until(p,'gate.requests===1')
        expect(p.locator('#field')).to_have_attribute('aria-busy','true')
        p.evaluate("""()=>{
          const draw=OrbitaNursery.prototype.draw;
          OrbitaNursery.prototype.draw=function(c,f){
            const result=draw.call(this,c,f);
            if(!f.fixed&&result!==false)gate.live=true;
            return result;
          };
          const canvas=Object.assign(document.createElement('canvas'),{width:320,height:180});
          gate.film=OrbitaMovie.create({piece:OrbitaNight[0].score,events:[],canvas,seconds:15,
            titled:false,camera:{scene:'nursery'}}).then(view=>{
              gate.early=!OrbitaNursery.loaded;
              return view;
            });
          const exposure=OrbitaMovie.exposure;
          OrbitaMovie.exposure=(...args)=>{
            const render=exposure(...args);
            return (...params)=>{gate.shot=true;return render(...params);};
          };
        }""")
        p.keyboard.press('u')
        until(p,'gate.shot')
        expect(p.locator('#photo-download')).to_be_disabled()
        assert p.evaluate('!OrbitaNursery.loaded && gate.early===undefined')
        p.evaluate('gate.release()')
        assert p.evaluate("""async()=>{
          const film=await gate.film;
          try {
            film.draw(0);
            const c=film.canvas.getContext('2d');
            return gate.requests===1 && !gate.early && new Set(c.getImageData(0,0,320,180).data).size>30;
          }finally{film.dispose();}
        }""")
        expect(p.locator('#photo-download')).to_be_enabled()
        assert p.locator('#photo-preview').evaluate("""img=>{
          const c=document.createElement('canvas').getContext('2d');
          c.drawImage(img,0,0,96,60);
          return img.naturalWidth===1920 && new Set(c.getImageData(0,0,96,60).data).size>30;
        }""")
        p.keyboard.press('Escape')
        painted(p,'nursery')
        assert p.evaluate('gate.requests===1 && gate.live')
        print('One cold decode for a stationary nursery, first movie frame and photograph')
        flashes(p)


def flashes(p):
    # Freeze time so only a live strike can change the scene. The silent
    # baseline and all eight individual responses should be different.
    for name in ['nursery','ocean']:
        result=p.evaluate("""async name=>{
          await OrbitaScene.preload(name);
          const view=OrbitaScene.renderer(name),w=280,h=180;
          const canvas=Object.assign(document.createElement('canvas'),{width:w,height:h});
          const c=canvas.getContext('2d',{willReadFrequently:true});
          function draw(id,opts={}){
            const hits=id==null?[]:[{id,voice:0,velocity:.9,midi:64,live:true,age:.05}];
            c.clearRect(0,0,w,h);
            view.draw(c,{w,h,time:2,fixed:true,dpr:1,mode:'constellation',hits,...opts});
            return canvas.toDataURL();
          }
          try {
            const versions=new Set([draw()]);
            for(let id=0;id<8;id++)versions.add(draw(id));
            const off={mode:'off'};
            return [versions.size,draw(4,off)===draw(null,off),
              draw(4,{reduce:true})===draw(null,{reduce:true,time:7})];
          }finally{view.dispose();}
        }""",name)
        assert result==[9,True,True],(name,result)
    print('Distinct responses to all eight keys, disabled effects and motion reduction without WebGL')


if __name__=='__main__':
    with sync_playwright() as pw,pw.chromium.launch(args=['--mute-audio','--disable-webgl']) as browser:
        travel(browser,False)
        travel(browser,True)
        cold_nursery(browser)
    assert not ERRORS,ERRORS
