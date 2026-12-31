"""Control Safari's alternate playback path with a real, muted HTML media decoder."""
import re
from playwright.sync_api import sync_playwright,expect
from browser import ROOT,ERRORS,state
from language import RU,EN,english
from listening import playback,seek,queue
from touch_audio import IPHONE,until

LOCAL=(ROOT/'index.html').as_uri()
MEDIA='document.getElementById("orbita-media")'
DENY="""()=>{
 window.webaudio=0;
 for(const name of ['AudioContext','OfflineAudioContext','webkitAudioContext']){
   window[name]=class{constructor(){window.webaudio++;throw new Error('device unavailable')}};
 }
}"""


def page(ctx,link,broken=False):
    p=ctx.new_page()
    p.set_default_timeout(12000)
    p.on('pageerror',lambda e:ERRORS.append(str(e)))
    if broken:p.add_init_script('('+DENY+')()')
    p.goto(link)
    p.evaluate('document.fonts.ready')
    return p


def files(ctx,lost=False):
    touched=[]
    def intercept(route):
        url=route.request.url.split('?')[0]
        if url in (RU,EN):return route.fulfill(path=ROOT/('en' if url==EN else '')/'index.html')
        assert url.startswith(RU+'examples/') and url.endswith('.m4a'),url
        path=ROOT/url[len(RU):]
        assert path.is_file(),path
        touched.append(path.name)
        if lost:return route.abort('failed')
        n=path.stat().st_size
        val=route.request.headers.get('range')
        match=re.fullmatch(r'bytes=(\d+)-(\d*)',val or '')
        if not match:return route.fulfill(path=path,content_type='audio/mp4')
        a=int(match.group(1))
        # Serve the beginning of a long album immediately. Sending a whole
        # 20 MB file through the Playwright protocol delays even the headers.
        b=min(n-1,int(match.group(2) or n-1),a+1048575)
        with path.open('rb') as f:
            f.seek(a)
            block=f.read(b-a+1)
        route.fulfill(status=206,body=block,content_type='audio/mp4',headers={
            'Accept-Ranges':'bytes','Content-Range':f'bytes {a}-{b}/{n}','Content-Length':str(len(block))})
    ctx.route(re.compile(r'^https://orbita\.test/'),intercept)
    return touched


def started(p):
    until(p,f'{MEDIA} && !{MEDIA}.paused && {MEDIA}.currentTime>0.045 && {MEDIA}.readyState>=2')
    expect(p.locator('#play')).to_have_attribute('data-output','media')
    expect(p.locator('#sound-recovery')).to_be_hidden()
    assert p.evaluate(f'!{MEDIA}.muted&&{MEDIA}.volume>0')


