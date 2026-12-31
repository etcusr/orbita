"""Measure one real-time pass in Chromium. Uses a fresh, muted browser profile."""
import argparse
from pathlib import Path
from time import monotonic

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = 'https://etcusr.github.io/orbita/'

# Observe the actual Web Audio start calls, including ones scheduled across a
# transition. No transport hooks, virtual clocks, seeking or offline rendering.
PROBE = """
{
  const starts=[], visits=[];
  window.performanceCheck={starts, visits};
  const original=AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start=function(at,...args) {
    if (this.context instanceof AudioContext) {
      starts.push([at, this.context.currentTime]);
    }
    return original.call(this,at,...args);
  };
  addEventListener('DOMContentLoaded',()=>{
    const now=document.getElementById('title');
    const read=()=>visits.push(now.textContent);
    read();
    new MutationObserver(read).observe(now,{childList:true});
  });
}
"""
REFERENCE = """source=>{
  const tracks=source==='all'?[...OrbitaAlbum.tracks,...OrbitaAlbum.windows]:
    source==='sketches'?OrbitaRadio.sketches:
    source==='album'?OrbitaAlbum.tracks:OrbitaAlbum[source];
  const events=[], titles=[], durations=[];
  let start=0;
  for (const {score,beats} of tracks) {
    titles.push(score.name);
    for(const ev of OrbitaScore.events(score,0,beats)) events.push(start+ev.beat*60/score.bpm);
    durations.push(beats*60/score.bpm);
    start+=durations.at(-1);
  }
  titles.push(titles[0]);
  // Include all notes on the returning downbeat, before any rolled chord.
  const first=OrbitaScore.events(tracks[0].score,0,.000001);
  if (!first.length) throw Error('Missing opening downbeat for '+source);
  return {titles,durations,events:events.concat(first.map(()=>start)),seconds:start};
}"""


def instrument(browser, english=False, public=False, program='night'):
    edition='en/' if english else ''
    file=ROOT/edition/'index.html'
    uri=PUBLIC+edition if public else file.as_uri()
    if program!='night':
        uri+='#'+program
    with browser.new_context(offline=not public, viewport=dict(width=1280,height=800)) as ctx:
        page=ctx.new_page()
        errors=[]
        page.on('pageerror',lambda e: errors.append(str(e)))
        page.add_init_script(PROBE)
        response=page.goto(uri,timeout=60000)
        if public:
            assert response.status==200 and response.body()==file.read_bytes(), 'Unexpected release on Pages'
        expected=page.evaluate(REFERENCE,program)
        print(uri,'·',round(expected['seconds'],3),'s',flush=True)
        for i,title in enumerate(expected['titles']):
            end=monotonic()+15+(expected['durations'][i-1] if i else 0)
            while True:
                assert not errors,errors
                out=page.evaluate("""i=>{
                    const {visits,starts}=performanceCheck;
                    return [visits[i],starts.length];
                }""",i)
                if out[0] is not None:
                    assert out[0]==title,(out,title)
                    print(i+1,title,out[1],'starts',flush=True)
                    break
                assert monotonic()<end,('Timed out waiting for',title)
                page.wait_for_timeout(200)
        page.keyboard.press('Space')
        recorded=page.evaluate('performanceCheck')
        assert recorded['visits']==expected['titles'] and not errors,(recorded['visits'],errors)
        events=expected['events']
        starts=recorded['starts']
        assert len(starts)>=len(events),(len(starts),len(events))
        origin=starts[0][0]
        drift=[abs(max(when,now)-origin-ev) for (when,now),ev in zip(starts,events)]
        late=[(i,round(x*1000,3)) for i,x in enumerate(drift) if x>.008]
        print(len(events),'onsets through the return, worst scheduling error',
              round(max(drift)*1000,3),'ms, errors over 8 ms',len(late),flush=True)
        assert not late,late[:10]


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--english',action='store_true')
    parser.add_argument('--public',action='store_true',help='Check the current release on GitHub Pages')
    parser.add_argument('--program',choices=['night','all','album','windows','classic','sketches'],default='night')
    args=parser.parse_args()
    with sync_playwright() as pw:
        with pw.chromium.launch(args=['--mute-audio','--autoplay-policy=no-user-gesture-required']) as b:
            instrument(b,**vars(args))
