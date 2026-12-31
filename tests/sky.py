"""Live orbit projection, view controls and exported artwork, without a network."""
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright, expect
from browser import open_test, state, export, ERRORS, NETWORK


def position(p):
    return p.locator('#bodies button').evaluate_all("""buttons=>buttons.map(b=>{
        const body=b.getBoundingClientRect(), field=b.closest('#field').getBoundingClientRect()
        return [body.left+body.width/2-field.left-field.width/2,
                body.top+body.height/2-field.top-field.height/2]
    })""")


def frame(p):
    p.evaluate('new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok(true))))')


def inspect(browser, folder):
    ctx=browser.new_context(viewport=dict(width=1280,height=800),offline=True)
    p=open_test(ctx)
    first=state(p)
    start=position(p)
    p.keyboard.press('o')
    expect(p.locator('#overhead')).to_have_attribute('aria-pressed','true')
    p.wait_for_timeout(1070)
    top=position(p)
    # Cassiopeia's last planet is almost at the left extremity of the ring.
    assert abs(top[-1][0])<abs(start[-1][0])*.65
    assert state(p)==first
    p.click('#lights')
    p.click('#nebula')
    p.keyboard.press('Escape')
    p.reload()
    expect(p.locator('#nebula')).to_have_attribute('aria-pressed','false')
    expect(p.locator('#overhead')).to_have_attribute('aria-pressed','true')
    frame(p)
    assert position(p)==top
    assert state(p)==first
    # In top view the opposite projected position is half an orbit away.
    field=p.locator('#field').bounding_box()
    cx=field['x']+field['width']/2
    cy=field['y']+field['height']/2
    x,y=top[-1]
    p.mouse.move(cx+x,cy+y)
    p.mouse.down()
    p.mouse.move(cx-x,cy-y,steps=8)
    p.mouse.up()
    assert state(p)['score']['planets'][-1]['offset']==2
    p.click('#undo')
    assert state(p)['score']==first['score']
    p.click('#lights')
    p.click('[data-effect="trails"]')
    card=export(p,'html',folder)
    other=open_test(ctx,card.as_uri())
    obj=other.evaluate("JSON.parse(document.getElementById('letter').textContent)")
    assert obj['view']==dict(overhead=True,nebula=False) and obj['effect']=='trails'
    assert obj['score']==first['score']
    other.close()
    # Record real export parameters while rendering the preview.
    p.evaluate("""()=>{
        const create=OrbitaMovie.create;
        OrbitaMovie.create=config=>{window.movieView=config.camera;return create(config)};
    }""")
    p.click('#export')
    p.click('[data-type=video]')
    if not p.locator('#film-poster').is_hidden():
        expect(p.locator('#download')).to_be_enabled(timeout=10000)
        assert p.evaluate('window.movieView')==obj['view']
    p.keyboard.press('Escape')
    for _ in range(3):
        p.keyboard.press('o')
        p.wait_for_timeout(100)
    p.wait_for_timeout(975)
    assert position(p)==start
    ctx.close()
    print('Camera, reversed transition, preserved rhythm, orbit picking, postcard and movie settings passed')


def reduced(browser):
    ctx=browser.new_context(viewport=dict(width=390,height=844),is_mobile=True,has_touch=True,
                            offline=True,reduced_motion='reduce')
    p=open_test(ctx)
    before=position(p)
    p.tap('#lights')
    p.tap('#overhead')
    frame(p)
    top=position(p)
    assert top!=before
    p.wait_for_timeout(365)
    assert top==position(p)
    for w,h in [(320,568),(390,844),(844,390),(768,1024),(1280,720)]:
        p.set_viewport_size(dict(width=w,height=h))
        frame(p)
        for key in ['nebula','overhead']:
            p.locator('#'+key).scroll_into_view_if_needed()
            box=p.locator('#'+key).bounding_box()
            assert 0<=box['y']<h and box['x']+box['width']<w+1,(w,h,box)
        assert len(position(p))==6
    ctx.close()
    print('Reduced motion, touch controls and view menu at five sizes passed')


if __name__=='__main__':
    with TemporaryDirectory() as tmp,sync_playwright() as pw:
        with pw.chromium.launch(args=['--mute-audio']) as browser:
            inspect(browser,Path(tmp))
            reduced(browser)
    assert not ERRORS and not NETWORK,(ERRORS,NETWORK)
