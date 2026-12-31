"""End-to-end tests for the distributed file, offline, using Python Playwright."""
from pathlib import Path
from tempfile import TemporaryDirectory
import array
import json
import math
import wave
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
# Exercise the instrument from its direct studio link. tests/listening.py
# starts from the root URL and covers the default album and queue instead.
ENTRY = (ROOT / 'index.html').as_uri()+'#studio'
ERRORS = []
NETWORK = []


def open_test(ctx, address=ENTRY):
    page = ctx.new_page()
    page.set_default_timeout(7000)
    page.on('pageerror', lambda e: ERRORS.append(str(e)))
    page.on('console', lambda m: ERRORS.append(m.text[:256]) if m.type == 'error' else None)
    page.on('request', lambda r: NETWORK.append(r.url) if r.url.startswith(('http:', 'https:')) else None)
    page.goto(address)
    page.evaluate('document.fonts.ready')
    expect(page.locator('#bodies button').last).to_be_visible()
    expect(page.locator('#bodies button').last).to_have_css('position','absolute')
    return page


def state(page):
    return page.evaluate('JSON.parse(localStorage.getItem("orbita.v1.draft"))')


def check_view(page):
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    assert page.evaluate('document.fonts.check("16px Manrope") && document.fonts.check("32px Prata")')
    assert page.evaluate('document.querySelector("#sky").width >= innerWidth - 1')
    for key in ['play', 'bpm', 'key', 'volume', 'help', 'library', 'add', 'focus', 'space']:
        box = page.locator('#'+key).bounding_box()
        assert box and box['x'] >= -1 and box['x']+box['width'] <= page.viewport_size['width']+1, (key, box)
    assert page.evaluate('''() => {
        const rect = document.getElementById('field').getBoundingClientRect();
        return Array.from(document.querySelectorAll('#bodies button')).every(el=>{
          const r=el.getBoundingClientRect();
          return r.width>=40 && r.left+r.width/2>0 && r.right-r.width/2<innerWidth &&
            r.top+r.height/2>rect.top && r.bottom-r.height/2<rect.bottom;
        });
    }''')


def export(page, kind, folder, message=''):
    page.click('#export')
    page.click('[data-type="'+kind+'"]')
    if kind=='html':
        page.fill('#message', message)
    elif kind!='json':
        page.click('[data-seconds="15"]')
    with page.expect_download(timeout=20000) as download:
        page.click('#download')
    file = folder / ('roundtrip.'+kind)
    download.value.save_as(file)
    assert file.stat().st_size>100
    expect(page.locator('#dialog')).not_to_be_visible()
    return file


def file_checks(ctx, page, folder):
    original=state(page)['score']
    saved=export(page,'json',folder)
    assert json.loads(saved.read_text()) == dict(orbita=1, score=original)
    midi=export(page,'mid',folder).read_bytes()
    assert midi.startswith(b'MThd') and midi.count(b'MTrk')==len(original['planets'])+1
    page.click('#mute')
    audio=export(page,'wav',folder)
    with wave.open(str(audio)) as w:
        assert (w.getframerate(), w.getsampwidth(), w.getnchannels(), w.getnframes()) == (44100,2,2,661500)
        pcm = array.array('h', w.readframes(w.getnframes()))
        assert 1000<max(map(abs, pcm))<32000 and pcm[-1]==pcm[-2]==0
        assert pcm[::2]!=pcm[1::2]
    page.click('#mute')
    greeting='Слушай <небо> & звёзды.\nЛюбая надпись, даже </script> — текст.'
    card=export(page,'html',folder,greeting)
    assert 'Личная система' not in card.read_text()
    other=open_test(ctx,card.as_uri())
    assert other.text_content('#message')==greeting
    other.click('#listen-card')
    expect(other.locator('#play-label')).to_have_text('Пауза')
    other.keyboard.press('Space')
    expect(other.locator('#play-label')).not_to_have_text('Пауза')
    other.close()
    page.click('#next')
    page.click('#library')
    page.set_input_files('#open-file',card)
    expect(page.locator('#dialog')).not_to_be_visible()
    assert state(page)['score']==original
    page.click('#shuffle')
    page.click('#library')
    page.set_input_files('#open-file',dict(name='test.json',mimeType='application/json',buffer=b'{"orbita":1,"score":{"planets":[]}}'))
    expect(page.locator('#import-error')).to_be_visible()
    page.set_input_files('#open-file',saved)
    expect(page.locator('#dialog')).not_to_be_visible()
    assert state(page)['score']==original
    print('WAV, MIDI, JSON, private postcard, invalid/valid import passed')


