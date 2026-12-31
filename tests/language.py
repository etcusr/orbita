"""English bundle, sharing and language changes. Run python3 -B tests/language.py."""
import json
import re
import wave
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright
from browser import ROOT, ERRORS, NETWORK, export, open_test, state
from listening import CLASSIC, CLASSIC_NAMES, NIGHT, NAMES, SKETCHES, queue, seek, selected

RU = 'https://orbita.test/'
EN = RU + 'en/'
PUBLIC = 'https://etcusr.github.io/orbita/en/'
FILES = {RU: ROOT / 'index.html', EN: ROOT / 'en/index.html'}
ALBUM = ['Still Water', 'Paper Kite', 'Balcony on the Moon', 'Radio Beacon', 'Polar Night', 'Morning Tram']
NIGHT_TITLES = ['Night Line', 'Sicilian Courtyard', 'Magnetic Wake', 'Snow on Glass', 'Rising Tide']
CLASSIC_TITLES = ['Cassiopeia', 'Moon Garden', 'Perseids', 'Frost', 'Eclipse', 'Helios', 'First Light', 'After Midnight']
CYRILLIC = re.compile(r'[\u0400-\u04ff]')
LAYOUT = 'ФЫВАПРОЛ'


def english(page, *user_text, layout=False):
    """Scan translated text and accessible labels, including collapsed panels.

    Inspect direct text nodes so a user title never exempts the surrounding
    panel. Script bodies and JSON payloads are not interface copy.
    """
    expect(page.locator('html')).to_have_attribute('lang', 'en')
    assert 'Orbita' in page.title(), page.title()
    strings = page.evaluate(r"""() => {
        const found=[];
        for (const el of document.querySelectorAll('title,meta,body,body *')) {
            if (el.matches('script,style')) continue;
            function check(field, text) {
                if (text && /[\u0400-\u04ff]/.test(text))
                    found.push([el.id || el.tagName, field, text, !!el.closest('#language')]);
            }
            for (const n of el.childNodes) if (n.nodeType===3) check('text',n.data);
            for (const attr of ['aria-label','aria-description','aria-valuetext','alt','title','placeholder','content'])
                check(attr,el.getAttribute(attr));
            if (el.matches('input[type="text"],textarea')) check('value',el.value);
        }
        const metadata=navigator.mediaSession?.metadata;
        if (metadata) for (const field of ['title','artist','album']) {
            const text=metadata[field];
            if (/[\u0400-\u04ff]/.test(text)) found.push(['media',field,text,false]);
        }
        return found;
    }""")
    unexpected = []
    for element, field, value, switch in strings:
        rest = value.replace(LAYOUT, '')
        if switch:
            rest = re.sub('Русский', '', rest, flags=re.I)
        if layout:
            rest = re.sub(r'(?<![А-Яа-яЁё])[ФЫВАПРОЛ](?![А-Яа-яЁё])', '', rest)
        for phrase in user_text:
            rest = rest.replace(phrase, '')
        if CYRILLIC.search(rest):
            unexpected.append((element, field, value))
    assert not unexpected, (page.url, unexpected[:20])


def website(browser):
    ctx = browser.new_context(offline=True, viewport=dict(width=1366, height=800))

    def serve(route):
        target = route.request.url.partition('#')[0]
        if target in FILES and route.request.resource_type == 'document':
            route.fulfill(path=FILES[target], content_type='text/html; charset=utf-8')
        else:
            route.abort()

    ctx.route('https://orbita.test/**', serve)
    # Copy commands stay in this document, away from the system clipboard.
    ctx.add_init_script("""Object.defineProperty(navigator,'clipboard',
        {value:{writeText:async text=>{window.copied=text;}}})""")
    return ctx


