"""Recording survives cold scene changes and snapshots. No GPU or audio IO."""
from playwright.sync_api import sync_playwright, expect
from browser import ROOT, ERRORS, open_test, state
from touch_audio import until

# Quantize the second pad backwards to zero just before the camera moves.
# At 160 BPM the first repeat on beat 4 falls inside the second 620 ms stall.
DRAFT="""(()=>{
  const planets=[0,1].map(id=>({id,name:'Pad '+id,degree:id,period:4,offset:0,
    volume:80,hits:[],voice:0,muted:false}));
  const loop={grid:1,length:4,solo:true,muted:false,notes:[{id:0,beat:1}]};
  const score={name:'Scene test',key:0,scale:0,bpm:160,space:0,planets,loop};
  localStorage.setItem('orbita.v1.draft',JSON.stringify({origin:'studio',score}));
})()"""

# Keep the application's gesture handlers and scheduler. Move only the audio
# clock during expensive draws so the result does not depend on GPU speed.
PROBE="""()=>{
  let now=0,clock;
  const audio=OrbitaAudio.prototype,transport=OrbitaTransport.prototype;
  const play=transport.play;
  transport.play=function(){clock=this;return play.call(this)};
  audio.unlock=async()=>{};
  audio.now=()=>now;
  window.scheduled=[];
  audio.play=(note,at)=>{if(at!==undefined)scheduled.push([note.id,note.beat])};
  window.step=beat=>{now=clock.startTime+beat/clock.rate;clock.pump()};
  function stall(){now+=.62;clock.pump()}
  window.switched=false;
  OrbitaGalaxy.prototype.draw=()=>{if(!switched){switched=true;stall()}};
  OrbitaMovie.exposure=()=>()=>{
    stall();
    return new Promise(ok=>document.createElement('canvas').toBlob(ok));
  };
}"""


def check(ctx):
    ctx.add_init_script(DRAFT)
    p=open_test(ctx,(ROOT/'index.html').as_uri()+'?audio=live&auto=off#studio')
    p.evaluate(PROBE)
    p.keyboard.press('t')
    expect(p.locator('#record')).to_have_attribute('aria-pressed','true')
    p.evaluate('step(.49)')
    p.keyboard.press('2')
    assert any(n['id']==1 and n['beat']==0 for n in state(p)['score']['loop']['notes'])
    p.keyboard.press('x')
    until(p,'switched')
    p.evaluate('step(3.49)')
    p.keyboard.press('u')
    expect(p.locator('#photo-preview')).to_be_visible()
    p.keyboard.press('u')
    expect(p.locator('#record')).to_have_attribute('aria-pressed','true')
    p.evaluate('step(7.8)')
    assert p.evaluate('scheduled')==[[0,1],[1,4],[0,5],[1,8]],p.evaluate('scheduled')
    assert not ERRORS,ERRORS
    print('Backing notes and the first two repeats survived X and U while recording')


if __name__=='__main__':
    with sync_playwright() as pw,pw.chromium.launch(args=['--mute-audio']) as browser:
        with browser.new_context(offline=True,viewport=dict(width=960,height=640)) as ctx:
            check(ctx)
