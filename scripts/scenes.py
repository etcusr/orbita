"""Render the offline gallery, procedural hemisphere and Cassiopeia film."""
from pathlib import Path
import argparse
import subprocess
import sys
import tempfile
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
CREATE = r"""async () => {
    await document.fonts.ready;
    const piece=OrbitaScore.clone(OrbitaStandard[0].score);
    // The violin leads into the high piano reprise.
    const start=20*piece.meter;
    const events=OrbitaScore.events(piece,start,piece.loop.length)
      .map(e=>({...e,time:(e.beat-start)*60/piece.bpm}));
    piece.loop.notes=piece.loop.notes.filter(n=>n.beat>=start).map(n=>({...n,beat:n.beat-start}));
    for(const p of piece.planets)p.offset=(p.offset+start)%p.period;
    const canvas=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h});
    const save=(blob,name)=>{
      const url=URL.createObjectURL(blob);
      Object.assign(document.createElement('a'),{href:url,download:name}).click();
      setTimeout(()=>URL.revokeObjectURL(url),20000);
    };
    const seconds=38;
    const options={piece,events,seconds,titled:false};
    window.stills=async()=>{
      const wall=canvas(1940,730),target=wall.getContext('2d');
      target.fillStyle='#070a10';target.fillRect(0,0,wall.width,wall.height);
      const scenes=OrbitaScene.names;
      for(const [i,scene] of scenes.entries()){
        const view=await OrbitaMovie.create({...options,camera:{scene,planet:4},canvas:canvas(1280,720)});
        view.draw([3.74,14.4,4.8,10.5,1.77,9.3][i]);
        const x=i%3*650, y=Math.floor(i/3)*370;
        target.drawImage(view.canvas,x,y,640,360);
        const thumb=canvas(510,300);
        const c=thumb.getContext('2d',{alpha:false});
        c.imageSmoothingQuality='high';
        c.drawImage(view.canvas,28,0,1224,720,0,0,510,300);
        window[scene+'Image']=thumb;
        view.dispose();
      }
      window.wall=wall;
    };
    window.capture=async name=>{
      const thumb=name!=='scenes';
      const source=thumb?window[name+'Image']:wall;
      const blob=await new Promise(ok=>source.toBlob(ok,thumb?'image/webp':'image/png',.91));
      if(!blob)throw new Error('Empty image');
      save(blob,name+(thumb?'.webp':'.png'));
    };
    window.wallpaper=async name=>{
      // Frame the orbit along the long axis of a phone, preserving
      // space for a clock above the sky and a home indicator below.
      const scene=name==='atlas'?'galaxy':name;
      const time={aurora:10.5,galaxy:14.25,atlas:55.5}[name];
      const view=await OrbitaMovie.create({...options,seconds:60,camera:{scene,planet:4},canvas:canvas(1206,2622)});
      try{
        view.draw(time);
        const blob=await new Promise(ok=>view.canvas.toBlob(ok,'image/png'));
        if(!blob)throw new Error('Empty wallpaper');
        save(blob,name+'.png');
      }finally{view.dispose();}
    };
    window.film=async()=>{
      const movie=await OrbitaMovie.create({...options,canvas:canvas(1280,720),tour:true});
      const wav=await new OrbitaAudio().render(events,seconds,piece.space/100);
      let last=0;
      const blob=await OrbitaFilm.render({...movie,wav,seconds,progress(t){
        if(t>=last+.1){last=t;console.log(Math.round(t*100)+'%');}
      }});
      movie.dispose();
      save(blob,'horizon.'+blob.type.split('/')[1]);
    };
    return [events.length,await OrbitaFilm.support(1280,720)];
}"""


def screens(browser, folder, cinema=False):
    """Capture the instrument or the opening credits of a real flight."""
    def wait_for_time(page, seconds):
        page.evaluate('''seconds => new Promise((ok,fail)=>{
            const start=performance.now();
            const el=document.getElementById('seek');
            function check(){
                if(el.valueAsNumber>=seconds)ok();
                else if(performance.now()-start>12000)fail(Error('No playback'));
                else requestAnimationFrame(check);
            }
            check();
        })''',seconds)

    for locale, suffix in [('', ''), ('en', '-en')]:
        p = browser.new_page(offline=True, viewport=dict(width=1280, height=720))
        route='?scene=galaxy&auto=music&flight=1' if cinema else ''
        p.goto((ROOT/locale/'index.html').as_uri()+route+'#night')
        p.evaluate('document.fonts.ready')
        if p.is_visible('#listen-start'):
            p.click('#listen-start')
        p.mouse.move(1,1)
        wait_for_time(p,.3)
        if cinema:
            p.wait_for_selector('#film-cover[aria-expanded=false]',timeout=7000)
            wait_for_time(p,3.8)
            p.screenshot(path=str(folder/('cinema'+suffix+'.jpg')),type='jpeg',quality=94)
            p.close()
            continue
        p.evaluate('''() => {
            const el=document.getElementById('seek');
            el.value=11.6;
            el.dispatchEvent(new Event('input'));
        }''')
        wait_for_time(p,12.35)
        p.screenshot(path=str(folder/('dawn'+suffix+'.png')))
        p.close()


