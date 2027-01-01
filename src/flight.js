/* The cinema uses the real listening controls. Their media element, range
   input, focus order and vote handlers all survive opening the panel. */
(function(root){
  'use strict';
  const $=id=>document.getElementById(id);
  const label=(button,text)=>{
    button.title=text;
    button.setAttribute('aria-label',text);
  };
  class Flight {
    constructor({clock,player,notify,camera}) {
      this.clock=clock;
      this.player=player;
      this.notify=notify;
      this.dock=$('compact');
      this.cover=$('film-cover');
      this.light=$('film-awake');
      this.awake=new OrbitaAwake(()=>this.lamp());
      this.cover.onclick=()=>this.expand(!this.open);
      this.light.onclick=()=>{
        this.awake.choose(!this.awake.chosen);
        if(this.awake.chosen&&!this.clock.playing)this.notify('Экран останется включённым, пока играет музыка');
      };
      $('film-photo').onclick=()=>camera.photo();
      const hold=()=>{
        if(this.collapse)this.stay();
      };
      this.dock.addEventListener('pointerdown',hold,true);
      this.dock.addEventListener('keydown',hold,true);
      this.dock.addEventListener('focusin',hold);
      $('dialog').addEventListener('close',hold);
    }
    offer(toggle) {
      if(!this.player.docked)return;
      const b=document.createElement('button');
      b.id='film-enter';
      b.className='action with-icon';
      b.innerHTML=this.enabled?icon('shrink',15)+'Выйти':icon('expand',15)+'Кинозал';
      b.title=this.enabled?'Выйти из кинозала (V)':'Кинозал (V)';
      b.setAttribute('aria-keyshortcuts','V');
      b.onclick=()=>{
        $('dialog').close();
        toggle();
      };
      $('dialog-title').append(b);
    }
    start(toggle) {
      const url=new URL(location.href);
      if(url.searchParams.get('flight')!=='1')return;
      url.searchParams.delete('flight');
      try{history.replaceState(history.state,'',url.pathname+url.search+url.hash);}catch{}
      if(!this.player.docked)return;
      toggle();
      if(!this.clock.playing) {
        this.expand(true);
        this.prime=true;
      }
    }
    lamp() {
      const a=this.awake;
      if(a.failed) {
        a.choose(false);
        this.notify('Не удалось оставить экран включённым');
        return;
      }
      this.light.setAttribute('aria-pressed',String(a.chosen));
      this.dock.classList.toggle('illuminated',a.held);
    }
    stay() {
      clearTimeout(this.collapse);
      this.collapse=0;
      this.prime=false;
    }
    expand(open) {
      this.stay();
      this.open=open;
      const title=$('heading');
      if(open)this.dock.prepend(title);
      else if(title.parentElement===this.dock)$('viewfinder').before(title);
      this.dock.classList.toggle('expanded',open);
      this.cover.setAttribute('aria-expanded',String(open));
      label(this.cover,open?'Свернуть плеер':'Показать плеер');
      const scenes=$('compact-scenes');
      scenes.setAttribute('aria-label',open?'Сцены':'Следующая сцена');
      scenes.title=open?'Сцены (C)':'Следующая сцена (X)';
      scenes.setAttribute('aria-keyshortcuts',open?'C':'X');
      this.light.hidden=!open||!this.awake.available;
      if(this.enabled&&!open)this.credit();
      if(open||!this.enabled)this.dim();
    }
    dim(){
      clearTimeout(this.end);
      this.dock.classList.remove('caption');
    }
    credit() {
      this.dim();
      if(!this.enabled||this.open)return;
      this.dock.classList.add('caption');
      if(this.clock.playing)this.end=setTimeout(()=>this.dim(),4700);
    }
    refresh() {
      const on=!this.dock.hidden&&this.player.docked;
      if(!on&&!this.enabled)return;
      const entered=on!==this.enabled;
      if(entered) {
        this.enabled=on;
        this.dock.classList.toggle('flight',on);
        this.cover.hidden=$('film-photo').hidden=!on;
      }
      if(!on) {
        this.awake.leave();
        this.expand(false);
        this.piece=this.playing=null;
        return;
      }
      const current=this.player.radio.current;
      const change=this.piece!==current;
      const playing=!!(this.clock.playing||this.clock.advancing||this.clock.moving);
      const start=this.playing!==playing;
      this.playing=playing;
      this.awake.play(playing);
      if(change) {
        this.piece=current;
        OrbitaCovers.draw($('film-art'),current.score,true);
        $('credit-title').textContent=current.score.name;
      }
      $('credit-title').style.setProperty('--fit',$('title').style.getPropertyValue('--fit'));
      $('credit-album').textContent=$('counter').textContent;
      if(!playing&&this.collapse)this.stay();
      if(this.prime&&playing&&!this.collapse) {
        // The link opens on the normal Safari gesture. Keep the buttons
        // still through it. Any further interaction leaves the panel open.
        this.collapse=setTimeout(()=>{
          if($('dialog').open||document.hidden||!this.clock.playing||!$('sound-recovery').hidden)return this.stay();
          const move=$('heading').contains(document.activeElement);
          this.expand(false);
          if(move)this.cover.focus({preventScroll:true});
        },2250);
      }
      if(change||start||entered)this.credit();
    }
  }
  root.OrbitaFlight=Flight;
})(window);