def album(ctx,lang):
    seen=files(ctx)
    p=page(ctx,(EN if lang else RU)+'#night',True)
    p.wait_for_timeout(100)
    assert not seen and p.evaluate('webaudio')==0
    p.tap('#listen-start')
    started(p)
    name='night-en.m4a' if lang else 'night.m4a'
    assert seen and set(seen)=={name},seen
    assert p.evaluate(f'{MEDIA}.duration')>400
    p.evaluate(f'window.activeElementForAlbum={MEDIA}')
    p.tap('#mute')
    assert p.evaluate(f'{MEDIA}.muted')
    p.tap('#mute')
    seek(p,12)
    until(p,f'{MEDIA}.currentTime>=12')
    p.tap('#reset')
    until(p,f'{MEDIA}.currentTime<4')
    started(p)
    seek(p,12)
    p.tap('#play')
    expect(p.locator('#listen-start')).to_be_hidden()
    expect(p.locator('#play')).to_be_visible()
    expect(p.locator('#play')).to_have_attribute('aria-label','Play' if lang else 'Играть')
    saved=queue(p)
    p.wait_for_timeout(120)
    assert p.evaluate(f'{MEDIA}.paused') and queue(p)==saved
    p.tap('#play')
    started(p)
    seek(p,128*60/92-.6)
    until(p,'JSON.parse(localStorage.getItem("orbita.v1.queue")).index===1')
    started(p)
    assert p.evaluate(f'activeElementForAlbum==={MEDIA}&&{MEDIA}.currentTime>83&&{MEDIA}.currentTime<89')
    p.tap('#less')
    started(p)
    assert queue(p)['index']==2
    assert p.evaluate("JSON.parse(localStorage.getItem('orbita.v1.taste')).ratings[0][1]")==-1
    assert p.evaluate(f'{MEDIA}.currentTime')>=151.9
    p.tap('#repeat')
    seek(p,float(p.get_attribute('#seek','max'))-.4)
    until(p,f'{MEDIA}.currentTime<160')
    assert queue(p)['index']==2
    p.tap('#queue-open')
    expect(p.locator('#native-player')).to_be_checked()
    p.tap('#q-windows')
    until(p,f'{MEDIA}.currentSrc.includes("windows")')
    started(p)
    p.tap('#q-classic')
    until(p,f'{MEDIA}.currentSrc.includes("classic")')
    started(p)
    assert ('classic-en.m4a' if lang else 'classic.m4a') in seen
    meta=p.evaluate(f'[{MEDIA}.duration,{MEDIA}.currentSrc]')
    assert abs(meta[0]-638.155)<.2 and 'classic' in meta[1],meta
    p.tap('#q-item-7')
    until(p,f'{MEDIA}.currentTime>=546.7 && {MEDIA}.currentTime<551')
    started(p)
    assert queue(p)['items'][7]=='hour' and queue(p)['index']==7
    p.tap('#q-sketches')
    until(p,f'{MEDIA}.currentSrc.startsWith("blob:")')
    started(p)
    assert queue(p)['items'][0]=='cassiopeia'
    expect(p.locator('#q-download')).to_be_hidden()
    if lang:english(p)
    assert p.evaluate('webaudio')==0
    assert not ERRORS,ERRORS
    print('Native album, chapter offsets, repeat, seek, mute and queue',lang or 'ru',set(seen),flush=True)


def radio(ctx):
    p=page(ctx,LOCAL+'#radio',True)
    p.tap('#listen-start')
    started(p)
    assert p.evaluate(f'{MEDIA}.currentSrc.startsWith("blob:")')
    first=p.evaluate(f'{MEDIA}.currentSrc')
    p.tap('#like')
    assert p.evaluate(f'{MEDIA}.currentSrc')==first
    p.tap('#scenes')
    p.tap('#scene-galaxy')
    started(p)
    seek(p,float(p.get_attribute('#seek','max'))-.5)
    until(p,f'{MEDIA}.currentSrc!="{first}"')
    started(p)
    assert queue(p)['index']==1
    second=queue(p)['items'][1]
    preview=queue(p)['items'][2]
    p.tap('#play')
    p.tap('#less')
    started(p)
    assert queue(p)['index']==2 and queue(p)['items'][2]==preview
    assert p.evaluate("JSON.parse(localStorage.getItem('orbita.v1.taste')).ratings.at(-1)")==[second,-1]
    assert p.evaluate('webaudio')==0
    p.tap('#play')
    assert state(p) is None
    print('Offline native radio, continued visuals, like and next local WAV without AudioContext passed',flush=True)


def interrupted(ctx):
    seen=files(ctx)
    ctx.add_init_script("""(()=>{
      const os=navigator.mediaSession,set=os.setActionHandler.bind(os);
      os.setActionHandler=(name,action)=>{
        if(name==='pause') window.osPause=action;
        return set(name,action);
      };
    })()""")
    p=page(ctx,RU+'?audio=live#night')
    p.evaluate("""()=>{
        const observer=new MutationObserver(()=>{
          if(document.querySelector('#play').getAttribute('data-output')==='live'&&
             document.body.classList.contains('on-air')&&!document.body.classList.contains('starting')) {
            observer.disconnect();window.osPause();
          }
        });
        observer.observe(document.querySelector('#play'),{attributes:true});
    }""")
    p.tap('#listen-start')
    expect(p.locator('#sound-recovery')).to_be_visible(timeout=2500)
    expect(p.locator('#sound-details')).to_contain_text('Safari')
    p.tap('#sound-switch')
    started(p)
    assert set(seen)=={'night.m4a'}
    print('Safari startup interruption and manual switch to browser player passed',flush=True)


