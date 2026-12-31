/* Arrange camera changes in musical time. Only read the score. No renderer
   or browser APIs here, and no timers to drift during pauses and skips. */
(function(root,factory){
  if (typeof module!=='undefined') module.exports=factory(require('./score.js'));
  else root.OrbitaDirector=factory(root.OrbitaScore);
})(globalThis,S=>{
  'use strict';
  const timing={
    music:[10,16,24],
    quick:[6,9,13],
    slow:[21,31,45]
  };
  const periods=[...Object.keys(timing),'track'];
  function arrange(track,mode='music') {
    const {score,beats}=track, meter=score.meter||4;
    const rate=score.bpm/60;
    if(!periods.includes(mode)||mode==='track')return [];
    const [min,ideal,max]=timing[mode];
    if(beats<2*min*rate) return [];
    const n=Math.ceil(beats/meter);
    const bars=Array.from({length:n},()=>({voices:new Float32Array(8),attack:0}));
    // Compare entrances, falling dynamics and attacks on each downbeat.
    // Quantise only the camera's reading of a hand-played onset.
    for(const ev of S.events(score,0,beats)) {
      const i=Math.min(n-1,Math.floor((ev.beat+.075)/meter));
      const b=bars[i];
      b.voices[ev.id]+=ev.velocity*ev.velocity;
      if(ev.beat-i*meter<.28)b.attack+=ev.velocity;
    }
    const accents=bars.map(({voices,attack},i)=>{
      if(!i)return 0;
      const prev=bars[i-1].voices;
      let change=0,total=1;
      for(let j=0;j<8;j++){
        change+=Math.abs(voices[j]-prev[j]);
        total+=voices[j]+prev[j];
      }
      const phrase=i%8===0?.85:i%4===0?.66:i%2===0?.22:0;
      return phrase+Math.min(.46,attack*.14)+Math.min(.7,1.3*change/total);
    });
    // Work back from the final cadence, so the last shot also has room to
    // breathe. A strong change of instrumentation can move a cut by a bar.
    const gains=new Float64Array(n+1),next=new Uint16Array(n+1);
    for(let i=n-1;i>=0;i--){
      gains[i]=-Infinity;
      for(let j=i+1;j<=n;j++){
        const span=(Math.min(beats,j*meter)-i*meter)/rate;
        if(span>max&&j>i+1) break;
        if(span<min)continue;
        const gain=gains[j]+(j===n?0:accents[j]-1.12)-5.8*((span-ideal)/ideal)**2;
        if(gain>gains[i]) {gains[i]=gain;next[i]=j;}
      }
    }
    const cuts=[];
    for(let j=next[0];j&&j<n;j=next[j])cuts.push(j*meter);
    return cuts;
  }
  // Prefer a new melodic part in this phrase. Return to the player's own
  // planet choices whenever the scene is controlled by hand.
  function subject(track,from,to,previous) {
    const {score}=track;
    const weights=new Float32Array(8);
    for(const ev of S.events(score,from,to)){
      const range=ev.midi>56?.9:.5;
      weights[ev.id]+=ev.velocity*(ev.voice===15?.12:range)*(1+Math.min(1,ev.hold||0));
    }
    return score.planets.map(p=>p.id).filter(id=>id!==previous)
      .sort((a,b)=>weights[b]-weights[a])[0]??score.planets[0].id;
  }
  return {periods,arrange,subject};
});
