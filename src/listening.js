/* Playback controls share the same audio clock as the editor. All list labels,
   including names from a user's local library, are inserted as plain text. */
(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  const R=window.OrbitaRadio;
  const recordings={
    night:['examples/night.m4a','Орбита — Ночная линия.m4a','Скачать альбом «Ночная линия» с обложкой и главами'],
    classic:['examples/classic.m4a','Орбита — Классика.m4a','Скачать альбом «Классика» с обложкой и главами'],
    album:['examples/dawn.m4a','Орбита — До рассвета.m4a','Скачать альбом «До рассвета» с обложкой и главами'],
    windows:['examples/windows.m4a','Орбита — Синие окна.m4a','Скачать альбом «Синие окна» с обложкой и главами']
  };
  const catalogues={night:R.night,album:R.album,windows:R.windows,classic:R.classics,sketches:R.sketches};
  const files=new Map();
  for(const [key,[url]] of Object.entries(recordings)) {
    let offset=0;
    for(const track of catalogues[key]) {
      files.set(track.id,{url,offset});
      offset+=R.duration(track);
    }
  }
  const pad=n=>String(n).padStart(2,'0');
  const mmss=t=>Math.floor(t/60)+':'+pad(Math.floor(t%60));
  const labels=(el,text)=>{ el.title=text; el.setAttribute('aria-label',text); };
  const button=(id,name,text)=>'<button type="button" class="square" id="'+id+'" title="'+text+'" aria-label="'+text+'">'+icon(name,18)+'</button>';
  function paint(canvas,score,full=false,updated) {
    const key=(full?'full:':'small:')+OrbitaCovers.key(score);
    if(canvas.dataset.key===key)return;
    canvas.dataset.key=key;
    canvas.dataset.name=score.name;
    OrbitaCovers.draw(canvas,score,!full,updated);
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
    static file(track){return files.get(track?.id);}
    constructor({radio,clock,active,show,play,pause,seek,listen,persist,reschedule,library,score,draft,studio,notify}) {
      Object.assign(this,{radio,clock,active,show,play,pause,seek,listen,persist,reschedule,library,score,draft,studio,notify});
      this.second=this.sliderStep=-1;
      this.slider=$('seek');
      this.manage=false;
      this.deadline=0;
      this.station=null;
      document.fonts.load('100px Prata').then(()=>this.fitTitle(),()=>this.fitTitle());
      $('queue-open').onclick=$('sleeve').onclick=()=>this.open();
      $('listen-start').onclick=play;
      $('compact-next').onclick=()=>this.skip(1);
      $('seek').oninput=e=>this.seek(+e.target.value*this.clock.rate);
      $('repeat').onclick=()=>this.repeat();
      $('dialog').addEventListener('cancel',e=>{
        if (this.shown&&this.artwork) {
          e.preventDefault();
          this.toggleArt();
        }
      });
      this.media();
    }
    get shown() {return $('dialog').open && !!$('station');}
    get live() {return this.active()&&(this.clock.playing||this.clock.pending||this.clock.advancing);}
    skip(dir) {
      this.clock.advance();
      this.listen(this.radio.upcoming(dir),this.live);
    }
    change() {
      this.reschedule();
      this.refresh();
      if (!this.persist()) this.message('Очередь будет доступна до закрытия страницы.');
    }
    repeat() {
      this.clock.advance();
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
      if (this.artwork&&$('q-info')) {
        const s=r.current.score;
        $('q-info').textContent=OrbitaScore.notes[s.key]+' '+OrbitaScore.scales[s.scale].name+' · '+s.bpm+' BPM';
        return;
      }
      if ($('q-info')) $('q-info').textContent=this.browse?
        'В очереди · '+r.length+' / '+R.limit:r.source==='wave'?'Радио · без конца':r.name+' · '+mmss(Math.round(r.total));
    }
    // Measure each title once. Container units respond to rotation without
    // a layout read during animation or playback.
    fitTitle() {
      if(!this.station)return;
      const metric=this.metric??=document.createElement('canvas').getContext('2d');
      metric.font='100px Prata, Georgia, serif';
      const name=this.station.score.name;
      const width=metric.measureText(name).width-3.1*Math.max(0,name.length-1);
      $('title').style.setProperty('--fit',(9600/Math.max(1,width)).toFixed(3)+'cqi');
    }
    // Keep a single set of buttons, shortcuts and audio gestures. The
    // listening view owns them until the user opens a part or the studio.
    dock() {
      const active=this.active()&&$('looper').hidden;
      if(this.docked===active)return;
      this.docked=active;
      document.body.classList.toggle('docked',active);
      $('track-votes').hidden=!active;
      const level=$('volume').parentElement;
      const focus=document.activeElement;
      if(active) {
        $('track-controls').prepend($('prev'));
        $('track-controls').append($('next'));
        $('track-start').prepend($('play'));
        $('track-progress').prepend($('clock'));
        $('track-options').prepend($('reset'));
        $('track-line').append(level);
      } else {
        document.querySelector('.arrows').append($('prev'),$('next'));
        document.querySelector('.desk .transport').append($('play'),$('reset'),$('clock'));
        document.querySelector('.desk').append(level);
      }
      $('prev').innerHTML=icon(active?'reset':'left',active?20:16);
      $('next').innerHTML=icon(active?'next':'right',active?20:16);
      $('reset').innerHTML=icon(active?'restart':'reset',active?18:21);
      this.flight?.refresh();
      if(document.activeElement!==focus&&focus?.isConnected)focus.focus({preventScroll:true});
    }
    refresh() {
      const active=this.active(), r=this.radio, track=r.current;
      document.body.classList.toggle('listening',active);
      this.dock();
      for(const id of ['sleeve','track-line','compact-next']) $(id).hidden=!active;
      if (active) {
        $('counter').textContent=r.source==='wave'?'Радио · '+OrbitaComposer.rooms[OrbitaComposer.read(track.id).room].name:
          r.albumName+' · '+pad(r.index+1)+' / '+pad(r.length);
        $('app').style.setProperty('--album',track.colour);
        paint($('art'),track.score,false,()=>this.metadata());
        if (this.station!==track) {
          this.station=track;
          this.fitTitle();
          envelope(track);
        }
        $('seek').max=R.duration(track);
        $('song-time').textContent=mmss(Math.round(R.duration(track))).padStart(5,'0');
        $('repeat').setAttribute('aria-pressed',r.repeat);
        labels($('repeat'),r.repeat?'Слушать по очереди':'Повторять текущую пьесу');
      }
      OrbitaCovers.warm?.(active&&!r.repeat?r.items[r.upcoming()].score:null);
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
      if(live&&this.clock.playing)$('listen-start').hidden=true;
      document.body.classList.toggle('on-air',live);
      this.flight?.refresh();
      if (this.shown) {
        const name=live?'Пауза':'Играть';
        $('q-play').innerHTML=icon(live?'pause':'play',19);
        labels($('q-play'),name);
        const b=$('q-items').querySelector('[aria-current=true]');
        if (b) labels(b,name+' · '+this.radio.current.score.name);
      }
      if (this.session) {
        // A short chapter handoff should not look like the user's Pause.
        if(!this.clock.advancing&&!this.clock.pending) {
          try { this.session.playbackState=this.clock.playing?'playing':'paused'; } catch {}
        }
        this.position();
      }
    }
    // If worker painting is unavailable, keep the old idle fallback
    // away from the initial audio gesture and the end of the piece.
    warmCover() {
      const r=this.radio;
      if(this.warming||r.repeat||!this.clock.media||!this.clock.playing)return;
      const next=r.items[r.upcoming()];
      if(!Number.isInteger(next.score.seed)||next.score.seed===this.warmed)return;
      if(OrbitaCovers.warm?.(next.score))return;
      this.warming=true;
      const paint=()=>{
        this.warming=false;
        if(!this.active()||r.repeat||!this.clock.playing||!this.clock.media||
           r.items[r.upcoming()]!==next||this.clock.seconds<3||
           R.duration(r.current)-this.clock.seconds<2)return;
        OrbitaCovers.draw($('art').cloneNode(),next.score,true);
        this.warmed=next.score.seed;
      };
      if(window.requestIdleCallback)requestIdleCallback(paint,{timeout:1100});
      else setTimeout(paint,80);
    }
    tick(force=false,t=this.clock.seconds) {
      // Seeking in beats can turn an exact second into e.g. 14.999999999999998.
      // Share a single display time between the studio, player and queue.
      const second=Math.floor(t+1e-9);
      const changed=second!==this.second;
      if (changed) {
        this.second=second;
        $('clock').textContent=mmss(second).padStart(5,'0');
      }
      if (!this.active()) return;
      // Both native ranges have a 50 ms step. Keep their value as close
      // to the audio clock as possible, including on slow or missed frames.
      const step=Math.round(t*20);
      const move=force||step!==this.sliderStep;
      if (!move && !changed) return;
      const duration=R.duration(this.radio.current);
      if(changed&&second>=3&&duration-t>2)this.warmCover();
      const queue=this.shown;
      if (force||changed) {
        const time=mmss(Math.min(second,Math.round(duration)));
        const text=time+' из '+mmss(Math.round(duration));
        this.slider.setAttribute('aria-valuetext',text);
        if (queue) $('q-elapsed').textContent=time;
      }
      if (!move) return;
      this.sliderStep=step;
      this.slider.value=t;
      const progress=Math.min(100,t/duration*100).toFixed(2)+'%';
      // Limit inherited style changes to the waveform and its two canvases.
      this.slider.parentElement.style.setProperty('--played',progress);
      if (queue) {
        const slider=$('q-seek');
        slider.value=t;
        slider.style.setProperty('--progress',progress);
      }
    }
    // A native media surface can be absent, or support only some actions.
    // Leaving the listener clears OS metadata, including private score names.
    media() {
      if (!navigator.mediaSession || !window.MediaMetadata) return;
      this.session=navigator.mediaSession;
      // This small cover is read for OS media controls on every song.
      $('art').getContext('2d',{willReadFrequently:true});
      const set=(name,fn)=>{try {this.session.setActionHandler(name,fn);} catch {}};
      const ready=()=>this.active()&&!document.body.classList.contains('echoing');
      set('play',()=>{
        const studio=!this.active()&&this.clock.studio&&!document.body.classList.contains('echoing');
        if((ready()||studio)&&!this.clock.playing&&!this.clock.pending)this.play();
      });
      set('pause',()=>this.pause());
      set('stop',()=>{this.pause();if(ready()) this.seek(0);});
      set('seekto',e=>{if(ready()) this.seek(e.seekTime*this.clock.rate);});
      if(!OrbitaPlayer.apple)for (const [direction,by] of [['seekbackward',-1],['seekforward',1]]) {
        set(direction,e=>{if(ready()) this.seek(this.clock.beat+by*(e.seekOffset||10)*this.clock.rate);});
      }
      const tracks=()=>{
        set('nexttrack',()=>{if(ready()) this.skip(1);});
        set('previoustrack',()=>{if(ready()) this.skip(-1);});
      };
      tracks();
      // When Safari acquires Now Playing it can replace the two track
      // buttons with 10 s jumps. Rebind them once playback really starts.
      // The scrubber remains independent and uses chapter-relative seekto.
      if(OrbitaPlayer.apple)document.addEventListener('playing',event=>{
        if(event.target!==this.clock.element||!this.active())return;
        tracks();
        this.metadata();
      },true);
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
          title:this.radio.current.score.name,artist:'Орбита',album:this.radio.albumName,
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
      this.artwork=false;
      this.browse=null;
      this.after=false;
      this.previous=null;
      this.show('Очередь',`
        <section id="station">
          <div class="q-top">
            <button id="q-view" aria-expanded="false" aria-keyshortcuts="C">
              <canvas width="512" height="512" id="q-art" aria-hidden="true"></canvas>
              <span aria-hidden="true"></span>
            </button>
            <div class="q-song">
              <strong id="q-title"></strong>
              <small id="q-voices" hidden></small>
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
          <input type="text" id="q-url" readonly hidden aria-label="Ссылка">
          <div class="q-tabs choices">
            <button id="q-night" data-list="night">Ночная линия</button>
            <button id="q-classic" data-list="classic">Классика</button>
            <button id="q-album" data-list="album">До рассвета</button>
            <button id="q-windows" data-list="windows">Синие окна</button>
            <button id="q-all" data-list="all" title="До рассвета и Синие окна">Архив</button>
            <button id="q-sketches" data-list="sketches">Эскизы</button>
            <button id="q-mine" data-list="mine">Мои системы</button>
            <button id="q-mix" data-list="mix" hidden>Мой список</button>
          </div>
          <div id="q-bar">
            <span id="q-info" role="status"></span>
            <button id="q-png" class="with-icon" title="Скачать обложку в PNG" aria-label="Скачать обложку в PNG" hidden>${icon('download',16)}PNG</button>
            <a id="q-download" class="with-icon" hidden>${icon('download',16)}M4A</a>
            <button id="q-edit">Изменить</button>
          </div>
          <div id="q-place" class="choices" hidden>
            <button id="q-end">В конец</button>
            <button id="q-after">Следующей</button>
          </div>
          <div id="q-items" role="list" aria-label="Порядок воспроизведения"></div>
          <div id="q-tools" hidden>
            <div class="q-actions">
              <button id="q-pick" class="action">${icon('plus',17)}Добавить пьесы</button>
              <button id="q-only" class="action">Только эту</button>
              ${button('q-undo','back','Отменить правку списка')}
            </div>
            <div class="q-transfer">
              <button id="q-share-list" title="Скопировать ссылку на очередь">${icon('link',16)}Ссылка</button>
              <button id="q-file-save" title="Скачать очередь в JSON">${icon('download',16)}Скачать</button>
              <button id="q-file-open" title="Открыть очередь из JSON">${icon('upload',16)}Открыть</button>
              <input type="file" id="q-file" accept=".json,application/json" hidden>
            </div>
            <p id="q-private" hidden>В списке есть личные записи. Поделиться ими можно через файл.</p>
          </div>
          <div id="q-foot">
            <button id="q-add" class="action" hidden>${icon('plus',17)}В очередь</button>
            <button id="q-draft" class="action" hidden>${icon('edit',16)}К черновику</button>
            <label id="q-auto"><input type="checkbox" id="autoplay">Автозапуск</label>
            <label id="q-route" hidden title="Плеер браузера и управление с экрана блокировки"><input type="checkbox" id="native-player">Слушать в фоне</label>
            <label class="q-timer">${icon('timer',17)}<select id="q-timer" aria-label="Таймер сна">
              <option value="0">Таймер сна</option>
              <option value="10">10 минут</option><option value="20">20 минут</option>
              <option value="30">30 минут</option><option value="60">1 час</option>
            </select></label>
          </div>
        </section>`);
      for (const b of document.querySelectorAll('.q-tabs button')) b.onclick=()=>{
        if (this.browse) {
          this.browse=b.dataset.list;
          this.list();
          $('q-items').scrollTop=0;
          return;
        }
        this.clock.advance();
        if (!this.radio.load(b.dataset.list,this.library())) return this.message('В коллекции пока нет звучащих систем.');
        this.manage=false; this.previous=null;
        this.listen(this.radio.index,this.live);
        this.reveal();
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
      $('q-view').onclick=()=>this.toggleArt();
      $('q-png').onclick=()=>{
        const name=this.radio.current.score.name.replace(/[\\/:*?"<>|]+/g,'-');
        $('q-art').toBlob(blob=>{
          if (!blob) return;
          const a=document.createElement('a');
          a.href=URL.createObjectURL(blob);
          a.download=name+'.png';
          a.click();
          setTimeout(()=>URL.revokeObjectURL(a.href),30000);
        });
      };
      $('q-shuffle').onclick=()=>{this.remember();this.radio.shuffle();this.change();this.reveal();};
      $('q-link').onclick=()=>this.share();
      $('q-draft').onclick=()=>this.studio();
      $('q-add').onclick=()=>this.append({score:this.score()});
      $('q-edit').onclick=()=>{
        if (this.artwork) return this.toggleArt();
        if (this.browse) this.browse=null;
        else this.manage=!this.manage;
        this.list();
        this.reveal();
      };
      $('q-pick').onclick=()=>{
        const source=this.radio.collection;
        this.browse=catalogues[source]?source:source==='mine'&&this.library().length?'mine':'night';
        this.after=false;
        this.list();
        $('q-items').scrollTop=0;
        $('q-'+this.browse).focus({preventScroll:true});
      };
      for (const id of ['q-after','q-end']) $(id).onclick=()=>{this.after=id==='q-after';this.list();};
      $('q-only').onclick=()=>{this.remember();this.radio.only();this.change();};
      $('q-undo').onclick=()=>this.undo();
      $('q-share-list').onclick=()=>this.share(true);
      $('q-file-save').onclick=()=>this.download();
      $('q-file-open').onclick=()=>$('q-file').click();
      $('q-file').onchange=e=>this.import(e.target);
      $('autoplay').checked=this.radio.autoplay;
      const apple=OrbitaPlayer.apple||this.clock.prefer;
      $('q-auto').hidden=apple;
      $('q-route').hidden=!apple;
      $('native-player').checked=this.clock.prefer;
      $('native-player').disabled=!OrbitaAudio.supported;
      $('native-player').onchange=e=>this.clock.options.switch(e.target.checked);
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
    remember() {
      // The audio thread may have crossed a boundary since the latest frame.
      // Resolve it before computing any index or mutating the next selection.
      this.clock.advance();
      const {items,index,source,savedMix,repeat}=this.radio;
      this.previous={items:items.slice(),index,source,savedMix,repeat};
    }
    undo() {
      if (!this.previous) return;
      this.clock.advance();
      const r=this.radio, before=r.current;
      Object.assign(r,this.previous);
      this.previous=null;
      if (before!==r.current && this.active()) this.listen(r.index,this.live);
      else this.change();
      this.reveal();
    }
    append(item) {
      const r=this.radio;
      if (r.length>=R.limit) return this.message('В очереди уже '+R.limit+' пьесы.');
      const prev=this.previous;
      this.remember();
      const next=this.browse && this.after;
      if (!r.append(item,next)) {
        this.previous=prev;
        this.message('Добавьте в систему звучащие ноты.');
        return;
      }
      if (next) r.repeat=false;
      this.change();
      if (!this.browse) $('q-items').scrollTop=$('q-items').scrollHeight;
      this.message((next?'Следующей':'Добавлено в конец')+' · '+r.length+' / '+R.limit);
    }
    download() {
      const link=document.createElement('a');
      link.href=URL.createObjectURL(new Blob([this.radio.exportList()],{type:'application/json'}));
      link.download='orbita-queue.json';
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    }
    async import(input) {
      const file=input.files[0];
      input.value='';
      if (!file) return;
      if (file.size>4*1024*1024) return this.message('Выберите файл до 4 МБ.');
      try {
        const data=JSON.parse(await file.text());
        if (!this.shown || !input.isConnected) return;
        this.clock.advance();
        if (this.radio.importList(data)) {
          this.previous=null;
          this.browse=null;
          this.manage=false;
          this.listen(this.radio.index,this.live);
          this.reveal();
          return;
        }
      } catch {}
      if (input.isConnected) this.message('Не удалось открыть список. Проверьте файл JSON.');
    }
    reveal(){
      if (this.artwork) return;
      const list=$('q-items'), row=list?.querySelector('[aria-current=true]')?.parentNode;
      if (!row) return;
      const y=row.offsetTop;
      if (y<list.scrollTop||y+row.offsetHeight>list.scrollTop+list.clientHeight) {
        list.scrollTop=Math.max(0,y-list.clientHeight*.38);
      }
    }
    toggleArt(){
      if (this.browse||!this.shown) return;
      this.artwork=!this.artwork;
      this.list();
      $('dialog').scrollTop=0;
      $('q-view').focus({preventScroll:true});
      this.reveal();
    }
    list(){
      const r=this.radio, track=r.current, list=$('q-items');
      const scroll=list.scrollTop;
      const changed=this.listTrack!==track;
      this.listTrack=track;
      $('q-url').hidden=true;
      $('dialog-title').textContent=this.artwork?r.albumName+' · '+pad(r.index+1)+' / '+pad(r.length):
        this.browse?'Добавить пьесы':'Очередь';
      $('station').classList.toggle('picking',!!this.browse);
      $('station').classList.toggle('managing',this.manage);
      $('station').classList.toggle('artwork',this.artwork);
      $('station').style.setProperty('--art-color',track.colour);
      $('q-view').setAttribute('aria-expanded',this.artwork);
      labels($('q-view'),this.artwork?'Свернуть обложку (C)':'Увеличить обложку (C)');
      $('q-view').lastElementChild.innerHTML=icon(this.artwork?'shrink':'expand',15);
      $('q-png').hidden=$('q-voices').hidden=!this.artwork;
      if (this.artwork) {
        const players=new Map();
        for (const e of OrbitaScore.events(track.score,0,track.beats)) {
          players.set(e.voice,(players.get(e.voice)||0)+e.velocity);
        }
        $('q-voices').textContent=[...players].sort((a,b)=>b[1]-a[1])
          .map(([i])=>OrbitaScore.voices[i]).join(' · ');
      }
      this.summary();
      $('q-title').textContent=track.score.name;
      $('q-title').title=track.score.name;
      paint($('q-art'),track.score,this.artwork);
      $('q-duration').textContent=mmss(Math.round(R.duration(track)));
      $('q-seek').max=R.duration(track);
      if (!this.active()) {
        $('q-elapsed').textContent='0:00';
        $('q-seek').value='0';
        $('q-seek').style.setProperty('--progress','0%');
      }
      $('q-edit').textContent=this.artwork?'К очереди':this.browse?'К списку':this.manage?'Готово':'Изменить';
      $('q-edit').setAttribute('aria-pressed',this.manage);
      $('q-repeat').setAttribute('aria-pressed',r.repeat);
      $('q-link').hidden=!track.id;
      const release=recordings[r.collection], download=$('q-download');
      download.hidden=this.manage||!release||!/^https?:$/.test(location.protocol);
      if (!download.hidden) {
        const [href,file,title]=release;
        download.href=href;
        download.download=file;
        labels(download,title);
      }
      $('q-shuffle').disabled=r.length<3;
      $('q-add').hidden=this.active();
      $('q-draft').hidden=!this.active()||!this.draft();
      const library=this.library();
      $('q-mine').disabled=!library.length;
      $('q-all').hidden=!!this.browse;
      $('q-mix').hidden=!r.hasMix||!!this.browse;
      $('q-place').hidden=!this.browse;
      $('q-after').setAttribute('aria-pressed',this.after);
      $('q-end').setAttribute('aria-pressed',!this.after);
      $('q-tools').hidden=!this.manage||!!this.browse;
      $('q-foot').hidden=this.manage;
      $('q-only').disabled=r.length<2;
      $('q-undo').disabled=!this.previous;
      $('q-pick').disabled=r.length>=R.limit;
      $('q-share-list').hidden=!r.mixCode();
      $('q-private').hidden=!$('q-share-list').hidden;
      $('q-items').setAttribute('aria-label',this.browse?'Добавить пьесы':'Порядок воспроизведения');
      for(const b of document.querySelectorAll('.q-tabs button')) b.setAttribute('aria-pressed',(this.browse||r.source)===b.dataset.list);
      const focus=document.activeElement, key=list.contains(focus)&&focus?.id;
      const rows=!this.browse?r.items:catalogues[this.browse]??library.map(score=>({score}));
      list.replaceChildren(...rows.map((row,i)=>{
        const el=document.createElement('div');
        el.setAttribute('role','listitem');
        el.className='q-row';
        const s=row.score;
        const b=document.createElement('button');
        b.id='q-item-'+i;
        b.setAttribute('aria-current',!this.browse&&i===r.index);
        labels(b,(this.browse?'Добавить':i===r.index&&this.live?'Пауза':'Играть')+' · '+s.name);
        b.innerHTML='<canvas aria-hidden="true" width="92" height="92"></canvas>'+
          '<span><b></b><small></small></span>'+(this.browse?icon('plus',18):
          '<i class="bars" aria-hidden="true"><i></i><i></i><i></i><i></i></i><time></time>');
        b.querySelector('b').textContent=s.name;
        b.querySelector('small').textContent=OrbitaScore.notes[s.key]+' '+OrbitaScore.scales[s.scale].name+' · '+s.bpm+' BPM';
        if (!this.browse) b.querySelector('time').textContent=mmss(Math.round(R.duration(row)));
        else b.disabled=r.length>=R.limit;
        const canvas=b.querySelector('canvas');
        if (i<8||i===r.index) paint(canvas,s);
        else (window.requestIdleCallback||window.setTimeout)(()=>{if(canvas.isConnected) paint(canvas,s);});
        b.onclick=()=>{
          if (this.browse) return this.append(row.id||{score:s});
          this.clock.advance();
          if (i===r.index && this.active()) this.play();
          else this.listen(i,true);
        };
        el.append(b);
        if (this.manage&&!this.browse) {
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
            this.remember();
            r.move(i,j);
            this.change();
            const btn=$(id+j);
            (btn.disabled?$('q-item-'+j):btn).focus();
          };
          action('q-up-','up','Выше',!i,()=>move(i-1,'q-up-'));
          action('q-down-','down','Ниже',i===r.length-1,()=>move(i+1,'q-down-'));
          action('q-remove-','close','Убрать из очереди',r.length===1,()=>{
            this.remember();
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
    async share(list=false){
      this.clock.advance();
      const code=list?this.radio.mixCode():this.radio.current.id;
      if (!code) return;
      const url=document.querySelector('meta[property="og:url"]').content+(list?'#mix=':'#track=')+code;
      try {
        await navigator.clipboard.writeText(url);
        this.message(list?'Ссылка на очередь скопирована':'Ссылка на пьесу скопирована');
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
          this.pause();
          if ($('q-timer')) $('q-timer').value='0';
          $('queue-open').classList.remove('timed');
          if (this.shown) this.message('Таймер сна · Пауза');else this.notify('Таймер сна · Пауза');
        },minutes*60000);
      }
      this.message(minutes?'Музыка остановится в '+new Date(this.deadline).toLocaleTimeString(document.documentElement.lang,{hour:'2-digit',minute:'2-digit'}):'Таймер выключен');
    }
  }
  window.OrbitaListening=Listening;
})();