def switch(page, destination):
    link = page.locator('#language')
    expect(link).to_be_visible()
    label = link.evaluate("e=>[e.textContent,e.title,e.getAttribute('aria-label')].join(' ')")
    assert re.search(r'English|\bEN\b' if destination == EN else r'Русский|\bRU\b', label, re.I), label
    target = urlsplit(link.evaluate('e=>e.href'))
    assert (target.scheme, target.netloc, target.path) == ('https', 'orbita.test', urlsplit(destination).path)
    link.click()
    expect(page.locator('html')).to_have_attribute('lang', 'en' if destination == EN else 'ru')
    expect(page.locator('#bodies button').last).to_be_visible()


def night(browser):
    with website(browser) as ctx:
        page = open_test(ctx, EN)
        expect(page.locator('#title')).to_have_text(NIGHT_TITLES[0])
        expect(page.locator('#play')).to_have_attribute('aria-label', 'Pause')
        assert queue(page)['items'] == NIGHT
        page.click('#play')
        page.click('#queue-open')
        expect(page.locator('#q-night')).to_have_attribute('aria-pressed', 'true')
        expect(page.locator('#q-items .q-row b')).to_have_text(NIGHT_TITLES)
        expect(page.locator('#q-download')).to_be_visible()
        expect(page.locator('#q-download')).to_have_attribute('href', '../examples/night-en.m4a')
        page.click('#q-link')
        assert page.evaluate('window.copied') == PUBLIC + '#track=transit'
        english(page)
        page.click('#q-view')
        expect(page.locator('#q-voices')).to_contain_text('Electric piano')
        expect(page.locator('#q-voices')).to_contain_text('Drum kit')
        page.click('#q-prev')
        expect(page.locator('#q-title')).to_have_text(NIGHT_TITLES[-1])
        seek(page, 11, '#q-seek')
        english(page)
        page.click('#dismiss')
        before = queue(page)
        switch(page, RU)
        expect(page.locator('#title')).to_have_text(NAMES[-1])
        expect(page.locator('#clock')).to_have_text('00:11')
        assert queue(page) == before
        page.click('#queue-open')
        expect(page.locator('#q-download')).to_have_attribute('href', 'examples/night.m4a')
        page.click('#dismiss')
        switch(page, EN)
        for track, name in zip(NIGHT, NIGHT_TITLES):
            page.goto(EN + '#track=' + track)
            expect(page.locator('#title')).to_have_text(name)
            assert queue(page)['items'] == NIGHT
            english(page)
        page.goto(EN + '#night')
        expect(page.locator('#title')).to_have_text(NIGHT_TITLES[0])
        assert state(page) is None
    print('English first launch, Night Line downloads, locale change, shared track links and #night passed')


