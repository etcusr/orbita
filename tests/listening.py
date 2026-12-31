"""End-to-end album playback with and without a browser autoplay grant."""
import re
import json
from playwright.sync_api import sync_playwright,expect
from browser import ROOT, open_test, state, ERRORS, NETWORK
URL=(ROOT/'index.html').as_uri()
NIGHT=['transit','citrus','magnet','snow','tides']
NAMES=['Ночная линия','Сицилийский дворик','Магнитный след','Снег на стекле','Прилив']
DAWN=['water','kite','balcony','beacon','polar','tram']
BOTH=DAWN+['windows','roofs','lamps']
CLASSIC=['nova','iris','meteor','rime','umbra','corona','gold','hour']
SKETCHES=['cassiopeia','garden','perseids','frost','eclipse','helios','light','midnight']
CLASSIC_NAMES=['Кассиопея','Лунный сад','Персеиды','Иней','Затмение','Гелиос','Первый свет','После полуночи']


def queue(page):
    return page.evaluate("JSON.parse(localStorage.getItem('orbita.v1.queue'))")


def selected(page,source,items,index):
    # The two editions have the same titles. Wait for the actual queue ID
    # when following a hash link, even when the heading will stay unchanged.
    page.wait_for_function("""([source,id])=>{
        const q=JSON.parse(localStorage.getItem('orbita.v1.queue'));
        return q?.source===source && q.items[q.index]===id;
    }""",arg=[source,items[index]])
    q=queue(page)
    assert q['items']==items and q['index']==index,q


def title(page,text):
    expect(page.locator('#title')).to_have_text(text)


def seek(page,seconds,selector='#seek'):
    page.locator(selector).evaluate("""(el,value)=>{
        el.value=String(value);el.dispatchEvent(new Event('input',{bubbles:true}));
    }""",seconds)


def playback(p,playing):
    expect(p.locator('#play')).to_have_attribute('aria-label','Пауза' if playing else 'Играть')


def night(browser):
    ctx=browser.new_context(offline=True,viewport=dict(width=1280,height=800))
    p=open_test(ctx,URL)
    title(p,NAMES[0])
    playback(p,True)
    expect(p.locator('#pads .pad')).to_have_count(8)
    assert state(p) is None and queue(p)['source']=='night' and queue(p)['items']==NIGHT
    p.keyboard.press('q')
    expect(p.locator('#q-night')).to_have_attribute('aria-pressed','true')
    expect(p.locator('#q-items .q-row b')).to_have_text(NAMES)
    expect(p.locator('#q-info')).to_contain_text('6:43')
    expect(p.locator('#q-download')).to_be_hidden()  # file:// never links to a missing external album.
    expect(p.locator('#q-duration')).to_have_text('1:23')
    assert abs(float(p.get_attribute('#q-seek','max'))-128*60/92)<.001
    p.click('#q-view')
    expect(p.locator('#q-info')).to_contain_text('92 BPM')
    expect(p.locator('#q-voices')).to_contain_text('Электропиано')
    expect(p.locator('#q-voices')).to_contain_text('Ударные')
    for i,name in enumerate(NAMES[1:]+NAMES[:1]):
        seek(p,float(p.get_attribute('#q-seek','max'))-.5,'#q-seek')
        title(p,name)
        expect(p.locator('#q-title')).to_have_text(name)
        assert queue(p)['index']==(i+1)%len(NIGHT)
        playback(p,True)
    p.click('#q-play')
    p.click('#q-view')
    p.click('#q-album')
    title(p,'Тихая вода')
    p.click('#q-night')
    title(p,NAMES[0])
    assert queue(p)['items']==NIGHT
    p.click('#q-album')
    p.click('#q-edit')
    p.click('#q-pick')
    p.click('#q-night')
    expect(p.locator('#q-items .q-row b')).to_have_text(NAMES)
    p.click('#q-end')
    for i in range(len(NIGHT)):
        p.click('#q-item-'+str(i))
    assert queue(p)['items']==DAWN+NIGHT and queue(p)['source']=='mix'
    title(p,'Тихая вода')
    playback(p,False)
    p.click('#dismiss')
    p.goto(URL+'#night')
    title(p,NAMES[0])
    assert queue(p)['items']==NIGHT and queue(p)['mix']['items']==DAWN+NIGHT
    assert state(p) is None
    ctx.close()
    print('Night Line on first launch, all five transitions, full picker, #night and protected mix passed')


