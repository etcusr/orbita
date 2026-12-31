/* A temporary orchestration shares the current clock. Only Apply writes to the
   working score, and the complete arrangement is one undo step. */
(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  const S=window.OrbitaScore;
  const sets=[
    {name:'Камерный',voices:[5,5,1,1,0,0,3,3]},
    {name:'Джаз',voices:[7,7,0,0,4,0,6,6]},
    {name:'Октет',voices:[2,5,7,0,1,4,3,6]}
  ];
  const color=['#f3c58d','#9fd2cc','#b5b8f2','#e99377','#e6ac8b','#88c9ec','#c19ae7','#9ed2a4'];
  function wave(canvas,i) {
    const bins=OrbitaAudio.envelope(i), c=canvas.getContext('2d');
    c.fillStyle=color[i];
    for (let j=0;j<bins.length;j++) {
      const h=3+40*bins[j];
      c.beginPath(); c.roundRect(j*4+1,24-h/2,2.4,h,1.2); c.fill();
    }
  }
  function same(a,b) {return a.planets.every((p,i)=>p.voice===b.planets[i].voice);}
  class Sounds {
    constructor(actions) {
      Object.assign(this,actions);
      $('dialog').addEventListener('close',()=>{if(!$('dialog').open) this.finish();});
      this.timers=new Map();
    }
    get active(){return !!this.original;}
    get current(){return this.compare?this.original:this.mix;}
    open(id) {
      this.clock.advance();
      this.show('Инструменты',`
        <section id="sounds">
          <div class="timbre-top">
            <button id="sound-play" class="square"></button>
            <div class="timbre-title"><strong id="sound-title"></strong><small id="sound-instruction"></small></div>
            <button id="sound-volume" class="square"></button>
          </div>
          <div id="sound-planets" role="group" aria-label="Выберите планету"></div>
          <div class="timbre-label">
            <strong id="sound-name"></strong>
            <span id="sound-pitch"></span><small id="sound-selected" aria-live="polite"></small>
          </div>
          <div id="sound-list" role="group" aria-label="Тембр планеты"></div>
          <div class="timbre-group">
            <b>Состав</b>
            <div id="sound-sets" class="choices three" role="group" aria-label="Состав"></div>
          </div>
          <div class="timbre-bottom">
            <button id="sound-compare" class="action" aria-pressed="false" title="Сравнить с исходным звучанием">Оригинал</button>
            <button id="sound-reset" class="square" title="Сбросить тембры" aria-label="Сбросить тембры">${icon('back',19)}</button>
            <button id="sound-apply" class="primary">Применить</button>
          </div>
        </section>`);
      this.original=this.score();
      this.mix=S.clone(this.original);
      this.slot=Math.max(0,this.mix.planets.findIndex(p=>p.id===id));
      this.compare=false;
      this.preset=-1;
      // The end of this piece can pass while trying an instrument. Hold the
      // current pattern in a loop until leaving this panel.
      this.clock.sequence(null);
      $('sound-title').textContent=this.original.name;
      const pads=$('sound-planets');
      pads.style.setProperty('--count',this.mix.planets.length);
      this.mix.planets.forEach((p,i)=>{
        const b=document.createElement('button');
        b.id='sound-planet-'+i;
        b.style.setProperty('--tint',PlanetArt.color(p.id));
        b.innerHTML='<canvas width="112" height="76" aria-hidden="true"></canvas><kbd></kbd>';
        b.lastChild.textContent=OrbitaKeys.layouts[this.layout()][i];
        PlanetArt.draw(b.firstChild.getContext('2d'),p.id,56,38,p.id===4?25:31,-.71,-.7,0);
        b.onclick=()=>this.select(i);
        pads.append(b);
      });
      S.voices.forEach((name,i)=>{
        const b=document.createElement('button');
        b.id='sound-'+i;
        b.style.setProperty('--sample',color[i]);
        b.innerHTML='<span></span><canvas width="176" height="48" aria-hidden="true"></canvas>'+icon('check',16);
        b.firstChild.textContent=name;
        wave(b.querySelector('canvas'),i);
        b.onclick=()=>this.set(i);
        $('sound-list').append(b);
      });
      sets.forEach((pack,i)=>{
        const b=document.createElement('button');
        b.id='sound-set-'+i;
        b.textContent=pack.name;
        b.onclick=()=>this.arrange(i);
        $('sound-sets').append(b);
      });
      $('sound-play').onclick=this.play;
      $('sound-volume').onclick=()=>{this.mute();this.state();};
      $('sound-compare').onclick=()=>{this.compare=!this.compare;this.preview(!this.clock.playing);};
      $('sound-reset').onclick=()=>{
        this.mix=S.clone(this.original);
        this.preset=-1;
        this.compare=false;
        this.preview(false);
      };
      $('sound-apply').onclick=()=>{
        this.finish(true);
        $('dialog').close();
      };
      this.paint();
    }
    state() {
      if (!this.active||!$('sounds')) return;
      const playing=this.clock.playing;
      const button=(id,glyph,text)=>{
        const b=$(id);
        b.setAttribute('aria-label',text);
        b.title=text;
        b.innerHTML=icon(glyph,19);
      };
      button('sound-play',playing?'pause':'play',playing?'Пауза':'Играть');
      const mute=this.muted();
      button('sound-volume',mute?'mute':'speaker',mute?'Включить звук':'Выключить звук');
      $('sound-instruction').textContent=mute?'Звук выключен':this.compare?'Звучит оригинал':
        'Выберите планету и смените тембр';
    }
    select(i) {
      if (!this.current.planets[i]) return;
      this.slot=i;
      this.paint();
      this.strike();
    }
    strike() {
      const p=this.current.planets[this.slot];
      // Audition isolated sounds at a consistent velocity, leaving all planet
      // volume/mute settings and the master volume untouched.
      this.hit({...p,muted:false,volume:68});
      this.flash(p.id);
    }
    flash(id) {
      if (!this.active||!$('sounds')) return;
      const i=this.mix.planets.findIndex(p=>p.id===id);
      const b=$('sound-planet-'+i);
      if (!b) return;
      b.classList.add('sounding');
      clearTimeout(this.timers.get(i));
      this.timers.set(i,setTimeout(()=>b.classList.remove('sounding'),185));
    }
    set(voice) {
      this.compare=false;
      this.preset=-1;
      this.mix.planets[this.slot].voice=voice;
      this.preview(true);
    }
    arrange(index) {
      this.compare=false;
      this.preset=index;
      const players=[...this.mix.planets].sort((a,b)=>b.degree-a.degree);
      const voices=sets[index].voices;
      players.forEach((p,i)=>{
        const rank=players.length===1?S.clamp(Math.round((14-p.degree)/3),0,7):
          Math.round(i*(voices.length-1)/(players.length-1));
        p.voice=voices[rank];
      });
      this.preview(!this.clock.playing);
    }
    preview(strike) {
      this.clock.sync(this.current);
      this.paint();
      if(strike) this.strike();
    }
    paint() {
      const current=this.current,p=current.planets[this.slot];
      $('sound-name').textContent=p.name;
      $('sound-pitch').textContent=S.pitch(current,p.degree);
      $('sound-selected').textContent=S.voices[p.voice];
      $('sound-selected').style.color=color[p.voice];
      current.planets.forEach((planet,i)=>{
        const b=$('sound-planet-'+i);
        b.setAttribute('aria-pressed',i===this.slot);
        b.classList.toggle('changed',planet.voice!==this.original.planets[i].voice);
        b.title=planet.name+' · '+S.pitch(current,planet.degree)+' · '+S.voices[planet.voice];
        b.setAttribute('aria-label',b.lastChild.textContent+' · '+b.title);
      });
      S.voices.forEach((_,i)=>$('sound-'+i).setAttribute('aria-pressed',i===p.voice));
      sets.forEach((_,i)=>$('sound-set-'+i).setAttribute('aria-pressed',!this.compare&&this.preset===i));
      const clean=same(this.original,this.mix);
      $('sound-compare').setAttribute('aria-pressed',this.compare);
      $('sound-compare').textContent=this.compare?'Моя версия':'Оригинал';
      $('sound-reset').disabled=$('sound-compare').disabled=clean;
      $('sound-apply').disabled=clean||this.compare;
      this.state();
    }
    keyboard(e,tabbed) {
      if (!this.active || e.ctrlKey||e.altKey||e.metaKey||e.isComposing) return;
      const slot=OrbitaKeys.number(e,this.layout());
      if (slot>=0) {
        e.preventDefault();
        if (!e.repeat) this.select(slot);
      } else if (['ArrowDown','ArrowUp','ArrowLeft','ArrowRight'].includes(e.code)) {
        e.preventDefault();
        const step={ArrowLeft:-1,ArrowRight:1,ArrowUp:-2,ArrowDown:2}[e.code];
        const i=S.mod(this.current.planets[this.slot].voice+step,S.voices.length);
        this.set(i);
        $('sound-'+i).focus({preventScroll:true});
      } else if (e.code==='Space'&&!(tabbed&&e.target.matches('button'))) {
        e.preventDefault();
        if (!e.repeat) this.play();
      } else if (e.code==='KeyI'&&!e.repeat) {
        e.preventDefault();
        $('dialog').close();
      } else if (e.code==='KeyM'&&!e.repeat) {
        e.preventDefault();
        $('sound-volume').click();
      }
    }
    discard() {
      this.original=this.mix=null;
      for (const id of this.timers.values()) clearTimeout(id);
      this.timers.clear();
    }
    finish(commit=false) {
      if (!this.active) return;
      const {mix,original}=this;
      this.discard();
      if (this.score()!==original) return;
      if (commit&&!same(original,mix)) this.apply(mix);
      else this.restore();
    }
  }
  window.OrbitaSounds=Sounds;
})();
