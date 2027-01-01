(function() {
  'use strict';
  const S=window.OrbitaScore;
  const $=id=>document.getElementById(id);
  const on=(id,fn)=>$(id).addEventListener('click',fn);
  const label=(el,text,title=text)=>{ el.setAttribute('aria-label',text); el.title=title; };
  const pad=n=>String(n).padStart(2,'0');
  const duration=t=>pad(Math.floor(t/60))+':'+pad(Math.floor(t%60));
  const tonality=s=>S.notes[s.key]+' '+S.scales[s.scale].name;
  const beats=n=>n+([4,24,32].includes(n)?' доли':' долей');
  const planet=id=>score.planets.find(p=>p.id===id);
  const selected=()=>planet(sky.selected);
  const option=(value,text)=>new Option(text,String(value));
  const dialog=$('dialog');
  const modalBody=$('dialog-body');
  const prefs='orbita.v1.';
  // Both URLs share one local library. A downloaded edition can be used
  // independently even if its sibling is not present on the same device.
  if (location.protocol==='file:') {
    $('language').href='https://etcusr.github.io/orbita/'+($('language').hreflang==='en'?'en/':'');
  }
  function read(key,fallback) {
    try { return JSON.parse(localStorage.getItem(prefs+key)) ?? fallback; }
    catch { return fallback; }
  }
  function write(key,value) {
    try { localStorage.setItem(prefs+key,JSON.stringify(value)); return true; }
    catch { return false; }
  }
  function library() {
    const data=read('library',[]);
    if (!Array.isArray(data)) return [];
    return data.flatMap(item=>{ try { return [S.validate(item)]; } catch { return []; } });
  }
  let index=0, score=S.clone(S.presets[0]), dirty=false, origin='preset';
  let volume=Number(read('volume',75));
  if (!Number.isInteger(volume)||volume<0||volume>100) volume=75;
  let previousVolume=volume||75;
  const draft=read('draft');
  let lastWork=null;
  if (draft) {
    try {
      score=S.validate(draft.score);
      index=Number.isInteger(draft.index)&&S.presets[draft.index]?draft.index:0;
      origin=['preset','saved','generated','file','studio'].includes(draft.origin)?draft.origin:'file';
      dirty=!!draft.dirty;
      if (origin==='preset'&&!dirty) {
        const preset=S.presets[index];
        const compare=s=>JSON.stringify(s,(key,value)=>key==='name'?undefined:value);
        if (compare(score)===compare(S.validate(preset))) score=S.clone(preset);
      }
      lastWork=S.clone({score,index,dirty,origin});
    } catch { /* Start with the first piece when a draft came from another format. */ }
  }
  const savedQueue=read('queue');
  const taste=new OrbitaTaste(read('taste'));
  const radio=new OrbitaRadio(savedQueue,taste);
  // Links select a program once. Reloading after a pause or an edit should
  // restore that state, even when the page first opened on a shared track.
  function programLink(hash) {
    const valid=hash==='#radio'?radio.tune():
      ['#night','#album','#windows','#classic','#sketches','#all'].includes(hash)?radio.load(hash.slice(1)):
      hash.startsWith('#mix=')?radio.openMix(hash.slice(5)):
      radio.link(hash.match(/^#track=([a-z0-9]{1,32})$/)?.[1]);
    if (valid) {
      try {history.replaceState(history.state,'',location.pathname+location.search);} catch {}
    }
    return valid;
  }
  const linked=programLink(location.hash);
  // Upgrade just the former factory rotation, once. Explicit links, a
  // paused selection and private working copies take precedence.
  const legacy=read('edition',0)<4 && savedQueue?.active && savedQueue.source==='all' &&
    !savedQueue.paused && savedQueue.autoplay!==false && !savedQueue.mix && !savedQueue.repeat &&
    !lastWork?.dirty && JSON.stringify(savedQueue.items)===JSON.stringify(OrbitaRadio.all.map(t=>t.id));
  if (!linked&&(!savedQueue||legacy)) radio.load('night');
  write('edition',4);
  const listening=()=>origin==='radio';
  // An old, untouched startup preset can be upgraded. A user's open draft
  // always wins unless they explicitly chose to listen or followed a link.
  const startRadio=linked||(location.hash!=='#studio'&&
    (savedQueue?.active??(!lastWork||(!dirty&&origin==='preset'&&index===0))));
  if (startRadio) {
    score=S.clone(radio.current.score);
    origin='radio';
    dirty=false;
  }
  if (linked) radio.paused=false;

  let raf=0, toastTimer, lastStep=-1, recording=false, inTake=false;
  function notify(message) {
    clearTimeout(toastTimer);
    $('notice').textContent=message;
    $('notice').hidden=false;
    toastTimer=setTimeout(()=>$('notice').hidden=true,2900);
  }
  function soundError(error) {
    if (error?.superseded) return;
    console.warn('Orbita · audio',error);
    const box=$('sound-recovery');
    const blocked=error?.name==='NotAllowedError';
    const supported=OrbitaAudio.supported;
    // Only one automatic handoff. A failed AudioContext waits for a new tap.
    if (error?.player&&clock.prefer&&clock.available&&supported&&!document.hidden&&!echo.active) {
      clock.options.switch(false,true,false);
      return;
    }
    const direct=listening()&&clock.offer($('sound-controls'));
    $('sound-problem').textContent=direct?'Нажмите ▶ на панели браузера или откройте запись отдельно.':
      error?.early?'Safari прервал звук при запуске. Нажмите «Включить звук» ещё раз или смените плеер.':
      error?.player?'Плеер не запустился. Попробуйте открыть запись отдельно.':
      !supported?'В этом браузере нет поддержки Web Audio.':
      blocked?'Нажмите «Включить звук», чтобы начать воспроизведение.':
      'Не удалось запустить звук. Попробуйте ещё раз.'+(error?.name?' · '+error.name:'');
    $('sound-retry').hidden=!supported&&(!listening()||!!direct);
    $('sound-retry').lastChild.textContent=direct?'Включить синтез':'Включить звук';
    $('sound-details').textContent=[...clock.failures,!error?.player&&(error?.early?'Safari · Pause':error?.name)].filter(Boolean).join(' · ');
    $('sound-switch').hidden=!!direct&&clock.failures.length>0||!listening()||clock.prefer&&!supported;
    $('sound-switch').textContent=clock.prefer?'Включить синтез':'Плеер браузера';
    const local=clock.cached?.track===radio.current?clock.cached.url:null;
    const album=/^https?:$/.test(location.protocol)?OrbitaListening.file(radio.current)?.url:null;
    const release=direct||album||local;
    $('sound-file').hidden=!listening()||!release;
    if (!$('sound-file').hidden) {
      $('sound-file').href=release;
      $('sound-file').textContent=release===album||clock.cached?.type==='audio/mp4'?'Открыть M4A':'Открыть WAV';
    }
    (dialog.open?dialog:$('app')).append(box);
    box.hidden=false;
  }
  const audio=new OrbitaAudio();
  const requested=new URLSearchParams(location.search).get('audio');
  const clock=new OrbitaPlayer(audio,updatePlayer,soundError,{
    prefer:!OrbitaAudio.supported||requested!=='live'&&(requested==='player'||
      read('mediaPlayer',OrbitaPlayer.apple)===true),
    current:()=>listening()?radio.current:null,
    queued:next=>radio.items[next.index],
    file:track=>OrbitaListening.file(track?.id?track:radio.items[track?.index]),
    paused(){ if(listening()){radio.paused=true;saveRadio();} },
    direct() {
      if($('native-player'))$('native-player').checked=true;
      radio.paused=false;
      saveRadio();
    },
    switch(prefer,retry=false,remember=true) {
      const running=retry||clock.playing||clock.pending;
      hideSoundError();
      if(clock.playing||clock.pending)clock.pause();
      if(retry)audio.reset();
      clock.prefer=prefer;
      clock.localOnly=false;
      if (remember) write('mediaPlayer',prefer);
      if($('native-player'))$('native-player').checked=prefer;
      if(running)play();
      else updatePlayer();
    }
  });
  on('sound-switch',()=>{
    if (!volume) updateVolume(previousVolume);
    clock.options.switch(!clock.prefer,true);
  });
  const soundPrompt=$('listen-start').querySelector('span');
  if (OrbitaPlayer.apple||clock.prefer) {
    $('track-start').classList.add('native');
    soundPrompt.textContent='Включить звук';
    $('listen-start').classList.add('tap-first');
    $('listen-start').addEventListener('click',()=>{
      if (!volume&&$('listen-start').classList.contains('tap-first')) updateVolume(previousVolume);
    },true);
  }
  const hideSoundError=()=>{
    clock.dismiss();
    $('sound-recovery').hidden=true;
  };
  audio.onReady=()=>{
    hideSoundError();
    if ($('listen-start').classList.contains('tap-first')) {
      soundPrompt.textContent='Слушать';
      $('listen-start').classList.remove('tap-first');
    }
  };
  on('sound-dismiss',hideSoundError);
  dialog.addEventListener('close',()=>{
    if ($('sound-recovery').parentElement===dialog) $('app').append($('sound-recovery'));
  });
  on('sound-retry',()=>{
    hideSoundError();
    if (!volume) updateVolume(previousVolume);
    if(listening()&&clock.prefer&&OrbitaAudio.supported)return clock.options.switch(false,true,false);
    if (clock.playing||clock.pending) clock.pause();
    audio.reset();
    if (echo.active) echo.replay();
    else play();
  });
  const preview=OrbitaAudio.supported?null:new OrbitaPreview(()=>player.state());
  const keys=new OrbitaKeys($('pads'),{
    layout:read('keyboard',0), hit:perform, release:()=>roll.commitStep(),
    point(id) {
      sky.pointed=id;
      invalidate();
    },
    settings(id) {
      if (echo.active) return perform(planet(id));
      stopRecording();
      if (dialog.open) dialog.close();
      if (document.body.classList.contains('focused')) toggleFocus();
      choosePlanet(id,true);
    }
  });
  const roll=new OrbitaRoll({edit,hit:(p,n)=>audition(p,false,false,n),notify});
  const air=new OrbitaAir({radio,taste,clock,active:listening,show,play,listen,
    score:()=>score,save:()=>write('taste',taste.serialize()),notify,
    skip:step=>player.skip(step),refresh:()=>player.change()});
  const player=new OrbitaListening({
    radio,clock,active:listening,show,play,seek,listen,persist:saveRadio,reschedule:schedule,
    library,score:()=>score,draft:()=>lastWork,studio:openWork,notify,
    pause:()=>{
      wasPlaying=false;
      // An explicit Now Playing pause on a native track is intentional,
      // including while scrubbing or just after changing chapters.
      const early=listening()&&!clock.media&&clock.interruptedAtStart;
      if (clock.playing||clock.pending) play();
      else if (listening()) { radio.paused=true; saveRadio(); }
      if(early)soundError({early});
    }
  });
  roll.onExpand=()=>player.dock();
  let wasPlaying=false;
  const echo=new OrbitaEcho({
    sound:audio,preview,invalidate,paint:paintEcho,
    error:preview?()=>notify('Не удалось воспроизвести ноту'):soundError,
    highlight(id,age) { sky.flash(id,true,performance.now()-age*1000);keys.flash(id,true); },
    enter() {
      if (dialog.open) dialog.close();
      if (roll.zoomed) roll.zoom(false);
      wasPlaying=clock.playing||clock.pending;
      clock.pause();
      closeEditor();
      closeKey();
      closeLights();
      $('notice').hidden=$('hint').hidden=true;
      switchEcho(true);
    },
    leave(resume) {
      switchEcho(false);
      if (resume && wasPlaying) clock.play();
    }
  });
  const sky=new OrbitaScene($('field'),{
    strike:id=>perform(planet(id)),running:()=>clock.moving||echo.playing,
    reserve:()=>clock.reserve(),camera:()=>camera.save(),
    invalidate,choose:choosePlanet,drag:dragPlanet,toggle:changeHit,blank:()=>closeEditor(),isRecording:()=>recording||echo.active,
    hint(hit) {
      keys.link(hit?.id);
      const p=planet(hit?.id);
      const action=p?.hits.includes(hit?.step)?'убрать':'добавить';
      $('hint').hidden=!p || sky.readOnly || !!selected();
      if (p) $('hint').lastElementChild.textContent=hit.body?
        'Нажмите для настройки или потяните по орбите':'Нажмите, чтобы '+action+' ноту · '+p.name;
    }
  });
  sky.names=read('names',true)!==false;
  const comet=new OrbitaComet({sky,clock,audio,preview,read,notify,invalidate,score:()=>score,muted:()=>!volume,
    available:()=>!recording&&!echo.active&&!sounds.active&&!roll.zoomed&&!roll.entering&&!selected(),
    flash(note,now) {
      sky.flash(note.id,true,now,note);
      keys.flash(note.id,true);
    }});
  const camera=new OrbitaCamera({sky,show,play,notify,read,write,clock,comet,
    cinema:()=>flight.offer(toggleFocus),
    free:()=>listening()&&!echo.active&&!recording&&!sounds.active&&!roll.zoomed&&!selected()&&
      $('lights-panel').hidden&&!dialog.open&&!document.hidden,
    strike:id=>perform(planet(id)),before(){
      closeEditor();closeKey();closeLights();
      if (roll.zoomed) roll.zoom(false);
    }});
  const flight=player.flight=new OrbitaFlight({clock,player,notify,camera});
  const sounds=new OrbitaSounds({
    clock,show,play,score:()=>score,layout:()=>keys.layout,
    hit:p=>audition(p,true,true),muted:()=>!volume,mute:()=>$('mute').click(),
    apply:mix=>edit(()=>score.planets.forEach((p,i)=>{p.voice=mix.planets[i].voice;})),
    restore(file) {
      if (clock.score!==score) clock.sync(score);
      if (!listening()) return;
      if(file&&file.track===radio.current&&file.monitor===clock.metronome&&file.blob!==clock.cached?.blob)
        clock.cachedURL(file.track,file.blob);
      const length=radio.current.beats;
      if (clock.beat>=length) clock.seek(clock.beat%length);
      schedule();
      saveRadio();
      player.tick(true);
      player.position();
      invalidate();
    }
  });
  function openSounds() {
    if (roll.entering) roll.stepMode(false);
    sounds.open(sky.selected??score.planets[0].id);
  }
  const effects=[...$('lights-panel').querySelectorAll('[data-effect]')];
  function setView(view,instant=false) {
    sky.setView(view,instant);
    for (const id of ['nebula','overhead']) $(id).setAttribute('aria-pressed',sky.view[id]);
  }
  for (const id of ['nebula','overhead']) on(id,()=>{
    if (sky.alternate) camera.go('orbits');
    setView({...sky.view,[id]:!sky.view[id]});
    write('view',sky.view);
  });
  function setLights(mode) {
    sky.mode=effects.some(b=>b.dataset.effect===mode)?mode:'constellation';
    for (const b of effects) b.setAttribute('aria-pressed',String(b.dataset.effect===sky.mode));
    sky.lights.clear();
    invalidate();
  }
  function closeLights() {
    $('lights-panel').hidden=true;
    $('lights').setAttribute('aria-expanded','false');
  }
  function updateFocusLabel() {
    const key=keys.layout?'V':'F';
    $('focus').title='Скрыть интерфейс ('+key+')';
    $('exit-focus').title='Показать интерфейс ('+key+')';
  }
  function invalidate() {
    if (!raf&&!document.hidden) raf=requestAnimationFrame(frame);
  }
  function frame(now) {
    raf=0;
    audio.monitor(clock,soundError);
    echo.tick();
    camera.tick(clock.beat);
    clock.pulses((id,live,age,event)=>{
      if (!roll.zoomed) sky.flash(id,live,now-age,event);
      keys.flash(id,live);
      sounds.flash(id);
    });
    const time=clock.seconds, beat=clock.beat;
    player.tick(false,time);
    const visiting=comet.tick(now,beat);
    // The full-size roll hides the entire scene. Keep following the audio
    // and flashing the playable keys without drawing behind the editor.
    if (!roll.zoomed) {
      // Keep the outgoing shot visible. Give the media element time to
      // deliver its first samples before drawing a new scene.
      if(clock.pending&&clock.media&&sky.fade)sky.blend(now,true);
      else sky.draw(beat,time,now);
    }
    if(camera.stats)camera.sample(now,clock.moving&&!roll.zoomed&&!dialog.open&&!document.hidden);
    roll.tick(beat);
    if (clock.metronome) $('metro').classList.toggle('beat',clock.playing && beat%1<.15);
    const p=sky.selected!=null&&selected();
    if (p) {
      const current=Math.floor(S.mod(beat+p.offset,p.period));
      if (current!==lastStep) {
        $('steps').children[lastStep]?.classList.remove('now');
        $('steps').children[current]?.classList.add('now');
        lastStep=current;
      }
    }
    if (clock.moving||echo.playing||visiting||(!roll.zoomed&&sky.active(now))) invalidate();
  }
  function updatePlayer() {
    const playing=clock.playing;
    if(!playing&&comet.fly?.playing)comet.stop();
    document.body.classList.toggle('starting',clock.pending);
    $('play').setAttribute('aria-busy',String(clock.pending));
    $('play').dataset.output=clock.media||clock.native?'media':'live';
    if (!playing&&!clock.pending) stopRecording();
    for (const id of ['play','compact-play']) {
      const text=playing?'Пауза':'Играть';
      label($(id),text,text+' (пробел)');
      $(id).innerHTML=icon(playing?'pause':'play',id==='play'?26:21);
    }
    player.state();
    sounds.state();
    air.update();
    invalidate();
  }
  function play() {
    preview?.stop();
    if (roll.entering) roll.stepMode(false);
    const pause=clock.pending||clock.playing;
    if (!pause&&!$('sound-recovery').hidden) {audio.reset();hideSoundError();}
    if (listening()) radio.paused=pause;
    if (pause) clock.pause();
    else clock.play();
    if (listening()) saveRadio();
  }

  function saveRadio() {
    if (listening() && (clock.score===score||sounds.active)) radio.position=clock.beat%radio.current.beats;
    return write('queue',radio.serialize(listening()));
  }
  function saveWork() {
    if (listening()) return;
    lastWork=S.clone({score,index,dirty,origin});
    write('draft',lastWork);
  }
  function openWork(){
    if (!lastWork) return;
    const work=S.clone(lastWork);
    if (clock.playing||clock.pending) clock.pause();
    openScore(work.score,work.origin,work.index,work.dirty);
  }
  function schedule() {
    if (!listening()) return clock.sequence(null);
    const next=radio.cue();
    clock.sequence(radio.current.beats,next,changeTrack);
  }
  function changeTrack(next) {
    // The transport already queued the downbeat in the previous scheduling
    // window. Updating the view must not restart that timeline.
    radio.pick(next.index);
    score=next.score;
    closeEditor();
    closeKey();
    sky.clear();
    update(false,true);
    if (dialog.open && $('mapped')) showKeyboard();
  }
  function seek(beat) {
    if (!listening()||!Number.isFinite(beat)) return;
    comet.seek(beat);
    clock.seek(beat);
    camera.anchor(beat,3);
    sky.clear();
    player.tick(true);
    player.position();
    saveRadio();
    invalidate();
  }
  function listen(i,autostart) {
    if (!radio.items[i]) return;
    preview?.stop();
    hideSoundError();
    if (sounds.active) {sounds.discard();dialog.close();}
    stopRecording();
    closeEditor(); closeKey(); closeLights();
    if (roll.zoomed) roll.zoom(false);
    radio.pick(i);
    origin='radio';
    dirty=false;
    score=S.clone(radio.current.score);
    if (!autostart&&(clock.playing||clock.pending)) {
      clock.sequence(null);
      clock.pause();
    }
    radio.paused=!autostart;
    update(true);
    if (autostart) clock.play();
  }
  function pin() {
    if (!listening()) return false;
    // The first edit takes a private copy out of the rotation. The program
    // and saved systems still have the original notes.
    radio.position=clock.beat%radio.current.beats;
    clock.sequence(null);
    origin='studio';
    saveRadio();
    player.refresh();
    $('counter').textContent='Моя версия';
    return true;
  }
  async function audition(p,force=false,live=false,n) {
    if (!p || (!force && (p.muted||!p.volume))) return;
    const ev=S.note(score,p,n?.beat??clock.beat,undefined,n);
    try {
      if(preview) {
        if(!await preview.play(ev,score.space/100,volume/100))return;
      } else {
        await audio.unlock();
        audio.play(ev);
      }
      if (!roll.zoomed) sky.flash(p.id,live,performance.now(),ev);
      keys.flash(p.id,live);
      if (dialog.open && $('mapped')) {
        const row=$('mapped').children[score.planets.indexOf(p)]?.firstChild;
        if (row && !sky.motion.matches) row.animate([{background:'#f3ca8d40'},{background:'transparent'}],{duration:280});
      }
    } catch(err) {
      if(preview)notify('Не удалось воспроизвести ноту');
      else soundError(err);
    }
  }
  function perform(p) {
    if (!p) return;
    if (!echo.active) sky.lookAt(p.id);
    if (echo.active) {
      if (echo.phase==='answer' && !p.muted && p.volume) {
        audition(p,false,true);
        echo.answer(p.id);
      }
      return;
    }
    if (p.muted||!p.volume) {
      notify(p.name+' · Звук планеты выключен');
      return;
    }
    const beat=recording?clock.takeBeat():clock.beat;
    audition(p,false,true);
    if (roll.entering && !dialog.open) return roll.enter(p);
    if (!recording) return;
    const before=inTake?null:snapshot();
    const loop=score.loop??=S.createLoop();
    const note=S.putNote(loop,p.id,beat);
    if (!note) {
      const target=S.snapBeat(loop,beat);
      const existing=S.matchingNote(loop,p.id,target);
      if (existing) clock.performed(existing,beat);
      else if (loop.notes.length>=S.maxLoopNotes) {
        stopRecording();
        notify('Партия заполнена · 1024 ноты');
      }
      return;
    }
    // The transport reads the same score on its next scheduling pass.
    // No resync between finger taps, so simultaneous notes sound together.
    clock.performed(note,beat);
    dirty=true;
    $('dirty').hidden=false;
    if (!inTake) remember(before);
    inTake=true;
    saveWork();
    roll.update(score,true,keys.layout);
    invalidate();
  }
  function stopRecording() {
    if (!recording) return;
    const refresh=clock.media?.track.studio&&!clock.studio;
    recording=inTake=false;
    document.body.classList.remove('recording');
    roll.update(score,false,keys.layout);
    // Every way of finishing a take (including Escape and closing the
    // grid) should include the new notes in the next rendered backing.
    if(refresh){clock.pause();clock.play();}
  }
  function toggleRecord() {
    if (recording) return stopRecording();
    if (roll.entering) roll.stepMode(false);
    if (document.body.classList.contains('focused')) toggleFocus();
    closeEditor();
    closeKey();
    closeLights();
    $('hint').hidden=true;
    if (pin()) saveWork();
    if (score.loop?.muted) edit(()=>score.loop.muted=false);
    recording=true;
    document.body.classList.add('recording');
    roll.expand(true);
    roll.update(score,true,keys.layout);
    if (!clock.playing) clock.play();
    if(clock.pending&&preview)notify('Уже можно играть. Готовлю аккомпанемент…');
    invalidate();
  }
  function showRoll(open) {
    if (!open) {
      stopRecording();
      if (clock.metronome) metronome(false);
    }
    else closeEditor();
    roll.expand(open);
    invalidate();
  }
  function metronome(on) {
    if (on) {
      if (document.body.classList.contains('focused')) toggleFocus();
      if (!roll.open) showRoll(true);
    }
    clock.setMetronome(on);
    $('metro').setAttribute('aria-pressed',String(on));
    $('metro').classList.remove('beat');
    $('metro').title=(on?'Отключить':'Включить')+' метроном (B)';
    if (on && !clock.playing) notify('Метроном зазвучит во время игры или записи');
    invalidate();
  }
  function range(id,value,unit='') {
    const el=$(id);
    el.value=value;
    el.setAttribute('aria-valuetext',value+unit);
    el.style.setProperty('--progress',((value-el.min)/(el.max-el.min)*100)+'%');
  }
  function updateVolume(v) {
    volume=v;
    if (v>0) previousVolume=v;
    range('volume',v,'%');
    label($('mute'),v?'Выключить звук':'Включить звук',(v?'Выключить звук':'Включить звук')+' (M)');
    $('mute').innerHTML=icon(v?'speaker':'mute',22);
    $('echo-volume').innerHTML=icon(v?'speaker':'mute',20);
    label($('echo-volume'),$('mute').getAttribute('aria-label'),$('mute').title);
    audio.volume(v/100);
    clock.setVolume(v/100);
    preview?.setVolume(v/100);
    write('volume',v);
    if (echo.active) paintEcho();
  }
  function updateNames() {
    $('names').setAttribute('aria-pressed',sky.names);
    $('names').title=sky.names?'Скрыть названия':'Показать названия';
    $('names').innerHTML=icon(sky.names?'eye':'hidden',21);
    invalidate();
  }

  const undo=[], redo=[];
  const snapshot=()=>JSON.stringify({score,dirty,origin,index,...(listening()?{slot:radio.index}:{})});
  function historyState() {
    $('undo').disabled=!undo.length;
    $('redo').disabled=!redo.length;
  }
  function remember(before) {
    if (!before || before===snapshot()) return;
    if (undo.at(-1)!==before) undo.push(before);
    if (undo.length>90) undo.shift();
    redo.length=0;
    historyState();
  }
  function restore(from,to) {
    if (!from.length) return;
    stopRecording();
    to.push(snapshot());
    const state=JSON.parse(from.pop());
    const reset=state.index!==index||state.origin!==origin||state.score.name!==score.name;
    ({score,index,dirty,origin}=state);
    if (listening()) {
      if (JSON.stringify(radio.items[state.slot]?.score)===JSON.stringify(score)) radio.pick(state.slot);
      else origin='studio';
    }
    if (reset || !selected()) closeEditor();
    update(reset);
  }
  function update(reset=false,advanced=false,resume=!!(preview&&clock.media)) {
    $('counter').textContent=origin==='preset'?'Система '+pad(index+1)+' / '+pad(S.presets.length):
      {saved:'Моя система',generated:'Случайная система',file:'Из файла',studio:'Моя версия',radio:radio.name}[origin];
    $('dirty').hidden=!dirty;
    $('title').textContent=score.name;
    $('title').title=score.name;
    $('bpm-value').innerHTML=score.bpm+' <small>BPM</small>';
    $('space-value').textContent=score.space+'%';
    range('bpm',score.bpm,' ударов в минуту');
    range('space',score.space,'%');
    $('key-value').textContent=tonality(score);
    $('add').disabled=score.planets.length>=S.names.length;
    $('add').title=$('add').disabled?'В одной системе до восьми планет':'Добавить планету';
    updateKey();
    historyState();
    sky.load(score);
    audio.prepare(!listening()||clock.prepared.off&&!clock.prefer&&!OrbitaPlayer.apple?score:null);
    if (!advanced) clock.sync(score,reset);
    schedule();
    if(!advanced&&resume&&!clock.pending&&!clock.playing)clock.play();
    if (reset) sky.clear();
    keys.update(score);
    keys.select(sky.selected);
    roll.update(score,recording,keys.layout);
    if (reset) {
      if (clock.metronome) metronome(false);
      if (roll.zoomed) roll.zoom(false);
      roll.expand(!listening()&&!!score.loop?.notes.length);
    }
    if (selected()) updateEditor();
    comet.track(listening()?radio.current:null);
    camera.track(listening()?radio.current:null,advanced);
    player.refresh();
    saveWork();
    air.update();
    saveRadio();
    invalidate();
  }
  function edit(fn) {
    inTake=false;
    const before=snapshot();
    fn();
    if (snapshot()===before) return;
    const resume=!!(preview&&clock.media);
    pin();
    dirty=true;
    remember(before);
    update(false,false,resume);
  }
  function openScore(s,from,idx=index,modified=false) {
    stopRecording();
    const resume=!!(preview&&clock.media);
    const before=snapshot();
    if (listening()) radio.position=clock.beat;
    clock.sequence(null);
    closeEditor();
    closeKey();
    closeLights();
    if (dialog.open) dialog.close();
    score=S.clone(s);
    index=idx;
    dirty=modified;
    origin=from;
    remember(before);
    update(true,false,resume);
  }
  function stepSystem(direction) {
    if (listening()) return player.skip(direction);
    const idx=origin==='preset'?S.mod(index+direction,S.presets.length):(direction>0?0:S.presets.length-1);
    openScore(S.presets[idx],'preset',idx);
  }

  // Group all pointer movement on a slider or orbit into one undo operation.
  function slider(id,change) {
    let before=null,resume=false;
    $(id).addEventListener('input',e=>{
      inTake=false;
      if(before==null)resume=!!(preview&&clock.media);
      before??=snapshot();
      pin();
      const value=Number(e.target.value);
      change(value);
      dirty=true;
      range(id,value,id==='bpm'?' ударов в минуту':'%');
      $('dirty').hidden=false;
      if (id==='space') audio.space(value/100);
      else clock.sync(score);
      if (id==='gain') sky.load(score);
    });
    $(id).addEventListener('change',()=>{
      remember(before);
      before=null;
      update(false,false,resume);
      resume=false;
      if (id==='gain'&&!clock.playing&&!clock.pending) audition(selected());
    });
  }
  let dragStart,resumeDrag=false;
  function dragPlanet(id,turn,done) {
    const p=planet(id);
    if (!p) return;
    if (done) {
      remember(dragStart);
      dragStart=null;
      update(false,false,resumeDrag);
      resumeDrag=false;
      if (!clock.playing&&!clock.pending) audition(p);
      return;
    }
    if(dragStart==null)resumeDrag=!!(preview&&clock.media);
    dragStart??=snapshot();
    pin();
    p.offset=S.mod(Math.round((turn*p.period-clock.beat)*8)/8,p.period);
    dirty=true;
    clock.sync(score);
    invalidate();
  }
  function changeHit(id,step) {
    const p=planet(id);
    if (!p || step>=p.period) return;
    const wasOn=p.hits.includes(step);
    edit(()=>S.toggle(p,step));
    if (!wasOn) audition(p);
    if (!selected()) notify(p.name+' · '+(wasOn?'Нота убрана':'Нота добавлена'));
  }
  function addPlanet() {
    stopRecording();
    const id=S.names.findIndex((_,i)=>!planet(i));
    if (id===-1) return;
    const p=S.createPlanet(id);
    edit(()=>score.planets.push(p));
    choosePlanet(id);
  }
  let editorFromKey=false;
  function closeEditor(returnFocus=false) {
    if (returnFocus) {
      const target=editorFromKey?keys.keys.get(sky.selected):sky.buttons.get(sky.selected);
      target?.focus({preventScroll:true});
    }
    editorFromKey=false;
    sky.selected=null;
    keys.select(null);
    $('editor').hidden=true;
    invalidate();
  }
  function choosePlanet(id,fromKey=false) {
    const p=planet(id);
    if (!p) return;
    if (recording || echo.active || document.body.classList.contains('focused')) { perform(p);return; }
    sky.lookAt(id);
    if (roll.zoomed) roll.zoom(false);
    if (sky.selected===id) { closeEditor(fromKey);return; }
    closeKey();
    editorFromKey=fromKey;
    sky.selected=id;
    keys.select(id);
    $('hint').hidden=true;
    const pos=sky.positions?.find(q=>q.p.id===id);
    $('notice').hidden=true;
    const editor=$('editor');
    editor.hidden=false;
    editor.classList.toggle('west',pos?.x>sky.w-390 && sky.w>720);
    editor.scrollTop=0;
    updateEditor();
    if (fromKey || document.activeElement?.matches('.body:focus-visible')) $('voice').focus({preventScroll:true});
    audition(p);
    invalidate();
  }
  function portrait(canvas,id) {
    const c=canvas.getContext('2d');
    c.clearRect(0,0,canvas.width,canvas.height);
    OrbitaMiniatures.icon(c,id,canvas.width/2,canvas.height/2,id===4?31:37);
  }
  function updateEditor() {
    const p=selected();
    if (!p) return;
    $('planet-name').textContent=p.name;
    $('editor').style.setProperty('--planet',PlanetArt.color(p.id));
    portrait($('portrait'),p.id);
    $('silence').innerHTML=icon(p.muted?'mute':'speaker',18);
    label($('silence'),p.muted?'Включить планету':'Заглушить планету');
    $('voice').value=p.voice;
    const kit=p.voice===15;
    $('pitch-label').textContent=kit?'Барабан':'Нота';
    $('pitch').replaceChildren(...(kit?S.drumNames.map((name,i)=>option(S.drums[i],name)):
      Array.from({length:22},(_,i)=>option(i-7,S.pitch(score,i-7)))));
    $('pitch').value=kit?S.sounding(score,p):p.degree;
    $('pitch-down').disabled=$('pitch').selectedIndex===0;
    $('pitch-up').disabled=$('pitch').selectedIndex===$('pitch').length-1;
    $('pitch-down').setAttribute('aria-label',kit?'Предыдущий барабан':'Нота ниже');
    $('pitch-up').setAttribute('aria-label',kit?'Следующий барабан':'Нота выше');
    range('gain',p.volume,'%');
    $('period').value=p.period;
    const steps=$('steps');
    if (steps.children.length!==p.period) {
      steps.replaceChildren();
      for (let j=0;j<p.period;j++) {
        const el=document.createElement('button');
        el.textContent=j+1;
        el.setAttribute('aria-label','Доля '+(j+1));
        el.addEventListener('click',()=>changeHit(sky.selected,j));
        steps.append(el);
      }
    }
    const columns={4:4,6:6,8:8,12:6,16:8,20:5,24:6,32:8};
    steps.style.gridTemplateColumns='repeat('+columns[p.period]+',1fr)';
    [...steps.children].forEach((el,j)=>{
      el.setAttribute('aria-pressed',p.hits.includes(j));
      el.classList.remove('now');
    });
    lastStep=-1;
    $('remove').disabled=score.planets.length===1;
    $('listen').disabled=p.volume===0;
    invalidate();
  }
  function updateKey() {
    for (const [id,value] of [['roots',score.key],['scales',score.scale]]) {
      [...$(id).children].forEach((b,i)=>b.setAttribute('aria-pressed',i===value));
    }
  }
  function closeKey() {
    $('key-panel').hidden=true;
    $('key').setAttribute('aria-expanded','false');
  }
  function toggleFocus(fromLink=false) {
    stopRecording();
    if (clock.metronome) metronome(false);
    if (roll.zoomed) roll.zoom(false);
    const focused=document.body.classList.toggle('focused');
    closeEditor();
    closeKey();
    closeLights();
    $('hint').hidden=true;
    $('compact').hidden=!focused;
    flight.refresh();
    if(fromLink!==true)(focused?$('exit-focus'):$('focus')).focus({preventScroll:true});
    invalidate();
  }

  function show(title,html,keepTake=false) {
    if(keepTake)comet.hide();else comet.stop();
    sounds.finish();
    if(!keepTake)stopRecording();
    closeKey();
    closeLights();
    $('notice').hidden=true;
    $('dialog-title').textContent=title;
    modalBody.innerHTML=html;
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop=0;
  }
  function showHelp() {
    show('Как играть',`
      <div class="instructions">
        <p><strong>Смените сцену.</strong> Во время прослушивания сцены сменяют друг друга в такт музыке. Нажмите C, чтобы изменить частоту или отключить автосмену. Клавиша X меняет вид сразу. Перемещайте камеру мышью или пальцем, меняйте масштаб колесом или щипком. Коснитесь неба, чтобы сыграть ноту. В крупном плане клавиши 1–8 играют, а [ и ] меняют планету без звука.</p>
        <p><strong>Послушайте «Ночную линию».</strong> Пробел запускает очередь. Нажмите Q, чтобы выбрать пьесу или поменять порядок. Перематывайте музыку по рисунку нот под названием.</p>
        <p><strong>Включите радио.</strong> Нажмите Y и выберите стиль. Радио сочиняет музыку на вашем устройстве. Сердце или N сохраняет пьесу в избранном. Минус или Shift + N сразу включает следующую и просит реже играть похожую музыку. Стрелка вправо пропускает пьесу без оценки.</p>
        <p><strong>Продолжите тему.</strong> В радио нажмите «Ещё похожие» рядом с любой пьесой. Новые мелодии унаследуют часть её ритма, настроение и тембры. В настройках радио можно перенести оценки и историю в файл.</p>
        <p><strong>Послушайте «Классику».</strong> В ней восемь пьес. Ранние версии остались в «Эскизах». «Архив» объединяет «До рассвета» и «Синие окна».</p>
        <p><strong>Поймайте комету.</strong> Коснитесь её или нажмите «Поймать». В ответ прозвучит короткая мелодия в тон музыке. Клавиша W зовёт комету, повторное нажатие ловит её. Кометы можно отключить в меню «Сцены».</p>
        <p><strong>Сохраните кадр.</strong> Нажмите U или выберите «Снимок» в меню «Сцены». Пока звучит музыка, можно выбрать формат кадра и скачать PNG без надписей.</p>
        <p><strong>Рассмотрите обложку.</strong> Откройте очередь и нажмите на рисунок рядом с названием или клавишу C. Стрелки переключают пьесы. Кнопка PNG сохранит рисунок.</p>
        <p><strong>Играйте вместе.</strong> Нажимайте клавиши во время прослушивания. При записи или изменении нот переход к следующей пьесе отключится. Вернитесь к прослушиванию через «Очередь».</p>
        <p><strong>Сыграйте на клавиатуре.</strong> Нажмите цифру под нужной планетой или коснитесь её неподвижной клавиши. Можно нажать несколько сразу. Для настройки удерживайте Shift и нажмите цифру.</p>
        <p><strong>Смените инструменты.</strong> Нажмите I, выберите планету цифрой и послушайте разные тембры с помощью стрелок. Попробуйте готовый состав. «Оригинал» вернёт исходное звучание для сравнения. Чтобы сохранить правки, нажмите «Применить».</p>
        <p><strong>Попробуйте «Эхо».</strong> Откройте «Клавиши» и запустите «Эхо». Повторяйте ноты в своём темпе. «На слух» скроет подсветку, а «В партию» добавит фразу к вашей записи.</p>
        <p><strong>Запишите партию.</strong> Нажмите «Запись» и играйте. По умолчанию фраза повторяется каждые восемь долей. «Стоп» завершает запись, пока музыка продолжает звучать. Ноты можно добавлять и убирать в сетке.</p>
        <p><strong>Сочиняйте без спешки.</strong> Нажмите P и сыграйте на клавишах. Когда отпустите все клавиши аккорда, курсор перейдёт к следующей ячейке. Стрелка вправо пропускает шаг. Пробел включит музыку.</p>
        <p><strong>Переместите ноту.</strong> Потяните её по сетке или выберите стрелками и сдвиньте с Shift. Enter добавляет или убирает ноту. Клавиши [ и ] меняют силу выбранной ноты. В крупной сетке Page Up и Page Down листают фрагменты.</p>
        <p><strong>Настройте одну ноту.</strong> Нажмите Z и выберите ноту на сетке. Внизу задайте высоту, длину в долях и силу. У ударных можно выбрать звук. Потяните за точку под нотой, чтобы изменить длину. Второе нажатие на ноту удалит её.</p>
        <p><strong>Используйте клавиатуру.</strong> Запятая и точка выбирают соседние ноты. Удерживайте Alt и меняйте высоту стрелками вверх и вниз, а длину — влево и вправо. Ctrl или ⌘ и D ставят копию на следующий свободный шаг.</p>
        <p><strong>Сыграйте с орбитами.</strong> Каждая планета играет одну ноту при встрече со светлой точкой. «Соло» оставит только вашу партию.</p>
        <p><strong>Смените ракурс.</strong> Нажмите O, чтобы увидеть орбиты сверху. В меню со звёздами можно включить туманность. Её цвет зависит от тональности музыки. Открытка и видео сохранят выбранный вид.</p>
        <p><strong>Придумайте ритм.</strong> Нажмите на орбиту, чтобы поставить ноту, и на точку, чтобы её убрать. Перетащите планету вдоль орбиты, чтобы сместить партию во времени.</p>
        <p><strong>Выберите планету.</strong> Меняйте инструмент, высоту ноты и число долей за оборот. Кнопки с цифрами в настройках включают и выключают ноты.</p>
        <p><strong>Сохраните находку.</strong> Коллекция хранится в этом браузере. Через «Экспорт» можно скачать звук, дорожки MIDI или файл системы.</p>
        <p><strong>Подарите музыку.</strong> Создайте открытку с посланием. Её можно слушать отдельно или открыть в «Коллекции», чтобы изменить мелодию.</p>
      </div>
      <div class="shortcuts">
        <div>Играть или приостановить <kbd>Пробел</kbd></div>
        <div>Открыть или закрыть очередь <kbd>Q</kbd></div>
        <div>Позвать или поймать комету <kbd>W</kbd></div>
        <div>Сыграть отдельную ноту <kbd>1 – 8</kbd></div>
        <div>Настроить планету <kbd>Shift + 1 – 8</kbd></div>
        <div>Инструменты <kbd>I</kbd></div>
        <div>Сыграть в «Эхо» <kbd>E</kbd></div>
        <div>Начать и закончить запись <kbd>T</kbd></div>
        <div>Метроном для репетиции <kbd>B</kbd></div>
        <div>Открыть редактор партии <kbd>L</kbd></div>
        <div>Увеличить сетку <kbd>Z</kbd></div>
        <div>Вводить аккорды по шагам <kbd>P</kbd></div>
        <div>Переключить систему <kbd>← →</kbd></div>
        <div>Сдвинуть выбранную планету <kbd>Shift + ← →</kbd></div>
        <div>Случайная система <kbd>R</kbd></div>
        <div>Кинозал / скрыть интерфейс <kbd>V</kbd></div>
        <div>Вид сверху <kbd>O</kbd></div>
        <div>Включить или выключить звук <kbd>M</kbd></div>
        <div>Отменить правку <kbd>⌘ / Ctrl + Z</kbd></div>
      </div>
      <button id="got-it" class="primary">К орбитам</button>`);
    on('got-it',()=>dialog.close());
  }
  function showKeyboard() {
    show('Клавиши',`
      <p>Сыграйте на клавиатуре или коснитесь клавиши на экране. Удерживайте Shift для настройки планеты.</p>
      <div class="choices three" id="layouts">
        <button aria-label="Цифры 1–8">12345678</button><button aria-label="Латиница ASDFGHJK">ASDFGHJK</button><button aria-label="Кириллица ФЫВАПРОЛ">ФЫВАПРОЛ</button>
      </div>
      <div id="mapped"></div>
      <p class="caption">Цифры 1–8 и правый цифровой блок работают при любой раскладке. Буквы привязаны к положению клавиш.</p>
      <div class="key-actions">
        <button id="start-echo" class="with-icon action" title="Послушать фразу и повторить её (E)">${icon('ear',19)}Сыграть в «Эхо»</button>
        <button id="ready" class="primary">К инструменту</button>
      </div>`);
    const render=()=>{
      const list=$('mapped');
      list.replaceChildren();
      [...$('layouts').children].forEach((btn,i)=>btn.setAttribute('aria-pressed',String(i===keys.layout)));
      score.planets.forEach((p,i)=>{
        const row=document.createElement('div');
        row.innerHTML='<button><kbd></kbd><canvas width="104" height="72" aria-hidden="true"></canvas><b></b><small></small></button><button class="square">'+icon('tune',18)+'</button>';
        const name=OrbitaKeys.layouts[keys.layout][i];
        row.querySelector('kbd').textContent=name;
        OrbitaMiniatures.icon(row.querySelector('canvas').getContext('2d'),p.id,52,36,p.id===4?24:29);
        row.querySelector('b').textContent=p.name;
        row.querySelector('small').textContent=S.noteLabel(score,p)+' · '+S.voices[p.voice];
        row.firstChild.onclick=()=>perform(p);
        label(row.lastChild,'Настроить · '+p.name);
        row.lastChild.onclick=()=>{dialog.close();closeEditor();choosePlanet(p.id,true);};
        list.append(row);
      });
    };
    [...$('layouts').children].forEach((b,i)=>b.onclick=()=>{
      keys.layout=i;
      write('keyboard',i);
      keys.update(score);
      keys.select(sky.selected);
      roll.update(score,recording,keys.layout);
      updateFocusLabel();
      render();
    });
    render();
    on('ready',()=>dialog.close());
    on('start-echo',startEcho);
  }

  function startEcho() {
    if (document.body.classList.contains('focused')) toggleFocus();
    if (!echo.start(score)) {
      if (dialog.open) dialog.close();
      notify('Для «Эха» включите звук хотя бы у двух планет.');
    }
  }
  function switchEcho(open) {
    document.body.classList.toggle('echoing',open);
    for (const id of ['echo-nav','echo-copy','echo-desk']) $(id).hidden=!open;
    if (!open) keys.select(null);
    sky.clear();
    invalidate();
  }
  function paintEcho() {
    const listening=echo.playing||echo.phase==='prepare';
    const hold=echo.phase==='hold';
    const last=echo.round===OrbitaEcho.rounds;
    const next=echo.steps[echo.index];
    const indexOf=id=>score.planets.findIndex(p=>p.id===id);
    const keyOf=id=>OrbitaKeys.layouts[keys.layout][indexOf(id)];
    $('echo-round').textContent='Эхо · '+echo.round+' из '+OrbitaEcho.rounds;
    $('echo-state').textContent=echo.done?(last?'Все пять сыграны':'Получилось'):(hold?'Пауза':listening?'Слушайте':'Теперь вы');
    let tip=listening?'Запомните порядок нот':hold?'Нажмите «Повторить», когда будете готовы':
      echo.done?'Добавьте фразу в партию или '+(last?'начните новую игру':'продолжайте'):
        echo.miss?'Попробуйте эту ноту ещё раз':'Повторите в своём темпе';
    if (echo.help && next) tip='Клавиша '+keyOf(next.id)+' · '+planet(next.id).name;
    if (!volume) tip='Звук выключен · Нажмите M или значок динамика';
    if ($('echo-tip').textContent!==tip) $('echo-tip').textContent=tip;
    keys.select(echo.help?next?.id:null);
    $('ear').setAttribute('aria-pressed',String(echo.ear));
    $('echo-hint').hidden=echo.done;
    $('echo-hint').disabled=listening||hold||echo.help;
    $('echo-replay').disabled=echo.phase==='prepare';
    $('echo-take').hidden=$('echo-next').hidden=!echo.done;
    $('echo-next').innerHTML=(last?'Ещё раз':'Дальше')+icon('right',17);
    $('echo-memory').replaceChildren(...echo.steps.map(({id},i)=>{
      const el=document.createElement('span');
      const past=i<echo.index;
      el.classList.toggle('correct',past);
      el.classList.toggle('wrong',echo.miss && i===echo.index);
      el.classList.toggle('current',!listening && !hold && i===echo.index);
      if (past && (!listening || !echo.ear)) {
        el.textContent=keyOf(id);
        el.style.setProperty('--tone',PlanetArt.color(id));
      } else if (past) el.textContent='♪';
      return el;
    }));
  }
  on('ear',()=>{
    echo.ear=!echo.ear;
    if (echo.done) paintEcho();
    else { sky.clear();echo.replay(); }
  });
  on('echo-replay',()=>{sky.clear();echo.replay();});
  on('echo-next',()=>{sky.clear();echo.next();});
  on('echo-hint',()=>{ echo.help=true;paintEcho(); });
  on('echo-leave',()=>echo.stop());
  on('echo-volume',()=>$('mute').click());
  on('echo-take',()=>{
    const loop=OrbitaEcho.merge(score,echo.steps);
    if (!loop) return notify('Для фразы мало места. Освободите ноты в партии и попробуйте ещё раз.');
    echo.stop(false);
    edit(()=>score.loop=loop);
    showRoll(true);
    clock.sync(score,true);
    clock.play();
    notify('Фраза из «Эха» в партии · Изменение можно отменить');
  });
  function showSave() {
    const target=score, copy=S.clone(score);
    show('Сохранить систему',`
      <form id="save-form">
        <label for="save-name">Название</label>
        <input id="save-name" required type="text" maxlength="36" autocomplete="off" spellcheck="false">
        <p id="save-message">Музыка и настройки останутся в коллекции этого браузера.</p>
        <button id="commit" class="primary">Сохранить</button>
      </form>`);
    const field=$('save-name');
    field.value=score.name;
    field.select();
    const cleanName=()=>field.value.replace(/[\x00-\x1f]/g,' ').trim();
    const duplicate=()=>library().findIndex(s=>s.name===cleanName());
    const check=()=>{
      const repeat=duplicate()!==-1;
      $('save-message').textContent=repeat?'Система с таким названием уже есть. Измените название, чтобы создать копию.':'Музыка и настройки останутся в коллекции этого браузера.';
      $('commit').textContent=repeat?'Заменить систему':'Сохранить';
      $('commit').disabled=!cleanName();
    };
    field.addEventListener('input',check);
    check();
    $('save-form').onsubmit=e=>{
      e.preventDefault();
      if (!cleanName()) return;
      const item=S.validate({...copy,name:cleanName()});
      const all=library().filter(s=>s.name!==item.name);
      if (!write('library',[item,...all])) {
        $('save-message').textContent='Браузер не смог сохранить систему. Скачайте её через «Экспорт» в формате JSON.';
        $('save-message').classList.add('error');
        return;
      }
      if (target===score&&!listening()) {
        score.name=item.name;
        origin='saved';
        dirty=false;
        update();
      }
      dialog.close();
      notify('Система сохранена в коллекции');
    };
  }
  function showLibrary(tab=library().length?true:'classic') {
    const saved=library();
    const mine=tab===true, classic=tab==='classic';
    const items=mine?saved:classic?OrbitaRadio.classics.map(t=>t.score):S.presets;
    show('Коллекция',`
      <div class="choices" id="library-tabs">
        <button id="arrangements" aria-pressed="${classic}">Классика</button>
        <button id="originals" aria-pressed="${!mine&&!classic}">Эскизы</button>
        <button id="mine" aria-pressed="${mine}">Мои системы · ${saved.length}</button>
      </div>
      <div class="collection" id="list"></div>
      <button id="import" class="action">${icon('upload',18)}Открыть систему или открытку</button>
      <p class="error" id="import-error" hidden></p>`);
    on('arrangements',()=>showLibrary('classic'));
    on('originals',()=>showLibrary(false));
    on('mine',()=>showLibrary(true));
    if (!items.length) $('list').innerHTML='<p>Ваша коллекция пока пуста. Настройте планеты и нажмите «Сохранить».</p>';
    for (const [i,s] of items.entries()) {
      const row=document.createElement('div');
      row.className='entry';
      row.classList.toggle('current',classic?listening()&&radio.current.id===OrbitaRadio.classics[i].id:
        mine?origin==='saved'&&score.name===s.name:origin==='preset'&&index===i);
      row.innerHTML='<button><canvas aria-hidden="true" width="140" height="96"></canvas><span class="info"><b></b><small></small></span>'+icon('right',15)+'</button>';
      row.querySelector('b').textContent=s.name;
      row.querySelector('small').textContent=tonality(s)+'  ·  '+s.bpm+' BPM';
      const art=row.querySelector('canvas');
      if(classic){
        art.width=art.height=120;
        art.className='sleeve';
        const track=OrbitaRadio.classics[i];
        row.querySelector('small').textContent=duration(Math.round(OrbitaRadio.duration(track))).replace(/^0/,'')+'  ·  '+tonality(s)+'  ·  '+s.bpm+' BPM';
        OrbitaCovers.draw(art,s);
        row.firstChild.onclick=()=>{
          dialog.close();
          radio.load('classic');
          listen(i,true);
        };
      } else {
        portrait(art,s.planets[(i+2)%s.planets.length].id);
        row.firstChild.onclick=()=>openScore(s,mine?'saved':'preset',mine?index:i);
      }
      if (mine) {
        const remove=document.createElement('button');
        remove.className='square';
        label(remove,'Удалить «'+s.name+'»');
        remove.innerHTML=icon('trash',17);
        remove.onclick=()=>{
          show('Удалить систему?',`
            <p id="delete-copy"></p>
            <button id="delete" class="primary">Удалить из коллекции</button>
            <button id="cancel" class="action">Отмена</button>`);
          $('delete-copy').textContent='Сохранённая копия «'+s.name+'» исчезнет из этого браузера.';
          on('cancel',()=>showLibrary(true));
          on('delete',()=>{
            const remaining=library().filter(item=>JSON.stringify(item)!==JSON.stringify(s));
            if (write('library',remaining)) {
              if (origin==='saved'&&score.name===s.name) { dirty=true;update(); }
              showLibrary(true);
            } else $('delete-copy').textContent='Браузер не разрешил изменить коллекцию.';
          });
        };
        row.append(remove);
      }
      $('list').append(row);
    }
    on('import',()=>$('open-file').click());
  }
  $('open-file').onchange=async e=>{
    const f=e.target.files[0];
    e.target.value='';
    if (!f) return;
    try {
      if (f.size>12*1024*1024) throw new RangeError();
      const item=S.parseFile(await f.text());
      if (dialog.open && $('import-error')) openScore(item,'file');
    } catch {
      const warning=$('import-error');
      if (!warning) return;
      warning.innerText='Не удалось открыть систему. Выберите JSON или HTML-открытку, созданные в «Орбите».';
      warning.hidden=false;
    }
  };

  function showExport() {
    OrbitaExport({score,mode:sky.mode,view:sky.snapshot(),audio,dialog,modalBody,show,notify,reserve:()=>clock.reserve()});
  }

  on('help',showHelp);
  on('keyboard',showKeyboard);
  on('record',toggleRecord);
  on('metro',()=>metronome(!clock.metronome));
  on('loop-open',()=>showRoll(!roll.open));
  on('loop-close',()=>showRoll(false));
  function zoomRoll() {
    if (document.body.classList.contains('focused')) toggleFocus();
    closeEditor();
    closeLights();
    closeKey();
    showRoll(true);
    roll.zoom(!roll.zoomed);
    invalidate();
  }
  on('roll-zoom',zoomRoll);
  function stepMode() {
    if (roll.entering) return roll.stepMode(false);
    if (!roll.zoomed) zoomRoll();
    if (clock.playing||clock.pending) clock.pause();
    stopRecording();
    roll.stepMode(true);
    $('piano-roll').focus({preventScroll:true});
    notify('Сыграйте ноту или аккорд · → пропускает шаг');
  }
  on('step-mode',stepMode);
  on('lights',()=>{
    if (!$('lights-panel').hidden) return closeLights();
    closeEditor();
    closeKey();
    $('lights').setAttribute('aria-expanded','true');
    $('lights-panel').hidden=false;
    $('lights-panel').querySelector('[aria-pressed="true"]').focus({preventScroll:true});
  });
  for (const b of effects) b.onclick=()=>{
    setLights(b.dataset.effect);
    write('lights',sky.mode);
    closeLights();
    $('lights').focus({preventScroll:true});
  };
  on('library',()=>showLibrary());
  on('save',showSave);
  on('export',showExport);
  on('dismiss',()=>dialog.close());
  dialog.addEventListener('click',e=>{
    if (e.target!==dialog) return;
    const r=dialog.getBoundingClientRect();
    if (e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom) dialog.close();
  });
  on('prev',()=>stepSystem(-1));
  on('next',()=>stepSystem(1));
  on('shuffle',()=>openScore(S.generate(),'generated'));
  on('add',addPlanet);
  on('instruments',openSounds);
  on('voice-browser',openSounds);
  on('undo',()=>restore(undo,redo));
  on('redo',()=>restore(redo,undo));
  on('names',()=>{
    sky.names=!sky.names;
    write('names',sky.names);
    updateNames();
  });
  on('focus',toggleFocus);
  on('exit-focus',toggleFocus);
  on('compact-play',play);
  on('play',play);
  on('reset',()=>{
    stopRecording();
    if(clock.media){
      if(listening())return seek(0);
      clock.seek(0);
      sky.clear();
      player.tick(true);
      return invalidate();
    }
    clock.sync(score,true);schedule();sky.clear();player.tick(true);player.position();invalidate();
  });
  on('mute',()=>updateVolume(volume?0:previousVolume));
  $('volume').oninput=e=>updateVolume(Number(e.target.value));
  slider('bpm',v=>{ score.bpm=v; $('bpm-value').innerHTML=v+' <small>BPM</small>'; });
  slider('space',v=>{ score.space=v; $('space-value').textContent=v+'%'; });
  slider('gain',v=>{ if (selected()) selected().volume=v; });

  for (const [id,names,prop] of [['roots',S.notes,'key'],['scales',S.scales.map(s=>s.name),'scale']]) {
    names.forEach((text,i)=>{
      const b=document.createElement('button');
      b.textContent=text;
      b.onclick=()=>{
        edit(()=>score[prop]=i);
        if (!clock.playing) audition(score.planets.find(p=>p.degree===(prop==='key'?0:2))||score.planets[0]);
      };
      $(id).append(b);
    });
  }
  on('key',()=>{
    if (!$('key-panel').hidden) return closeKey();
    closeEditor();
    $('key-panel').hidden=false;
    $('key').setAttribute('aria-expanded','true');
    $('roots').children[score.key].focus({preventScroll:true});
  });
  document.addEventListener('pointerdown',e=>{
    if (!e.target.closest('#key-panel,#key')) closeKey();
    if (!e.target.closest('#lights-panel,#lights')) closeLights();
  });
  $('voice').append(...S.voices.map((text,i)=>option(i,text)));
  $('period').append(...S.periods.map(n=>option(n,beats(n))));
  function adjust(key,value) {
    const p=selected();
    if (!p) return;
    edit(()=>p[key]=value);
    audition(p);
  }
  $('voice').onchange=e=>adjust('voice',Number(e.target.value));
  function changePitch(delta) {
    const pitch=$('pitch');
    const next=pitch.options[pitch.selectedIndex+delta];
    if (next) adjust(selected().voice===15?'drum':'degree',Number(next.value));
  }
  $('pitch').onchange=()=>changePitch(0);
  on('pitch-up',()=>changePitch(1));
  on('pitch-down',()=>changePitch(-1));
  $('period').onchange=e=>edit(()=>S.setPeriod(selected(),Number(e.target.value),clock.beat));
  on('silence',()=>{
    const p=selected();
    edit(()=>p.muted=!p.muted);
    if (!clock.playing&&!p.muted) audition(p);
  });
  on('listen',()=>audition(selected(),true));
  on('remove',()=>{
    const id=sky.selected;
    if (score.planets.length<2) return;
    closeEditor();
    edit(()=>{
      score.planets=score.planets.filter(p=>p.id!==id);
      if (score.loop) {
        score.loop.notes=score.loop.notes.filter(n=>n.id!==id);
        if (!score.loop.notes.length) score.loop.solo=false;
      }
    });
    notify('Планета удалена. Можно отменить действие.');
  });
  on('close-editor',()=>closeEditor(true));

  // Keyboard activation of a tabbed button remains native. A mouse click must
  // not steal the transport shortcut, even when :focus-visible changes on Space.
  let tabbed=false;
  document.addEventListener('pointerdown',()=>tabbed=false,true);
  document.addEventListener('keydown',e=>{
    if (e.code==='Tab') tabbed=true;
    if (dialog.open) {
      if (camera.shown) { camera.keyboard(e,tabbed);return; }
      if (sounds.active) {sounds.keyboard(e,tabbed);return;}
      if (air.shown) {air.keyboard(e,tabbed);return;}
      if (player.shown && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !e.isComposing && !e.target.matches('input[type=text],select')) {
        if (e.code==='KeyQ') {e.preventDefault();dialog.close();return;}
        if (e.code==='KeyY') {e.preventDefault();air.open();return;}
        if (e.code==='KeyC') {e.preventDefault();player.toggleArt();return;}
        if (e.code==='Space' && !e.target.matches('input[type=checkbox]') && !(tabbed&&e.target.matches('button,a'))) {
          e.preventDefault();$('q-play').click();return;
        }
        if (!e.target.matches('input')&&['ArrowLeft','ArrowRight'].includes(e.code)) {
          e.preventDefault();
          player.skip(e.code==='ArrowRight'?1:-1);
          return;
        }
      }
      if ($('mapped') && !keys.handle(e) && e.code==='KeyE' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) startEcho();
      return;
    }
    if (e.altKey || e.isComposing || e.target.matches('input[type=text],textarea')) return;
    const control=e.target.matches('input,select')&&!dialog.contains(e.target);
    if (echo.active) {
      if (e.metaKey || e.ctrlKey || keys.handle(e)) return;
      if (e.code==='Space' || e.code==='Enter') {
        if (tabbed&&e.target.matches('button')) return;
        e.preventDefault();
        if (!e.repeat) $(echo.done?'echo-next':'echo-replay').click();
      } else if (!e.repeat && (e.key==='Escape'||e.code==='KeyE')) echo.stop();
      else if (!e.repeat && e.code==='KeyT' && echo.done) $('echo-take').click();
      else if (!e.repeat && e.code==='KeyM') $('mute').click();
      else if (!e.repeat && e.key==='?') $('echo-hint').click();
      return;
    }
    if (e.metaKey||e.ctrlKey) {
      if (e.code==='KeyZ') {
        e.preventDefault();
        if (e.shiftKey) restore(redo,undo); else restore(undo,redo);
      }
      return;
    }
    if (e.key==='Escape') {
      if (document.body.classList.contains('focused')) toggleFocus();
      else if (!$('lights-panel').hidden) { closeLights();$('lights').focus(); }
      else if (!$('key-panel').hidden) { closeKey();$('key').focus(); }
      else if (selected()) closeEditor(true);
      else if (recording) stopRecording();
      else if (roll.entering) roll.stepMode(false);
      else if (roll.zoomed) zoomRoll();
      else if (roll.open) showRoll(false);
      return;
    }
    if ((e.shiftKey||!tabbed||!e.target.matches('select')) && keys.handle(e)) return;
    if (e.shiftKey && selected() && ['ArrowLeft','ArrowRight'].includes(e.code)) {
      e.preventDefault();
      const p=selected(), direction=e.code==='ArrowRight'?1:-1;
      edit(()=>p.offset=S.mod(p.offset+direction/8,p.period));
      return;
    }
    if (e.code==='Space' && !(tabbed&&e.target.matches('button,select'))) {
      e.preventDefault();
      if (!e.repeat) play();
      return;
    }
    if (e.repeat || (control && tabbed)) return;
    if (camera.keyboard(e,tabbed)) return;
    if (e.code==='KeyW') { e.preventDefault();comet.action();return; }
    if (e.code==='KeyQ') { player.open();return; }
    if (e.code==='KeyY') { air.open();return; }
    if (e.code==='KeyN'&&listening()) { air.vote(e.shiftKey?-1:1);return; }
    if (e.code==='KeyI') { openSounds();return; }
    if (e.code==='KeyO') { $('overhead').click();return; }
    if (e.code==='KeyT') { toggleRecord();return; }
    if (e.code==='KeyP') { stepMode();return; }
    if (e.code==='KeyB') { metronome(!clock.metronome);return; }
    if (e.code==='KeyE') { startEcho();return; }
    if (e.code==='KeyZ') {
      zoomRoll();
      if (roll.zoomed) $('piano-roll').focus({preventScroll:true});
      return;
    }
    if (roll.zoomed && ['PageUp','PageDown'].includes(e.code)) {
      e.preventDefault();
      roll.jump(e.code==='PageUp'?-1:1);
      return;
    }
    if (e.code==='KeyL') {
      if (document.body.classList.contains('focused')) toggleFocus();
      showRoll(!roll.open);return;
    }
    if (e.code==='KeyV'||(e.code==='KeyF'&&!keys.layout)) { toggleFocus();return; }
    if (control) return;
    if (roll.zoomed&&e.code.startsWith('Arrow')) {
      $('piano-roll').focus({preventScroll:true});
      roll.keyboard(e);
      return;
    }
    if (e.code==='ArrowRight') stepSystem(1);
    else if (e.code==='ArrowLeft') stepSystem(-1);
    else if (e.code==='KeyM') $('mute').click();
    else if (e.code==='KeyR') $('shuffle').click();
    else if (e.key==='?') showHelp();
  });
  function soundLink() {
    if (location.hash!=='#sounds') return false;
    try {history.replaceState(history.state,'',location.pathname+location.search);} catch {}
    if (echo.active) echo.stop(false);
    if (!sounds.active) openSounds();
    return true;
  }
  window.addEventListener('hashchange',()=>{
    if (camera.link(false)) return;
    if (soundLink()) return;
    const work=location.hash==='#studio';
    clock.advance();
    if (!work&&!programLink(location.hash)) return;
    if (sounds.active) sounds.discard();
    if (echo.active) echo.stop(false);
    if (dialog.open) dialog.close();
    if (work) {
      if (lastWork) openWork();
      else {clock.pause();openScore(S.presets[0],'preset',0);}
    } else {
      const live=clock.playing||clock.pending;
      listen(radio.index,live);
      if (!live) {radio.paused=false; saveRadio(); autoPlay();}
    }
  });
  window.addEventListener('pagehide',()=>{
    preview?.stop();
    if (echo.active) echo.stop(false);
    if (sounds.active) {sounds.finish();dialog.close();}
    clock.pause();
    saveRadio();
  });
  document.addEventListener('visibilitychange',()=>{
    // Audio continues on the media clock. A hidden scene has no frames
    // to catch up on, even when a track changes while the phone is locked.
    if (document.hidden) {
      preview?.stop();
      if(raf)cancelAnimationFrame(raf);
      raf=0;
      camera.stats?.pause();
      comet.stop();
      echo.suspend();
      saveRadio();
    } else {
      if(clock.media)clock.advance();
      invalidate();
    }
    player.position();
  });
  updateNames();
  updateFocusLabel();
  setLights(read('lights','constellation'));
  setView(read('view'),true);
  camera.init();
  // Link the small moons before the first fly-by queues work on the GPU.
  if (sky.scene==='galaxy' && OrbitaMiniatures.active(sky)) OrbitaMiniatures.warm();
  updateVolume(volume);
  updatePlayer();
  const startAt=radio.position;
  update(true);
  if (listening() && startAt) seek(startAt);
  flight.start(()=>toggleFocus(true));

  // Start only if the browser itself starts the audio context. A blocked
  // context stays ready for Play or Space, never for an unrelated click.
  function autoPlay() {
    if (!listening()||radio.paused||!radio.autoplay||!volume||!OrbitaAudio.supported||OrbitaPlayer.apple||clock.prefer||document.hidden) return;
    try { audio.setup(); } catch { return; }
    const ctx=audio.ctx;
    const stop=()=>{
      ctx.removeEventListener('statechange',ready);
      for (const type of ['pointerdown','keydown','pagehide']) window.removeEventListener(type,stop,true);
    };
    const ready=()=>{
      if (ctx.state!=='running') return;
      stop();
      if (!document.hidden && listening()&&!radio.paused&&!clock.pending&&!clock.playing&&!dialog.open) clock.play();
    };
    for (const type of ['pointerdown','keydown','pagehide']) window.addEventListener(type,stop,true);
    ctx.addEventListener('statechange',ready);
    ready();
    setTimeout(stop,1800);
  }
  if (!soundLink()) autoPlay();
})();
