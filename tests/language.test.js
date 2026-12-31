const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');
const Radio=require('../src/radio.js');
const S=require('../src/score.js');

test('translated scores keep every playable event, timing and queue id',async()=>{
  const {english}=await import('../scripts/locale.mjs');
  const realm={};
  for (const file of ['score','arrange','night','standard','album','composer','radio','taste']) {
    runInNewContext(english(readFileSync(require.resolve('../src/'+file+'.js'),'utf8')),realm);
  }
  const en=realm.OrbitaRadio;
  assert.equal(en.album[0].score.name,'Still Water');
  for(const song of [...Radio.night,...Radio.album,...Radio.windows,...Radio.classics,...Radio.sketches]){
    const target=en.find(song.id);
    assert.ok(target);
    assert.notEqual(target.score.name,song.score.name);
    assert.equal(target.beats,song.beats);
    assert.equal(target.colour,song.colour);
    const notes=(api,track)=>JSON.stringify(api.events(track.score,0,track.beats));
    assert.equal(notes(S,song),notes(realm.OrbitaScore,target));
  }
});

test('missing translations fail the build, keyboard alternatives stay playable',async()=>{
  const {english}=await import('../scripts/locale.mjs');
  assert.throws(()=>english('<strong>Непереведённая фраза</strong>'),/translation/i);
  assert.equal(english('<span>Очередь</span>'),'<span>Queue</span>');
  assert.equal(english("'ФЫВАПРОЛ'"),"'ФЫВАПРОЛ'");
});
