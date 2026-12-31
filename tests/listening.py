"""End-to-end album playback with and without a browser autoplay grant."""
import re
from playwright.sync_api import sync_playwright,expect
from browser import ROOT, open_test, state, ERRORS, NETWORK
URL=(ROOT/'index.html').as_uri()


def queue(page):
    return page.evaluate("JSON.parse(localStorage.getItem('orbita.v1.queue'))")


def title(page,text):
    expect(page.locator('#title')).to_have_text(text)


def seek(page,seconds,selector='#seek'):
    page.locator(selector).evaluate("""(el,value)=>{
        el.value=String(value);el.dispatchEvent(new Event('input',{bubbles:true}));
    }""",seconds)


def playback(p,playing):
    expect(p.locator('#play')).to_have_attribute('aria-label','Пауза' if playing else 'Играть')


def album(browser):
    ctx=browser.new_context(offline=True,viewport=dict(width=1280,height=800))
    p=open_test(ctx,URL)
    title(p,'Тихая вода')
    playback(p,True)
    expect(p.locator('#pads .pad')).to_have_count(8)
    expect(p.locator('#looper')).to_be_hidden()
    assert queue(p)['items']==['water','kite','balcony','beacon','polar','tram']
    assert state(p) is None
    p.keyboard.press('q')
    expect(p.locator('#q-items button')).to_have_count(6)
    expect(p.locator('#q-info')).to_contain_text('5:26')
    seek(p,53.01,'#q-seek')
    title(p,'Бумажный змей')
    expect(p.locator('#q-title')).to_have_text('Бумажный змей')
    assert queue(p)['index']==1
    playback(p,True)
    p.click('#q-repeat')
    seek(p,52.85,'#q-seek')
    expect(p.locator('#q-elapsed')).to_have_text(re.compile(r'^0:0[0-2]$'))
    title(p,'Бумажный змей')
    p.click('#q-repeat')
    p.keyboard.press('ArrowRight')
    title(p,'Балкон на Луну')
    p.click('#q-play')
    playback(p,False)
    p.select_option('#q-timer','10')
    expect(p.locator('#q-info')).to_contain_text('остановится')
    p.select_option('#q-timer','0')
    p.keyboard.press('q')
    expect(p.locator('#dialog')).to_be_hidden()
    p.click('#next')
    title(p,'Радиомаяк')
    playback(p,False)
    seek(p,12)
    expect(p.locator('#clock')).to_have_text('00:12')
    p.reload()
    title(p,'Радиомаяк')
    playback(p,False)
    expect(p.locator('#clock')).to_have_text('00:12')
    p.keyboard.press('Space')
    playback(p,True)
    p.keyboard.press('ArrowRight')
    title(p,'Полярная ночь')
    p.keyboard.press('ArrowRight')
    title(p,'Утренний трамвай')
    seek(p,57.25)
    title(p,'Тихая вода')
    p.keyboard.press('Space')
    playback(p,False)
    p.click('#sleeve')
    p.click('#q-edit')
    p.click('#q-down-0')
    assert queue(p)['index']==1
    assert queue(p)['items'][:2]==['kite','water']
    p.click('#q-remove-1')
    title(p,'Балкон на Луну')
    assert queue(p)['items']==['kite','balcony','beacon','polar','tram']
    p.click('#q-shuffle')
    title(p,'Балкон на Луну')
    assert queue(p)['index']==0
    p.click('#q-classic')
    expect(p.locator('#q-items .q-row')).to_have_count(8)
    title(p,'Кассиопея')
    p.click('#q-item-7')
    title(p,'После полуночи')
    playback(p,True)
    p.click('#q-album')
    title(p,'Тихая вода')
    p.click('#q-play')
    p.click('#dismiss')
    assert state(p) is None
    ctx.close()
    print('Autoplay, queue, seek, repeat, sleep timer, persistence, album wrap and reordering passed')


