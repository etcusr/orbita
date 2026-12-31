const test=require('node:test');
const assert=require('node:assert/strict');
const D=require('../src/director.js');
const R=require('../src/radio.js');
const tracks=[...R.night,...R.album,...R.windows,...R.classics,
  ...['r10009txt5a12l75492q5','r100000000001c0001000','r11z141z35b344e7733g5'].map(R.find)];

test('Every cut lands on a downbeat, respects its pace and leaves room at both ends',()=>{
  for(const [mode,min,max] of [['quick',6,13],['music',10,24],['slow',21,45]]) {
    for(const track of tracks) {
      const cuts=D.arrange(track,mode);
      const full=track.beats*60/track.score.bpm;
      if(full>max)assert.ok(cuts.length,track.id+' '+mode);
      let from=0;
      for(const to of [...cuts,track.beats]) {
        if(to!==track.beats)assert.equal(to%(track.score.meter||4),0);
        const seconds=(to-from)*60/track.score.bpm;
        assert.ok(seconds>=min-.0001&&seconds<=max+.0001,[track.id,mode,seconds]);
        from=to;
      }
    }
  }
});

test('Arrangement follows the written entrances, even for an identical tempo and length',()=>{
  const t=R.night[0], saved=JSON.stringify(t);
  const a=D.arrange(t), b=D.arrange({...t,score:{...t.score,loop:null}});
  assert.notDeepEqual(a,b);
  assert.deepEqual(D.arrange(t),a);
  assert.equal(JSON.stringify(t),saved);
  assert.ok(a.length>=3);
  assert.ok(D.arrange(t,'quick').length>a.length);
  assert.ok(D.arrange(t,'slow').length<a.length);
  assert.deepEqual(D.arrange(t,'track'),[]);
  assert.deepEqual(D.arrange(t,'bad mode'),[]);
  assert.deepEqual(D.arrange({...t,beats:4}),[]);
});

test('Close-ups change subject and also support one-part personal scores',()=>{
  for(const track of tracks) {
    const id=D.subject(track,0,track.beats,null);
    assert.ok(track.score.planets.some(p=>p.id===id));
    const other=D.subject(track,0,track.beats,id);
    assert.notEqual(other,id);
  }
  const score={...R.night[0].score,planets:[R.night[0].score.planets[5]],loop:null};
  assert.equal(D.subject({score},0,16,5),5);
});
