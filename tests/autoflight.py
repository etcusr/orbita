"""A real-time tour of Night Line per audio path, with automatic camera cuts."""
import argparse
from time import monotonic

from playwright.sync_api import sync_playwright
from playthrough import PUBLIC, ROOT

# The last cut is at 73 s. Leave room for the incoming shot to settle.
SECONDS = 77.2
VIEWS = {'orbits', 'galaxy', 'planet', 'aurora', 'nursery', 'ocean', 'horizon', 'rise'}

# Observe sounds and scene changes on the same clock. Never seek, advance a
# virtual timer or call the transport. Start both paths with a real user gesture.
PROBE = """() => {
  const $ = id => document.getElementById(id);
  const {score,beats} = OrbitaAlbum.night[0];
  const tag = n => [n.id,n.voice,n.midi];
  const notes = OrbitaScore.events(score,0,beats).map(n=>[n.beat*60/score.bpm,tag(n)]);
  const starts=[], scenes=[[0,$('field').dataset.scene]], problems=[];
  let device, origin=0, active, baseline, last=0, maxDrift=0;
  const elapsed = () => device ? Math.max(0,device.currentTime-origin) : 0;
  const error = msg => problems.push([elapsed(),msg]);

  // Tag real node starts and exclude any source canceled before it sounded.
  // Anchor the first downbeat to its requested time, even if scheduled late.
  const play=OrbitaAudio.prototype.play;
  const source=AudioBufferSourceNode.prototype;
  const start=source.start, stop=source.stop, nodes=new WeakMap();
  OrbitaAudio.prototype.play=function(n,at,...args) {
    if (!device) {
      device=this.ctx;
      origin=at;
      device.addEventListener('statechange',()=>{
        if (device.state!=='running') error(device.state);
      });
    }
    active=tag(n);
    try {return play.call(this,n,at,...args);}
    finally {active=null;}
  };
  source.start=function(at,...args) {
    if (active && this.context===device) {
      const row={at:at-origin,now:elapsed(),tag:active};
      nodes.set(this,row);
      starts.push(row);
    }
    return start.call(this,at,...args);
  };
  source.stop=function(at=0) {
    const row=nodes.get(this);
    if (row) row.stop=at-origin;
    return stop.call(this,at);
  };

  // The decoder can wait before its first playing event while opening a file.
  document.addEventListener('playing',event=>{
    if (event.target.id!=='orbita-media') return;
    if (device) return error('unexpected restart');
    device=event.target;
    for (const type of ['pause','waiting','seeking','ended','error','emptied'])
      device.addEventListener(type,()=>error(type));
  },true);
  new MutationObserver(()=>{
    const view=$('field').dataset.scene;
    if (view!==scenes.at(-1)[1]) scenes.push([elapsed(),view]);
  }).observe($('field'),{attributes:true,attributeFilter:['data-scene']});
  new MutationObserver(()=>{
    if ($('title').textContent!==score.name) error('changed track');
  }).observe($('title'),{childList:true});
  setInterval(()=>{
    const t=elapsed();
    if (t<.2) return;
    if (!document.body.classList.contains('on-air') || !$('sound-recovery').hidden)
      error('playback interrupted');
    if (device instanceof HTMLMediaElement && (device.paused || device.muted ||
        device.volume===0 || device.playbackRate!==1)) error('inactive or altered player');
    // Compare the audio and wall clocks even when animation frames are slow.
    const diff=performance.now()/1000-t;
    baseline ??= diff;
    maxDrift=Math.max(maxDrift,Math.abs(diff-baseline));
    if (t<last || maxDrift>.3) error('audio clock jumped or stalled');
    last=t;
  },100);
  window.flight={elapsed,problems,read:()=>({
    scenes,problems,starts,maxDrift,elapsed:elapsed(),source:device?.currentSrc,
    output:$('play').dataset.output,title:$('title').textContent,seek:+$('seek').value
  })};
  return {notes,title:score.name,duration:beats*60/score.bpm};
}"""


def verify_scenes(scenes):
    assert len(scenes)>=len(VIEWS) and {name for _,name in scenes}==VIEWS, scenes
    for (start,_),(end,_) in zip(scenes,scenes[1:]):
        assert 6<=end-start<=28, (end-start,scenes)
    assert SECONDS-scenes[-1][0]<=28, scenes


