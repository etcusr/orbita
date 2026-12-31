/* Playback controls share the same audio clock as the editor. All list labels,
   including names from a user's local library, are inserted as plain text. */
(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  const R=window.OrbitaRadio;
  const pad=n=>String(n).padStart(2,'0');
  const mmss=t=>Math.floor(t/60)+':'+pad(Math.floor(t%60));
  const labels=(el,text)=>{ el.title=text; el.setAttribute('aria-label',text); };
  const button=(id,name,text)=>'<button type="button" class="square" id="'+id+'" title="'+text+'" aria-label="'+text+'">'+icon(name,18)+'</button>';
  const screens=new Map();
  function paint(canvas,score) {
    if (canvas.dataset.name===score.name) return;
    canvas.dataset.name=score.name;
    const size=canvas.width, id=size+'·'+score.name;
    let art=screens.get(id);
    if (!art) {
      art=document.createElement('canvas');
      art.width=art.height=size;
      OrbitaCovers.draw(art,score);
      if (screens.size>=42) screens.delete(screens.keys().next().value);
      screens.set(id,art);
    }
    canvas.getContext('2d').drawImage(art,0,0);
  }

  // This is a thumbnail of the actual score. The columns accumulate note
  // attacks and their decays, not a random animation or a microphone signal.
  function envelope(track) {
    const n=86, bins=new Float32Array(n);
    for(const e of OrbitaScore.events(track.score,0,track.beats)) {
      const col=Math.floor(n*e.beat/track.beats);
      for (let j=0;j<4&&col+j<n;j++) bins[col+j]+=e.velocity**2*Math.exp(-j*.89);
    }
    const peak=Math.max(.001,...bins);
    for (const canvas of document.querySelectorAll('#track-line canvas')) {
      const c=canvas.getContext('2d');
      c.clearRect(0,0,canvas.width,canvas.height);
      c.fillStyle=canvas===canvas.parentElement.firstElementChild?'#8f96a5':'#ffd699';
      bins.forEach((v,i)=>{
        const h=5+41*(v/peak)**.46;
        c.beginPath();c.roundRect(i*600/n,24-h/2,4.35,h,2);c.fill();
      });
    }
  }

  class Listening {
    constructor({radio,clock,active,show,play,seek,listen,persist,reschedule,library,score,draft,studio,notify}) {
      Object.assign(this,{radio,clock,active,show,play,seek,listen,persist,reschedule,library,score,draft,studio,notify});
      this.beat=-1;
      this.manage=false;
      this.deadline=0;
      this.station=null;
      $('queue-open').onclick=$('sleeve').onclick=()=>this.open();
      $('listen-start').onclick=play;
      $('compact-next').onclick=()=>this.skip(1);
      $('seek').oninput=e=>this.seek(+e.target.value*this.clock.rate);
      $('repeat').onclick=()=>this.repeat();
      this.media();
    }
    get shown() {return $('dialog').open && !!$('station');}
    get live() {return this.active()&&this.clock.playing;}
    skip(dir) {this.listen(this.radio.upcoming(dir),this.live);}
    change() {
      if (!this.persist()) this.message('Очередь будет доступна до закрытия страницы.');
      this.reschedule();
      this.refresh();
    }
    repeat() {
      this.radio.repeat=!this.radio.repeat;
      this.change();
      const text=this.radio.repeat?'Повтор одной пьесы':'Играем по очереди';
      if (this.shown) this.message(text); else this.notify(text);
    }
    message(text) {
      if (!$('q-info')) return;
      clearTimeout(this.infoTimer);
      const el=$('q-info');
      el.textContent=text;
      this.infoTimer=setTimeout(()=>{if (el.isConnected) this.summary();},3200);
    }
    summary() {
      const r=this.radio;
      if ($('q-info')) $('q-info').textContent=r.name+' · '+mmss(Math.round(r.total));
    }
    refresh() {
      const active=this.active(), r=this.radio, track=r.current;
      document.body.classList.toggle('listening',active);
      for(const id of ['sleeve','track-line','compact-next']) $(id).hidden=!active;
      if (active) {
        $('counter').textContent=r.name+' · '+pad(r.index+1)+' / '+pad(r.length);
        $('app').style.setProperty('--album',track.colour);
        paint($('art'),track.score);
        if (this.station!==track) {
          this.station=track;
          envelope(track);
        }
        $('seek').max=R.duration(track);
        $('song-time').textContent=mmss(Math.round(R.duration(track)));
        $('repeat').setAttribute('aria-pressed',r.repeat);
        labels($('repeat'),r.repeat?'Слушать по очереди':'Повторять текущую пьесу');
      }
      labels($('next'),active?'Далее · '+r.items[r.upcoming()].score.name:'Следующая система');
      labels($('prev'),active?'Назад · '+r.items[r.upcoming(-1)].score.name:'Предыдущая система');
      document.title=active?track.score.name+' · Орбита':'Орбита · Музыка сфер';
      if (this.shown) this.list();
      this.state();
      this.metadata();
      this.tick(true);
    }
    state() {
      const live=this.live;
      document.body.classList.toggle('on-air',live);
      if (this.shown) {
        const name=live?'Пауза':'Играть';
        $('q-play').innerHTML=icon(live?'pause':'play',19);
        labels($('q-play'),name);
        const b=$('q-items').querySelector('[aria-current=true]');
        if (b) labels(b,name+' · '+this.radio.current.score.name);
      }
      if (this.session) {
        try { this.session.playbackState=this.clock.playing?'playing':'paused'; } catch {}
        this.position();
      }
    }
    tick(force=false) {
      if (!this.active()) return;
      const t=this.clock.seconds;
      if (!force && Math.abs(t-this.beat)<1/25) return;
      const duration=R.duration(this.radio.current);
      const time=mmss(Math.min(t,Math.round(duration)));
      if (force||Math.floor(t)!==Math.floor(this.beat)) {
        const text=time+' из '+mmss(Math.round(duration));
        $('seek').setAttribute('aria-valuetext',text);
        if (this.shown) $('q-elapsed').textContent=time;
      }
      this.beat=t;
      $('seek').value=t;
      $('track-line').style.setProperty('--played',Math.min(100,t/duration*100).toFixed(2)+'%');
      if (this.shown) {
        $('q-seek').value=t;
        $('q-seek').style.setProperty('--progress',Math.min(100,t/duration*100)+'%');
      }
    }
    // A native media surface can be absent, or support only some actions.
    // Leaving the listener clears OS metadata, including private score names.
    media() {
      if (!navigator.mediaSession || !window.MediaMetadata) return;
      this.session=navigator.mediaSession;
      const set=(name,fn)=>{try {this.session.setActionHandler(name,fn);} catch {}};
      const ready=()=>this.active()&&!document.body.classList.contains('echoing');
      set('play',()=>{if (ready()&&!this.clock.playing) this.play();});
      set('pause',()=>{if (this.clock.playing||this.clock.pending) this.play();});
      set('stop',()=>{if (this.clock.playing||this.clock.pending) this.play();if(ready()) this.seek(0);});
      set('nexttrack',()=>{if(ready()) this.skip(1);});
      set('previoustrack',()=>{if(ready()) this.skip(-1);});
      set('seekto',e=>{if(ready()) this.seek(e.seekTime*this.clock.rate);});
      for (const [direction,by] of [['seekbackward',-1],['seekforward',1]]) {
        set(direction,e=>{if(ready()) this.seek(this.clock.beat+by*(e.seekOffset||10)*this.clock.rate);});
      }
    }
    metadata(){
      if (!this.session) return;
      try {
        if (!this.active()) {
          this.session.metadata=null;
          this.session.setPositionState?.();
          return;
        }
        this.session.metadata=new MediaMetadata({
          title:this.radio.current.score.name,artist:'Орбита',album:this.radio.name,
          artwork:[{src:$('art').toDataURL(),sizes:'192x192',type:'image/png'}]
        });
        this.position();
      } catch {}
    }
    position(){
      if (!this.active()||!this.session?.setPositionState) return;
      const duration=R.duration(this.radio.current);
      try { this.session.setPositionState({duration,position:Math.min(duration,this.clock.seconds),playbackRate:1}); } catch {}
    }
    open(){
      this.manage=false;
      this.show('Очередь',`
        <section id="station">
          <div class="q-top">
            <canvas width="192" height="192" id="q-art" aria-hidden="true"></canvas>
            <div class="q-song">
              <strong id="q-title"></strong>
              <div class="q-playback">
                ${button('q-prev','reset','Предыдущая пьеса')}
                ${button('q-play','play','Играть')}
                ${button('q-next','next','Следующая пьеса')}
                ${button('q-repeat','repeat','Повтор одной пьесы')}
                ${button('q-shuffle','shuffle','Перемешать очередь')}
                ${button('q-link','link','Скопировать ссылку на пьесу')}
              </div>
            </div>
          </div>
          <div class="q-timeline"><output id="q-elapsed" aria-live="off"></output><input type="range" min="0" step=".05" value="0" id="q-seek" aria-label="Перемотка"><output id="q-duration"></output></div>
          <input type="text" id="q-url" readonly hidden aria-label="Ссылка на пьесу">
          <div class="q-tabs choices three">
            <button id="q-album" data-list="album">До рассвета</button>
            <button id="q-classic" data-list="classic">Классика</button>
            <button id="q-mine" data-list="mine">Мои системы</button>
          </div>
          <div id="q-bar">
            <span id="q-info" role="status"></span>
            <a id="q-download" class="with-icon" href="examples/dawn.m4a" download="Орбита — До рассвета.m4a" title="Скачать альбом «До рассвета» с обложкой и главами" hidden>${icon('download',16)}M4A</a>
            <button id="q-edit">Изменить</button>
          </div>
          <div id="q-items" role="list" aria-label="Порядок воспроизведения"></div>
          <div id="q-foot">
            <button id="q-add" class="action" hidden>${icon('plus',17)}В очередь</button>
            <button id="q-draft" class="action" hidden>${icon('edit',16)}К черновику</button>
            <label id="q-auto"><input type="checkbox" id="autoplay">Автозапуск</label>
            <label class="q-timer">${icon('timer',17)}<select id="q-timer" aria-label="Таймер сна">
              <option value="0">Таймер сна</option>
              <option value="10">10 минут</option><option value="20">20 минут</option>
              <option value="30">30 минут</option><option value="60">1 час</option>
            </select></label>
          </div>
        </section>`);
      for (const b of document.querySelectorAll('.q-tabs button')) b.onclick=()=>{
        if (!this.radio.load(b.dataset.list,this.library())) return this.message('В коллекции пока нет звучащих систем.');
        this.manage=false;
        this.listen(0,this.live);
      };
      $('q-play').onclick=()=>this.active()?this.play():this.listen(this.radio.index,true);
      $('q-prev').onclick=()=>this.skip(-1);
      $('q-next').onclick=()=>this.skip(1);
      $('q-seek').oninput=e=>{
        const time=Number(e.target.value);
        if (!this.active()) this.listen(this.radio.index,false);
        this.seek(time*this.clock.rate);
      };
      $('q-repeat').onclick=()=>this.repeat();
      $('q-shuffle').onclick=()=>{this.radio.shuffle(); this.change();};
      $('q-link').onclick=()=>this.share();
      $('q-draft').onclick=()=>this.studio();
      $('q-add').onclick=()=>{
        if (this.radio.length>=R.limit) return this.message('В очереди уже '+R.limit+' пьесы.');
        if (!this.radio.add(this.score())) return this.message('Добавьте в систему звучащие ноты.');
        this.change();
        $('q-items').scrollTop=$('q-items').scrollHeight;
        this.message('Добавлено в конец очереди');
      };
      $('q-edit').onclick=()=>{this.manage=!this.manage;this.list();};
      $('autoplay').checked=this.radio.autoplay;
      $('autoplay').onchange=e=>{
        this.radio.autoplay=e.target.checked;
        this.radio.paused=!this.radio.autoplay;
        this.persist();
      };
      $('q-timer').value=this.deadline?String(this.minutes):'0';
      $('q-timer').onchange=e=>this.timer(Number(e.target.value));
      this.list();
      this.state();
      this.tick(true);
      this.reveal();
    }
    reveal(){
      const list=$('q-items'), row=list?.querySelector('[aria-current=true]')?.parentNode;
      if (!row) return;
      const y=row.offsetTop;
      if (y<list.scrollTop||y+row.offsetHeight>list.scrollTop+list.clientHeight) {
        list.scrollTop=Math.max(0,y-list.clientHeight*.38);
      }
    }
    list(){
      const r=this.radio, track=r.current, list=$('q-items');
      const scroll=list.scrollTop;
      const changed=this.listTrack!==track;
      this.listTrack=track;
      if (changed) $('q-url').hidden=true;
      this.summary();
      $('q-title').textContent=track.score.name;
      $('q-title').title=track.score.name;
      paint($('q-art'),track.score);
      $('q-duration').textContent=mmss(Math.round(R.duration(track)));
      $('q-seek').max=R.duration(track);
      if (!this.active()) {
        $('q-elapsed').textContent='0:00';
        $('q-seek').value='0';
        $('q-seek').style.setProperty('--progress','0%');
      }
      $('q-edit').textContent=this.manage?'Готово':'Изменить';
      $('q-edit').setAttribute('aria-pressed',this.manage);
      $('q-repeat').setAttribute('aria-pressed',r.repeat);
      $('q-link').hidden=!track.id;
      $('q-download').hidden=r.source!=='album'||!/^https?:$/.test(location.protocol);
      $('q-shuffle').disabled=r.length<3;
      $('q-add').hidden=this.active();
      $('q-draft').hidden=!this.active()||!this.draft();
      $('q-mine').disabled=!this.library().length;
      for(const b of document.querySelectorAll('.q-tabs button')) b.setAttribute('aria-pressed',r.source===b.dataset.list);
      const focus=document.activeElement, key=list.contains(focus)&&focus?.id;
      list.replaceChildren(...r.items.map((row,i)=>{
        const el=document.createElement('div');
        el.setAttribute('role','listitem');
        el.className='q-row';
        const s=row.score;
        const b=document.createElement('button');
        b.id='q-item-'+i;
        b.setAttribute('aria-current',i===r.index);
        labels(b,(i===r.index&&this.live?'Пауза':'Играть')+' · '+s.name);
        b.innerHTML='<canvas aria-hidden="true" width="92" height="92"></canvas>'+
          '<span><b></b><small></small></span><i class="bars" aria-hidden="true"><i></i><i></i><i></i><i></i></i><time></time>';
        b.querySelector('b').textContent=s.name;
        b.querySelector('small').textContent=OrbitaScore.notes[s.key]+' '+OrbitaScore.scales[s.scale].name+' · '+s.bpm+' BPM';
        b.querySelector('time').textContent=mmss(Math.round(R.duration(row)));
        const canvas=b.querySelector('canvas');
        if (i<8||i===r.index) paint(canvas,s);
        else (window.requestIdleCallback||window.setTimeout)(()=>{if(canvas.isConnected) paint(canvas,s);});
        b.onclick=()=>{
          if (i===r.index && this.active()) this.play();
          else this.listen(i,true);
        };
        el.append(b);
        if (this.manage) {
          const action=(id,glyph,label,disabled,fn)=>{
            const button=document.createElement('button');
            button.id=id+i;
            button.className='square';
            button.innerHTML=icon(glyph,16);
            labels(button,label+' · '+s.name);
            button.disabled=disabled;
            button.onclick=fn;
            el.append(button);
          };
          const move=(j,id)=>{
            r.move(i,j);
            this.change();
            const btn=$(id+j);
            (btn.disabled?$('q-item-'+j):btn).focus({preventScroll:true});
          };
          action('q-up-','up','Выше',!i,()=>move(i-1,'q-up-'));
          action('q-down-','down','Ниже',i===r.length-1,()=>move(i+1,'q-down-'));
          action('q-remove-','close','Убрать из очереди',r.length===1,()=>{
            const change=this.active()&&i===r.index;
            r.remove(i);
            if (change) this.listen(r.index,this.live);
            else this.change();
            $('q-item-'+Math.min(i,r.length-1)).focus({preventScroll:true});
          });
        }
        return el;
      }));
      list.scrollTop=scroll;
      if (key) $(key)?.focus({preventScroll:true});
      if (changed) this.reveal();
    }
    async share(){
      if (!this.radio.current.id) return;
      const url='https://etcusr.github.io/orbita/#track='+this.radio.current.id;
      try {
        await navigator.clipboard.writeText(url);
        this.message('Ссылка на пьесу скопирована');
      } catch {
        if (!this.shown) return;
        const input=$('q-url');
        input.value=url;input.hidden=false;input.select();
        this.message('Скопируйте выделенную ссылку');
      }
    }
    timer(minutes) {
      this.minutes=minutes;
      this.deadline=minutes?Date.now()+minutes*60000:0;
      clearTimeout(this.timerId);
      $('queue-open').classList.toggle('timed',!!minutes);
      if (minutes) {
        this.timerId=setTimeout(()=>{
          this.deadline=0;
          if (this.clock.playing||this.clock.pending) this.play();
          if ($('q-timer')) $('q-timer').value='0';
          $('queue-open').classList.remove('timed');
          if (this.shown) this.message('Таймер сна · Пауза');else this.notify('Таймер сна · Пауза');
        },minutes*60000);
      }
      this.message(minutes?'Музыка остановится в '+new Date(this.deadline).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'}):'Таймер выключен');
    }
  }
  window.OrbitaListening=Listening;
})();
