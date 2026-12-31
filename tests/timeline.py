"""Check the real playback cursor and controls through a hidden scene."""
from playwright.sync_api import sync_playwright,expect
from browser import ROOT,open_test,NETWORK,ERRORS
from listening import seek,queue
from touch_audio import until

HOOK="""()=>{
  const tick=OrbitaListening.prototype.tick;
  OrbitaListening.prototype.tick=function(...args){
    window.listener=this;
    return tick.apply(this,args);
  };
  const roll=OrbitaRoll.prototype.tick;
  OrbitaRoll.prototype.tick=function(...args){
    window.editor=this;
    return roll.apply(this,args);
  };
  window.draws=0;
  const draw=OrbitaScene.prototype.draw;
  OrbitaScene.prototype.draw=function(...args){
    draws++;
    return draw.apply(this,args);
  };
  window.position=()=>{
    const s=document.getElementById('seek'),w=s.parentElement;
    const time=listener.clock.seconds;
    const offset=parseFloat(getComputedStyle(w,'::after').left);
    return {t:time,value:s.valueAsNumber,beat:editor.position,
       rate:listener.clock.rate,x:offset,w:w.getBoundingClientRect().width,
       max:+s.max,clock:document.getElementById('clock').textContent};
  };
}"""


def check(ctx,mobile):
    path=ROOT/('en' if mobile else '')/'index.html'
    native='player' if mobile else 'live'
    p=open_test(ctx,path.as_uri()+'?audio='+native+'&auto=off#night')
    click=p.tap if mobile else p.click
    p.evaluate(HOOK)
    click('#play')
    p.wait_for_selector('body.on-air')
    expect(p.locator('#play')).to_have_attribute('data-output','media' if mobile else 'live')
    click('#play')
    p.wait_for_selector('body.on-air',state='detached')
    until(p,'!!window.editor&&!!window.listener')
    box=p.locator('.wave').bounding_box()
    for target in [.01,.17,.5,.75,.98]:
        x,y=box['x']+box['width']*target,box['y']+box['height']*.5
        if mobile:p.touchscreen.tap(x,y)
        else:p.mouse.click(x,y)
        until(p,'Math.abs(editor.position-listener.clock.beat)<.00001')
        data=p.evaluate('position()')
        assert abs(data['x']-target*box['width'])<1.1,data
        assert abs(data['value']-data['t'])<.026,data
        assert abs(data['beat']/data['rate']-data['t'])<.00001,data
        seconds=int(data['t'])
        assert data['clock']==f'{seconds//60:02d}:{seconds%60:02d}',data
    p.focus('#seek')
    p.keyboard.press('Home')
    p.keyboard.press('ArrowRight')
    assert float(p.input_value('#seek'))==.05
    p.keyboard.press('q')
    # At 92 BPM the conversion to beats and back gives a value just below
    # 15 or 60. Both clocks must still show the exact selected second.
    for t,text in [(15.95,'0:15'),(15,'0:15'),(60,'1:00'),(59.95,'0:59')]:
        seek(p,t,'#q-seek')
        assert float(p.input_value('#seek'))==float(p.input_value('#q-seek'))==t
        expect(p.locator('#clock')).to_have_text(text.zfill(5),timeout=1500)
        expect(p.locator('#q-elapsed')).to_have_text(text,timeout=1500)
    p.click('#dismiss')
    seek(p,float(p.get_attribute('#seek','max'))-.95)
    p.keyboard.press('z')
    expect(p.locator('#field')).to_be_hidden()
    p.evaluate('draws=0')
    click('#play')
    until(p,"JSON.parse(localStorage['orbita.v1.queue']).index===1")
    until(p,'listener.clock.playing && editor.position>.2')
    assert queue(p)['index']==1
    assert p.evaluate('draws')==0
    assert p.evaluate('Math.abs(editor.position-listener.clock.beat)<1')
    expect(p.locator('#head')).to_be_visible()
    p.keyboard.press('Escape')
    until(p,'draws>0')
    expect(p.locator('#field')).to_be_visible()
    click('#play')
    p.keyboard.press('Escape')
    until(p,'Math.abs(editor.position-listener.clock.beat)<.00001')
    data=p.evaluate('position()')
    assert abs(data['value']-data['t'])<.026,data
    assert abs(data['x']-data['w']*data['t']/data['max'])<.5,data
    assert not NETWORK and not ERRORS,(ERRORS,NETWORK)
    print(native,'real pointer accuracy, clock, queue, zoom and automatic transition passed')


if __name__=='__main__':
    args=['--mute-audio','--autoplay-policy=document-user-activation-required']
    with sync_playwright() as pw,pw.chromium.launch(args=args) as b:
        for mobile in [False,True]:
            w,h=(390,844) if mobile else (1150,780)
            with b.new_context(offline=True,is_mobile=mobile,has_touch=mobile,
                    viewport=dict(width=w,height=h)) as c:
                check(c,mobile)
