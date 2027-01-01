"""The offline stage, gallery, gestures, score and exported camera in both editions."""
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright,expect
from browser import ROOT,open_test,export,state,ERRORS,NETWORK
from listening import playback,seek,queue
from sky import frame
import radio_transition as radio

RU=(ROOT/'index.html').as_uri()
EN=(ROOT/'en'/'index.html').as_uri()
SCENES=['orbits','galaxy','planet','aurora','nursery','ocean','horizon','rise']


def gallery(p):
    expect(p.locator('#gallery img.loaded')).to_have_count(len(SCENES))
    assert p.evaluate("OrbitaScene.names")==SCENES
    assert p.locator('#scene-list button').evaluate_all("bs=>bs.map(b=>b.id.slice(6))")==SCENES
    assert p.locator('#gallery img').evaluate_all("""images=>
        new Set(images.map(i=>i.src)).size===images.length &&
        images.every(i=>i.naturalWidth===510&&i.naturalHeight===300&&i.src.startsWith('data:image/'))""")
    en=p.evaluate("document.documentElement.lang==='en'")
    expect(p.locator('#scene-nursery span')).to_have_text('Stellar Nursery' if en else 'Звёздные ясли')
    expect(p.locator('#scene-ocean span')).to_have_text('Sea of Two Moons' if en else 'Океан двух лун')


def camera(p):
    return p.evaluate("JSON.parse(localStorage.getItem('orbita.v1.camera'))")


def scene(p,name):
    expect(p.locator('#field')).to_have_attribute('data-scene',name)
    if name=='orbits':
        expect(p.locator('#bodies button').first).to_be_visible()
        expect(p.locator('#world-zoom')).to_be_hidden()
    else:
        expect(p.locator('#bodies')).to_be_hidden()
        expect(p.locator('#world-zoom')).to_be_visible()


def painted(p,name):
    # A gallery poster can already be visible during the first decode.
    expect(p.locator('#field')).to_have_attribute('data-scene',name)
    expect(p.locator('#field')).to_have_attribute('aria-busy','false')
    if name=='nursery':
        assert p.evaluate('OrbitaNursery.loaded && OrbitaNursery.ready')
    assert p.locator('#sky').evaluate("""sky=>{
        const c=document.createElement('canvas').getContext('2d');
        c.drawImage(sky,0,0,96,60);
        return new Set(c.getImageData(0,0,96,60).data).size>30;
    }"""),name


def listen(p):
    playback(p,True)
    p.click('#play')
    playback(p,False)
    seek(p,18)
    before=queue(p)
    p.keyboard.press('c')
    expect(p.locator('#scene-orbits')).to_be_focused()
    gallery(p)
    p.keyboard.press('ArrowRight')
    expect(p.locator('#scene-galaxy')).to_be_focused()
    p.keyboard.press('ArrowDown')
    expect(p.locator('#scene-ocean')).to_be_focused()
    p.keyboard.press('ArrowLeft')
    expect(p.locator('#scene-nursery')).to_be_focused()
    p.keyboard.press('ArrowRight')
    p.keyboard.press('ArrowRight')
    expect(p.locator('#scene-horizon')).to_be_focused()
    p.keyboard.press('ArrowLeft')
    p.keyboard.press('ArrowUp')
    expect(p.locator('#scene-galaxy')).to_be_focused()
    p.select_option('#scene-speed','1.5')
    expect(p.locator('#scene-auto')).to_be_checked()
    expect(p.locator('#scene-period')).to_have_value('music')
    p.select_option('#scene-period','track')
    p.click('#scene-galaxy')
    scene(p,'galaxy')
    assert camera(p)['speed']==1.5 and camera(p)['automatic']
    p.keyboard.press('x')
    scene(p,'planet')
    expect(p.locator('#world-name')).to_have_text('Атлас')
    p.keyboard.press('4')
    assert camera(p)['planet']==3
    p.keyboard.press('[')
    assert camera(p)['planet']==2
    p.keyboard.press(']')
    expect(p.locator('#world-name')).to_have_text('Мира')
    p.keyboard.press('=')
    p.keyboard.press('=')
    assert camera(p)['zoom']>1.3
    p.press('body','-')
    assert 1.15<camera(p)['zoom']<1.17
    p.keyboard.press('0')
    assert camera(p)['zoom']==1
    assert queue(p)==before and state(p) is None
    p.keyboard.press('f')
    expect(p.locator('#viewfinder')).to_be_hidden()
    p.click('#compact-scenes')
    expect(p.locator('#field')).to_have_attribute('data-scene','aurora')
    p.keyboard.press('Shift+x')
    p.keyboard.press('Escape')
    scene(p,'planet')
    p.reload()
    scene(p,'planet')
    playback(p,False)
    assert queue(p)==before and camera(p)['planet']==3
    p.keyboard.press('ArrowRight')
    scene(p,'aurora')
    playback(p,False)
    paused=queue(p)
    for name in ['nursery','ocean','horizon','rise','orbits']:
        p.keyboard.press('x')
        scene(p,name)
        playback(p,False)
    for name in ['rise','horizon','ocean','nursery','aurora']:
        p.keyboard.press('Shift+x')
        scene(p,name)
        playback(p,False)
    assert queue(p)==paused
    p.click('#scenes')
    p.check('#scene-calm')
    expect(p.locator('#scene-auto')).to_be_disabled()
    expect(p.locator('#scene-period')).to_be_disabled()
    p.keyboard.press('c')
    p.keyboard.press('ArrowRight')
    expect(p.locator('#title')).to_have_text('Магнитный след')
    scene(p,'aurora')
    p.click('#scenes')
    p.uncheck('#scene-calm')
    p.uncheck('#scene-auto')
    p.click('#scene-orbits')
    scene(p,'orbits')
    p.keyboard.press('x')
    scene(p,'galaxy')
    p.keyboard.press('o')
    scene(p,'orbits')
    assert state(p) is None
    print('Gallery, shortcuts, zoom, focus, paused song and automatic changes passed',flush=True)


