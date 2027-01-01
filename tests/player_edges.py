"""Offline regression checks for the native player. Real muted Chromium audio,
an iPhone user agent and local byte ranges. No physical iOS device required."""
import re
from time import monotonic

from playwright.sync_api import expect, sync_playwright
from browser import ERRORS, state
from language import RU
from listening import playback, queue, seek
from media import LOCAL, MEDIA, files, page, started
from touch_audio import IPHONE, until


def near_end(p, remaining=.32):
    seek(p, float(p.get_attribute('#seek', 'max')) - remaining)


def lock_controls(ctx):
    seen=files(ctx)
    ctx.add_init_script("""(() => {
        window.actions={};
        const os=navigator.mediaSession, set=os.setActionHandler.bind(os);
        const position=os.setPositionState.bind(os);
        os.setActionHandler=(name,action)=>{
            actions[name]=action;
            return set(name,action);
        };
        os.setPositionState=value=>{window.chapter=value;return position(value)};
        // Safari reclaims the two side buttons at the start of playback.
        document.addEventListener('playing',()=>{
            delete actions.nexttrack;delete actions.previoustrack;
        },true);
        for(const name of ['AudioContext','OfflineAudioContext','webkitAudioContext'])
            Object.defineProperty(window,name,{value:undefined});
        localStorage.setItem('orbita.v1.mediaPlayer','false');
    })()""")
    p=page(ctx,RU+'?audio=live#night')
    p.tap('#listen-start')
    started(p)
    assert p.evaluate("""()=>{
        const m=navigator.mediaSession;
        return m.metadata.title==='Ночная линия'&&m.metadata.artist==='Орбита'&&
            m.playbackState==='playing'&&m.metadata.artwork[0].src.startsWith('data:image/')&&
            Math.abs(chapter.duration-128*60/92)<.001;
    }""")
    p.evaluate("""()=>{
        const draw=OrbitaScene.prototype.draw;
        window.draws=0;
        OrbitaScene.prototype.draw=function(...args){draws++;return draw.apply(this,args)};
        Object.defineProperty(document,'hidden',{value:true,configurable:true});
        document.dispatchEvent(new Event('visibilitychange'));
        actions.nexttrack();
    }""")
    until(p,f'{MEDIA}.currentTime>83.65 && navigator.mediaSession.playbackState==="playing"')
    assert queue(p)['index']==1
    assert p.evaluate("navigator.mediaSession.metadata.title==='Сицилийский дворик'")
    p.evaluate('actions.seekto({seekTime:13})')
    until(p,f'{MEDIA}.currentTime>96.6')
    assert p.evaluate('Math.abs(chapter.position-13)<.1')
    p.evaluate('actions.pause()')
    playback(p,False)
    assert p.evaluate('navigator.mediaSession.playbackState==="paused"')
    p.evaluate('actions.play()')
    started(p)
    p.evaluate('actions.previoustrack()')
    until(p,f'{MEDIA}.currentTime<4 && navigator.mediaSession.playbackState==="playing"')
    assert queue(p)['index']==0 and p.evaluate('draws===0')
    near_end(p)
    until(p,'navigator.mediaSession.metadata.title==="Сицилийский дворик"')
    assert p.evaluate('draws===0')
    p.evaluate("""()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))}""")
    until(p,'draws>0')
    p.evaluate('actions.stop()')
    playback(p,False)
    assert queue(p)['paused'] and queue(p)['position']==0
    assert set(seen)=={'night.m4a'}
    print('System controls, hidden chapter changes, chapter-relative seek and silent graphics passed',flush=True)


def manual_chapters(ctx):
    files(ctx)
    ctx.add_init_script("""(() => {
        window.calls=[];
        HTMLMediaElement.prototype.play=function() {
            calls.push([window.event?.type,window.event?.isTrusted]);
            return Promise.reject(new DOMException('Refused','NotAllowedError'));
        };
    })()""")
    p=page(ctx,RU+'#track=citrus',True)
    p.tap('#listen-start')
    controls=p.locator('#sound-controls audio[controls]')
    expect(controls).to_be_visible()
    until(p,f'{MEDIA}.readyState>=1')
    controls.click(position={'x':24,'y':24})
    started(p)
    # A running album needs no further scripted requests at chapter boundaries.
    for index in (2,3):
        near_end(p)
        until(p,'JSON.parse(localStorage.getItem("orbita.v1.queue")).index==='+str(index))
        started(p)
        assert not queue(p)['paused']
        assert p.evaluate('calls')==[['click',True]]
    print('Native controls kept adjacent chapters playing after JS was refused')


