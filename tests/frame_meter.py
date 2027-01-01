"""Opt-in frame statistics stay on the device and never run their own animation."""
from playwright.sync_api import sync_playwright,expect
from browser import ROOT,ERRORS
from media import page,files,IPHONE,started
from language import RU,EN
from touch_audio import until


def frames(b,english):
    small=(320,568) if english else (402,637)
    with b.new_context(is_mobile=True,has_touch=True,user_agent=IPHONE,
                       viewport=dict(zip(('width','height'),small))) as c:
        paths=files(c)
        root=EN if english else RU
        p=page(c,root+'?scene=planet&auto=off&fps=1&audio=player#night')
        label=p.locator('#scenes span')
        expect(label).to_have_class('metering')
        assert p.evaluate('!document.querySelector("#scenes span").textContent.includes("FPS")')
        p.tap('#listen-start')
        started(p)
        until(p,'document.querySelector("#scenes span").textContent.includes("FPS")')
        for s in ('#scenes','#world-name','#world-back','#world-next','#world-reset','#world-in','#world-out'):
            assert p.locator(s).evaluate("""b=>{
                const r=b.getBoundingClientRect();
                return r.left>=0&&r.right<=innerWidth+1&&b.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
            }"""),s
        p.keyboard.press('Shift+X')
        until(p,'document.querySelector("#field").dataset.scene==="galaxy"')
        p.wait_for_timeout(2650)
        p.tap('#scenes')
        p.tap('#fps-open')
        table=p.locator('#frame-report')
        expect(table).to_be_visible()
        rows=table.locator('tbody tr')
        assert rows.count()==3,table.inner_text()
        assert 'Transitions' in table.inner_text() if english else 'Переходы' in table.inner_text()
        assert 'Night Line' not in table.inner_text() and 'Ночная линия' not in table.inner_text()
        assert p.locator('#dialog').evaluate('el=>el.scrollWidth===el.clientWidth')
        assert p.evaluate('!Object.keys(localStorage).some(k=>/fps|meter|stats/i.test(k))')
        p.tap('#fps-reset')
        expect(table.locator('table')).to_have_count(0)
        p.tap('#fps-back')
        p.tap('#fps-open')
        p.tap('#fps-off')
        assert 'fps=' not in p.url and 'audio=player' in p.url
        expect(p.locator('#fps-open')).to_have_count(0)
        expect(label).not_to_have_class('metering')
        p.keyboard.press('Escape')
        started(p)
        p.tap('#play')
        p.reload()
        p.tap('#scenes')
        expect(p.locator('#fps-open')).to_have_count(0)
        assert set(paths)=={'night-en.m4a' if english else 'night.m4a'}
        print('Local frame rate, entry, transitions, reset and removal',small)


if __name__=='__main__':
    with sync_playwright() as pw,pw.chromium.launch(args=['--mute-audio']) as b:
        for en in (False,True):frames(b,en)
        assert not ERRORS,ERRORS
