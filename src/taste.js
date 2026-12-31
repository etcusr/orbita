/* Ratings stay on this device. The recommendation model reads musical
   features, never the spelling of a title or a listener's identity. */
(function(root,factory){
  if (typeof module!=='undefined') module.exports=factory(require('./score.js'),require('./composer.js'),require('./radio.js'));
  else root.OrbitaTaste=factory(root.OrbitaScore,root.OrbitaComposer,root.OrbitaRadio);
})(globalThis,(S,C,Radio)=>{
  'use strict';
  const rooms={transit:0,citrus:2,magnet:3,snow:4,tides:5,water:1,kite:5,balcony:4,beacon:3,polar:1,
    tram:0,windows:2,roofs:4,lamps:2,cassiopeia:1,garden:5,perseids:3,frost:1,eclipse:1,helios:5,light:1,midnight:0,
    nova:0,iris:4,meteor:3,rime:1,umbra:3,corona:5,gold:1,hour:2};
  const maxRatings=1500, maxHistory=60;
  const plain=obj=>obj&&typeof obj==='object'&&!Array.isArray(obj);
  const featureCache=new WeakMap();
  const identity=t=>t?.id||JSON.stringify(S.validate(t.score));
  const pack=t=>t.id||{score:S.clone(t.score)};
  const same=(a,b)=>a===b||identity(a)===identity(b);
  // A cello can carry the tune in Eclipse even though it is normally a
  // backing part. The r1 arranger already has a separate low lead register.
  const playable=new Set([3,...C.rooms.flatMap(r=>r.voices)]);
  function roomFor(meter,bpm,lead) {
    if (meter===3) return 4;
    if (lead===19) return 1;
    if (bpm<=122&&(lead===17||lead===16&&bpm>=93)) return 2;
    return bpm>=108?3:bpm<=75?1:lead===9?2:[4,11,5,18].includes(lead)?5:0;
  }
  function features(track) {
    const direct=C.read(track.id);
    if (direct) return direct;
    if (featureCache.has(track)) return featureCache.get(track);
    const s=track.score,m=s.meter||4;
    const all=S.events(s,0,Math.min(track.beats,64)).filter(e=>e.voice!==15);
    const leadTracks=s.planets.map(p=>{
      const notes=all.filter(e=>e.id===p.id);
      const variety=new Set(notes.map(e=>e.midi)).size;
      const weight=notes.reduce((sum,n)=>sum+n.velocity*(n.midi>=57?1:.22),0);
      return {notes,voice:p.voice,weight:weight*(1+Math.min(variety,10))};
    }).sort((a,b)=>b.weight-a.weight);
    const chosen=leadTracks[0];
    const solo=chosen&&chosen.notes.length>2&&chosen.weight>0&&new Set(chosen.notes.map(e=>e.midi)).size>1;
    const lead=chosen?.weight>0&&playable.has(chosen.voice)?chosen.voice:8;
    const room=rooms[track.id]??roomFor(m,s.bpm,lead);
    const melody=solo?chosen.notes:all.filter(e=>e.midi>=54);
    const start=melody.length?Math.floor(melody[0].beat/m)*m:0;
    let rhythm=0;
    for(const n of melody) {
      const slot=Math.round((n.beat-start)*2);
      if (slot>=m*2) break;
      rhythm|=1<<slot;
    }
    const contour=[];
    for(const n of melody) {
      const prev=contour.at(-1);
      if (!prev||Math.abs(n.beat-prev.beat)>.125) contour.push(n);
      else if(n.midi>prev.midi) contour[contour.length-1]=n;
      if (contour.length>=4) break;
    }
    let shape=0;
    for(let i=0;i<3;i++) {
      const change=contour[i+1]?contour[i+1].midi-contour[i].midi:[2,-3,1][i];
      const step=Math.sign(change)*(Math.abs(change)>3?2:1);
      shape+=(step+2)*5**i;
    }
    if (!rhythm||!(rhythm&(rhythm-1))) rhythm=m===3?21:85;
    const result={room,bpm:s.bpm,scale:s.scale,key:s.key,lead,rhythm,shape,
      changes:({transit:0,citrus:5,magnet:1,snow:3,tides:0})[track.id]??(s.key+room)%8,
      groove:Math.floor(s.bpm/3)%6};
    featureCache.set(track,result);
    return result;
  }
  function similarity(a,b) {
    let tune=0;
    for(let d=1;d<=25;d*=5) tune+=Math.abs(Math.floor(a.shape/d)%5-Math.floor(b.shape/d)%5);
    let common=0,total=0;
    for(let bit=1;bit<256;bit*=2) {
      if ((a.rhythm|b.rhythm)&bit) total++;
      if ((a.rhythm&b.rhythm)&bit) common++;
    }
    return .26*(a.room===b.room)+.19*(a.lead===b.lead)+.14*(a.scale===b.scale)+
      .14*Math.max(0,1-Math.abs(a.bpm-b.bpm)/32)+.10*common/Math.max(1,total)+
      .09*(1-tune/12)+.05*(a.changes===b.changes)+.03*(a.groove===b.groove);
  }
  // Strong affinity keeps one recognisable rhythmic or melodic gesture.
  // Never transplant the entire performance. Multiple independent choices
  // (tonic, chords, answers, orchestration and dynamics) remain free.
  function vary(base,anchor,rng,close) {
    const lock=close?.91:.64;
    // A listener can take a favourite's phrasing into another style. Keep
    // that room's tempo and instrumentation when the original would not fit.
    const sameRoom=base.room===anchor.room, group=C.rooms[base.room];
    if (rng()<lock&&(sameRoom||group.voices.includes(anchor.lead))) base.lead=anchor.lead;
    if (rng()<lock&&(sameRoom||group.modes.includes(anchor.scale))) base.scale=anchor.scale;
    if (rng()<lock) {
      const bpm=anchor.bpm+rng.int(-8,8);
      if (sameRoom||bpm>=group.bpm[0]&&bpm<=group.bpm[1]) base.bpm=S.clamp(bpm,48,148);
    }
    if (rng()<.35) base.key=anchor.key;
    if (rng()<.43) base.changes=anchor.changes;
    if (rng()<.53) base.groove=anchor.groove;
    if (rng()<lock) base.rhythm=(anchor.rhythm&(base.room===4?63:255))||base.rhythm;
    if (rng()<lock) base.shape=anchor.shape;
    return base;
  }
  function seed() {
    return Math.floor(Math.random()*4294967296)>>>0;
  }
  class Taste {
    static features=features;
    static similarity=similarity;
    static same=same;
    static pack=pack;
    static get maxRatings(){return maxRatings;}
    constructor(state) {
      this.votes=new Map();
      this.recent=[];
      this.room=-1;
      this.discovery=35;
      this.focus=null;
      if (state) this.restore(state);
    }
    get likes(){return [...this.votes.values()].reverse().filter(v=>v.sign===1).map(v=>v.track);}
    get negatives(){return [...this.votes.values()].reverse().filter(v=>v.sign===-1).map(v=>v.track);}
    value(track){return this.votes.get(identity(track))?.sign||0;}
    rate(track,sign) {
      if(!track||![-1,0,1].includes(sign)) return false;
      track=Radio.unpack(track.id||{score:track.score});
      if(!track) return false;
      const key=identity(track);
      if(sign&&this.votes.size>=maxRatings&&!this.votes.has(key)) return false;
      this.votes.delete(key);
      if (sign) this.votes.set(key,{track,sign});
      if (sign===-1&&this.focus&&same(this.focus,track)) this.focus=null;
      return true;
    }
    remember(track) {
      if (!track.id||this.recent[0]?.id===track.id) return;
      this.recent=[track,...this.recent.filter(t=>t.id!==track.id)].slice(0,maxHistory);
    }
    serialize() {
      return {orbita:1,station:1,room:this.room,discovery:this.discovery,
        focus:this.focus?pack(this.focus):null,history:this.recent.map(t=>t.id),
        ratings:[...this.votes.values()].map(({track,sign})=>[pack(track),sign])};
    }
    // Parse in isolation. An invalid backup cannot partially replace votes,
    // copy private fields from an imported score or change the current song.
    restore(data) {
      if (!plain(data)||data.orbita!==1||data.station!==1||!Number.isInteger(data.room)||
        data.room< -1||data.room>=C.rooms.length||!Number.isInteger(data.discovery)||
        data.discovery<0||data.discovery>100||!Array.isArray(data.ratings)||data.ratings.length>maxRatings||
        !Array.isArray(data.history)||data.history.length>maxHistory) return false;
      const votes=new Map(),recent=[];
      const focus=data.focus===null?null:Radio.unpack(data.focus);
      if (data.focus!==null&&!focus) return false;
      for (const pair of data.ratings) {
        if (!Array.isArray(pair)||pair.length!==2||![-1,1].includes(pair[1])) return false;
        const track=Radio.unpack(pair[0]);
        if (!track||votes.has(identity(track))) return false;
        votes.set(identity(track),{track,sign:pair[1]});
      }
      for(const id of data.history) {
        const track=Radio.find(id);
        if (!track||recent.some(t=>t.id===id)) return false;
        recent.push(track);
      }
      if (focus&&votes.get(identity(focus))?.sign===-1) return false;
      Object.assign(this,{votes,recent,room:data.room,discovery:data.discovery,focus});
      return true;
    }
    // Draw and rank several candidates. Even exact matches cannot repeat a
    // rated seed, a recently heard title, or an upcoming song.
    next(upcoming=[],number=seed()) {
      const rng=C.random(number);
      const likes=this.likes.slice(0,120),neg=this.negatives.slice(0,120).map(features);
      const explicit=this.focus;
      const anchor=explicit||(!likes.length||rng()<this.discovery/100?null:rng.pick(likes));
      const reference=anchor&&features(anchor);
      const seen=[...upcoming,...this.recent];
      const skip=new Set(seen.map(t=>t.id));
      const previous=[...skip].map(C.read).filter(Boolean).slice(0,4);
      // Gradually favour an answering instrument during a run of solos.
      // A focused station still keeps the rhythm and character of its source.
      let run=0;
      while (run<previous.length&&previous[run].lead===previous[0].lead) run++;
      const name=t=>{const p=C.read(t.id);return p?C.title(p.seed):t.score.name;};
      const names=new Set(seen.map(name));
      if (explicit) {skip.add(explicit.id);names.add(name(explicit));}
      let best,score=-Infinity;
      for(let i=0;i<36;i++) {
        const randomRoom=rng.int(0,C.rooms.length-1);
        const room=this.room!==-1?this.room:reference&&rng()<(explicit?.95:.64)?reference.room:randomRoom;
        const p=C.fresh(rng.int(0,4294967295),room);
        if(reference) vary(p,reference,rng,!!explicit);
        const id=C.idFor(p);
        if (this.votes.has(id)||skip.has(id)||names.has(C.title(p.seed))) continue;
        const pull=reference?similarity(p,reference):0;
        const avoid=neg.reduce((n,x)=>Math.max(n,similarity(p,x)),0);
        let value=pull*(explicit?1.64:1)-Math.max(0,avoid-.34)*1.62+rng()*.27;
        if (run>=2&&p.lead===previous[0].lead) value-=.025*run*run;
        previous.forEach((prev,j)=>{
          const repeat=(prev.room===p.room&&this.room===-1?(reference?.10:.52):0)+
            (p.lead===prev.lead?.12:0)+(prev.changes===p.changes?.24:0)+
            (prev.rhythm===p.rhythm&&prev.shape===p.shape?.36:0);
          value-=repeat/(j+1)*(explicit?.37:1);
        });
        if (value>score) {score=value;best=id;}
      }
      // A stream still advances when all names in a tiny candidate batch
      // happened to be used. Do not waive identity or rating exclusions.
      if (!best) for(let d=0;!best;d++) {
        const candidate=C.idFor(C.fresh((number+d)>>>0,this.room<0?undefined:this.room));
        if (!this.votes.has(candidate)&&!skip.has(candidate)&&!names.has(C.title((number+d)>>>0))) best=candidate;
      }
      return Radio.find(best);
    }
    closest(track) {
      const x=features(track);
      let best=null,quality=0;
      for (const t of this.focus?[this.focus]:this.likes) {
        const value=similarity(x,features(t));
        if (value>quality&&!same(t,track)) {quality=value;best=t;}
      }
      return quality>.46?best:null;
    }
  }
  return Taste;
});