def classic(browser):
    with website(browser) as ctx:
        saved = dict(source='classic', items=SKETCHES, index=7, position=32, paused=True, autoplay=True,
                     repeat=True, active=True, mix=dict(items=['midnight', 'garden', 'midnight'], index=2))
        ctx.add_init_script('if(!localStorage.length) localStorage.setItem("orbita.v1.queue",'
                            + json.dumps(json.dumps(saved)) + ')')
        page = open_test(ctx, EN)
        migrated = dict(saved, source='sketches')
        for destination in (EN, RU, EN):
            if page.url != destination:
                switch(page, destination)
            assert queue(page) == migrated
            names = CLASSIC_TITLES if destination == EN else CLASSIC_NAMES
            expect(page.locator('#title')).to_have_text(names[7])
            expect(page.locator('#clock')).to_have_text('00:30')
            expect(page.locator('#play')).to_have_attribute('aria-label', 'Play' if destination == EN else 'Играть')
        page.click('#queue-open')
        expect(page.locator('#q-sketches')).to_have_attribute('aria-pressed', 'true')
        expect(page.locator('#q-download')).to_be_hidden()
        expect(page.locator('#q-items .q-row b')).to_have_text(CLASSIC_TITLES)
        page.click('#q-link')
        assert page.evaluate('window.copied') == PUBLIC + '#track=midnight'
        english(page)
        page.click('#q-classic')
        expect(page.locator('#q-classic')).to_have_text('Classics')
        expect(page.locator('#q-items .q-row b')).to_have_text(CLASSIC_TITLES)
        expect(page.locator('#q-download')).to_be_visible()
        expect(page.locator('#q-download')).to_have_attribute('href', '../examples/classic-en.m4a')
        page.click('#q-prev')
        selected(page, 'classic', CLASSIC, 7)
        page.click('#q-link')
        assert page.evaluate('window.copied') == PUBLIC + '#track=hour'
        seek(page, 11, '#q-seek')
        before = queue(page)
        assert before['paused'] and before['position'] > 0 and before['mix'] == saved['mix']
        english(page)
        page.click('#dismiss')
        switch(page, RU)
        assert queue(page) == before
        expect(page.locator('#title')).to_have_text(CLASSIC_NAMES[-1])
        page.click('#queue-open')
        expect(page.locator('#q-download')).to_have_attribute('href', 'examples/classic.m4a')
        page.click('#dismiss')
        switch(page, EN)
        assert queue(page) == before
        # Alternate between identically named recordings. The old public
        # links must keep selecting sketches after the new album is opened.
        for i, name in enumerate(CLASSIC_TITLES):
            for source, items in [('sketches', SKETCHES), ('classic', CLASSIC)]:
                page.goto(EN + '#track=' + items[i])
                selected(page, source, items, i)
                expect(page.locator('#title')).to_have_text(name)
                english(page)
        for source, items in [('sketches', SKETCHES), ('classic', CLASSIC)]:
            page.goto(EN + '#' + source)
            selected(page, source, items, 0)
            expect(page.locator('#title')).to_have_text(CLASSIC_TITLES[0])
        order = ['hour', 'midnight', 'hour']
        page.goto(EN + '#mix=' + ','.join(order))
        selected(page, 'shared', order, 0)
        page.click('#queue-open')
        page.click('#q-next')
        selected(page, 'shared', order, 1)
        page.click('#q-link')
        assert page.evaluate('window.copied') == PUBLIC + '#track=midnight'
        page.click('#q-edit')
        page.click('#q-share-list')
        assert page.evaluate('window.copied') == PUBLIC + '#mix=' + ','.join(order)
        assert queue(page)['mix'] == saved['mix'] and state(page) is None
        english(page)
    print('Classics, original links, duplicate titles, both downloads and the saved sketch position passed')


