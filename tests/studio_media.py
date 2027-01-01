"""Offline studio, recorder and postcard with no Web Audio graph."""
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright,expect
from browser import ERRORS,state
from listening import playback,queue
from media import LOCAL,MEDIA,page,started
from player_edges import lock_setup,hide
from touch_audio import IPHONE,until


def studio(ctx,folder):
    lock_setup(ctx)
    ctx.add_init_script("""(() => {
        window.urls=new Map();
        const make=URL.createObjectURL, revoke=URL.revokeObjectURL;
        URL.createObjectURL=body=>{
            const url=make(body);
            if(body.type==='audio/wav')urls.set(url,body);
            return url;
        };
        URL.revokeObjectURL=url=>{urls.delete(url);revoke(url);};
    })()""")
    p=page(ctx,LOCAL+'#studio')
    p.tap('#play')
    started(p)
    playback(p,True)
    assert p.evaluate('!OrbitaAudio.supported && !navigator.onLine')
    p.evaluate(f'window.bed={MEDIA};window.first=bed.currentSrc')
    until(p,'bed.currentTime>.25')
    p.keyboard.press('b')
    until(p,'bed.currentSrc!==first && bed.currentTime>.2 && !bed.paused')
    expect(p.locator('#metro')).to_have_attribute('aria-pressed','true')
    assert p.evaluate('urls.has(bed.currentSrc) && !urls.has(first)')
    p.keyboard.press('b')
    started(p)
    playback(p,True)

    # A fresh segment has a new file clock. The studio beat and counter
    # continue from the old one, including a system pause at the boundary.
    p.evaluate('window.lap=bed.duration; window.file=bed.currentSrc;bed.currentTime=lap-.35')
    until(p,'bed.currentSrc!==file && bed.currentTime>.2 && !bed.paused')
    until(p,"document.querySelector('#clock').textContent.split(':').reduce((n,x)=>60*n+Number(x),0)>=Math.floor(lap)")
    hide(p)
    p.evaluate('actions.pause()')
    playback(p,False)
    p.evaluate('actions.play()')
    started(p)
    assert p.evaluate('!bed.paused && bed.currentTime<5 && document.hidden')
    p.evaluate("()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))}")
    p.tap('#reset')
    until(p,'!bed.paused&&bed.currentTime<3&&document.querySelector("#clock").textContent==="00:00"')
    p.tap('#play')
    playback(p,False)

    # A press of Record is also a request to start a media file. The
    # record button must remain armed while that request is pending.
    p.tap('#record')
    started(p)
    expect(p.locator('#record')).to_have_attribute('aria-pressed','true')
    p.tap('#pads .pad[data-index="2"]')
    until(p,'urls.size===2')
    assert len(state(p)['score']['loop']['notes'])==1
    p.evaluate('window.backing=bed.currentSrc')
    p.tap('#record')
    until(p,'bed.currentSrc!==backing && !bed.paused && bed.currentTime>.05')
    expect(p.locator('#record')).to_have_attribute('aria-pressed','false')
    p.evaluate('window.backing=bed.currentSrc')
    p.tap('#record')
    p.tap('#pads .pad[data-index="3"]')
    p.keyboard.press('Escape')
    until(p,'bed.currentSrc!==backing && !bed.paused && bed.currentTime>.05')
    expect(p.locator('#record')).to_have_attribute('aria-pressed','false')
    assert len(state(p)['score']['loop']['notes'])==2
    p.tap('#solo')
    started(p)
    playback(p,True)
    expect(p.locator('#solo')).to_have_attribute('aria-pressed','true')
    p.tap('#play')
    playback(p,False)
    assert p.evaluate(f'bed==={MEDIA} && bed.paused')
    expect(p.locator('#sound-recovery')).to_be_hidden()
    print('Media studio, metronome, multi-file clock, system pause, reset and recording passed')

    # Use a literal saved card with a real CSP, not the editor in a frame.
    card=folder/'private.html'
    text=p.evaluate("""()=>OrbitaCard(JSON.parse(localStorage.getItem('orbita.v1.draft')).score,
        'Только выбранная пьеса','constellation',{scene:'ocean'}).text()""")
    card.write_text(text,encoding='utf-8')
    p.close()
    c=page(ctx,card.as_uri())
    assert c.evaluate("!OrbitaAudio.supported && !window.OrbitaRadio && !window.OrbitaListening")
    c.tap('#listen-card')
    until(c,f'{MEDIA} && !{MEDIA}.paused && {MEDIA}.currentTime>.08')
    c.tap('#pads .pad[data-index="2"]')
    until(c,'urls.size===2')
    until(c,'urls.size===1')
    assert c.evaluate(f'!{MEDIA}.paused && {MEDIA}.currentTime>1')
    c.tap('#listen-card')
    until(c,f'{MEDIA}.paused')
    print('Self-contained postcard, single note over a playing score and pause passed')
    c.close()


