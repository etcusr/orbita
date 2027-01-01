"""One set of player controls across the album, radio, roll and studio."""
from playwright.sync_api import sync_playwright,expect
from browser import ROOT,open_test,ERRORS,NETWORK
from listening import queue
from touch_audio import until,IPHONE

PROBE="""()=>{
    window.controls='play clock reset volume mute prev next'.split(' ').map(id=>document.getElementById(id));
    window.actions=[];
    const clock=OrbitaTransport.prototype;
    for(const method of ['play','pause','sync']) {
        const run=clock[method];
        clock[method]=function(...args){actions.push(method);return run.apply(this,args)};
    }
}"""


CHECK="""ids=>{
    const names=ids||'sleeve title play prev next listen-start clock seek song-time reset repeat volume mute like less scenes world-name world-next world-back world-reset world-in world-out record loop-open key space bpm';
    const boxes=[],problems=[];

    for(const id of names.split(' ')) {
        const el=document.getElementById(id);
        const b=el.getBoundingClientRect();
        if(!b.width) {
            if(id!=='listen-start'&&!id.startsWith('world-'))problems.push([id,'hidden']);
            continue;
        }
        if(b.width<(id==='seek'?52:id==='volume'?30:19)||b.height<12||b.left<-1||b.right>innerWidth+1||b.top<0||b.bottom>innerHeight+1)problems.push([id,'bounds',Math.round(b.left),Math.round(b.width),Math.round(b.height),Math.round(b.bottom)]);
        for(const [key,r] of boxes){
            if (Math.min(b.right,r.right)-Math.max(b.left,r.left)>1.2&&Math.min(b.bottom,r.bottom)-Math.max(b.top,r.top)>1.2)problems.push([id,'overlap',key]);
        }
        boxes.push([id,b]);
        if(id!=='title'&&id!=='clock'&&id!=='song-time') {
           const touch=document.elementFromPoint(b.left+b.width*.5,b.top+.5*b.height);
           if(!touch||!el.contains(touch))problems.push([id,'obscured',touch?.id||touch?.parentElement.id||touch?.tagName]);
        }
    }
    const key=document.getElementById('key');
    if(key.scrollWidth>key.clientWidth+4)problems.push(['key',key.scrollWidth-key.clientWidth]);
    const title=document.getElementById('title');
    if(title.scrollWidth>title.clientWidth+1)problems.push(['clipped title',title.scrollWidth-title.clientWidth]);
    if(document.documentElement.scrollWidth>innerWidth)problems.push(['overflow']);
    return problems;
}"""

def resize(browser,en):
    sizes=[(320,568),(375,812),(390,844),(568,320),(720,430),(768,1024),(844,390),
           (970,510),(915,640),(980,550),(1140,700),(1280,720),(1440,900)]
    with browser.new_context(offline=True,has_touch=True,is_mobile=True,user_agent=IPHONE,
                             reduced_motion='reduce',viewport=dict(width=390,height=844)) as c:
        path=ROOT/('en' if en else '')/'index.html'
        p=c.new_page()
        p.on('pageerror',lambda error:ERRORS.append(str(error)))
        p.on('request',lambda r:NETWORK.append(r.url) if r.url.startswith(('http:','https:')) else None)
        p.goto(path.as_uri()+'?auto=off&scene=planet#track=citrus')
        p.evaluate('document.fonts.ready')
        for state in ['ready','playing','paused']:
            for w,h in sizes:
                p.set_viewport_size(dict(width=w,height=h))
                issues=p.evaluate(CHECK)
                assert not issues,(en,w,h,state,issues)
            if state=='paused':break
            p.set_viewport_size(dict(width=390,height=844))
            p.tap('#listen-start' if state=='ready' else '#play')
            label=(['Pause','Play'] if en else ['Пауза','Играть'])[state!='ready']
            expect(p.locator('#play')).to_have_attribute('aria-label',label)
    assert not ERRORS and not NETWORK,(ERRORS,NETWORK)
    print('Player controls visible and reachable at',len(sizes),'window sizes',path.parent.name)


