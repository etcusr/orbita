"""Quality preferences, a simulated slow compositor and high-resolution stills."""
from playwright.sync_api import sync_playwright,expect
from browser import ROOT,open_test,ERRORS,NETWORK
from listening import queue
from sky import frame
from touch_audio import until

PROBE="""()=>{
    const draw=OrbitaScene.prototype.draw;
    OrbitaScene.prototype.draw=function(...args) {
        if(this.actions.renderSize)window.shot=[this.tier,this.dpr,this.canvas.width,this.canvas.height];
        else window.world=this;
        return draw.apply(this,args);
    };
}"""

def exercise(browser,lang):
    with browser.new_context(offline=True,has_touch=True,is_mobile=True,device_scale_factor=3,
                             viewport=dict(width=390,height=844)) as c:
        p=open_test(c,(ROOT/lang/'index.html').as_uri()+'?auto=off#night')
        p.evaluate(PROBE)
        p.tap('#listen-start')
        until(p,'window.world&&world.w&&document.querySelector("#seek").valueAsNumber>.25')
        p.tap('#play')
        before=queue(p)
        p.tap('#scenes')
        pref=p.locator('#scene-quality')
        expect(pref).to_have_value('auto')
        assert p.evaluate('world.dpr===2')
        pref.select_option('smooth')
        frame(p)
        assert p.evaluate('world.tier===2&&world.dpr===1.5')
        p.tap('#scene-photo')
        until(p,'window.shot&&document.querySelector("#photo-preview").naturalWidth>0')
        assert p.evaluate('shot')==[0,1,1080,1920]
        p.tap('#photo-back')
        expect(pref).to_have_value('smooth')
        p.tap('#scene-aurora')
        until(p,'world.scene==="aurora"&&!world.fade')
        assert p.evaluate('world.dpr<world.sourceDpr')
        p.evaluate('window.baked=world.renderer().size')
        p.tap('#scenes')
        pref.select_option('detail')
        frame(p)
        assert p.evaluate('world.tier===0&&world.dpr===2&&baked===world.renderer().size')
        p.tap('#scene-orbits')
        until(p,'world.scene==="orbits"&&!world.fade')
        assert queue(p)['position']==before['position']
        p.reload()
        p.tap('#scenes')
        expect(pref).to_have_value('detail')
        p.evaluate(PROBE)
        pref.select_option('auto')
        p.tap('#dismiss')
        frame(p)
        until(p,'window.world&&world.w')
        reduced=p.evaluate("""()=>{
            const s=world;
            const original=s.actions.running;
            s.actions.running=()=>true;
            for(let i=0;i<38;i++)s.draw(4,2,10000+i*49);
            s.actions.running=original;
            return [s.tier,s.dpr,s.quality.level('galaxy'),s.snapshot()];
        }""")
        assert reduced==[2,1.5,0,dict(overhead=False,nebula=True)],reduced
        assert p.evaluate("JSON.parse(localStorage.getItem('orbita.v1.quality'))")== 'auto'
        assert queue(p)['index']==0
        print('Quality control, isolated adaptation, unchanged landscape and full-size still',lang or 'ru')

if __name__=='__main__':
    args=['--mute-audio','--autoplay-policy=document-user-activation-required']
    with sync_playwright() as pw,pw.chromium.launch(args=args) as b:
        for language in ['', 'en']:
            exercise(b,language)
        assert not ERRORS and not NETWORK,(ERRORS,NETWORK)
