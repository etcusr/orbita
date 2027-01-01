/* A temporary orchestration shares the current clock. Only Apply writes to the
   working score, and the complete arrangement is one undo step. */
(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  const S=window.OrbitaScore;
  const sets=[
    {name:'Камерный',voices:[5,5,1,1,0,0,3,3]},
    {name:'Джаз',voices:[7,7,0,0,4,0,6,6]},
    {name:'Октет',voices:[2,5,7,0,1,4,3,6]},
    {name:'Кино',voices:[10,10,9,0,1,12,3,6]},
    {name:'Ретро',voices:[14,8,14,12,8,12,13,13]},
    {name:'Лоу-фай',voices:[11,7,8,9,8,12,6,6]},
    {name:'Латина',voices:[16,17,18,0,18,4,6,6]},
    {name:'Ноктюрн',voices:[19,5,10,19,0,18,3,6]}
  ];
  const color=[
    '#f3c58d','#9fd2cc','#b5b8f2','#e99377','#e6ac8b','#88c9ec','#c19ae7','#9ed2a4',
    '#ffc37c','#9dc1ff','#eeaabb','#ebd396','#b3a5fc','#86d1ab','#88d3e6','#fa9b81',
    '#ffc170','#eb9da5','#eba27a','#a7e4ff'
  ];
  function wave(canvas,i) {
    const bins=OrbitaAudio.envelope(i);
    // Keep distinct bars even on narrow phones and after a rotation.
    const ratio=window.devicePixelRatio||1;
    const width=canvas.width=Math.round(canvas.clientWidth*ratio);
    const height=canvas.height=Math.round(canvas.clientHeight*ratio);
    const bars=Math.min(bins.length,Math.floor(canvas.clientWidth/2.5));
    const c=canvas.getContext('2d');
    c.fillStyle=color[i];
    for (let j=0;j<bars;j++) {
      const start=Math.floor(j*bins.length/bars);
      const peak=Math.max(...bins.subarray(start,Math.floor((j+1)*bins.length/bars)));
      const h=height*(.08+.86*peak), w=width/bars;
      c.beginPath(); c.roundRect((j+.2)*w,(height-h)/2,.6*w,h,.3*w); c.fill();
    }
  }
  function same(a,b) {return a.planets.every((p,i)=>p.voice===b.planets[i].voice);}
  class Sounds {
    constructor(actions) {
      Object.assign(this,actions);
      $('dialog').addEventListener('close',()=>{if(!$('dialog').open) this.finish();});
      this.timers=new Map();
      this.waves=new ResizeObserver(entries=>{
        for (const {target} of entries) wave(target,Number(target.dataset.voice));
      });
    }
    get active(){return !!this.original;}
    get current(){return this.compare?this.original:this.mix;}
    // On a decoder-only phone an edited ensemble needs a fresh recording.
    // Resume only when the old recording really was playing or loading.
    preserve(action) {
      const resume=!OrbitaAudio.supported&&!!this.clock.media;
      action();
      if(resume&&!this.clock.playing&&!this.clock.pending)this.clock.play();
    }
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
          <div id="sound-list" role="group" aria-label="Тембр планеты" aria-description="Перебирайте инструменты стрелками"></div>
          <div class="timbre-group">
            <b>Состав</b>
            <div id="sound-sets" class="choices" role="group" aria-label="Состав"></div>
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
      this.fromQueue=!OrbitaAudio.supported&&this.clock.available;
      if(this.fromQueue)this.clock.holdSong=true;
      else this.clock.sequence(null);
      $('sound-title').textContent=this.original.name;
      const pads=$('sound-planets');
      pads.style.setProperty('--count',this.mix.planets.length);
      this.mix.planets.forEach((p,i)=>{
        const b=document.createElement('button');
        b.id='sound-planet-'+i;
        b.style.setProperty('--tint',PlanetArt.color(p.id));
        b.innerHTML='<canvas width="112" height="76" aria-hidden="true"></canvas><kbd></kbd>';
        b.lastChild.textContent=OrbitaKeys.layouts[this.layout()][i];
        OrbitaMiniatures.icon(b.firstChild.getContext('2d'),p.id,56,38,p.id===4?25:31);
        b.onclick=()=>this.select(i);
        pads.append(b);
      });
      S.voices.forEach((name,i)=>{
        const b=document.createElement('button');
        b.id='sound-'+i;
        b.style.setProperty('--sample',color[i]);
        b.innerHTML='<span></span><canvas width="176" height="48" aria-hidden="true"></canvas>'+icon('check',16);
        b.firstChild.textContent=name;
        const canvas=b.querySelector('canvas');
        canvas.dataset.voice=i;
        this.waves.observe(canvas);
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
      const playing=this.clock.playing||this.clock.pending;
      const button=(id,glyph,text)=>{
        const b=$(id);
        b.setAttribute('aria-label',text);
        b.title=text;
        b.innerHTML=icon(glyph,19);
      };
      button('sound-play',playing?'pause':'play',playing?'Пауза':'Играть');
      const mute=this.muted();
      button('sound-volume',mute?'mute':'speaker',mute?'Включить звук':'Выключить звук');
      $('sound-instruction').textContent=mute?'Звук выключен':this.clock.pending?'Готовлю звук…':this.compare?'Звучит оригинал':
        same(this.original,this.mix)?'Выберите планету и смените тембр':'Чтобы сохранить, нажмите «Применить»';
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
      // Reassign only the melodic parts. Restore a percussion part even
      // after temporarily auditioning a pitched instrument on its planet.
      const players=this.mix.planets.filter((p,i)=>{
        if (this.original.planets[i].voice!==15) return true;
        p.voice=15;
        return false;
      }).sort((a,b)=>b.degree-a.degree);
      const voices=sets[index].voices;
      players.forEach((p,i)=>{
        const rank=players.length===1?S.clamp(Math.round((14-p.degree)/3),0,7):
          Math.round(i*(voices.length-1)/(players.length-1));
        p.voice=voices[rank];
      });
      this.preview(!this.clock.playing);
    }
    preview(strike) {
      this.preserve(()=>{
        if(!OrbitaAudio.supported&&this.clock.holdSong){
          if(this.compare)return;
          this.file=this.clock.cached;
          this.clock.holdSong=false;
          this.clock.sequence(null);
        }
        if(this.compare&&this.fromQueue) {
          this.restore(this.file);
          this.clock.holdSong=true;
        } else this.clock.sync(this.current);
      });
      this.paint();
      if(strike) this.strike();
    }
    paint() {
      const current=this.current,p=current.planets[this.slot];
      $('sound-name').textContent=p.name;
      $('sound-pitch').textContent=S.noteLabel(current,p);
      $('sound-selected').textContent=S.voices[p.voice];
      $('sound-selected').style.color=color[p.voice];
      current.planets.forEach((planet,i)=>{
        const b=$('sound-planet-'+i);
        b.setAttribute('aria-pressed',i===this.slot);
        b.classList.toggle('changed',planet.voice!==this.original.planets[i].voice);
        b.title=planet.name+' · '+S.noteLabel(current,planet)+' · '+S.voices[planet.voice];
        b.setAttribute('aria-label',b.lastChild.textContent+' · '+b.title);
      });
      const list=$('sound-list'), selected=$('sound-'+p.voice);
      S.voices.forEach((_,i)=>{
        const b=$('sound-'+i);
        b.setAttribute('aria-pressed',i===p.voice);
        b.tabIndex=i===p.voice?0:-1;
      });
      if (list.contains(document.activeElement)) selected.focus({preventScroll:true});
      if (list.scrollHeight>list.clientHeight+1) selected.scrollIntoView({block:'nearest'});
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
        const columns=getComputedStyle($('sound-list')).gridTemplateColumns.split(' ').length;
        const step={ArrowLeft:-1,ArrowRight:1,ArrowUp:-columns,ArrowDown:columns}[e.code];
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
      this.clock.holdSong=false;
      this.file=null;
      this.original=this.mix=null;
      this.waves.disconnect();
      for (const id of this.timers.values()) clearTimeout(id);
      this.timers.clear();
    }
    finish(commit=false) {
      if (!this.active) return;
      const {mix,original,file}=this;
      this.discard();
      if (this.score()!==original) return;
      this.preserve(()=>{
        if (commit&&!same(original,mix)) this.apply(mix);
        else this.restore(file);
      });
    }
  }
  window.OrbitaSounds=Sounds;
})();
