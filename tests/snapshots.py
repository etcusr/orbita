"""Exercise the actual PNG downloads, frozen shutter and short-screen controls."""
import struct
import sys
from playwright.sync_api import sync_playwright, expect
from browser import ROOT, ERRORS, NETWORK
from worlds import gallery, painted, scene
from touch_audio import until

SIZES = dict(wide=(1920,1080), tall=(1080,1920), square=(1440,1440))
TRACK_BLOBS = """(() => {
    window.snapshots=new Set();
    const make=URL.createObjectURL,release=URL.revokeObjectURL;
    URL.createObjectURL=function(b){
        const id=make.call(this,b);
        if(b.type==='image/png') snapshots.add(id);
        return id;
    };
    URL.revokeObjectURL=function(id){
        snapshots.delete(id);
        release.call(this,id);
    };
})();"""


def visit(browser, name, size=(1280,720), en=False, url=None):
    if url is None:
        url=(ROOT/('en' if en else '')/'index.html').as_uri()
    mobile=size[0]<800
    ctx=browser.new_context(offline=url.startswith('file:'),has_touch=mobile,is_mobile=mobile,
                            viewport=dict(zip(('width','height'),size)))
    ctx.add_init_script(TRACK_BLOBS)
    p=ctx.new_page()
    p.set_default_timeout(15000)
    p.on('pageerror',lambda e: ERRORS.append(str(e)))
    p.on('console',lambda m: ERRORS.append(m.text[:256]) if m.type=='error' else None)
    if url.startswith('file:'):
        p.on('request',lambda r: NETWORK.append(r.url) if r.url.startswith(('http:', 'https:')) else None)
    response=p.goto(url+('&' if '?' in url else '?')+'auto=off&scene='+name+'#classic',timeout=60000)
    assert response.ok
    scene(p,name)
    if p.is_visible('#listen-start'):
        p.click('#listen-start')
    until(p,"document.querySelector('#seek').valueAsNumber>.2")
    return p


def check_bounds(p,selector):
    assert p.evaluate("""selector=>{
        const dialog=document.querySelector('#dialog');
        return dialog.scrollWidth<=dialog.clientWidth+1&&
            [...dialog.querySelectorAll(selector)].every(b=>{
                const r=b.getBoundingClientRect();
                return r.left>=-1 && r.right<=innerWidth+1 && r.width>22 && r.height>22;
            });
    }""",selector), (selector,p.viewport_size)


def ready(p,kind):
    w,h=SIZES[kind]
    expect(p.locator('#photo-download')).to_be_enabled(timeout=20000)
    expect(p.locator('#photo-preview')).to_be_visible()
    expect(p.locator('#photo-size')).to_have_text(f'{w} × {h}')
    expect(p.locator(f'[data-photo="{kind}"]')).to_have_attribute('aria-pressed','true')
    check_bounds(p,'#photo button')
    assert p.locator('#photo-preview').evaluate("""(img,[w,h])=>{
        if(!img.complete||img.naturalWidth!==w||img.naturalHeight!==h||!img.alt||
            snapshots.size!==1||!snapshots.has(img.src))return false;
        const c=document.createElement('canvas').getContext('2d');
        c.drawImage(img,0,0,165,94);
        const data=c.getImageData(0,0,165,94).data;
        const colours=new Set();
        for(let i=0;i<data.length;i+=4) {
            if(data[i+3]!==255)return false;
            colours.add(data[i]*65536+data[i+1]*256+data[i+2]);
        }
        return colours.size>350;
    }""",[w,h])


def download(p,kind):
    ready(p,kind)
    with p.expect_download() as job:
        p.click('#photo-download')
    photo=job.value
    data=photo.path().read_bytes()
    assert data.startswith(b'\x89PNG\r\n\x1a\n') and len(data)>100000
    assert photo.suggested_filename.endswith('.png')
    assert struct.unpack('>II',data[16:24])==SIZES[kind]
    return data


def close(p,key='u'):
    p.keyboard.press(key)
    expect(p.locator('#dialog')).to_be_hidden()
    until(p,'snapshots.size===0')


def shutter(p,kind):
    p.evaluate("""()=>{
        const expose=OrbitaMovie.exposure;
        window.formats=[];
        OrbitaMovie.exposure=(...args)=>{
            const render=expose(...args);
            return (w,h)=>{formats.push([w,h]);return render(w,h);};
        };
    }""")
    p.keyboard.press('u')
    first=download(p,kind)
    before=float(p.input_value('#seek'))
    for ratio in ['square','tall' if kind=='wide' else 'wide']:
        p.click('[data-photo="'+ratio+'"]')
        download(p,ratio)
    p.click('[data-photo="'+kind+'"]')
    last=download(p,kind)
    assert first==last, (len(first),len(last))
    assert sorted(p.evaluate('formats'))==sorted(list(size) for size in SIZES.values())
    assert float(p.input_value('#seek'))>before
    close(p)


def rapid(p):
    p.keyboard.press('c')
    gallery(p)
    check_bounds(p,'#gallery button')
    p.click('#scene-photo')
    p.evaluate("""()=>{
        for(const kind of ['wide','square','wide','tall'])
            document.querySelector('[data-photo="'+kind+'"]').click();
    }""")
    ready(p,'tall')
    p.click('#photo-back')
    expect(p.locator('#gallery')).to_be_visible()
    until(p,'snapshots.size===0')
    p.keyboard.press('u')
    close(p,'Escape')
    p.keyboard.press('u')
    ready(p,'tall' if p.viewport_size['height']>p.viewport_size['width'] else 'wide')
    p.keyboard.press('c')
    expect(p.locator('#gallery')).to_be_visible()
    until(p,'snapshots.size===0')
    p.keyboard.press('c')

    # Close the gallery and open the shutter in one turn, before the
    # browser delivers the gallery's queued close event to the shared dialog.
    p.keyboard.press('c')
    expect(p.locator('#gallery')).to_be_visible()
    p.evaluate("""()=>{
        for (const code of ['KeyC','KeyU']) {
            document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{code,bubbles:true,cancelable:true}));
        }
    }""")
    ready(p,'tall' if p.viewport_size['height']>p.viewport_size['width'] else 'wide')
    close(p)


if __name__=='__main__':
    args=['--mute-audio','--autoplay-policy=no-user-gesture-required']
    gpu=['--use-angle=metal','--enable-gpu'] if sys.platform=='darwin' else []
    with sync_playwright() as pw:
        with pw.chromium.launch(args=args+gpu) as b:
            for name in ['horizon','rise','planet','orbits','galaxy','aurora','nursery','ocean']:
                en=name in ['rise','galaxy','orbits','nursery']
                size=(390,844) if en else (1280,720)
                p=visit(b,name,size,en)
                if name in ['nursery','ocean']:
                    painted(p,name)
                shutter(p,'tall' if en else 'wide')
                scene(p,name)
                p.context.close()
                print('One frozen instant at three ratios while playing',name)
        with pw.chromium.launch(args=args+['--disable-webgl']) as b:
            for size,name in [((320,568),'rise'),((568,320),'horizon')]:
                p=visit(b,name,size,True)
                rapid(p)
                shutter(p,'tall' if size[1]>size[0] else 'wide')
                p.context.close()
                print('Gallery, rapid format changes, cancellation and CPU snapshots',size)
    assert not NETWORK and not ERRORS,(ERRORS,NETWORK)