def upgrade(browser):
    # A previous release saved the automatically playing combined program
    # even when the listener never chose a collection by hand.
    old=dict(source='all',items=BOTH,index=0,position=0,active=True,autoplay=True,paused=False,repeat=False)
    def launch(ctx,overrides,link=''):
        saved=json.dumps(dict(old,**overrides))
        ctx.add_init_script('if(!localStorage.length) localStorage.setItem("orbita.v1.queue",'+json.dumps(saved)+')')
        return open_test(ctx,URL+link)
    with browser.new_context(offline=True) as ctx:
        p=launch(ctx,{})
        title(p,NAMES[0])
        assert queue(p)['source']=='night'
        assert p.evaluate("localStorage.getItem('orbita.v1.edition')")=='4'
        p.goto(URL+'#all')
        title(p,'Тихая вода')
        playback(p,True)
        p.reload()
        title(p,'Тихая вода')
        assert queue(p)['items']==BOTH
    for preferences in [dict(paused=True,index=1,position=10),dict(autoplay=False),dict(repeat=True),
                        dict(mix=dict(items=['beacon','kite'],index=1))]:
        with browser.new_context(offline=True) as ctx:
            p=launch(ctx,preferences)
            title(p,'Бумажный змей' if preferences.get('paused') else 'Тихая вода')
            current=queue(p)
            assert current['items']==BOTH and current['source']=='all'
            if 'mix' in preferences:
                assert current['mix']==preferences['mix']
            elif preferences.get('repeat'):
                assert current['repeat']
            else:
                playback(p,False)
            if preferences.get('paused'):
                assert current['position']==10 and current['index']==1
    with browser.new_context(offline=True) as ctx:
        # The former Classics used these IDs. Preserve the selected original
        # and a duplicate in the private queue, including on the next launch.
        mix=dict(items=['midnight','garden','midnight'],index=2)
        p=launch(ctx,dict(source='classic',items=SKETCHES,index=7,position=32,paused=True,repeat=True,mix=mix))
        for reload in (False,True):
            if reload:
                p.reload()
            selected(p,'sketches',SKETCHES,7)
            title(p,CLASSIC_NAMES[7])
            playback(p,False)
            expect(p.locator('#clock')).to_have_text('00:30')
            saved=queue(p)
            assert saved['position']==32 and saved['repeat'] and saved['mix']==mix
        p.click('#queue-open')
        expect(p.locator('#q-sketches')).to_have_attribute('aria-pressed','true')
        p.click('#q-classic')
        selected(p,'classic',CLASSIC,0)
        p.click('#q-mix')
        selected(p,'mix',mix['items'],2)
        playback(p,False)
    for link,expected in [('#all',BOTH),('#album',DAWN),('#windows',['windows','roofs','lamps']),('#night',NIGHT),
                          ('#classic',CLASSIC),('#sketches',SKETCHES)]:
        with browser.new_context(offline=True) as ctx:
            p=launch(ctx,{},link)
            assert queue(p)['items']==expected,link
    print('Only the previous automatic queue upgrades once. Links, pauses, settings and mixes take precedence.')