def canvas_edits(page):
    """Use physical pointer events, not calls to the editor's JS actions."""
    el=page.locator('button[data-planet="5"]')
    box=el.bounding_box()
    field=page.locator('#field').bounding_box()
    x=box['x']+box['width']/2
    y=box['y']+box['height']/2
    start=state(page)['score']
    # Read the displayed orbit once, on the real pointer hit. The camera
    # holds its projection during a drag, and playback is paused here.
    page.evaluate("""() => {
        const sky=OrbitaSky.prototype, hit=sky.hit;
        sky.hit=function(...args) {
            const target=hit.apply(this,args);
            if (target?.body && target.id===5) {
                const {x,y,rx,ry,slope,k}=this.orbits.find(o=>o.id===5);
                window.outerOrbit={x,y,rx,ry,slope,k};
                sky.hit=hit;
            }
            return target;
        };
    }""")
    page.mouse.move(x,y)
    page.mouse.down()
    orbit=page.evaluate('window.outerOrbit')
    planet=start['planets'][5]
    def point(step):
        angle=math.tau*step/planet['period']
        u,v=math.cos(angle),math.sin(angle)
        depth=1-orbit['k']*v
        return (field['x']+orbit['x']+orbit['rx']*u/depth,
                field['y']+orbit['y']+(orbit['ry']*v-orbit['slope']*u)/depth)
    # Drag along half a turn. 18 beats plus half of 32 wraps to 2.
    assert math.dist((x,y),point(planet['offset']))<1
    for i in range(1,17):
        page.mouse.move(*point(planet['offset']+i))
    page.mouse.up()
    moved=state(page)['score']
    assert moved['planets'][5]['offset']==2
    assert moved['planets'][:5]==start['planets'][:5]
    page.click('#undo')
    assert state(page)['score']==start
    # Toggle the empty 25th subdivision of the same projected orbit.
    page.mouse.click(*point(24))
    assert 24 in state(page)['score']['planets'][5]['hits']
    page.mouse.click(*point(24))
    assert state(page)['score']==start
    print('Drag, grouped undo and editing a note directly on its orbit passed')


