/* Night Line. Five original scores, played by the same instrument a visitor
   can play. Each part can be opened, transposed or reharmonised in the roll. */
(function(root,factory){
  if (typeof module!=='undefined') module.exports=factory(require('./arrange.js'));
  else root.OrbitaNight=factory(root.OrbitaArrange);
})(globalThis,A=>{
  'use strict';
  function transit() {
    // At first the top line is alone over long, descending chords. A second
    // player answers it two bars late, then takes over in the middle eight.
    const a=new A({id:'transit',name:'Ночная линия',bpm:92,key:6,scale:0,space:32,
      colour:'#f5ad75',bars:32,players:[
        [8,11,93],[11,8,45],[12,4,47],[8,2,57],[8,0,54],[13,-7,59],[15,7,67,36],[15,6,42,42]
      ]});
    const voicings={
      D:'D2 A2 C#4 F#4 A4', C:'C#2 G#2 B3 E4 G#4', F:'F#2 C#3 A3 E4 G#4',
      E:'E2 B2 G#3 D4 F#4', B:'B1 F#2 A3 D4 F#4', A:'A1 E2 G#3 C#4 E4',
      G:'G#1 D#2 B3 E4 G#4', X:'C#2 G#2 B3 E#4 G#4', U:'F#2 C#3 A3 C#4 F#4',
      L:'B1 F#2 A3 D4 C#4', M:'E2 B2 G#3 B3 E4'
    };
    const changes='D C F M D C B X D C F A B C D E A G U L D C B X D C F M D E U U'.split(' ');
    const swing=.035;
    const motif=`
      E5! - C#5 A4 . B4 C#5 - | - . G#4* . E4 G#4 B4 C#5 |
      A4 - - . . F#4~ A4 B4 | G#4 - . F#4 E4 - - .`;
    const answer=`
      E5! - C#5 A4 . B4 F#5 - | E5 - - C#5 B4 - G#4 . |
      A4 . F#4 - D4~ F#4 A4 C#5 | B4 - - . G#4~ A4 C#5 -`;
    a.line(0,0,motif,91,{swing});
    a.line(0,4,answer,91,{swing});
    a.line(0,8,motif,92,{swing});
    a.line(0,12,`
      D5 - . C#5 B4 . A4 F#4 | G#4 - E4 - . G#4 C#5/E5 C#5 |
      A4 - . B4 . F#5 E5 - | D5 - B4 G#4 E4 - - .`,90,{swing});
    a.line(0,16,`
      C#4 - E4 . . . . . | . . . B3 E4 - G#4 - |
      A4 - - . . . . . | . . F#4 - E4 D4 - . |
      A4 - . . . . C#5 - | B4 - G#4 . . E4~ G#4 B4 |
      D5 - . C#5 B4 A4 F#4 . | G#4 - . C#5 . G#4~ C#5 G#4`,82,{swing});
    a.line(0,24,motif,97,{swing});
    a.line(0,28,`
      E5! - C#5 A4 . B4 F#5 - | E5 - - D5 B4 - G#4 . |
      A4 - . C#5 . A4 G#4 - | F#4! - - - - - - .`,89,{swing});
    a.line(1,2,'. . . . C#5 - . . | . . . . . B4~ E5 .',60,{swing,lag:.018});
    a.line(1,6,'. . . . F#4 . A4 . | . . B4 . . . . .',68,{swing,lag:.018});
    a.line(1,8,`
      A4! - . . . . E5 - | . . . . . . G#4 B4 |
      C#5 . . . E5 . C#5 . | . . B4 G#4 . . E4 . |
      . . . . D5 . . . | . . B4 . . . . . |
      . . . . A4 . . C#5 | . . . . . . B4 .`,73,{swing,lag:.016});
    a.line(1,16,`
      . C#5 E5 - . B4 C#5 . | B4 - G#4 E4 . B4 - . |
      . A4 C#5 - . G#4 A4 . | F#4 - . . A4 C#5 . . |
      . A4 F#4 E4 . C#5 - . | . . E4 . E5 . . . |
      . . . A4 . . B4 . | . . G#4 . . . . .`,96,{swing});
    a.line(1,24,motif,58,{swing,lag:.02,shift:-12});
    a.line(1,29,'. . . . . . B4 . | . . . . . . C#5 . | . . F#4 . . . . .',61,{swing,lag:.016});
    for (const [i,ch] of changes.entries()) {
      const [root,fifth,low,mid,high]=voicings[ch].split(' ');
      const t=4*i, verse=i<8, bridge=i>=16&&i<24;
      const last=i===31, pull=i%8===7;
      const v=last?65:bridge?67:verse?78:84;
      a.at(2,t+.012,high,v,3.54);
      for(const [off,len,acc] of (last?[[0,3.5,1]]:verse||bridge?[[0,2.1,1],[2.5+swing,.74,.62]]:
          [[0,.89,1],[1.5+swing,.77,.79],[2.75,.71,.67]])) {
        a.at(3,t+off+.018,mid,v*acc,len);
        a.at(4,t+off,low,v*acc,len+.05);
      }
      a.at(5,t,root,i===31?66:92,last?3.17:verse?1.77:1.13);
      if (!last) {
        if (!verse&&!bridge) a.at(5,t+1.5+swing,fifth,70,.34);
        if (!bridge||i>19) a.at(5,t+2.5+swing,verse?fifth:root,verse?57:77,.56);
        if (i%2===1&&i<29) {
          const next=A.key(voicings[changes[i+1]].split(' ')[0]);
          a.at(5,t+3.5+swing,next+(A.key(root)<next?-1:1),54,.34);
        }
      }
      if (i>=30) {if (i===30) a.kit(6,i,'K... .... .... ....',80);continue;}
      if (i<2||bridge&&i<18) {
        a.kit(6,i,i%2?'.... R... .... r...':'K... .... .... r...',i<2?63:42);
        continue;
      }
      const snare=i<8||bridge?'R':'S';
      const hits=pull?'K... R..k ..m. R.m.':i%2?'K..k R... ..K. R...':'K... R..k K... R...';
      a.kit(6,i,hits.replaceAll('R',snare),verse?73:bridge?66:83,swing);
      const hats=verse||bridge?'..H. ..h. ..H. ..h.':pull?'H.h. H.h. H..h H...':i%2?'h.H. h.Hh h.H. h.o.':'h.H. h.H. h.Hh h.H.';
      a.kit(7,i,hats,verse?54:bridge?46:68,swing,.006);
    }
    return a.finish();
  }
  function citrus() {
    // A sunny courtyard. The clarinet leans behind the bass, the bells
    // intercept it, and the rim clicks anticipate the second bar.
    const a=new A({id:'citrus',name:'Сицилийский дворик',bpm:112,key:5,scale:1,space:20,
      colour:'#eac663',bars:32,players:[
        [9,7,82],[7,9,65],[8,5,45],[8,2,47],[8,0,42],[6,-7,59],[15,4,50,37],[15,6,36,42]
      ]});
    const voicings={
      F:'F2 C3 A3 E4 G4', D:'D2 A2 C4 F#4 A4', G:'G2 D3 Bb3 F4 A4',
      C:'C2 G2 Bb3 E4 A4', A:'A2 E2 C#4 G4 Bb4', d:'D2 A2 C4 E4 F4',
      g:'G2 D3 B3 E4 F4', f:'F2 C3 A3 Eb4 G4', B:'Bb2 F2 A3 D4 F4',
      b:'Bb2 F2 Ab3 Db4 F4', e:'E2 Bb2 G3 D4 F4', a:'A2 E2 G3 C#4 F4',
      c:'C2 G2 Bb3 Eb4 G4', p:'A2 E2 C4 E4 G4', Y:'F2 C3 A3 D4 G4'
    };
    const changes='F D G C F A d g G C p D G C F f B b p D G C e a d g G C p D G C'.split(' ');
    const head=`
      . C4 F4 G4 A4! - . C5 | . B4 A4* . F#4 - . D4 |
      G4 - . F4 A4 - G4 D4 | E4* . C4 . . . . .`;
    const tag=`
      . C4 F4 G4 A4! - . C5 | . Bb4 A4* . G4 E4 C#4 E4 |
      F4 - A4 . . G4 F4 D4 | E4 - . D4 B3* . . .`;
    const pocket={lag:.027,legato:.84,swing:.012};
    a.line(0,0,head,89,pocket);
    a.line(0,4,tag,87,pocket);
    a.line(0,8,`
      . D4 G4 A4 Bb4 - A4 F4 | E4 - . . . G4 C4 . |
      . E4 G4 A4 C5! . B4 A4 | F#4 - . . . . A3 D4 |
      F4* . G4 A4 Bb4 - G4 . | . F4 E4 D4 C4 - . G3 |
      A3 - C4 . . . . . | . . . C4 Eb4 G4 A4 C5`,89,pocket);
    a.line(0,16,`
      D5 - - C5 Bb4 - A4 F4 | Ab4 - . . . . . . |
      C5 - B4 A4 G4 - E4 C4 | F#4 - . . . . . . |
      Bb4 - A4 G4 F4 - . D4 | E4* . G4 . C5 - . Bb4 |
      A4 - G4 F4 D4 - G4 . | . E4 C#4 E4 . G4 Bb4 A4`,84,pocket);
    a.line(0,24,`
      F4 - . E4 D4 - C4 . | B3* . D4 . . F4 E4 D4 |
      G4 . . A4 Bb4 - G4 F4 | E4 - . . . . . . |
      . C4 E4 G4 A4! - . C5 | . B4 A4* . F#4 - . D4 |
      G4 - . F4 A4 . G4 E4 | F4! - - - . . . .`,90,pocket);
    a.line(1,2,'. . . . . . . . | . . . G4 C5 . A4 G4',87);
    a.line(1,7,'. . . . . G4 A4 B4',91);
    a.line(1,9,'. . . D5 E5 . . . | C5 . . . . . . . | . . C5 A4 F#4 . . .',89);
    a.line(1,14,'. . . A4 C5 . E5 G5 | F5 - C5 . . . . .',90);
    a.line(1,17,'. . F5 Db5 Bb4 . Ab4 F4 | E4 - . . . . . . | . . A4 C5 D5 . C5 A4',89);
    a.line(1,20,'G4 . . . . . . . | . . . . E5 . . . | . . . . . . . G4 | . . A4 . . . E5 .',72);
    a.line(1,24,'D5 . . . . A4 C5 D5 | . . . G4 . . . . | . . Bb4 . . . . . | . . . G4 C5 . E5 G5',86);
    a.line(1,31,'A4 . . G4 A4 C5 F5 -',90);
    const comp=(t,ch,gain,gate)=>{
      const [,,l,m,h]=voicings[ch].split(' ');
      a.at(4,t,l,gain,gate);
      a.at(3,t+.010,m,gain*.91,gate);
      a.at(2,t+.023,h,gain*.86,gate);
    };
    for(const [i,ch] of changes.entries()) {
      const t=i*4,[root,fifth]=voicings[ch].split(' ');
      const last=i===31, answer=i%4===3, hush=i===7||i===15||i===23;
      if (last) {
        a.at(5,t,'F2',97,2.4);comp(t,'Y',91,1.31);comp(t+2.5,'F',67,.55);
        a.kit(6,i,'K... .... ..r. ....',68);
        continue;
      }
      const pattern=hush?[[0,.63],[1.5,.57],[3.5,.21]]:i%2?
        [[.5,.31],[1.5,.38],[3,.44]]:[[0,.49],[1.5,.43],[2.5,.31]];
      for (const [j,d] of pattern) comp(t+j,ch,j>0?68:86,d);
      a.at(5,t,root,94,1.06);
      if (!hush) a.at(5,t+2,fifth,83,1.11);
      if (answer||i%4===1) {
        const next=i===29?43:A.key(voicings[changes[i+1]].split(' ')[0]);
        a.at(5,t+3.5,next+(A.key(fifth)<next?-1:1),59,.42);
      } else a.at(5,t+1.5,root,50,.29);
      a.kit(6,i,hush?'K... ..R. ...r ..R.':i%2?'K.r. .... K.R. ..r.':'K... ..R. k... R..r',82,.005);
      if (i>=2&&!hush) a.kit(7,i,i%2?'h.H. h.Hh h.H. h.o.':'h.Hh h.H. h.Hh h.H.',56,.012,.008);
    }
    return a.finish();
  }
  function magnet() {
    // A motor in sixteenths against a long, almost half-time melody.
    // The fifth verse strips the pulse back to reveal the counterline.
    const a=new A({id:'magnet',name:'Магнитный след',bpm:124,key:0,scale:0,space:26,
      colour:'#89d9de',bars:40,players:[
        [14,11,85],[8,7,44],[12,4,52],[12,2,49],[4,9,39],[13,-7,61],[15,0,78,36],[15,4,45,39]
      ]});
    const rows={
      A:'Ab1 Eb2 C4 G4 Eb4 C5', C:'C2 G2 Eb4 G4 C4 D5', G:'G1 D2 Bb3 F4 D4 Bb4',
      B:'Bb1 F2 D4 F4 Bb3 C5', E:'Eb2 Bb2 G3 D4 Bb3 G4', F:'F2 C3 Ab3 Eb4 C4 Ab4',
      D:'D2 A2 Bb3 D4 F4 Bb4', S:'G1 D2 B3 D4 G3 F4', M:'C2 G2 Eb4 G4 C4 C5'
    };
    const changes='A C G B A C G B A C G B A C F B E D C G A F B S A C G B A C G B E D F C A B M M'.split(' ');
    const call=`
      . G4 C5 - - Eb5 D5 C5 | G4 - - . . F4 G4 Bb4 |
      D5 - . Bb4 - A4 G4 - | F4 - - - . D4 F4 G4`;
    const lift=`
      . G4 C5 - - Eb5 D5 C5 | G5! - - F5 . Eb5 D5 - |
      C5 - Ab4 . . G4 F4 - | D4 - F4 - G4 Bb4 - .`;
    a.line(0,2,'. . . . . . G4 - | - . . . . . D4 F4',70);
    a.line(0,4,call,90);
    a.line(0,8,call,95);
    a.line(0,12,lift,96);
    a.line(0,16,`
      G4 - . Bb4 - G4 . F4 | D4 - . F4 - . . G4 |
      Eb4 - . G4 - C5 - . | Bb4 - A4 . . . D4 F4 |
      G4 - . Eb4 . C4 - . | F4 - . Ab4 . C5 - . |
      D5 - C5 . Bb4 - F4 - | G4 - B4 . D5! - - .`,82,{legato:.98});
    a.line(0,24,call,95);
    a.line(0,28,`
      . G4 C5 - - Eb5 D5 C5 | G5! - - F5 . Eb5 D5 - |
      D5 - Bb4 - . A4 G4 - | F4 - - D4 F4 G4 Bb4 D5`,98);
    a.line(0,32,`
      . G5 F5 Eb5 . D5 - . | Bb4 - - . . F4 Bb4 - |
      Ab4 - C5 Eb5 - F5 Eb5 C5 | G4 - - . Eb4 - G4 - |
      . G4 C5 - - Eb5 D5 C5 | F5 - - D5 - Bb4 G4 - |
      C5! - - - . G4 . Eb4 | C4 - - - - - - -`,93);
    a.line(4,8,'. . Eb5 . . . G4 Bb4 | . . C5 . . . Eb5 . | . . D5 . . . . Bb4 | . . F4 . . . Bb4 .',68);
    a.line(4,12,'. . . Eb5 . . . C5 | . . . G4 . . C5 . | . Eb5 . . Ab4 . . . | Bb4 . . F5 . D5 . Bb4',71);
    a.line(4,16,`
      . . . . . . . Bb4 | . D5 . F5 . D5 . . |
      . . . . . . . G4 | . Bb4 . D5 . Bb4 . . |
      . . . . . C5 . G4 | . . . . . Eb5 . Ab4 |
      . . F4 Bb4 . D5 F5 . | . . D5 . . . G5 .`,80);
    a.line(4,24,call,51,{lag:.034,shift:-12});
    a.line(4,28,'. . . Eb5 . . . C5 | . . . G4 . . C5 . | . D5 . . G4 . . . | Bb4 . . F5 . D5 . Bb4',66);
    a.line(4,34,'. . . C5 . . . Ab4 | . . G4 . . . Eb5 . | . . . . . . . C5 | . . F5 . . D5 . .',73);
    for(const [i,ch] of changes.entries()) {
      const t=i*4,[bass,fifth,l,h,x,z]=rows[ch].split(' ');
      const middle=i>=16&&i<24, up=i>=8&&!middle&&i<36, last=i>=38;
      a.at(2,t+.012,h,last?58:86,3.8);
      a.at(3,t,l,last?64:86,3.7);
      const arp=last?[x,l,h,z]:middle?[l,h,x,z]:
        i%2?[x,h,z,l,h,z]:[x,l,h,l,z,h];
      const times=last?[0,.5,1.5,2]:middle?[0,.75,2,2.75]:
        i%2?[.25,.75,1,1.75,2.5,3.25]:[0,.5,.75,1.5,2.25,3];
      if (i<39) arp.forEach((note,j)=>a.at(1,t+times[j]+.007,note,[93,76,88,68,85,72][j],.37));
      if (last) {
        a.at(5,t,bass,i===38?92:58,2.93);
        if (i===38) a.kit(6,i,'K... .... .... ....',97);
        continue;
      }
      const pattern=middle||i<4||i>=36?[[0,0,1.36],[2.5,1,.75]]:
        i%2?[[0,0,.42],[.75,2,.46],[1.5,0,.42],[2,0,.57],[3.5,1,.36]]:
        [[0,0,.47],[.5,2,.35],[1.5,0,.37],[2.5,1,.35],[3.25,0,.4]];
      for(const [time,index,dur] of pattern) a.at(5,t+time,[bass,fifth,A.key(bass)+12][index],index?69:90,dur);
      if (i<2||middle&&i<20) {if (i===0||i===16) a.kit(7,i,'Y... .... .... ....',58);continue;}
      const fill=i%8===7;
      a.kit(6,i,fill?'K... S..k K.m. S.mm':up?'K... K... K... K...':i%2?'K... .... K..k ....':'K... ...k K... ....',up?88:77);
      a.kit(7,i,fill?'..h. .... ..h. O...':up&&i%2?'..H. C.h. ..O. C.hh':
        up?'..O. C.h. ..H. C.h.':'..h. C... ..h. C...',up?81:66,0,.008);
    }
    return a.finish();
  }
  function snow() {
    // A small waltz for strings. The bow carries a single breath through
    // the first two bars of each phrase before the keys reply in thirds.
    const a=new A({id:'snow',name:'Снег на стекле',bpm:68,key:4,scale:0,space:51,
      colour:'#adcdea',bars:32,meter:3,players:[
        [10,11,74],[0,9,65],[1,4,27],[0,5,45],[8,0,45],[3,-7,61],[12,2,34],[2,14,44]
      ]});
    const voicings={
      e:'E2 B2 G3 B3 F#4', C:'C3 G3 E3 B3 G4', G:'G2 D3 B3 D4 G4',
      D:'D3 A3 F#3 A3 F#4', a:'A2 E3 A3 C4 E4', b:'B2 F#3 A3 D4 F#4',
      B:'B2 F#3 A3 D#4 F#4', U:'E2 B2 G3 B3 E4', F:'F#2 C3 A3 C4 E4',
      h:'B2 E3 G3 B3 E4', d:'F#2 A2 D3 A3 D4', A:'A2 E3 G3 C#4 E4'
    };
    const changes='e C G D a b C B e C G D a B U h C D b e a A D B e C G d a B U U'.split(' ');
    const bow={legato:.985,lag:.016};
    const theme=`
      B4 - - A4 G4 F#4 | E4 - - - . . |
      D4 - G4 - B4 D5 | A4 - - - - .`;
    const fall=`
      C5 - - B4 A4 G4 | F#4 - . D4 F#4 A4 |
      G4 - - - E4 - | D#4 - - - . F#4`;
    a.line(0,0,theme,81,bow);
    a.line(0,4,fall,80,bow);
    a.line(0,9,'. . . . E4 G4 | B4 - - - - . | A4 - - - . .',68,bow);
    a.line(0,13,'. . F#4 - A4 - | G4 - - F#4 E4 - | - - . . . .',77,bow);
    a.line(0,16,`
      E5! - D5 - B4 - | A4 - . F#4 A4 C5 |
      D5 - - B4 A4 - | G4 - - - . . |
      A4 - C5 - E5 - | G5! - - E5 C#5 - |
      D5 - - - - . | F#4 - . A4 B4 F#5`,89,bow);
    a.line(0,24,`
      B4 - - A4 G4 F#4 | E4 - - - . . |
      D4 - G4 - B4 D5 | A4 - . A4 B4 A4 |
      C5 - B4 A4 E4 - | F#4 - . D#4 F#4 A4 |
      G4 - - F#4 E4 - | - - - - . .`,80,bow);
    a.line(1,1,'. . . G4 B4 E5 | . . . . . . | . . . . F#4 A4',78);
    a.line(1,6,'. . B4 . G4 . | . . A4 F#4 . .',69);
    a.line(1,8,theme,94,{legato:1.04});
    a.line(1,12,`
      C5 - - B4 A4 G4 | F#4 . D#4 - . F#4 |
      E4 - . G4 B4 E5 | B4 - - . F#5 G5`,81);
    a.line(1,16,`
      . . G4 . B4 . | F#4 . . . . . |
      . . . . . F#4 | B4 - G4 B4 E5 . |
      . . E4 . A4 . | C#5 - . A4 E4 . |
      F#4 A4 D5 - . A4 | B4 - . . . .`,73);
    a.line(1,25,'. . . G4 B4 E5 | . . . . . . | . . . . F#4 A4',70);
    a.line(1,28,'. . A4 . . . | . . . B4 . . | . . G4 . B4 . | E5 - - - - .',65);
    const glass=[[0,0,'B5'],[1,2.5,'E6'],[4,0,'C6'],[7,2,'A5'],[8,0,'B5'],[11,0,'A5'],
      [15,2,'G5'],[16,0,'E6'],[20,0,'A5'],[21,0,'G6'],[23,2,'F#6'],[24,0,'B5'],[28,0,'C6'],[31,0,'E6']];
    for(const [i,t,n] of glass) a.at(7,i*3+t,n,64,2.4);
    for(const [i,ch] of changes.entries()) {
      const t=3*i,[root,fifth,l,m,h]=voicings[ch].split(' ');
      const build=i>=16&&i<24, last=i>=30, quiet=i<4||i===15||last;
      const weight=build?1.12:quiet?.76:.95;
      a.at(5,t,root,83*weight,i%2?2.16:2.68);
      a.at(6,t+.032,h,67*weight,2.61);
      a.at(4,t+.008,l,75*weight,last?2.8:1.42);
      if (i===31) {
        a.at(3,t+.047,m,60,2.98);
        continue;
      }
      a.at(3,t+1.013,m,66*weight,.84);
      if (i!==15) a.at(4,t+2.027,l,50*weight,.85);
      if (!quiet) {
        a.at(2,t+.526,fifth,54*weight,.64);
        a.at(2,t+1.56,build?m:l,58*weight,.85);
        if (i%2===0||build) a.at(2,t+2.545,build?h:m,44*weight,.61);
      }
    }
    return a.finish();
  }
  function tides() {
    // The waves cross the four-beat bar in groups of three. A flute picks
    // out the high points. On the last pass the accompaniment ebbs away.
    const a=new A({id:'tides',name:'Прилив',bpm:86,key:9,scale:1,space:43,
      colour:'#e49d97',bars:32,players:[
        [5,9,90],[11,7,39],[7,4,48],[1,2,35],[4,0,45],[6,-7,51],[12,5,50],[15,1,30,51]
      ]});
    const rows={
      A:'A2 E3 A3 B3 C#4 E4', E:'G#2 E3 G#3 B3 E4 F#4', F:'F#2 C#3 A3 C#4 E4 A4',
      D:'D2 A2 F#3 A3 C#4 E4', B:'B2 F#3 A3 B3 D4 F#4', C:'C#3 G#3 B3 C#4 E4 G#4',
      U:'E2 B2 G#3 B3 E4 A4', M:'E2 B2 G#3 B3 D4 E4', H:'C#3 E3 A3 C#4 E4 A4',
      L:'A2 E3 G3 C#4 E4 G4', d:'D2 A2 F3 A3 D4 F4', Z:'A2 E3 A3 C#4 E4 A4'
    };
    const changes='A E F D A E B M D H B U F C D M A E F D H L D d A E F D B M A Z'.split(' ');
    const phrase=`
      . . E4 A4 - B4 C#5 - | - . B4 - E4 - - . |
      . . E4 A4 - B4 C#5 E5 | F#5 - - E5 - - . .`;
    const air={lag:.022,legato:.97};
    a.line(0,0,phrase,83,air);
    a.line(0,4,`
      . . E4 A4 - B4 C#5 - | B4 . G#4 - . E4 - . |
      D4 - F#4 A4 - C#5 B4 - | - - E4 - - . . .`,82,air);
    a.line(0,8,`
      A4 - . F#4 A4 B4 C#5 - | E5 - C#5 - . B4 A4 . |
      F#4 - . D4 F#4 A4 B4 - | E5 - B4 - . . . . |
      C#5 - . A4 C#5 - E5 - | G#5 - - E5 C#5 - . . |
      F#5 - E5 C#5 - A4 B4 - | - . G#4 - E4 - . .`,92,air);
    a.line(0,18,'. . . . A4 - . . | . . . . F#4 - . .',63,air);
    a.line(0,20,`
      . . . . E4 - . G#4 | A4 - - G4 . . . . |
      F#4 - - . E4 F#4 A4 - | - . F4 - D4 - . .`,81,air);
    a.line(0,24,phrase,94,air);
    a.line(0,28,`
      D5 - . C#5 B4 A4 F#4 - | G#4 - . A4 B4 - E5 - |
      C#5 - - B4 - . E4 - | A4! - - - - - . .`,77,air);
    a.line(1,0,'C#5 . E5 . . . . . | . . . . . B4 . G#4 | . A4 . . . . . . | . . A4 . . F#4 . E4',82);
    a.line(1,4,'C#4 . . . . . E4 . | . . . E5 . . B4 . | D4 . . . . . . . | . . G#4 . . E5 . B4',74);
    a.line(1,8,`
      F#4 . A4 . . . E4 . | . C#5 . . A4 . E4 . |
      D4 . F#4 . . . B4 . | . . . . E5 . B4 G#4 |
      A4 . C#5 . . . C#4 . | . . G#4 . . . E5 . |
      . A4 . . F#4 . . . | . E4 . . G#4 B4 E5 .`,72);
    a.line(1,16,phrase,99,{lag:.011,shift:-12});
    a.line(1,20,`
      . A4 C#5 . . E5 C#5 . | . G4 C#5 . . E5 C#5 . |
      . A4 F#4 . . E4 . F#4 | . F4 D4 . . A4 . F4`,92);
    a.line(1,24,'. . . . A4 . . . | G#4 . . . . . B4 . | . . . . C#5 . . . | . . . F#4 . A4 . C#5',73);
    a.line(1,28,'. . A4 . . F#4 . . | . . . . . E4 . B4 | A4 . . . . . . . | . . . . . . . .',62);
    for(const [i,ch] of changes.entries()) {
      const t=4*i,[root,fifth,l,m,h,z]=rows[ch].split(' ');
      const peak=i>=8&&i<16||i>=22&&i<28,slow=i>=16&&i<20,end=i>=29;
      a.at(6,t+.021,h,peak?81:60,end?3.9:3.72);
      a.at(5,t,root,i===31?59:87,1.66);
      a.at(2,t+.011,l,peak?88:63,2.4);
      if (i===31) {
        a.at(3,t+.045,m,49,3.8);
        continue;
      }
      const pattern=i%2?[l,m,h,z,h,m]:[fifth,l,m,h,z,h];
      if (!slow) {
        const offsets=[.02,.68,1.33,2.03,2.68,3.333];
        pattern.forEach((note,j)=>{
          if ((end||i<2)&&j%2) return;
          a.at(3,t+offsets[j],note,(peak?1:.75)*[71,46,54,76,45,56][j],.91);
        });
      }
      if (i>1&&!end) {
        a.at(4,t+1.5,fifth,slow?51:81,.41);
        a.at(4,t+3,peak?l:root,slow?61:84,.43);
        if(peak) a.at(5,t+2,fifth,62,.81);
      }
      if (i%8===0) a.kit(7,i,'Y... .... .... ....',70);
      else if (peak) a.kit(7,i,i%2?'..H. ..h. ..H. ..o.':'k... ..h. ..H. ..h.',72);
      else if(i%4===3&&!end) a.kit(7,i,'.... .... .... ..o.',62);
    }
    return a.finish();
  }
  return [transit(),citrus(),magnet(),snow(),tides()];
});
