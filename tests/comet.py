"""A visiting comet is playable, purely optional and never writes to the score."""
from pathlib import Path
import struct
from playwright.sync_api import sync_playwright,expect
from browser import ROOT,ERRORS,state
from language import RU,EN
from listening import seek,queue
from media import IPHONE,MEDIA,files,page,started
from touch_audio import until

WATCH="""()=>{
  const tick=OrbitaComet.prototype.tick,play=OrbitaAudio.prototype.play;
  const draw=OrbitaGuest.prototype.draw;
  window.reply=[];window.shots=[];window.stops=0;
  OrbitaComet.prototype.tick=function(...args){
    window.visitorProbe=this;
    return tick.apply(this,args);
  };
  OrbitaAudio.prototype.play=function(n,t){
    const stop=play.call(this,n,t);
    if(!('offset' in n))return stop;
    reply.push({...n,at:t});
    return hard=>{if(hard)window.stops++;stop?.(hard);};
  };
  OrbitaGuest.prototype.draw=function(c,f){
    if(c.canvas!==document.querySelector('#comet'))shots.push([f.time,f.seed,f.caught]);
    return draw.call(this,c,f);
  };
}"""
PRESENT='!!window.visitorProbe?.fly?.pose'
CAUGHT='window.visitorProbe?.fly?.caught!=null'
CLEAN='document.querySelector("#visitor").hidden && document.querySelector("#comet").width===1'


def desktop(b,lang):
    with b.new_context(offline=True,viewport=dict(width=1100,height=740)) as c:
        p=page(c,(ROOT/lang/'index.html').as_uri()+'#studio')
        p.evaluate(WATCH)
        before=state(p)
        p.keyboard.press('w')
        until(p,PRESENT)
        expect(p.locator('#catch-comet')).to_have_accessible_name('Catch the comet' if lang else 'Поймать комету')
        # WebKit can say "running" long before the first clock tick.
        p.evaluate('visitorProbe.audio.now=()=>0')
        p.keyboard.press('w')
        p.keyboard.press('w')
        until(p,'reply.length>0')
        p.wait_for_timeout(85)
        assert p.evaluate('visitorProbe.fly.index===0&&visitorProbe.fly.caught===null')
        p.evaluate('delete visitorProbe.audio.now')
        until(p,CAUGHT)
        notes=p.evaluate('reply')
        assert 4<=len(notes)<=8 and len({n['voice'] for n in notes})==1
        assert notes[0]['offset']==0 and all(abs(n['at']-notes[0]['at']-n['offset'])<1e-6 for n in notes)
        assert not p.evaluate('visitorProbe.clock.playing')
        assert before==state(p)
        p.keyboard.press('u')
        expect(p.locator('#photo-download')).to_be_enabled(timeout=18000)
        assert p.evaluate('shots.length===1&&shots[0][2]!==null')
        p.keyboard.press('u')
        until(p,CLEAN)
        p.keyboard.press('c')
        p.uncheck('#scene-comets')
        p.keyboard.press('w')
        until(p,PRESENT)
        assert p.evaluate('!visitorProbe.auto&&visitorProbe.fly.manual')
        p.keyboard.press('c')
        until(p,CLEAN)
        p.keyboard.press('u')
        expect(p.locator('#photo-download')).to_be_enabled(timeout=18000)
        assert p.evaluate('shots.length===2&&shots[1][2]===null')
        p.reload()
        p.keyboard.press('c')
        expect(p.locator('#scene-comets')).not_to_be_checked()
        p.keyboard.press('c')
        p.keyboard.press('t')
        p.keyboard.press('w')
        expect(p.locator('#visitor')).to_be_hidden()
        p.keyboard.press('t')
        print('Keyboard, paused studio, recording guard, two snapshot paths and preference',lang or 'ru')


def native(b,radio=False,broken=False):
    with b.new_context(viewport=dict(width=402,height=637),screen=dict(width=402,height=874),
                       device_scale_factor=3,is_mobile=True,has_touch=True,user_agent=IPHONE) as c:
        files(c)
        address=(EN if radio else RU)+'?comet=1&scene=galaxy&auto=music&audio=player'+('#radio' if radio else '#night')
        p=page(c,address,broken)
        p.evaluate(WATCH)
        assert 'comet=' not in p.url and 'audio=player' in p.url
        expect(p.locator('#visitor')).to_be_hidden()
        p.tap('#listen-start')
        started(p)
        until(p,PRESENT)
        p.evaluate('window.bed=document.getElementById("orbita-media");window.position=bed.currentTime')
        assert p.evaluate('visitorProbe.sky.scene==="galaxy"&&!visitorProbe.fly.armed&&reply.length===0')
        before=queue(p)
        draft=state(p)
        preferences=p.evaluate('localStorage.getItem("orbita.v1.taste")')
        if radio:
            x,y=p.locator('#comet-head').evaluate('el=>{const b=el.getBoundingClientRect();return [b.x+b.width/2,b.y+b.height/2]}')
            p.touchscreen.tap(x,y)
        else:
            p.tap('#catch-comet')
        until(p,CAUGHT)
        if broken:
            assert p.evaluate('reply.length===0')
            expect(p.locator('#notice')).to_be_visible()
        else:
            assert p.evaluate('reply.length>=4&&reply.length<=8')
        until(p,'bed.currentTime>position+.22')
        assert p.evaluate(f'!bed.paused && bed==={MEDIA} && document.querySelector("#sound-recovery").hidden')
        after=queue(p)
        assert (after['index'],after['items'])==(before['index'],before['items'])
        assert state(p)==draft and p.evaluate('localStorage.getItem("orbita.v1.taste")')==preferences
        if radio:
            p.tap('#less')
            until(p,CLEAN)
            started(p)
            assert p.evaluate('stops===reply.length')
            assert queue(p)['items'][queue(p)['index']]==before['items'][before['index']+1]
        else:
            p.tap('#play')
            until(p,CLEAN)
            assert p.evaluate('bed.paused&&stops===reply.length')
        print('Uninterrupted native playback, moving target, skip' if radio else
              'Stationary touch button and pause', 'with blocked Web Audio' if broken else 'with musical reply')