def globe(browser, folder):
    """Encode the procedural night hemisphere as a transparent WebP."""
    with tempfile.TemporaryDirectory() as temp:
        raw=Path(temp)/'limb.rgba'
        subprocess.run(['node',str(ROOT/'scripts/limb.mjs'),str(raw)],check=True)
        p=browser.new_page(offline=True)
        p.set_content('<input type=file><canvas width=2688 height=960></canvas>')
        p.set_input_files('input',str(raw))
        with p.expect_download() as download:
            p.evaluate("""async()=>{
                const bytes=await document.querySelector('input').files[0].arrayBuffer();
                const canvas=document.querySelector('canvas'), c=canvas.getContext('2d');
                c.putImageData(new ImageData(new Uint8ClampedArray(bytes),canvas.width),0,0);
                const webp=await new Promise(ok=>canvas.toBlob(ok,'image/webp',.94));
                Object.assign(document.createElement('a'),{href:URL.createObjectURL(webp),download:'limb.webp'}).click();
            }""")
        dest=folder/'limb.webp'
        download.value.save_as(dest)
        print(dest,dest.stat().st_size)


def nebula(browser, folder):
    """Render the uncoloured emission sky from its procedural fallback."""
    page=browser.new_page(offline=True)
    page.add_script_tag(path=str(ROOT/'src/sun.js'))
    code=(ROOT/'src/nebula.js').read_text()
    marker='  const listeners=new Set();'
    page.add_script_tag(content=code.replace(marker,
        '  window.nebulaLayers={cloud,fullWidth,fullHeight};return;'))
    with page.expect_download() as job:
        page.evaluate((ROOT/'scripts/nebula.js').read_text())
    dest=folder/'nebula.webp'
    job.value.save_as(dest)
    print(dest,dest.stat().st_size)


def materials(browser, folder):
    """Make the live miniature sheet directly from the full-size renderer."""
    page=browser.new_page(offline=True)
    for name in ['sun','belt','planets']:
        code=(ROOT/'src'/(name+'.js')).read_text()
        if name=='sun':
            code=code.replace('window.OrbitaSun=', 'window.sunLayers={corona,plasma,rotate};window.OrbitaSun=')
        if name=='planets':
            code=code.replace('window.PlanetArt =', 'window.materials={texture,bodies};window.PlanetArt =')
        page.add_script_tag(content=code)
    with page.expect_download() as job:
        page.evaluate((ROOT/'scripts/materials.js').read_text())
    dest=folder/'materials.webp'
    job.value.save_as(dest)
    print(dest,dest.stat().st_size)


def sleeves(browser, folder):
    """Render the queue thumbnails with the same paint functions as the PNGs."""
    page=browser.new_page(offline=True)
    for name in ['score','arrange','night','standard','album','composer','radio','covers']:
        page.add_script_tag(path=str(ROOT/'src'/(name+'.js')))
    with page.expect_download() as job:
        ids=page.evaluate((ROOT/'scripts/sleeves.js').read_text())
    dest=folder/'sleeves.webp'
    job.value.save_as(dest)
    (folder/'sleeves.txt').write_text(' '.join(ids)+'\n')
    print(dest,dest.stat().st_size)


def backdrop(browser, folder):
    """Re-encode the star field without changing resolution or composition."""
    page=browser.new_page(offline=True)
    page.set_content('<input type=file>')
    page.set_input_files('input',str(ROOT/'assets'/'sky.png'))
    with page.expect_download() as job:
        result=page.evaluate((ROOT/'scripts/backdrop.js').read_text(),.94)
    if result['miss'] or result['luma']<45:
        raise ValueError('Check sky detail',result)
    dest=folder/'sky.webp'
    job.value.save_as(dest)
    print(dest,result)


def generate(folder, video, screen=False, limb=False, sheet=False, covers=False, sky=False, wallpaper=False, clouds=False, cinema=False):
    folder.mkdir(exist_ok=True,parents=True)
    flags=['--mute-audio']
    if sys.platform=='darwin':
        flags.extend(['--use-angle=metal','--enable-gpu'])
    with sync_playwright() as pw, pw.chromium.launch(args=flags) as browser:
        if clouds:
            return nebula(browser, folder)
        if sky:
            return backdrop(browser, folder)
        if covers:
            return sleeves(browser, folder)
        if sheet:
            return materials(browser, folder)
        if limb:
            return globe(browser, folder)
        if screen or cinema:
            return screens(browser, folder, cinema)
        p = browser.new_page(offline=True)
        p.set_default_timeout(120000)
        p.on('console', lambda message: print(message.text[:160], flush=True))
        errors = []
        p.on('pageerror', lambda e: errors.append(str(e)))
        p.goto((ROOT/'index.html').as_uri()+'#studio')
        print(p.evaluate(CREATE), flush=True)
        if video:
            names=['horizon']
        elif wallpaper:
            names=['aurora','galaxy','atlas']
        else:
            names=p.evaluate('[...OrbitaScene.names,"scenes"]')
            p.evaluate('stills()')
        for name in names:
            with p.expect_download(timeout=300000) as download:
                if video:p.evaluate('film()')
                elif wallpaper:p.evaluate('name=>wallpaper(name)',name)
                else:p.evaluate('name=>capture(name)',name)
            file = download.value
            out=folder/file.suggested_filename
            file.save_as(out)
            print(out,out.stat().st_size,flush=True)
        assert not errors,errors


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path, nargs='?', default=ROOT/'.scratch'/'scenes')
    kind=parser.add_mutually_exclusive_group()
    kind.add_argument('--video', action='store_true')
    kind.add_argument('--screen', action='store_true')
    kind.add_argument('--cinema', action='store_true')
    kind.add_argument('--limb', action='store_true')
    kind.add_argument('--materials', action='store_true')
    kind.add_argument('--sleeves', action='store_true')
    kind.add_argument('--backdrop', action='store_true')
    kind.add_argument('--wallpapers', action='store_true')
    kind.add_argument('--nebula', action='store_true')
    args=parser.parse_args()
    generate(args.folder,args.video,screen=args.screen,limb=args.limb,sheet=args.materials,
             covers=args.sleeves,sky=args.backdrop,wallpaper=args.wallpapers,clouds=args.nebula,cinema=args.cinema)