def movie(p):
    # Rendering must be independent of the order in which the user sought
    # to the samples, including the frame following a dissolve.
    result=p.evaluate("""async names=>{
      const make=()=>Object.assign(document.createElement('canvas'),{width:1280,height:720});
      const piece=OrbitaNight[0].score,seconds=15;
      const events=OrbitaScore.events(piece,0,seconds*piece.bpm/60).map(e=>({...e,time:e.beat*60/piece.bpm}));
      const output=[];
      for(const scene of [...names.slice(1),'tour']){
        const canvas=make();
        if(['aurora','nursery','horizon'].includes(scene)){canvas.width=720;canvas.height=1280;}
        const view=await OrbitaMovie.create({piece,canvas,events,seconds,titled:false,tour:scene==='tour',
          camera:{scene,planet:4}});
        const c=canvas.getContext('2d');
        const read=t=>{view.draw(t);return c.getImageData(0,0,canvas.width,canvas.height).data};
        const diff=(a,b)=>{let n=0;for(let i=0;i<a.length;i+=40) n+=Math.abs(a[i]-b[i])>3;return n};
        const visited=new Set(),draw=OrbitaScene.prototype.draw;
        OrbitaScene.prototype.draw=function(...args){
          if(this.actions.renderSize)visited.add(this.scene);
          return draw.apply(this,args);
        };
        try {
          const a=read(2.2),b=read(5),d=read(8),e=read(12.5);
          const again=read(5);
          output.push([scene,diff(a,b),diff(b,d),diff(d,e),diff(b,again)]);
          if(scene==='tour') {
            visited.clear();
            for(let i=0;i<names.length;i++)view.draw((i+.5)*seconds/names.length);
          }
          const expected=scene==='tour'?names:[scene];
          if([...visited].join()!==expected.join())throw Error('Unexpected '+scene+' itinerary: '+[...visited]);
        } finally {
          OrbitaScene.prototype.draw=draw;
          view.dispose();
        }
      }
      return output;
    }""",SCENES)
    for item in result:
        assert min(item[1:-1])>250 and item[-1]<10,item
    print('Reversible wide, vertical and eight-scene movie rendering passed',result,flush=True)
    p.click('#export')
    p.click('[data-type=video]')
    if p.locator('#film-poster').is_visible():
        expect(p.locator('#download')).to_be_enabled(timeout=12000)
        p.check('#tour')
        expect(p.locator('#download')).to_be_enabled(timeout=12000)
        p.click('[data-format=tall]')
        expect(p.locator('#download')).to_be_enabled(timeout=12000)
        assert p.locator('#film-preview').evaluate('c=>[c.width,c.height]')==[720,1280]
    p.keyboard.press('Escape')