def classic(browser):
    with browser.new_context(offline=True,viewport=dict(width=1280,height=800)) as ctx:
        p=open_test(ctx,URL+'#classic')
        playback(p,True)
        p.click('#queue-open')
        for source,items in [('classic',CLASSIC),('sketches',SKETCHES)]:
            if source=='sketches':
                p.click('#q-sketches')
            selected(p,source,items,0)
            expect(p.locator('#q-'+source)).to_have_attribute('aria-pressed','true')
            expect(p.locator('#q-items .q-row b')).to_have_text(CLASSIC_NAMES)
            expect(p.locator('#q-download')).to_be_hidden()
            for i,track in enumerate(items):
                title(p,CLASSIC_NAMES[i])
                expect(p.locator('#q-item-'+str(i))).to_have_attribute('aria-current','true')
                duration=p.evaluate('id=>OrbitaRadio.duration(OrbitaRadio.find(id))',track)
                assert abs(float(p.get_attribute('#q-seek','max'))-duration)<.001
                seek(p,duration-.35,'#q-seek')
                selected(p,source,items,(i+1)%len(items))
                playback(p,True)
            title(p,CLASSIC_NAMES[0])
        assert state(p) is None
        p.click('#dismiss')
        p.click('#library')
        expect(p.locator('#arrangements')).to_have_attribute('aria-pressed','true')
        expect(p.locator('#list .sleeve')).to_have_count(8)
        expect(p.locator('#list small').nth(2)).to_contain_text('1:01')
        p.click('#originals')
        expect(p.locator('#list .sleeve')).to_have_count(0)
        p.click('#arrangements')
        p.locator('#list .entry button').last.click()
        selected(p,'classic',CLASSIC,7)
        playback(p,True)
        assert state(p) is None
    print('Classics and original sketches passed all sixteen transitions with distinct public IDs')


def album(browser):
    ctx=browser.new_context(offline=True,viewport=dict(width=1280,height=800))
    p=open_test(ctx,URL+'#all')
    title(p,'Тихая вода')
    playback(p,True)
    expect(p.locator('#pads .pad')).to_have_count(8)
    expect(p.locator('#looper')).to_be_hidden()
    assert queue(p)['items']==BOTH
    p.keyboard.press('q')
    expect(p.locator('#q-all')).to_have_text('Архив')
    expect(p.locator('#q-all')).to_have_attribute('aria-pressed','true')
    expect(p.locator('#q-info')).to_contain_text('7:54')
    for w,h in [(320,568),(375,667),(448,768),(568,320),(667,375),(960,600),(1280,800)]:
        p.set_viewport_size(dict(width=w,height=h))
        assert p.evaluate("""()=>{
          const d=document.getElementById('dialog');
          return d.scrollHeight<=d.clientHeight+1&&d.scrollWidth<=d.clientWidth+1&&
            [...d.querySelectorAll('.q-tabs button')].every(b=>b.scrollWidth<=b.clientWidth+1);
        }"""),(w,h)
    p.click('#q-item-5')
    seek(p,57.25,'#q-seek')
    title(p,'Синие окна')
    playback(p,True)
    p.click('#q-item-8')
    seek(p,51.12,'#q-seek')
    title(p,'Тихая вода')
    p.click('#q-album')
    assert queue(p)['items']==DAWN
    assert state(p) is None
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
    p=open_test(ctx,URL+'#album')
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
    title(p,NAMES[0])
    assert queue(p)['items']==NIGHT
    p.click('#queue-open')
    playback(p,False)
    p.focus('#autoplay')
    p.keyboard.press('Space')
    expect(p.locator('#autoplay')).not_to_be_checked()
    playback(p,False)
    p.keyboard.press('Space')
    expect(p.locator('#autoplay')).to_be_checked()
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


