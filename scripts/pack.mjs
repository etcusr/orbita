// Bundle as a single portable HTML document without a framework or network access.
import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import { english, languageLink } from './locale.mjs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { Script } from 'node:vm';
import score from '../src/score.js';
import Radio from '../src/radio.js';
// Fail before touching a working instrument if a preset or a script is invalid.
for (const piece of score.presets) score.validate(piece);
for (const track of [...Radio.night,...Radio.album,...Radio.windows,...Radio.classics]) score.validate(track.score);
const root = fileURLToPath(new URL('../', import.meta.url));
const read = file => readFile(join(root, file), 'utf8');
const readData = async (file,type) => 'data:'+type+';base64,'+(await readFile(join(root,file))).toString('base64');
const inline = (script,id) => {
  new Script(script,{filename:id+'.js'});
  if (/<\/script/i.test(script)) throw new Error('Unescaped script end in '+id);
  return '<script id="'+id+'">\n'+script+'\n</script>';
};
const scripts = async names => (await Promise.all(names.map(name=>read(name+'.js')))).join('\n');
let [shell,styles,icon,samples,engine,controls,manrope,prata] = await Promise.all([
  read('src/shell.html'), read('src/style.css'), readData('assets/orbita.svg','image/svg+xml'),
  read('assets/samples.js'),
  scripts(['src/icons','src/score','src/sun','src/nebula','src/miniatures','src/planets','src/quality','src/trajectory','src/belt','src/debris','src/constellation','src/scene','src/galaxy','src/fjord','src/ice','src/boreal','src/aurora','src/portrait','src/horizon','src/rise','src/nursery','src/ocean','src/worlds','src/keys','src/synth','src/audio','src/transport']),
  scripts(['src/midi','src/mux','src/film','src/movie','src/roll','src/echo','src/card','src/export','src/arrange','src/night','src/standard','src/album','src/composer','src/radio','src/taste','src/covers','src/listening','src/sounds','src/air','src/answer','src/guest','src/comet','src/meter','src/camera','src/app']), read('assets/fonts/Manrope-OFL.txt'), read('assets/fonts/Prata-OFL.txt')
]);
const print=(await read('assets/sleeves.txt')).trim().split(/\s+/);
if(print.some(id=>!Radio.find(id))||new Set(print).size!==print.length)throw Error('Cover index');
const sheet=await readData('assets/sleeves.webp','image/webp');
controls=controls.replace('/* print order */[]',()=>JSON.stringify(print)).replace('/* small print */',()=>sheet);
const materials=await readData('assets/materials.webp','image/webp');
engine=engine.replace('/* miniature materials */',()=>materials);
const cloud=await readData('assets/nebula.webp','image/webp');
engine=engine.replace('/* nebula layers */',()=>cloud);
const nursery=await readData('assets/nursery.webp','image/webp');
const ocean=await readData('assets/ocean.webp','image/webp');
engine=engine.replace('/* nursery layers */',()=>nursery).replace('/* ocean sheet */',()=>ocean);
const limb=await readData('assets/limb.webp','image/webp');
engine=engine.replace('/* planet limb */',()=>limb);
styles+='\n'+await read('src/performance.css');
styles+='\n'+await read('src/expression.css');
styles+='\n'+await read('src/listening.css');
styles+='\n'+await read('src/sounds.css');
styles+='\n'+await read('src/air.css');
styles+='\n'+await read('src/camera.css');
styles+='\n'+await read('src/player.css');
styles+='\n'+await read('src/comet.css');
styles+='\n'+await read('src/flight.css');
controls=(await scripts(['src/media','src/preview','src/director','src/scenery','src/awake','src/flight']))+'\n'+controls;
const scenes=['orbits','galaxy','planet','aurora','nursery','ocean','horizon','rise'];
const previews=Object.fromEntries(await Promise.all(scenes.map(async name=>
  [name,await readData('assets/scenes/'+name+'.webp','image/webp')])));
controls=controls.replace('/* scene previews */{}',()=>JSON.stringify(previews));
for (const [asset,type] of [['sky.webp','image/webp'], ['fonts/Manrope.ttf','font/ttf'], ['fonts/Prata.ttf','font/ttf']]) {
  const name='../assets/'+asset;
  if (!styles.includes(name)) throw new Error('Missing reference to '+asset);
  styles=styles.replaceAll(name,await readData('assets/'+asset,type));
}
styles+='\n/*\n'+manrope+'\n'+prata+'\n*/\n';
function bundle(lang) {
  const translate=lang==='en'?english:value=>value;
  const page=translate(shell).replaceAll('assets/orbita.svg',icon)
    .replace('<!-- language -->',languageLink(lang))
    .replace('<link rel="stylesheet" href="src/style.css">',()=>'<style id="theme">\n'+styles+'</style>')
    .replace('<!-- scripts -->',()=>inline(samples+'\n'+translate(engine),'engine')+'\n  '+inline(translate(controls),'controls'));
  if (page.includes('src="src/') || page.includes('src="assets/') || !page.includes('<script id="controls">')) {
    throw new Error('Bundle contains unresolved assets or scripts');
  }
  return page;
}
const pages=[['index.html',bundle('ru')],['en/index.html',bundle('en')]];
await mkdir(join(root,'en'),{recursive:true});
for (const [file,page] of pages) {
  const dest=join(root,file);
  await writeFile(dest+'.new',page);
  await rename(dest+'.new',dest);
  console.log(file+' · '+(Buffer.byteLength(page)/1048576).toFixed(2)+' MiB');
}
