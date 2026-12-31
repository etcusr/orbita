/* Before Dawn and Blue Windows · original performances for the Orbita keyboard.
   Read each row from left to right as eighth notes. Numbers are the visible
   keys, adjacent numbers a chord, a slash divides one pulse, a dot is a rest.
   The accents, tiny timing offsets and the independent orbits are part of
   the performance. No recordings have to be fetched to play these pieces. */
(function(root,factory){
  if (typeof module!=='undefined') module.exports=factory(require('./score.js'),require('./night.js'),require('./standard.js'));
  else root.OrbitaAlbum=factory(root.OrbitaScore,root.OrbitaNight,root.OrbitaStandard);
})(globalThis,(S,night,classic)=>{
  'use strict';
  const P=0, H=1, G=2, C=3, M=4, F=5, B=6, V=7;
  // Piano, harp, glass, cello, marimba, flute, upright bass, vibraphone.
  function piece(id,name,bpm,key,scale,space,colour,players,bars,{meter=4,swing=0}={}) {
    // Scale degree, instrument, level, orbital period, initial position,
    // and accompaniment times within one revolution.
    const planets=players.map(([degree,voice,volume,period,offset,onsets],i)=>{
      const p=S.createPlanet(i);
      const hits=onsets.map(t=>S.mod(t+offset,period)).sort((a,b)=>a-b);
      return {...p,degree,voice,volume,period,offset,hits};
    });
    const loop={...S.createLoop(),length:bars.length*meter,grid:0};
    bars.forEach((bar,i)=>{
      const pulses=bar.split(' ');
      if (pulses.length!==meter*2) throw Error(name+' · такт '+(i+1));
      pulses.forEach((pulse,j)=>{
        const strikes=pulse.split('/');
        strikes.forEach((keys,k)=>{
          if (keys==='.') return;
          const soft=keys.endsWith('-'), emph=keys.endsWith('!');
          const chord=keys.replace(/[!-]$/,'');
          const start=i*meter+j/2;
          const beat=start+(j%2?swing:0)+k*(.5+(j%2?-swing:swing))/strikes.length;
          // Roll chords up from the lowest register. Give connecting notes
          // slightly less weight than the beginning and end of a phrase.
          const level=emph?100:soft?48:k?59:j%2?70:j?82:94;
          [...chord].forEach((num,t)=>{
            const p=planets[Number(num)-1];
            if (!p || !S.putNote(loop,p.id,beat+t*13/960,Math.max(28,level-t*6))) {
              throw Error(name+' · '+(i+1)+' · '+keys);
            }
          });
        });
      });
    });
    loop.grid=.25;
    const score=S.validate({name,bpm,key,scale,space,planets,loop,meter});
    return {id,score,colour,beats:loop.length};
  }

  // The promenade begins on the quay. A pair of descending piano phrases
  // makes room for the low string, then returns one register higher.
  const water=piece('water','Тихая вода',72,2,2,66,'#71bfd0',[
    [11,G,42,16,6.5,[9.5]], [9,P,82,32,28,[15]], [7,P,85,16,3,[]],
    [6,H,50,16,11,[]], [4,H,47,8,2.5,[1.5,5.5]], [2,P,62,16,13,[6]],
    [-3,C,50,16,8,[4,12]], [-7,P,76,16,0,[8]]
  ],[
    '83 . . 2- 3 . 4 .',     '6 . 5 4 . 3 . .',
    '2! . . 3 4 . 6- .',    '5 . 3- . . . . 4-',
    '82 . . 3 5 . 4 3',      '2 . . 1- . 3 . .',
    '46 . 3 . 4 . 5 .',     '6 . . 5- 3 . . .',
    '81 . 2 . 3- . 4 .',    '6 . 4 2 . 3 5- .',
    '2 . . 1 32 . . 4-',    '5 . . . 6 . 4- 3-',
    '82! . . 3 . 4 5 .',    '63 . . 4 2- . 3 .',
    '61 . . 4 5 . . .',     '83- . . . . . . .'
  ]);

  // Short wooden offbeats. The kite climbs in two attempts, hangs above
  // the roof for four bars and snaps back into the opening syncopation.
  const kite=piece('kite','Бумажный змей',108,7,1,39,'#ffb468',[
    [12,H,49,16,7.5,[7.5]], [11,M,70,8,6,[]], [9,M,77,16,2,[]],
    [7,M,73,8,4,[]], [5,P,61,8,1.5,[2.5]], [4,H,62,8,7.5,[1.5,5.5]],
    [0,P,69,16,10,[4,12]], [-7,H,75,8,0,[0]]
  ],[
    '4! . 3 4 . 6 5- .',    '2 . . 3 . 4 6 3-',
    '4 . 3 4 . 6 5- .',     '1 . 2 . 3 . . 6-',
    '4/3- 4 . 2 . 6 5- .',  '3 2 . . 4! . . 3-',
    '5 . 3 1 . 2 3 .',      '4 . . 6- 7 . . .',
    '3 . 1 . . 4 3 2',      '5 . . 6 32 . 4- .',
    '1 . . 2 4 . 6 .',      '5 3 . 4 2! . . .',
    '7 . . . 6 . . 5-',     '4 . . . 3 . . 2-',
    '1! . . . . . 5 3',     '2 . 4- 3- . 6 . .',
    '4! . 3 4 . 6 5- .',    '2 . . 3 . 4 6 3-',
    '4 . 3/2- 4 . 6 5- .',  '1 . 2 . 3 . . 6-',
    '4! 3 . 2 5 . . 3',     '1 . 2 . . 4 3 .',
    '5 . 6 5 . 3 2 .',      '84 . . 7- . . . .'
  ],{swing:.055});

  // A slow three-beat piano and cello dance. The left hand changes its
  // answer on the second turn and leaves the last question unresolved.
  const balcony=piece('balcony','Балкон на Луну',80,5,3,59,'#c7abec',[
    [11,G,33,24,10.5,[8.5]], [9,P,74,24,3,[]], [8,P,67,12,8,[]],
    [7,P,79,12,2,[]], [4,H,45,12,9,[1,7]], [2,H,46,12,4,[2,8]],
    [-3,C,45,12,6,[3,9]], [-7,P,69,12,0,[0,6]]
  ],[
    '4 . . 3 2 .',   '4 . . . 5- .',   '6 . 4 3 . 5',   '4 . . . . .',
    '4 . . 3 2 .',   '1 . 2 . 3 .',    '4 . 5 6 3- .',  '5 . . . . .',
    '2! . . 4 5 .',  '3 . . 2 . 3',    '4! . 2 . . 4',   '6 . . 5 3 .',
    '1 . . 4 2 .',   '35 . . . 4 .',   '6 . . 4 3 .',    '2 . . . . 3-',
    '4 . . 3 2 .',   '4 . . . 5- .',   '6 . 4 3 . 5',    '4 . . 2- 3- .',
    '1 . 2 . . 3',   '4 . . 5 6 .',    '42 . . 3- . .',  '4- . . . . .'
  ],{meter:3});

  // The pulse is split 3+3+2 between a wooden key and the harp. A signal
  // of two glass notes against it is spaced further apart at each reply.
  const beacon=piece('beacon','Радиомаяк',120,4,0,49,'#ff9078',[
    [11,G,43,16,9,[]], [10,H,55,16,6,[]], [9,G,47,16,13.5,[5.5]],
    [7,M,69,8,3,[]], [6,H,47,8,6.5,[1.5]], [4,M,57,8,1,[3,6]],
    [0,P,67,16,10,[4,12]], [-7,P,73,8,0,[0]]
  ],[
    '4 . . 6 . . 5 .',     '1 . . 1- . . . 4',
    '7 . . 6 . . 4 .',     '2 . . 5 3 . 2 .',
    '4 . . 6 . . 5 4-',    '1 . . . 1- . . 6',
    '7 . 4 5 . 4 . 2',     '3 . . . 4 . . .',
    '8 . 2 . 4 . 2 .',     '5 . . 3 . . 1 .',
    '7 . 2 . 5 . 4 2',     '3 . . 5 6 . . .',
    '84 . 5 . . 1 . .',    '7 . . . . 1- 4 .',
    '2 . 4 6 . . 5 .',     '3! . . . . . . 6-',
    '4 . . 6 . . 5 .',     '1 . . . . . 1- .',
    '7 . . 6 4 . . 2',     '3 . 5 4 . . 2 .',
    '84 . . 5 . . 6 .',    '1 . . . . . . 1-',
    '7 . 4 . 2 . 5 .',     '84 . . . . . . .'
  ]);

  // A near-still passage in six. Cello and glass trade long notes with
  // deliberate rests between them; the high ostinato melts before dawn.
  const polar=piece('polar','Полярная ночь',48,0,0,85,'#74dfc9',[
    [14,G,32,24,7.5,[]], [11,H,52,24,3,[10]], [9,G,36,24,16.5,[5.5]],
    [7,P,69,24,10,[]], [6,C,48,24,21,[]], [4,C,49,12,6,[]],
    [2,H,54,12,9,[3]], [-7,P,68,24,0,[12]]
  ],[
    '84 . . . . 2-', '6 . . . 3 .', '5 . . . . .', '4 . . . 2- .',
    '1 . . . 3 .',   '6 . . 4- . .','5 . . . 7- .','4 . . . . .',
    '86 . . . . 2-', '4 . . . 5 .', '1 . . . . .', '6 . . 4- . .',
    '3 . . . 2 .',   '5 . . . . .', '84 . . . . .','1- . . . . .'
  ],{meter:3});

  // Morning. A loping marimba and the distant sound of a bell gradually
  // bring the first piano melody back to D, this time in the major mode.
  const tram=piece('tram','Утренний трамвай',100,2,1,46,'#ffcb94',[
    [11,G,41,32,11,[]], [9,P,81,16,6,[]], [7,P,83,16,2,[]],
    [6,H,49,16,14,[5]], [5,M,54,8,4.5,[2.5]], [4,M,50,8,1.5,[1.5,5.5]],
    [-3,H,56,16,11,[4,12]], [-7,P,69,16,0,[0,8]]
  ],[
    '3 . 5 6 . 4 . 2',   '3 . . 5 6 . 7- .',
    '2 . 3 4 . 5 3 .',   '1 . . . 2 . 3 .',
    '4 . 3 6 . 2 . 3',   '5 . . 4 3 . 2- .',
    '1 . 2 3 . 6 5 .',   '4 . . . . 3- 4- .',
    '5 . . 3 . 6 2 .',   '1 . . . . 2 4 .',
    '3 . 5 . . 4 6 .',   '2 . . 1 . 2 3 .',
    '7 . 4 . . 3 . .',   '6 . . 5 . 4 3 .',
    '1! . 2 . 3 . . .',  '4 . . . 5 . 6 .',
    '3 . 5 6 . 4 . 2',   '3 . . 5 6 . 7- .',
    '2 . 3 4 . 5 3 .',   '1 . . 2 4 . 3 .',
    '3! . . 2- 3 . 4 .', '5 . 6 4 . 3 . .',
    '2 . . 3 4 . 6 .',   '83 . . . . . . .'
  ],{swing:.085});

  // A second record. A pair of bass notes rocks between two chords.
  // The vibraphone leaves a gap for the flute halfway through.
  const blue=piece('windows','Синие окна',80,7,2,43,'#89b9fa',[
    [11,F,47,32,14,[]], [9,V,91,16,10,[]], [8,V,86,8,2,[]],
    [7,V,89,16,15,[]], [5,P,47,16,3,[11]], [4,P,44,8,3,[3]],
    [-4,B,53,16,12,[8]], [-7,B,64,16,0,[0]]
  ],[
    '64 . . 2 3 . 4- .',    '8- . 6 . 43 . . 6-',
    '5 . . 3 2 . . 4',      '7- 6- . 5 4 . 3- .',
    '4! . . 2 3 . 4- .',    '6 3- . 8 42 . . 6-',
    '5 . 4 3 . . 1 .',      '. 7- 3 . 4 . . .',
    '61 . . . . 2 3- .',    '4 . 2 . 1 . . 6-',
    '53 . 4 . 2 . 3 .',     '7- . . 5 4 . . 2-',
    '64 . . 2 3 . 4- .',    '8- . 6 3 42 . . .',
    '5 3 . 4 . 2 3 .',      '864- . . . . . . .'
  ],{swing:.105});

  // The flute takes a breath every two bars. The raised fourth is always
  // plucked by the harp, so the colour of the mode arrives between breaths.
  const roofs=piece('roofs','Над крышами',90,3,3,58,'#c7a6ec',[
    [13,F,75,24,9,[]], [11,F,86,12,8,[]], [10,H,35,24,17,[]],
    [9,F,86,12,1,[]], [8,H,37,12,6,[4,10]], [7,P,46,24,21,[2,8,16,20]],
    [4,H,42,12,3,[1,5,8]], [0,C,44,24,0,[0,6,18]]
  ],[
    '4 . . . . 2-',    '. . 4 . . 5',
    '6 . . 5 4 .',     '. 7 . . . .',
    '42- . . . . 3',   '2 . . . . 1-',
    '7 . 2 . . 4-',    '5 . . . 6- .',
    '1 . . . . 2-',    '3 . . 5 7 .',
    '4 . . . . 6-',    '7 . 4 . . .',
    '61 . . . 3 .',    '2 . . 7 3- .',
    '4 . 5 . . 2-',    '6 . . . . .',
    '4! . . . . 2',    '. . 4 . . 5',
    '6 5 . . 4 .',     '2 . . . . 3-',
    '1! . . . . .',    '2 . . . 4- .',
    '6 . 5 3 2- .',    '764- . . . . .'
  ],{meter:3});

  // A short pizzicato line turns a corner on the last eighth of each bar.
  // Drop the upper voices out for a bass break, then bring them back one
  // at a time, with the little glass bell over the final chord.
  const lamps=piece('lamps','Фонари',112,2,0,35,'#ffc386',[
    [14,G,56,32,14,[]], [9,P,80,16,10,[]], [7,V,84,16,2,[]],
    [6,M,36,32,17.5,[1.5,5.5,9.5,14.5,17.5,21.5,25.5]],
    [4,M,41,32,24,[2,6,10,15,18,22,26]],
    [-3,B,66,16,5,[]], [-4,B,67,16,13,[]], [-7,B,74,16,0,[0]]
  ],[
    '8! . . 6 . . 7 6-',    '83 . 2 . . 8- . 6',
    '7 . . 8- . 6 . 7',     '6 . 3 2 . . . 6-',
    '82 . . 6 . 3 7 6-',    '8 2- . . 3 8- . 6',
    '73 . 2 . 7 . . 8-',    '6 2 3 . 4- . . 6',
    '. 3 1 . . 6 7 .',      '8 4 2 . 3 . . 8-',
    '7 . . 8- . 6 7 2-',    '63 . . 1 . . 4- .',
    '8! . . 6 . . 7 6-',    '8 . 8- . . 7 . 6',
    '7 . . 8- . 6 . 7',     '6 7- 8 . . 6 . .',
    '83 . . 6 . . 7 6-',    '8 2 . . 3 8- . 6',
    '7 . 1 2 . 6 . 7',      '63 . . 2 3 . 4- 6-',
    '82 . . 6 . 3 7 6-',    '8 2- . . 3 . . 1',
    '7 . 3- 2 . 6 . 7-',    '831 . . . . . . .'
  ]);
  const tracks=[water,kite,balcony,beacon,polar,tram];
  return {night,nightName:'Ночная линия',name:'До рассвета',tracks,windowsName:'Синие окна',windows:[blue,roofs,lamps],
    classic,classicName:'Классика'};
});
