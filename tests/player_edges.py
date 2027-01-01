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


def lock_setup(ctx):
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
    return seen


def hide(p):
    p.evaluate("""()=>{
        Object.defineProperty(document,'hidden',{value:true,configurable:true});
        document.dispatchEvent(new Event('visibilitychange'));
    }""")


def lock_controls(ctx):
    seen=lock_setup(ctx)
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


def locked_return(ctx, late=False):
    """At the album wrap, let the lock screen pause the new first chapter."""
    seen=lock_setup(ctx)
    p=page(ctx,RU+'#track=tides')
    p.tap('#listen-start')
    started(p)
    until(p,f'{MEDIA}.currentTime>314.3')
    assert queue(p)['index']==4
    p.evaluate("""late=>{
        const el=window.player=document.getElementById('orbita-media');
        // A seek followed by play() on an ended file can leave Safari
        // reporting playing with a full buffer and a frozen media clock.
        // Track explicit seeks independently of the decoder's own rewind.
        const time=Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype,'currentTime');
        window.rewinds=0;
        Object.defineProperty(el,'currentTime',{configurable:true,get:time.get,set(value){
            if(this.ended)rewinds++;
            time.set.call(this,value);
        }});
        if(!late)return;
        // The media clock is already ticking but the play promise can
        // still be outstanding when the OS asks the app to pause.
        const begin=el.play.bind(el);
        el.play=()=>{
            delete el.play;
            return begin().then(()=>new Promise(done=>window.deliver=done));
        };
    }""",late)
    if not late:p.tap('#repeat')
    hide(p)
    if not late:
        # A repeat of the last chapter must restart at its own offset,
        # even though Safari must rewind the whole asset first.
        near_end(p,.6)
        until(p,'player.currentTime>314.5 && player.currentTime<320 && !player.paused')
        assert queue(p)['index']==4 and queue(p)['repeat']
        assert p.evaluate('rewinds===0'), 'Play before seeking to the chapter offset'
        p.evaluate("document.getElementById('repeat').click()")
    near_end(p,.6)
    until(p,'navigator.mediaSession.metadata.title==="Ночная линия"')
    until(p,'player.currentTime>.4 && player.currentTime<5 && !player.paused')
    assert p.evaluate('rewinds===0'), 'Do not race the native rewind at end of file'
    if late: until(p,'!!window.deliver')
    stopped=p.evaluate("""()=>{
        actions.pause();
        return [player.currentTime,chapter.position];
    }""")
    if late: p.evaluate('deliver()')
    playback(p,False)
    saved=queue(p)
    rate=p.evaluate("OrbitaRadio.find('transit').score.bpm/60")
    assert saved['paused'] and saved['index']==0,saved
    assert abs(saved['position']/rate-stopped[0])<.04,(saved,stopped)
    assert abs(stopped[1]-stopped[0])<.04,stopped
    p.evaluate('actions.play()')
    started(p)
    until(p,'!player.seeking && navigator.mediaSession.playbackState==="playing"')
    assert p.evaluate("t=>player.currentTime>=t-.04 && player.currentTime<t+2",stopped[0])
    assert p.evaluate(f"document.hidden && player==={MEDIA} && player.currentSrc.endsWith('night.m4a')")
    assert set(seen)=={'night.m4a'}
    print('Lock screen retained the first chapter position at album wrap, late play =',late,stopped,flush=True)


def late_tail(ctx):
    """A resume near the very end can finish before play() resolves."""
    seen=lock_setup(ctx)
    p=page(ctx,RU+'#track=tides')
    p.tap('#listen-start')
    started(p)
    hide(p)
    for stop in (False,True):
        until(p,f'{MEDIA}.currentTime>314.3 && !{MEDIA}.paused')
        p.evaluate("""()=>{
            const el=window.player=document.getElementById('orbita-media');
            actions.pause();
            actions.seekto({seekTime:chapter.duration-.55});
            window.deliver=null;
            const play=el.play.bind(el);
            el.play=()=>{
                delete el.play;
                return play().then(()=>new Promise(done=>window.deliver=done));
            };
            actions.play();
        }""")
        until(p,'!!window.deliver && player.ended')
        if stop:p.evaluate('actions.pause()')
        p.evaluate('deliver()')
        until(p,'navigator.mediaSession.metadata.title==="Ночная линия"')
        assert queue(p)['index']==0 and queue(p)['paused']==stop,queue(p)
        if stop:
            playback(p,False)
            assert p.evaluate('player.paused && chapter.position===0')
            p.evaluate('actions.play()')
        until(p,'player.currentTime>.2 && player.currentTime<5 && !player.paused')
        if not stop:p.evaluate('actions.previoustrack()')
    assert set(seen)=={'night.m4a'}
    print('End during a delayed resume advanced once and respected a system pause')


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


