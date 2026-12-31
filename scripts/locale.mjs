// Translate complete literals and HTML text nodes before bundling, never
// strings read from a listener's score, file, URL, or browser storage.
import { readFile } from 'node:fs/promises';
const messages=JSON.parse(await readFile(new URL('../locales/en.json',import.meta.url),'utf8'));
const cyrillic=/[а-яё«»]/iu;
const fields=/[^<>"'`$\n\r{}]+/gu;
export function english(source) {
  return source.replace(fields, part=>{
    if (!cyrillic.test(part)) return part;
    const key=part.trim(), text=messages[key];
    if (!text || /[<>"'`$\n\r{}]/u.test(text)) throw Error('Missing or invalid translation: '+key);
    return part.replace(key,()=>text);
  }).replaceAll('<html lang="ru">','<html lang="en">')
    .replace('content="ru_RU"','content="en_US"')
    .replace('property="og:url" content="https://etcusr.github.io/orbita/"','property="og:url" content="https://etcusr.github.io/orbita/en/"')
    .replace('examples/dawn.png','examples/dawn-en.png')
    .replace(/examples\/(dawn|windows|night|classic)\.m4a/g,'../examples/$1-en.m4a');
}
export function languageLink(lang) {
  const [other,href,name]=lang==='ru'?['en','en/','English']:['ru','../','Русский'];
  return '<a id="language" lang="'+other+'" hreflang="'+other+'" href="'+href+
    '" title="'+name+'" aria-label="'+name+'">'+other.toUpperCase()+'</a>';
}
