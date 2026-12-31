"""Play the distributed instrument offline. Run with python3 tests/performance.py."""
import array
import json
import wave
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import expect, sync_playwright
from browser import ERRORS, NETWORK, ROOT, export, open_test, state


def score(page):
    return state(page)['score']


def pad(page, index):
    return page.locator('#pads .pad').nth(index)


def pressed(page, selector, value):
    expect(page.locator(selector)).to_have_attribute('aria-pressed', str(value).lower())


def keys(page):
    planets = score(page)['planets']
    count = len(planets)
    labels = page.locator('#pads kbd')
    expect(labels).to_have_text(list('12345678'[:count]))
    expect(page.locator('#pads .pad-name')).to_have_text([p['name'] for p in planets])
    # One physical slot may be held by two input devices at once.
    page.keyboard.down('Digit1')
    page.keyboard.down('Numpad1')
    page.keyboard.up('Digit1')
    expect(page.locator('#pads .held')).to_have_count(1)
    page.keyboard.up('Numpad1')
    expect(page.locator('#pads .held')).to_have_count(0)

    for layout, names in [(1, 'ASDFGHJK'), (2, 'ФЫВАПРОЛ')]:
        page.click('#keyboard')
        choice = page.locator('#layouts button').nth(layout)
        choice.click()
        expect(choice).to_have_attribute('aria-pressed', 'true')
        expect(page.locator('#mapped kbd')).to_have_text(list(names[:count]))
        page.click('#ready')
        expect(labels).to_have_text(list(names[:count]))
        page.keyboard.down('KeyF')
        expect(page.locator('#pads .held kbd')).to_have_text(names[3])
        page.keyboard.up('KeyF')
        expect(page.locator('#compact')).not_to_be_visible()
    page.reload()
    expect(labels).to_have_text(list('ФЫВАПРОЛ'[:count]))
    for key, index in [('Shift+Digit1', 0), ('Shift+KeyS', 1), ('Shift+Numpad3', 2)]:
        page.keyboard.press(key)
        expect(page.locator('#planet-name')).to_have_text(planets[index]['name'])
        expect(page.locator('#voice')).to_be_focused()
        page.keyboard.press('Escape')
        expect(page.locator('#editor')).not_to_be_visible()
        expect(pad(page, index)).to_be_focused()
    pad(page, 3).click(modifiers=['Shift'])
    expect(page.locator('#planet-name')).to_have_text(planets[3]['name'])
    page.click('#close-editor')
    for _ in range(8 - count):
        page.click('#add')
        page.click('#close-editor')
    for key in ['Digit8', 'Numpad8', 'KeyK']:
        page.keyboard.down(key)
        expect(page.locator('#pads .held kbd')).to_have_text('Л')
        page.keyboard.up(key)
    for _ in range(8 - count):
        page.click('#undo')
    assert score(page)['planets'] == planets
    assert 'loop' not in score(page)
    print('Physical keys, keypad, layouts, shared holds, Shift and layout persistence passed')


def glissando(page):
    """Slide over three keys as one gesture, muting the middle key only."""
    original = score(page)
    page.keyboard.press('Shift+Digit2')
    page.click('#silence')
    page.click('#close-editor')
    muted = score(page)
    assert muted['planets'][1]['muted']
    page.click('#record')
    pressed(page, '#record', True)
    for i in range(3):
        box = pad(page, i).bounding_box()
        page.mouse.move(box['x'] + box['width']/2, box['y'] + box['height']/2, steps=4)
        if i == 0:
            page.mouse.down()
        expect(page.locator('#pads .pressed')).to_have_attribute('data-index', str(i))
    page.mouse.up()
    expect(page.locator('#pads .pressed')).to_have_count(0)
    page.click('#play')
    pressed(page, '#record', False)
    notes = score(page)['loop']['notes']
    ids = [original['planets'][i]['id'] for i in (0, 2)]
    assert sorted(n['id'] for n in notes) == sorted(ids)
    page.click('#undo')
    assert score(page) == muted
    page.click('#undo')
    assert score(page) == original
    page.click('#reset')
    page.click('#loop-close')
    print('Pointer glissando, mute during recording and two independent undo steps passed')


