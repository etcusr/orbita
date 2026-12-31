"""Radio, recommendations, backup and links. Uses a separate offline browser."""
import json
import re
from playwright.sync_api import sync_playwright,expect
from browser import ROOT, open_test, state, ERRORS, NETWORK
from listening import queue, seek, playback
from language import website, switch, RU, EN, english

ENTRY=(ROOT/'index.html').as_uri()
ID=re.compile('^r1[a-z0-9]{19}$')


def taste(p):
    return p.evaluate("JSON.parse(localStorage.getItem('orbita.v1.taste'))")


def current(p):
    data=queue(p)
    return data['items'][data['index']]


def check(p, name, yes=True):
    expect(p.locator('#'+name)).to_have_attribute('aria-pressed',str(yes).lower())


def features(p):
    return p.evaluate("""()=>JSON.parse(localStorage.getItem('orbita.v1.queue')).items.map(OrbitaComposer.read)""")


def change(p,percent):
    p.locator('#air-discovery').evaluate("""(el,value)=>{
        el.value=String(value);el.dispatchEvent(new Event('input'));
        el.dispatchEvent(new Event('change'));
    }""",percent)
    assert taste(p)['discovery']==percent


def station(b):
    with b.new_context(offline=True,viewport=dict(width=1320,height=800)) as ctx:
        p=open_test(ctx,ENTRY+'#night')
        playback(p,True)
        p.keyboard.press('n')
        check(p,'like')
        assert taste(p)['ratings']==[['transit',1]]
        p.keyboard.press('Shift+n')
        check(p,'like',False)
        check(p,'less',False)
        assert queue(p)['index']==1
        assert taste(p)['ratings']==[['transit',-1]]
        p.click('#radio-open')
        p.click('#air-prefs')
        p.click('#air-rejected')
        p.click('#air-vote-0')
        assert queue(p)['index']==1
        assert taste(p)['ratings']==[]
        p.click('#dismiss')
        p.keyboard.press('ArrowLeft')
        assert current(p)=='transit'
        p.click('#like')
        p.keyboard.press('y')
        check(p,'air-like')
        change(p,0)
        p.click('#air-room-5')
        p.click('#air-start')
        playback(p,True)
        r=queue(p)
        assert r['source']=='wave' and len(r['items'])==4 and not r['repeat']
        assert all(ID.match(s) for s in r['items'])
        assert all(v['room']==4 for v in features(p))
        song=current(p)
        assert taste(p)['history'][0]==song
        seek(p,8)
        p.click('#air-like')
        assert queue(p)['items'][1:]!=r['items'][1:] and current(p)==song
        assert float(p.locator('#seek').input_value())>=8
        expect(p.locator('#air-liked small')).to_have_text('2')
        p.click('#air-room-4')
        assert taste(p)['room']==3
        assert current(p)==song and all(v['room']==3 for v in features(p)[1:])
        p.keyboard.press('ArrowRight')
        next_song=current(p)
        assert next_song!=song and taste(p)['history'][:2]==[next_song,song]
        preview=queue(p)['items'][2]
        p.click('#air-less')
        assert current(p)==preview
        assert dict(taste(p)['ratings'])[next_song]==-1
        check(p,'less',False)
        p.click('#air-prev')
        assert current(p)==next_song
        check(p,'less')
        expect(p.locator('#air-similar')).to_be_disabled()
        p.click('#air-prev')
        assert current(p)==song
        check(p,'air-like')
        p.click('#air-similar')
        new=current(p)
        assert ID.match(new) and new!=song and taste(p)['focus']==song
        expect(p.locator('#air-focus')).to_be_visible()
        p.click('#air-focus')
        assert taste(p)['focus'] is None
        change(p,100)
        p.click('#air-liked')
        expect(p.locator('#air-items [role=listitem]')).to_have_count(2)
        p.click('#air-item-1')
        assert queue(p)['source']=='liked' and current(p)=='transit'
        p.click('#air-recent')
        p.click('#air-more-1')
        assert queue(p)['source']=='wave'
        p.keyboard.press('Space')
        playback(p,False)
        p.keyboard.press('y')
        expect(p.locator('#dialog')).to_be_hidden()
        p.click('#repeat')
        p.keyboard.press('y')
        expect(p.locator('#air-coming b')).to_have_text(p.locator('#title').inner_text())
        p.click('#air-coming button')
        assert not queue(p)['repeat']
        p.keyboard.press('y')
        seek(p,10.25)
        before=queue(p)
        saved=taste(p)
        p.reload()
        playback(p,False)
        assert taste(p)==saved and queue(p)==before
        assert state(p) is None
        p.goto(ENTRY+'#radio')
        assert queue(p)['source']=='wave' and current(p)!=before['items'][0]
        print('Ratings, discovery, styles, instant recommendations, history, favourites and paused restore passed',flush=True)


