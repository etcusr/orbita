"""Per-note editing on the offline studio page. Run python3 -B tests/expression.py."""
from playwright.sync_api import expect, sync_playwright
from browser import ROOT, ERRORS, NETWORK, open_test, state


def notes(page):
    return state(page)['score']['loop']['notes']


def fixture(page, events, grid=.25, length=8, drums=False):
    """Load a private draft, using the same validation path as a reload."""
    draft = state(page)
    draft.update(origin='studio', dirty=True)
    score = draft['score']
    if drums:
        score['planets'][1].update(voice=15, drum=38)
        score['planets'][2].update(voice=15)
    score['loop'] = dict(length=length, grid=grid, muted=False, solo=False, notes=events)
    page.evaluate("d => localStorage.setItem('orbita.v1.draft',JSON.stringify(d))", draft)
    page.reload()
    page.evaluate('document.fonts.ready')
    assert notes(page) == events


def zoom(page):
    # Observe the real audition event before it goes to the muted browser.
    page.evaluate("""() => {
        window.preview = [];
        const play = OrbitaAudio.prototype.play;
        OrbitaAudio.prototype.play = function(event, when) {
            if (when === undefined) preview.push(event);
            return play.call(this,event,when);
        };
    }""")
    page.keyboard.press('z')
    expect(page.locator('#expression')).to_be_visible()
    canvas = page.locator('#piano-roll')
    expect(canvas).to_be_focused()
    return canvas


def check_preview(page, event):
    page.wait_for_function("""n => {
        const s = JSON.parse(localStorage.getItem('orbita.v1.draft')).score;
        const p = s.planets.find(item=>item.id===n.id);
        const wanted = OrbitaScore.note(s,p,n.beat,undefined,n);
        return JSON.stringify(preview.at(-1))===JSON.stringify(wanted);
    }""", arg=event)


def keyboard(page):
    canvas = zoom(page)
    canvas.press('Home')
    canvas.press('Enter')
    canvas.press('Control+d')
    first = dict(id=0, beat=0)
    assert notes(page) == [first, dict(id=0, beat=.25)]
    for key in ['Alt+ArrowUp', 'Alt+ArrowRight', 'BracketLeft']:
        canvas.press(key)
    second = dict(id=0, beat=.25, shift=1, gate=1/3, strength=90)
    assert notes(page) == [first, second]
    check_preview(page, second)
    canvas.press('Shift+ArrowLeft')
    assert notes(page) == [first, second]

    page.select_option('#note-pitch', '7')
    page.select_option('#note-gate', '1.5')
    page.select_option('#note-strength', '43')
    edited = dict(second, shift=7, gate=1.5, strength=43)
    assert notes(page) == [first, edited]
    check_preview(page, edited)
    canvas.press('Control+z')
    assert notes(page) == [first, dict(edited, strength=90)]
    canvas.press('Control+Shift+z')
    assert notes(page) == [first, edited]

    # Arrows on a native picker change its value without moving the canvas.
    pitch = page.locator('#note-pitch')
    pitch.press('ArrowDown')
    assert notes(page) == [first, dict(edited, shift=8)]
    pitch.press('Escape')
    expect(canvas).to_be_focused()
    canvas.press('Alt+ArrowDown')
    canvas.press('Shift+ArrowDown')
    canvas.press('Shift+ArrowRight')
    moved = dict(edited, id=1, beat=.5)
    assert notes(page) == [first, moved]
    page.click('#note-copy')
    assert notes(page) == [first, moved, dict(moved, beat=.75)]
    page.click('#note-delete')
    assert notes(page) == [first, moved]
    canvas.press('Home')
    canvas.press('ArrowUp')
    canvas.press('Period')
    expect(page.locator('#note-strength')).to_have_value('43')
    page.select_option('#note-pitch', '0')
    page.select_option('#note-gate', '0')
    page.select_option('#note-strength', '100')
    assert notes(page) == [first, dict(id=1, beat=.5)]
    page.reload()
    assert notes(page) == [first, dict(id=1, beat=.5)]
    print('Pitch, duration, dynamics, preview, move, collision, duplicate, delete and undo passed')


def percussion(page):
    # Two notes in one visible cell must remain individually reachable.
    a = dict(id=0, beat=1/32, shift=-8, gate=.703125, strength=61, drum=39)
    neighbor = dict(id=0, beat=1/16, shift=5, gate=16, strength=43)
    fixture(page, [a, neighbor], grid=0, drums=True)
    canvas = zoom(page)
    canvas.press('Period')
    expect(page.locator('#note-gate')).to_have_value('16')
    canvas.press('Comma')
    expect(page.locator('#note-gate')).to_have_value('0.703125')
    canvas.press('Shift+ArrowDown')
    expect(page.locator('#note-pitch')).to_have_value('39')
    assert notes(page) == [dict(a, id=1), neighbor]
    for drum in [36, 38, 42, 46, 37, 39, 45, 51]:
        page.select_option('#note-pitch', str(drum))
        changed = dict(a, id=1, drum=drum)
        assert notes(page) == [changed, neighbor]
        check_preview(page, changed)
        assert page.evaluate('preview.at(-1).midi') == drum
    page.select_option('#note-gate', '0.03125')
    canvas.press('Shift+ArrowRight')
    moved = dict(a, id=1, drum=51, beat=5/32, gate=1/32)
    assert notes(page) == [neighbor, moved]
    canvas.press('Meta+d')
    duplicate = dict(moved, beat=9/32)
    assert notes(page) == [neighbor, moved, duplicate]
    page.select_option('#note-pitch', '0')
    page.wait_for_function('preview.at(-1).midi===38')
    canvas.press('Shift+ArrowDown')
    page.wait_for_function('preview.at(-1).midi===42')
    canvas.press('Alt+ArrowUp')
    page.wait_for_function('preview.at(-1).midi===46')
    assert notes(page) == [neighbor, moved, dict(duplicate, id=2, drum=46)]
    page.select_option('#grid', '0.25')
    page.click('#quantize')
    quantized = [dict(neighbor, beat=0), dict(moved, beat=.25), dict(duplicate, id=2, beat=.25, drum=46)]
    assert notes(page) == quantized
    page.reload()
    assert notes(page) == quantized
    print('Dense free-time notes, all GM kit pieces, inherited drums and metadata round trip passed')