def verify_notes(notes,starts):
    expected=[(time,tag) for time,tag in notes if time<SECONDS]
    played=[n for n in starts if n['at']<SECONDS and n.get('stop',SECONDS)>n['at']]
    assert expected and len(played)==len(expected), ('played vs expected',len(played),len(expected))
    worst=0
    for i, (n,(time,tag)) in enumerate(zip(played,expected)):
        assert n['tag']==tag, (i,n,tag)
        drift=abs(max(n['at'],n['now'])-time)*1000
        assert drift<=8, (i,n,time,drift)
        worst=max(worst,drift)
    print(len(played),'live notes, worst onset error',round(worst,3),'ms',flush=True)


def flight(browser,audio,english=False,public=False,cinema=False):
    edition='en/' if english else ''
    file=ROOT/edition/'index.html'
    # In quick mode all eight shots fit inside the opening track.
    uri=(PUBLIC+edition if public else file.as_uri())+'?auto=quick'
    if audio=='player':
        uri+='&audio=player'
    if cinema:
        uri+='&scene=galaxy&flight=1'
    uri+='#night'
    print(uri,flush=True)
    with browser.new_context(offline=not public,reduced_motion='no-preference',
                             viewport=dict(width=402,height=637) if cinema else dict(width=1280,height=800),
                             has_touch=cinema,is_mobile=cinema,device_scale_factor=3 if cinema else 1) as ctx:
        page=ctx.new_page()
        errors=[]
        page.on('pageerror',lambda e: errors.append(str(e)))
        response=page.goto(uri,timeout=60000)
        assert not errors,errors
        if public:
            assert response.status==200 and response.body()==file.read_bytes(), 'Unexpected release on Pages'
        expected=page.evaluate(PROBE)
        assert expected['duration']>SECONDS+1 and page.text_content('#title')==expected['title']
        if cinema:
            page.tap('#listen-start',timeout=8000)
        else:
            page.click('#listen-start',timeout=8000)
        # Playwright's wait_for_function uses eval, disabled by the site's CSP.
        started=monotonic()
        while True:
            elapsed,problems=page.evaluate('[flight.elapsed(),flight.problems]')
            if elapsed>SECONDS+.1 or problems or errors:
                break
            assert monotonic()-started<elapsed+12, ('Audio clock stopped',elapsed)
            page.wait_for_timeout(200)
        out=page.evaluate('flight.read()')
        if cinema:
            assert page.is_visible('#compact.flight #film-cover[aria-expanded=false]')
            assert page.evaluate('getComputedStyle(document.getElementById("credits")).opacity==="0"')
            assert out['scenes'][0][1]=='galaxy'
        print(' → '.join(f'{name} {at:.2f}s' for at,name in out['scenes']),
              '· clock drift',round(out['maxDrift']*1000,1),'ms',flush=True)
        assert not errors and not out['problems'], (errors,out['problems'])
        assert out['title']==expected['title'] and SECONDS<=out['elapsed']<expected['duration']
        assert abs(out['seek']-out['elapsed'])<.5, (out['seek'],out['elapsed'])
        if audio=='player':
            assert out['output']=='media' and not out['starts'], out['output']
            src=out['source']
            if public:
                assert src.endswith('/examples/night'+('-en' if english else '')+'.m4a'), src
            else:
                assert src.startswith('blob:'), src
        else:
            assert out['output']=='live',out['output']
            verify_notes(expected['notes'],out['starts'])
        verify_scenes(out['scenes'])


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--english',action='store_true')
    parser.add_argument('--cinema',action='store_true',help='Start in the galaxy with a phone viewport and touch input')
    parser.add_argument('--public',action='store_true',help='Check the current release on GitHub Pages')
    parser.add_argument('--audio',choices=['live','player','both'],default='both')
    args=parser.parse_args()
    flags=['--mute-audio','--autoplay-policy=document-user-activation-required']
    with sync_playwright() as pw,pw.chromium.launch(args=flags) as browser:
        for output in (['live','player'] if args.audio=='both' else [args.audio]):
            flight(browser,output,args.english,args.public,args.cinema)
