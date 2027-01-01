"""Hold worker responses while real touch gestures control the offline player."""
from playwright.sync_api import sync_playwright,expect
from media import LOCAL,MEDIA,ERRORS,IPHONE,started,page
from listening import playback,seek,queue
from touch_audio import until

DELAY="""(()=>{
  const native=Worker, play=HTMLMediaElement.prototype.play;
  const waiting=[];
  window.attempts=[];
  window.packets=()=>waiting.length;
  window.opening=()=>waiting.shift()();
  window.unblock=()=>{window.blocked=false;waiting.splice(0).forEach(send=>send())};
  window.blocked=true;
  window.Worker=class extends native {
    constructor(...args) {
      super(...args);
      this.addEventListener('message',e=>{
        if(!blocked||(!(e.data instanceof ArrayBuffer)&&!e.data?.banks&&e.data!==true))return;
        e.stopImmediatePropagation();
        const listener=this.onmessage;
        waiting.push(()=>listener.call(this,e));
      });
    }
  };
  HTMLMediaElement.prototype.play=function(...args){
    attempts.push([window.event?.type,window.event?.isTrusted]);
    return play.apply(this,args);
  };
})();"""


def cancellation(ctx,live):
    ctx.add_init_script(DELAY)
    p=page(ctx,LOCAL+('?audio=live' if live else '?audio=player')+'#radio',not live)
    p.tap('#listen-start')
    expect(p.locator('#play')).to_have_attribute('aria-busy','true')
    p.tap('#play')
    playback(p,False)
    p.evaluate('unblock()')
    p.wait_for_timeout(600)
    playback(p,False)
    assert queue(p)['paused']
    if not live:
        assert p.evaluate(f'{MEDIA}.paused && attempts.length===1')
    p.tap('#play')
    if live:
        playback(p,True)
        until(p,'Number(document.querySelector("#seek").value)>.1')
        assert p.evaluate('!attempts.length')
    else:
        started(p)
        assert p.evaluate('attempts')==[['click',True],['click',True]]
    print('Pause while waiting. Explicit resume only.', 'live' if live else 'WAV',flush=True)


def replacement(ctx):
    ctx.add_init_script(DELAY)
    p=page(ctx,LOCAL+'?audio=player#radio',True)
    first=queue(p)
    p.tap('#listen-start')
    p.tap('#next')
    expect(p.locator('#play')).to_have_attribute('aria-busy','true')
    p.tap('#less')
    seek(p,2)
    p.evaluate('unblock()')
    started(p)
    q=queue(p)
    assert q['items'][q['index']]==first['items'][2]
    assert p.evaluate('JSON.parse(localStorage.getItem("orbita.v1.taste")).ratings.at(-1)')==[first['items'][1],-1]
    assert p.evaluate('attempts')==[['click',True]]*3
    assert abs(p.evaluate(f'{MEDIA}.duration')-float(p.get_attribute('#seek','max')))<.002
    assert p.evaluate(f'{MEDIA}.currentTime')>=1.99
    print('Next, negative vote and seek before delivery retain only the last request.',flush=True)


def compare(ctx):
    ctx.add_init_script("""(()=>{
      const make=URL.createObjectURL;
      URL.createObjectURL=b=>{if(b.type==='audio/wav')window.file=b;return make(b)};
    })()""")
    p=page(ctx,LOCAL+'?audio=player#radio',True)
    p.tap('#listen-start')
    started(p)
    for i in range(2):
        result=p.evaluate("""async()=>{
          const q=JSON.parse(localStorage.getItem('orbita.v1.queue'));
          const {score,beats}=OrbitaRadio.find(q.items[q.index]);
          const rate=score.bpm/60;
          const events=OrbitaScore.events(score,0,beats).map(n=>({...n,time:n.beat/rate}));
          const pcm=OrbitaPlayer.recording(events,beats/rate,score.space/100);
          const a=new Uint8Array(await file.arrayBuffer()),b=new Uint8Array(await pcm.arrayBuffer());
          for(let i=0;i<a.length;i++) if(a[i]!==b[i])return [a.length,b.length,i];
          return [a.length,b.length,-1];
        }""")
        assert result[0]==result[1] and result[2]==-1,result
        if not i:
            p.tap('#next')
            started(p)
    print('Worker WAV bytes equal reference for both pieces.',flush=True)