def postcard(p,folder,name,draft):
    detail=camera(p)
    letter=export(p,'html',folder,'Astra')
    with p.context.new_page() as card:
        card.on('pageerror',lambda e:ERRORS.append(str(e)))
        card.on('request',lambda r:NETWORK.append(r.url) if r.url.startswith(('http:', 'https:')) else None)
        card.goto(letter.as_uri())
        obj=card.evaluate('JSON.parse(document.getElementById("letter").textContent)')
        assert obj['effect']=='trails' and obj['score']==draft['score']
        assert obj['view']==dict(overhead=False,nebula=True,**{k:v for k,v in detail.items() if k!='automatic'})
        expect(card.locator('#bodies')).to_be_hidden()
        painted(card,name)
        card.click('#listen-card')
        expect(card.locator('#play-label')).to_have_text('Пауза')
        card.keyboard.press('2')
        card.click('#listen-card')
    assert state(p)==draft


def studio(b,folder):
    with b.new_context(offline=True,viewport=dict(width=1280,height=800)) as ctx:
        p=open_test(ctx)
        draft=state(p)
        p.keyboard.press('x')
        p.keyboard.press('x')
        scene(p,'planet')
        p.mouse.move(640,390)
        p.mouse.down()
        p.mouse.move(770,430,steps=6)
        p.mouse.up()
        assert abs(camera(p)['spin'])>.15 and abs(camera(p)['y'])>.01
        p.mouse.wheel(0,-95)
        radio.wait_until(p,"JSON.parse(localStorage.getItem('orbita.v1.camera')).zoom>1.1")
        p.click('#lights')
        p.click('[data-effect=trails]')
        p.keyboard.press('Escape')
        postcard(p,folder,'planet',draft)
        movie(p)
        assert state(p)==draft
        for name in ['nursery','ocean']:
            p.keyboard.press('c')
            p.click('#scene-'+name)
            scene(p,name)
            postcard(p,folder,name,draft)
        print('Rotation, wheel, private draft and three playable postcards with the exact camera passed',flush=True)


def touch(b):
    with b.new_context(offline=True,viewport=dict(width=390,height=844),has_touch=True,is_mobile=True,reduced_motion='reduce') as ctx:
        p=ctx.new_page()
        p.on('pageerror',lambda e:ERRORS.append(str(e)))
        p.on('request',lambda r:NETWORK.append(r.url) if r.url.startswith(('http:', 'https:')) else None)
        p.goto(EN+'?scene=galaxy#radio')
        scene(p,'galaxy')
        assert queue(p)['source']=='wave'
        p.tap('#scenes')
        gallery(p)
        expect(p.locator('#scene-calm')).to_be_disabled()
        expect(p.locator('#scene-calm')).to_be_checked()
        expect(p.locator('#scene-auto')).to_be_disabled()
        expect(p.locator('#scene-speed')).to_be_disabled()
        p.tap('#scene-aurora')
        scene(p,'aurora')
        frame(p)
        # With reduced motion on, even a running radio has a still landscape.
        for name in ['aurora','nursery','ocean','rise','horizon']:
            if name!='aurora':
                p.goto(EN+'#'+name)
                scene(p,name)
                frame(p)
            # Compare the completed landscape, after the one-time handoff
            # from the small gallery image supplied at a direct link.
            painted(p,name)
            expect(p.locator('#play')).to_have_attribute('aria-label','Pause')
            pixels=p.evaluate("document.getElementById('sky').toDataURL()")
            p.wait_for_timeout(240)
            assert p.evaluate("document.getElementById('sky').toDataURL()")==pixels
        p.emulate_media(reduced_motion='no-preference')
        frame(p)
        p.wait_for_timeout(200)
        assert p.evaluate("document.getElementById('sky').toDataURL()")!=pixels
        cdp=ctx.new_cdp_session(p)
        def finger(kind,*pos):
            cdp.send('Input.dispatchTouchEvent',dict(type='touch'+kind,touchPoints=[dict(x=x,y=y,id=i) for i,(x,y) in enumerate(pos)]))
        finger('Start',(110,380))
        finger('Move',(140,350))
        finger('End')
        assert camera(p)['x']<-.1
        finger('Start',(160,315),(240,315))
        finger('Move',(130,315),(270,315))
        finger('End')
        assert camera(p)['zoom']>1.5
        p.tap('#world-reset')
        assert camera(p)['zoom']==1 and camera(p)['x']==0
        p.goto(EN+'#planet=4')
        scene(p,'planet')
        assert camera(p)['planet']==3 and not p.url.endswith('#planet=4')
        for w,h in [(320,568),(375,667),(390,844),(568,320),(844,390),(768,1024),(1280,720)]:
            p.set_viewport_size(dict(width=w,height=h))
            frame(p)
            for name in ['world-in','scenes','world-name','play','radio-open','next']:
                el=p.locator('#'+name)
                box=el.bounding_box()
                assert box and 0<=box['x'] and box['x']+box['width']<=w+1 and box['y']<h,(w,h,name,box)
                assert el.evaluate("""b=>{const r=b.getBoundingClientRect();
                  return b.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));}"""),(w,h,name,box)
        print('Deep links, reduced motion, touch pan and pinch, seven viewport targets without WebGL passed',flush=True)