def hidden_boundary(ctx):
    lock_setup(ctx)
    p=page(ctx,RU+'?auto=off#night')
    p.tap('#listen-start')
    started(p)
    hide(p)
    # The audio clock runs between timeupdate events. Deliver a system
    # pause in that gap, with the actual decoder already in chapter two.
    p.evaluate("""()=>{
        const el=document.getElementById('orbita-media'),play=el.play.bind(el);
        window.player=el;window.restarts=0;
        el.play=()=>{restarts++;return play();};
        window.hold=e=>e.stopImmediatePropagation();
        el.addEventListener('timeupdate',hold,true);
        window.edge=chapter.duration;
        actions.seekto({seekTime:edge-.35});
    }""")
    until(p,'player.currentTime>edge+.08')
    position=p.evaluate("""()=>{
        actions.pause();
        player.removeEventListener('timeupdate',hold,true);
        return player.currentTime-edge;
    }""")
    playback(p,False)
    saved=queue(p)
    assert saved['paused'] and saved['index']==1 and saved['position']>0,saved
    rate=p.evaluate("OrbitaRadio.find('citrus').score.bpm/60")
    assert abs(saved['position']/rate-position)<.03,saved
    assert p.evaluate("""t=>restarts===0 && player.paused &&
        navigator.mediaSession.metadata.title==='Сицилийский дворик' &&
        Math.abs(chapter.position-t)<.03""",position)

    # Replay the seam without any network. The next chapter is already
    # buffered on the same decoder, so do not swap to a local recording.
    p.evaluate("()=>{actions.previoustrack();actions.play();}")
    until(p,'player.currentTime<5 && !player.paused && navigator.mediaSession.playbackState==="playing"')
    p.evaluate('actions.seekto({seekTime:edge-6})')
    until(p,'player.buffered.length && player.buffered.end(player.buffered.length-1)>edge+3')
    ctx.set_offline(True)
    p.evaluate("()=>{window.restarts=0;actions.seekto({seekTime:edge-.35});}")
    until(p,'navigator.mediaSession.metadata.title==="Сицилийский дворик"')
    until(p,'player.currentTime>edge+.25 && navigator.mediaSession.playbackState==="playing"')
    assert p.evaluate(f'''document.hidden && !navigator.onLine && restarts===0 && player==={MEDIA}
        && !player.paused && player.currentSrc.endsWith("night.m4a")''')
    assert queue(p)['index']==1 and not queue(p)['paused']
    print('System pause before timeupdate saved the new chapter. Buffered playback continued offline.')


def lost_album(ctx):
    # The next chapter belongs to a different file. A reachable interface
    # doesn't guarantee a connection to the server hosting that album.
    lock_setup(ctx)
    failed=[]
    def disconnect(route):
        failed.append(route.request.url)
        route.abort('connectionclosed')
    ctx.route('**/windows.m4a',disconnect)
    p=page(ctx,RU+'?auto=off#mix=transit,windows')
    p.tap('#listen-start')
    started(p)
    assert p.evaluate(f'{MEDIA}.currentSrc.endsWith("night.m4a")')
    hide(p)
    p.evaluate('actions.seekto({seekTime:chapter.duration-.35})')
    until(p,'navigator.mediaSession.metadata.title==="Синие окна"')
    until(p,f'{MEDIA}.currentSrc.startsWith("blob:")')
    started(p)
    assert failed and queue(p)['index']==1 and not queue(p)['paused']
    assert p.evaluate('document.hidden && navigator.onLine && navigator.mediaSession.playbackState==="playing"')
    ctx.set_offline(True)
    p.evaluate('actions.pause()')
    playback(p,False)
    assert queue(p)['paused']
    url,at=p.evaluate(f'[{MEDIA}.currentSrc,{MEDIA}.currentTime]')
    p.evaluate('actions.play()')
    until(p,f'{MEDIA}.currentTime>{at+.2}')
    started(p)
    assert p.evaluate(f'url=>document.hidden && !navigator.onLine && {MEDIA}.currentSrc===url',url)
    assert queue(p)['index']==1 and not queue(p)['paused']
    print('Hidden album change recovered locally and resumed offline on the same player')


