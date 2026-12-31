/* Scene choice is a listening preference, separate from the composition. */
(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  const names=OrbitaScene.names;
  const titles={orbits:'Орбиты',galaxy:'Полёт сквозь галактику',planet:'Крупный план',aurora:'Полярное сияние'};
  const captions={
    orbits:'Меняйте ритм на орбитах и двигайте планеты.',
    galaxy:'Направляйте полёт мышью или пальцем. Нажмите на звёзды, чтобы сыграть ноту.',
    planet:'Поверните планету пальцем. Клавиши 1–8 выбирают другие планеты.',
    aurora:'Ведите пальцем по небу. Каждая партия подсвечивает свою часть сияния.'
  };
  // Inlined at build time so opening the gallery never compiles a shader.
  const previews=/* scene previews */{};
  const speeds=[.5,1,1.5,2];
  const format=n=>Number(n.toFixed(2)).toLocaleString(document.documentElement.lang)+'×';
  const label=(el,text)=>{el.title=text; el.setAttribute('aria-label',text);};

  class Camera {
    constructor(actions) {
      Object.assign(this,actions);
      $('scenes').onclick=()=>this.open();
      $('compact-scenes').onclick=()=>this.next(1);
      $('world-back').onclick=()=>this.step(-1);
      $('world-next').onclick=()=>this.step(1);
      $('world-name').onclick=()=>this.strike(this.sky.planet);
      $('world-reset').onclick=()=>this.sky.centre();
      $('world-in').onclick=()=>this.zoom(1.16);
      $('world-out').onclick=()=>this.zoom(1/1.16);
      this.sky.systemMotion.addEventListener?.('change',()=>{
        this.sky.clear();
        this.update();
      });
    }
    get shown(){return $('dialog').open&&!!$('gallery');}
    init() {
      this.sky.configure(this.read('camera'));
      if (!this.link(true)) this.update();
    }
    link(instant) {
      const match=/^#(orbits|galaxy|planet|aurora)(?:=([1-8]))?$/.exec(location.hash);
      const url=new URL(location.href);
      const key=url.searchParams.get('scene');
      const name=match?match[1]:key;
      if (!OrbitaScene.valid(name)) return false;
      if (match) url.hash='';
      if(key)url.searchParams.delete('scene');
      try{history.replaceState(history.state,'',url.pathname+url.search+url.hash);}catch{}
      if(!instant) {
        if ($('dialog').open) $('dialog').close();
        this.before();
      }
      this.sky.go(name,instant,match?.[2]?+match[2]-1:this.sky.planet);
      this.save();
      return true;
    }
    track(track) {
      const before=this.last;
      this.last=track;
      if (track&&before&&track!==before&&this.sky.automatic&&!this.sky.motion.matches) {
        const name=names[(names.indexOf(this.sky.scene)+1)%names.length];
        this.sky.go(name);
        this.save();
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
      if(this.shown) {
        for(const name of names) $('scene-'+name).setAttribute('aria-pressed',String(name===s.scene));
        $('scene-caption').textContent=captions[s.scene];
        $('scene-auto').checked=s.automatic;
        $('scene-auto').disabled=s.motion.matches;
        $('scene-calm').checked=s.motion.matches;
        $('scene-calm').disabled=s.systemMotion.matches;
        $('scene-speed').disabled=s.motion.matches;
        $('scene-speed').value=String(s.speed);
      }
    }
    save() {
      this.write('camera',this.sky.settings());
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
    open(){
      this.before();
      const s=this.sky;
      this.show('Сцены',`<div id="gallery">
        <div id="scene-list" role="group" aria-label="Сцены"></div>
        <p id="scene-caption"></p>
        <div class="scene-options">
          <label for="scene-speed">Скорость камеры</label>
          <div class="select"><select id="scene-speed"></select>${icon('down',15)}</div>
          <label><input id="scene-auto" type="checkbox">Менять сцену с каждой пьесой</label>
          <label><input id="scene-calm" type="checkbox">Уменьшить движение</label>
        </div>
      </div>`,true);
      const box=$('gallery');
      for(const speed of speeds) $('scene-speed').add(new Option(format(speed),String(speed)));
      $('scene-speed').onchange=e=>{s.speed=Number(e.target.value);this.save();};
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
      if (e.code==='KeyC') {
        if(this.shown)$('dialog').close();else this.open();
        return stop();
      }
      if (e.code==='KeyX') {
        this.next(e.shiftKey?-1:1);return stop();
      }
      if(this.shown) {
        if (e.code==='Space'&&!e.target.matches('input,select')&&!(tabbed&&e.target.matches('button'))) {
          this.play();return stop();
        }
        if (e.target.closest('#scene-list')) {
          const index=names.findIndex(n=>e.target.id==='scene-'+n);
          const dir={ArrowLeft:-1,ArrowRight:1,ArrowUp:-2,ArrowDown:2}[e.code];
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
