"""Offline interaction tests for the detailed roll, keyboard game and gestures."""
from playwright.sync_api import sync_playwright, expect
from browser import open_test, state, ERRORS, NETWORK


def notes(page):
    return state(page)['score'].get('loop', {}).get('notes', [])


def compose(page):
    keys = page.keyboard
    before = state(page)['score']
    keys.press('p')
    expect(page.locator('#step-mode')).to_have_attribute('aria-pressed','true')
    keys.down('1')
    keys.down('3')
    keys.up('1')
    keys.down('Numpad5')
    keys.up('3')
    assert notes(page) == []
    keys.up('Numpad5')
    chord = [{'id': i, 'beat': 0} for i in [0,2,4]]
    assert notes(page) == chord
    keys.press('ArrowRight')
    keys.press('2')
    assert notes(page) == chord+[{'id': 1, 'beat': .5}]
    page.click('#rest')
    page.locator('#pads .pad').nth(3).click()
    assert notes(page)[-1] == {'id': 3, 'beat': 1}
    keys.press('Space')
    expect(page.locator('#step-mode')).to_have_attribute('aria-pressed','false')
    expect(page.locator('#play')).to_have_attribute('aria-label','Пауза')
    keys.press('Space')
    keys.press('Control+z')
    keys.press('Control+z')
    assert notes(page) == chord
    keys.press('Control+z')
    assert state(page)['score'] == before
    keys.press('l')
    page.click('#reset')
    print('Untimed chord entry, mixed key releases, rests and undo passed')


def grid(page):
    keys = page.keyboard
    keys.press('z')
    canvas = page.locator('#piano-roll')
    expect(canvas).to_be_focused()
    expect(page.locator('#field')).to_be_hidden()
    expect(page.locator('#part-range')).to_have_text('Доли 1–8 из 8')
    keys.press('Home')
    keys.press('Enter')
    assert notes(page) == [{'id': 0, 'beat': 0}]
    keys.press('Shift+ArrowDown')
    keys.press('Shift+ArrowRight')
    assert notes(page) == [{'id': 1, 'beat': .25}]
    keys.press('ArrowDown')
    keys.press('Enter')
    keys.press('Shift+ArrowUp')
    assert notes(page) == [{'id': 1, 'beat': .25}, {'id': 2, 'beat': .25}]
    keys.press('Delete')
    assert notes(page) == [{'id': 1, 'beat': .25}]
    keys.press('Control+z')
    assert notes(page) == [{'id': 1, 'beat': .25}, {'id': 2, 'beat': .25}]
    page.select_option('#loop-length', '32')
    canvas.focus()
    keys.press('PageDown')
    expect(page.locator('#part-range')).to_have_text('Доли 9–16 из 32')
    keys.press('Enter')
    assert notes(page)[-1] == {'id': 2, 'beat': 8}
    keys.press('Shift+ArrowLeft')
    assert notes(page)[-1] == {'id': 2, 'beat': 7.75}
    expect(page.locator('#part-range')).to_have_text('Доли 1–8 из 32')
    keys.press('End')
    keys.press('Enter')
    assert notes(page)[-1]['beat'] == 31.75
    expect(page.locator('#part-range')).to_have_text('Доли 25–32 из 32')
    page.click('#follow')
    expect(page.locator('#part-range')).to_have_text('Доли 1–8 из 32')
    keys.press('Escape')
    expect(page.locator('#field')).to_be_visible()
    expect(page.locator('#looper')).to_be_visible()
    initial = state(page)['score']
    keys.press('b')
    expect(page.locator('#metro')).to_have_attribute('aria-pressed', 'true')
    keys.press('Space')
    expect(page.locator('#clock')).to_have_text('00:01')
    keys.press('Space')
    keys.press('l')
    expect(page.locator('#metro')).to_have_attribute('aria-pressed', 'false')
    assert state(page)['score'] == initial
    print('Paged editing, moving notes, collision protection, undo and metronome passed')


