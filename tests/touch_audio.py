"""Simulate WebKit's gesture, interrupted and stuck-device states in a real
browser. This supplements the WebKit checks; it does not emulate iOS audio IO."""
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
ROOT=Path(__file__).resolve().parents[1]
IPHONE='Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1'
PROBE="""()=>{
  const Native=window.AudioContext;
  const probe=window.probe={contexts:[],requests:0,notes:0,fail:'',hold:false};
  const get=Object.getOwnPropertyDescriptor(BaseAudioContext.prototype,'state').get;
  const time=Object.getOwnPropertyDescriptor(BaseAudioContext.prototype,'currentTime').get;
  const state=ctx=>get.call(ctx);
  Object.defineProperty(navigator,'audioSession',{value:{type:'auto'}});
  window.AudioContext=class extends Native {
    constructor(opts){
      super(opts);probe.contexts.push(this);
      if (probe.fail==='effects') {
        this.createStereoPanner=undefined;
        this.createWaveShaper=()=>{throw new DOMException('Locked','NotSupportedError')};
        this.createConvolver=()=>{throw new DOMException('Locked','NotSupportedError')};
      }
    }
    get state() {
      if (this.broken||probe.fail==='denied'||probe.fail==='pending') return 'suspended';
      return this.interrupted?'interrupted':state(this);
    }
    get currentTime(){ return probe.hold?0:time.call(this); }
    resume(){
      probe.requests++;
      if(probe.fail==='denied'){this.broken=true;return Promise.reject(new DOMException('Blocked','NotAllowedError'));}
      if(probe.fail==='pending'){this.broken=true;return new Promise(()=>{});}
      this.interrupted=false;
      return super.resume();
    }
    createBufferSource(){
      const node=super.createBufferSource(), start=node.start;
      node.start=function(...args){probe.notes++;return start.apply(node,args)};
      return node;
    }
  };
  if(navigator.mediaDevices) navigator.mediaDevices.getUserMedia=()=>{throw Error('unexpected capture')};
}"""
def until(page, expression):
    # wait_for_function uses eval between frames under a restrictive CSP.
    for _ in range(120):
        if page.evaluate(expression): return
        page.wait_for_timeout(40)
    raise AssertionError(expression)

def main():
    errors=[]
    with sync_playwright() as pw,pw.chromium.launch(args=['--mute-audio','--autoplay-policy=user-gesture-required']) as b:
        for fail in ['','denied','pending','effects','frozen','key','interruption']:
            en=fail in ['pending','effects']
            with b.new_context(offline=True,has_touch=True,is_mobile=True,viewport=dict(width=375,height=700),user_agent=IPHONE) as ctx:
                p=ctx.new_page()
                p.on('pageerror',lambda e: errors.append(str(e)))
                p.add_init_script('('+PROBE+')()')
                p.goto((ROOT/('en' if en else '')/'index.html').as_uri()+'?audio=live#night')
                p.set_default_timeout(6500)
                p.wait_for_timeout(250)
                btn=p.locator('#listen-start')
                expect(btn).to_have_text('Unmute' if en else 'Включить звук')
                assert p.evaluate('probe.contexts.length')==0
                p.evaluate('f=>probe.fail=f',fail)
                if fail=='key':
                    p.tap('#pads button:first-child')
                    until(p,'probe.notes===1')
                    expect(btn).to_be_visible()
                    assert p.evaluate('probe.contexts.length')==1
                p.tap('#listen-start')
                if fail in ['denied','pending']:
                    expect(p.locator('#sound-recovery')).to_be_visible()
                    expect(p.locator('#sound-retry')).to_be_enabled()
                    p.evaluate("probe.fail=''")
                    p.tap('#sound-retry')
                    assert p.evaluate('probe.contexts.length')==2
                until(p,'probe.notes>=5')
                expect(btn).to_be_hidden()
                assert p.evaluate('navigator.audioSession.type')=='playback'
                if fail=='interruption':
                    p.evaluate("()=>{probe.contexts[0].interrupted=true;probe.former=probe.requests}")
                    until(p,'probe.requests>probe.former&&probe.contexts[0].state==="running"')
                    p.tap('#play')
                    p.evaluate("()=>{probe.contexts[0].interrupted=true;probe.former=probe.requests;document.dispatchEvent(new Event('visibilitychange'));}")
                    p.wait_for_timeout(350)
                    assert p.evaluate('probe.requests===probe.former')
                    p.tap('#play')
                    expect(btn).to_be_hidden()
                if fail=='frozen':
                    p.evaluate('probe.hold=true')
                    expect(p.locator('#sound-retry')).to_be_visible()
                    p.evaluate('probe.hold=false')
                    p.tap('#sound-retry')
                    expect(btn).to_be_hidden()
                    assert p.evaluate('probe.contexts.length')==2
                expect(p.locator('#sound-recovery')).to_be_hidden()
                assert not errors,errors
                print('Tap audio',fail or 'gesture','passed',flush=True)
if __name__=='__main__':main()
