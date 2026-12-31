/* A performance is ordinary editable notes, including percussion. Musical
   time is written in beats. Quantise only once, at 960 ticks per beat. */
(function(root,factory){
  if (typeof module!=='undefined') module.exports=factory(require('./score.js'));
  else root.OrbitaArrange=factory(root.OrbitaScore);
})(globalThis,S=>{
  'use strict';
  function key(value) {
    if (Number.isInteger(value)) return value;
    const match=/^([A-G])([b#]?)([1-7])$/.exec(value);
    if (!match) throw Error('Pitch '+value);
    return 12+12*Number(match[3])+[9,11,0,2,4,5,7][match[1].charCodeAt(0)-65]+
      (match[2]==='#'?1:match[2]==='b'?-1:0);
  }
  class Arrange {
    static key=key;
    constructor({name,id,bpm,scale,key,space,colour,players,meter=4,bars}) {
      const length=meter*bars;
      if (!S.loopLengths.includes(length)) throw RangeError('Length '+length);
      this.id=id;
      this.colour=colour;
      this.bars=bars;
      const periods=meter===3?[12,12,24,16,24,32,24,32]:[8,12,16,16,24,32,24,32];
      const planets=players.map(([voice,degree,volume,drum],id)=>{
        const period=periods[id];
        const offset=period*[.59,.04,.32,.88,.67,.23,.47,.95][id];
        return {...S.createPlanet(id),voice,degree,volume,period,offset,hits:[],
          ...(drum===undefined?{}:{drum})};
      });
      this.score={name,bpm,scale,key,space,meter,planets,loop:{...S.createLoop(),grid:0,length}};
    }
    at(row,beat,note,strength,gate) {
      const s=this.score, p=s.planets[row], midi=key(note);
      const n={id:row,beat:Math.round(beat*960)/960,strength:S.clamp(Math.round(strength),1,100)};
      if (p.voice===15) n.drum=midi;
      else n.shift=midi-S.midi(s,p.degree);
      if (gate!=null) n.gate=S.clamp(Math.round(gate*960)/960,1/32,16);
      s.loop.notes.push(n);
    }
    // A dot rests for an eighth. A dash extends the previous note. Slashes
    // subdivide the eighth, and !, ~ and * mean accent, ghost and staccato.
    line(row,bar,text,level=90,{swing=0,lag=0,shift=0,legato=.88}={}) {
      let active;
      const width=this.score.meter;
      const flush=()=>{
        if (active) this.at(row,active.t,active.key,active.v,active.length*active.hold);
      };
      for (const phrase of text.trim().split('|')) {
        const slots=phrase.trim().split(/\s+/);
        if (slots.length!==width*2) throw Error(this.id+' #'+(bar+1)+' · '+phrase);
        slots.forEach((unit,i)=>{
          const on=bar*width+i*.5+(i%2?swing:0);
          const parts=unit.split('/'), len=(.5+(i%2?-swing:swing))/parts.length;
          parts.forEach((token,j)=>{
            if (token==='-'&&active) {active.length+=len;return;}
            flush();
            active=null;
            if (token==='.') return;
            const weight=token.includes('!')?1.12:token.includes('~')?.63:j?.78:i%2?.87:i%4?.94:1;
            active={key:key(token.replace(/[!~*]/g,''))+shift,t:on+j*len+lag,
              v:level*weight,hold:token.includes('*')?.49:legato,length:len};
          });
        });
        bar++;
      }
      flush();
    }
    // Timing follows the played half-beat, including the subdivisions
    // in the swung half. Capital letters denote the accented strokes.
    kit(row,bar,pattern,level=90,swing=0,lag=0) {
      const source=pattern.replace(/\s/g,'');
      if (source.length!==this.score.meter*4) throw Error('Drums #'+(bar+1)+' · '+source);
      for (const [i,c] of [...source].entries()) {
        if (c==='.') continue;
        const id='kshorcmy'.indexOf(c.toLowerCase());
        const time=bar*this.score.meter+i/4+swing*[0,.5,1,.5][i%4];
        const weight=c===c.toLowerCase()?(i%2?.44:.64):1;
        this.at(row,time+lag,S.drums[id],weight*level);
      }
    }
    finish() {
      const score=S.validate(this.score);
      score.loop.grid=.25;
      return {id:this.id,score,colour:this.colour,beats:score.loop.length};
    }
  }
  return Arrange;
});
