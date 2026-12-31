/* A station builds a new, editable 24-bar piece, not an audio collage.
   All choices are frozen in a versioned short id so the exact performance
   can be reopened in either language without a server or a listener profile. */
(function(root,factory){
  if (typeof module!=='undefined') module.exports=factory(require('./score.js'),require('./arrange.js'));
  else root.OrbitaComposer=factory(root.OrbitaScore,root.OrbitaArrange);
})(globalThis,(S,A)=>{
  'use strict';
  const rooms=[
    {name:'После дождя',colour:'#e29a76',bpm:[77,96],voices:[8,8,7,0,11,16,18],modes:[0,0,1,2]},
    {name:'Невесомость',colour:'#95bbe9',bpm:[57,79],voices:[5,7,8,2,0,19],modes:[1,3,0,1]},
    {name:'Джаз-клуб',colour:'#eccb72',bpm:[93,122],voices:[9,7,9,8,5,16,17,17],modes:[1,2,1,0]},
    {name:'Неон',colour:'#cb9edb',bpm:[108,133],voices:[14,8,14,4,0,17],modes:[0,2,0,1]},
    {name:'Вальс',colour:'#deafaf',bpm:[66,94],voices:[10,0,5,9,10,19,18],modes:[0,1,0,3]},
    {name:'Острова',colour:'#8fd6bb',bpm:[81,103],voices:[11,5,4,8,7,16,18,18],modes:[1,2,3,1]}
  ];
  const adjectives=['Янтарное','Дальнее','Полярное','Медное','Последнее','Синее','Лунное','Тихое',
    'Летнее','Серебряное','Первое','Скрытое','Лёгкое','Алое','Дневное','Бумажное','Лиловое',
    'Ночное','Тёплое','Новое','Медленное','Нежное','Ясное','Ледяное','Золотое','Звёздное','Солнечное',
    'Встречное','Сонное','Дымчатое','Зимнее','Тайное'];
  const nouns=['эхо','небо','море','окно','письмо','утро','лето','пламя','солнце','озеро','стекло','течение',
    'касание','сияние','облако','кольцо','созвездие','поле','чудо','крыло','время','дыхание','зеркало','светило',
    'затмение','перо','кино','движение','свидание','молчание','отражение','путешествие'];
  const masks=[[85,165,73,77,105,82],[17,33,69,41,81,133],[170,173,149,106,82,109],
    [83,149,81,166,45,165],[17,21,13,9,37,19],[85,149,83,73,153,42]];
  const title=seed=>{
    const v=Math.imul(seed^(seed>>>11),0x6da29315)>>>0;
    return adjectives[v%32]+' '+nouns[(v>>>12)%32];
  };
  function random(seed) {
    let n=seed>>>0;
    const value=()=>{
      n=(n+0x6d2b79f5)>>>0;
      let x=Math.imul(n^(n>>>15),1|n);
      x^=x+Math.imul(x^(x>>>7),61|x);
      return ((x^(x>>>14))>>>0)/4294967296;
    };
    value.pick=list=>list[Math.floor(value()*list.length)];
    value.int=(lo,hi)=>lo+Math.floor(value()*(hi-lo+1));
    return value;
  }
  const limits={
    seed:[0,4294967295,7],room:[0,5,1],key:[0,11,1],scale:[0,3,1],bpm:[48,148,2],
    lead:[0,19,1],changes:[0,7,1],rhythm:[1,255,2],shape:[0,124,2],groove:[0,5,1]
  };
  const idFor=p=>'r1'+Object.entries(limits).map(([field,[,,digits]])=>
    p[field].toString(36).padStart(digits,'0')).join('');
  function read(id) {
    if(typeof id!=='string'||!/^r1[a-z0-9]{19}$/.test(id)) return null;
    const p={}; let i=2;
    for(const [field,[min,max,digits]] of Object.entries(limits)) {
      const n=parseInt(id.slice(i,i+digits),36);
      if (n<min||n>max) return null;
      p[field]=n;
      i+=digits;
    }
    // The single base-36 lead digit has space for g..j. Keep f for drums.
    if (p.lead===15 || p.room===4 && p.rhythm>63) return null;
    return p;
  }
  function fresh(seed,room) {
    const rng=random(seed);
    room??=rng.int(0,5);
    const group=rooms[room];
    return {seed:seed>>>0,room,key:rng.pick([0,2,4,5,7,9,10,3]),scale:rng.pick(group.modes),
      bpm:rng.int(...group.bpm),lead:rng.pick(group.voices),changes:rng.int(0,7),
      rhythm:rng.pick(masks[room]),shape:rng.pick([16,88,21,28,95,101,15,80,40,58,98]),groove:rng.int(0,5)};
  }
  // Root movement is written in scale degrees. A section has two related
  // phrases. A contrasting middle eight turns back towards the tonic.
  const major=['0415 3040','5104 5314','0340 5314','1640 3254','5340 3140','0354 2514','3205 1304','0514 3410'];
  const minor=['0536 5304','0356 3014','5602 5360','0326 5634','3056 2104','0504 3526','0623 5364','2053 2640'];
  const bridges=['2345 3144','5253 0614','3052 3514','1460 5234','3025 0364','5302 5634'];
  const fold=(n,lo)=>lo+S.mod(n-lo,12);
  const close=(n,target)=>fold(n,target-6);
  const bits=(m,size)=>Array.from({length:size},(_,i)=>i).filter(i=>(m>>>i)&1);
  const leadLevel=[88,48,57,79,64,90,58,78,94,84,67,62,70,53,78,0,86,81,84,87];
  // Only new lead codes opt into these registers and articulations. A saved
  // r1 performance always keeps its original players and random draw order.
  const solos={
    16:{shift:-3,on:.94,off:.88,accent: 1,seconds:2.40}, // rounded brass
    17:{shift:-7,on:.84,off:.78,accent: 9,seconds:2.12}, // accented upbeats
    18:{shift:-5,on:.93,off:.58,accent:-4,seconds:1.75}, // damped upstrokes
    19:{shift: 6,on:.80,off:.69,accent:-1,seconds:1.60}  // space for the bell
  };
  const inRange=(n,lo,hi)=>{
    while (n<lo) n+=12;
    while (n>hi) n-=12;
    return n;
  };
  function compose(id) {
    const p=read(id);
    if (!p) return null;
    const {seed,room,key,scale,bpm,lead,rhythm,changes,shape,groove}=p;
    const rng=random(seed^0x39a712be), meter=room===4?3:4, width=meter*2;
    const minorKey=scale===0||scale===2, dance=room===3, jazz=room===2, air=room===1, waltz=room===4, island=room===5;
    const solo=solos[lead], shift=solo?.shift??0;
    const level=leadLevel[lead]+(dance&&lead===17?7:0);
    const second=rng.pick([[11,7,4],[2,11,1],[7,4,8],[4,8,11],[0,2,8],[11,7,8]][room].filter(v=>v!==lead));
    const kit=!air&&!waltz;
    const players=[
      [lead,9+Math.round(shift*7/12),level],[second,11,Math.round(leadLevel[second]*.72)],[jazz?8:12,4,jazz?47:41],
      [waltz?0:dance?12:8,2,46],[island?1:dance?4:waltz?1:8,0,island||waltz?27:dance?34:49],
      [air||waltz?3:jazz||island?6:13,-7,air?43:waltz?52:58],
      ...(kit?[[15,7,dance?75:jazz?49:island?38:61,36],[15,6,dance?36:jazz?32:island?26:36,dance?39:42]]:
        [[waltz?8:1,-3,waltz?42:25],[2,14,35]])
    ];
    if (solo && (jazz||island) && lead!==18) players[4]=[18,0,jazz?47:39];
    if (lead===19 && (air||waltz)) players[7]=[5,14,42];
    const a=new A({id,name:title(seed),bpm,colour:rooms[room].colour,key,scale,space:[30,57,19,24,46,38][room]+rng.int(-4,4),
      bars:24,meter,players});
    a.score.seed=seed;
    const degrees=([...(minorKey?minor:major)[changes],...rng.pick(bridges),...(minorKey?minor:major)[changes]])
      .filter(n=>n!==' ').map(Number);
    degrees[22]=minorKey?rng.pick([4,6,3]):rng.pick([4,3,4]);
    degrees[23]=0;
    const degree=n=>S.midi(a.score,n);
    const swing=jazz?[.072,.106,.017][groove%3]:room===0?.033:island?.016:0;
    const phrase=bits(rhythm,width);
    const reply=bits(rng.pick(masks[room]),width);
    const motion=Array.from({length:3},(_,i)=>Math.floor(shape/5**i)%5-2);
    const direction=[rng.pick([-1,1]),rng.pick([1,1,2,-1]),rng.pick([-1,-2,1])];
    const start=rng.pick([64,66,67,68,71])+shift;
    const answer=rng.pick([1,-1,2,-2]);
    const exchange=rng.pick([2,4,5]);
    const variation=bits(rng.pick(masks[room]),width);
    const turnaround=rng.pick([0,2,4]);
    const rise=rng.pick([1,3,4,6]);
    let last=fold(degree(rng.pick([0,2,4])),60+shift);
    const motifs=[];
    const bassStarts=[34,35,37,32,36,35];
    const plan=[];
    for (const [i,r] of degrees.entries()) {
      // The bass moves by roots. Inner harmony voices use close inversions.
      const triad=[r,r+2,r+4];
      const dominant=scale===0&&r===4&&[7,15,22].includes(i);
      const tone=n=>degree(n)+(dominant&&S.mod(n,7)===6?1:0);
      const bass=fold(tone(r),bassStarts[room]);
      const low=fold(tone(r+2),49);
      const mid=fold(tone(r+4),low+1);
      const seventh=(jazz||room===0||air)&&i!==23;
      const high=fold(tone(r+(seventh?6:7)),mid+1);
      plan.push({r,triad,tone,bass,low,mid,high});
    }
    for (let i=0;i<24;i++) {
      const t=i*meter, bridge=i>=8&&i<16, lift=i>=16&&i<22;
      const sparse=i<2||bridge&&i<10||i>=22, end=i===23, bar=i%8;
      const {r,triad,tone,bass,low,mid,high}=plan[i];
      const tones=triad.map(tone);
      const fifth=fold(tone(r+4),bass-5);
      const pulse=s=>t+s/2+(s%2?swing:0);
      // The first phrase establishes an interval contour. Its answer uses
      // new pitches with a related attack pattern. On return quote the head,
      // then vary its ending so the final phrase resolves to the tonic.
      let slots=bar%2?[...reply]:[...phrase];
      if (bridge) slots=bits(masks[room][(groove+bar)%6],width);
      if ((!bridge&&bar===5)||(lift&&bar>=3)||(bar===2&&answer<0)) slots=[...variation];
      const gap=(bar===3||bar===7||bar===1||bridge&&bar===2)&&!end;
      if (gap) slots=slots.filter(j=>j<=width-3);
      if (!gap&&(bar===2||bar===6)) slots.push(width-1);
      if (!slots.length||end) slots=[0];
      if (i===0||i===8||i===16) slots[0]=0;
      slots=[...new Set(slots)].sort((x,y)=>x-y);
      // The second voice occasionally takes over the middle or the end of
      // a phrase. Leave its melodic line in front, with no doubled attack.
      const handoff=bridge&&(bar===exchange||bar===exchange+1)||lift&&bar===5;
      const main=[];
      for (const [j,slot] of slots.entries()) {
        const accent=j===0||slot===meter||j===slots.length-1;
        const steps=bridge?direction:motion;
        const step=(bar%2&&j===0?answer:steps[j%3])||((bar+j)%2?1:-1);
        let target=last+[0,2,4][Math.abs(step)]*Math.sign(step)+(bridge?1:0);
        if (!j&&bar===0) target=bridge?71+shift:start;
        if (i===4&&!j) target=start+rise;
        if (i===21&&!j) target=close(tone(r+turnaround),start+3);
        if (target<60+shift) target+=6;
        if (target>75+shift) target-=7;
        const chord=accent?tones:[...tones,tone(r+1),tone(r+3),tone(r+5)];
        const options=chord.map(n=>close(n,target)).sort((x,y)=>
          (Math.abs(x-target)+(x===last?3:0))-(Math.abs(y-target)+(y===last?3:0)));
        let midi=options[0];
        if (i<8&&bar>=4&&motifs[bar-4]?.[j]!==undefined&&bar<7) {
          const aim=motifs[bar-4][j]+(bar===6?rise:answer);
          midi=chord.map(n=>close(n,aim)).sort((x,y)=>Math.abs(x-aim)-Math.abs(y-aim))[0];
        }
        if (lift&&bar<3&&motifs[bar]?.[j]!==undefined) midi=motifs[bar][j];
        if (end) midi=fold(tone(0),59+shift);
        midi=inRange(midi,lead===3||lead===6?48:59+shift,lead===3||lead===6?65:lead===9?73:77+shift);
        last=midi;
        main.push(midi);
        const length=(slots[j+1]??(gap?width-2:width))-slot;
        let duration=end?meter*.78:Math.max(.19,.5*length*(waltz||air?.95:jazz?.73:.84)-(slot%2?swing:0));
        let v=(j===0?91:slot%2?70:82)+(lift?5:bridge&&lead===10?-13:bridge?-5:0)+rng.int(-4,4);
        if (solo&&!handoff) {
          const span=pulse(slot+length)-pulse(slot);
          const gate=gap&&j===slots.length-1 ? .67 : slot%2?solo.off:solo.on;
          duration=Math.min(solo.seconds*bpm/60,end?duration:span*gate);
          if (slot%2) v+=solo.accent;
        }
        a.at(handoff?1:0,pulse(slot)+(slot===0?0: .007+rng()*.012),midi,handoff?v*1.17:v,duration);
      }
      if (i<8) motifs.push(main);
      const weight=sparse?.78:lift?1:.9;
      const add=(line,at,key,v,g)=>a.at(line,t+at,key,v*weight,g);
      if (gap) {
        const row=handoff?0:1;
        const midline=fold(tone(r+2),60+(handoff?shift:0));
        const answerPitch=close(tone(r+(bar===3?4:0)),midline+answer);
        const pitch=solo&&handoff?inRange(answerPitch,59+shift,77+shift):answerPitch;
        if ((bar===7&&air)||(bar===1&&waltz)) add(row,meter-1,midline,80,.92);
        else {
          add(row,meter-1,midline,78,.47);
          add(row,meter-.5+swing,pitch,65,.4-swing);
        }
      } else if (lift&&!handoff) {
        add(1,.04,close(tone(r+4),main[0]-5),58,.83);
      }
      // Bass and harmonic rhythm differ in every ensemble. Keep the centre
      // of the bridge transparent and the final chord free of percussion.
      a.at(5,t,bass,end?72:91,end?meter*.8:air?meter*.81:waltz?1.38:dance?.52:1.13);
      if (end) {
        add(4,.024,low,70,2.4);add(3,.047,mid,78,2.6);add(2,.079,high,80,2.72);
        continue;
      }
      if (air||waltz) {
        add(2,.038,high,80,meter-.16);
        if (air) add(3,.012,mid,62,meter-.27);
        else {
          add(3,1.014,mid,75,.72);
          add(3,2.025,mid,59,.65);
        }
        add(6,0,low,76,waltz?.84:1.3);
        if (i%4===0) add(7,.034,fold(tone(r+4),72),59,2.42);
        const figure=groove%2?[low,mid,high,mid]:[mid,high,low,mid];
        for(let j=0;j<meter-1;j++)add(4,j+1.013,figure[(j+i%2)%4],61-j*4,.76);
        if(!sparse&&i%2===0) add(6,meter-.47,mid,41,.43);
      } else {
        const chord=(at,len,v)=>{
          add(4,at,low,v,len);add(3,at+.013,mid,v*.92,len);
          if (jazz) add(2,at+.022,high,v*.92,len);
        };
        if (!jazz) add(2,.011,high,84,3.55);
        if (dance) {
          add(3,.012,mid,82,3.53);
          const parts=groove%2?[low,mid,high,mid,high]:[low,high,mid,low,mid];
          const rhythm=bridge?[.75,2.25,3.5]:i%4===3?[.25,.75,1.5,2.75]:[.25,.75,1.5,2.25,3];
          for (const [j,off] of rhythm.entries()) add(4,off,parts[j],j%2?61:84,.32);
        } else if (island) {
          add(3,.026,mid,79,3.01);
          for (const [j,n] of [low,mid,high,mid,low].entries()) add(4,j*.667,n,j%3?58:85,.66);
        } else {
          const cuts=sparse?[0,2.5+swing]:jazz?i%2?[.5+swing,1.5+swing,3]:[0,1.5+swing,2.5+swing]:
            groove%2?[0,.75,2.5+swing]:[0,1.5+swing,2.75];
          for (const [j,offset] of cuts.entries()) chord(offset,jazz?.46:sparse?1.32:.67,j?61:88);
        }
        if (!sparse||i%2===1) {
          const at=jazz?2:dance?1.5:2.5+swing;
          add(5,at,fifth===bass?bass+7:fifth,76,dance?.48:.73);
          if (dance) {
            add(5,.5,bass+12,63,.32);
            add(5,2.5,bass,87,.43);
            if(i%2) add(5,3.25,fifth,53,.41);
          } else if (i%4===3) {
            const next=plan[i+1].bass;
            add(5,3.5+swing,next+(bass>next?1:-1),53,.34);
          }
        }
        if ((!sparse||dance||i<2)&&!(dance&&i===8)) {
          const fill=bar===7;
          const variant=(groove+i)%3;
          const kicks=dance?'K... K... K... K...':island?'k... ..r. .... r...':jazz?
            ['K... ..R. k... R...','K.r. .... K.r. ..R.','K... ..r. K... .r..'][variant]:
            ['K... R..k K... S...','K..k S... ..K. R...','K... R... K..k S...'][variant];
          const hats=dance?bridge?'..h. ..H. ..h. C...':'..H. C.h. ..O. C.h.':jazz?'h.H. h.Hh h.H. h.h.':island?'..H. ..h. ..H. ..o.':'h.H. h.H. h.Hh h.o.';
          a.kit(6,i,fill?'K... R..k ..m. R.m.':kicks,weight*(dance?92:82),swing);
          if (!sparse||i<2) a.kit(7,i,i===0&&!dance?'y... .... ..h. ..h.':hats,weight*(dance?83:57),swing,.006);
        }
      }
    }
    spread(a.score,plan);
    return a.finish();
  }
  // Place sustained inner voices around the whole melody of the bar. Keep
  // passing dissonances short. A held seventh rubbing against the tonic in
  // the same register can swamp a quiet flute or glass note.
  function spread(s,plan) {
    const key=n=>S.sounding(s,s.planets[n.id],n);
    const meter=s.meter, solo=solos[s.planets[0].voice];
    let previous;
    const bars=plan.map(()=>[]);
    for (const n of s.loop.notes) {
      if (s.planets[n.id].voice!==15) bars[Math.floor(n.beat/meter)].push(n);
    }
    bars.forEach((notes,i)=>{
      const {triad,tone}=plan[i];
      const pitches=triad.flatMap(k=>[fold(tone(k),47),fold(tone(k),59)]);
      const placed=notes.filter(n=>n.id===5);
      const others=notes.filter(n=>n.id!==5).sort((a,b)=>a.id-b.id);
      for (const n of others) {
        // Keep the same pitch class in a nearby octave on quick changes
        // of register. A rest leaves room for a wider leap.
        if (solo&&n.id===0) {
          if (previous&&n.beat-previous.beat<2) {
            const x=key(n), leap=x-key(previous), near=x-Math.sign(leap)*12;
            if (Math.abs(leap)>8 && near>=59+solo.shift && near<=77+solo.shift) n.shift+=near-x;
          }
          previous=n;
        }
        const pitch=key(n), player=s.planets[n.id];
        const overlap=placed.filter(v=>v.beat<n.beat+n.gate&&v.beat+v.gate>n.beat);
        const clash=x=>overlap.some(v=>{
          const d=Math.abs(x-key(v));
          if (!d) return Math.abs(v.beat-n.beat)<Math.max(.045,.045*s.bpm/60)&&s.planets[v.id].voice===player.voice;
          let limit;
          if (d===1) limit=.26;
          else if (d===13) limit=.42;
          else if (d===2&&Math.min(x,key(v))<53) limit=.75;
          else if (solo&&d===11&&Math.min(x,key(v))<48) limit=1.5;
          else if (solo&&d===25) limit=.8;
          else return false;
          const length=Math.min(v.beat+v.gate,n.beat+n.gate)-Math.max(v.beat,n.beat);
          return length*60/s.bpm>limit;
        });
        if (clash(pitch)) {
          const bassLead=[3,6,13].includes(player.voice);
          const pool=n.id!==0?pitches:triad.map(k=>fold(tone(k),bassLead?52:60+(solo?.shift??0)));
          const choices=pool.filter(x=>!clash(x));
          const cost=x=>Math.abs(pitch-x)+(overlap.some(v=>key(v)===x)?6:0);
          choices.sort((x,y)=>cost(x)-cost(y));
          if (choices.length) n.shift+=choices[0]-pitch;
          else n.gate=Math.min(n.gate,.19);
        }
        placed.push(n);
      }
    });
  }
  return {rooms,random,read,idFor,title,fresh,compose};
});
