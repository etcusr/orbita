"""Cinema should use the existing player and never request an awake screen by default."""
from playwright.sync_api import sync_playwright,expect
from browser import ROOT,ERRORS
from media import MEDIA,files,page,started
from deck import CHECK
from listening import seek,queue
from language import RU,EN
from touch_audio import IPHONE,until

MOCK="""(()=>{
    window.lamp={calls:0,releases:0,held:0,refuse:false};
    Object.defineProperty(navigator,'wakeLock',{value:{async request(type){
        lamp.calls++;
        if(lamp.refuse||type!=='screen')throw new DOMException('Refused','NotAllowedError');
        lamp.held++;
        const token=new EventTarget();
        token.released=false;
        token.release=async()=>{
            if(token.released)return;
            token.released=true;
            lamp.held--;
            lamp.releases++;
            token.dispatchEvent(new Event('release'));
        };
        return token;
    }}});
})()"""
PANEL=('sleeve title play prev next listen-start clock seek song-time reset repeat volume mute '
       'like less film-cover film-photo film-awake compact-scenes exit-focus')
STRIP='film-cover compact-play compact-next film-photo compact-scenes exit-focus'
SIZES=((320,568),(344,724),(375,667),(390,844),(402,637),(550,441),(568,320),(720,430),
       (720,511),(768,1024),(844,390),(915,640),(980,550),(1140,700),(1280,720),(1440,900))


def layout(p,controls):
    for w,h in SIZES:
        p.set_viewport_size(dict(width=w,height=h))
        issues=p.evaluate(CHECK,controls)
        assert not issues,(w,h,issues)
        if controls==PANEL:
            assert p.evaluate("""()=>{
                const y=id=>document.getElementById(id).getBoundingClientRect().top;
                return Math.abs(y('film-cover')-y('exit-focus'))<3;
            }"""),(w,h)
    p.set_viewport_size(dict(width=402,height=637))


def film(p):
    expect(p.locator('#film-cover')).to_have_attribute('aria-expanded','true')
    assert not p.evaluate('lamp.calls') and 'flight=' not in p.url
    p.evaluate('window.deck=document.getElementById("heading")')
    layout(p,PANEL)
    p.tap('#listen-start')
    started(p)
    expect(p.locator('#film-cover')).to_have_attribute('aria-expanded','false',timeout=6500)
    assert p.evaluate('lamp.calls===0 && document.getElementById("compact").classList.contains("caption")')
    layout(p,STRIP)
    p.tap('#film-cover')
    assert p.evaluate('deck===document.getElementById("heading")&&deck.parentElement.id==="compact"')
    p.tap('#film-awake')
    until(p,'lamp.held===1')
    p.tap('#play')
    until(p,'lamp.held===0')
    p.tap('#play')
    started(p)
    until(p,'lamp.held===1')
    seek(p,12)
    until(p,f'{MEDIA}.currentTime>=12')
    p.tap('#like')
    expect(p.locator('#like')).to_have_attribute('aria-pressed','true')
    p.tap('#less')
    until(p,'JSON.parse(localStorage.getItem("orbita.v1.queue")).index===2')
    started(p)
    assert p.text_content('#credit-title')==p.text_content('#title')
    until(p,'lamp.held===1')
    p.tap('#film-cover')
    p.tap('#compact-next')
    started(p)
    assert queue(p)['index']==3
    p.tap('#film-photo')
    expect(p.locator('#photo')).to_be_visible()
    p.tap('#dismiss')
    p.tap('#exit-focus')
    until(p,'lamp.held===0&&lamp.calls>0&&lamp.calls===lamp.releases')
    assert p.evaluate('deck.parentElement.tagName==="MAIN"&&deck===document.getElementById("heading")')
    expect(p.locator('#play')).to_be_visible()
    started(p)
    p.tap('#scenes')
    p.tap('#film-enter')
    p.tap('#film-cover')
    expect(p.locator('#film-awake')).to_have_attribute('aria-pressed','false')
    p.evaluate('lamp.refuse=true')
    p.tap('#film-awake')
    expect(p.locator('#notice')).to_be_visible()
    expect(p.locator('#film-awake')).to_have_attribute('aria-pressed','false')
    assert p.evaluate('lamp.calls===lamp.releases+1')
    p.tap('#compact-scenes')
    p.tap('#film-enter')
    expect(p.locator('#compact')).to_be_hidden()
    started(p)
    assert not p.evaluate('webaudio')
    p.tap('#play')
    print('Cinema: one player, native tap, ratings, seek, photo and screen release',p.url,flush=True)


def other(b):
    with b.new_context(offline=True,viewport=dict(width=390,height=844),has_touch=True) as ctx:
        ctx.add_init_script('Object.defineProperty(navigator,"wakeLock",{value:undefined})')
        source=(ROOT/'index.html').as_uri()
        p=page(ctx,source+'?flight=1#studio')
        expect(p.locator('#compact')).to_be_hidden()
        p.keyboard.press('v')
        expect(p.locator('#compact-play')).to_be_visible()
        expect(p.locator('#film-cover')).to_be_hidden()
        p.keyboard.press('Escape')
        p.goto(source+'?flight=1&audio=live#radio')
        expect(p.locator('#film-cover')).to_be_visible()
        if p.get_attribute('#film-cover','aria-expanded')=='false':p.tap('#film-cover')
        expect(p.locator('#film-awake')).to_be_hidden()
        if not p.evaluate('document.body.classList.contains("on-air")'):p.tap('#play')
        until(p,'document.body.classList.contains("on-air")')
        p.tap('#like')
        p.tap('#less')
        until(p,'JSON.parse(localStorage.getItem("orbita.v1.queue")).index===1')
        p.keyboard.press('v')
        expect(p.locator('main>#heading')).to_be_visible()
        print('Studio and live radio without Wake Lock passed',flush=True)


def gallery(b):
    with b.new_context(offline=True,viewport=dict(width=320,height=568),has_touch=True) as ctx:
        for language in ['', 'en']:
            p=page(ctx,(ROOT/language/'index.html').as_uri()+'?fps=1#night')
            p.tap('#scenes')
            for w,h in [(320,568),(402,637),(568,320),(1280,720)]:
                p.set_viewport_size(dict(width=w,height=h))
                assert p.evaluate("""()=>{
                    const box=document.querySelector('#dialog');
                    const buttons=['dismiss','film-enter','fps-open'].map(id=>document.getElementById(id));
                    return box.scrollWidth<=box.clientWidth+1&&buttons.every(el=>{
                        const r=el.getBoundingClientRect();
                        return r.height>24&&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
                    });
                }"""),(language,w,h)
            p.close()
        print('Gallery heading with optional statistics fits in both languages')


if __name__=='__main__':
    args=['--mute-audio','--autoplay-policy=user-gesture-required']
    with sync_playwright() as pw,pw.chromium.launch(args=args) as b:
        for link in (RU,EN):
            with b.new_context(has_touch=True,is_mobile=True,viewport=dict(width=402,height=637),
                               user_agent=IPHONE,reduced_motion='reduce') as ctx:
                files(ctx)
                ctx.add_init_script(MOCK)
                film(page(ctx,link+'?flight=1&scene=galaxy&auto=music#track=citrus',True))
        other(b)
        gallery(b)
    assert not ERRORS,ERRORS
