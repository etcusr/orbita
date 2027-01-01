/* Each export freezes the score and effect mode at the moment it opens. */
(function() {
  'use strict';
  function showExport({score,mode,view:camera,audio,dialog,modalBody,show,notify,reserve}) {
    const S=window.OrbitaScore;
    const $=id=>document.getElementById(id);
    const piece=S.clone(score);
    show('Экспорт',`
      <div class="choices" id="formats">
        <button data-type="wav">WAV</button>
        <button data-type="mid">MIDI</button>
        <button data-type="video">Видео</button>
        <button data-type="json">Система</button>
        <button data-type="html">Открытка</button>
      </div>
      <p id="output-type"></p>
      <div id="movie" class="grid" hidden>
        <div id="film-poster"><canvas id="film-preview" aria-label="Образец кадра"></canvas></div>
        <div class="frame-controls">
          <div class="choices" id="aspect" role="group" aria-label="Формат кадра">
            <button data-format="wide" aria-label="Горизонтальный" aria-pressed="true">16:9</button>
            <button data-format="tall" aria-label="Вертикальный" aria-pressed="false">9:16</button>
          </div>
          <div class="film-labels">
            <label><input id="titled" type="checkbox" checked>С названием</label>
            <label><input id="tour" type="checkbox">Все сцены</label>
          </div>
        </div>
      </div>
      <div id="greeting" class="grid" hidden>
        <label for="message">Послание на открытке</label>
        <textarea id="message" maxlength="160" placeholder="Например, «Вот как звучит наше небо»"></textarea>
      </div>
      <div id="length-choice" class="grid">
        <h3>Длительность</h3>
        <div class="choices" id="lengths">
          <button data-seconds="15">0:15</button><button data-seconds="30">0:30</button><button data-seconds="60">1:00</button><button data-seconds="120">2:00</button>
          <button id="whole-part" style="grid-column:1/-1" hidden></button>
        </div>
      </div>
      <p class="error" id="render-error" hidden></p>
      <div id="film-progress" hidden>
        <progress id="film-meter" max="1" value="0" aria-label="Подготовка видео"></progress>
        <button class="action" id="cancel-film">Отменить</button>
      </div>
      <button class="primary" id="download"></button>`);
    const btn=$('download'), error=$('render-error');
    let type='wav', length=30, whole=false, busy=false, vertical=false, preview, profile, job, revision=0;
    const canvas=$('film-preview');
    const active=()=>dialog.open && btn.isConnected;
    function release() {
      preview?.dispose?.();
      preview=profile=null;
      canvas.width=canvas.height=1;
    }
    dialog.addEventListener('close',()=>{revision++;job?.abort();release();},{once:true});
    $('cancel-film').onclick=()=>job?.abort();
    const descriptions={
      wav:'Стереозапись с начала композиции. Звучание планет и реверберация сохранятся. Громкость устройства на запись не влияет.',
      mid:'Орбиты и записанная партия на отдельных дорожках. Тембры зависят от инструментов вашего секвенсора.',
      video:'Проверяю поддержку видео в браузере…',
      json:'Все орбиты, ноты и настройки в файле JSON. Откройте его через «Коллекцию» на другом устройстве.',
      html:'Ваша музыка, звёздное небо и короткое послание в одном HTML-файле. Чтобы послушать, откройте открытку в браузере.'
    };
    const beats=()=>whole?piece.loop.length:length*piece.bpm/60;
    const seconds=()=>whole?piece.loop.length*60/piece.bpm:length;
    function timeline() {
      return S.events(piece,0,beats()).map(e=>({...e,time:e.beat*60/piece.bpm}));
    }
    async function prepare() {
      const version=++revision;
      const current=()=>version===revision && type==='video' && active();
      const width=vertical?720:1280, height=vertical?1280:720;
      preview?.dispose?.();
      preview=profile=null;
      btn.disabled=true;
      btn.textContent='Готовлю кадр…';
      $('film-poster').hidden=false;
      $('output-type').textContent=descriptions.video;
      try {
        const codec=await OrbitaFilm.support(width,height);
        if (!current()) return;
        if (!codec) {
          $('film-poster').hidden=true;
          $('output-type').textContent='Браузер не умеет записывать видео со звуком в этом формате. Можно скачать открытку или WAV.';
          btn.textContent='Видео недоступно';
          return;
        }
        canvas.width=width;
        canvas.height=height;
        const tour=$('tour').checked;
        const view=await OrbitaMovie.create({piece,canvas,events:timeline(),seconds:length,mode,camera,
          titled:$('titled').checked,tour,reserve});
        if (!current()) {view.dispose();return;}
        preview=view;
        view.draw(tour?length*.34:2.6);
        profile=codec;
        const format=codec.ext==='mp4'?'MP4':'WebM';
        $('output-type').textContent=format+' со звуком · '+width+' × '+height+' · 30 кадров/с';
        btn.disabled=false;
        btn.innerHTML=icon('download',17)+'Скачать '+format;
      } catch {
        if (!current()) return;
        release();
        $('film-poster').hidden=true;
        $('output-type').textContent='Не удалось подготовить кадр. Попробуйте другой формат.';
        btn.textContent='Видео недоступно';
      }
    }
    function options() {
      revision++;
      const film=type==='video';
      if (film) whole=false;
      if (film) length=Math.min(60,length);
      btn.disabled=false;
      $('output-type').textContent=descriptions[type];
      $('movie').hidden=!film;
      $('length-choice').hidden=['json','html'].includes(type);
      $('lengths').classList.toggle('short',film);
      $('greeting').hidden=type!=='html';
      $('render-error').hidden=true;
      for (const b of $('formats').children) b.setAttribute('aria-pressed',b.dataset.type===type);
      for (const b of $('lengths').children) {
        if (b.id==='whole-part') {
          b.hidden=film||!piece.loop?.notes.length;
          if (!b.hidden) b.textContent='Вся партия · '+(piece.loop.length*60/piece.bpm).toLocaleString(document.documentElement.lang,{maximumFractionDigits:1})+' с';
          b.setAttribute('aria-pressed',whole);
          continue;
        }
        b.hidden=film&&Number(b.dataset.seconds)>60;
        b.setAttribute('aria-pressed',!whole&&Number(b.dataset.seconds)===length);
      }
      if (film) return prepare();
      if(preview)release();
      btn.innerHTML=icon('download',17)+({wav:'Скачать WAV',mid:'Скачать MIDI',json:'Скачать систему',html:'Скачать открытку'})[type];
    }
    for (const b of $('formats').children) b.onclick=()=>{ if (!busy) { type=b.dataset.type; options(); } };
    for (const b of $('lengths').children) b.onclick=()=>{
      if (busy) return;
      whole=b.id==='whole-part';
      if (!whole) length=Number(b.dataset.seconds);
      options();
    };
    for (const b of $('aspect').children) b.onclick=()=>{
      if (busy) return;
      vertical=b.dataset.format==='tall';
      for (const item of $('aspect').children) item.setAttribute('aria-pressed',String(item===b));
      options();
    };
    $('titled').onchange=$('tour').onchange=options;
    options();
    btn.onclick=async()=>{
      if (busy || (type==='video'&&(!profile||!preview))) return;
      const beatsCount=beats();
      const events=timeline();
      if (type==='html' ? !S.events(piece,0,Math.max(32,piece.loop?.length||0)).length : !events.length && type!=='json') {
        error.textContent='В этом отрывке нет звучащих нот. Добавьте ноты или проверьте, какие партии включены.';
        error.hidden=false;
        return;
      }
      busy=true;
      error.hidden=true;
      job=new AbortController();
      const {signal}=job;
      modalBody.querySelectorAll('button:not(#cancel-film),input').forEach(b=>b.disabled=true);
      const pcm=type==='wav'&&typeof OfflineAudioContext!=='function';
      $('film-progress').hidden=type!=='video'&&!pcm;
      $('film-meter').hidden=pcm;
      $('film-meter').value=0;
      btn.textContent=type==='video'?'Готовлю звук…':'Готовлю файл…';
      try {
        let blob;
        if (type==='html') blob=OrbitaCard(piece,$('message').value.trim(),mode,camera);
        if (type==='json') blob=new Blob([JSON.stringify({orbita:1,score:piece},null,2)],{type:'application/json'});
        if (type==='mid') blob=new Blob([OrbitaMidi.encode(piece,events,beatsCount)],{type:'audio/midi'});
        if (type==='wav') blob=await audio.render(events,seconds(),piece.space/100,signal);
        if (type==='video') {
          const wav=await audio.render(events,length,piece.space/100,signal);
          if (signal.aborted||!active()) return;
          let previous=-1;
          blob=await OrbitaFilm.render({...preview,wav,seconds:length,signal,progress:value=>{
            const percent=Math.round(value*100);
            if (previous===percent || !active()) return;
            previous=percent;
            $('film-meter').value=value;
            btn.textContent='Готовлю видео · '+percent+'%';
          }});
        }
        if (signal.aborted||!active()) return;
        const url=URL.createObjectURL(blob);
        const a=document.createElement('a');
        a.href=url;
        const extension=type==='video'?blob.type.split('/')[1]:type;
        a.download=piece.name.replace(/[\\/:*?"<>|]/g,'-')+'.'+extension;
        modalBody.append(a);
        a.click();
        setTimeout(()=>URL.revokeObjectURL(url),60000);
        dialog.close();
        notify('Файл готов · '+a.download);
      } catch(err) {
        if (err.name!=='AbortError' && active()) {
          error.textContent='Не удалось собрать файл. Выберите меньшую длительность или другой формат.';
          error.hidden=false;
        }
      } finally {
        if (active()) {
          modalBody.querySelectorAll('button,input').forEach(b=>b.disabled=false);
          $('film-progress').hidden=true;
          const warn=!error.hidden;
          options();
          error.hidden=!warn;
        }
        job=null;
        busy=false;
      }
    };
  }

  window.OrbitaExport=showExport;
})();
