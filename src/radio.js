/* A queue holds snapshots, never references to the working draft. Published
   pieces are stored as short ids so a mix can be restored across releases. */
(function(root,factory){
  if (typeof module!=='undefined') module.exports=factory(require('./score.js'),require('./album.js'),require('./composer.js'));
  else root.OrbitaRadio=factory(root.OrbitaScore,root.OrbitaAlbum,root.OrbitaComposer);
})(globalThis,(S,album,C)=>{
  'use strict';
  const limit=32;
  const sketches=S.presets.map((score,i)=>({
    score,id:['cassiopeia','garden','perseids','frost','eclipse','helios','light','midnight'][i],
    beats:[96,72,96,48,72,96,72,64][i],
    colour:['#e9b879','#c7d994','#ddabd0','#84cff7','#ed8154','#f3ce88','#ffbbaf','#a996f2'][i]
  }));
  const sources=new Map([
    ['night',album.night],['album',album.tracks],['classic',album.classic],['windows',album.windows],['sketches',sketches]
  ]);
  const builtins=new Map();
  for (const [source,tracks] of sources) {
    for (const track of tracks) builtins.set(track.id,{source,track});
  }
  // Keep the native album of each public track for deep links, artwork,
  // media controls and the correct recording in the combined program.
  sources.set('all',[...album.tracks,...album.windows]);
  const duration=track=>track.beats*60/(C?.read(track.id)?.bpm??track.score.bpm);
  function custom(source) {
    const score=S.validate(source);
    // Keep at least one complete take. A four-beat sketch should have time
    // to develop against its moving orbits before the next selection.
    const length=score.loop?.length||16;
    const beats=length*Math.max(1,Math.round(score.bpm*.87/length));
    if (!S.events(score,0,beats).length) return null;
    return {score,beats,colour:'#d9b685'};
  }
  function unpack(item) {
    if (typeof item==='string') {
      const standard=builtins.get(item);
      if (standard) return standard.track;
      const recipe=C?.read(item);
      if (!recipe) return undefined;
      // Reading a long list of favourites should cost one small recipe
      // per song, even if the listener has saved hundreds of them.
      let score;
      return {id:item,colour:C.rooms[recipe.room].colour,beats:recipe.room===4?72:96,
        get score(){return score??=C.compose(item).score;}};
    }
    if (!item || Array.isArray(item) || typeof item!=='object' ||
        Object.keys(item).length!==1 || !Object.hasOwn(item,'score')) return null;
    try { return custom(item.score); } catch { return null; }
  }
  const pack=items=>items.map(t=>t.id||{score:S.clone(t.score)});
  // Local storage may still include a retired link. Keep the same occurrence
  // selected after filtering. An imported file, in contrast, must be complete.
  function recover(state,catalogue) {
    const rows=Array.isArray(state?.items)?state.items.slice(0,limit):[];
    // A published source can be rebuilt in full after a catalogue change.
    // Match its selection by ID, even when the track has moved.
    const entries=rows.map(unpack);
    const items=catalogue?catalogue.slice():entries.filter(Boolean);
    if (!items.length) return null;
    const current=Number.isInteger(state.index)&&entries[state.index];
    const index=!current?-1:catalogue?items.indexOf(current):entries.slice(0,state.index).filter(Boolean).length;
    const position=index>=0 && Number.isFinite(state.position) && state.position>=0 &&
      state.position<current.beats?state.position:0;
    return {items,index:Math.max(0,index),position};
  }
  function sourceOf(items,source) {
    // Older versions only saved the items. An explicit personal order stays
    // personal even if it happens to match a published collection exactly.
    if (source==='mix' || source==='shared') return source;
    if (source==='wave' && items.every(t=>C?.read(t.id))) return source;
    if (source==='liked'||source==='recent') return source;
    if (source==='mine' && items.every(t=>!t.id)) return source;
    for (const [key,list] of sources) {
      if (list.length===items.length && items.every((t,i)=>t===list[i])) return key;
    }
    return 'mix';
  }
  class Radio {
    static album=album.tracks;
    static night=album.night;
    static classics=album.classic;
    static sketches=sketches;
    static windows=sources.get('windows');
    static all=sources.get('all');
    static limit=limit;
    static duration=duration;
    static find(id){ return typeof id==='string'?unpack(id):undefined; }
    static unpack=unpack;
    constructor(state,taste) {
      this.taste=taste;
      // Old links, ratings and paused queues still refer to the short
      // sketches. The new arrangements have their own eight permanent IDs.
      const old=state?.source==='classic'&&Array.isArray(state.items)&&
        state.items.slice(0,limit).some(id=>builtins.get(id)?.source==='sketches');
      const key=old?'sketches':state?.source;
      const current=recover(state,sources.get(key));
      this.items=current?.items??album.tracks.slice();
      this.index=current?.index??0;
      this.position=current?.position??0;
      this.source=current?sourceOf(this.items,key):'album';
      this.savedMix=recover(state?.mix);
      // When the source tag itself is damaged, keep both lists available.
      if (this.source==='mix' && this.savedMix) this.source='shared';
      this.repeat=state?.repeat===true;
      this.autoplay=state?.autoplay!==false;
      this.paused=state?.paused===true;
      this.extend();
    }
    get current(){return this.items[this.index];}
    get length(){return this.items.length;}
    get total(){return this.items.reduce((t,item)=>t+duration(item),0);}
    get hasMix(){return this.source==='mix'||!!this.savedMix;}
    get collection(){return this.source==='all'?builtins.get(this.current.id).source:this.source;}
    get name(){return {wave:'Радио',liked:'Избранное',recent:'История',all:'Архив',night:album.nightName,album:album.name,
      classic:album.classicName,sketches:'Эскизы',windows:album.windowsName,mine:'Мои системы',mix:'Моя очередь',shared:'Подборка'}[this.source];}
    get albumName(){return this.collection==='album'?album.name:this.collection==='windows'?album.windowsName:this.name;}
    serialize(active) {
      const state={source:this.source,items:pack(this.items),index:this.index,repeat:this.repeat,
        autoplay:this.autoplay,paused:this.paused,position:this.position,active};
      if (this.savedMix) state.mix={items:pack(this.savedMix.items),index:this.savedMix.index};
      return state;
    }
    pick(i) {
      if (!Number.isInteger(i)||!this.items[i]) return false;
      this.index=i;
      this.position=0;
      this.extend();
      return true;
    }
    // Keep eight steps back and three ahead. The history in Taste is longer
    // and independent. Refilling never replaces a scheduled first beat.
    extend(replace=false) {
      if (this.source!=='wave'||!this.taste) return;
      if (replace) this.items.length=this.index+1;
      if (this.index>8) {
        this.items.splice(0,this.index-8);
        this.index=8;
      }
      while (this.length<this.index+4) this.items.push(this.taste.next(this.items.slice().reverse()));
    }
    tune(first) {
      if (!this.taste||first&&!C?.read(first.id)) return false;
      return this.select('wave',[first?Radio.find(first.id):this.taste.next()]);
    }
    upcoming(step=1) {
      if (this.source==='wave'&&this.taste) return S.clamp(this.index+step,0,this.length-1);
      return S.mod(this.index+step,this.length);
    }
    cue() {
      const index=this.repeat?this.index:this.upcoming();
      const {beats,score}=this.items[index];
      return {index,beats,score:S.clone(score)};
    }
    select(source,items,index=0) {
      if (!Number.isInteger(index)||!items?.[index]) return false;
      if (items.length>limit) {
        items=items.slice(index).concat(items.slice(0,index)).slice(0,limit);
        index=0;
      }
      if (source==='mix') this.savedMix=null;
      else if (this.source==='mix') this.savedMix={items:this.items,index:this.index};
      this.source=source;
      this.items=items.slice();
      this.repeat=false;
      return this.pick(index);
    }
    load(key,library=[]) {
      if (key==='mix') {
        const mix=this.source==='mix'?this:this.savedMix;
        return !!mix && this.select(key,mix.items,mix.index);
      }
      if (key==='mine' && Array.isArray(library)) {
        return this.select(key,library.slice(0,limit).map(score=>unpack({score})).filter(Boolean));
      }
      const catalogue=sources.get(key);
      return !!catalogue && this.select(key,catalogue.slice());
    }
    mixCode() {
      return this.items.every(t=>t.id)?this.items.map(t=>t.id).join(','):null;
    }
    openMix(code) {
      if (typeof code!=='string') return false;
      return this.importList({orbita:1,queue:code.split(',',limit+1)});
    }
    exportList() {
      return JSON.stringify({orbita:1,queue:pack(this.items)});
    }
    importList(data) {
      if (!data || typeof data!=='object' || Array.isArray(data) || Object.keys(data).length!==2 ||
          data.orbita!==1 || !Array.isArray(data.queue) || !data.queue.length || data.queue.length>limit) return false;
      const items=Array.from(data.queue,unpack);
      return items.every(Boolean) && this.select('shared',items);
    }
    link(id) {
      const entry=builtins.get(id);
      if (!entry&&C?.read(id)) {
        const track=Radio.find(id);
        return this.taste?this.tune(track):this.select('shared',[track]);
      }
      if (!entry) return false;
      if (!this.items.includes(entry.track) && !this.load(entry.source)) return false;
      this.repeat=false;
      return this.pick(this.items.indexOf(entry.track));
    }
    add(score) {
      return this.append({score});
    }
    edited() {
      this.source='mix';
      this.savedMix=null;
    }
    append(item,next=false) {
      if (this.length>=limit) return false;
      const row=unpack(item);
      if (!row) return false;
      this.items.splice(next?this.index+1:this.length,0,row);
      this.edited();
      return true;
    }
    only() {
      if (this.length<2) return false;
      this.items=[this.current];
      this.index=0;
      this.edited();
      return true;
    }
    remove(i) {
      if (this.length<2||!Number.isInteger(i)||!this.items[i]) return false;
      this.items.splice(i,1);
      this.edited();
      if (i<this.index) this.index--;
      else if (i===this.index) this.pick(i%this.length);
      return true;
    }
    move(i,j) {
      if (![i,j].every(k=>Number.isInteger(k)&&this.items[k])||i===j) return false;
      const count=this.index;
      this.items.splice(j,0,this.items.splice(i,1)[0]);
      if (count===i) this.index=j;
      else this.index+=Number(j<=count&&count<i)-Number(i<count&&count<=j);
      this.edited();
      return true;
    }
    shuffle(random=Math.random) {
      if (this.length<2) return;
      const previous=this.items.slice();
      this.move(this.index,0);
      for (let i=this.length-1;i>1;i--) {
        const j=1+Math.floor(random()*i);
        [this.items[i],this.items[j]]=[this.items[j],this.items[i]];
      }
      if (this.length>2 && this.items.every((t,i)=>t===previous[i])) this.move(1,2);
      this.repeat=false;
      this.edited();
    }
  }
  return Radio;
});
