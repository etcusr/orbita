/* Classics. Each of the original eight worlds returns as a full performance
   for eight players. All timings below are in beats, before MIDI rounding. */
(function(root,factory){
  if (typeof module!=='undefined') module.exports=factory(require('./arrange.js'));
  else root.OrbitaStandard=factory(root.OrbitaArrange);
})(globalThis,A=>{
  'use strict';
  function chart(table,changes) {
    return changes.trim().split(/\s+/).map(key=>table[key].split(' '));
  }
  function nova() {
    // Five lights in a W. The violin completes the figure the second time around.
    const a=new A({id:'nova',name:'Кассиопея',bpm:78,key:2,scale:0,space:43,
      colour:'#d8a2eb',bars:32,players:[
        [0,11,91],[10,9,83],[1,8,47],[2,14,34],[0,4,50],[0,-3,58],[3,-7,65],[12,2,43]
      ]});
    const bars=chart({
      D:'D2 A2 F3 C4 E4', B:'Bb1 F2 D3 A3 F4', F:'A1 F2 C3 A3 E4', C:'C2 G2 E3 Bb3 D4',
      g:'G1 D2 Bb2 F3 D4', A:'A1 E2 C#3 G3 E4', X:'D2 A2 D3 F3 A3', U:'F2 C3 A3 C4 G4',
      J:'G2 D3 B3 D4 A4', M:'E2 Bb2 G3 D4 F4', T:'Bb1 F2 C3 F3 D4', S:'C2 G2 D3 G3 E4',
      R:'D2 A2 E3 A3 F4', L:'Bb1 D2 F3 C4 E4', N:'A1 D2 F3 A3 D4'
    },`D B F C g B M A   D B U S g T A D
        B S D F J B M A   R L U S T N A X`);
    const opening=`
      A4! . E4 F4 - D4 A4 - | - . . C5 Bb4 A4 - F4 |
      G4 - A4 . C5 - E5 . | D5 - . . . G4 A4 E4`;
    a.line(0,0,opening,88,{legato:1.04});
    a.line(0,4,`
      F4 - . Bb4 A4 . G4 D4 | F4 - D4 . . A4 C5 - |
      - Bb4 G4 . F4 - E4 D4 | C#4 - . . E4 - . .`,85,{lag:.016});
    a.line(0,8,`
      A4! . E4 F4 - D4 A4 - | - G4 . F4 C5 - D5 - |
      A4 - . . C5 . F5 - | E5 - D5 . . . G4 A4 |
      Bb4 . D5 G5 - F5 D5 . | C5 - . Bb4 A4 - . F4 |
      E4 - G4 A4 - C#5 . E5 | D5 - - . . . A4 F4`,91);
    a.line(0,16,`
      . . D4 . . A4 . . | . C4 E4 G4 . . . . |
      D4 . F4 A4 C5 - . . | . . E4 . C4 . . A3 |
      B3 . D4 . G4 . . . | . . D4 F4 . . C5 . |
      . G4 F4 . . D4 G4 . | A4 . G4 E4 C#4 . E4 .`,71,{lag:.029});
    a.line(0,24,`
      A5! . E5 F5 - D5 A5 - | - G5 . F5 C5 . D5 . |
      F5 . E5 C5 A4 . C5 - | G4 - . . G4 . A4 E4 |
      F4 - . Bb4 A4 - F4 . | D4 - . F4 A4 - C5 . |
      B4 . G4 C#5 - . A4 E4 | D4! - - - - - - .`,88);
    a.line(1,5,`. . . . D4 - F4 - | G4 - - - . . Bb4 - | A4 - - . . . . .`,61,{legato:.97,lag:.024});
    a.line(1,8,`
      F4 - - - . . . . | D4 - . . . . F4 - | G4 - - A4 - . . . | G4 - C5 - . E5 D5 - |
      - . . . Bb4 - - . | F4 - - . . C5 Bb4 - | A4 - . . . G4 . . | F4 - E4 - . D4 - .`,73,{legato:.94,lag:.036});
    a.line(1,16,`
      F5! - C5 D5 - A4 F5 - | G5 - . E5 D5 - . . |
      F5 - - A5 - . E5 D5 | C5 - - - . . A4 C5 |
      B4 - D5 - G5 . F5 E5 | D5 - . F5 C5 - . A4 |
      Bb4 - - G4 . Bb4 D5 F5 | E5 - - - . . . .`,98,{legato:.96});
    a.line(1,24,`
      A4 - - - . . D5 . | C5 - - A4 . . . . | A4 - - . F4 - G4 . | E4 - . . C4 - . . |
      D4 - . . . . . . | A3 - . . . . . .`,69,{lag:.022});
    a.line(3,1,'. . . . . . D5 .',60);
    a.line(3,7,'. . A5 . . E5 . .',68);
    a.line(3,15,'. . . A5 . E5 F5 .',74);
    a.line(3,23,'. . E5 . . G5 . .',78);
    a.line(3,30,'. . . . . . E5 . | . . . F5 - - - .',56);
    bars.forEach(([bass,fifth,low,mid,high],i)=>{
      const t=i*4, peak=i>=16&&i<28, end=i===31;
      const v=i<4?68:peak?87:i>=28?64:76;
      a.at(5,t,bass,end?59:v,3.54);
      a.at(4,t+.02,low,v*.91,1.76);
      if(!end) {
        a.at(5,t+(i%2?2.54:2.06),fifth,v*.76,1.25);
        a.at(4,t+2.03,mid,v*.84,1.68);
        if(i>1 && i<30)a.at(7,t+.037,high,v*.75,3.68);
      } else a.at(4,t+.62,mid,56,2.96);
      if(i>=4) {
        a.at(6,t+.04,A.key(bass)+12,(i>=29?53:v),i%8===7?2.94:2.44);
        if(!end&&i%2===0)a.at(6,t+3,A.key(fifth)+12,v*.73,.8);
      }
      if(i<2||end||i===7) return;
      const notes=[low,mid,high,A.key(low)+12];
      const phrase=peak?[1,2,3,2,0,1,3]:i>=28?[1,2]:i%2?[1,3,2,1]:[0,1,2,3,2];
      phrase.forEach((n,j)=>a.at(2,t+.5+j*.5+(j%2?.005:.018),notes[n],v*(j===2?1:.7),.76));
    });
    a.at(2,124.06,'A3',54,2.75);
    return a.finish();
  }

  function iris() {
    // A six-step waltz. The answer starts on the last beat of the question.
    const a=new A({id:'iris',name:'Лунный сад',bpm:88,key:5,scale:1,space:39,
      colour:'#d5ca87',bars:32,meter:3,players:[
        [9,6,78],[5,11,75],[19,12,39],[1,2,70],[0,2,52],[0,-1,50],[3,-5,62],[6,-7,53]
      ]});
    const bars=chart({
      F:'F2 C3 A3 E4 G4',E:'E2 C3 G3 D4 E4',d:'D2 A2 F3 C4 E4',a:'A2 E3 G3 C4 E4',
      B:'Bb2 F3 A3 C4 D4',g:'G2 D3 Bb3 D4 F4',C:'C2 G2 Bb3 D4 E4',f:'A2 F3 A3 C4 F4',
      A:'A2 E3 G3 C#4 E4',h:'E2 Bb2 G3 D4 F4',b:'Db2 Ab2 F3 Bb3 Db4',e:'Eb2 Bb2 G3 Bb3 Db4',
      T:'D2 A2 F3 A3 D4',G:'G2 D3 B3 D4 F4',D:'D2 A2 F#3 C4 E4',s:'C2 G2 A3 D4 F4',
      J:'G2 C3 E3 Bb3 D4',H:'F2 C3 A3 C4 D4'
    },`F E d a B g C f   B A d F g J s C
        T h A d g e b C   F E d a B G s H`);
    a.line(0,0,`
      . C5 A4 - G4 A4 | E4 - - . . G4 |
      A4 - F4 D4 . E4 | C4 - - . E4 G4 |
      F4 - - D4 F4 A4 | Bb4 - A4 . . G4 |
      E4 - G4 D5 - C5 | A4 - - . . C5`,89,{legato:.97,lag:.026});
    a.line(0,8,`
      D5! - Bb4 . A4 G4 | E4 - C#4 . E4 A4 |
      F4 - . E4 F4 A4 | C5 - A4 - . . |
      D4 . G4 - Bb4 D5 | C5 - - A4 G4 . |
      F4 - - . A4 Bb4 | G4 - E4 - . .`,91,{legato:1.02,lag:.02});
    a.line(0,16,`
      . . . . D4 E4 | F4 - G4 - Bb4 - |
      - A4 G4 - E4 C#4 | D4 - - - . . |
      . G4 D4 . F4 G4 | Bb4 - G4 - . Eb4 |
      F4 - - . Ab4 F4 | E4 - G4 . Bb4 G4`,82,{lag:.032});
    a.line(0,24,`
      A4 - . C5 A4 G4 | E4 - - . E4/G4 C5 |
      D5! - - E5 D5 A4 | C5 - G4 - . A4 |
      F4 - . D4 F4 A4 | B4 - D5 - . B4 |
      G4 - A4 G4 E4 . | F4 - - - - .`,94,{legato:.99,lag:.022});
    a.line(1,4,`
      . . . . D5 - | - - . . F5 - | E5 - . . . . | . . C5 - - .`,65,{legato:1,lag:.034});
    a.line(1,9,`
      . . . . E5 - | D5 - . . A4 . | . . F5 E5 C5 . |
      . . D5 - . Bb4 | C5 - . . E5 . | D5 - A4 - . .`,70,{lag:.01});
    a.line(1,16,`
      A5 - F5 D5 . E5 | D5 - - . . . |
      C#5 . E5 - . G5 | F5 - . E5 F5 A5 |
      Bb5 - A5 . D5 - | Eb5 - . G5 F5 Eb5 |
      Db5 - C5 - . Bb4 | C5 - - . . G5`,88,{legato:.98,lag:.015});
    a.line(1,24,`
      F5 - . E5 D5 C5 | C5 - G4 - . . |
      . . A4 - . E5 | E5 - C5 . . . |
      D5 - - . C5 - | G4 - - . . . |
      . . D5 C5 Bb4 . | A4 - - - . .`,69,{lag:.04});
    a.line(2,7,'. . A5 G5 F5 C5',71);
    a.line(2,15,'. . . C6 - A5',67);
    a.line(2,23,'. . G5 E5 D5 .',77);
    a.line(2,30,'. D5 . E5 G5 . | . . C6 . F5 -',62);
    bars.forEach(([lo,fifth,third,mid,high],i)=>{
      const t=i*3,quiet=i<4||i>=30,trio=i>=16&&i<24;
      const v=quiet?68:trio?79:i%8<4?85:76;
      const sw=[0,.042,-.018,.06][i%4];
      a.at(3,t,fifth,v*.98,.85);
      a.at(3,t+.48+sw,third,v*.75,.67);
      if(i===31) {
        a.at(3,t+1.04,mid,49,1.3);
        a.at(3,t+1.45,'F4',58,1.4);
        a.at(4,t+.03,'A3',70,2.4);a.at(5,t+.09,'D4',64,2.4);
        a.at(6,t+.02,lo,82,2.45);return;
      }
      a.at(3,t+1.49+sw,i%2?mid:high,v*.72,.87);
      if(i%4!==3)a.at(3,t+2.49+sw,i%2?third:mid,v*.64,.77);
      const step=i%8===7?.94:1.025;
      a.at(4,t+step,mid,v*.87,.75);
      a.at(5,t+step+.035,high,v*.93,.8);
      if(!quiet||i%2===0) {
        a.at(4,t+2.03,third,v*.75,.61);
        a.at(5,t+2.04+sw,mid,v*.66,.63);
      }
      if(i>=4&&i<30&&!trio)a.at(7,t,lo,v,.98);
      if(i<4||i>=30||trio) {
        a.at(6,t+.02,lo,v,2.63);
      } else {
        a.at(6,t+.046,fifth,v*.8,1.53);
        if(i%4!==2)a.at(6,t+1.98,third,v*.89,.84);
      }
    });
    return a.finish();
  }

  function meteor() {
    // The mallets group eights in threes, the bass in twos. The flute
    // picks up the missing beat at the end of each falling constellation.
    const a=new A({id:'meteor',name:'Персеиды',bpm:126,key:9,scale:2,space:23,
      colour:'#82cef5',bars:32,players:[
        [4,8,90],[5,11,82],[11,9,47],[18,1,69],[7,4,48],[6,-7,79],[15,0,66,36],[15,2,34,42]
      ]});
    const bars=chart({
      A:'A1 E2 C4 E4 F#4', C:'C2 G2 E4 G4 B4', D:'D2 A2 C4 E4 F#4', e:'E2 B2 D4 G4 B4',
      g:'G2 D3 B3 D4 E4', b:'B1 F#2 A3 D4 F#4', a:'A1 E2 C4 E4 G4', B:'B1 E2 D4 F#4 A4',
      f:'F#2 C3 A3 C4 E4', L:'C2 G2 B3 E4 F#4', E:'E2 B2 D4 F4 G#4', h:'C#2 A2 B3 E4 G4'
    },`A A C D A C e b  A D C e A g D E
        f L b e C h D B  A C e D A g E A`);
    const fall=`E5! A4 C5 B4! . G4 A4! - | . E4 G4 A4/C5 B4 . E5 F#5 |
      G5! . E5 C5 . B4 G4 A4 | F#4 . A4/D5 E5 - D5 . A4`;
    a.line(0,0,fall,94,{legato:.71});
    a.line(0,4,`
      E5! A4 C5 B4! . A4 G4 A4 | E5 . . G5 F#5 . E5 C5 |
      B4 . D5 E5 G5 B5 A5 G5 | F#5 . D5 B4 . A4 F#4 .`,89,{legato:.67});
    a.line(0,8,`
      A4 - . E4 . . A4 B4 | . A4 F#4 . . D5 . . |
      C5 . G4 E4 . . B4 . | . . D5 B4 E5 . B4 . |
      . . E5 . C5 . G4 . | B4 . D5 . E5 . . . |
      F#4 . A4 D5 - . . A4 | G#4 A4 B4 E5 . B4/D5 E5 F5`,74,{legato:.73});
    a.line(0,16,`
      A5! . E5 C5! . A4 F#4 . | G4 . B4 E5 . G5 B5 . |
      . D5 F#5 A5 F#5 . D5 . | . B4/D5 G5 E5 . . B4 G4 |
      C5 E5 . B4 E5 . G5 . | E5 . . C#5 . B4 A4 G4 |
      F#4 . . C5 . A4 D5 E5 | F#5 E5 D5 B4 A4 . . E4`,82,{legato:.68});
    a.line(0,24,fall,95,{legato:.73});
    a.line(0,28,`
      A5! E5 C5 B4 . G4 A4 B4 | D5 - B4 . E5 . D5 G5 |
      F5! . B4 . G#4 . E5/B5 D6 | C6! - . . . . A4* .`,99,{legato:.74});
    a.line(1,5,`. . . . . G5 E5 - | - - D5 . . B4 E5 - | D5 - . . . . . .`,68,{lag:.024});
    a.line(1,8,`
      E5! - - . B4 C5 D5 E5 | F#5 - . E5 D5 - - . |
      G5 - - E5 . G5 B5 A5 | G5 - E5 - - . D5 B4 |
      C5 - E5 . . C5 A4 . | B4 G4 - B4 D5 - . E5 |
      F#5 - E5 - . D5 C5 . | B4 - - - . . . .`,93,{lag:.018,legato:.97});
    a.line(1,17,`. . . . G4 - B4 . | A4 - . . D5 - - B4 | G4 - - . . . . .`,68);
    a.line(1,20,`
      . B4 - C5 E5 G5 - A5 | G5 - E5 . . . . E5 |
      D5 - A4 - F#4 . . A4 | B4 - - D5 E5 - . .`,86,{lag:.02});
    a.line(1,24,`
      A5 - - G5 . E5 . C5 | D5 - C5 E5 - . . . |
      B4 - . . E5 . G5 - | - F#5 D5 . A4 - B4 . |
      C5 - A4 C5 . B4 A4 . | G4 - D5 - . E5 D5 - |
      - . . B4 . G#4 A4 B4 | A4! - - - . . . .`,86,{lag:.01,legato:.99});
    bars.forEach(([lo,fifth,c,e,g],i)=>{
      const t=4*i, bridge=i>=16&&i<20, last=i===31;
      const v=i<4?68:bridge?62:i<24?82:92;
      a.at(5,t,lo,v,last?1.7:.77);
      if(last) {
        a.at(3,t+.01,c,88,1.52);a.at(4,t+.03,e,86,2.1);
        a.at(2,t+.07,g,66,2.14);
        a.kit(6,i,'K... .... .... R...',83);return;
      }
      if(!bridge)a.at(5,t+1.49,fifth,v*.88,.45);
      if(!bridge||i%2)a.at(5,t+2.52,A.key(lo)+12,v*.95,.48);
      if(i%2)a.at(5,t+3.48,fifth,v*.77,.37);
      if(i>=2) {
        a.at(3,t+.505,c,v*.89,.41);a.at(4,t+.52,g,v*.78,.46);
        a.at(3,t+1.97,e,v*.8,.79);
        a.at(3,t+3.01,c,v,.42);a.at(4,t+3.03,e,v*.9,.4);
      }
      if(i%2===0||bridge) {
        a.at(2,t+.02,A.key(g)+12,v,.55);
        a.at(2,t+1.52,A.key(e)+12,v*.74,.63);
        a.at(2,t+3.04,A.key(c)+12,v*.86,.64);
      }
      if(i<2||bridge) {
        a.kit(6,i,i%2?'.... ...r ..m. ....':'R... .... .... r...',68);return;
      }
      a.kit(6,i,i%8===7?'K..r R... ..m. M.rR':i%2?'K... R.k. ..K. R..r':'K... R... K..k R...',v,.014);
      if(i>=4&&i<30)a.kit(7,i,i%2?'..H. ..h. h.H. ..o.':'h.H. ..Hh ..h. H.h.',67,.018,.009);
    });
    return a.finish();
  }

  function rime() {
    // A small canon. At first the shadow is late by a bar and an octave
    // below the celesta. Halfway through, the instruments trade places.
    const a=new A({id:'rime',name:'Иней',bpm:60,key:0,scale:3,space:59,
      colour:'#8fbceb',bars:24,players:[
        [19,12,74],[7,7,67],[5,11,71],[2,13,35],[0,2,63],[0,-3,64],[3,-5,57],[12,0,49]
      ]});
    const bars=chart({
      C:'C2 G2 E3 B3 D4',D:'D2 A2 F#3 A3 E4',A:'A1 E2 C3 G3 B3',
      e:'E2 B2 G3 B3 D4',G:'B1 G2 D3 G3 B3',F:'F#2 C3 E3 A3 C4',
      g:'G2 D3 B3 D4 E4',X:'C2 G2 E3 A3 D4',b:'B1 F#2 D3 A3 C#4',
      N:'C2 G2 E3 G3 C4',H:'D2 A2 C3 F#3 E4',P:'E2 B2 G3 C4 E4'
    },`C C D D   A G C g   e b F H
        P e D g   C C D D   A G X N`);
    const crystal=`
      E5! - - B5 . F#5 G5 - | - - . . D5 E5 . . |
      A5 - F#5 . E5 - - . | . . D5 . A4 - B4 -`;
    const drop=`
      C5 . . E5 B5 - - A5 | G5 - F#5 - D5 - . . |
      . G4 D5 - - . E5 F#5 | G5 - - - . . . .`;
    a.line(0,0,crystal,80,{legato:1.04});
    a.line(0,4,drop,85,{lag:.031,legato:.92});
    a.line(1,1,crystal,62,{shift:-12,lag:.06,legato:1.08});
    a.line(1,5,drop,65,{shift:-12,lag:.063,legato:.95});
    a.line(1,9,`
      F#4 - . C#5 . D5 . . | E5 - . C5 - A4 B4 . |
      F#4 - . E4 . . A4 - | B4 . E5 - . G5 F#5 - |
      - E5 . B4 D5 G5 . . | A5 - F#5 . E5 - . D5 |
      B4 - - - - . . .`,86,{legato:1});
    a.line(0,10,`
      F#5 - . C6 . E6 . . | D6 - . C6 - A5 B5 . |
      G5 - . E5 . . G5 - | B5 . E6 - . G6 F#6 - |
      - E6 . A5 D6 F#6 . . | G6 - - . D6 - . .`,61,{lag:.067});
    a.line(2,5,`
      . . . D4 . . G4 A4 | B4 - - - E5 - D5 . |
      B4 - . . . . . .`,61,{lag:.04});
    a.line(2,8,`
      E5 - - . . G5 F#5 E5 | D5 - - - . . B4 C#5 |
      E5 - C5 - . . A4 - | A4 - . C5 . . F#4 - |
      G4 - - - . G4 C5 E5 | B4 - - G4 . B4 D5 - |
      F#5 - E5 D5 . . . A4 | B4 - A4 - - . . .`,80,{lag:.025,legato:.98});
    a.line(2,16,crystal,83,{lag:.017,legato:.97});
    a.line(1,17,crystal,62,{shift:-12,lag:.057,legato:1});
    a.line(0,16,`
      . . B5 - . . . . | E6 . . D6 . . . G5 |
      A5 . . . . F#5 E5 . | . A4 . . . . . . |
      C5 - - E5 B5 . . A5 | G5 - F#5 - . D5 . . |
      . G4 D5 - . . E5 F#5 | G5 - - . . . . .`,72);
    a.line(2,20,`
      A4 - - . E5 . G5 - | - D5 B4 - . G4 . . |
      . . A4 - G4 - D5 - | E5 - - - . . . .`,64,{lag:.03});
    a.line(3,3,'. . . . . . E6 .',66);
    a.line(3,7,'. . D6 . . . B5 .',61);
    a.line(3,15,'. . . D6 . . B5 .',74);
    a.line(3,22,'A5 - . . . . . . | . . . . C6 - - .',64);
    bars.forEach(([lo,fifth,c,e,g],i)=>{
      const t=4*i, middle=i>=8&&i<16, v=middle?80:i>19?56:69;
      if(i%2===0||middle||i>=20) {
        a.at(5,t,lo,v,i===23?3.5:2.79);
        a.at(4,t+.045,c,v*.81,2.4);
      }
      if(i>2&&i!==23) {
        a.at(6,t+.06,fifth,v*.85,3.54);
        if(i>5&&i<22)a.at(7,t+.096,e,v*.84,3.7);
      }
      if(i===23) {
        a.at(6,t+.025,'C3',49,2.96);
        a.at(4,t+.86,'G3',53,2.5);
        a.at(5,t+1.125,'C4',45,1.8);
        return;
      }
      if(i%2||middle) {
        a.at(4,t+1.45,e,v*.81,1.38);
        a.at(4,t+2.52,g,v*.76,1.04);
        a.at(5,t+2.015,fifth,v*.73,1.73);
      } else a.at(4,t+2.53,g,v*.75,1.29);
    });
    return a.finish();
  }

  function umbra() {
    // Strings trade one phrase across the shadow. The beat disappears
    // under their duet and comes back half a beat ahead of the downbeat.
    const a=new A({id:'umbra',name:'Затмение',bpm:101,key:4,scale:0,space:31,
      colour:'#c7775b',bars:32,players:[
        [3,0,85],[10,8,81],[8,3,68],[8,6,63],[12,3,51],[13,-7,65],[15,0,58,36],[15,3,43,37]
      ]});
    const bars=chart({
      E:'E2 B2 G3 B3 F#4',D:'D2 A2 F#3 A3 E4',C:'C2 G2 E3 B3 D4',B:'B1 F#2 D#3 A3 C4',
      g:'G1 D2 B3 D4 F#4',a:'A1 E2 C4 E4 G4',S:'B1 F#2 E3 A3 C4',H:'F#2 C3 E3 A3 C4',
      d:'D#2 B2 F#3 A3 B3',x:'C2 G2 E3 G3 C4',L:'C#2 A2 E3 A3 C#4',
      F:'F2 C3 A3 C4 E4',e:'E2 B2 G3 B3 E4',J:'A1 E2 C3 G3 B3',T:'B1 F#2 D#3 A3 F#4'
    },`E D C B E d C S  E D C B a g H T
        C g D e J L F B  E D C B a H T e`);
    const trace=`B3 - E4 G4! - F#4 . E4 | A3 - . D4! - E4 F#4 . |
      G3 . C4 E4! - B3 . C4 | D#4 - . F#4 - C4 B3 .`;
    a.line(0,0,trace,93,{lag:.009,legato:.84});
    a.line(0,4,`
      B3 . E4 B4! - G4 F#4 E4 | D#4 - - . B3 . A3 F#3 |
      E3 - G3 C4! . D4 . E4 | F#4 - . E4 . C4 B3 -`,94,{legato:.92});
    a.line(0,8,`
      E3! - . B3 . G3 B3 . | D3 . . A3 . . F#3 - |
      C3 - . G3 . C4 B3 . | B2 . A3 . . . D#3 . |
      E3 - . A3 B3 C4 . E4 | D4 - B3 - . G3 F#3 . |
      A3 - C4 E4 - . F#4 . | D#4 . F#4 . D#4 A3 F#3 .`,79,{lag:.023});
    a.line(0,16,`
      G3 - - . C4 D4 E4 - | - D4 B3 - - . G3 . |
      A3 - - . . F#3 A3 D4 | E4 - - B3 - . A3 G3 |
      E3 - - A3 - C4 B3 A3 | E4 - . C#4 - . A3 C#4 |
      C4 - A3 . . G3 A3 C4 | B3 - - . . . . B3!`,85,{lag:.018,legato:.99});
    a.line(0,24,trace,94,{lag:.009,legato:.82});
    a.line(0,28,`
      E4 - C4 A3 - E3 . A3 | F#3 . A3 C4 . E4 . C4 |
      B3 . F#3 D#3 - A3 B3 . | E3! - - - - - . .`,89,{legato:.93});
    a.line(1,3,'. . . . D#5 . C5 B4',56);
    a.line(1,6,'G4 - - - . E4 B4 - | - A4 - . . F#4 . D#4',69,{lag:.026});
    a.line(1,8,`
      E4! - B4 G5 - F#5 . E5 | A4 - . D5 E5 F#5 - . |
      G4 - B4 E5 - D5 B4 . | . F#4 D#5 - C5 . B4 - |
      C5 - . E5 - F#5 G5 . | B5 - . A5 G5 D5 . . |
      C5 - . A4 E5 - C5 A4 | B4 - - . F#4 . D#4 .`,93,{legato:.93,lag:.022});
    a.line(1,16,`
      E5 - - - B4 . D5 . | B4 - . D5 - . F#5 G5 |
      F#5 - - E5 D5 . A4 - | B4 - - . G4 . B4 . |
      C5 - E5 - - D5 C5 . | C#5 - - A4 . E5 A5 . |
      G5 - E5 - . C5 D5 E5 | F#5 . C5 - - D#5 - .`,78,{legato:1.04});
    a.line(1,24,`
      G4 - B4 E5! - D5 . B4 | F#4 - A4 D5! - B4 A4 . |
      E4 . B4 G5! - E5 . D5 | C5 - . D#5 - B4 A4 F#4 |
      C5 - E5 A5 . G5 F#5 . | E5 - . C5 - A4 F#4 . |
      B4 . . A4 F#4 . D#4 . | E4! - - - - - . .`,91,{lag:.014,legato:.88});
    bars.forEach(([low,fifth,root,mid,high],i)=>{
      const t=4*i, verse=i<8, duet=i>=16&&i<23, end=i===31;
      const v=i<4?70:duet?60:i>=24?88:82;
      a.at(5,t,low,v,end?3.15:duet?2.45:.83);
      if(!duet&&!end) {
        a.at(5,t+1.48,i%2?low:fifth,v*.91,.72);
        a.at(5,t+3.01,fifth,v*.84,.46);
        if(i%2&&i>3)a.at(5,t+3.474,low,v*.62,.315);
      }
      a.at(4,t+.065,high,v*.79,end?3.3:3.72);
      if(end) {
        a.at(2,t+.015,root,76,2.77);
        a.at(3,t+.041,mid,79,2.55);
        a.kit(6,i,'K... .... .... ....',95);
        a.kit(7,i,'Y... .... .... ....',67);return;
      }
      const stabs=duet?[.02,2.54]:i%4===3?[.48,1.98,2.77]:verse?[1.51,3.015]:[.52,1.49,3.016];
      stabs.forEach((when,j)=>{
        const gate=duet?1.39:when<2?.48:.31;
        a.at(2,t+when,j%2?mid:root,v*.88,gate);
        a.at(3,t+when+.024,j%2?high:mid,v,gate*.9);
      });
      if(duet||i<2)return;
      if(i===23) {
        a.kit(7,i,'.... .... ..r. H.hh',87);a.kit(6,i,'.... .... .... ..K.',94);return;
      }
      a.kit(6,i,i%8===7?'K... S... K..m .M.S':verse?'K.k. .... K... ...m':i%2?'K.k. S... ..K. S..k':'K... S.K. K... S...',v,.028);
      a.kit(7,i,i%4===1?'..R. h.H. ..r. ..H.':i%2?'H... ..R. ...h R...':'..h. ..R. ..h. R.h.',v*.84,.017,.007);
    });
    return a.finish();
  }

  function corona() {
    // Brass and reed take turns at the front. Two nylon strings lean into
    // the offbeat a few milliseconds apart, then the bass anticipates bar one.
    const a=new A({id:'corona',name:'Гелиос',bpm:110,key:7,scale:1,space:25,
      colour:'#eeae61',bars:32,players:[
        [16,7,97],[17,3,68],[7,10,57],[18,1,62],[18,4,62],[6,-7,74],[15,1,54,36],[15,4,33,42]
      ]});
    const bars=chart({
      G:'G2 D3 B3 E4 A4',b:'B1 F#2 A3 D4 F#4',e:'E2 B2 G3 D4 F#4', A:'A1 E2 G3 C#4 F#4',
      a:'A1 E2 G3 C4 E4',D:'D2 A2 F#3 C4 E4',B:'B1 F#2 A3 D#4 F#4', E:'E2 B2 G#3 D4 F4',
      C:'C2 G2 B3 E4 G4',c:'C2 G2 Bb3 Eb4 A4',F:'F2 C3 A3 Eb4 G4',x:'B1 D2 G3 B3 D4',
      s:'D2 A2 G3 C4 E4',T:'G2 D3 A3 B3 E4',h:'F#2 C3 A3 C4 E4',R:'E2 B2 G#3 D4 B4'
    },`G b e A a D G D   G B e A a D b E
        C c b E a h B e   G b e A a D x T`);
    const call=`
      . B4 D5! . . E5 - D5 | F#4 . A4* . B4 - . . |
      . G4 B4 D5 . E5 - F#5 | E5! . C#5 . B4 - A4 .`;
    a.line(0,0,call,89,{lag:.008,swing:.015,legato:.81});
    a.line(0,4,`
      . A4 C5! . E5 . G5 F#5 | . E5 C5 . A4 C5 B4 A4 |
      G4 - - . B4 D5* . . | . . . . . . A4 A#4`,82,{lag:.019,swing:.024,legato:.74});
    a.line(0,8,`
      B4 . D5! . . G5 - F#5 | D#5 . B4 . A4 F#4 - . |
      . G4 B4 . D5 . B4 G4 | A4 . . G4 E4 . F#4 . |
      E4 - . . . . G4 A4 | . C5 . A4 F#4 . . D4 |
      . F#4 A4 B4 . D5 F#5 . | . . F5 D5 . B4 G#4 -`,88,{swing:.017,legato:.86});
    a.line(0,17,'. . . . Eb4 . A4* . | F#4 . . . . . . .',68);
    a.line(0,20,`
      . E4 G4* . . . . . | A4 - . . . . . A4 |
      D#5* . . A4 . F#4 . . | E4 . G4 B4 D5 . E5 .`,76,{lag:.018});
    a.line(0,24,call,95,{swing:.022,legato:.85});
    a.line(0,28,`
      . C5! E5 G5 . . F#5 E5 | D5! . C5 . . A4 D5 . |
      . G4 B4* . . D5 E5 F#5 | G5! - - . . D5* . .`,94,{lag:.011,legato:.89});
    a.line(1,1,'. . . . . F#4 D4 . | B3 - . . . . . .',72);
    a.line(1,5,`
      . . . . . F#4 E4 D4 | B3 - . D4 E4 . G4 . |
      F#4 . E4 C4! . D4 A3 .`,86,{swing:.02});
    a.line(1,9,'. . . . D#4* . F#4 . | G4 - . . . . B3 .',76);
    a.line(1,11,`
      . C#4 E4 . . A4 C#5 . | C5 - . A4 G4 . . E4 |
      D4 . . F#4 . A4 . . | B4 . F#4 . . . D4 . |
      G#3 B3 . D4 . E4 G#4 B4`,81,{lag:.02});
    a.line(1,16,`
      C5! - . B4 . G4 E4 D4 | Eb4 - . G4 . Bb4 A4 - |
      - F#4 . D4 B3 D4 . F#4 | G#4 B4 - G#4 . E4 . D4 |
      C4! . E4 G4 A4 . C5 . | . A4 C5 . E5 C5 . F#4 |
      . B4 A4 . F#4 . D#4 F#4 | G4 . . E4 . D4 B3 .`,96,{swing:.033,lag:.018,legato:.89});
    a.line(1,24,`
      . G4 B4! . . C5 - B4 | D4 . F#4* . G4 - . . |
      . E4 G4 B4 . C5 - D5 | C#5! . A4 . G4 - E4 . |
      . A4! C5 E5 . . D5 C5 | A4 . F#4 . . D4 F#4 . |
      . D4 G4* . . B4 C5 D5 | E5! - - . . B4* . .`,79,{swing:.021,lag:.029});
    bars.forEach(([lo,fifth,c,e,g],i)=>{
      const t=4*i, verse=i<8, bridge=i>=16&&i<24;
      const v=verse?77:bridge?83:i>=24?91:86;
      a.at(5,t,lo,v,i===31?2:.9);
      if(i===31) {
        a.at(3,t+.01,e,84,1.35);a.at(4,t+.034,g,81,1.77);
        a.at(2,t+1.46,'B5',58,.86);
        a.at(2,t+2.52,'G5',80,1.35);
        a.at(5,t+2.5,'G2',92,.46);
        a.kit(6,i,'K... .... ..R. ....',85);
        a.kit(7,i,'Y... .... ..h. ....',74);return;
      }
      a.at(5,t+1.51,i%4===2?lo:fifth,v*.89,.48);
      a.at(5,t+2.04,fifth,v*.84,.98);
      if(i%2)a.at(5,t+3.515,bars[i+1][0],v*.69,.28);
      const clave=(i%2?[.48,1.02,2.52,3.53]:[0,1.46,2.92]);
      clave.forEach((when,j)=>{
        const gate=when%1===0?.73:.385;
        const upper=j%2===1;
        a.at(3,t+when,upper?e:c,v*(j===1?.93:.76),gate);
        a.at(4,t+when+.018,upper?g:e,v*(j===1?.89:.82),gate);
      });
      if(i%4===3||i%4===1&&i>=8) {
        a.at(2,t+.01,g,v*.77,1.1);a.at(2,t+1.51,A.key(e)+12,v*.85,.6);
        a.at(2,t+2.55,A.key(c)+12,v*.86,.8);
        if(i%4===3)a.at(2,t+3.54,g,v*.75,.34);
      }
      if(i!==7&&i!==15)a.kit(6,i,i%2?'K.r. R... K..k ..R.':'K... ..R. K..r R...',v,.012);
      else a.kit(6,i,'K..r ...m ..M. R.r.',85,.017);
      if(i>2&&i!==16&&i!==17)a.kit(7,i,i%2?'h.H. h.h. h.H. ..o.':'h.H. ..h. h.H. ..h.',73,.009,.009);
    });
    return a.finish();
  }

  function gold() {
    // At the highest point all three lines hold different notes of the same
    // ninth chord. The opening comes back with an extra beat of daylight.
    const a=new A({id:'gold',name:'Первый свет',bpm:72,key:5,scale:1,space:47,
      colour:'#fbbe90',bars:24,players:[
        [0,8,90],[10,6,74],[5,11,76],[1,3,49],[0,2,70],[0,-5,59],[3,-4,68],[12,4,48]
      ]});
    const bars=chart({
      F:'F2 C3 A3 C4 E4',A:'E2 C3 G3 C4 E4',d:'D2 A2 F3 C4 D4',f:'A1 F2 C3 A3 E4',
      g:'G2 D3 Bb3 D4 F4',e:'Eb2 Bb2 G3 Bb3 D4',B:'Bb1 F2 D3 A3 C4',C:'C2 G2 E3 Bb3 D4',
      a:'A1 E2 G3 C4 E4',X:'D2 A2 F3 A3 C4',S:'C2 G2 F3 Bb3 D4',Q:'F2 C3 F3 A3 C4',
      L:'G2 D3 B3 D4 F4',T:'G2 C3 G3 C4 E4',H:'Bb2 F3 A3 D4 F4'
    },`F A d f g e B C   d a B F L H S C   F A X f B g T Q`);
    a.line(0,0,`
      A4 - . C5 - G4 A4 - | - E4 - . C4 E4 G4 A4 |
      C5 - - . . A4 C5 D5 | E5 - C5 - . . G4 A4 |
      Bb4 - - A4 . G4 F4 . | D4 - Eb4 G4 . Bb4 D5 - |
      - C5 A4 . F4 . G4 A4 | G4 - - . . . . E4`,82,{legato:1.04});
    a.line(0,8,`
      F4 A4 . C5 - D5 E5 F5 | E5 - . C5 E5 . B4 A4 |
      D5 . . F5 - C5 A4 . | G4 A4 . C5 . F5 G5 A5 |
      B5! - - A5 G5 F5 - D5 | F5 - . D5 E5 D5 C5 A4 |
      C5 . D5 - . F5 . . | E5 - D5 . G4 C5 E5 G5`,89,{lag:.01,legato:.98});
    a.line(0,16,`
      A5! - - C6 - G5 A5 - | - E5 . D5 C5 - A4 G4 |
      F4 - A4 C5 - . D5 F5 | E5 . . C5 . G4 A4 - |
      - . . D5 C5 . A4 F4 | G4 - . F4 - D4 Bb3 . |
      C4 - E4 G4 . C5 . G4 | F4 - - - - - . .`,80,{legato:1.06,lag:.026});
    a.line(1,3,`
      . . . . . . C4 - | D4 - - . F4 - A4 . | G4 - F4 - . . D4 . |
      F4 - . D4 - - C4 . | E4 - D4 - C4 - - .`,69,{legato:1.02,lag:.03});
    a.line(1,8,`
      A4 - - . . C5 F5 - | - E5 C5 - B4 G4 E4 . |
      F4 - . A4 - - D5 . | C5 - A4 - G4 - A4 C5 |
      D5 - - . F5 - G5 . | A5 - - - F5 . . D5 |
      F5 - - E5 D5 - - - | - C5 - . . D5 E5 G5`,88,{legato:.99,lag:.015});
    a.line(1,16,`
      C5! - - - A4 . . G4 | G4 - . A4 G4 - E4 C4 |
      D4 - F4 A4 - G4 F4 - | E4 - . C4 - - . . |
      D4 - - . . . . .`,75,{lag:.018});
    a.line(2,7,'. . . . . G5 F5 E5',66);
    a.line(2,10,`
      . . D5 - . . F5 G5 | A5 - - . G5 . E5 . |
      F5 - D5 - B4 . D5 G5 | D5 - - . C5 - A4 . |
      Bb4 - C5 D5 - . . . | G5 - - - . . F5 E5`,74,{legato:.96,lag:.036});
    a.line(2,16,`
      A5 - . C6 - G5 A5 - | - E5 - . C5 E5 G5 A5 |
      C6 - - . . A5 G5 D5 | E5 - C5 - . . G4 A4 |
      Bb4 - . A4 . C5 D5 - | - Bb4 A4 - . G4 D4 . |
      E4 - . G4 A4 . G4 . | A4 - - - - . . .`,72,{lag:.057,legato:.99});
    bars.forEach(([lo,fifth,c,e,g],i)=>{
      const t=4*i, verse=i<8, end=i===23, crest=i>=11&&i<19;
      const v=verse?67+i*2:crest?85:Math.max(53,76-4*Math.max(0,i-18));
      a.at(5,t,lo,v,end?3.6:1.99);
      a.at(4,t+.027,c,v*.89,end?3.37:1.48);
      if(!end) {
        a.at(5,t+1.47,fifth,v*.8,1.99);
        a.at(4,t+(i%2?.99:1.49),e,v*.87,1.39);
        a.at(4,t+2.55,g,v*.76,1.19);
        if(crest||i%4===2)a.at(5,t+3.46,c,v*.72,.73);
      } else {
        a.at(3,t+.48,c,46,.94);a.at(3,t+.89,e,42,.94);
        a.at(3,t+1.36,g,49,1.46);a.at(3,t+1.89,'A4',46,1.72);
        a.at(6,t+.04,fifth,53,3.54);return;
      }
      if(i>=2&&i<22) {
        a.at(6,t+.032,verse?fifth:lo,v*.82,3.68);
        if(i>=4)a.at(7,t+.067,g,v*.86,3.48);
      }
      if(i>=5&&i<=19) {
        const rise=i%2?[c,e,g,A.key(e)+12]:[fifth,c,e,g];
        const steps=crest?[0,.51,1.05,1.51,2.01,2.56,3.04,3.5]:[.5,1.04,1.54,2.45,3.01];
        steps.forEach((when,j)=>a.at(3,t+when+.014,rise[[0,1,2,3,2,1,2,3][j]],v*(j%3?.64:.84),.76));
      }
    });
    return a.finish();
  }

  function hour() {
    // A tenor at closing time. The spaces in the first chorus become a
    // vibraphone solo. The last note of the head finally lands in the coda.
    const a=new A({id:'hour',name:'После полуночи',bpm:84,key:2,scale:2,space:32,
      colour:'#b28ff0',bars:32,players:[
        [17,7,79],[7,10,68],[8,0,57],[8,4,62],[0,6,56],[6,-7,69],[15,1,39,37],[15,3,27,51]
      ]});
    const bars=chart({
      d:'D2 A2 F3 C4 E4',g:'G1 D2 F3 B3 E4',C:'C2 G2 E3 B3 D4',A:'A1 E2 G3 C#4 F4',
      f:'F2 C3 A3 E4 G4', B:'B1 F2 A3 D4 F4',e:'E2 B2 G3 D4 F#4',E:'E2 B2 G#3 D4 F4',
      b:'Bb1 F2 A3 D4 F4',a:'A1 E2 G3 C4 E4',D:'D2 A2 F#3 C4 E4',G:'G1 D2 F3 Bb3 D4',
      S:'C2 G2 E3 A3 D4',L:'Db2 Ab2 F3 B3 Eb4',x:'F2 C3 A3 D4 G4',J:'A1 D2 F3 B3 E4',
      R:'D2 A2 F3 B3 E4',H:'E2 Bb2 G3 D4 F4',V:'Bb1 F2 Ab3 D4 G4'
    },`d g d A d g C A   d g C f B E a D
        G S f V H A d A   d g C L x B A R`);
    const sw=.128;
    const head=`
      . . . A3 C4 D4 F4 - | - E4 . B3 . D4 . F4 |
      A4 - G4 E4 . C4 D4 - | - . . A3 Bb3 . C#4 E4`;
    a.line(0,0,head,82,{swing:sw,lag:.034,legato:.91});
    a.line(0,4,`
      F4 - . A4 C5! . B4 A4 | . G4 E4 . D4 E4 . B3 |
      C4 - . G3 B3 D4 . . | . . . . . A3 C#4 E4`,82,{swing:sw,lag:.043,legato:.91});
    a.line(0,8,`
      F4 - - A4 . . D5 E5 | F5! - D5 B4 . G4 E4 . |
      D4 . . E4 G4 . B4 - | - A4 G4 F4 E4 - . . |
      . . D4 F4 A4 . D5 - | - . B4 G#4 - . E4 G#4 |
      A4 - . C5 . B4 . E4 | F#4 - . A4 . . C5 A4`,87,{swing:.109,lag:.022,legato:.92});
    a.line(0,16,`
      Bb4 - - . . . F4 . | E4 . . D4 . . . . |
      A3 - . . . . . . | . . . . Ab3 . Bb3 . |
      G3 - - . . . . . | . . . C#4 E4 . C#4 . |
      D4 - . . . . . . | . . . . Bb3 . C#4 E4`,60,{swing:sw,lag:.028});
    a.line(0,24,`
      F4 - . A3 C4 D4 F4 - | - E4 . B3 . D4 . F4 |
      A4 - G4 E4 . B3 C4 - | - . . Ab3 B3 . Db4 Eb4 |
      F4! - . C5 . A4 G4 - | - F4 D4 . . B3 D4 . |
      C#4 . E4 Bb4 - . A4 F4 | E4 - . . D4 - - .`,89,{swing:sw,lag:.036,legato:.96});
    a.line(1,2,'. . . . . . . A4 | G4 . F4 E4 . . . .',68,{swing:.136});
    a.line(1,6,'. . G4 - E4 . C5 . | Bb4 G4 . E4 . . . .',75,{swing:sw,lag:.013});
    a.line(1,11,'. . . . G5 F5 E5 . | D5 - . . . . . .',75,{swing:sw});
    a.line(1,14,`
      C5 . . . G5 . . . | A5 - F#5 . D5 C5 . A4`,76,{swing:sw});
    a.line(1,16,`
      G5 - D5 Bb4 D5 . F5 G5 | A5 - . E5 D5 C5 . E5 |
      G5 A5 . G5 E5 . A4 . | D5 . Bb4 Ab4 F4 . G4 D5 |
      E5 - D5 Bb4 . G4 A4 Bb4 | . C#5 Bb4 . G4 . E5 C#5 |
      D5 . A4 F4 E4 . C4 D4 | E4/G4 Bb4 . E5 . C#5 . .`,92,{swing:.098,lag:.014,legato:.78});
    a.line(1,25,`
      . . . . F5 . E5 . | . . C5 . B4 . G4 . |
      . . B4 - . F5 . . | D5 - . . A4 . D5 . |
      . . F5 D5 . B4 . . | . . . . . E5 C#5 . |
      B4 - . . . A4 . .`,67,{swing:sw});
    bars.forEach(([lo,fifth,c,e,g],i)=>{
      const t=4*i, verse=i<8, bridge=i>=16&&i<24, end=i>28;
      const v=verse?69:i<16?84:bridge?83:end?63:75;
      const chord=(at,strength,hold,turn)=>{
        a.at(2,at,c,strength*.91,hold);
        a.at(3,at+.016,e,strength,hold*.96);
        a.at(4,at+.035,turn?A.key(c)+12:g,strength*.78,hold*.92);
      };
      if(i===31) {
        a.at(5,t+.01,lo,76,3.54);
        chord(t,72,2.52,false);
        a.at(4,t+2.63,'D5',52,1.25);
        a.kit(7,i,'Y... .... .... ....',64);
        return;
      }
      const low=A.key(lo), next=A.key(bars[i+1][0]);
      const pull=next+(next>low?-1:1);
      a.at(5,t,lo,v,.89);
      if(!verse&&!end)a.at(5,t+1.013,i%2?A.key(e)-24:A.key(fifth),v*.8,.77);
      a.at(5,t+2.027,i%2?A.key(fifth):low+12,v*.85,.95);
      if(!verse||i%2)a.at(5,t+3.03,pull,v*.72,.73);
      if(i===0)chord(t,72,1.71,false);
      else if(i%2===0)chord(t+.62,v*.81,1.05,bridge);
      else chord(t+.015,v,1.47,false);
      if(!end||i===30)chord(t+(i%3===0?2.59:1.64),v*.93,bridge?.61:1.27,i%3===2);
      if(bridge&&i%2===0)chord(t+3.62,v*.73,.28,true);
      if(i>=2&&!end) {
        a.kit(6,i,verse?'.... R... .... r...':i%4===3?'k... R..r .... R.r.':'k... R... ..k. R...',74,sw,.015);
        a.kit(7,i,i%2?'Y... y.y. Y... y.h.':'y... H.y. y... H.y.',bridge?74:61,sw);
      } else if(i===29||i===30)a.kit(6,i,'.... r... .... ....',54,sw);
    });
    return a.finish();
  }

  return [nova(),iris(),meteor(),rime(),umbra(),corona(),gold(),hour()];
});
