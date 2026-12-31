"""Radio transitions with a real, muted Web Audio graph in offline Chromium."""
from time import monotonic
from playwright.sync_api import sync_playwright, expect
from browser import ROOT, open_test, ERRORS, NETWORK

# Observe actual source starts and stops. Freezing the context between scheduling
# and a user gesture gives us the same lookahead window on slow and fast machines.
PROBE = r"""() => {
  const box=window.seam={records:[],sleep:new Map()};
  const seek=OrbitaTransport.prototype.seek;
  OrbitaTransport.prototype.seek=function(...args){
    box.clock=this;
    return seek.apply(this,args);
  };
  const play=OrbitaAudio.prototype.play;
  const start=AudioBufferSourceNode.prototype.start;
  const stop=AudioBufferSourceNode.prototype.stop;
  const nodes=new WeakMap();
  let active;
  const tag=e=>[e.id,e.voice,e.midi];
  OrbitaAudio.prototype.play=function(e,...args) {
    active=tag(e);
    try {return play.call(this,e,...args);}
    finally {active=null;}
  };
  AudioBufferSourceNode.prototype.start=function(at,...args) {
    if(active && this.context instanceof AudioContext){
      const record={at,now:this.context.currentTime,tag:active};
      nodes.set(this,record);
      box.records.push(record);
    }
    return start.call(this,at,...args);
  };
  AudioBufferSourceNode.prototype.stop=function(at,...args) {
    const n=nodes.get(this);
    if(n) n.stop=at;
    return stop.call(this,at,...args);
  };
  // Keep the real timer and its cancellation semantics. Trigger just the
  // selected sleep deadline without advancing the entire ten-minute page.
  const arm=window.setTimeout, cancel=window.clearTimeout;
  window.setTimeout=function(fn,ms,...args){
    const id=arm(fn,ms,...args);
    if(ms===600000||ms===1200000) box.sleep.set(id,{fn,ms});
    return id;
  };
  window.clearTimeout=function(id){
    box.sleep.delete(id);
    return cancel(id);
  };
  box.fire=()=>{
    if(box.sleep.size!==1)throw Error('wrong number of active sleep deadlines');
    const [id,{fn}]=[...box.sleep][0];
    clearTimeout(id);fn();
  };
  box.scrub=(id,offset)=>{
    const el=document.getElementById(id);
    el.value=Number(el.max)-offset;
    el.dispatchEvent(new Event('input',{bubbles:true}));
  };
  box.scrub('seek',5);
  box.ctx=box.clock.engine.ctx;
  box.arm=async id=>{
    await box.ctx.suspend();
    box.records.length=0;
    box.scrub(id,.065);
    const start=box.boundary=box.clock.plan.startTime;
    box.pending=box.records.filter(n=>n.at>=start-1e-6);
    if(!(start>box.ctx.currentTime && box.pending.length>1))throw Error('no pending chord');
    return start;
  };
  box.chord=(id,at)=>{
    const s=OrbitaRadio.find(id).score;
    const expected=OrbitaScore.events(s,0,.000001).map(tag);
    const actual=box.records.filter(n=>Math.abs(n.at-at)<1e-6 && (n.stop==null||n.stop>n.at))
      .map(n=>n.tag);
    return {expected,actual,old:box.pending.filter(n=>n.stop==null||n.stop>n.at)};
  };
}"""


def wait_until(page,expression,arg=None):
    deadline=monotonic()+7
    while not page.evaluate(expression,arg):
        assert not ERRORS and monotonic()<deadline,(expression,ERRORS)
        page.wait_for_timeout(15)


def read(page,name):
    return page.evaluate("name=>JSON.parse(localStorage.getItem('orbita.v1.'+name))",name)


def queue(page):
    return read(page,'queue')


def now(q):
    return q['items'][q['index']]


def after(q):
    return q['items'][q['index']+1]


def verify(page,expected):
    q=queue(page)
    assert q['source']=='wave' and now(q)==expected,q
    assert q['index']<=8 and len(q['items'])>=q['index']+4,q
    title=page.evaluate('id=>OrbitaRadio.find(id).score.name',expected)
    expect(page.locator('#title')).to_have_text(title)
    history=read(page,'taste')['history']
    assert history[0]==expected and len(history)==len(set(history))<=60,history
    assert read(page,'draft') is None
    assert not NETWORK and not ERRORS,(ERRORS,NETWORK)