def auto_audio(browser, url=(ROOT/'index.html').as_uri()):
    with browser.new_context(offline=True, reduced_motion='no-preference', viewport=dict(width=1440,height=900)) as ctx:
        ctx.add_init_script("""localStorage.setItem('orbita.v1.camera','{"automatic":true}')""")
        page=ctx.new_page()
        errors=[]
        page.on('pageerror',lambda e: errors.append(str(e)))
        page.goto(url+'?scene=galaxy#track=transit')
        expect(page.locator('#field')).to_have_attribute('data-scene','galaxy')
        radio.wait_until(page,"JSON.parse(localStorage.getItem('orbita.v1.taste'))?.history?.length>0")
        page.evaluate(radio.PROBE)
        # Anchor the boundary to the actual seek result. HTML range inputs
        # round to the nearest step. Include the first four beats of Citrus.
        expected=page.evaluate("""() => {
            const {beats,score}=OrbitaRadio.find('transit');
            const next=OrbitaRadio.find('citrus').score;
            seam.records.length=0;
            seam.scrub('seek',.45);
            const {baseBeat,startTime,rate}=seam.clock;
            const edge=startTime+(beats-baseBeat)/rate;
            const notes=(s,from,to,anchor)=>OrbitaScore.events(s,from,to).map(n=>({
                tag:[n.id,n.voice,n.midi], when:anchor+(n.beat-from)*60/s.bpm
            }));
            return {end:edge+4*60/next.bpm, events:notes(score,baseBeat,beats,startTime)
                .concat(notes(next,0,4,edge))};
        }""")
        radio.wait_until(page,'end=>seam.ctx.currentTime>end+.05',expected['end'])
        expect(page.locator('#field')).to_have_attribute('data-scene','planet')
        assert radio.now(radio.queue(page))=='citrus'
        events=expected['events']
        played=page.evaluate("""end=>seam.records.filter(n=>n.at<end-1e-7 &&
            (n.stop==null||n.stop>n.at))""",expected['end'])
        assert not errors,errors
        assert [n['tag'] for n in played]==[n['tag'] for n in events],(played,events)
        drift=[abs(max(n['at'],n['now'])-e['when'])*1000 for n,e in zip(played,events)]
        assert max(drift)<=8,drift
        print('Automatic galaxy to planet',len(events),'onsets, worst error',round(max(drift),3),'ms')


if __name__=='__main__':
    args=['--mute-audio','--autoplay-policy=no-user-gesture-required']
    with TemporaryDirectory() as folder,sync_playwright() as pw:
        with pw.chromium.launch(args=args) as b:
            with b.new_context(offline=True,viewport=dict(width=1280,height=800)) as ctx:
                listen(open_test(ctx,RU+'#night'))
            studio(b,Path(folder))
            auto_audio(b)
        with pw.chromium.launch(args=args+['--disable-webgl']) as b:
            touch(b)
    assert not ERRORS and not NETWORK,(ERRORS,NETWORK)