def desktop(browser, folder):
    ctx=browser.new_context(viewport=dict(width=1366,height=768),offline=True)
    p=open_test(ctx)
    first=state(p)['score']
    assert first['name']=='Кассиопея'
    check_view(p)
    canvas_edits(p)
    p.click('#next')
    p.keyboard.press('Space')
    expect(p.locator('#play')).to_have_attribute('aria-label','Пауза')
    expect(p.locator('#clock')).to_have_text('00:01')
    expect(p.locator('h1')).to_have_text('Лунный сад')
    p.keyboard.press('Space')
    expect(p.locator('#play')).to_have_attribute('aria-label','Играть')
    p.click('#reset')
    expect(p.locator('#clock')).to_have_text('00:00')
    p.click('#prev')
    p.click('#focus')
    p.keyboard.press('Space')
    expect(p.locator('#compact-play')).to_have_attribute('aria-label','Пауза')
    p.keyboard.press('Space')
    p.keyboard.press('Escape')
    p.click('#reset')
    p.click('#add')
    p.keyboard.press('Space')
    expect(p.locator('#play')).to_have_attribute('aria-label','Пауза')
    p.keyboard.press('Space')
    assert len(state(p)['score']['planets'])==7
    p.click('#add')
    expect(p.locator('#add')).to_be_disabled()
    p.click('#remove')
    p.click('#undo')
    assert len(state(p)['score']['planets'])==8
    p.click('#redo')
    p.click('#prev')
    p.click('#next')
    assert state(p)['score']==first
    p.click('button[data-planet="4"]')
    p.select_option('#period','12')
    expect(p.locator('#steps button')).to_have_count(12)
    p.click('#steps button:first-child')
    p.select_option('#voice','2')
    p.click('#pitch-up')
    p.click('#silence')
    ring=state(p)['score']['planets'][4]
    assert ring['voice']==2 and ring['degree']==1 and ring['muted'] and ring['period']==12
    p.click('#silence')
    p.keyboard.press('Shift+ArrowLeft')
    assert state(p)['score']['planets'][4]['offset']!=ring['offset']
    p.click('#close-editor')
    p.click('#key')
    p.click('#roots button:nth-child(5)')
    p.click('#scales button:nth-child(2)')
    p.keyboard.press('Escape')
    expect(p.locator('#key-value')).to_have_text('Ми мажор')
    p.locator('#bpm').focus()
    p.keyboard.press('ArrowRight')
    assert state(p)['score']['bpm']==73
    p.click('#names')
    expect(p.locator('#names')).to_have_attribute('aria-pressed','false')
    p.click('#names')
    p.click('#save')
    p.fill('#save-name','Личная\tсистема')
    p.click('#commit')
    expect(p.locator('#title')).to_have_text('Личная система')
    p.reload()
    p.click('#library')
    expect(p.locator('#list b')).to_have_text('Личная система')
    p.click('#originals')
    p.click('#list .entry:first-child button')
    assert state(p)['score']==first
    print('Transport, focus, Space, editing, hotkeys, undo, autosave and library passed')
    file_checks(ctx,p,folder)
    p.click('#library')
    p.click('#list button.square')
    p.click('#cancel')
    p.click('#list button.square')
    p.click('#delete')
    expect(p.locator('#list .entry')).to_have_count(0)
    p.click('#dismiss')
    p.click('#help')
    p.keyboard.press('Escape')
    p.click('#shuffle')
    assert state(p)['origin']=='generated'
    p.keyboard.press('Control+z')
    assert state(p)['score']==first
    p.close()
    ctx.close()


def previous_version(browser):
    """Upgrade actual archived storage in an isolated profile, as if replacing index.html."""
    ctx=browser.new_context(viewport=dict(width=1280,height=800),offline=True)
    old=open_test(ctx,(ROOT/'releases/orbita-1.0.html').as_uri())
    old.click('#next')
    old.click('#save')
    old.fill('#save-name','Из первого выпуска')
    old.click('#commit')
    expect(old.locator('#title')).to_have_text('Из первого выпуска')
    original=state(old)['score']
    prefs=old.evaluate("""() => Object.fromEntries(
        Object.entries(localStorage).filter(([k])=>k.startsWith('orbita.v1.')))""")
    ctx.close()

    ctx=browser.new_context(viewport=dict(width=1280,height=800),offline=True)
    ctx.add_init_script(script="""if(location.protocol==='file:' && !localStorage.length) {
        for(const [k,v] of Object.entries("""+json.dumps(prefs)+""")) localStorage.setItem(k,v)
    }""")
    p=open_test(ctx)
    assert state(p)['score']==original
    p.click('#next')
    p.click('#library')
    expect(p.locator('#list b')).to_have_text('Из первого выпуска')
    p.click('#list .entry button:first-child')
    assert state(p)['score']==original
    p.click('#library')
    p.set_input_files('#open-file', ROOT/'examples/first-light.html')
    expect(p.locator('#title')).to_have_text('Первый свет')
    assert state(p)['score']==json.loads((ROOT/'examples/first-light.json').read_text())['score']
    ctx.close()
    print('Original 1.0 draft, saved collection and postcard imported intact')