def refused(ctx,both=False,radio=False):
    seen=files(ctx)
    ctx.add_init_script("""(()=>{
      window.playCalls=0;
      HTMLMediaElement.prototype.play=function(){
        window.playCalls++;
        return Promise.reject(new DOMException('Refused','NotAllowedError'));
      };
    })()""")
    p=page(ctx,RU+('#radio' if radio else '#track=citrus'),both)
    p.tap('#listen-start')
    if both:
        controls=p.locator('#sound-controls audio[controls]')
        expect(controls).to_be_visible(timeout=5000)
        expect(p.locator('#sound-switch')).to_be_hidden()
        expect(p.locator('#sound-details')).to_contain_text('NotAllowedError')
        assert p.evaluate('playCalls')==1
        until(p,f'{MEDIA}.readyState>=1')
        # A browser's own transport operates without JS calling play().
        controls.click(position={'x':24,'y':24})
        started(p)
        assert p.evaluate('playCalls')==1
        assert p.evaluate(f'{MEDIA}.currentTime') >= (0 if radio else 83.47)
        assert not queue(p)['paused']
        p.tap('#play')
        assert p.evaluate(f'{MEDIA}.paused')
    else:
        playback(p,True)
        expect(p.locator('#play')).to_have_attribute('data-output','live')
        expect(p.locator('#sound-recovery')).to_be_hidden()
        until(p,"Number(document.querySelector('#seek').value)>.1")
        p.tap('#less')
        playback(p,True)
        assert p.evaluate('playCalls')==1
    print('Rejected media, '+('native browser controls' if both else 'automatic live audio')+
          (' in radio' if radio else ' in the album')+' passed',flush=True)


def fallback(ctx):
    seen=files(ctx,lost=True)
    p=page(ctx,RU+'#night')
    p.tap('#listen-start')
    started(p)
    assert p.evaluate(f'{MEDIA}.currentSrc.startsWith("blob:")') and seen
    p.tap('#queue-open')
    p.uncheck('#native-player')
    playback(p,True)
    expect(p.locator('#play')).to_have_attribute('data-output','live')
    assert p.evaluate(f'{MEDIA}.paused')
    p.check('#native-player')
    started(p)
    p.tap('#dismiss')
    seek(p,15)
    p.keyboard.press('t')
    expect(p.locator('#record')).to_have_attribute('aria-pressed','true')
    playback(p,True)
    expect(p.locator('#play')).to_have_attribute('data-output','live')
    assert p.evaluate(f'{MEDIA}.paused')
    p.keyboard.press('2')
    p.keyboard.press('t')
    assert state(p)['dirty'] and not queue(p)['active']
    print('Network failure, local waveform, live swap, recording and preserved clock passed',flush=True)


if __name__=='__main__':
    args=['--mute-audio','--autoplay-policy=user-gesture-required']
    with sync_playwright() as pw,pw.chromium.launch(args=args) as b:
        for i in ['refused','both','wav','interrupted','','en','radio','fallback']:
            with b.new_context(offline=i=='radio',has_touch=True,is_mobile=True,viewport=dict(width=390,height=844),user_agent=IPHONE) as ctx:
                if i=='radio':radio(ctx)
                elif i=='fallback':fallback(ctx)
                elif i=='interrupted':interrupted(ctx)
                elif i in ['refused','both','wav']:refused(ctx,i!='refused',i=='wav')
                else:album(ctx,i)
    assert not ERRORS,ERRORS