def instruments(ctx):
    p=page(ctx,LOCAL+'?auto=off#radio')
    p.tap('#listen-start')
    started(p)
    playback(p,True)
    p.evaluate(f'window.bed={MEDIA};window.source=bed.currentSrc;window.original=urls.get(source);bed.currentTime=9')
    p.tap('#instruments')
    started(p)
    expect(p.locator('#sound-play')).to_have_attribute('aria-label','Пауза')
    assert p.evaluate('bed.currentSrc===source')
    p.evaluate('bed.currentTime=bed.duration-.15')
    until(p,'bed.currentTime<2 && !bed.paused')
    assert queue(p)['index']==0 and p.evaluate('bed.currentSrc===source')
    p.evaluate('bed.currentTime=9')
    p.keyboard.press('Escape')
    expect(p.locator('#dialog')).to_be_hidden()
    playback(p,True)
    assert p.evaluate('bed.currentTime>=8.9')
    p.tap('#instruments')
    p.tap('#sound-set-7')
    started(p)
    for i,selector in enumerate(['#sound-compare','#sound-compare','#sound-apply']):
        p.tap(selector)
        started(p)
        playback(p,True)
        if i==0:assert p.evaluate('urls.get(bed.currentSrc)===original')
    assert state(p)['dirty'] and p.evaluate(f'bed==={MEDIA} && bed.currentTime>=8.9')
    p.tap('#play')
    playback(p,False)
    p.tap('#instruments')
    p.tap('#sound-set-0')
    p.keyboard.press('Escape')
    playback(p,False)
    assert p.evaluate('bed.paused')
    print('Instrument swaps, comparison and leaving the panel preserved the intended playback state')


def cold_recording(ctx):
    lock_setup(ctx)
    ctx.add_init_script("""(() => {
        const play=HTMLMediaElement.prototype.play;
        HTMLMediaElement.prototype.play=function(...args){
            if(this.id!=='orbita-media'||window.ready)return play.apply(this,args);
            return new Promise((ok,fail)=>{
                window.ready=()=>play.apply(this,args).then(ok,fail);
            });
        };
    })()""")
    p=page(ctx,LOCAL+'#studio')
    p.tap('#record')
    until(p,'!!window.ready')
    for key in ['2','3','2','2']:
        p.keyboard.press(key)
        p.wait_for_timeout(380)
    notes=state(p)['score']['loop']['notes']
    beats=[n['beat'] for n in notes]
    assert len(set(beats))==4,notes
    p.evaluate('ready()')
    started(p)
    assert p.evaluate(f'{MEDIA}.currentTime')>=1
    expect(p.locator('#record')).to_have_attribute('aria-pressed','true')
    p.tap('#record')
    started(p)
    p.tap('#play')
    playback(p,False)
    print('Four strikes during a delayed start kept four distinct beats',beats)


if __name__=='__main__':
    args=['--mute-audio','--autoplay-policy=user-gesture-required']
    with TemporaryDirectory() as folder,sync_playwright() as pw,pw.chromium.launch(args=args) as b:
        with b.new_context(offline=True,has_touch=True,is_mobile=True,user_agent=IPHONE,
                           viewport=dict(width=402,height=637)) as ctx:
            studio(ctx,Path(folder))
            instruments(ctx)
        with b.new_context(offline=True,has_touch=True,is_mobile=True,user_agent=IPHONE,
                           viewport=dict(width=402,height=637)) as ctx:
            cold_recording(ctx)
        assert not ERRORS,ERRORS