def tap_guard(ctx):
    p=page(ctx,LOCAL+'#night')
    assert p.evaluate("""()=>{
        let hits=0;
        const target=document.getElementById('play');
        const control={getBoundingClientRect:()=>({left:10,top:10,right:60,bottom:40})};
        const protect=()=>OrbitaPlayer.prototype.finishTap(control);
        const click=(x=20,detail=1)=>target.dispatchEvent(new MouseEvent('click',{
            bubbles:true,cancelable:true,clientX:x,clientY:20,detail
        }));
        target.addEventListener('click',e=>{hits++;e.stopImmediatePropagation()},true);
        protect();
        if(click()||hits)return false;
        protect();
        click(100); // Outside the old panel.
        click(22,0); // Keyboard or accessibility activation.
        target.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
        click();
        return hits===3;
    }""")
    print('Dismissed native play controls cannot click through to Pause')


def mute(ctx,initial):
    files(ctx)
    if initial:
        ctx.add_init_script('localStorage.setItem("orbita.v1.volume","0")')
    ctx.add_init_script("""(() => {
        HTMLMediaElement.prototype.play=()=>new Promise((resolve,reject)=>{
            window.deny=()=>reject(new DOMException('Refused','NotAllowedError'));
        });
    })()""")
    p=page(ctx,RU+'#night')
    # The first button explicitly says "Turn sound on". Plain Play should
    # preserve the saved mute, as should a mute during a slow request.
    p.tap('#play' if initial else '#listen-start')
    if not initial:
        p.tap('#mute')
    assert p.evaluate(f'{MEDIA}.muted')
    p.evaluate('deny()')
    playback(p,True)
    expect(p.locator('#play')).to_have_attribute('data-output','live')
    until(p,'Number(document.querySelector("#seek").value)>.1')
    assert p.evaluate('localStorage.getItem("orbita.v1.volume")')=='0'
    assert p.evaluate(f'{MEDIA}.paused && {MEDIA}.muted')
    p.tap('#mute')
    assert int(p.input_value('#volume'))>0
    print('Automatic switch preserved mute', 'from storage' if initial else 'during loading')


def interruption(ctx):
    files(ctx)
    ctx.add_init_script("""(() => {
        const play=HTMLMediaElement.prototype.play;
        let attempt=0;
        HTMLMediaElement.prototype.play=function() {
            if (++attempt===1) return play.call(this).then(()=>new Promise(ok=>window.done=ok));
            if (attempt===2) return new Promise((ok,no)=>window.late=()=>no(new Error('stale')));
            return play.call(this);
        };
    })()""")
    p=page(ctx,RU+'#night',True)
    p.tap('#listen-start')
    until(p,f'window.done && {MEDIA}.currentTime>.25')
    # Deliver the real element's pause notification before play() settles.
    p.evaluate(f"""()=>new Promise(resolve=>{{
        Object.defineProperty(document,'hidden',{{configurable:true,value:true}});
        document.dispatchEvent(new Event('visibilitychange'));
        {MEDIA}.addEventListener('pause',()=>resolve(),{{once:true}});
        {MEDIA}.pause();
    }})""")
    p.evaluate('done()')
    playback(p,False)
    expect(p.locator('#play')).to_have_attribute('aria-busy','false')
    assert queue(p)['paused'] and queue(p)['position']>0
    p.evaluate("()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))}")
    p.tap('#play')
    until(p,'!!window.late')
    p.tap('#play')  # cancel an outstanding retry
    p.tap('#play')
    started(p)
    p.evaluate('late()')
    started(p)
    assert p.evaluate(f'{MEDIA}.currentSrc.endsWith("night.m4a")')
    assert not queue(p)['paused']
    print('Pause during launch, foreground resume and late failure stayed in sync')