def prepare(page,control='seek'):
    boundary=page.evaluate('id=>seam.arm(id)',control)
    q=queue(page)
    assert q['position']>60 and not q['paused'],q
    return boundary,q


def chord(page,track,boundary,replaced=True):
    data=page.evaluate('([id,at])=>seam.chord(id,at)',[track,boundary])
    if replaced:
        assert not data['old'],data
    assert data['actual']==data['expected'] and data['actual'],data


def cross(page,track,boundary,replaced=True):
    chord(page,track,boundary,replaced)
    page.evaluate('seam.ctx.resume()')
    wait_until(page,'''at=>seam.clock.startTime>=at-1e-6 &&
         seam.clock.baseBeat===0 && seam.ctx.currentTime>at+.045''',arg=boundary)
    verify(page,track)
    chord(page,track,boundary,replaced)


def check_vote(page,key,sign):
    at,initial=prepare(page)
    current=now(initial)
    page.keyboard.press(key)
    changed=queue(page)
    if sign<0:
        target=after(initial)
        assert now(changed)==target and changed['position']<1,changed
        assert set(changed['items'][changed['index']+1:]).isdisjoint(initial['items'])
        assert dict(read(page,'taste')['ratings'])[current]==sign
        verify(page,target)
        start=page.evaluate('seam.clock.startTime')
        assert start<at
        chord(page,target,start)
        page.evaluate('seam.ctx.resume()')
        wait_until(page,'seam.ctx.currentTime>seam.boundary+.04')
        assert page.evaluate('seam.pending.every(n=>n.stop<=n.at)')
        return
    assert now(changed)==current and changed['position']==initial['position']
    assert set(changed['items'][changed['index']+1:]).isdisjoint(initial['items'])
    assert dict(read(page,'taste')['ratings'])[current]==sign
    verify(page,current)
    cross(page,after(changed),at)


def preview_matches(page,track):
    return page.evaluate("""id=>{
        const actual=document.querySelector('#air-coming canvas');
        const expected=document.createElement('canvas');
        expected.width=actual.width;
        expected.height=actual.height;
        const {score}=OrbitaRadio.find(id);
        OrbitaCovers.draw(expected,score);
        return actual.toDataURL()===expected.toDataURL() &&
            document.querySelector('#air-coming b').textContent===score.name;
    }""",track)


def check_repeat(page):
    page.keyboard.press('q')
    at,q=prepare(page,'q-seek')
    current=now(q)
    history=read(page,'taste')['history']
    page.click('#q-repeat')
    assert queue(page)['repeat']
    cross(page,current,at)
    assert read(page,'taste')['history']==history
    page.keyboard.press('y')
    expect(page.locator('#air-coming b')).to_have_text(page.text_content('#air-title'))
    assert page.evaluate('''() => document.querySelector('#air-coming svg').innerHTML===
        document.querySelector('#repeat svg').innerHTML''')
    assert preview_matches(page,current)
    at,q=prepare(page)
    page.click('#air-coming button')
    assert not queue(page)['repeat']
    assert now(queue(page))==current
    expect(page.locator('#repeat')).to_have_attribute('aria-pressed','false')
    assert preview_matches(page,after(q))
    cross(page,after(q),at)
    page.keyboard.press('y')


def check_manual(page):
    page.keyboard.press('y')
    at,q=prepare(page)
    page.click('#air-next')
    verify(page,after(q))
    start=page.evaluate('seam.clock.startTime')
    assert start<at
    chord(page,after(q),start)
    page.evaluate('seam.ctx.resume()')
    wait_until(page,'seam.ctx.currentTime>seam.boundary+.04')
    assert page.evaluate('seam.pending.every(n=>n.stop<=n.at)')
    page.click('#air-prev')
    verify(page,now(q))
    page.click('#air-next')
    verify(page,after(q))
    page.keyboard.press('y')


def check_room(page):
    page.keyboard.press('y')
    at,q=prepare(page)
    page.click('#air-room-5')
    changed=queue(page)
    assert now(changed)==now(q)
    assert read(page,'taste')['room']==4
    assert page.evaluate('ids=>ids.every(id=>OrbitaComposer.read(id).room===4)',changed['items'][-3:])
    cross(page,after(changed),at)
    page.keyboard.press('y')