def unavailable(ctx):
    ctx.add_init_script('window.Worker=class{constructor(){throw Error("Unavailable")}}')
    p=page(ctx,LOCAL+'?audio=player#radio',True)
    p.tap('#listen-start')
    started(p)
    p.tap('#less')
    started(p)
    assert queue(p)['index']==1
    print('No worker. The original WAV path still works.',flush=True)


def live_banks(ctx):
    """The ordinary Chromium path also needs the live bank worker."""
    ctx.add_init_script(DELAY)
    ctx.add_init_script('localStorage.setItem("orbita.v1.queue",JSON.stringify({active:true,autoplay:false}))')
    p=page(ctx,LOCAL+'?audio=live&auto=off#night')
    p.evaluate("""()=>{
      window.cold=[];
      const osc=OrbitaSynth.oscillator, start=OrbitaPlayer.prototype.play;
      OrbitaSynth.oscillator=function(...args){
        cold.push(args.slice(0,2));return osc.apply(this,args);
      };
      OrbitaPlayer.prototype.play=function(...args){
        window.liveClock=this;return start.apply(this,args);
      };
    }""")
    p.tap('#listen-start')
    expect(p.locator('#play')).to_have_attribute('aria-busy','true')
    until(p,'packets()>=2')
    p.evaluate('opening()')
    playback(p,True)
    p.evaluate('liveClock.reserve()')
    assert p.evaluate('liveClock.queue.length>0 && cold.length===0')
    # While the next chord is held back, scrub to the end and back.
    # No audio time from this wait may move the queue to the next track.
    seek(p,float(p.get_attribute('#seek','max'))-.065)
    expect(p.locator('#play')).to_have_attribute('aria-busy','true')
    p.wait_for_timeout(240)
    seek(p,0)
    expect(p.locator('#play')).to_have_attribute('aria-busy','false')
    assert queue(p)['index']==0
    # Seek behind the opening packet before handing over the remaining PCM.
    seek(p,72*60/92)
    expect(p.locator('#play')).to_have_attribute('aria-busy','true')
    p.tap('#next')
    p.tap('#next')
    expect(p.locator('#play')).to_have_attribute('aria-busy','true')
    p.evaluate('unblock()')
    playback(p,True)
    until(p,'liveClock.beat>.4')
    assert queue(p)['index']==2
    assert p.evaluate('!cold.length&&!attempts.length&&liveClock.cursor>.4')
    print('Live banks cover the opening, scene lookahead, cold seek and two replacements.',flush=True)


def live_resume(ctx):
    ctx.add_init_script(DELAY)
    ctx.add_init_script("""localStorage.setItem('orbita.v1.queue',JSON.stringify({
      active:true,autoplay:false,items:['transit'],source:'night',index:0,position:72
    }))""")
    p=page(ctx,LOCAL+'?audio=live')
    p.tap('#listen-start')
    until(p,'packets()>=2')
    p.evaluate('opening()')
    p.wait_for_timeout(80)
    expect(p.locator('#play')).to_have_attribute('aria-busy','true')
    p.evaluate('unblock()')
    playback(p,True)
    until(p,"Number(document.querySelector('#seek').value)>47")
    assert p.evaluate('!attempts.length')
    print('Restored positions await the right PCM before resuming.',flush=True)


def live_fallback(ctx):
    ctx.add_init_script("""window.Worker=undefined;
      localStorage.setItem('orbita.v1.queue',JSON.stringify({active:true,autoplay:false}));""")
    p=page(ctx,LOCAL+'?audio=live&auto=off#night')
    p.tap('#listen-start')
    playback(p,True)
    until(p,"Number(document.querySelector('#seek').value)>.1")
    expect(p.locator('#play')).to_have_attribute('data-output','live')
    expect(p.locator('#sound-recovery')).to_be_hidden()
    print('Without a worker the live instrument still starts.',flush=True)


def main():
    args=['--mute-audio','--autoplay-policy=user-gesture-required']
    with sync_playwright() as pw,pw.chromium.launch(args=args) as b:
        for case in [live_banks,live_resume,live_fallback]:
            with b.new_context(offline=True,has_touch=True,is_mobile=True,viewport=dict(width=390,height=844)) as ctx:
                case(ctx)
                assert not ERRORS,ERRORS
        for case in [lambda c:cancellation(c,False),lambda c:cancellation(c,True),replacement,compare,unavailable]:
            with b.new_context(offline=True,has_touch=True,is_mobile=True,viewport=dict(width=390,height=844),user_agent=IPHONE) as ctx:
                case(ctx)
                assert not ERRORS,ERRORS


if __name__=='__main__':main()