def backup(b):
    with b.new_context(offline=True,viewport=dict(width=390,height=844),has_touch=True,is_mobile=True) as ctx:
        p=open_test(ctx,ENTRY+'#radio')
        playback(p,True)
        p.tap('#radio-open')
        p.tap('#air-like')
        p.tap('#air-next')
        p.tap('#air-less')
        p.tap('#air-prev')
        check(p,'air-less')
        p.tap('#air-prefs')
        saved=taste(p)
        with p.expect_download() as save:
            p.tap('#air-out')
        d=save.value
        assert d.suggested_filename=='orbita-radio.json'
        data=d.path().read_bytes()
        assert json.loads(data)==saved
        p.tap('#air-rejected')
        p.tap('#air-vote-0')
        check(p,'less',False)
        p.tap('#air-prefs')
        before=taste(p)
        def select(blob):
            p.set_input_files('#air-file',dict(name='scores.json',mimeType='application/json',buffer=blob))
        for bad in [b'{}',b'invalid',json.dumps({**saved,'ratings':[['bad',1]]}).encode()]:
            select(bad)
            expect(p.locator('#air-note')).to_contain_text('JSON')
            assert taste(p)==before
            expect(p.locator('#air-replace')).to_be_hidden()
        select(data)
        expect(p.locator('#air-replace')).to_be_visible()
        p.tap('#air-cancel')
        assert taste(p)==before
        song=current(p)
        select(data)
        p.tap('#air-confirm')
        assert taste(p)==saved and song==current(p)
        check(p,'air-less')
        p.tap('#dismiss')
        for w,h in [(320,568),(375,662),(393,852),(430,912),(568,320),(720,430),(768,1024),(884,644),(1024,704),(1150,660)]:
            p.set_viewport_size(dict(width=w,height=h))
            for el in ['#radio-open','#help','#like','#less','#seek','#volume','#next']:
                box=p.locator(el).bounding_box()
                assert box and box['x']>=-1 and box['x']+box['width']<=w+1,(w,h,el,box)
                if el=='#seek': assert box['width']>=35,(w,h,box)
            p.tap('#radio-open')
            assert p.evaluate("document.querySelector('#dialog').scrollWidth<=document.querySelector('#dialog').clientWidth+1"),(w,h)
            p.tap('#dismiss')
        print('Touch controls, small screens and valid, cancelled or damaged imports passed',flush=True)


def links(b):
    with website(b) as ctx:
        p=ctx.new_page()
        p.on('pageerror',lambda e: ERRORS.append(str(e)))
        p.set_default_timeout(6000)
        p.goto(RU+'#radio')
        p.click('#like')
        link=current(p)
        p.keyboard.press('q')
        p.click('#q-link')
        assert p.evaluate('copied')=='https://etcusr.github.io/orbita/#track='+link
        p.keyboard.press('y')
        check(p,'air-like')
        p.click('#air-play')
        p.click('#dismiss')
        before=taste(p)
        signature="""()=>{let tr=OrbitaRadio.find(JSON.parse(localStorage.getItem('orbita.v1.queue')).items[0]);
            return OrbitaScore.events(tr.score,0,tr.beats)}"""
        notes=p.evaluate(signature)
        switch(p,EN)
        assert taste(p)==before and current(p)==link and p.evaluate(signature)==notes
        p.keyboard.press('y')
        check(p,'air-like')
        english(p)
        p.click('#air-liked')
        english(p)
        p.click('#air-prefs')
        english(p)
        p.click('#dismiss')
        p.keyboard.press('q')
        p.click('#q-link')
        assert p.evaluate('copied')=='https://etcusr.github.io/orbita/en/#track='+link
    with website(b) as ctx:
        p=ctx.new_page()
        p.goto(EN+'#track='+link)
        expect(p.locator('#track-line')).to_be_visible()
        assert current(p)==link and p.evaluate(signature)==notes
        check(p,'like',False)
        assert taste(p)['ratings']==[]
    print('Public Radio links reproduce the score in either language without transmitting ratings',flush=True)


def private(b):
    with b.new_context(offline=True) as ctx:
        p=open_test(ctx)
        work=state(p)
        p.keyboard.press('y')
        p.click('#air-like')
        f=taste(p)
        assert not f['history'] and f['ratings'][0][0]['score']['name']==work['score']['name']
        p.click('#air-similar')
        assert ID.match(current(p)) and state(p)==work
        p.click('#air-liked')
        p.click('#air-item-0')
        assert isinstance(current(p),dict) and state(p)==work
        p.click('#dismiss')
        p.keyboard.press('q')
        expect(p.locator('#q-link')).to_be_hidden()
        p.click('#q-edit')
        expect(p.locator('#q-share-list')).to_be_hidden()
        assert state(p)==work
        print('Personal ratings are snapshots, keep the studio draft and cannot leak into public links',flush=True)


if __name__=='__main__':
    with sync_playwright() as pw,pw.chromium.launch(args=['--mute-audio','--autoplay-policy=no-user-gesture-required']) as b:
        station(b)
        backup(b)
        links(b)
        private(b)
    assert not ERRORS and not NETWORK,(ERRORS,NETWORK)