def record(page):
    play = page.locator('#play')
    idle = play.get_attribute('aria-label')
    page.keyboard.press('KeyL')
    expect(page.locator('#looper')).to_be_visible()
    page.select_option('#loop-length', '4')
    page.select_option('#grid', '1')
    page.click('#solo')
    pressed(page, '#solo', True)
    before = score(page)
    page.keyboard.press('KeyT')
    pressed(page, '#record', True)
    expect(page.locator('#loop-mute')).to_be_disabled()
    expect(play).not_to_have_attribute('aria-label', idle)
    chord = ['KeyA', 'Numpad2', 'Digit4']
    for key in chord:
        page.keyboard.down(key)
    # A repeated keydown while held is not a new strike.
    page.keyboard.down('KeyA')
    expect(page.locator('#pads .held')).to_have_count(len(chord))
    for key in chord:
        page.keyboard.up(key)
    expect(page.locator('#pads .held')).to_have_count(0)
    pad(page, 4).click()
    page.keyboard.press('KeyT')
    pressed(page, '#record', False)
    expect(page.locator('#loop-mute')).to_be_enabled()
    expect(play).not_to_have_attribute('aria-label', idle)
    page.keyboard.press('Space')
    expect(play).to_have_attribute('aria-label', idle)
    recorded = score(page)
    notes = recorded['loop']['notes']
    expected_ids = [before['planets'][i]['id'] for i in [0, 1, 3, 4]]
    assert sorted(n['id'] for n in notes) == sorted(expected_ids), notes
    assert all(n['beat'] in range(4) for n in notes)
    page.keyboard.press('Control+z')
    assert score(page) == before
    page.keyboard.press('Control+Shift+z')
    assert score(page) == recorded

    page.click('#record')
    pressed(page, '#record', True)
    play.click()
    pressed(page, '#record', False)
    expect(page.locator('#loop-mute')).to_be_enabled()
    expect(play).to_have_attribute('aria-label', idle)
    page.click('#reset')
    assert score(page) == recorded
    print('Recorded chord, pointer, repeat suppression, grouped undo/redo and pause passed')


def edit(page):
    page.select_option('#loop-length', '8')
    page.select_option('#grid', '0.25')
    planet = score(page)['planets'][2]
    page.locator('#piano-roll').focus()
    for key in ['Home', 'ArrowDown', 'ArrowDown', 'End', 'Enter']:
        page.keyboard.press(key)
    inserted = score(page)
    assert dict(id=planet['id'], beat=7.75) in inserted['loop']['notes']
    page.select_option('#grid', '0.5')
    assert score(page)['loop']['notes'] == inserted['loop']['notes']
    page.click('#quantize')
    assert dict(id=planet['id'], beat=0) in score(page)['loop']['notes']
    page.select_option('#loop-length', '4')
    page.locator('#bpm').press('End')
    current = score(page)
    page.click('#loop-clear')
    assert score(page)['loop']['notes'] == []
    page.click('#undo')
    assert score(page) == current
    page.keyboard.press('Shift+Digit3')
    page.click('#remove')
    assert all(n['id'] != planet['id'] for n in score(page)['loop']['notes'])
    page.click('#undo')
    assert score(page) == current
    page.click('#loop-mute')
    pressed(page, '#solo', False)
    assert score(page)['loop']['muted'] and not score(page)['loop']['solo']
    page.click('#solo')
    pressed(page, '#solo', True)
    assert score(page) == current
    print('Accessible roll, quantization, wrapping, deletion and exclusive mute/solo passed')


def save_and_reopen(page):
    name = 'Повтор 123 · ASDF'
    page.click('#save')
    page.fill('#save-name', name)
    # Shortcuts must not leak out of a focused text field.
    page.locator('#save-name').press_sequentially('t1')
    page.click('#commit')
    saved = score(page)
    assert saved['name'] == name + 't1'
    page.reload()
    expect(page.locator('#looper')).to_be_visible()
    assert score(page) == saved
    page.click('#next')
    assert 'loop' not in score(page)
    page.click('#library')
    page.click('#mine')
    page.locator('#list .entry').first.locator('button').first.click()
    assert score(page) == saved
    print('Saved take, fresh reload and collection restore passed')
    return saved


def check_midi(page, folder, piece):
    # The low-level CC, gate and timing checks live in midi.test.js. Here
    # verify the downloaded SMF's actual track chunks and UTF-8 track names.
    data = export(page, 'mid', folder).read_bytes()
    assert data[:10] == b'MThd\x00\x00\x00\x06\x00\x01'
    count = int.from_bytes(data[10:12], 'big')
    offset, names = 14, []
    for _ in range(count):
        assert data[offset:offset+4] == b'MTrk'
        length = int.from_bytes(data[offset+4:offset+8], 'big')
        track = data[offset+8:offset+8+length]
        assert track[:3] == b'\x00\xff\x03' and track[3] < 128
        names.append(track[4:4+track[3]].decode('utf-8'))
        offset += 8 + length
    assert offset == len(data)
    ids = {n['id'] for n in piece['loop']['notes']}
    base = [] if piece['loop']['solo'] else [p['name'] for p in piece['planets']]
    loops = [p['name'] for p in piece['planets'] if p['id'] in ids]
    assert names[:1+len(base)] == [piece['name']] + base
    parts = names[1+len(base):]
    assert len(parts) == len(loops)
    assert all(planet in part and planet != part for planet, part in zip(loops, parts))


