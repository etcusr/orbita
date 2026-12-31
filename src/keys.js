/* A fixed instrument surface. Physical key positions are independent of input language. */
(function(root) {
  'use strict';
  const layouts=['12345678','ASDFGHJK','ФЫВАПРОЛ'];
  function number(e,layout=0) {
    if (e.metaKey||e.ctrlKey||e.altKey||e.isComposing) return -1;
    const match=/^(?:Digit|Numpad)([1-8])$/.exec(e.code);
    if (match) return Number(match[1])-1;
    if (layout && /^Key[A-Z]$/.test(e.code)) return layouts[1].indexOf(e.code.slice(3));
    if (!e.code || e.code==='Unidentified') {
      if (/^[1-8]$/.test(e.key)) return Number(e.key)-1;
      if (layout && e.key?.length===1) return Math.max(...layouts.slice(1).map(l=>l.indexOf(e.key.toUpperCase())));
    }
    return -1;
  }
  class Keys {
    constructor(el,{hit,settings,layout=0,release,point}) {
      this.el=el;
      this.layout=Number.isInteger(layout)&&layouts[layout]?layout:0;
      this.hit=hit;
      this.settings=settings;
      this.keys=new Map();
      this.fingers=new Map();
      this.held=new Map();
      this.shape='';
      this.timers=new Map();
      const released=()=>{
        if (!this.held.size&&!this.fingers.size) release?.();
      };
      this.point=point;
      const link=e=>{
        if (e.pointerType && e.pointerType!=='mouse') return;
        const pad=e.target.closest('.pad');
        if (pad) point?.(this.score.planets[Number(pad.dataset.index)]?.id);
      };
      el.addEventListener('pointerover',link);
      el.addEventListener('focusin',link);
      el.addEventListener('pointerout',()=>point?.(null));
      el.addEventListener('focusout',()=>point?.(null));
      const fingerUp=e=>{
        const index=this.fingers.get(e.pointerId);
        if (index===undefined) return;
        this.fingers.delete(e.pointerId);
        if (![...this.fingers.values()].includes(index)) el.children[index]?.classList.remove('pressed');
        released();
      };
      const fingerDown=(event,target)=>{
        const btn=target?.closest('.pad');
        if (!btn || btn.parentNode!==el) return;
        const i=Number(btn.dataset.index);
        if (i===this.fingers.get(event.pointerId)) return;
        fingerUp(event);
        this.fingers.set(event.pointerId,i);
        btn.classList.add('pressed');
        this.hit(this.score.planets[i]);
      };
      el.addEventListener('pointerdown',e=>{
        if (e.button!==0) return;
        const btn=e.target.closest('.pad');
        if (!btn) return;
        e.preventDefault();
        if (e.shiftKey && this.settings) {
          this.settings(this.score.planets[Number(btn.dataset.index)].id);
          return;
        }
        el.setPointerCapture(e.pointerId);
        fingerDown(e,btn);
      });
      el.addEventListener('pointermove',e=>{
        if (!this.fingers.has(e.pointerId)) return;
        fingerDown(e,document.elementFromPoint(e.clientX,e.clientY));
      });
      for (const type of ['pointerup','pointercancel','lostpointercapture']) el.addEventListener(type,fingerUp);
      el.addEventListener('contextmenu',e=>{
        const btn=e.target.closest('.pad');
        if (!btn || !this.settings) return;
        e.preventDefault();
        this.settings(this.score.planets[Number(btn.dataset.index)].id);
      });
      el.addEventListener('click',e=>{
        const btn=e.target.closest('.pad');
        if (btn && e.detail===0) {
          this.hit(this.score.planets[Number(btn.dataset.index)]);
          released();
        }
      });
      window.addEventListener('blur',()=>{
        point?.(null);
        this.fingers.clear();
        this.held.clear();
        for (const b of this.keys.values()) b.classList.remove('pressed','held');
        released();
      });
      window.addEventListener('keyup',e=>{
        const code=e.code||e.key, b=this.held.get(code);
        this.held.delete(code);
        if (b && ![...this.held.values()].includes(b)) b.classList.remove('held');
        if (b) released();
      });
    }
    update(s) {
      this.score=s;
      const shape=s.planets.map(p=>p.id).join('-');
      if (shape!==this.shape) {
        this.point?.(null);
        this.shape=shape;
        this.el.replaceChildren();
        this.fingers.clear();
        this.held.clear();
        this.keys.clear();
        for (const timer of this.timers.values()) clearTimeout(timer);
        this.timers.clear();
        this.el.dataset.count=s.planets.length;
        this.el.style.setProperty('--count',s.planets.length);
        for (const [i,p] of s.planets.entries()) {
          const btn=document.createElement('button');
          btn.type='button';
          btn.className='pad';
          btn.dataset.index=i;
          btn.style.setProperty('--tint',PlanetArt.color(p.id));
          btn.innerHTML='<kbd></kbd><canvas aria-hidden="true" width="104" height="72"></canvas><span class="pad-name"></span><small></small>';
          PlanetArt.draw(btn.querySelector('canvas').getContext('2d'),p.id,52,36,p.id===4?24:29,-.72,-.69,0);
          this.keys.set(p.id,btn);
          this.el.append(btn);
        }
      }
      s.planets.forEach((p,i)=>{
        const btn=this.keys.get(p.id);
        const key=layouts[this.layout][i];
        const description=OrbitaScore.noteLabel(s,p);
        const silence=p.muted||!p.volume;
        const title=p.name+' · '+description+' · '+OrbitaScore.voices[p.voice]+(silence?' · Без звука':'');
        btn.firstChild.textContent=key;
        btn.querySelector('.pad-name').textContent=p.name;
        btn.lastChild.textContent=silence?'Выкл.':p.voice===15&&description.length>6?'Откр.':description;
        btn.classList.toggle('quiet',silence);
        btn.setAttribute('aria-label',key+' · '+title);
        btn.setAttribute('aria-keyshortcuts',String(i+1)+(this.layout?' '+layouts[1][i]:''));
        btn.title=title+(this.settings?'\nНастроить — Shift + '+key+' или правая кнопка мыши':'');
      });
    }
    handle(e,layout=this.layout) {
      const index=number(e,layout);
      if (index<0 || !this.score.planets[index]) return false;
      e.preventDefault();
      if (e.repeat) return true;
      const p=this.score.planets[index];
      if (e.shiftKey && this.settings) this.settings(p.id);
      else {
        const b=this.keys.get(p.id);
        this.held.set(e.code||e.key,b);
        b.classList.add('held');
        this.hit(p);
      }
      return true;
    }
    flash(id,live=false) {
      const b=this.keys.get(id);
      if (!b) return;
      clearTimeout(this.timers.get(id));
      b.classList.add('lit');
      b.classList.toggle('struck',live);
      this.timers.set(id,setTimeout(()=>{
        b.classList.remove('lit','struck');
        this.timers.delete(id);
      },live?170:105));
    }
    select(id) {
      for (const [key,b] of this.keys) b.classList.toggle('chosen',key===id);
    }
    link(id) {
      for (const [key,b] of this.keys) b.classList.toggle('linked',key===id);
    }
  }
  Keys.number=number;
  Keys.layouts=layouts;
  if (typeof module!=='undefined') module.exports=Keys;
  else root.OrbitaKeys=Keys;
})(globalThis);