def album(browser):
    with website(browser) as ctx:
        page = open_test(ctx, EN + '#all')
        expect(page.locator('#title')).to_have_text(ALBUM[0])
        expect(page.locator('#queue-open')).to_have_accessible_name('Queue')
        play = page.locator('#play')
        expect(play).to_have_attribute('aria-label', 'Pause')
        play.click()
        expect(play).to_have_attribute('aria-label', 'Play')
        english(page)
        page.keyboard.press('q')
        expect(page.locator('#dialog-title')).to_have_text('Queue')
        expect(page.locator('#q-items .q-row b')).to_have_text(ALBUM+['Blue Windows','Above the Rooftops','Streetlights'])
        expect(page.locator('#q-all')).to_have_text('Archive')
        expect(page.locator('#q-download')).to_have_attribute('href','../examples/dawn-en.m4a')
        page.click('#q-prev')
        expect(page.locator('#q-title')).to_have_text('Streetlights')
        expect(page.locator('#q-download')).to_have_attribute('href','../examples/windows-en.m4a')
        expect(page.locator('#q-items .q-row')).to_have_count(9)
        page.click('#q-next')
        expect(page.locator('#q-title')).to_have_text('Still Water')
        expect(page.locator('#q-download')).to_have_attribute('href','../examples/dawn-en.m4a')
        page.click('#q-album')
        expect(page.locator('#q-items .q-row b')).to_have_text(ALBUM)
        expect(page.locator('#q-download')).to_be_visible()
        expect(page.locator('#q-download')).to_have_attribute('href', '../examples/dawn-en.m4a')
        page.click('#q-link')
        assert page.evaluate('window.copied') == PUBLIC + '#track=water'
        page.click('#q-edit')
        expect(page.locator('#q-pick')).to_have_text('Add tracks')
        expect(page.locator('#q-only')).to_have_text('Keep only this')
        english(page)
        page.click('#q-pick')
        page.click('#q-classic')
        expect(page.locator('#q-items .q-row b')).to_have_text(CLASSIC_TITLES)
        page.click('#q-sketches')
        expect(page.locator('#q-items .q-row b')).to_have_text(CLASSIC_TITLES)
        english(page)
        page.click('#dismiss')
        page.goto(EN + '#mix=beacon,polar,beacon')
        expect(page.locator('#title')).to_have_text('Radio Beacon')
        page.click('#queue-open')
        expect(page.locator('#q-items .q-row b')).to_have_text(['Radio Beacon', 'Polar Night', 'Radio Beacon'])
        page.click('#q-link')
        assert page.evaluate('window.copied') == PUBLIC + '#track=beacon'
        page.click('#q-edit')
        page.click('#q-share-list')
        assert page.evaluate('window.copied') == PUBLIC + '#mix=beacon,polar,beacon'
        with page.expect_download() as downloaded:
            page.click('#q-file-save')
        assert json.loads(downloaded.value.path().read_text()) == dict(orbita=1, queue=['beacon','polar','beacon'])
        page.set_input_files('#q-file', dict(name='invalid.json', mimeType='application/json', buffer=b'{}'))
        expect(page.locator('#q-info')).to_contain_text('JSON')
        english(page)
    print('English titles, album download, track links and shared queue passed')


def windows(browser, folder):
    with website(browser) as ctx:
        p=open_test(ctx, EN+'#windows')
        expect(p.locator('#title')).to_have_text('Blue Windows')
        expect(p.locator('#play')).to_have_attribute('aria-label','Pause')
        assert queue(p)['items']==['windows','roofs','lamps']
        p.keyboard.press('q')
        expect(p.locator('#q-windows')).to_have_attribute('aria-pressed','true')
        expect(p.locator('#q-items .q-row b')).to_have_text(['Blue Windows','Above the Rooftops','Streetlights'])
        expect(p.locator('#q-info')).to_contain_text('2:27')
        expect(p.locator('#q-download')).to_have_attribute('href','../examples/windows-en.m4a')
        p.click('#q-link')
        assert p.evaluate('window.copied')==PUBLIC+'#track=windows'
        p.click('#q-view')
        expect(p.locator('#q-voices')).to_contain_text('Vibraphone')
        expect(p.locator('#q-items')).to_be_hidden()
        seek(p,47.73,'#q-seek')
        expect(p.locator('#q-title')).to_have_text('Above the Rooftops')
        expect(p.locator('#q-voices')).to_contain_text('Flute')
        p.keyboard.press('Space')
        expect(p.locator('#play')).to_have_attribute('aria-label','Play')
        p.keyboard.press('ArrowRight')
        expect(p.locator('#q-title')).to_have_text('Streetlights')
        expect(p.locator('#q-voices')).to_contain_text('Upright bass')
        english(p)
        seek(p,13.55,'#q-seek')
        before=queue(p)
        with p.expect_download() as save:
            p.click('#q-png')
        cover=save.value
        assert cover.suggested_filename=='Streetlights.png'
        file=folder/cover.suggested_filename
        cover.save_as(file)
        data=file.read_bytes()
        assert data[:8]==b'\x89PNG\r\n\x1a\n' and data[16:24]==(512).to_bytes(4,'big')*2
        p.keyboard.press('Escape')
        expect(p.locator('#q-items')).to_be_visible()
        assert before==queue(p)
        p.keyboard.press('c')
        expect(p.locator('#q-voices')).to_be_visible()
        p.click('#q-edit')
        expect(p.locator('#q-items')).to_be_visible()
        p.keyboard.press('q')
        switch(p,RU)
        expect(p.locator('#title')).to_have_text('Фонари')
        expect(p.locator('#clock')).to_have_text('00:13')
        assert queue(p)==before
        p.keyboard.press('q')
        expect(p.locator('#q-download')).to_have_attribute('href','examples/windows.m4a')
        p.click('#q-album')
        expect(p.locator('#q-download')).to_have_attribute('href','examples/dawn.m4a')
        p.click('#q-edit')
        p.click('#q-pick')
        p.click('#q-windows')
        p.click('#q-after')
        p.click('#q-item-1')
        assert queue(p)['items']==['water','roofs','kite','balcony','beacon','polar','tram']
        if p.locator('#q-place').is_visible():
            p.click('#q-edit')
        p.click('#q-undo')
        assert queue(p)['items']==['water','kite','balcony','beacon','polar','tram']
        p.click('#q-windows')
        expect(p.locator('#q-items .q-row')).to_have_count(3)
        p.click('#dismiss')
        switch(p,EN)
        expect(p.locator('#title')).to_have_text('Blue Windows')
        assert state(p) is None
        english(p)
        p.goto(EN+'#all')
        expect(p.locator('#title')).to_have_text('Still Water')
        assert queue(p)['source']=='all' and len(queue(p)['items'])==9
        for id,name in [('roofs','Above the Rooftops'),('lamps','Streetlights'),('windows','Blue Windows')]:
            p.goto(EN+'#track='+id)
            expect(p.locator('#title')).to_have_text(name)
    print('Blue Windows, bilingual recordings, live artwork, PNG, three links and inserting the next track passed')