def flight(b):
    with b.new_context(viewport=dict(width=390,height=844),device_scale_factor=2,
                       is_mobile=True,has_touch=True,user_agent=IPHONE) as c:
        files(c)
        p=page(c,RU+'?audio=live&scene=galaxy&auto=off#night')
        p.evaluate(WATCH)
        p.tap('#listen-start')
        until(p,'!!window.visitorProbe?.clock.playing')
        cue=p.evaluate('visitorProbe.cue*60/visitorProbe.score().bpm')
        seek(p,cue+1)
        p.wait_for_timeout(120)
        until(p,CLEAN)
        seek(p,cue-.6)
        until(p,PRESENT)
        assert p.evaluate('!visitorProbe.fly.manual&&reply.length===0')
        p.tap('#comet-photo')
        expect(p.locator('#photo-download')).to_be_enabled(timeout=18000)
        p.tap('[data-photo=screen]')
        expect(p.locator('#photo-download')).to_be_enabled(timeout=18000)
        assert p.evaluate('shots.length===2&&JSON.stringify(shots[0])===JSON.stringify(shots[1])')
        with p.expect_download() as downloading:
            p.tap('#photo-download')
        data=Path(downloading.value.path()).read_bytes()
        assert struct.unpack('>II',data[16:24])==(780,1688)
        p.keyboard.press('Escape')
        p.tap('#scenes')
        p.tap('#scene-visit')
        until(p,PRESENT)
        p.tap('#catch-comet')
        until(p,CAUGHT)
        seek(p,2)
        until(p,CLEAN)
        assert p.evaluate('stops===reply.length&&reply.length>=4')
        p.tap('#mute')
        p.keyboard.press('w')
        p.keyboard.press('w')
        until(p,CAUGHT)
        assert p.evaluate('stops===reply.length&&visitorProbe.muted()')
        print('Musical downbeat, seeking, touch snapshot at screen size and mute passed')


def geometry(b):
    with b.new_context(offline=True,is_mobile=True,has_touch=True,user_agent=IPHONE,
                       viewport=dict(width=402,height=637)) as c:
        p=page(c,(ROOT/'index.html').as_uri()+'?scene=planet&auto=off#night')
        p.evaluate(WATCH)
        for w,h in [(320,568),(402,637),(568,320),(844,390),(1180,720)]:
            p.set_viewport_size(dict(width=w,height=h))
            p.keyboard.press('c')
            p.wait_for_timeout(275)
            assert p.locator('#dialog').evaluate('d=>d.scrollWidth===d.clientWidth&&d.scrollHeight<=d.clientHeight+1'),(w,h)
            p.tap('#scene-visit')
            until(p,PRESENT)
            p.wait_for_timeout(100)
            # Generic hover transitions must not delay the flying target.
            misses=p.evaluate("""()=>{
                const v=visitorProbe,b=v.bounds,main=v.node.parentElement.getBoundingClientRect();
                const misses=[];
                for(const button of [v.button,document.querySelector('#comet-photo')]){
                    const r=button.getBoundingClientRect();
                    if(!button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))misses.push(button.id);
                }
                for(const seed of [0,1,2,3])for(let time=0;time<=10;time+=.5){
                    const {x,y}=OrbitaComet.pose({seed,time,life:10},b);
                    v.head.style.transform='translate('+x+'px,'+y+'px)';
                    if(document.elementFromPoint(x+main.left,y+main.top)!==v.head)misses.push([seed,time]);
                }
                return misses;
            }""")
            assert not misses,(w,h,misses)
        print('Four trajectories, both touch buttons and gallery in portrait and landscape passed')


def reduced(b):
    with b.new_context(offline=True,has_touch=True,reduced_motion='reduce',
                       is_mobile=True,viewport=dict(width=320,height=568)) as c:
        p=page(c,(ROOT/'en'/'index.html').as_uri()+'#night')
        p.evaluate(WATCH)
        p.tap('#scenes')
        expect(p.locator('#scene-comets')).to_be_disabled()
        p.tap('#scene-visit')
        until(p,PRESENT)
        first=p.locator('#comet-head').bounding_box()
        p.wait_for_timeout(270)
        assert p.locator('#comet-head').bounding_box()==first
        assert p.evaluate('visitorProbe.fly.reduce')
        p.tap('#catch-comet')
        until(p,CAUGHT)
        until(p,CLEAN)
        print('Reduced motion, 320px stationary visitor and full canvas release passed')


if __name__=='__main__':
    args=['--mute-audio','--autoplay-policy=user-gesture-required']
    with sync_playwright() as pw,pw.chromium.launch(args=args) as browser:
        for lang in ('','en'):desktop(browser,lang)
        native(browser)
        native(browser,True)
        native(browser,broken=True)
        flight(browser)
        geometry(browser)
        reduced(browser)
        assert not ERRORS,ERRORS
