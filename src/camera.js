/* Scene choice is a listening preference, separate from the composition. */
(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  const names=OrbitaScene.names;
  const titles={orbits:'Орбиты',galaxy:'Полёт сквозь галактику',planet:'Крупный план',aurora:'Полярное сияние',
    nursery:'Звёздные ясли',ocean:'Океан двух лун',horizon:'Горизонт событий',rise:'Обсерватория'};
  const captions={
    orbits:'Меняйте ритм на орбитах и двигайте планеты.',
    galaxy:'Направляйте полёт мышью или пальцем. Нажмите на звёзды, чтобы сыграть ноту.',
    planet:'Поверните планету пальцем. Клавиши 1–8 выбирают другие планеты.',
    aurora:'Ведите пальцем по небу. Каждая партия подсвечивает свою часть сияния.',
    nursery:'Направляйте полёт между столпами пыли. Каждая клавиша зажигает свою группу молодых звёзд.',
    ocean:'Ведите пальцем над волнами. От каждой ноты по воде расходятся световые круги.',
    horizon:'Наклоняйте диск чёрной дыры движением вверх и вниз. Каждая клавиша зажигает своё кольцо.',
    rise:'Проведите пальцем над ледником. Играйте на клавишах, чтобы направлять лучи обсерватории к звёздам.'
  };
  // Inlined at build time so opening the gallery never compiles a shader.
  const previews=/* scene previews */{};
  const speeds=[.5,1,1.5,2];
  const director=OrbitaDirector;
  const periods={music:'В такт',quick:'Чаще',slow:'Реже',track:'По трекам'};
  // Use the display, including the area behind the browser controls.
  // High-density desktops keep their aspect ratio within the canvas budget.
  function displaySize(){
    const w=window.screen?.width||innerWidth,h=window.screen?.height||innerHeight;
    const d=Math.min(window.devicePixelRatio||1,Math.sqrt(3530000/(w*h)),3200/Math.max(w,h));
    return [w,h].map(n=>Math.max(1,Math.round(n*d)));
  }
  const format=n=>Number(n.toFixed(2)).toLocaleString(document.documentElement.lang)+'×';
  const label=(el,text)=>{el.title=text; el.setAttribute('aria-label',text);};

  class Camera {
    constructor(actions) {
      Object.assign(this,actions);
      this.sky.scenery=new OrbitaScenery(this.sky.actions.invalidate,previews);
      this.cuts=[];
      this.visits=0;
      this.nextWorld=0;
      this.featured=null;
      this.progress=-1;
      $('scenes').onclick=()=>this.open();
      $('comet-photo').onclick=()=>this.photo();
      $('compact-scenes').onclick=()=>$('compact').classList.contains('expanded')?this.open():this.next(1);
      $('world-back').onclick=()=>this.step(-1);
      $('world-next').onclick=()=>this.step(1);
      $('world-name').onclick=()=>this.strike(this.sky.planet);
      $('world-reset').onclick=()=>this.sky.centre();
      $('world-in').onclick=()=>this.zoom(1.16);
      $('world-out').onclick=()=>this.zoom(1/1.16);
      this.sky.systemMotion.addEventListener?.('change',()=>{
        this.sky.clear();
        this.plan();
        this.update();
      });
      this.sky.container.addEventListener('pointerdown',()=>this.anchor(this.clock.beat,7),true);
    }
    get shown(){return $('dialog').open&&!!($('gallery')||$('photo')||$('frame-report'));}
    init() {
      if(new URLSearchParams(location.search).get('fps')==='1'){
        this.stats=new OrbitaMeter();
        this.badge=$('scenes').querySelector('span');
        this.badge.classList.add('metering');
      }
      const saved=this.read('camera'), prior=this.read('cycle');
      this.sky.quality.choose(this.read('quality','auto'));
      this.sky.configure(saved);
      // Earlier builds saved automatic=false with every camera gesture.
      // Old versions with only an on/off switch inherit musical timing.
      const known=director.periods.includes(prior);
      this.period=known?prior:'music';
      this.sky.automatic=known?saved?.automatic!==false:true;
      this.home=this.sky.settings();
      if (!this.link(true)) this.update();
    }
    link(instant) {
      const route=/^#([a-z]+)(?:=([1-8]))?$/.exec(location.hash);
      const match=route&&OrbitaScene.valid(route[1])?route:null;
      const url=new URL(location.href);
      const key=url.searchParams.get('scene');
      const mode=url.searchParams.get('auto');
      const visit=url.searchParams.get('comet')==='1';
      const choose=director.periods.includes(mode)||mode==='off';
      const name=match?match[1]:key;
      if (!OrbitaScene.valid(name)&&!choose&&!visit) return false;
      if(visit) {
        url.searchParams.delete('comet');
        this.comet.invited=true;
      }
      if (match) url.hash='';
      if(key)url.searchParams.delete('scene');
      if(choose) {
        url.searchParams.delete('auto');
        this.sky.automatic=mode!=='off';
        if(this.sky.automatic)this.period=mode;
      }
      try{history.replaceState(history.state,'',url.pathname+url.search+url.hash);}catch{}
      if(!instant) {
        if ($('dialog').open) $('dialog').close();
        this.before();
      }
      if (OrbitaScene.valid(name)) this.sky.go(name,instant,match?.[2]?+match[2]-1:this.sky.planet);
      this.save();
      return true;
    }
    get enabled() {
      return this.last&&this.sky.automatic&&!this.sky.motion.matches;
    }
    get ready() {
      return this.enabled&&this.free()&&!this.sky.drag&&!this.sky.traces.size;
    }
    plan() {
      this.cuts=this.enabled?director.arrange(this.last,this.period):[];
      this.anchor(this.clock.beat||0,3);
    }
    anchor(beat,hold=0) {
      if(!Number.isFinite(beat))return;
      this.waiting=false;
      this.start=this.previous=beat;
      this.at=0;
      const end=beat+hold*(this.last?.score.bpm||60)/60;
      while(this.at<this.cuts.length&&this.cuts[this.at]<=end)this.at++;
      this.meter(0);
    }
    meter(value) {
      const step=Math.round(200*Math.max(0,Math.min(1,value)));
      if(step===this.progress)return;
      this.progress=step;
      $('scenes').style.setProperty('--shot',String(step/200));
    }
    tick(beat) {
      if(!this.enabled||!this.clock.playing)return;
      if(!this.ready) {this.waiting=true;return;}
      // A scrub, a background tab or an open editor never leads to a burst
      // of catch-up transitions. Pick up at the next unhurried downbeat.
      if(this.waiting||beat<this.previous-.1||beat-this.previous>this.last.score.bpm/30) {
        this.anchor(beat,3);
      }
      this.previous=beat;
      if(this.at<this.cuts.length&&beat>=this.cuts[this.at]) {
        this.start=this.cuts[this.at++];
        this.travel();
      }
      const end=this.cuts[this.at]??this.last.beats;
      if(end>beat&&end-beat<this.last.score.bpm*2/15&&!this.sky.fade)
        this.sky.prepare(names[(names.indexOf(this.sky.scene)+1)%names.length]);
      // A track has no intermediate cues, but its final cut still gets a preload.
      if(this.period!=='track')this.meter((beat-this.start)/Math.max(1,end-this.start));
    }
    travel() {
      const s=this.sky, name=names[(names.indexOf(s.scene)+1)%names.length];
      let planet=s.planet;
      const end=this.cuts[this.at]??this.last.beats;
      if(name==='planet') {
        if(this.featured!==null)planet=director.subject(this.last,this.start,end,this.featured);
        this.featured=planet;
      }
      const seconds=(end-this.start)*60/this.last.score.bpm;
      const flyby=name==='galaxy'?this.nextWorld++%3:0;
      s.go(name,false,planet);
      s.traverse(seconds,this.visits++,flyby);
      this.touring=true;
      this.update();
    }
    track(track,advanced=false) {
      const before=this.last;
      this.last=track;
      if(track!==before||advanced)this.plan();
      if(!track&&this.touring) {
        this.sky.configure(this.home);
        this.touring=false;
      }
      if(before&&this.ready&&(advanced||this.period==='track'&&track!==before)) {
        this.travel();
      } else this.update();
    }
    update() {
      const s=this.sky;
      const p=s.score?.planets.find(p=>p.id===s.planet);
      $('world-select').hidden=s.scene!=='planet'||!p;
      $('world-zoom').hidden=!s.alternate;
      $('viewfinder').classList.toggle('alternate',s.alternate);
      $('scenes').setAttribute('aria-label','Сцены'+' · '+titles[s.scene]);
      $('scenes').title=titles[s.scene]+' · '+'Сцены (C) · Следующая сцена (X)';
      if(this.enabled)$('scenes').title+=' · '+periods[this.period];
      $('scenes').classList.toggle('cycling',!!this.enabled&&this.period!=='track');
      $('world-name').textContent=p?.name||'';
      if(p) label($('world-name'),'Сыграть'+' · '+p.name+' · '+OrbitaScore.voices[p.voice]);
      $('world-back').disabled=$('world-next').disabled=s.score?.planets.length===1;
      $('world-in').disabled=s.aimAt.zoom>=1.6999;
      $('world-out').disabled=s.aimAt.zoom<=.7001;
      $('world-reset').textContent=format(s.aimAt.zoom);
      $('names').hidden=s.alternate;
      $('lights-panel').querySelector('.view-options').hidden=s.alternate;
      $('lights-panel').classList.toggle('in-space',s.alternate);
      const b=$('lights-panel').querySelector('[data-effect="constellation"]');
      const t=$('lights-panel').querySelector('[data-effect="trails"]');
      const title=s.alternate?'Вспышки нот':'Созвездия', second=s.alternate?'Послесвечение':'Кометные хвосты';
      if(b.firstChild.nodeValue!==title)b.firstChild.nodeValue=title;
      if(t.firstChild.nodeValue!==second)t.firstChild.nodeValue=second;
      if(this.shown&&$('gallery')) {
        for(const name of names) $('scene-'+name).setAttribute('aria-pressed',String(name===s.scene));
        $('scene-caption').textContent=captions[s.scene];
        $('scene-auto').checked=s.automatic&&!s.motion.matches;
        $('scene-auto').disabled=s.motion.matches;
        $('scene-period').disabled=!s.automatic||s.motion.matches;
        $('scene-period').value=this.period;
        $('scene-calm').checked=s.motion.matches;
        $('scene-calm').disabled=s.systemMotion.matches;
        $('scene-comets').checked=this.comet.auto&&!s.motion.matches;
        $('scene-comets').disabled=s.motion.matches;
        $('scene-visit').disabled=!this.comet.available();
        $('scene-speed').disabled=s.motion.matches;
        $('scene-speed').value=String(s.speed);
        $('scene-quality').value=s.quality.mode;
      }
    }
    save() {
      this.sky.settle();
      this.touring=false;
      this.home=this.sky.settings();
      this.write('camera',this.home);
      this.write('cycle',this.period);
      this.plan();
      this.anchor(this.clock.beat,this.period==='quick'?5:9);
      this.update();
    }
    go(name) {
      if(!OrbitaScene.valid(name))return;
      if(this.shown) $('dialog').close();
      this.before();
      this.sky.go(name);
      this.save();
    }
    next(dir) {
      const index=(names.indexOf(this.sky.scene)+dir+names.length)%names.length;
      this.go(names[index]);
    }
    step(dir) {
      const s=this.sky, ps=s.score.planets;
      const i=ps.findIndex(p=>p.id===s.planet);
      s.lookAt(ps[(i+dir+ps.length)%ps.length].id);
    }
    zoom(k) {
      this.sky.zoom(k);
      this.save();
    }

    photo(held) {
      const s=this.sky;
      const frame=held||OrbitaMovie.exposure(s,this.clock,this.comet.exposure());
      // Reuse a developed format for this one exposure. Changing back
      // must recover the same pixels even if the browser switched GPU.
      const formatsReady=new Map();
      const title=titles[s.scene];
      this.before();
      this.show('Снимок',`<div id="photo">
        <div id="photo-stage"><img id="photo-preview" alt="" hidden></div>
        <div id="photo-info"><b></b><output id="photo-size" aria-live="polite"></output></div>
        <div class="choices" id="photo-formats" role="group" aria-label="Формат кадра">
          <button data-photo="wide">16:9</button>
          <button data-photo="tall">9:16</button>
          <button data-photo="square">1:1</button>
          <button data-photo="screen" title="По размеру экрана">Экран</button>
        </div>
        <div id="photo-buttons">
          <button class="action" id="photo-back">${icon('left',16)}Сцены</button>
          <button class="primary" id="photo-download" disabled>${icon('download',17)}Скачать PNG</button>
        </div>
      </div>`,true);
      $('photo-info').firstChild.textContent=title;
      const body=$('photo'),img=$('photo-preview'),button=$('photo-download');
      const formats={wide:[1920,1080],tall:[1080,1920],square:[1440,1440],screen:displaySize()};
      const choices=[...$('photo-formats').children];
      img.alt=title;
      let url,revision=0,file,task;
      const release=()=>{
        if(url)URL.revokeObjectURL(url);
        url=null;
      };
      const dialog=$('dialog');
      const done=event=>{
        // A queued close from the gallery can arrive after this same
        // dialog has reopened for a new snapshot. Keep that preview alive.
        if(event&&dialog.open&&body.isConnected)return;
        revision++;
        task?.abort();
        formatsReady.clear();
        img.removeAttribute('src');
        release();
        if(this.closePhoto===done)this.closePhoto=null;
        dialog.removeEventListener('close',done);
      };
      this.closePhoto=done;
      dialog.addEventListener('close',done);
      $('photo-back').onclick=()=>this.open();
      const develop=async kind=>{
        const current=++revision;
        const valid=()=>dialog.open&&body.isConnected&&revision===current;
        const [w,h]=formats[kind];
        const key=w+'x'+h;
        if(task&&task.key!==key)task.abort();
        for(const b of choices)b.setAttribute('aria-pressed',String(b.dataset.photo===kind));
        file=title+' · '+w+'×'+h+'.png';
        button.disabled=true;
        $('photo-size').textContent='Готовлю кадр…';
        body.setAttribute('aria-busy','true');
        await new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)));
        if(!valid())return;
        try {
          if(!formatsReady.has(key)){
            s.actions.reserve?.();
            const work=task=new AbortController();
            work.key=key;
            const promise=frame(w,h,work.signal).finally(()=>{
              if(task===work)task=null;
            });
            formatsReady.set(key,promise);
            promise.catch(()=>{if(formatsReady.get(key)===promise)formatsReady.delete(key);});
          }
          const blob=await formatsReady.get(key);
          if(!valid())return;
          release();
          img.src=url=URL.createObjectURL(blob);
          await img.decode();
          if(!valid())return;
          img.hidden=false;
          $('photo-size').textContent=w+' × '+h;
          button.disabled=false;
        } catch {
          if(!valid())return;
          formatsReady.delete(key);
          img.hidden=true;
          $('photo-size').textContent='Не удалось подготовить кадр. Попробуйте другой формат.';
        } finally {
          if(valid())body.removeAttribute('aria-busy');
        }
      };
      for(const b of choices)b.onclick=()=>develop(b.dataset.photo);
      button.onclick=()=>{
        if(!url)return;
        const link=document.createElement('a');
        link.download=file;
        link.href=url;
        link.click();
      };
      const initial=innerHeight>innerWidth?'tall':'wide';
      develop(initial);
      choices[initial==='tall'?1:0].focus({preventScroll:true});
    }
    sample(now,active) {
      const s=this.sky;
      const section=active&&!s.motion.matches?(s.fade||s.loading?'cut':s.scene):null;
      if(!section&&this.stats.last==null)return;
      const value=this.stats.sample(now,section);
      if(value===undefined)return;
      const text=value===null?'Сцены':value+' FPS';
      if(this.badge.textContent!==text)this.badge.textContent=text;
    }

    report() {
      const rows=this.stats.rows();
      const line=r=>`<tr><th scope="row">${titles[r.id]||'Переходы'}<small>${(Math.round(r.seconds*10)/10).toLocaleString(document.documentElement.lang)} с</small></th>
        <td>${r.fps}</td><td>${r.p95}${r.p95===2000?'+':''}</td><td>${r.worst}</td></tr>`;
      this.show('Частота кадров',`<div id="frame-report">
        ${rows.length?`<table>
          <thead><tr><th scope="col">Сцена</th><th scope="col">FPS</th><th scope="col">95% · мс</th><th scope="col">Макс. · мс</th></tr></thead>
          <tbody>${rows.map(line).join('')}</tbody></table>
          <p>FPS показывает среднее число кадров в секунду. В третьем столбце указано время, за которое успевали смениться 95% кадров. В последнем показана самая долгая пауза.</p>`:
          '<p>Включите музыку и оставьте сцену в движении на несколько секунд.</p>'}
        <p>Замеры идут при воспроизведении с открытой сценой и хранятся только в этой вкладке.</p>
        <div><button id="fps-back" class="action">${icon('left',16)}Сцены</button>
          <button id="fps-reset" class="action">Сбросить</button>
          <button id="fps-off" class="action">Выключить</button></div>
      </div>`,true);
      $('fps-back').onclick=()=>this.open();
      $('fps-reset').onclick=()=>{this.stats.clear();this.report();};
      $('fps-off').onclick=()=>{
        this.stats=null;
        this.badge.classList.remove('metering');
        this.badge.textContent='Сцены';
        const url=new URL(location.href);
        url.searchParams.delete('fps');
        try{history.replaceState(history.state,'',url.pathname+url.search+url.hash);}catch{}
        this.open();
      };
    }

    open(){
      this.closePhoto?.();
      this.before();
      const s=this.sky;
      const visitor=this.comet.exposure();
      const held=visitor&&OrbitaMovie.exposure(s,this.clock,visitor);
      this.show('Сцены',`<div id="gallery">
        <div id="scene-list" role="group" aria-label="Сцены"></div>
        <p id="scene-caption"></p>
        <div class="scene-options">
          <label><input id="scene-auto" type="checkbox">Автосмена сцен</label>
          <div class="select"><select id="scene-period" aria-label="Частота смены сцен"></select>${icon('down',15)}</div>
          <label for="scene-speed">Скорость камеры</label>
          <div class="select"><select id="scene-speed"></select>${icon('down',15)}</div>
          <label for="scene-quality">Графика</label>
          <div class="select"><select id="scene-quality">
            <option value="auto">Авто</option>
            <option value="smooth">Плавность</option>
            <option value="detail">Детализация</option>
          </select>${icon('down',15)}</div>
          <label class="calm"><input id="scene-calm" type="checkbox">Уменьшить движение</label>
          <button id="scene-photo" class="with-icon action" title="Снимок (U)" aria-keyshortcuts="U">${icon('camera',18)}Снимок</button>
          <label><input id="scene-comets" type="checkbox">Кометы в небе</label>
          <button id="scene-visit" class="with-icon action" title="Позвать комету (W)" aria-keyshortcuts="W">${icon('comet',18)}Позвать</button>
        </div>
      </div>`,true);
      this.cinema?.();
      if(this.stats) {
        const b=document.createElement('button');
        b.id='fps-open';b.className='action';b.textContent='Статистика';
        b.onclick=()=>this.report();
        $('dialog-title').append(b);
      }
      $('scene-photo').onclick=()=>this.photo(held);
      $('scene-comets').onchange=e=>{
        this.comet.auto=e.target.checked;
        this.write('comets',this.comet.auto);
      };
      $('scene-visit').onclick=()=>{
        $('dialog').close();
        this.comet.action();
      };
      for(const [key,text] of Object.entries(periods)) $('scene-period').add(new Option(text,key));
      $('scene-period').onchange=e=>{this.period=e.target.value;this.save();};
      for(const speed of speeds) $('scene-speed').add(new Option(format(speed),String(speed)));
      $('scene-speed').onchange=e=>{s.speed=Number(e.target.value);this.save();};
      $('scene-quality').onchange=e=>{
        s.graphics(e.target.value);
        this.write('quality',s.quality.mode);
      };
      $('scene-auto').onchange=e=>{s.automatic=e.target.checked;this.save();};
      $('scene-calm').onchange=e=>{
        s.calm=e.target.checked;
        s.clear();
        this.save();
        s.actions.invalidate();
      };
      for (const name of names) {
        const b=document.createElement('button');
        b.id='scene-'+name;
        b.innerHTML=`<img width="510" height="300" alt=""><span></span>${icon('check',16)}`;
        const img=b.querySelector('img');
        img.onload=()=>img.classList.add('loaded');
        img.src=previews[name];
        b.querySelector('span').textContent=titles[name];
        b.onclick=()=>this.go(name);
        const info=()=>$('scene-caption').textContent=captions[name];
        b.onfocus=info;
        b.onpointerenter=info;
        b.onpointerleave=()=>$('scene-caption').textContent=captions[s.scene];
        $('scene-list').append(b);
      }
      this.update();
      $('scene-'+s.scene).focus({preventScroll:true});
    }
    keyboard(e,tabbed) {
      if (e.altKey||e.ctrlKey||e.metaKey||e.repeat||e.isComposing) return false;
      const s=this.sky;
      const stop=()=>{e.preventDefault();return true;};
      if(this.shown&&$('frame-report')){
        if(e.code==='KeyC'){this.open();return stop();}
        return false;
      }
      if(this.shown&&$('photo')) {
        if(e.code==='KeyC'){this.open();return stop();}
        if(e.code==='KeyU'){$('dialog').close();return stop();}
        return false;
      }
      if(e.code==='KeyU'){
        if(this.shown)$('scene-photo').click();else this.photo();
        return stop();
      }
      if (e.code==='KeyC') {
        if(this.shown)$('dialog').close();else this.open();
        return stop();
      }
      if (e.code==='KeyX') {
        this.next(e.shiftKey?-1:1);return stop();
      }
      if(this.shown) {
        if(e.code==='KeyW'){$('scene-visit').click();return stop();}
        if (e.code==='Space'&&!e.target.matches('input,select')&&!(tabbed&&e.target.matches('button'))) {
          this.play();return stop();
        }
        if (e.target.closest('#scene-list')) {
          const index=names.findIndex(n=>e.target.id==='scene-'+n);
          const columns=getComputedStyle($('scene-list')).gridTemplateColumns.split(' ').length;
          const dir={ArrowLeft:-1,ArrowRight:1,ArrowUp:-columns,ArrowDown:columns}[e.code];
          if (dir) {
            $('scene-'+names[(index+dir+names.length)%names.length]).focus();return stop();
          }
        }
        return false;
      }
      if(!s.alternate)return false;
      if (s.scene==='planet'&&['BracketLeft','BracketRight'].includes(e.code)) {
        this.step(e.code==='BracketLeft'?-1:1);return stop();
      }
      if (['Equal','NumpadAdd','Minus','NumpadSubtract'].includes(e.code)) {
        this.zoom(['Equal','NumpadAdd'].includes(e.code)?1.16:1/1.16);return stop();
      }
      if (e.code==='Digit0') {s.centre();return stop();}
      return false;
    }
  }
  window.OrbitaCamera=Camera;
})();