def blocked_storage(browser, folder):
    ctx=browser.new_context(viewport=dict(width=1280,height=800),offline=True)
    ctx.add_init_script("""Object.defineProperty(window,'localStorage',{configurable:true,
        get(){throw new DOMException('storage blocked','SecurityError')}})""")
    p=open_test(ctx)
    p.keyboard.press('p')
    p.keyboard.press('1')
    p.keyboard.press('3')
    expect(p.locator('#loop-count')).to_have_text('2 ноты')
    p.click('#save')
    p.fill('#save-name','Без хранилища')
    p.click('#commit')
    expect(p.locator('#save-message.error')).to_contain_text('Скачайте её через «Экспорт» в формате JSON')
    p.click('#dismiss')
    folder.mkdir()
    saved=export(p,'json',folder)
    assert json.loads(saved.read_text())['score']['loop']['notes']==[{'id':0,'beat':0},{'id':2,'beat':.25}]
    p.keyboard.press('Space')
    expect(p.locator('#play')).to_have_attribute('aria-label','Пауза')
    ctx.close()
    print('Keys, playback, save warning and JSON recovery with blocked storage passed')


def long_take(browser, folder):
    ctx=browser.new_context(viewport=dict(width=1200,height=800),offline=True)
    p=open_test(ctx)
    for key,voice in [('1','3'),('2','4')]:
        p.keyboard.press('Shift+Digit'+key)
        p.select_option('#voice',voice)
        p.keyboard.press('Escape')
    p.keyboard.press('l')
    p.select_option('#loop-length','96')
    roll=p.locator('#piano-roll')
    roll.press('End')
    roll.press('Enter')
    roll.press('BracketLeft')
    note=dict(id=0,beat=95.75,strength=90)
    assert state(p)['score']['loop']['notes']==[note]
    p.click('#solo')
    card=export(p,'html',folder)
    other=open_test(ctx,card.as_uri())
    assert other.evaluate('JSON.parse(document.getElementById("letter").textContent).score.loop.notes')==[note]
    other.close()
    p.click('#export')
    p.click('#whole-part')
    expect(p.locator('#whole-part')).to_contain_text('80 с')
    p.click('[data-type="mid"]')
    expect(p.locator('#whole-part')).to_have_attribute('aria-pressed','true')
    with p.expect_download(timeout=10000) as download:
        p.click('#download')
    path=folder/'whole.mid'
    download.value.save_as(path)
    assert path.read_bytes().startswith(b'MThd')
    ctx.close()
    print('Cello, marimba, 96 beats, note dynamics and last-beat postcard/MIDI passed')


def mobile(browser):
    ctx=browser.new_context(viewport=dict(width=390,height=844),offline=True,has_touch=True,is_mobile=True,reduced_motion='reduce')
    p=open_test(ctx)
    check_view(p)
    p.tap('button[data-planet="4"]')
    expect(p.locator('#editor')).to_be_visible()
    p.tap('#steps button:nth-child(5)')
    p.tap('#close-editor')
    p.tap('#play')
    expect(p.locator('#play')).to_have_attribute('aria-label','Пауза')
    p.tap('#play')
    p.tap('#reset')
    for w,h in [(320,568),(375,667),(667,375),(844,390),(600,900),(720,1024),(768,1024),(980,640),(1280,720),(1920,1080)]:
        p.set_viewport_size(dict(width=w,height=h))
        p.evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))')
        check_view(p)
        if w==320:
            name='З'*36
            p.tap('#save')
            p.fill('#save-name',name)
            p.tap('#commit')
            p.tap('#save')
            expect(p.locator('#commit')).to_have_text('Заменить систему')
            assert p.evaluate('document.querySelector("#dialog").scrollWidth<=document.querySelector("#dialog").clientWidth')
            p.tap('#dismiss')
            p.tap('#library')
            expect(p.locator('#list b')).to_have_text(name)
            assert p.evaluate('document.querySelector("#dialog").scrollWidth<=document.querySelector("#dialog").clientWidth')
            p.tap('#dismiss')
            p.tap('#next')
    ctx.close()
    print('Touch, reduced motion, narrow titles and responsive layouts passed')


if __name__ == '__main__':
    with TemporaryDirectory() as temp, sync_playwright() as pw:
        browser=pw.chromium.launch(args=['--mute-audio'])
        print('Chromium',browser.version)
        desktop(browser,Path(temp))
        mobile(browser)
        previous_version(browser)
        blocked_storage(browser,Path(temp)/'blocked')
        long_take(browser,Path(temp))
        browser.close()
        assert not ERRORS, ERRORS
        assert not NETWORK, NETWORK
        print('No JS errors or external requests')
