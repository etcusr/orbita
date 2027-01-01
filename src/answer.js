/* A short reply played over the current score. The first note belongs to
   the gesture. Subsequent notes borrow attacks from the players on stage. */
(function(root,factory){
  if (typeof module!=='undefined') module.exports=factory(require('./score.js'));
  else root.OrbitaAnswer=factory(root.OrbitaScore);
})(globalThis,S=>{
  'use strict';
  const bells=[19,11,7,2];
  // Interval weights from unison through major seventh. Prefer octave,
  // thirds and fifth, with a second penalty for close register clashes.
  const colours=[2,-8,-.6,1.3,1.4,.85,-2.8,1.6,.6,1.1,.12,-7];
  return function OrbitaAnswer(score,beat,seed,beatsLimit=4) {
    if (!score?.planets?.length||!Number.isFinite(beat)||beat<0||!(beatsLimit>0)) return [];
    const second=60/score.bpm;
    const span=Math.min(beatsLimit,score.meter||4,2.6/second);
    const notes=S.events(score,Math.max(0,beat-16),beat+span);
    const voices=score.planets.filter(p=>!p.muted&&p.volume);
    const pitched=voices.filter(p=>p.voice!==15);
    const rows=pitched.length?pitched:voices.length?voices:score.planets;
    // Orbital notes have no explicit gate. Treat their first second
    // as harmonic context. Drums contribute rhythm, never pitch.
    const stop=e=>e.beat+(e.gate??1/second);
    const tones=notes.filter(e=>e.voice!==15&&stop(e)>beat-.45);
    let state=Math.imul(seed|0,0x9e3779b1) || 0x4f524254;
    const random=()=>{
      state^=state<<13;state^=state>>>17;state^=state<<5;
      return (state>>>0)/4294967296;
    };
    const free=bells.filter(v=>!pitched.some(p=>p.voice===v));
    const pool=free.length?free:bells;
    const voice=pool[Math.floor(random()**2*pool.length)];
    // Move against the upper line, then return to the opening register.
    const lead=tones.find(e=>e.midi>=56&&stop(e)>beat);
    const next=lead&&tones.find(e=>e.id===lead.id&&e.beat>lead.beat&&e.midi!==lead.midi);
    const sign=next?Math.sign(lead.midi-next.midi):random()<.5?1:-1;
    const centre=(voice===11?71:75)+Math.round(random()*4)-2;
    const height=4+random()*4;
    const count=S.clamp(Math.round(span*second/.37+3*random()-1.5),4,8);
    const step=span/(count+.55), starts=[0];
    // Land on a nearby played subdivision, including swing and human
    // timing. Keep a little more space for the final note to ring out.
    for(let i=1;i<count;i++) {
      const aim=i*step;
      let best=step*.31, at;
      for(const e of notes) {
        const d=Math.abs(e.beat-beat-aim);
        if(d<best){best=d;at=e.beat-beat;}
      }
      const grid=Math.round((beat+aim)*4)/4-beat;
      starts.push(at??(Math.abs(grid-aim)<best?grid:aim));
    }
    starts.push(span);
    const reply=[], key=S.scales[score.scale].intervals;
    for(let i=0;i<count;i++) {
      const t=beat+starts[i], u=i/(count-1), end=i===count-1;
      const gate=Math.min((starts[i+1]-starts[i])*(end?.83:.64), (end?.48:.29)/second);
      const target=centre+sign*height*(Math.sin(u*Math.PI)-.34);
      // A sustained bass or inner voice counts more than a passing note.
      // Keep chromatic colour only when the score itself supplies it.
      const chord=new Float64Array(12), owners=[], active=new Uint8Array(128);
      let sounding=0;
      for(const e of tones) {
        const overlap=Math.min(stop(e),t+gate)-Math.max(t,e.beat);
        if (overlap<-.45) continue;
        if (overlap>-.06/second) active[e.midi]=Math.max(active[e.midi],voice===e.voice?60:3);
        const power=(.35+e.velocity)*(e.midi<53?1.35:1)*
          (overlap>0?.46+.54*overlap/gate:.28*(1+overlap/.45));
        const pc=e.midi%12;
        if(overlap>0) sounding|=1<<pc;
        if(power>chord[pc]) {chord[pc]=power;owners[pc]=e.id;}
      }
      const previous=reply[i-1]?.midi;
      let best=-Infinity, midi;
      for(let m=64;m<=87;m++) {
        const pc=m%12, degree=key.indexOf(S.mod(m-score.key,12));
        if (m===previous||degree<0&&!(sounding&(1<<pc))) continue;
        const leap=i?Math.abs(m-previous):0;
        let merit=-.39*Math.abs(m-target)-.23*Math.abs(leap-3)-2.5*Math.max(0,leap-7);
        merit+=Math.min(1,chord[pc])*(end?5:3);
        if((end||!i&&!sounding)&&[0,2,4].includes(degree)) merit+=1.5;
        if(m===reply[i-2]?.midi) merit-=previous===reply[i-3]?.midi?5:2.4;
        for(let j=0;j<12;j++) merit+=colours[(pc+12-j)%12]*chord[j];
        merit-=active[m];
        if(active[m-1]||active[m+1]||active[m-13]||active[m+13]) merit-=40;
        merit+=random()*1.7;
        if (merit>best) {best=merit;midi=m;}
      }
      const owner=owners[midi%12]??rows[(i+(seed>>>0))%rows.length].id;
      const strength=Math.round((voice===2?47:57)*(1-.32*u)*(i%2?.87:1));
      reply.push({id:owner,midi,voice,offset:starts[i]*second,hold:gate*second,
        strength,velocity:strength/100,pan:(sign>0?u-.5:.5-u)*.62,beat:t,gate});
    }
    return reply;
  };
});
