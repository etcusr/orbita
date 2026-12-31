/* The small roll is a full score overview. The detailed roll shows one
   editable slice of the same data. The playhead never repaints the grid. */
(function() {
  'use strict';
  const $=id=>document.getElementById(id);
  const S=window.OrbitaScore;
  const plural=new Intl.PluralRules(document.documentElement.lang);
  const noun=n=>({one:'нота',few:'ноты',many:'нот',other:'нот'})[plural.select(n)];
  class Roll {
    constructor({edit,hit,notify}) {
      Object.assign(this,{edit,hit,notify});
      this.canvas=$('piano-roll');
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
      this.cursor.b=S.mod(this.start+this.span*direction,this.loop.length);
      this.paint();
      this.describe();
    }

    update(score,recording,layout) {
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
      this.position=beat;
      if (!this.open || !this.width) return;
      if (this.zoomed && this.follow && !this.visible(this.playhead())) this.paint();
      else this.head();
    }

    head() {
      const now=this.playhead(), line=$('head');
      line.hidden=this.entering||!this.visible(now);
      if (!line.hidden) line.style.transform='translateX('+(this.label+(now-this.start)*this.unit)+'px)';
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
      const width=this.mark;
      const radius=Math.min(touch?8:4,this.unit*this.step*.2);
      const rect=this.bars.filter(a=>a.i===i && x>=a.x-radius && x<=a.x+width+radius)
        .sort((a,b)=>Math.abs(a.x+width/2-x)-Math.abs(b.x+width/2-x))[0];
      return {i,b,x,y,note:rect?.n || this.near(i,b,false)};
    }

    pointers() {
      const el=this.canvas;
      el.addEventListener('pointerdown',e=>{
        if (e.button!==0 || !e.isPrimary || this.drag || this.chord.size) return;
        const p=this.point(e);
        if (p.y<this.ruler) return;
        if (p.x<this.label) return this.hit(this.score.planets[p.i]);
        el.setPointerCapture(e.pointerId);
        if (this.zoomed) this.follow=false;
        this.drag={...p,pointerId:e.pointerId};
        this.cursor={i:p.i,b:this.entering?p.b:p.note?.beat??p.b};
        this.paint();
      });
      el.addEventListener('pointermove',e=>{
        const d=this.drag;
        const p=this.point(e);
        if (!d) {
          el.style.cursor=p.y<this.ruler?'default':p.x<this.label?'pointer':p.note?'grab':'crosshair';
          return;
        }
        if (e.pointerId!==d.pointerId) return;
        if (!d.moved && Math.hypot(d.x-p.x,d.y-p.y)<5) return;
        d.moved=true;
        if (!d.note) return;
        el.style.cursor='grabbing';
        this.cursor={i:p.i,b:p.b};
        this.paint();
      });
      const up=e=>{
        const d=this.drag;
        if (!d||d.pointerId!==e.pointerId) return;
        this.drag=null;
        el.style.cursor='crosshair';
        if (e.type==='pointerup') {
          if (!d.moved) this.toggle(d.i,d.b,d.note);
          else if (d.note) this.move(d.note,this.cursor);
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
      if (!near && l.notes.length>=S.maxLoopNotes) return this.notify('В партии 256 нот. Освободите место для новых.');
      this.edit(()=>{
        this.score.loop??=S.createLoop();
        if (near) l.notes.splice(l.notes.indexOf(near),1);
        else S.putNote(this.loop,p.id,b);
      });
      if (!near) this.hit(p);
      this.describe();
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
      } else moved=S.putNote(copy,id,b,n.strength);
      if (!moved) {
        this.cursor={i:this.score.planets.findIndex(p=>p.id===n.id),b:n.beat};
        this.notify('Это место уже занято. Нота осталась на месте.');
        return;
      }
      this.edit(()=>this.score.loop=copy);
      this.cursor={i,b:moved.beat};
      this.hit(this.score.planets[i]);
      this.describe();
    }

    describe() {
      const {i,b}=this.cursor;
      const p=this.score.planets[i];
      const has=this.near(i,b);
      $('cell-info').textContent=p.name+' · '+(b+1).toFixed(3).replace(/\.?0+$/,'')+' · '+(has?'сила '+(has.strength??100)+'%':'пусто');
    }

    keyboard(e) {
      // With Num Lock off a keypad note can also be reported as ArrowDown,
      // End, etc. Let the physical music key reach the instrument handler.
      if (e.altKey||e.ctrlKey||e.metaKey||this.drag||/^Numpad[1-8]$/.test(e.code)) return;
      if (this.chord.size && /^(Arrow|Page|Enter|End|Home|Delete|Backspace)/.test(e.key)) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (this.zoomed && this.follow && !this.visible(this.cursor.b)) this.cursor.b=this.start;
      const {i,b}=this.cursor;
      const {length}=this.loop;
      const step=this.step;
      const source=this.near(i,b);
      if (source && ['BracketLeft','BracketRight'].includes(e.code)) {
        e.preventDefault();
        e.stopPropagation();
        if (e.repeat) return;
        const strength=S.clamp((source.strength??100)+(e.code==='BracketLeft'?-10:10),10,100);
        this.edit(()=>{
          if (strength===100) delete source.strength;
          else source.strength=strength;
        });
        const p=this.score.planets[i];
        this.notify(p.name+' · Сила ноты '+strength+'%');
        this.hit({...p,volume:p.volume*strength/100});
        this.describe();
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
          if (!e.repeat) this.toggle(i,this.cursor.b);
          break;
        default: return;
      }
      if (this.zoomed) this.follow=false;
      if (e.shiftKey && e.key.startsWith('Arrow') && source) {
        if (i!==this.cursor.i) this.cursor.b=source.beat;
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
      if (list.childElementCount!==count) {
        list.replaceChildren(...Array.from({length:count},(_,index)=>{
          const b=document.createElement('button');
          b.setAttribute('aria-label','Перейти к доле '+(1+index*this.span));
          b.onclick=()=>this.jump(index-this.start/this.span);
          return b;
        }));
      }
      for (const [i,b] of [...list.children].entries()) {
        b.setAttribute('aria-pressed',i===part);
        b.classList.toggle('occupied',l.notes.some(n=>this.slice(n.beat)===i*this.span));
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
      if (z) this.navigation();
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
        } else c.fillText(w<520?key:key+'   '+S.pitch(this.score,p.degree),8,y+1);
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
      const noteWidth=this.mark=z?Math.max(4,cell*.76):Math.max(2.6,Math.min(17,cell*.74));
      const paintNote=(i,b,alpha=1)=>{
        if (i<0 || !this.visible(b)) return;
        const p=tracks[i], x=label+beat*(b-this.start);
        c.globalAlpha=alpha*((l.muted||p.muted||p.volume===0)?.34:1);
        c.fillStyle=PlanetArt.color(p.id);
        const bh=z?Math.max(6,Math.min(48,row*.68)):Math.min(11,Math.max(3,row-4));
        const left=Math.min(w-3,x+(z?Math.min(4,cell*.1):1));
        c.beginPath();
        c.roundRect(left,ruler+(i+.5)*row-bh/2,noteWidth,bh,z?5:2);
        c.fill();
        return left;
      };
      const moving=this.drag?.moved&&this.drag.note;
      for (const n of l.notes) {
        if (!this.visible(n.beat)) continue;
        const i=tracks.findIndex(p=>p.id===n.id);
        this.bars.push({i,n,x:paintNote(i,n.beat,moving===n ? .26 : .4+.6*(n.strength??100)/100)});
      }
      if (moving) paintNote(this.cursor.i,this.cursor.b,.93);
      for (const id of this.chord) paintNote(tracks.findIndex(p=>p.id===id),this.cursor.b,.96);
      c.globalAlpha=1;
      if (document.activeElement===el && el.matches(':focus-visible') && this.visible(this.cursor.b)) {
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