def long_loop(page):
    a = dict(id=0, beat=0, shift=-5, gate=1/32)
    b = dict(id=0, beat=191.75, shift=12, gate=16, strength=83)
    fixture(page, [a, b], length=192)
    canvas = zoom(page)
    parts = page.locator('#part-list button')
    parts.first.press('End')
    expect(parts.last).to_be_focused()
    parts.last.press('ArrowRight')
    expect(parts.first).to_be_focused()
    canvas.press('End')
    canvas.press('Control+d')
    assert notes(page) == [a, dict(b, beat=.25), b]
    canvas.press('Control+z')
    assert notes(page) == [a, b]
    page.select_option('#loop-length', '128')
    assert notes(page) == [a, dict(b, beat=63.75)]
    for length in (144, 160, 192):
        page.select_option('#loop-length', str(length))
        assert notes(page) == [a, dict(b, beat=63.75)]

    full = [dict(id=0, beat=i/8) for i in range(1024)]
    fixture(page, full, length=128)
    canvas = zoom(page)
    canvas.press('Control+d')
    expect(page.locator('#notice')).to_contain_text('1024')
    assert notes(page) == full
    canvas.press('Alt+ArrowUp')
    assert notes(page) == [dict(full[0], shift=1)] + full[1:]
    print('Paged navigation, long loops, duplicate across the seam and the 1024-note limit passed')


def touch(ctx):
    page = open_test(ctx, (ROOT/'en/index.html').as_uri()+'#studio')
    first = dict(id=0, beat=0, gate=.25, shift=3)
    drum = dict(id=1, beat=.5, gate=1, drum=46)
    fixture(page, [first, drum], drums=True)
    page.tap('#roll-zoom')
    canvas = page.locator('#piano-roll')
    bounds = canvas.bounding_box()
    left, top = bounds['x']+49, bounds['y']+25
    beat = (bounds['width']-49)/2
    row = (bounds['height']-25)/len(state(page)['score']['planets'])

    def tap(x, y):
        page.touchscreen.tap(left+beat*x, top+row*(y+.5))

    tap(.6, 1)
    assert notes(page) == [first, drum]
    expect(page.locator('#note-pitch')).to_have_accessible_name('Drum sound')
    page.select_option('#note-pitch', '45')
    page.select_option('#note-strength', '52')
    updated = dict(drum, drum=45, strength=52)
    tap(.1, 0)
    page.tap('#note-raise')
    expect(page.locator('#note-pitch')).to_have_accessible_name('Note pitch')
    assert notes(page) == [dict(first, shift=4), updated]

    # Move the end cap with one finger. A cancelled gesture leaves no changes.
    cdp = ctx.new_cdp_session(page)
    def drag(end_type):
        for kind, x in [('touchStart', .25), ('touchMove', .75), (end_type, None)]:
            points = [] if x is None else [dict(x=left+x*beat, y=top+row-6, id=1)]
            cdp.send('Input.dispatchTouchEvent', dict(type=kind, touchPoints=points))
    drag('touchCancel')
    assert notes(page) == [dict(first, shift=4), updated]
    drag('touchEnd')
    assert notes(page) == [dict(first, shift=4, gate=.75), updated]
    page.keyboard.press('Control+z')
    assert notes(page) == [dict(first, shift=4), updated]
    page.tap('#note-copy')
    assert notes(page) == [dict(first, shift=4), dict(first, shift=4, beat=.25), updated]
    page.tap('#note-delete')
    assert notes(page) == [dict(first, shift=4), updated]
    tap(.6, 1)
    for width, height in [(320,568), (390,844), (667,375), (844,390)]:
        page.set_viewport_size(dict(width=width, height=height))
        for selector in ['#note-pitch', '#note-gate', '#note-strength', '#note-copy', '#note-delete']:
            box = page.locator(selector).bounding_box()
            assert box and 0 <= box['x'] <= width-box['width']+1, (width, selector, box)
            assert box['height'] >= 32 and 0 <= box['y'] <= height-box['height']+1
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    print('English touch selection, individual resizing, cancellation and small-screen controls passed')


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=['--mute-audio'])
        with browser.new_context(offline=True, viewport=dict(width=1280, height=800)) as ctx:
            page = open_test(ctx)
            keyboard(page)
            percussion(page)
            long_loop(page)
        with browser.new_context(offline=True, is_mobile=True, has_touch=True, reduced_motion='reduce',
                                 viewport=dict(width=390, height=844)) as ctx:
            touch(ctx)
        browser.close()
        assert not ERRORS, ERRORS
        assert not NETWORK, NETWORK
