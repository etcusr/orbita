"""A snapshot should fit the display, not the browser viewport."""
import struct
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright,expect

root=Path(__file__).resolve().parents[1]
watch=r"""(()=>{
    const jobs=window.workers=new Set();
    window.Worker=class extends Worker{
        constructor(...args){super(...args);jobs.add(this);}
        terminate(){jobs.delete(this);super.terminate();}
        postMessage(s,...args) {
            if(window.defer&&Array.isArray(s))return;
            super.postMessage(s,...args);
        }
    };
})()"""

def check(b,errors,size,display,ratio,pixels,scene,lang,hold=False):
    with b.new_context(offline=True,is_mobile=ratio>1,has_touch=ratio>1,device_scale_factor=ratio,
                       viewport=dict(zip(('width','height'),size)),
                       screen=dict(zip(('width','height'),display))) as ctx:
        if hold:ctx.add_init_script(watch)
        p=ctx.new_page()
        p.on('pageerror',lambda e: errors.append(str(e)))
        p.on('console',lambda m:errors.append(m.text[:256]) if m.type=='error' or 'GL_INVALID' in m.text else None)
        p.set_default_timeout(24000)
        p.goto((root/lang/'index.html').as_uri()+'?auto=off&audio=live&scene='+scene+'#night')
        p.evaluate('document.fonts.ready')
        if hold:
            p.evaluate("""()=>new Promise((ok,no)=>{
                setTimeout(()=>no(Error('Scene worker did not change state')),14000);
              const check=()=>workers.size?requestAnimationFrame(check):ok();
              check();
            })""")
            p.evaluate("window.defer=true")
        p.tap('#scenes') if ratio>1 else p.click('#scenes')
        p.click('#scene-photo')
        choice=p.locator('[data-photo="screen"]')
        expect(choice).to_have_text('Screen' if lang else 'Экран')
        if hold:
            p.evaluate("""()=>new Promise((ok,no)=>{
                setTimeout(()=>no(Error('Scene worker did not change state')),14000);
                const check=()=>workers.size?ok():requestAnimationFrame(check);
                check();
            })""")
            p.evaluate('window.defer=false')
        choice.click()
        expect(p.locator('#photo-size')).to_have_text(f'{pixels[0]} × {pixels[1]}',timeout=30000)
        expect(p.locator('#photo-download')).to_be_enabled()
        expect(choice).to_have_attribute('aria-pressed','true')
        assert p.evaluate("""()=>{
          return [...document.querySelectorAll('#photo-formats button')].every(b=>{
            const r=b.getBoundingClientRect();
            return r.x>=0&&r.right<=innerWidth+.01&&b.scrollWidth<=b.clientWidth+1;
          });
        }""")
        with p.expect_download() as save:p.click('#photo-download')
        file=save.value
        assert struct.unpack('>II',file.path().read_bytes()[16:24])==pixels
        assert '×' in file.suggested_filename
        assert p.locator('#photo-preview').evaluate("""(img,[w,h])=>{
            if(!img.complete||img.naturalWidth!==w||img.naturalHeight!==h)return false;
            const c=document.createElement('canvas').getContext('2d');
            c.drawImage(img,0,0,96,60);
            return new Set(c.getImageData(0,0,96,60).data).size>30;
        }""",pixels),scene
        p.keyboard.press('Escape')
        if hold:assert p.evaluate('!workers.size')
        assert not errors,errors
        print('Screen photo, viewport, display, DPR, PNG',scene,size,display,ratio,pixels,flush=True)

if __name__=='__main__':
    args=['--mute-audio','--autoplay-policy=user-gesture-required']
    if sys.platform=='darwin':args.extend(['--use-angle=metal','--enable-gpu'])
    with sync_playwright() as pw,pw.chromium.launch(args=args) as browser:
        errors=[]
        check(browser,errors,(402,637),(402,874),3,(1206,2622),'aurora','',True)
        check(browser,errors,(320,530),(320,568),2,(640,1136),'galaxy','en')
        check(browser,errors,(1060,640),(5120,2880),1,(2505,1409),'horizon','en')
        check(browser,errors,(390,760),(390,844),3,(1170,2532),'nursery','en')
        check(browser,errors,(844,320),(844,390),2,(1688,780),'ocean','')