def network(ctx,initial):
    files(ctx)
    pending=[]
    def interrupt(route):
        # Keep the first chapters playable, then leave one real M4A range
        # unanswered. A resolved play() promise cannot report this stall.
        start=re.match(r'bytes=(\d+)-',route.request.headers.get('range',''))
        if initial or start and int(start.group(1))>=6*1024*1024:
            pending.append(route)
        else:
            route.fallback()
    ctx.route('**/night.m4a',interrupt)
    p=page(ctx,RU+'#night',True)
    try:
        p.tap('#listen-start')
        position=0
        if initial:
            # A real pause before metadata has arrived rejects the browser's
            # pending play(). It must cancel, not start a WAV in its place.
            until(p,f'{MEDIA}.networkState===2 && !{MEDIA}.paused')
            p.evaluate(f'{MEDIA}.pause()')
            expect(p.locator('#play')).to_have_attribute('aria-busy','false')
            playback(p,False)
            expect(p.locator('#sound-recovery')).to_be_hidden()
            assert queue(p)['paused'] and p.evaluate(f'{MEDIA}.paused')
            p.tap('#play')
        else:
            started(p)
            for index in (1,2):
                near_end(p)
                until(p,'JSON.parse(localStorage.getItem("orbita.v1.queue")).index==='+str(index))
            position=float(p.get_attribute('#seek','max'))-15
            seek(p,position)
            until(p,f'{MEDIA}.readyState<3 && !{MEDIA}.paused')
        deadline=monotonic()+15
        while not p.evaluate(f'{MEDIA}.currentSrc.startsWith("blob:")'):
            assert monotonic()<deadline, 'Stuck native audio after an unanswered range'
            p.wait_for_timeout(80)
        started(p)
        assert pending and p.evaluate('webaudio')==0
        assert queue(p)['index']==(0 if initial else 2)
        assert abs(p.evaluate(f'{MEDIA}.currentTime')-position)<2
    finally:
        for route in pending:
            route.abort()
    print('Local WAV recovered the same position after a stalled', 'start' if initial else 'seek')


def radio_editor(ctx):
    ctx.add_init_script("""(() => {
        const make=URL.createObjectURL,drop=URL.revokeObjectURL;
        window.wavs=new Set();
        window.rendered=0;
        URL.createObjectURL=blob=>{
            const url=make(blob);
            if(blob.type==='audio/wav') { wavs.add(url); rendered++; }
            return url;
        };
        URL.revokeObjectURL=url=>{wavs.delete(url);drop(url);};
    })()""")
    p=page(ctx,LOCAL+'#radio')
    p.tap('#listen-start')
    started(p)
    for i in range(10):  # also crosses the rolling eight-track history boundary
        old=p.evaluate(f'{MEDIA}.currentSrc')
        q=queue(p)
        expected=q['items'][q['index']+1]
        near_end(p)
        until(p,f'{MEDIA}.currentSrc!="{old}"')
        started(p)
        q=queue(p)
        assert q['items'][q['index']]==expected and q['index']==min(i+1,8)
        assert p.evaluate(f'wavs.size===1 && wavs.has({MEDIA}.currentSrc)')
    p.tap('#play')
    p.tap('#play')
    started(p)
    assert p.evaluate('rendered')==11  # pause and resume reuse the same recording
    seek(p,12)
    p.keyboard.press('t')
    playback(p,True)
    expect(p.locator('#play')).to_have_attribute('data-output','live')
    assert p.evaluate(f'{MEDIA}.paused')
    assert queue(p)['position']>0
    p.keyboard.press('t')
    # A generated phrase may already occupy any given key at the playhead.
    # A tempo edit is deterministic and should leave the station untouched.
    bpm=int(p.input_value('#bpm'))+1
    p.locator('#bpm').evaluate('''(el,value)=>{
        el.value=String(value);
        for (const type of ['input','change']) el.dispatchEvent(new Event(type,{bubbles:true}));
    }''',bpm)
    assert state(p)['dirty'] and state(p)['score']['bpm']==bpm
    assert not queue(p)['active'] and queue(p)['items']==q['items']
    print('Ten WAV transitions, one current URL, resume and a private live edit passed')


if __name__=='__main__':
    args=['--mute-audio','--autoplay-policy=user-gesture-required']
    with sync_playwright() as pw,pw.chromium.launch(args=args) as browser:
        for run in (lock_controls,manual_chapters,tap_guard,lambda c:mute(c,True),lambda c:mute(c,False),interruption,
                    lambda c:network(c,True),lambda c:network(c,False),radio_editor):
            with browser.new_context(offline=run is radio_editor,user_agent=IPHONE,
                    has_touch=True,is_mobile=True,viewport=dict(width=390,height=844)) as ctx:
                # The local test host is fulfilled from disk by files(ctx).
                ctx.route(re.compile('^https?://'),lambda route:route.abort())
                run(ctx)
            assert not ERRORS,ERRORS