def touch(ctx):
    page = open_test(ctx)
    page.tap('#loop-open')
    page.select_option('#loop-length', '32')
    page.tap('#roll-zoom')
    expect(page.locator('#part-range')).to_have_text('Доли 1–2 из 32')
    canvas = page.locator('#piano-roll')
    box = canvas.bounding_box()
    width, height = box['width'], box['height']
    # Coordinates are deliberately inside cells, never directly on a grid line.
    assert width > 330 and height > 370
    def cell(col, row):
        return {'x': 49+(col+.45)*(width-49)/8, 'y': 25+(row+.5)*(height-25)/6}

    canvas.tap(position=cell(0, 0))
    assert notes(page) == [{'id': 0, 'beat': 0}]
    canvas.tap(position=cell(0, 0))
    assert notes(page) == []
    page.tap('#part-next')
    canvas.tap(position=cell(6, 3))
    assert notes(page) == [{'id': 3, 'beat': 3.5}]
    first, last = cell(6, 3), cell(4, 5)
    page.mouse.move(box['x']+first['x'],box['y']+first['y'])
    page.mouse.down()
    page.mouse.move(box['x']+last['x'],box['y']+last['y'],steps=10)
    page.mouse.up()
    assert notes(page) == [{'id': 5, 'beat': 3}]
    page.keyboard.press('Control+z')
    assert notes(page) == [{'id': 3, 'beat': 3.5}]
    page.tap('#roll-zoom')
    page.tap('#loop-open')
    assert page.locator('#looper').is_hidden()
    # Two independent fingers must both play, and release independently.
    page.tap('#record')
    points = []
    for index in [1, 4]:
        b = page.locator('.pad').nth(index).bounding_box()
        points.append(dict(x=b['x']+b['width']/2, y=b['y']+b['height']/2, id=index))
    cdp = ctx.new_cdp_session(page)
    cdp.send('Input.dispatchTouchEvent', dict(type='touchStart', touchPoints=points))
    expect(page.locator('.pad.pressed')).to_have_count(2)
    cdp.send('Input.dispatchTouchEvent', dict(type='touchEnd', touchPoints=[]))
    expect(page.locator('.pad.pressed')).to_have_count(0)
    page.tap('#record')
    assert sorted(n['id'] for n in notes(page)) == [1, 3, 4]
    page.close()
    print('Touch cell editing, mouse drag, simultaneous screen keys and release passed')


def game(page):
    keys = page.keyboard
    page.click('#reset')
    page.locator('#bpm').press('End')
    page.click('#keyboard')
    page.click('#start-echo')
    expect(page.locator('#echo-desk')).to_be_visible()
    before = state(page)['score']
    keys.press('Digit1')
    assert state(page)['score'] == before
    for level in range(1, 6):
        expect(page.locator('#echo-memory span')).to_have_count(level+2)
        expect(page.locator('#echo-hint')).to_be_enabled(timeout=9000)
        expected = []
        for i in range(level+2):
            keys.press('?')
            hint = page.locator('.pad.chosen')
            expect(hint).to_have_count(1)
            key = hint.locator('kbd').inner_text()
            if i == 1 and level == 1:
                keys.press('Digit2' if key == '1' else 'Digit1')
                expect(page.locator('#echo-memory .wrong')).to_have_count(1)
                expect(page.locator('#echo-memory .correct')).to_have_count(1)
            expected.append(before['planets'][int(key)-1]['id'])
            keys.press('Digit'+key)
            expect(page.locator('#echo-memory .correct')).to_have_count(i+1)
        expect(page.locator('#echo-take')).to_be_visible()
        assert state(page)['score'] == before
        if level < 5:
            keys.press('Space')
    keys.press('t')
    expect(page.locator('#echo-desk')).to_be_hidden()
    expect(page.locator('#play')).to_have_attribute('aria-label','Пауза')
    assert len(notes(page)) >= len(before['loop']['notes'])
    assert all(n in notes(page) for n in before['loop']['notes'])
    assert set(expected).issubset({n['id'] for n in notes(page)})
    keys.press('Space')
    keys.press('Control+z')
    assert state(page)['score'] == before
    keys.press('e')
    page.click('#ear')
    expect(page.locator('#ear')).to_have_attribute('aria-pressed','true')
    expect(page.locator('#echo-memory .correct').first).to_have_text('♪',timeout=4000)
    keys.press('Escape')
    expect(page.locator('#echo-desk')).to_be_hidden()
    assert state(page)['score'] == before
    print('Five rounds of Echo, hints, mistake, merge, undo and listening mode passed')


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=['--mute-audio'])
        context = browser.new_context(viewport=dict(width=1280,height=800),offline=True)
        page = open_test(context)
        compose(page)
        grid(page)
        game(page)
        context.close()
        mobile = browser.new_context(viewport=dict(width=390,height=844),offline=True,
                                     is_mobile=True,has_touch=True,reduced_motion='reduce')
        touch(mobile)
        mobile.close()
        browser.close()
        assert not ERRORS, ERRORS
        assert not NETWORK, NETWORK
        print('No JS errors or external requests')
