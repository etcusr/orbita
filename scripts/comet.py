"""Film the last six bars of Night Line with a live eight-note reply."""
import argparse
from pathlib import Path
import sys
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]
SHOT=r"""async () => {
    const piece=OrbitaScore.clone(OrbitaNight[0].score);
    const seed=127,seconds=17,start=piece.loop.length-24,unit=60/piece.bpm;
    const catchAt=16*unit, first=catchAt-10.5*unit;
    const reply=OrbitaAnswer(piece,start+16,seed);
    const beats=reply.map(e=>e.offset);
    const events=OrbitaScore.events(piece,start,piece.loop.length)
      .map(e=>({...e,time:(e.beat-start)*unit}))
      .concat(reply.map(e=>({...e,loop:true,time:catchAt+e.offset})))
      .sort((a,b)=>a.time-b.time);
    const canvas=Object.assign(document.createElement('canvas'),{width:720,height:1280});
    const sky=await OrbitaMovie.create({piece,events,canvas,seconds,titled:false,camera:{scene:'galaxy'}});
    const c=canvas.getContext('2d'), guest=new OrbitaGuest();
    const stage={w:405,h:720,a:143,b:560,margin:39};
    function draw(t) {
      sky.draw(t);
      if(t<first||t>catchAt+beats.at(-1)+.8)return;
      const time=Math.min(t,catchAt)-first;
      const position=OrbitaComet.pose({time,life:16*unit,seed,beats,caught:t>=catchAt?t-catchAt:null},stage);
      c.save();
      const f=Math.min(time/.8,1);
      c.globalAlpha=f*f*(3-2*f);
      c.scale(720/stage.w,1280/stage.h);
      guest.draw(c,position);
      c.restore();
    }
    function save(file,name) {
      const url=URL.createObjectURL(file);
      Object.assign(document.createElement('a'),{href:url,download:name}).click();
      setTimeout(()=>URL.revokeObjectURL(url),20000);
    }
    const audio=()=>new OrbitaAudio().render(events,seconds,piece.space/100);
    window.review=async()=>{
      const wall=Object.assign(document.createElement('canvas'),{width:900,height:640});
      const ink=wall.getContext('2d');
      ink.imageSmoothingQuality='high';
      for(const [i,t] of [2,4.2,6,8,10.4,10.74,11.56,12.54,13.55,14.55].entries()){
        draw(t);
        ink.drawImage(canvas,i%5*180,Math.floor(i/5)*320,180,320);
      }
      save(await new Promise(ok=>wall.toBlob(ok)),'frames.png');
    };
    window.listen=async()=>save(await audio(),'comet.wav');
    window.film=async()=>{
      const wav=await audio();
      const clip=await OrbitaFilm.render({canvas,draw,wav,seconds});
      sky.dispose();
      guest.dispose();
      if(clip.type!=='video/mp4')throw Error('H.264 and AAC support required');
      save(clip,'comet.mp4');
    };
    return [events.length,catchAt,reply.map(n=>[n.voice,n.midi,n.offset])];
}"""


def generate(folder,review=False):
    folder.mkdir(exist_ok=True,parents=True)
    flags=['--mute-audio']
    if sys.platform=='darwin':
        flags.extend(['--use-angle=metal','--enable-gpu'])
    with sync_playwright() as pw,pw.chromium.launch(args=flags) as browser:
        p=browser.new_page(offline=True)
        p.set_default_timeout(300000)
        errors=[]
        p.on('pageerror',lambda e: errors.append(str(e)))
        p.goto((ROOT/'index.html').as_uri()+'#studio')
        print(p.evaluate(SHOT),flush=True)
        for action in (['review','listen'] if review else ['film']):
            with p.expect_download() as job:p.evaluate(action+'()')
            file=job.value
            out=folder/file.suggested_filename
            file.save_as(out)
            print(out,out.stat().st_size,flush=True)
        assert not errors,errors


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder',type=Path,nargs='?',default=ROOT/'.scratch'/'visitor')
    parser.add_argument('--review',action='store_true')
    args=parser.parse_args()
    generate(args.folder,args.review)