def mixes(browser):
    ctx=browser.new_context(offline=True,viewport=dict(width=390,height=844),is_mobile=True,has_touch=True)
    # Keep copy tests isolated from the computer's clipboard.
    ctx.add_init_script('Object.defineProperty(navigator,"clipboard",{value:{writeText:async url=>window.copied=url}})')
    p=open_test(ctx,URL+'#track=balcony')
    title(p,'Балкон на Луну')
    playback(p,True)
    p.tap('#queue-open')
    p.tap('#q-edit')
    p.tap('#q-only')
    assert queue(p)['items']==['balcony']
    p.tap('#q-undo')
    assert len(queue(p)['items'])==6 and queue(p)['index']==2
    p.tap('#q-only')
    p.tap('#q-repeat')
    p.tap('#q-pick')
    p.tap('#q-album')
    p.tap('#q-item-4')
    p.tap('#q-item-0')
    p.tap('#q-classic')
    p.tap('#q-after')
    p.tap('#q-item-7')
    p.tap('#q-sketches')
    p.tap('#q-item-7')
    mix=['balcony','midnight','hour','polar','water']
    assert queue(p)['items']==mix and not queue(p)['repeat']
    title(p,'Балкон на Луну')
    playback(p,True)
    p.tap('#q-edit')
    p.tap('#q-share-list')
    url=p.evaluate('window.copied')
    assert url=='https://etcusr.github.io/orbita/#mix='+','.join(mix)
    p.tap('#q-next')
    p.tap('#q-play')
    p.tap('#q-album')
    title(p,'Тихая вода')
    p.reload()
    playback(p,False)
    p.tap('#queue-open')
    p.tap('#q-mix')
    title(p,'После полуночи')
    assert queue(p)['items']==mix and queue(p)['index']==1
    p.evaluate("location.hash='mix=beacon,tram'")
    title(p,'Радиомаяк')
    assert queue(p)['source']=='shared' and queue(p)['mix']['items']==mix
    p.tap('#queue-open')
    p.tap('#q-mix')
    title(p,'После полуночи')
    p.tap('#dismiss')
    p.evaluate("location.hash='album'")
    title(p,'Тихая вода')
    p.goto(URL+'?click=1#track=polar')
    title(p,'Полярная ночь')
    playback(p,True)
    p.tap('#play')
    seek(p,9)
    p.reload()
    expect(p.locator('#clock')).to_have_text('00:09')
    playback(p,False)
    p.goto(URL+'?copy=1#'+url.split('#')[1])
    title(p,'Балкон на Луну')
    assert queue(p)['index']==0 and queue(p)['items']==mix
    ctx.close()
    print('Mixed playlists, add next, undo, sharing, direct links and saved pause passed')


def private_file(browser):
    ctx=browser.new_context(offline=True)
    p=open_test(ctx,URL+'#studio')
    p.click('#save')
    p.fill('#save-name','My <sky> & «stars»')
    p.click('#commit')
    draft=state(p)
    p.click('#queue-open')
    p.click('#q-edit')
    p.click('#q-pick')
    p.click('#q-mine')
    p.click('#q-item-0')
    p.click('#q-edit')
    expect(p.locator('#q-share-list')).to_be_hidden()
    expect(p.locator('#q-private')).to_be_visible()
    assert queue(p)['items'][-1]=={'score':draft['score']}
    with p.expect_download() as download:
        p.click('#q-file-save')
    data=download.value.path().read_bytes()
    assert json.loads(data)=={'orbita':1,'queue':queue(p)['items']}
    assert state(p)==draft
    ctx.close()

    ctx=browser.new_context(offline=True)
    p=open_test(ctx,URL)
    p.click('#queue-open')
    p.click('#q-play')
    p.click('#q-edit')
    def select(data):
        p.locator('#q-file').set_input_files({'name':'test.json','mimeType':'application/json','buffer':data})
    for bad in [b'{}',b'invalid',b'{"orbita":1,"queue":["water",null]}',b' '*1048577]:
        before=queue(p)
        select(bad)
        expect(p.locator('#q-info')).to_contain_text(re.compile('JSON|1 МБ'))
        assert queue(p)==before
    select(data)
    personal='#q-item-'+str(len(json.loads(data)['queue'])-1)
    expect(p.locator(personal+' b')).to_have_text(draft['score']['name'])
    p.click(personal)
    playback(p,True)
    expect(p.locator('#q-link')).to_be_hidden()
    assert queue(p)['items']==json.loads(data)['queue']
    assert state(p) is None and p.evaluate('localStorage.getItem("orbita.v1.library")') is None
    ctx.close()
    print('Private playlist round trip, file validation, no private links or library changes passed')


if __name__=='__main__':
    with sync_playwright() as pw:
        with pw.chromium.launch(args=['--mute-audio','--autoplay-policy=no-user-gesture-required']) as browser:
            night(browser)
            upgrade(browser)
            classic(browser)
            album(browser)
            work(browser)
            touch(browser)
            mixes(browser)
            private_file(browser)
        with pw.chromium.launch(args=['--mute-audio','--autoplay-policy=document-user-activation-required']) as browser:
            guarded(browser)
    assert not ERRORS and not NETWORK,(ERRORS,NETWORK)
    print('No JS errors or unexpected network requests')