def language_changes(browser):
    with website(browser) as ctx:
        page = open_test(ctx, RU + '#album')
        page.goto(RU + '#studio')
        expect(page.locator('#title')).to_have_text('Кассиопея')
        name = 'Мой черновик & Sky'
        page.click('#save')
        page.fill('#save-name', name)
        page.click('#commit')
        expect(page.locator('#title')).to_have_text(name)
        saved = state(page)
        page.keyboard.press('p')
        page.keyboard.press('Digit4')
        page.click('#loop-close')
        draft = state(page)
        assert draft['dirty'] and draft['score'] != saved['score']

        page.click('#queue-open')
        page.click('#q-add')
        page.click('#q-item-1')
        expect(page.locator('#play')).to_have_attribute('aria-label', 'Пауза')
        page.click('#q-play')
        page.click('#q-repeat')
        seek(page, 12, '#q-seek')
        page.click('#dismiss')
        original = queue(page)
        assert original['active'] and original['paused'] and original['repeat']
        assert original['items'][-1] == {'score': draft['score']}
        assert original['index'] == 1 and original['source'] == 'mix'
        for url, title, action in [(EN, 'Paper Kite', 'Play'), (RU, 'Бумажный змей', 'Играть')]:
            switch(page, url)
            expect(page.locator('#title')).to_have_text(title)
            expect(page.locator('#play')).to_have_attribute('aria-label', action)
            expect(page.locator('#clock')).to_have_text('00:12')
            assert queue(page) == original
            assert state(page) == draft
            if url == EN:
                page.click('#queue-open')
                expect(page.locator('#q-mix')).to_have_text('My mix')
                expect(page.locator('#q-items .q-row b').last).to_have_text(name)
                english(page, name)
                page.click('#dismiss')

        page.click('#queue-open')
        page.click('#q-draft')
        expect(page.locator('#title')).to_have_text(name)
        switch(page, EN)
        expect(page.locator('#title')).to_have_text(name)
        assert state(page) == draft
        page.click('#library')
        expect(page.locator('#list b')).to_have_text(name)
        english(page, name, *(p['name'] for p in draft['score']['planets']))
        page.click('#list .entry button:first-child')
        assert state(page)['score'] == saved['score']
    print('RU → EN → RU kept the paused mix, exact position, saved system and separate working draft')