def playback(page, button, indicator, piece):
    # Observe the instrument's visible feedback over complete turns instead
    # of sleeping until a specific animation frame or replacing AudioContext.
    page.evaluate('''() => {
      const pads = document.getElementById('pads');
      window.padHits = [];
      window.padObserver = new MutationObserver(records => {
        for (const m of records) {
          const b = m.target;
          if (b.matches('.pad.lit') && !m.oldValue.split(' ').includes('lit'))
            window.padHits.push(Number(b.dataset.index));
        }
      });
      padObserver.observe(pads, {subtree:true, attributes:true, attributeFilter:['class'], attributeOldValue:true});
    }''')
    ids = {n['id'] for n in piece['loop']['notes']}
    slots = [i for i, p in enumerate(piece['planets']) if p['id'] in ids]
    page.click(button)
    page.wait_for_function('slots => slots.every(i => padHits.filter(x => x === i).length >= 2)',
                           arg=slots, timeout=15000)
    assert set(page.evaluate('padHits')) == set(slots)
    playing = page.locator(indicator).inner_html()
    page.keyboard.press('Space')
    page.wait_for_function('([id, old]) => document.querySelector(id).innerHTML !== old',
                           arg=[indicator, playing])
    page.evaluate('padObserver.disconnect()')


def remove_and_save(page, original):
    # Removing a recorded planet shifts keyboard slots, never ownership of notes.
    removed = original['planets'][0]['id']
    kept = [n for n in original['loop']['notes'] if n['id'] != removed]
    assert 0 < len(kept) < len(original['loop']['notes'])
    page.keyboard.press('Shift+Digit1')
    page.click('#remove')
    expect(pad(page, 0).locator('.pad-name')).to_have_text(original['planets'][1]['name'])
    expected = dict(original, planets=original['planets'][1:], loop=dict(original['loop'], notes=kept))
    assert score(page) == expected
    expected['name'] = 'После удаления'
    page.click('#save')
    page.fill('#save-name', expected['name'])
    page.click('#commit')
    expect(page.locator('#dialog')).not_to_be_visible()
    page.click('#next')
    page.click('#library')
    page.click('#mine')
    page.locator('#list .entry').filter(has_text=expected['name']).locator('button').first.click()
    assert score(page) == expected
    print('Recorded planet removal, surviving note ownership and reopening the edited system passed')


def transfers(browser, page, folder, piece):
    saved = export(page, 'json', folder)
    assert json.loads(saved.read_text()) == dict(orbita=1, score=piece)
    check_midi(page, folder, piece)
    page.click('#solo')
    check_midi(page, folder, score(page))
    page.click('#solo')
    assert score(page) == piece
    with wave.open(str(export(page, 'wav', folder))) as sound:
        assert sound.getnchannels() == 2 and sound.getsampwidth() == 2
        assert sound.getnframes() == 15 * sound.getframerate()
        samples = array.array('h', sound.readframes(sound.getnframes()))
        assert max(map(abs, samples)) > 1000
    message = 'Партия <вместе> & по кругу'
    card = export(page, 'html', folder, message)
    page.close()
    with browser.new_context(offline=True) as fresh:
        other = open_test(fresh, card.as_uri())
        assert json.loads(other.text_content('#letter'))['score'] == piece
        assert other.text_content('#message') == message
        playback(other, '#listen-card', '#play-icon', piece)
        other.keyboard.down('Numpad1')
        expect(other.locator('#pads .held')).to_have_count(1)
        other.keyboard.up('Numpad1')
        other.close()
        instrument = open_test(fresh)
        invalid = json.loads(saved.read_text())
        invalid['score']['loop']['notes'][0]['id'] = 999
        initial = score(instrument)
        instrument.click('#library')
        instrument.set_input_files('#open-file', dict(name='invalid.json', mimeType='application/json',
                                                      buffer=json.dumps(invalid).encode()))
        expect(instrument.locator('#import-error')).to_be_visible()
        assert score(instrument) == initial
        instrument.click('#dismiss')
        for file in [saved, card]:
            instrument.click('#next')
            assert 'loop' not in score(instrument)
            instrument.click('#library')
            instrument.set_input_files('#open-file', file)
            expect(instrument.locator('#dialog')).not_to_be_visible()
            expect(instrument.locator('#looper')).to_be_visible()
            assert score(instrument) == piece
            playback(instrument, '#play', '#play', piece)
        remove_and_save(instrument, piece)
    print('Solo/mixed MIDI, WAV, JSON, playable postcard and repeated playback after import passed')


if __name__ == '__main__':
    scratch = ROOT / '.scratch' / 'e2e'
    scratch.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=scratch) as temp, sync_playwright() as pw:
        with pw.chromium.launch(args=['--mute-audio']) as browser, browser.new_context(offline=True) as ctx:
            print('Chromium', browser.version)
            page = open_test(ctx)
            keys(page)
            glissando(page)
            record(page)
            edit(page)
            saved_piece = save_and_reopen(page)
            transfers(browser, page, Path(temp), saved_piece)
    assert not ERRORS, ERRORS
    assert not NETWORK, NETWORK
    print('No JS errors or external requests')
