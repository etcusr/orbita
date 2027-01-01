/* A postcard gets only the common engine, artwork and the explicitly selected
   composition. No collection, draft, history, file paths or browser preferences. */
(() => {
  'use strict';
  function init() {
    const $=id=>document.getElementById(id);
    const card=JSON.parse($('letter').textContent);
    const score=OrbitaScore.validate(card.score);
    document.title=score.name+' · Орбита';
    $('title').textContent=score.name;
    $('message').textContent=card.message;
    const audio=new OrbitaAudio();
    const retry=()=>{ audio.reset();$('play-label').textContent='Включить звук'; };
    const preview=OrbitaAudio.supported?null:new OrbitaPreview();
    const clock=preview?new OrbitaPlayer(audio,state,retry,{current:()=>null}):new OrbitaTransport(audio,state,retry);
    let raf=0;
    function invalidate() {
      if (!raf&&!document.hidden) raf=requestAnimationFrame(draw);
    }
    const keys=new OrbitaKeys($('pads'),{hit,point(id){ sky.pointed=id;invalidate(); }});
    async function hit(p) {
      if (!p || p.muted || !p.volume) return;
      try {
        const note=OrbitaScore.note(score,p,clock.beat);
        if(preview) {
          if(!await preview.play(note,score.space/100,.75))return;
        } else {
          await audio.unlock();
          audio.play(note);
        }
        sky.lookAt(p.id);
        sky.flash(p.id,true,performance.now(),note);
        keys.flash(p.id,true);
      } catch { if(!clock.playing) retry(); }
    }
    const sky=new OrbitaScene($('field'),{
      running:()=>clock.playing,reserve:()=>clock.reserve(),strike:id=>hit(score.planets.find(p=>p.id===id)),
      readOnly:true, invalidate, choose:id=>hit(score.planets.find(p=>p.id===id)),
      hint:hit=>keys.link(hit?.id)
    });
    keys.update(score);
    sky.mode=card.effect||'constellation';
    sky.setView(card.view,true);
    function draw(now) {
      raf=0;
      audio.monitor(clock,retry);
      clock.pulses((id,live,age,event)=>{
        sky.flash(id,live,now-age,event);
        keys.flash(id,live);
      });
      sky.draw(clock.beat,clock.seconds,now);
      if (clock.playing||sky.active(now)) invalidate();
    }
    function state() {
      $('listen-card').setAttribute('aria-busy',String(clock.pending));
      $('play-icon').innerHTML=icon(clock.pending?'close':clock.playing?'pause':'play',22);
      $('play-label').textContent=clock.pending?'Готовлю звук…':clock.playing?'Пауза':clock.seconds?'Продолжить':
        OrbitaAudio.tapFirst&&!audio.ctx?'Включить звук':'Слушать';
      $('listen-card').setAttribute('aria-label',clock.pending?'Отмена':$('play-label').textContent);
      invalidate();
    }
    $('listen-card').onclick=()=>{
      preview?.stop();
      if(clock.playing||clock.pending)clock.pause();
      else clock.play();
    };
    document.addEventListener('keydown',e=>{
      if (keys.handle(e,1)) return;
      if (e.code==='Space'&&!e.target.closest('.pad')) { e.preventDefault(); if (!e.repeat) $('listen-card').click(); }
    });
    window.addEventListener('pagehide',()=>{preview?.stop();clock.pause();});
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden){
        preview?.stop();
        if(raf)cancelAnimationFrame(raf);
        raf=0;
      } else invalidate();
    });
    sky.names=false;
    audio.prepare(score);
    clock.sync(score);
    sky.load(score);
    state();
  }

  window.OrbitaCard = function card(score,message,effect='constellation',view) {
    const music=JSON.stringify({orbita:1,score,message,effect,view}).replaceAll('<','\\u003c');
    const src=document.getElementById('engine').textContent;
    const css=document.getElementById('theme').textContent;
    const logo=document.querySelector('link[rel="icon"]').getAttribute('href');
    if (!logo.startsWith('data:image/svg+xml;base64,')) throw new Error('No bundled artwork');
    const end='</scr'+'ipt>';
    const html=`<!doctype html>
<html lang="ru"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; worker-src blob:; media-src blob:; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Орбита</title><link rel="icon" href="${logo}"><style>${css}</style></head>
<body class="postcard"><div id="app">
<div class="brand"><img alt="" src="${logo}">Орбита</div>
<main><div id="field"><canvas id="sky" aria-hidden="true"></canvas>
<div id="bodies" role="group" aria-label="Сыграть отдельные планеты"></div></div></main>
<div class="dedication"><h1 id="title"></h1><p id="message"></p>
<div id="pads" class="pads" role="group" aria-label="Играйте вместе с музыкой"></div>
<button id="listen-card" class="primary"><span id="play-icon"></span><span id="play-label">Слушать</span></button></div>
</div>
<script id="letter" type="application/json">${music}${end}
<script>${src}
(${init.toString()})();${end}
</body></html>`;
    return new Blob([html],{type:'text/html;charset=utf-8'});
  };
})();