def studio(page):
    expect(page.locator('#title')).to_have_text('Cassiopeia')
    expect(page.locator('#play')).to_have_attribute('aria-label', 'Play')
    english(page)
    page.click('#help')
    expect(page.locator('.instructions')).to_contain_text('Night Line')
    expect(page.locator('.instructions')).to_contain_text('Before Dawn')
    expect(page.locator('.shortcuts')).to_contain_text('Shift')
    english(page)
    page.click('#got-it')
    page.click('#keyboard')
    layouts = page.locator('#layouts button')
    expect(layouts).to_have_text(['12345678', 'ASDFGHJK', LAYOUT])
    layouts.nth(2).click()
    expect(page.locator('#mapped kbd')).to_have_text(list(LAYOUT[:6]))
    english(page, layout=True)
    layouts.nth(1).click()
    page.click('#ready')
    page.keyboard.down('KeyF')
    expect(page.locator('#pads .held kbd')).to_have_text('F')
    page.keyboard.up('KeyF')
    page.keyboard.press('Shift+KeyS')
    expect(page.locator('#voice')).to_be_focused()
    expect(page.locator('#voice option')).to_have_count(20)
    expect(page.locator('#voice option:nth-child(n+17)')).to_have_text(
        ['Flugelhorn', 'Tenor sax', 'Nylon guitar', 'Celesta'])
    page.select_option('#voice', '15')
    expect(page.locator('#pitch option')).to_have_text(
        ['Kick', 'Snare', 'Hi-hat', 'Open hat', 'Rim', 'Clap', 'Tom', 'Ride'])
    page.select_option('#pitch', '46')
    expect(page.locator('#pitch option:checked')).to_have_text('Open hat')
    english(page)
    page.select_option('#voice', '4')
    expect(page.locator('#pitch option')).to_have_count(22)
    expect(page.locator('#voice option:checked')).to_have_text('Marimba')
    page.click('#steps button:first-child')
    english(page)
    page.click('#close-editor')
    page.keyboard.press('e')
    expect(page.locator('#echo-desk')).to_be_visible()
    page.click('#ear')
    english(page)
    page.keyboard.press('Escape')
    page.keyboard.press('p')
    page.keyboard.press('KeyA')
    # Playwright sends code Numpad2 with key ArrowDown, like Num Lock off.
    # The focused roll must let it reach the instrument as a physical key.
    page.keyboard.press('Numpad2')
    assert state(page)['score']['loop']['notes'] == [dict(id=0, beat=0), dict(id=1, beat=.25)]
    roll = page.locator('#piano-roll')
    roll.press('Home')
    roll.press('BracketLeft')
    notes = state(page)['score']['loop']['notes']
    assert notes == [dict(id=0, beat=0, strength=90), dict(id=1, beat=.25)], notes
    expect(page.locator('#loop-count')).to_have_text(re.compile(r'2 notes', re.I))
    english(page)
    page.click('#loop-close')
    page.keyboard.press('Space')
    expect(page.locator('#play')).to_have_attribute('aria-label', 'Pause')
    page.keyboard.press('Space')
    expect(page.locator('#play')).to_have_attribute('aria-label', 'Play')

    name = 'Clear Sky'
    page.click('#save')
    page.fill('#save-name', name)
    english(page)
    page.click('#commit')
    expect(page.locator('#title')).to_have_text(name)
    saved = state(page)
    page.reload()
    expect(page.locator('#title')).to_have_text(name)
    assert state(page) == saved
    page.click('#library')
    expect(page.locator('#list b')).to_have_text(name)
    page.click('#originals')
    expect(page.locator('#list .entry')).to_have_count(8)
    english(page)
    page.set_input_files('#open-file', dict(name='invalid.json', mimeType='application/json', buffer=b'{}'))
    expect(page.locator('#import-error')).to_be_visible()
    english(page)
    page.click('#dismiss')
    page.click('#shuffle')
    assert state(page)['origin'] == 'generated'
    english(page)
    page.click('#undo')
    assert state(page) == saved
    print('Standalone English studio, help, physical layouts, instrument, Echo, roll and save passed')


