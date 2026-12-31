/* A queue holds snapshots, never references to the working draft. Published
   pieces are stored as short ids so a mix can be restored across releases. */
(function(root,factory){
  if (typeof module!=='undefined') module.exports=factory(require('./score.js'),require('./album.js'));
  else root.OrbitaRadio=factory(root.OrbitaScore,root.OrbitaAlbum);
})(globalThis,(S,album)=>{
  'use strict';
  const limit=32;
  const classics=S.presets.map((score,i)=>({
    score,id:['cassiopeia','garden','perseids','frost','eclipse','helios','light','midnight'][i],
    beats:[96,72,96,48,72,96,72,64][i],
    colour:['#e9b879','#c7d994','#ddabd0','#84cff7','#ed8154','#f3ce88','#ffbbaf','#a996f2'][i]
  }));
  const builtins=new Map([...album.tracks,...classics].map(t=>[t.id,t]));
  const duration=track=>track.beats*60/track.score.bpm;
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
    if (typeof item==='string') return builtins.get(item);
    try { return custom(item?.score); } catch { return null; }
  }
  function decoded(list) {
    if (!Array.isArray(list)) return [];
    return list.slice(0,limit).map(unpack).filter(Boolean);
  }
  const sources={album:album.tracks,classic:classics};
  class Radio {
    static album=album.tracks;
    static classics=classics;
    static limit=limit;
    static duration=duration;
    static find(id){ return builtins.get(id); }
    constructor(state) {
      const entries=Array.isArray(state?.items)?state.items.slice(0,limit).map(unpack):[];
      const found=Number.isInteger(state?.index)&&entries[state.index];
      this.items=entries.filter(Boolean);
      if (!this.items.length) this.items=album.tracks.slice();
      this.index=found?entries.slice(0,state.index).filter(Boolean).length:0;
      this.repeat=state?.repeat===true;
      this.autoplay=state?.autoplay!==false;
      this.paused=state?.paused===true;
      this.position=found&&Number.isFinite(state?.position)&&state.position>=0&&state.position<this.current.beats?state.position:0;
    }
    get current(){return this.items[this.index];}
    get length(){return this.items.length;}
    get total(){return this.items.reduce((t,item)=>t+duration(item),0);}
    get source() {
      for (const [key,list] of Object.entries(sources)) {
        if (list.length===this.length && this.items.every((t,i)=>t===list[i])) return key;
      }
      return 'mix';
    }
    get name(){return {album:album.name,classic:'Классика',mix:'Моя очередь'}[this.source];}
    serialize(active) {
      return {items:this.items.map(t=>t.id||{score:S.clone(t.score)}),index:this.index,repeat:this.repeat,
        autoplay:this.autoplay,paused:this.paused,position:this.position,active};
    }
    pick(i) {
      if (!Number.isInteger(i)||!this.items[i]) return false;
      this.index=i;
      this.position=0;
      return true;
    }
    upcoming(step=1) {return S.mod(this.index+step,this.length);}
    cue() {
      const index=this.repeat?this.index:this.upcoming();
      const {beats,score}=this.items[index];
      return {index,beats,score:S.clone(score)};
    }
    load(key,library=[]) {
      let next=sources[key];
      if (key==='mine' && Array.isArray(library)) next=decoded(library.map(score=>({score})));
      if (!next?.length || !Array.isArray(next)) return false;
      this.items=next.slice();
      this.repeat=false;
      this.pick(0);
      return true;
    }
    link(id) {
      const row=builtins.get(id);
      if (!row) return false;
      if (!this.items.includes(row)) this.load(album.tracks.includes(row)?'album':'classic');
      this.pick(this.items.indexOf(row));
      this.repeat=false;
      return true;
    }
    add(score) {
      if (this.length>=limit) return false;
      const item=unpack({score});
      if (!item) return false;
      this.items.push(item);
      return true;
    }
    remove(i) {
      if (this.length<2||!Number.isInteger(i)||!this.items[i]) return false;
      this.items.splice(i,1);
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
    }
  }
  return Radio;
});
