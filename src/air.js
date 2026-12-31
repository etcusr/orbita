/* Radio and albums share one transport. Skipping keeps the advertised next
   track. The rest of the broadcast reflects the new rating. */
(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  const S=window.OrbitaScore, R=window.OrbitaRadio, T=window.OrbitaTaste, C=window.OrbitaComposer;
  const label=(el,text)=>{el.title=text; el.setAttribute('aria-label',text);};
  const pressed=(el,on)=>el.setAttribute('aria-pressed',String(on));
  const take=12;
  const title=t=>{const p=C.read(t.id);return p?C.title(p.seed):t.score.name;};
  const details=t=>{
    const f=T.features(t);
    return S.voices[f.lead]+' · '+S.notes[f.key]+' '+S.scales[f.scale].name+' · '+f.bpm+'\u00a0BPM';
  };
  const rooms=['Все стили',...C.rooms.map(r=>r.name)];
  const like='Нравится', less='Меньше похожих', similar='Ещё похожие';
  const reject='Пропустить и реже играть похожие';

  class Air {
    constructor(actions) {
      Object.assign(this,actions);
      $('radio-open').onclick=()=>this.open();
      $('like').onclick=()=>this.vote(1);
      $('less').onclick=()=>this.vote(-1);
      this.tab='dial';
      this.offset=0;
    }
    get shown() {return $('dialog').open&&!!$('air');}
    get wave() {return this.active()&&this.radio.source==='wave';}
    get current() {return this.active()?this.radio.current:this.draft;}
    message(text) {
      if (!this.shown) return this.notify(text);
      const note=$('air-note');
      note.textContent=text;
      note.hidden=false;
      clearTimeout(this.timer);
      this.timer=setTimeout(()=>note.hidden=true,3400);
    }
    store(text) {
      if (!this.save()) this.message('Память браузера заполнена. Скачайте оценки до закрытия страницы.');
      else if (text) this.message(text);
    }
    reshape(text) {
      const r=this.radio;
      if (r.source==='wave') {
        r.extend(true);
        this.refresh();
      }
      this.update();
      this.store(text);
    }
    vote(sign,item) {
      this.clock.advance();
      const t=item||this.current;
      if (!t) return;
      const skip=sign===-1&&!item&&this.active()&&this.radio.length>1;
      const value=!skip&&sign===this.taste.value(t)?0:sign;
      const saved=this.taste.rate(t,value);
      if (!saved) {
        if (skip) this.listen(this.radio.upcoming(),true);
        return this.message('Не удалось сохранить оценку. Освободите место в избранном.');
      }
      if (skip) {
        const r=this.radio;
        const next=r.upcoming();
        if (this.wave) r.items.length=next+1;
        this.listen(next,true);
        this.store('Будем реже играть похожую музыку');
        return;
      }
      this.reshape(!value?'Оценка снята':value>0?'В избранном':'Будем реже играть похожую музыку');
    }
    begin(item) {
      this.clock.advance();
      const t=this.taste;
      if (item) {
        if (t.value(item)===-1) return this.message('Сначала снимите отрицательную оценку.');
        t.focus=R.unpack(T.pack(item));
        t.room=-1;
      }
      this.tab='dial';
      this.offset=0;
      this.store();
      this.radio.tune();
      this.listen(0,true);
    }
    room(index) {
      this.clock.advance();
      this.taste.room=index;
      this.taste.focus=null;
      this.reshape(this.wave?'Стиль изменится со следующей пьесы.':null);
    }
    update() {
      const r=this.radio, t=this.taste;
      if (this.active()&&this.clock.playing&&r.current.id&&r.current.id!==t.recent[0]?.id) {
        t.remember(r.current);
        this.store();
      }
      $('radio-open').classList.toggle('tuned',this.wave);
      const now=this.active()?t.value(r.current):0;
      pressed($('like'),now===1);
      pressed($('less'),now===-1);
      this.lessLabel($('less'));
      if (this.shown) this.paint();
    }
    lessLabel(button) {
      const name=this.active()&&this.radio.length>1?reject:less;
      button.setAttribute('aria-label',name);
      button.title=name+' (Shift + N)';
    }
    open(){
      this.tab='dial';
      this.offset=0;
      this.draft=!this.active()?R.unpack({score:this.score()}):null;
      this.pending=null;
      this.show('Радио',`<div id="air">
        <div class="air-tabs">
          <button id="air-dial">Эфир</button>
          <button id="air-liked">Избранное <small></small></button>
          <button id="air-recent">История</button>
          <button id="air-prefs" aria-label="Оценки и настройки" title="Оценки и настройки">${icon('tune',18)}</button>
        </div>
        <div id="air-now">
          <canvas width="308" height="308" aria-hidden="true"></canvas>
          <div class="air-meta">
            <div class="air-kicker"><span class="air-bars"><i></i><i></i><i></i><i></i><i></i></span><span id="air-source"></span></div>
            <div id="air-title" aria-live="polite"></div>
            <div id="air-meta"></div>
            <div class="air-keys">
              <button id="air-prev" aria-label="Предыдущая пьеса">${icon('reset',16)}</button>
              <button id="air-play"></button>
              <button id="air-next" aria-label="Следующая пьеса">${icon('next',16)}</button>
              <button id="air-like" class="like" aria-label="${like}" title="${like} (N)">${icon('heart',19)}</button>
              <button id="air-less" class="less" aria-label="${less}" title="${less} (Shift + N)">${icon('less',17)}</button>
            </div>
          </div>
        </div>
        <section id="air-station">
          <div class="air-actions">
            <button id="air-start" class="primary">${icon('radio',19)}<span></span></button>
            <button id="air-similar" class="action">${icon('similar',19)}${similar}</button>
          </div>
          <div id="air-reason"></div>
          <div id="air-rooms" role="group" aria-label="Стиль"></div>
          <button id="air-focus"><span></span>${icon('close',17)}</button>
          <div id="air-first">Нажмите на сердце, чтобы настроить рекомендации.</div>
          <div id="air-explore">
            <label for="air-discovery">Ближе к избранному</label>
            <output id="air-percent" for="air-discovery"></output>
            <label for="air-discovery">Больше открытий</label>
            <input id="air-discovery" type="range" min="0" max="100" step="1" aria-label="Доля открытий">
          </div>
          <div id="air-coming"></div>
        </section>
        <section id="air-saved" hidden>
          <div class="air-list-top"><button id="air-all" class="with-icon">${icon('play',13)}Слушать подряд</button>
            <span id="air-count"></span>
            <button id="air-before" aria-label="Назад">${icon('left',16)}</button>
            <button id="air-after" aria-label="Далее">${icon('right',16)}</button>
          </div>
          <div id="air-items" role="list"></div>
          <div id="air-empty"></div>
        </section>
        <section id="air-settings" hidden>
          <h3>Как работает радио</h3>
          <p>Радио сравнивает темп, лад, тембр, ритм и ход мелодии. Сердце добавляет пьесу в избранное. Минус сразу включает следующую пьесу и делает похожие мелодии менее вероятными. Снять оценку можно в разделе «Меньше похожих».</p>
          <p>Оценки и история хранятся в этом браузере. В файле будут и ноты ваших собственных пьес, если вы их оценили.</p>
          <div class="air-actions">
            <button class="action" id="air-out">${icon('download',16)}Скачать оценки</button>
            <button class="action" id="air-in">${icon('upload',16)}Загрузить</button>
            <input hidden id="air-file" type="file" accept=".json,application/json">
          </div>
          <div id="air-replace" hidden>
            <p></p><div class="air-actions">
            <button class="primary" id="air-confirm">Заменить</button>
            <button class="action" id="air-cancel">Отмена</button>
          </div></div>
          <button id="air-rejected">${icon('less',17)}Меньше похожих <span></span>${icon('right',16)}</button>
        </section>
        <div id="air-note" hidden role="status"></div>
      </div>`);
      for (const id of ['dial','liked','recent','prefs','rejected']) $('air-'+id).onclick=()=>this.switch(id);
      $('air-start').onclick=()=>this.begin();
      $('air-similar').onclick=()=>{this.clock.advance();if (this.current) this.begin(this.current);};
      $('air-focus').onclick=()=>this.room(-1);
      $('air-prev').onclick=()=>this.skip(-1);
      $('air-next').onclick=()=>this.skip(1);
      $('air-play').onclick=()=>this.play();
      $('air-like').onclick=()=>this.vote(1);
      $('air-less').onclick=()=>this.vote(-1);
      for(const [i,name] of rooms.entries()) {
        const b=document.createElement('button');
        b.id='air-room-'+i;
        b.textContent=name;
        if(i) b.style.setProperty('--room',C.rooms[i-1].colour);
        b.onclick=()=>this.room(i-1);
        $('air-rooms').append(b);
      }
      const dial=$('air-discovery');
      dial.oninput=()=>this.readout(dial.value);
      dial.onchange=()=>{
        this.clock.advance();
        this.taste.discovery=+dial.value;
        this.reshape();
      };
      $('air-all').onclick=()=>this.select(this.offset);
      $('air-before').onclick=()=>this.page(-1);
      $('air-after').onclick=()=>this.page(1);
      $('air-out').onclick=()=>this.download();
      $('air-in').onclick=()=>$('air-file').click();
      $('air-file').onchange=e=>this.import(e.target);
      $('air-cancel').onclick=()=>{this.pending=null;$('air-replace').hidden=true;};
      $('air-confirm').onclick=()=>{
        this.clock.advance();
        if (!this.pending||!this.taste.restore(this.pending)) return;
        this.pending=null;
        $('air-replace').hidden=true;
        this.reshape('Оценки загружены');
      };
      this.art=null;
      this.paint();
    }
    switch(id){
      this.offset=0;
      this.tab=id;
      this.paint();
      $('dialog').scrollTop=0;
    }
    readout(v){
      $('air-percent').textContent=v+'%';
      const dial=$('air-discovery');
      dial.style.setProperty('--progress',v+'%');
      dial.setAttribute('aria-valuetext',v+'%');
    }
    paint(){
      const r=this.radio,t=this.taste,active=this.active(),dial=this.tab==='dial',now=this.current;
      const sc=now?.score||this.score(),v=now?t.value(now):0;
      const live=this.clock.playing||this.clock.pending;
      const art=$('air-now').querySelector('canvas');
      if (this.art!==sc) {
        this.art=sc;
        OrbitaCovers.draw(art,sc);
      }
      $('air').style.setProperty('--air',now?.colour||'#fdcb8d');
      $('air').classList.toggle('singing',live);
      const info=C.read(now?.id);
      $('air-source').textContent=!active?'Студия':this.wave?C.rooms[info.room].name:r.name;
      $('air-title').textContent=sc.name;
      $('air-meta').textContent=now?details(now):'Добавьте звучащие ноты';
      $('air-play').innerHTML=icon(live?'pause':'play',16);
      label($('air-play'),live?'Пауза':'Играть');
      $('air-prev').disabled=!active||this.wave&&r.index===0;
      $('air-next').disabled=!active;
      $('air-like').disabled=$('air-less').disabled=!now;
      pressed($('air-like'),v===1);
      pressed($('air-less'),v===-1);
      this.lessLabel($('air-less'));
      $('air-liked').querySelector('small').textContent=t.likes.length||'';
      for (const id of ['dial','liked','recent','prefs']) pressed($('air-'+id),this.tab===id||this.tab==='rejected'&&id==='prefs');
      $('air-station').hidden=!dial;
      $('air-settings').hidden=this.tab!=='prefs';
      $('air-saved').hidden=!['liked','recent','rejected'].includes(this.tab);
      if (!$('air-saved').hidden) this.list();
      if (this.tab==='prefs') {
        $('air-rejected').querySelector('span').textContent=t.negatives.length;
        $('air-rejected').disabled=!t.negatives.length;
      }
      if (!dial) return;
      $('air-similar').disabled=!now||v===-1;
      $('air-start').querySelector('span').textContent=this.wave?'Новый эфир':'Включить радио';
      const closest=this.wave&&!t.focus&&t.closest(now);
      const reason=$('air-reason');
      reason.textContent=closest?'Похоже на «'+title(closest)+'»':
        this.wave?'Сейчас в эфире · '+C.rooms[info.room].name:
        'Новые мелодии с учётом ваших оценок';
      Array.from($('air-rooms').children).forEach((el,i)=>pressed(el,!t.focus&&t.room===i-1));
      $('air-focus').hidden=!t.focus;
      $('air-first').hidden=!!t.focus||!!t.likes.length;
      $('air-explore').hidden=!!t.focus||!t.likes.length;
      if (t.focus) {
        $('air-focus').firstElementChild.textContent='По мотивам «'+title(t.focus)+'»';
        label($('air-focus'),'Вернуться к обычному эфиру');
      }
      $('air-discovery').value=t.discovery;
      this.readout(t.discovery);
      const next=$('air-coming');
      next.hidden=!this.wave;
      if (this.wave) {
        const track=r.repeat?r.current:r.items[r.upcoming()];
        next.replaceChildren();
        const b=document.createElement('button');
        b.innerHTML=`<canvas width="96" height="96" aria-hidden="true"></canvas><span><small></small><b></b></span>${icon('next',16)}`;
        OrbitaCovers.draw(b.firstChild,track.score);
        b.querySelector('small').textContent=r.repeat?'Повтор одной пьесы':'Далее · '+C.rooms[C.read(track.id).room].name;
        b.querySelector('b').textContent=title(track);
        if (r.repeat) {
          b.lastElementChild.outerHTML=icon('repeat',17);
          label(b,'Отключить повтор');
          b.onclick=()=>{ $('repeat').click();this.update(); };
        } else b.onclick=()=>{
          this.clock.advance();
          const index=r.items.indexOf(track);
          if (index!==-1&&track!==r.current) this.listen(index,true);
        };
        next.append(b);
      }
    }
    get choices(){
      return this.tab==='liked'?this.taste.likes:this.tab==='recent'?this.taste.recent:this.taste.negatives;
    }
    page(direction) {
      this.offset+=direction*take;
      this.list();
      $('air-items').scrollTop=0;
    }
    select(i) {
      const list=this.choices;
      if (!list[i]||this.tab==='rejected') return;
      this.clock.advance();
      this.radio.select(this.tab,list,i);
      this.listen(this.radio.index,true);
    }
    list(){
      const list=this.choices, size=list.length, box=$('air-items'), minus=this.tab==='rejected';
      this.offset=Math.min(Math.max(0,this.offset),Math.floor(Math.max(0,size-1)/take)*take);
      $('air-all').hidden=!size||minus;
      $('air-all').title=size>R.limit?'Следующие 32 пьесы':'Слушать подряд';
      $('air-all').lastChild.textContent=size>R.limit?'Слушать 32 подряд':'Слушать подряд';
      $('air-before').hidden=$('air-after').hidden=size<=take;
      $('air-before').disabled=this.offset===0;
      $('air-after').disabled=this.offset+take>=size;
      $('air-count').textContent=size>take?(this.offset+1)+'–'+Math.min(size,this.offset+take)+' / '+size:
        minus?less+' · '+size:size?String(size):'';
      $('air-empty').textContent=size?'':this.tab==='liked'?'Отметьте сердцем любую пьесу, чтобы вернуться к ней здесь.':
        minus?'Нет отрицательных оценок':'Здесь появятся последние 60 прослушанных пьес.';
      $('air-empty').hidden=!!size;
      const key=box.contains(document.activeElement)?document.activeElement.id:null;
      const pos=box.scrollTop;
      box.replaceChildren(...list.slice(this.offset,this.offset+take).map((t,index)=>{
        const i=this.offset+index;
        const row=document.createElement('div');
        row.setAttribute('role','listitem');
        row.innerHTML=`<button class="air-listen"><canvas width="98" height="98" aria-hidden="true"></canvas>
          <span><b></b><small></small></span></button>
          <button class="square">${icon('similar',18)}</button>
          <button class="square ${minus?'less':'like'}">${icon(minus?'less':'heart',17)}</button>`;
        const [play,more,vote]=row.children;
        play.id='air-item-'+i;
        more.id='air-more-'+i;
        vote.id='air-vote-'+i;
        OrbitaCovers.draw(play.firstChild,t.score);
        play.querySelector('b').textContent=title(t);
        play.querySelector('small').textContent=details(t);
        play.disabled=minus;
        play.setAttribute('aria-current',String(!!this.current&&T.same(t,this.current)));
        play.onclick=()=>this.select(i);
        more.hidden=minus;
        more.disabled=this.taste.value(t)===-1;
        label(more,similar+' · '+title(t));
        more.onclick=()=>this.begin(t);
        const rated=this.taste.value(t)===(minus?-1:1);
        pressed(vote,rated);
        label(vote,(rated?'Снять оценку':like)+' · '+title(t));
        vote.onclick=()=>this.vote(minus?-1:1,t);
        return row;
      }));
      if (key) $(key)?.focus({preventScroll:true});
      box.scrollTop=pos;
    }
    download() {
      const link=document.createElement('a');
      link.href=URL.createObjectURL(new Blob([JSON.stringify(this.taste.serialize())],{type:'application/json'}));
      link.download='orbita-radio.json';
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    }
    async import(input) {
      const file=input.files[0];
      input.value='';
      if (!file) return;
      this.pending=null;
      $('air-replace').hidden=true;
      try {
        if (file.size>8*1024*1024) throw Error();
        const data=JSON.parse(await file.text());
        if (!input.isConnected||!this.shown) return;
        const temp=new T();
        if (!temp.restore(data)) throw Error();
        this.pending=temp.serialize();
        $('air-replace').hidden=false;
        $('air-replace').querySelector('p').textContent='Заменить текущие оценки, настройки и историю? Оценок в файле — '+temp.votes.size+'.';
        $('air-confirm').focus();
      } catch {
        if (input.isConnected) this.message('Не удалось открыть оценки. Выберите файл радио JSON до 8 МБ.');
      }
    }
    keyboard(e,tabbed){
      if (e.repeat||e.ctrlKey||e.metaKey||e.altKey||e.isComposing) return;
      if (e.code==='KeyY') {e.preventDefault();$('dialog').close();return;}
      if (e.code==='KeyN') {e.preventDefault();this.vote(e.shiftKey?-1:1);return;}
      if (e.target.matches('input,select')) return;
      if (e.code==='Space'&&!(tabbed&&e.target.matches('button,a'))) {
        e.preventDefault();this.play();return;
      }
      if (this.active()&&['ArrowLeft','ArrowRight'].includes(e.code)) {
        e.preventDefault();this.skip(e.code==='ArrowRight'?1:-1);
      }
    }
  }
  window.OrbitaAir=Air;
})();