def exports(ctx, page, folder):
    piece = state(page)['score']
    page.click('#export')
    for kind in ['wav', 'mid', 'json', 'html', 'video']:
        page.click(f'[data-type="{kind}"]')
        expect(page.locator('#output-type')).not_to_be_empty()
        english(page)
    # Inspect the final localized capability message as well as the preview.
    # tests/video.py separately exercises cancellation and audio/video decoding.
    page.wait_for_function("""() => !document.querySelector('#download').disabled ||
        document.querySelector('#film-poster').hidden""", timeout=15000)
    english(page)
    if page.is_enabled('#download'):
        page.click('[data-seconds="15"]')
        with page.expect_download(timeout=90000) as clip:
            page.click('#download')
        with clip.value.path().open('rb') as stream:
            head = stream.read(12)
        assert head[4:8] == b'ftyp' or head.startswith(b'\x1aE\xdf\xa3')
        print('English video export passed', clip.value.suggested_filename)
    else:
        expect(page.locator('#output-type')).to_contain_text(re.compile('video|browser|encoder', re.I))
        page.click('#dismiss')
        print('Video encoder unavailable, checked the English fallback')
    assert json.loads(export(page, 'json', folder).read_text()) == dict(orbita=1, score=piece)
    with wave.open(str(export(page, 'wav', folder))) as sound:
        assert (sound.getnchannels(), sound.getframerate(), sound.getnframes()) == (2, 44100, 15*44100)
    midi = export(page, 'mid', folder).read_bytes()
    assert midi.startswith(b'MThd')
    # The short names in this fixture all fit a single MIDI length byte.
    offset = 14
    for _ in range(int.from_bytes(midi[10:12], 'big')):
        assert midi[offset:offset+4] == b'MTrk'
        start = offset + 8
        assert midi[start:start+3] == b'\x00\xff\x03'
        name = midi[start+4:start+4+midi[start+3]].decode('utf-8')
        assert not CYRILLIC.search(name), name
        offset = start + int.from_bytes(midi[offset+4:start], 'big')
    assert offset == len(midi)

    greeting = 'For you, <moon> & stars.\nСлышишь?'
    card = export(page, 'html', folder, greeting)
    other = open_test(ctx, card.as_uri())
    assert other.text_content('#message') == greeting
    expect(other.locator('#title')).to_have_text(piece['name'])
    english(other, greeting)
    other.click('#listen-card')
    expect(other.locator('#play-label')).to_have_text('Pause')
    other.keyboard.press('Space')
    expect(other.locator('#play-label')).not_to_have_text('Pause')
    english(other, greeting)
    other.close()
    page.click('#next')
    page.click('#library')
    page.set_input_files('#open-file', card)
    expect(page.locator('#dialog')).to_be_hidden()
    assert state(page)['score'] == piece
    english(page)
    print('English export controls, available formats, playable postcard and reimport passed')


if __name__ == '__main__':
    with TemporaryDirectory() as temp, sync_playwright() as pw:
        with pw.chromium.launch(args=['--mute-audio', '--autoplay-policy=no-user-gesture-required']) as browser:
            night(browser)
            classic(browser)
            album(browser)
            windows(browser, Path(temp))
            language_changes(browser)
            with browser.new_context(offline=True, viewport=dict(width=1366, height=800)) as context:
                page = open_test(context, FILES[EN].as_uri() + '#studio')
                studio(page)
                exports(context, page, Path(temp))
    assert not ERRORS, ERRORS
    unexpected = [url for url in NETWORK if url.partition('#')[0] not in FILES]
    assert not unexpected, unexpected
    print('No JS errors or unexpected network requests')