def network(ctx,initial,hidden=False):
    if hidden:lock_setup(ctx)
    else:files(ctx)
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
    p=page(ctx,RU+'#night',not hidden)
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
            if hidden:hide(p)
            for index in (1,2):
                if hidden:p.evaluate('actions.seekto({seekTime:chapter.duration-.35})')
                else:near_end(p)
                until(p,'JSON.parse(localStorage.getItem("orbita.v1.queue")).index==='+str(index))
            position=float(p.get_attribute('#seek','max'))-15
            if hidden:p.evaluate('t=>actions.seekto({seekTime:t})',position)
            else:seek(p,position)
            until(p,f'{MEDIA}.readyState<3 && !{MEDIA}.paused')
        deadline=monotonic()+15
        while not p.evaluate(f'{MEDIA}.currentSrc.startsWith("blob:")'):
            assert monotonic()<deadline, 'Stuck native audio after an unanswered range'
            p.wait_for_timeout(80)
        started(p)
        assert pending
        if hidden:
            assert p.evaluate('document.hidden && !OrbitaAudio.supported && navigator.mediaSession.playbackState==="playing"')
            assert p.evaluate('navigator.mediaSession.metadata.title==="Магнитный след"')
            assert not queue(p)['paused']
        else:
            assert p.evaluate('webaudio')==0
        assert queue(p)['index']==(0 if initial else 2)
        assert abs(p.evaluate(f'{MEDIA}.currentTime')-position)<2
    finally:
        for route in pending:
            route.abort()
    print('Local WAV recovered the same position after a stalled', 'start' if initial else 'hidden seek' if hidden else 'seek')


def radio_bridge(ctx):
    """Keep the camera moving during the handoff but never draw a hidden tab."""
    lock_setup(ctx)
    ctx.add_init_script("""(() => {
        const play=HTMLMediaElement.prototype.play;
        let calls=0;
        HTMLMediaElement.prototype.play=function(...args) {
            if (++calls !== 2) return play.apply(this,args);
            return new Promise((ok,fail)=>{
                window.deliver=()=>play.apply(this,args).then(ok,fail);
            });
        };
    })()""")
    p=page(ctx,LOCAL+'?scene=rise&auto=off#radio')
    p.tap('#listen-start')
    started(p)
    p.evaluate("""()=>{
        window.tour=[];
        const draw=OrbitaScene.prototype.draw;
        OrbitaScene.prototype.draw=function(...args){
            const r=draw.apply(this,args);
            if(!this.loading&&!this.fade&&this.elapsed>0)window.cameraReady=true;
            if(window.deliver)tour.push([this.elapsed, args[0]]);
            return r;
        };
    }""")
    # Cold Observatory builds its foreground in a worker. While it loads
    # the outgoing shot is drawn by blend(), not the renderer under test.
    until(p,'window.cameraReady')
    near_end(p)
    until(p,'!!window.deliver')
    p.wait_for_timeout(450)
    frames=p.evaluate('tour')
    assert len(frames)>=3 and frames[-1][0]>frames[0][0]+.05, frames[:3]
    assert all(beat==0 for _,beat in frames), frames[-3:]
    hide(p)
    stop=p.evaluate('tour.length')
    p.evaluate('deliver()')
    started(p)
    assert p.evaluate('tour.length')==stop
    assert queue(p)['index']==1 and not queue(p)['paused']
    p.evaluate('actions.pause()')
    playback(p,False)
    print('Camera moved between radio tracks with the next downbeat held. No hidden frames.')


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
                    lambda c:network(c,True),lambda c:network(c,False),hidden_boundary,lost_album,
                    locked_return,lambda c:locked_return(c,True),late_tail,
                    lambda c:network(c,False,hidden=True),radio_bridge,radio_editor):
            with browser.new_context(offline=run in (radio_bridge,radio_editor),user_agent=IPHONE,
                    has_touch=True,is_mobile=True,viewport=dict(width=390,height=844)) as ctx:
                # The local test host is fulfilled from disk by files(ctx).
                ctx.route(re.compile('^https?://'),lambda route:route.abort())
                run(ctx)
            assert not ERRORS,ERRORS
