"""Instrument preview, grouping, playback and export in both offline editions."""
from pathlib import Path
from tempfile import TemporaryDirectory
import array
import json
import wave
from playwright.sync_api import sync_playwright, expect
from browser import ROOT, open_test, state, export, ERRORS, NETWORK
from listening import queue, seek, playback, title
from language import english

URL=(ROOT/'index.html').as_uri()
EN=(ROOT/'en/index.html').as_uri()


def chosen(p,selector,value=True):
    expect(p.locator(selector)).to_have_attribute('aria-pressed',str(value).lower())


def inspect(p):
    p.evaluate("""()=>{
        const play=OrbitaAudio.prototype.play;
        window.strikes=[];
        OrbitaAudio.prototype.play=function(ev,time){
            strikes.push({voice:ev.voice,id:ev.id,midi:ev.midi,scheduled:time!==undefined});
            return play.call(this,ev,time)
        }
    }""")


def manual(p):
    return p.evaluate('strikes.filter(n=>!n.scheduled)')


def preview(browser,folder):
    ctx=browser.new_context(offline=True,viewport=dict(width=1280,height=800))
    p=open_test(ctx,URL+'#sounds')
    assert not p.evaluate('location.hash')
    playback(p,False)
    inspect(p)
    before=queue(p)
    assert state(p) is None and before['active']
    expect(p.locator('#sound-list button')).to_have_count(8)
    expect(p.locator('#sound-planets button')).to_have_count(8)
    expect(p.locator('#sound-apply')).to_be_disabled()
    for i in range(8):
        p.click('#sound-'+str(i))
        chosen(p,'#sound-'+str(i))
    notes=manual(p)
    assert [n['voice'] for n in notes]==list(range(8))
    assert len({n['midi'] for n in notes})==1 and {n['id'] for n in notes}=={0}
    p.keyboard.press('Numpad2')
    chosen(p,'#sound-planet-1')
    p.keyboard.press('ArrowLeft')
    chosen(p,'#sound-7')
    p.keyboard.press('ArrowUp')
    chosen(p,'#sound-5')
    p.keyboard.press('ArrowRight')
    chosen(p,'#sound-6')
    p.keyboard.press('ArrowDown')
    chosen(p,'#sound-0')
    p.keyboard.press('m')
    expect(p.locator('#sound-volume')).to_have_attribute('aria-label','Включить звук')
    p.click('#sound-volume')
    p.click('#sound-set-0')
    p.click('#sound-compare')
    chosen(p,'#sound-compare')
    chosen(p,'#sound-0')
    expect(p.locator('#sound-apply')).to_be_disabled()
    p.click('#sound-compare')
    chosen(p,'#sound-5')
    p.click('#sound-reset')
    chosen(p,'#sound-0')
    expect(p.locator('#sound-apply')).to_be_disabled()
    p.click('#sound-set-1')
    chosen(p,'#sound-7')
    p.keyboard.press('Escape')
    expect(p.locator('#dialog')).to_be_hidden()
    assert queue(p)==before and state(p) is None
    expect(p.locator('#undo')).to_be_disabled()
    p.keyboard.press('i')
    p.click('#sound-set-2')
    p.evaluate('strikes.length=0')
    for key in '12345678':
        p.keyboard.press(key)
    voices=[n['voice'] for n in manual(p)]
    assert sorted(voices)==list(range(8))
    p.click('#sound-apply')
    draft=state(p)
    assert draft['origin']=='studio' and draft['dirty']
    assert [planet['voice'] for planet in draft['score']['planets']]==voices
    assert not queue(p)['active'] and queue(p)['items']==before['items']
    p.keyboard.press('Control+z')
    expect(p.locator('#undo')).to_be_disabled()
    assert queue(p)['active']
    p.keyboard.press('Control+Shift+z')
    assert state(p)==draft and not queue(p)['active']
    p.reload()
    assert state(p)==draft
    data=export(p,'json',folder)
    assert json.loads(data.read_text())['score']==draft['score']
    mid=export(p,'mid',folder).read_bytes()
    for program in (73,32,11):
        assert any(bytes([0xc0+i,program]) in mid for i in range(16))
    with wave.open(str(export(p,'wav',folder))) as w:
        samples=array.array('h',w.readframes(w.getnframes()))
        assert 1000<max(map(abs,samples))<32000 and samples[-2:]==array.array('h',[0,0])
    card=export(p,'html',folder)
    other=open_test(ctx,card.as_uri())
    assert other.evaluate("JSON.parse(document.getElementById('letter').textContent).score")==draft['score']
    other.click('#listen-card')
    expect(other.locator('#play-label')).to_have_text('Пауза')
    other.close()
    ctx.close()
    print('Eight distinct voices, keyboard audition, A/B, one-step undo, reload and four exports passed')


