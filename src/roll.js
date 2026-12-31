/* The small roll is a full score overview. The detailed roll shows one
   editable slice of the same data. The playhead never repaints the grid. */
(function() {
  'use strict';
  const $=id=>document.getElementById(id);
  const S=window.OrbitaScore;
  const plural=new Intl.PluralRules(document.documentElement.lang);
  const noun=n=>({one:'нота',few:'ноты',many:'нот',other:'нот'})[plural.select(n)];
  const full='В партии 1024 ноты. Освободите место для новых.';
  const durations=[0,1/32,1/16,1/8,1/6,1/4,1/3,1/2,2/3,3/4,1,1.25,1.5,1.75,2,2.5,3,3.5,4,5,6,7,8,10,12,16];
  const fractions=new Map([[1/32,'1/32'],[1/16,'1/16'],[1/8,'⅛'],[1/6,'⅙'],[1/4,'¼'],[1/3,'⅓'],[1/2,'½'],[2/3,'⅔'],[3/4,'¾']]);
  const number=new Intl.NumberFormat(document.documentElement.lang,{maximumFractionDigits:5});
  const gateName=g=>g?(fractions.get(g)||number.format(g)):'Авто';
  const stamp=b=>number.format(1+Math.round(b*1000)/1000);
  const option=(value,text)=>new Option(text,String(value));
  function title(id,text,shortcut) {
    $(id).setAttribute('aria-label',text);
    $(id).title=text+(shortcut?' ('+shortcut+')':'');
  }
  class Roll {
    constructor({edit,hit,notify}) {
      Object.assign(this,{edit,hit,notify});
      this.canvas=$('piano-roll');
      this.line=$('head');
      this.cursor={i:0,b:0};
      this.empty=S.createLoop();
      this.position=this.start=0;
      this.zoomed=false;
      this.follow=true;
      this.entering=false;
      this.chord=new Set();
      this.resize=new ResizeObserver(()=>this.paint());
      this.resize.observe(this.canvas);
      this.canvas.addEventListener('keydown',e=>this.keyboard(e));
      this.canvas.addEventListener('focus',()=>{ this.paint();this.describe(); });
      this.canvas.addEventListener('blur',()=>this.paint());
      this.pointers();
      this.noteTools();
      const change=fn=>edit(()=>{
        this.score.loop??=S.createLoop();
        fn(this.score.loop);
      });
      $('loop-length').onchange=e=>change(l=>S.setLoopLength(l,Number(e.target.value)));
      $('grid').onchange=e=>change(l=>l.grid=Number(e.target.value));
      $('loop-clear').onclick=()=>change(l=>{ l.notes=[];l.solo=false;l.muted=false; });
      $('quantize').onclick=()=>change(l=>S.quantizeLoop(l));
      $('solo').onclick=()=>change(l=>{ l.solo=!l.solo; if (l.solo) l.muted=false; });
      $('loop-mute').onclick=()=>change(l=>{ l.muted=!l.muted; if (l.muted) l.solo=false; });
      $('part-prev').onclick=()=>this.jump(-1);
      $('part-next').onclick=()=>this.jump(1);
      $('rest').onclick=()=>this.advance();
      $('follow').onclick=()=>{
        this.follow=!this.follow;
        if (this.follow) this.cursor.b=this.playhead();
        else if (!this.visible(this.cursor.b)) this.cursor.b=this.start;
        this.paint();
      };
    }

    get open() { return !$('looper').hidden; }
    get loop() { return this.score?.loop||this.empty; }
    get step() { return this.loop.grid||.125; }
    get keys() { return OrbitaKeys.layouts[this.layout]; }
    playhead() { return S.mod(this.position,this.loop.length); }
    visible(beat) { return beat>=this.start && beat<this.start+this.span; }
    slice(beat) { return Math.floor(beat/this.span)*this.span; }

    expand(open) {
      if (!open && this.zoomed) this.zoom(false);
      $('looper').hidden=!open;
      $('loop-open').setAttribute('aria-expanded',String(open));
      const name=open?'Свернуть партию':'Редактор партии';
      $('loop-open').title=name+' (L)';
      $('loop-open').setAttribute('aria-label',name);
      document.body.classList.toggle('show-roll',open);
      this.onExpand?.();
      if (open) this.paint();
    }

    zoom(zoomed) {
      this.zoomed=zoomed;
      this.drag=null;
      this.follow=true;
      this.entering=false;
      this.chord.clear();
      document.body.classList.toggle('zoom-roll',zoomed);
      const b=$('roll-zoom');
      b.setAttribute('aria-pressed',String(zoomed));
      const text=zoomed?'Вернуть орбиты':'Увеличить сетку';
      b.title=text+' (Z)';
      b.setAttribute('aria-label',text);
      b.innerHTML=icon(zoomed?'shrink':'expand',17);
      $('fragments').hidden=!zoomed;
      $('expression').hidden=!zoomed;
      this.lastTap=null;
      this.cursor.b=this.step*Math.floor(this.playhead()/this.step);
      this.paint();
    }

    stepMode(on) {
      this.chord.clear();
      this.entering=on;
      if (on) {
        if (this.follow || !this.visible(this.cursor.b)) this.cursor.b=this.playhead();
        this.cursor.b=this.step*Math.floor(this.cursor.b/this.step);
      }
      this.follow=!on;
      this.paint();
    }

    // Chords, including simultaneous touch and computer input, advance only
    // when the final key is released. One edit makes this one undo action.
    enter(p) {
      if (!this.entering || this.drag) return;
      this.chord.add(p.id);
      this.paint();
    }

    commitStep() {
      if (!this.entering || !this.chord.size) return;
      const {b}=this.cursor;
      const ids=[...this.chord].filter(id=>!S.duplicate(this.loop,id,b));
      this.chord.clear();
      if (ids.length+this.loop.notes.length>S.maxLoopNotes) {
        this.paint();
        return this.notify('Не хватает места для всего аккорда. Уберите несколько нот.');
      }
      if (ids.length) this.edit(()=>{
        this.score.loop??=S.createLoop();
        for (const id of ids) S.putNote(this.loop,id,b);
      });
      this.advance();
    }

    advance() {
      if (this.chord.size) return;
      this.cursor.b=S.mod((Math.floor(this.cursor.b/this.step)+1)*this.step,this.loop.length);
      this.describe();
      this.paint();
    }

    jump(direction) {
      if (!this.zoomed) return;
      this.follow=false;
      this.lastTap=null;
      this.cursor.b=S.mod(this.start+this.span*direction,this.loop.length);
      this.paint();
      this.describe();
    }

    noteTools() {
      $('note-prev').onclick=()=>this.walk(-1);
      $('note-next').onclick=()=>this.walk(1);
      $('note-hear').onclick=()=>{
        const n=this.selection();
        if (n) this.hit(this.score.planets[this.cursor.i],n);
        else this.walk(1);
      };
      for (const [id,kind,delta] of [['lower','pitch',-1],['raise','pitch',1],
        ['shorter','gate',-1],['longer','gate',1]]) {
        $('note-'+id).onclick=()=>this.adjust(kind,delta);
      }
      for (const kind of ['pitch','gate','strength']) {
        const field=$('note-'+kind);
        field.onchange=()=>this.changeNote(kind,Number(field.value));
      }
      // On macOS an unmodified arrow can open a picker without selecting
      // anything. Step through values directly. Space still opens the menu.
      for (const field of $('looper').querySelectorAll('select')) field.onkeydown=e=>{
        if (e.metaKey || e.ctrlKey) return;
        if (!e.altKey && ['ArrowDown','ArrowUp','Home','End'].includes(e.key)) {
          e.preventDefault();
          e.stopPropagation();
          const last=field.options.length-1;
          const step=e.key==='ArrowDown'?1:-1;
          const index=e.key==='Home'?0:e.key==='End'?last:S.clamp(field.selectedIndex+step,0,last);
          if (field.selectedIndex!==index) {
            field.selectedIndex=index;
            field.dispatchEvent(new Event('change',{bubbles:true}));
          }
        } else if (e.key==='Escape') {
          e.stopPropagation();
          this.canvas.focus({preventScroll:true});
        } else if (['Enter',' ','PageUp','PageDown'].includes(e.key) ||
            e.key.startsWith('Arrow') || /^\d$/.test(e.key)) e.stopPropagation();
      };
      $('note-strength').replaceChildren(...Array.from({length:100},(_,i)=>option(i+1,i+1+'%')));
      $('note-copy').onclick=()=>this.duplicate();
      $('note-delete').onclick=()=>{
        const n=this.selection();
        if (n) this.toggle(this.cursor.i,n.beat,n);
        this.canvas.focus({preventScroll:true});
      };
      $('looper').addEventListener('pointerdown',e=>{
        if (e.target!==this.canvas) this.lastTap=null;
      });
      $('expression').onkeydown=e=>{
        if (e.key==='Escape') {
          e.stopPropagation();
          this.canvas.focus({preventScroll:true});
        } else if (((e.metaKey||e.ctrlKey)&&e.code==='KeyD') ||
            (e.target.matches('button') && (e.key.startsWith('Arrow') ||
              ['Comma','Period','BracketLeft','BracketRight','Delete','Backspace'].includes(e.code)))) {
          this.canvas.focus({preventScroll:true});
          this.keyboard(e);
        }
      };
    }

    selection() {
      const {i,b}=this.cursor;
      const n=this.near(i,b);
      return n && (!this.zoomed || this.visible(n.beat)) ? n : null;
    }

    // Visit every attack, including free-timed notes that share a grid cell.
    walk(delta) {
      const list=this.loop.notes, n=this.selection();
      if (!list.length || this.drag || this.chord.size) return;
      let index=list.indexOf(n);
      if (index!==-1) index+=delta;
      else {
        index=list.findIndex(a=>a.beat>=this.cursor.b);
        if (index===-1) index=0;
        if (delta<0) index--;
      }
      const next=list[S.mod(index,list.length)];
      const i=this.score.planets.findIndex(p=>p.id===next.id);
      if (this.entering) this.stepMode(false);
      this.follow=false;
      this.cursor={i,b:next.beat};
      this.paint();
      this.describe();
      this.hit(this.score.planets[i],next);
    }

    changeNote(kind,value) {
      const n=this.selection();
      if (!n || this.drag || this.chord.size) return;
      const p=this.score.planets[this.cursor.i];
      const key=kind==='pitch'?(p.voice===15?'drum':'shift'):kind;
      const reset=key==='strength'?100:0;
      if ((n[key]??reset)===value) return;
      if (this.entering && n.beat!==this.cursor.b) this.stepMode(false);
      this.follow=false;
      this.cursor.b=n.beat;
      this.edit(()=>{
        if (value===reset) delete n[key];
        else n[key]=value;
      });
      this.hit(p,n);
      this.describe();
      if (!this.zoomed) this.notify($('cell-info').textContent);
    }

    adjust(kind,delta) {
      const n=this.selection();
      if (!n) return;
      const p=this.score.planets[this.cursor.i];
      let next;
      if (kind==='strength') next=S.clamp((n.strength??100)+delta*10,1,100);
      else if (kind==='gate') {
        const value=n.gate??this.step;
        next=delta>0?durations.find(v=>v>value):durations.filter(v=>v<value).at(-1);
      } else if (p.voice===15) {
        const index=S.drums.indexOf(S.sounding(this.score,p,n));
        next=S.drums[S.mod(index+delta,S.drums.length)];
      } else {
        const root=S.midi(this.score,p.degree);
        const shift=S.sounding(this.score,p,n)-root;
        next=S.clamp(shift+delta,Math.max(-48,24-root),Math.min(48,96-root));
        if (next===shift) return;
      }
      if (next!==undefined) this.changeNote(kind,next);
    }

    duplicate() {
      const n=this.selection(), l=this.loop;
      if (!n || this.drag || this.chord.size) return;
      if (l.notes.length>=S.maxLoopNotes) return this.notify(full);
      // Keep the original and skip occupied steps, including at the seam.
      const start=l.grid?Math.floor(n.beat/this.step)*this.step:n.beat;
      for (let k=1;k<=l.length/this.step;k++) {
        const b=S.snapBeat(l,start+k*this.step);
        if (S.duplicate(l,n.id,b)) continue;
        this.follow=false;
        this.cursor.b=b;
        let copy;
        this.edit(()=>copy=S.putNote(l,n.id,b,n.strength,n));
        this.hit(this.score.planets[this.cursor.i],copy);
        this.describe();
        return;
      }
      this.notify('В этой строке нет свободного шага.');
    }

    inspector(n) {
      const p=this.score.planets[this.cursor.i];
      const tools=$('note-tools'), nav=$('note-nav');
      tools.hidden=!n;
      const empty=!this.loop.notes.length;
      $('note-prev').disabled=$('note-next').disabled=$('note-hear').disabled=empty;
      const action=empty?'Добавьте ноту на сетке':n?'Послушать ноту':'Выбрать ноту';
      title('note-hear',action);
      $('note-name').textContent=n?p.name+' · '+stamp(n.beat):action;
      if (!n) return;
      nav.style.setProperty('--tone',PlanetArt.color(p.id));
      const drum=p.voice===15, base=S.sounding(this.score,p);
      const pitch=$('note-pitch'), gate=$('note-gate');
      const value=drum?n.drum??0:n.shift??0;
      const low=Math.max(-48,24-base), high=Math.min(48,96-base);
      // A transposition can move an imported interval past the sounding
      // range. Preserve the stored value until the pitch itself is edited.
      const extra=!drum && (value<low||value>high)?value:'';
      const key=[drum,base,extra].join('/');
      if (this.pitchKey!==key) {
        this.pitchKey=key;
        const auto='По планете';
        if (drum) pitch.replaceChildren(option(0,auto+' · '+S.noteLabel(this.score,p)),
          ...S.drums.map((d,i)=>option(d,S.drumNames[i])));
        else {
          const choices=[];
          for (let s=-48;s<=48;s++) {
            if ((s<low||s>high)&&s!==value) continue;
            const name=S.noteLabel(this.score,p,{shift:s});
            choices.push(option(s,name+' · '+(s?(s>0?'+':'')+s:auto)));
          }
          pitch.replaceChildren(...choices);
        }
        $('note-kind').textContent=drum?'Удар':'Высота';
        title('note-pitch',drum?'Звук удара':'Высота ноты');
        title('note-lower',drum?'Предыдущий звук ударных':'На полтона ниже','Alt + ↓');
        title('note-raise',drum?'Следующий звук ударных':'На полтона выше','Alt + ↑');
        $('note-tone').classList.toggle('drum',drum);
      }
      pitch.value=value;
      $('note-pitch-value').textContent=S.noteLabel(this.score,p,n);
      $('note-lower').disabled=!drum&&value<=low;
      $('note-raise').disabled=!drum&&value>=high;
      const length=this.drag?.resizing?this.drag.gate:n.gate??0;
      const custom=durations.includes(length)?null:length;
      if (this.extraGate!==custom) {
        this.extraGate=custom;
        const list=custom?[...durations,custom].sort((a,b)=>a-b):durations;
        gate.replaceChildren(...list.map(g=>option(g,gateName(g))));
      }
      gate.value=length;
      $('note-gate-value').textContent=gateName(length);
      $('note-longer').disabled=length>=16;
      $('note-strength').value=n.strength??100;
      $('note-strength-value').textContent=(n.strength??100)+'%';
    }

    update(score,recording,layout) {
      this.lastTap=null;
      if (this.score!==score) {
        this.drag=null;
        this.chord.clear();
      }
      this.score=score;
      this.layout=layout;
      const l=this.loop, n=l.notes.length;
      this.cursor.i=Math.min(this.cursor.i,score.planets.length-1);
      if (this.cursor.b>=l.length) this.cursor.b=l.length-this.step;
      if (this.entering) this.cursor.b=Math.floor(this.cursor.b/this.step)*this.step;
      $('loop-count').textContent=n+' '+noun(n);
      $('loop-length').value=l.length;
      $('grid').value=l.grid;
      $('quantize').disabled=!l.grid||!n;
      $('loop-clear').disabled=!n;
      $('solo').setAttribute('aria-pressed',String(l.solo));
      $('loop-mute').innerHTML=icon(l.muted?'mute':'speaker',18);
      $('loop-mute').disabled=recording;
      $('loop-mute').title=l.muted?'Включить партию':'Заглушить партию';
      $('loop-mute').setAttribute('aria-label',$('loop-mute').title);
      $('record').setAttribute('aria-pressed',String(recording));
      $('record').title=recording?'Остановить запись (T)':'Записать партию (T)';
      $('record').setAttribute('aria-label',recording?'Остановить запись':'Записать партию');
      $('record').lastChild.textContent=recording?'Стоп':'Запись';
      $('loop-open').classList.toggle('filled',n>0&&!l.muted);
      $('roll-hint').textContent=recording?'Играйте на клавишах · Ноты повторятся по кругу':'Нажмите «Запись» или добавьте ноты на сетке';
      $('roll-hint').hidden=!!n;
      this.paint();
    }

    tick(beat) {
      if (this.position===beat) return;
      this.position=beat;
      if (!this.open || !this.width) return;
      if (this.zoomed && this.follow && !this.visible(this.playhead())) this.paint();
      else this.head();
    }

    head() {
      const now=this.playhead(), line=this.line;
      const hidden=this.entering||!this.visible(now);
      if (line.hidden!==hidden) line.hidden=hidden;
      if (hidden) return;
      const x=this.label+(now-this.start)*this.unit;
      // A long score advances only a fraction of a pixel per frame.
      const next=this.zoomed?x:Math.round(x*4)/4;
      if (this.lineX===next) return;
      this.lineX=next;
      line.style.transform='translateX('+next+'px)';
    }

    // Hit the whole cell on a snapped grid. Free notes keep their exact
    // positions. A visible note is always reachable across its whole width.
    point(e) {
      const {top,left}=this.canvas.getBoundingClientRect();
      const x=e.clientX-left, y=e.clientY-top;
      const i=S.clamp(Math.floor((y-this.ruler)/this.row),0,this.score.planets.length-1);
      const local=S.clamp((x-this.label)/this.unit,0,this.span-.0001);
      const grid=this.loop.grid;
      const b=this.start+(grid?Math.floor(local/grid)*grid:Math.min(this.span-1/960,Math.round(local*960)/960));
      const touch=e.pointerType==='touch';
      const radius=Math.min(touch?8:4,this.unit*this.step*.2);
      const rect=this.bars.filter(a=>a.i===i && x>=a.x-radius && x<=a.x+a.width+radius)
        .sort((a,b)=>Math.abs(a.x+a.width/2-x)-Math.abs(b.x+b.width/2-x))[0];
      const grip=this.grip;
      const resizing=grip && i===grip.i && Math.abs(x-grip.x)<(touch?13:8) &&
        Math.abs(y-grip.y)<Math.min(this.row*.23,touch?12:7);
      return {i,b,x,y,resizing,note:resizing?grip.n:rect?.n||this.near(i,b,false)};
    }

    pointers() {
      const el=this.canvas;
      el.addEventListener('pointerdown',e=>{
        if (e.button!==0 || !e.isPrimary || this.drag || this.chord.size) return;
        const p=this.point(e);
        if (p.y<this.ruler) return;
        if (p.x<this.label) return this.hit(this.score.planets[p.i]);
        el.setPointerCapture(e.pointerId);
        if (this.entering && p.note) this.stepMode(false);
        if (this.zoomed) this.follow=false;
        this.drag={...p,pointerId:e.pointerId,gate:p.note?.gate??this.step,origin:this.cursor};
        this.cursor={i:p.i,b:this.entering?p.b:p.note?.beat??p.b};
        this.paint();
      });
      el.addEventListener('pointermove',e=>{
        const d=this.drag;
        const p=this.point(e);
        if (!d) {
          el.style.cursor=p.y<this.ruler?'default':p.x<this.label?'pointer':p.resizing?'ew-resize':p.note?'grab':'crosshair';
          return;
        }
        if (e.pointerId!==d.pointerId) return;
        if (!d.moved && Math.hypot(d.x-p.x,d.y-p.y)<5) return;
        d.moved=true;
        if (!d.note) return;
        if (d.resizing) {
          el.style.cursor='ew-resize';
          const beats=(p.x-this.label)/this.unit+this.start-d.note.beat;
          d.gate=S.clamp(Math.round(beats*32)/32,1/32,16);
        } else {
          el.style.cursor='grabbing';
          // A vertical gesture keeps the original off-grid attack. In free
          // time the position follows the delta from the first contact.
          const dx=p.x-d.x;
          let b=p.b;
          if (Math.abs(dx)<5 || (this.loop.grid && p.b===d.b)) b=d.note.beat;
          else if (!this.loop.grid) {
            b=S.clamp(Math.round((d.note.beat+dx/this.unit)*960)/960,this.start,this.start+this.span-1/960);
          }
          this.cursor={i:p.i,b};
        }
        this.paint();
      });
      const up=e=>{
        const d=this.drag;
        if (!d||d.pointerId!==e.pointerId) return;
        this.drag=null;
        el.style.cursor='crosshair';
        if (d.moved || d.resizing) this.lastTap=null;
        if (e.type!=='pointerup') this.cursor=d.origin;
        if (e.type==='pointerup' && (!d.note||this.loop.notes.includes(d.note))) {
          if (d.resizing) {
            if (d.moved) this.changeNote('gate',d.gate);
          } else if (d.moved) {
            if (d.note) this.move(d.note,this.cursor);
          } else if (this.zoomed && d.note && this.lastTap!==d.note) {
            this.lastTap=d.note;
            this.hit(this.score.planets[d.i],d.note);
            this.describe();
          } else this.lastTap=this.toggle(d.i,d.b,d.note??null);
        }
        this.paint();
      };
      for (const type of ['pointerup','pointercancel','lostpointercapture']) el.addEventListener(type,up);
    }

    near(i,b,cell=true) {
      const id=this.score.planets[i].id;
      const tolerance=cell?this.step*.5+1e-10:1/64;
      let nearest, distance=tolerance;
      for (const n of this.loop.notes) {
        const d=Math.abs(n.beat-b);
        if (n.id===id && d<distance) { nearest=n; distance=d; }
      }
      return nearest;
    }

    toggle(i,b,near=this.near(i,b)) {
      const p=this.score.planets[i], l=this.loop;
      if (!near && l.notes.length>=S.maxLoopNotes) return this.notify(full);
      if (near && !l.notes.includes(near)) return;
      let added;
      this.edit(()=>{
        this.score.loop??=S.createLoop();
        if (near) l.notes.splice(l.notes.indexOf(near),1);
        else added=S.putNote(this.loop,p.id,b);
      });
      if (added) this.hit(p,added);
      this.describe();
      return added;
    }

    move(n,{i,b}) {
      if (!this.loop.notes.includes(n)) return;
      const id=this.score.planets[i].id;
      if (id===n.id && b===n.beat) return;
      const copy={...this.loop,notes:this.loop.notes.filter(item=>item!==n)};
      // Moving vertically changes only the voice, including off-grid strikes.
      let moved;
      if (b===n.beat) {
        if (!S.duplicate(copy,id,b)) {
          moved={...n,id,beat:b};
          copy.notes.push(moved);
          copy.notes.sort((a,b)=>a.beat-b.beat || a.id-b.id);
        }
      } else moved=S.putNote(copy,id,b,n.strength,n);
      if (!moved) {
        this.cursor={i:this.score.planets.findIndex(p=>p.id===n.id),b:n.beat};
        this.notify('Это место уже занято. Нота осталась на месте.');
        return;
      }
      this.edit(()=>this.score.loop=copy);
      this.cursor={i,b:moved.beat};
      this.hit(this.score.planets[i],moved);
      this.describe();
    }

    describe() {
      const {i,b}=this.cursor;
      const p=this.score.planets[i];
      const n=this.near(i,b);
      $('cell-info').textContent=p.name+' · '+stamp(n?.beat??b)+' · '+(n?
        S.noteLabel(this.score,p,n)+' · '+'Длина ноты в долях'+' '+gateName(n.gate)+' · '+'сила '+(n.strength??100)+'%':'пусто');
    }

    keyboard(e) {
      // With Num Lock off a keypad note can also be reported as ArrowDown,
      // End, etc. Let the physical music key reach the instrument handler.
      if (this.drag||e.isComposing||/^Numpad[1-8]$/.test(e.code)) return;
      this.lastTap=null;
      const shortcut=this.zoomed&&(
        (e.ctrlKey||e.metaKey)&&e.code==='KeyD'?'copy':
        e.altKey&&e.key.startsWith('Arrow')?(['ArrowUp','ArrowDown'].includes(e.key)?'pitch':'gate'):
        !(e.ctrlKey||e.metaKey||e.altKey)&&['Comma','Period'].includes(e.code)?'walk':null);
      if (shortcut) {
        e.preventDefault();
        e.stopPropagation();
        if (this.chord.size || (e.repeat&&shortcut==='copy')) return;
        if (shortcut==='copy') this.duplicate();
        else if (shortcut==='walk') this.walk(e.code==='Comma'?-1:1);
        else this.adjust(shortcut,['ArrowUp','ArrowRight'].includes(e.key)?1:-1);
        return;
      }
      if (e.altKey||e.ctrlKey||e.metaKey) return;
      if (this.chord.size && /^(Arrow|Page|Enter|End|Home|Delete|Backspace)/.test(e.key)) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (this.zoomed && this.follow && !this.visible(this.cursor.b)) this.cursor.b=this.start;
      const {i,b}=this.cursor;
      const {length}=this.loop;
      const step=this.step;
      const source=this.selection();
      if (source && ['BracketLeft','BracketRight'].includes(e.code)) {
        e.preventDefault();
        e.stopPropagation();
        if (e.repeat) return;
        this.adjust('strength',e.code==='BracketLeft'?-1:1);
        return;
      }
      const column=Math.round(this.cursor.b/step);
      switch(e.key) {
        case 'ArrowLeft': this.cursor.b=S.mod((column-1)*step,length);break;
        case 'ArrowRight': this.cursor.b=S.mod((column+1)*step,length);break;
        case 'ArrowUp': this.cursor.i=S.mod(i-1,this.score.planets.length);break;
        case 'ArrowDown': this.cursor.i=S.mod(i+1,this.score.planets.length);break;
        case 'Home': this.cursor.b=0;break;
        case 'End': this.cursor.b=length-step;break;
        case 'PageUp': this.jump(-1);break;
        case 'PageDown': this.jump(1);break;
        case 'Delete': case 'Backspace':
          if (source && !e.repeat) this.toggle(i,b,source);
          break;
        case 'Enter':
          if (!e.repeat) this.toggle(i,this.cursor.b,source);
          break;
        default: return;
      }
      if (this.zoomed) this.follow=false;
      if (e.shiftKey && e.key.startsWith('Arrow') && source) {
        if (e.key==='ArrowUp'||e.key==='ArrowDown') this.cursor.b=source.beat;
        else if (!this.loop.grid) this.cursor.b=S.mod(source.beat+(e.key==='ArrowRight'?step:-step),length);
        this.move(source,this.cursor);
      }
      e.stopPropagation();
      e.preventDefault();
      this.paint();
      this.describe();
    }

    navigation() {
      const l=this.loop;
      const part=this.start/this.span;
      $('part-range').textContent='Доли '+(this.start+1)+'–'+(this.start+this.span)+' из '+l.length;
      $('follow').setAttribute('aria-pressed',this.follow);
      $('follow').hidden=this.entering;
      $('rest').hidden=!this.entering;
      $('step-mode').setAttribute('aria-pressed',this.entering);
      const list=$('part-list');
      const count=l.length/this.span;
      if (list.childElementCount!==count||this.partSpan!==this.span) {
        this.partSpan=this.span;
        list.replaceChildren(...Array.from({length:count},(_,index)=>{
          const b=document.createElement('button');
          b.setAttribute('aria-label','Перейти к доле '+(1+index*this.span));
          b.onclick=()=>this.jump(index-this.start/this.span);
          b.onkeydown=e=>{
            if (!['ArrowLeft','ArrowRight','Home','End'].includes(e.key)) return;
            e.stopPropagation();
            e.preventDefault();
            const target=e.key==='Home'?0:e.key==='End'?count-1:index+(e.key==='ArrowRight'?1:-1);
            this.jump(target-this.start/this.span);
            list.children[this.start/this.span].focus({preventScroll:true});
          };
          return b;
        }));
      }
      const occupied=new Set(l.notes.map(n=>this.slice(n.beat)));
      for (const [i,b] of [...list.children].entries()) {
        const tab=i===part?0:-1;
        if (b.tabIndex!==tab) b.tabIndex=tab;
        if (b.getAttribute('aria-pressed')!==String(i===part)) b.setAttribute('aria-pressed',i===part);
        b.classList.toggle('occupied',occupied.has(i*this.span));
      }
      $('part-prev').disabled=$('part-next').disabled=count===1;
    }

    paint() {
      if (!this.open || !this.score) return;
      const el=this.canvas, w=this.width=el.clientWidth, h=el.clientHeight;
      if (!w||!h) return;
      const c=el.getContext('2d'), dpr=Math.min(2,window.devicePixelRatio||1);
      el.width=Math.round(w*dpr);
      el.height=Math.round(h*dpr);
      c.scale(dpr,dpr);
      const l=this.loop, z=this.zoomed;
      this.span=z?Math.min(l.length,w<530?2:w<960?4:8):l.length;
      this.start=this.slice(this.follow?this.playhead():this.cursor.b);
      if (!z) this.start=0;
      const tracks=this.score.planets;
      $('roll-hint').hidden=!!l.notes.length || this.entering;
      const label=this.label=w<520?(z?49:27):z?115:58;
      const beat=this.unit=(w-label)/this.span;
      const ruler=this.ruler=z&&h>=186?25:0;
      const row=this.row=(h-ruler)/tracks.length;
      const cell=beat*this.step;
      this.bars=[];
      this.grip=null;
      const selected=z?this.selection():null;
      if (z) {
        this.navigation();
        this.inspector(selected);
      }
      c.font='600 '+(z&&row>23?13:11)+'px Manrope,sans-serif';
      c.textBaseline='middle';
      for (const [i,p] of tracks.entries()) {
        const y=ruler+(i+.5)*row;
        if (!(i%2)) {
          c.fillStyle=z?'#feffff0a':'#feffff07'; c.fillRect(0,ruler+i*row,w,row);
        }
        c.fillStyle=PlanetArt.color(p.id);
        const key=this.keys[i];
        if (z) {
          c.textAlign='center';
          c.fillText(key,w<520?label/2:20,y+1);
          c.textAlign='left';
          if (w>=520) {
            c.fillStyle=p.muted?'#888990':'#e0e0e3';
            c.fillText(p.name,38,y+1,70);
          }
        } else c.fillText(w<520?key:key+'   '+S.noteLabel(this.score,p),8,y+1,label-11);
      }
      if (ruler) {
        c.fillStyle='#b8bdca';
        c.font='600 11px Manrope,sans-serif';
        for (let k=0;k<this.span;k++) c.fillText(1+this.start+k,label+beat*k+6,13);
      }
      for (let k=0;k<this.span;k+=this.step) {
        const x=label+beat*k;
        if (k%1 && cell<6) continue;
        c.fillStyle=k%(this.score.meter||4)===0?'#c3c6d15e':k%1===0?'#c3c6d12f':'#c3c6d111';
        c.fillRect(Math.floor(x),0,1,h);
      }
      if (this.entering) {
        const x=label+beat*(this.cursor.b-this.start);
        c.fillStyle='#ffce8420';
        c.fillRect(x,0,cell,h);
        c.fillStyle='#ffe2ab';
        c.fillRect(x,0,cell,3);
      }
      const noteWidth=z?Math.max(4,cell*.76):Math.max(2.6,Math.min(17,cell*.74));
      const paintNote=(i,b,alpha=1,n,width=noteWidth)=>{
        if (i<0 || !this.visible(b)) return;
        const p=tracks[i], x=label+beat*(b-this.start);
        c.globalAlpha=alpha*((l.muted||p.muted||p.volume===0)?.34:1);
        c.fillStyle=PlanetArt.color(p.id);
        const bh=z?Math.max(6,Math.min(48,row*.62)):Math.min(11,Math.max(3,row-4));
        const left=Math.min(w-3,x+(z?Math.min(4,cell*.1,width*.15):1));
        const y=ruler+(i+.5)*row-(z&&row>=24?2:0);
        c.beginPath();
        c.roundRect(left,y-bh/2,width,bh,z?5:2);
        c.fill();
        if (z&&n && width>=22&&bh>=14) {
          const text=S.noteLabel(this.score,p,n);
          c.fillStyle='#0c1016';
          c.font='750 '+(bh>24?12:10)+'px Manrope,sans-serif';
          c.textAlign='center';
          c.fillText(text.length>4 && width<50?text.slice(0,3):text,left+width/2,y+.5,width-5);
        }
        if (n===selected) {
          c.globalAlpha=1;
          c.strokeStyle='#ffedce';
          c.lineWidth=2;
          c.stroke();
        }
        return left;
      };
      const moving=this.drag?.moved&&!this.drag.resizing&&this.drag.note;
      // Draw durations under the heads, so a held tone never blocks insertion
      // in the following cells. Only the current note has a draggable end.
      const rows=new Map(tracks.map((p,i)=>[p.id,i]));
      if (z) for (const n of l.notes) {
        const active=n===selected && !moving;
        const gate=active?(this.drag?.resizing?this.drag.gate:n.gate??this.step):n.gate;
        if (!gate || n.beat>=this.start+this.span || n.beat+gate<=this.start) continue;
        const i=rows.get(n.id), y=ruler+(i+1)*row-Math.min(6,row*.1);
        const left=label+Math.max(0,n.beat-this.start)*beat;
        const end=label+(n.beat+gate-this.start)*beat;
        c.globalAlpha=active?1:.53;
        c.fillStyle=active?'#ffdeaa':PlanetArt.color(n.id);
        c.fillRect(left,y-1,Math.min(w,end)-left,2);
        if (active && end<=w+.01 && row>=22) {
          const x=S.clamp(end,label+5,w-5);
          this.grip={x,y,n,i};
          c.beginPath();
          c.arc(x,y,Math.min(4,row*.1),0,2*Math.PI);
          c.fill();
        }
      }
      const last=[];
      for (const n of l.notes) {
        if (!this.visible(n.beat)) continue;
        const i=rows.get(n.id), prev=last[i];
        if (prev && z) prev.width=Math.max(3,Math.min(noteWidth,(n.beat-prev.n.beat)*beat-2));
        this.bars.push(last[i]={i,n,width:noteWidth});
      }
      for (const bar of this.bars) {
        const {i,n,width}=bar;
        bar.x=paintNote(i,n.beat,moving===n ? .26 : .4+.6*(n.strength??100)/100,n,width);
      }
      if (moving) paintNote(this.cursor.i,this.cursor.b,.93);
      for (const id of this.chord) paintNote(tracks.findIndex(p=>p.id===id),this.cursor.b,.96);
      c.globalAlpha=1;
      if (!selected && document.activeElement===el && el.matches(':focus-visible') && this.visible(this.cursor.b)) {
        const {i,b}=this.cursor;
        c.strokeStyle='#ffdeaa';
        c.lineWidth=z?2:1;
        c.strokeRect(label+beat*(b-this.start)+.5,ruler+row*i+.5,Math.max(1,Math.min(cell,beat*(this.start+this.span-b))-1),row-1);
      }
      this.head();
    }
  }
  window.OrbitaRoll=Roll;
})();