def placement(p,docked):
    missing=p.evaluate("""docked=>controls.filter(el=>{
        const arrows=['prev','next'].includes(el.id);
        const area=docked?'#track-line':arrows?'.title-row':'.desk';
        return document.querySelectorAll('#'+el.id).length!==1||!el.closest(area)||!el.isConnected;
    }).map(el=>el.id)""",docked)
    assert not missing,missing
    for name in ['play','clock','reset','volume','mute']:
        expect(p.locator('#'+name)).to_be_visible()


def check(ctx,mobile):
    path=ROOT/('en' if mobile else '')/'index.html'
    p=open_test(ctx,path.as_uri()+'?audio=live&auto=off'+('#radio' if mobile else '#night'))
    p.evaluate(PROBE)
    press=p.keyboard.press
    click=p.tap if mobile else p.click
    def playing(on):
        labels=['Play','Pause'] if mobile else ['Играть','Пауза']
        expect(p.locator('#play')).to_have_attribute('aria-label',labels[on])
    placement(p,True)
    target=p.locator('#listen-start').bounding_box()
    click('#listen-start')
    playing(True)
    # A second tap at the same spot must never skip to the next song.
    assert p.evaluate('b=>document.elementFromPoint(b.x+b.width/2,b.y+b.height/2).closest("button")?.id==="play"',target)
    click('#seek')
    until(p,'Number(document.querySelector("#seek").value)>8')
    click('#volume')
    level=p.input_value('#volume')
    assert 30<=int(level)<=70
    p.focus('#volume')
    press('l')
    placement(p,False)
    expect(p.locator('#volume')).to_be_focused()
    press('z')
    expect(p.locator('#expression')).to_be_visible()
    placement(p,False)
    click('#mute')
    assert p.input_value('#volume')=='0'
    click('#mute')
    press('z')
    press('l')
    for _ in range(3):
        press('l')
        press('l')
    placement(p,True)
    assert p.input_value('#volume')==level and float(p.input_value('#seek'))>8
    assert p.evaluate('actions.splice(0)')==['play']
    click('#reset')
    until(p,'Number(document.querySelector("#seek").value)<3')
    p.focus('#volume')
    press('f')
    click('#compact-play')
    playing(False)
    press('v')
    placement(p,True)
    click('#next')
    assert queue(p)['index']==1
    click('#prev')
    assert queue(p)['index']==0
    assert p.evaluate('actions.splice(0)')==['sync','pause','sync','sync']
    click('#play')
    playing(True)
    press('t')
    press('t')
    press('l')
    placement(p,False)
    assert not queue(p)['active']
    press('q')
    click('#q-play')
    click('#dismiss')
    placement(p,True)
    playing(True)
    assert queue(p)['active'] and p.input_value('#volume')==level
    assert p.evaluate('actions.splice(0)')==['play','sync']
    if mobile:
        click('#like')
        click('#less')
        assert queue(p)['index']==1
    else:
        press('Shift+8')
        expect(p.locator('#editor')).to_be_visible()
        click('#mute')
        assert p.input_value('#volume')=='0'
        click('#play')
        playing(False)
    assert not ERRORS and not NETWORK,(ERRORS,NETWORK)
    print('Shared player, focus, active playback and studio round trip passed',path.parent.name)


if __name__=='__main__':
    args=['--mute-audio','--autoplay-policy=document-user-activation-required']
    with sync_playwright() as pw,pw.chromium.launch(args=args) as browser:
        for mobile in [False,True]:
            size=(390,844) if mobile else (1200,800)
            with browser.new_context(offline=True,has_touch=mobile,is_mobile=mobile,
                    viewport=dict(width=size[0],height=size[1])) as ctx:
                check(ctx,mobile)
            resize(browser,mobile)