def boundary(browser):
    ctx=browser.new_context(offline=True,viewport=dict(width=1200,height=740))
    p=open_test(ctx)
    old=state(p)
    p.evaluate("location.hash='album'")
    title(p,'Тихая вода')
    if p.get_attribute('#play','aria-label')=='Пауза':
        p.keyboard.press('Space')
    seek(p,53)
    inspect(p)
    p.click('#instruments')
    p.click('#sound-set-2')
    p.keyboard.press('Space')
    playback(p,True)
    p.wait_for_timeout(980)
    assert p.evaluate('strikes.some(n=>n.scheduled&&n.id===7&&n.voice===6)'),p.evaluate('strikes')
    p.keyboard.press('Space')
    playback(p,False)
    title(p,'Тихая вода')
    p.keyboard.press('i')
    expect(p.locator('#dialog')).to_be_hidden()
    assert state(p)==old and 0<=queue(p)['position']<4
    seek(p,53)
    p.keyboard.press('Space')
    title(p,'Бумажный змей')
    assert state(p)==old and queue(p)['index']==1
    p.keyboard.press('i')
    p.click('#sound-set-0')
    p.evaluate("location.hash='track=missing'")
    chosen(p,'#sound-set-0')
    p.evaluate("location.hash='track=polar'")
    expect(p.locator('#dialog')).to_be_hidden()
    title(p,'Полярная ночь')
    assert state(p)==old
    p.evaluate("location.hash='studio'")
    title(p,old['score']['name'])
    assert state(p)==old
    ctx.close()
    print('Track boundary preview, queue continuation, incoming links and preservation of the draft passed')


def mobile(browser):
    ctx=browser.new_context(offline=True,has_touch=True,is_mobile=True,viewport=dict(width=390,height=844))
    p=open_test(ctx,EN+'#studio')
    p.keyboard.press('Shift+3')
    p.tap('#voice-browser')
    chosen(p,'#sound-planet-2')
    p.tap('#sound-6')
    p.tap('#sound-apply')
    expect(p.locator('#voice')).to_have_value('6')
    p.keyboard.press('Escape')
    saved=state(p)
    p.evaluate("localStorage.setItem('orbita.v1.keyboard','1')")
    p.reload()
    p.tap('#instruments')
    p.keyboard.press('f')
    chosen(p,'#sound-planet-3')
    p.tap('#sound-set-1')
    english(p)
    p.tap('#dismiss')
    assert state(p)==saved
    p.goto(EN+'#album')
    expect(p.locator('#title')).to_have_text('Still Water')
    p.tap('#instruments')
    p.tap('#sound-set-2')
    english(p)
    for w,h in [(320,568),(390,844),(568,320),(667,375),(844,390),(721,720),(1011,700),(1440,900)]:
        p.set_viewport_size(dict(width=w,height=h))
        assert p.evaluate("""()=>{
            const root=document.querySelector('#dialog');
            const r=q=>document.querySelector(q).getBoundingClientRect();
            const crosses=(a,b)=>a.left<b.right-1&&b.left<a.right-1&&a.top<b.bottom-1&&b.top<a.bottom-1;
            return root.scrollWidth<=root.clientWidth+1&&root.scrollHeight<=root.clientHeight+1&&
              !crosses(r('.tools-left'),r('#pads'))&&!crosses(r('#pads'),r('.tools-right'))&&
              !crosses(r('.tools-left'),r('.tools-right'))&&
              [...document.querySelectorAll('#sounds button')].every(b=>{
                const rect=b.getBoundingClientRect();
                return rect.top>=0&&rect.bottom<=innerHeight+1&&rect.left>=0&&rect.right<=innerWidth+1&&
                  b.scrollWidth<=b.clientWidth+1;
              })
        }"""),(w,h)
    p.reload()
    expect(p.locator('#dialog')).to_be_hidden()
    assert state(p)==saved and queue(p)['active']
    ctx.close()
    print('English touch panel, planet settings, letter layout and eight screen sizes passed')


if __name__=='__main__':
    with TemporaryDirectory() as tmp,sync_playwright() as pw:
        with pw.chromium.launch(args=['--mute-audio','--autoplay-policy=user-gesture-required']) as browser:
            preview(browser,Path(tmp))
            boundary(browser)
            mobile(browser)
    assert not ERRORS and not NETWORK,(ERRORS,NETWORK)