def check_history_window(page):
    # Once the view reaches the eighth previous track, the queue rotates
    # while the history still has to retain recordings outside the window.
    for _ in range(10):
        q=queue(page)
        expected=after(q)
        recent=read(page,'taste')['history']
        page.keyboard.press('ArrowRight')
        verify(page,expected)
        assert read(page,'taste')['history']==[expected]+recent
    q=queue(page)
    assert q['index']==8 and len(q['items'])==12,q
    page.keyboard.press('y')
    page.click('#air-recent')
    expect(page.locator('#air-item-0')).to_have_attribute('aria-current','true')
    page.keyboard.press('y')


def check_late_vote(page):
    # The audio thread can reach a new downbeat before either requestAnimationFrame
    # or the next 28 ms transport tick. Delay only the scheduler until that instant.
    boundary,q=prepare(page)
    upcoming=after(q)
    page.evaluate("""async() => {
      const c=seam.clock, pump=c.pump, limit=performance.now()+3000;
      c.pump=()=>{};
      try {
        await seam.ctx.resume();
        while(seam.ctx.currentTime<seam.boundary+.015) {
          if(performance.now()>limit) throw Error('audio clock did not resume');
          await new Promise(resolve=>requestAnimationFrame(resolve));
        }
      } finally { c.pump=pump; }
      document.getElementById('like').click();
    }""")
    verify(page,upcoming)
    assert dict(read(page,'taste')['ratings'])[upcoming]==1
    assert now(q) not in dict(read(page,'taste')['ratings'])
    chord(page,upcoming,boundary,replaced=False)


def check_timer(page):
    page.keyboard.press('q')
    page.select_option('#q-timer','10')
    page.select_option('#q-timer','20')
    assert page.evaluate('[...seam.sleep.values()].map(item=>item.ms)')==[1200000]
    page.select_option('#q-timer','0')
    assert page.evaluate('seam.sleep.size')==0
    page.select_option('#q-timer','10')
    at,q=prepare(page,'q-seek')
    page.evaluate('seam.fire()')
    assert queue(page)['paused']
    assert not page.evaluate('seam.clock.playing')
    assert page.input_value('#q-timer')=='0'
    assert not page.evaluate("document.getElementById('queue-open').classList.contains('timed')")
    assert page.evaluate('seam.pending.every(n=>n.stop<=n.at)')
    page.evaluate('seam.ctx.resume()')
    wait_until(page,'t=>seam.ctx.currentTime>t+.03',arg=at)
    verify(page,now(q))
    page.click('#q-play')
    wait_until(page,'seam.clock.baseBeat===0&&seam.clock.playing')
    verify(page,after(q))
    page.click('#q-play')
    assert queue(page)['paused']
    profile=read(page,'taste')
    before=queue(page)
    page.reload()
    expect(page.locator('#title')).to_have_text(page.evaluate('id=>OrbitaRadio.find(id).score.name',now(before)))
    assert queue(page)==before,(queue(page),before)
    assert read(page,'taste')==profile
    verify(page,now(before))


def exercise(browser,language):
    with browser.new_context(offline=True,viewport=dict(width=1320,height=840)) as ctx:
        page=open_test(ctx,(ROOT/language/'index.html').as_uri()+'#radio')
        wait_until(page,"JSON.parse(localStorage.getItem('orbita.v1.taste'))?.history?.length>0")
        page.evaluate(PROBE)
        verify(page,now(queue(page)))
        check_vote(page,'n',1)
        check_vote(page,'Shift+n',-1)
        print(language or 'ru','real note cancellation after like and dislike passed',flush=True)
        check_repeat(page)
        check_manual(page)
        check_room(page)
        check_history_window(page)
        check_late_vote(page)
        check_timer(page)
        print(language or 'ru','repeat, manual skips, style, sleep, history and reload passed',flush=True)


if __name__=='__main__':
    with sync_playwright() as pw:
        with pw.chromium.launch(args=['--mute-audio','--autoplay-policy=no-user-gesture-required']) as browser:
            for language in ['', 'en']:
                exercise(browser,language)
    assert not ERRORS and not NETWORK,(ERRORS,NETWORK)