def work(browser):
    ctx=browser.new_context(offline=True,viewport=dict(width=1200,height=800))
    p=open_test(ctx,URL)
    playback(p,True)
    p.keyboard.press('Digit4')
    assert queue(p)['active'] and not state(p)
    seek(p,52.45)
    p.keyboard.press('t')
    expect(p.locator('#record')).to_have_attribute('aria-pressed','true')
    p.keyboard.press('Digit6')
    p.wait_for_timeout(1200)
    p.keyboard.press('t')
    p.keyboard.press('Space')
    title(p,'Тихая вода')
    playback(p,False)
    draft=state(p)
    assert not queue(p)['active'] and draft['dirty']
    assert len(draft['score']['loop']['notes'])==p.evaluate('OrbitaAlbum.tracks[0].score.loop.notes.length')+1
    p.click('#queue-open')
    p.click('#q-add')
    assert queue(p)['items'][-1]['score']==draft['score']
    p.click('#q-item-3')
    title(p,'Радиомаяк')
    playback(p,True)
    assert state(p)==draft
    p.click('#q-draft')
    title(p,'Тихая вода')
    assert state(p)==draft
    playback(p,False)
    p.click('#save')
    p.fill('#save-name','Моя вода')
    p.click('#commit')
    p.keyboard.press('q')
    p.click('#q-mine')
    p.click('#q-play')
    title(p,'Моя вода')
    playback(p,True)
    p.click('#dismiss')
    p.keyboard.press('Shift+Digit2')
    p.select_option('#voice','4')
    assert not queue(p)['active'] and state(p)['score']['planets'][1]['voice']==4
    p.keyboard.press('Escape')
    p.reload()
    title(p,'Моя вода')
    playback(p,False)
    assert state(p)['score']['planets'][1]['voice']==4
    before=state(p)
    p.goto(URL+'?open=1#track=beacon')
    title(p,'Радиомаяк')
    assert state(p)==before
    ctx.close()
    print('Play along, capture across the boundary, protect draft, queue a copy, saved library and song links passed')


def touch(browser):
    ctx=browser.new_context(offline=True,viewport=dict(width=390,height=844),has_touch=True,is_mobile=True,reduced_motion='reduce')
    p=open_test(ctx,URL+'#track=polar')
    title(p,'Полярная ночь')
    p.tap('#queue-open')
    p.tap('#q-item-5')
    title(p,'Утренний трамвай')
    playback(p,True)
    p.tap('#q-play')
    p.tap('#q-edit')
    for w,h in [(320,568),(375,667),(390,844),(844,390),(768,1024),(1280,720)]:
        p.set_viewport_size(dict(width=w,height=h))
        p.evaluate('new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))')
        bad=p.evaluate("""() => ['#app','#station','#dialog','#q-items','header'].filter(q=>{
            const el=document.querySelector(q);
            return el.scrollWidth>el.clientWidth+2 && q!=='header' ||
                (q==='header' && el.lastElementChild.getBoundingClientRect().right>innerWidth);
        })""")
        assert not bad,(w,h,bad)
    p.set_viewport_size(dict(width=390,height=844))
    p.tap('#q-remove-0')
    p.tap('#dismiss')
    p.tap('#repeat')
    expect(p.locator('#repeat')).to_have_attribute('aria-pressed','true')
    p.tap('#play')
    playback(p,True)
    p.tap('#focus')
    p.tap('#compact-next')
    title(p,'Бумажный змей')
    p.tap('#exit-focus')
    p.tap('#play')
    ctx.close()
    print('Touch, song link, small-screen layout and focus-mode playback passed')


def guarded(browser):
    # A fresh HTTPS origin, served from the bundle with no network connection.
    ctx=browser.new_context(offline=True)
    p=ctx.new_page()
    p.set_default_timeout(7000)
    p.on('pageerror',lambda e: ERRORS.append(str(e)))
    origin='https://orbita.test/'
    ctx.route(origin,lambda route:route.fulfill(path=ROOT/'index.html',content_type='text/html'))
    p.goto(origin)
    p.wait_for_timeout(700)
    playback(p,False)
    title(p,'Тихая вода')
    p.click('#queue-open')
    playback(p,False)
    p.click('#q-play')
    playback(p,True)
    p.click('#q-play')
    p.uncheck('#autoplay')
    p.reload()
    playback(p,False)
    p.keyboard.press('Space')
    playback(p,True)
    assert queue(p)['autoplay'] is False
    ctx.close()
    print('On a fresh origin, playback waits for Play or Space under a restrictive autoplay policy')


if __name__=='__main__':
    with sync_playwright() as pw:
        with pw.chromium.launch(args=['--mute-audio','--autoplay-policy=no-user-gesture-required']) as browser:
            album(browser)
            work(browser)
            touch(browser)
        with pw.chromium.launch(args=['--mute-audio','--autoplay-policy=document-user-activation-required']) as browser:
            guarded(browser)
    assert not ERRORS and not NETWORK,(ERRORS,NETWORK)
    print('No JS errors or unexpected network requests')
