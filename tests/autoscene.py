"""Verify musical camera cues, manual control, skips, preferences and motion limits."""
from playwright.sync_api import sync_playwright,expect
from browser import ROOT,open_test,state,ERRORS,NETWORK
from listening import playback,seek,queue
from worlds import scene,camera
from radio_transition import wait_until

LOCAL=(ROOT/'index.html').as_uri()
EN=(ROOT/'en'/'index.html').as_uri()
RADIO='r10009txt5a12l75492q5'


def cycle(page):
    return page.evaluate("JSON.parse(localStorage.getItem('orbita.v1.cycle'))")


def defaults(browser):
    with browser.new_context(offline=True,reduced_motion='no-preference') as ctx:
        p=open_test(ctx,LOCAL+'#night')
        for saved in [None,True,False]:
            if saved is not None:
                p.evaluate("""automatic=>{
                    localStorage.removeItem('orbita.v1.cycle');
                    localStorage.setItem('orbita.v1.camera',JSON.stringify({scene:'orbits',automatic}));
                }""",saved)
                p.reload()
            p.keyboard.press('c')
            expect(p.locator('#scene-auto')).to_be_checked()
            expect(p.locator('#scene-period')).to_have_value('music')
            p.keyboard.press('c')
        p.keyboard.press('c')
        p.select_option('#scene-period','track')
        p.reload()
        p.keyboard.press('c')
        expect(p.locator('#scene-period')).to_have_value('track')
        print('Fresh and legacy cameras use musical timing. Explicit changes persist.')


def at(page,seconds):
    wait_until(page,"t=>Number(document.getElementById('seek').value)>t",seconds)


def per_track(browser):
    with browser.new_context(offline=True,reduced_motion='no-preference') as ctx:
        p=ctx.new_page()
        p.on('pageerror',lambda e:ERRORS.append(str(e)))
        p.goto(LOCAL+'?scene=galaxy&auto=track#classic')
        playback(p,True)
        scene(p,'galaxy')
        p.evaluate("""()=>{
          const prepare=OrbitaScene.prototype.prepare;
          OrbitaScene.prototype.prepare=function(name){
            if(name==='planet'&&this.scene==='galaxy')window.ahead=true;
            return prepare.call(this,name);
          };
        }""")
        end=float(p.get_attribute('#seek','max'))
        seek(p,end-6)
        wait_until(p,'()=>window.ahead')
        scene(p,'galaxy')
        seek(p,end-.6)
        scene(p,'planet')
        assert cycle(p)=='track'
        print('One camera per song prepares the next world before the downbeat',flush=True)


def by_hand(b):
    with b.new_context(offline=True,viewport=dict(width=390,height=844),is_mobile=True,
                       has_touch=True,reduced_motion='no-preference') as ctx:
        p=open_test(ctx,LOCAL+'#night')
        playback(p,True)
        scene(p,'orbits')
        # Scrubbing across cues doesn't trigger a cut, nor does the last
        # second of an interrupted phrase after a seek.
        seek(p,45.9)
        at(p,47.3)
        scene(p,'orbits')
        seek(p,12)
        p.tap('#scenes')
        expect(p.locator('#scene-auto')).to_be_checked()
        expect(p.locator('#scene-period')).to_have_value('music')
        at(p,15.95)
        p.tap('#dismiss')
        scene(p,'orbits')
        seek(p,12)
        at(p,16.3)
        scene(p,'galaxy')
        assert camera(p) is None
        # A manual selection wins through the next near cut. Turning auto
        # off pins the exact selection across a reload and the next track.
        seek(p,27)
        p.tap('#scenes')
        p.tap('#scene-aurora')
        at(p,31.7)
        scene(p,'aurora')
        p.tap('#scenes')
        p.uncheck('#scene-auto')
        expect(p.locator('#scene-period')).to_be_disabled()
        p.tap('#dismiss')
        seek(p,43)
        at(p,47.5)
        scene(p,'aurora')
        p.tap('#play')
        p.reload()
        playback(p,False)
        p.tap('#next')
        scene(p,'aurora')
        assert camera(p)['automatic'] is False
        assert cycle(p)=='music' and state(p) is None
        print('Manual override, paused and persistent scene lock, seeking and gallery passed',flush=True)


def radio(b):
    with b.new_context(offline=True,viewport=dict(width=1050,height=740),reduced_motion='no-preference') as ctx:
        p=ctx.new_page()
        p.on('pageerror',lambda e:ERRORS.append(str(e)))
        p.goto(EN+'?scene=galaxy&auto=quick#track='+RADIO)
        expect(p.locator('#play')).to_have_attribute('aria-label','Pause')
        scene(p,'galaxy')
        assert cycle(p)=='quick' and camera(p)['automatic'] is True
        assert 'scene=' not in p.url and 'auto=' not in p.url
        cues=p.evaluate("""id=>{
            const t=OrbitaRadio.find(id);
            return OrbitaDirector.arrange(t,'quick').map(b=>b*60/t.score.bpm);
        }""",RADIO)
        assert len(cues)>2
        seek(p,cues[0]-3.6)
        p.mouse.move(450,340)
        p.mouse.down()
        p.mouse.move(520,329,steps=6)
        at(p,cues[0]+.4)
        scene(p,'galaxy')
        p.mouse.up()
        seek(p,cues[1]-3.6)
        at(p,cues[1]+.5)
        scene(p,'planet')
        assert queue(p)['source']=='wave'
        p.keyboard.press('c')
        p.select_option('#scene-period','slow')
        p.keyboard.press('c')
        assert cycle(p)=='slow'
        p.emulate_media(reduced_motion='reduce')
        p.keyboard.press('c')
        expect(p.locator('#scene-period')).to_be_disabled()
        expect(p.locator('#scene-auto')).not_to_be_checked()
        p.keyboard.press('c')
        seek(p,float(p.get_attribute('#seek','max'))-.9)
        wait_until(p,"JSON.parse(localStorage.getItem('orbita.v1.queue')).index===1")
        scene(p,'planet')
        p.emulate_media(reduced_motion='no-preference')
        p.keyboard.press('c')
        expect(p.locator('#scene-period')).to_have_value('slow')
        expect(p.locator('#scene-auto')).to_be_checked()
        p.keyboard.press('c')
        p.goto(EN+'?auto=off#night')
        assert not camera(p)['automatic']
        assert state(p) is None
        print('Radio gestures, automatic cue, deep links, reduced motion and preference recovery passed',flush=True)


if __name__=='__main__':
    args=['--mute-audio','--autoplay-policy=no-user-gesture-required']
    with sync_playwright() as pw,pw.chromium.launch(args=args) as b:
        defaults(b)
        per_track(b)
        radio(b)
        by_hand(b)
    assert not NETWORK and not ERRORS,(ERRORS,NETWORK)
