"""Asynchronous landscape builds and synchronous fallback, offline."""
from playwright.sync_api import sync_playwright
from browser import ROOT, ERRORS
from touch_audio import until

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


if __name__=='__main__':
    with sync_playwright() as pw,pw.chromium.launch(args=['--mute-audio','--disable-webgl']) as browser:
        travel(browser,False)
        travel(browser,True)
    assert not ERRORS,ERRORS
