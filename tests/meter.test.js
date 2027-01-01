const test=require('node:test');
const assert=require('node:assert/strict');
const Meter=require('../src/meter.js');

test('local frame meter separates render time from transitions and time off screen',()=>{
  const meter=new Meter();
  assert.equal(meter.sample(0,'orbits'),undefined);
  for(let i=1;i<50;i++)assert.equal(meter.sample(i*20,'orbits'),undefined);
  assert.equal(meter.sample(1000,'orbits'),50);
  meter.sample(1080,'planet');
  meter.sample(1096,'planet');
  meter.sample(1126,'cut');
  meter.sample(1186,'cut');
  meter.sample(1206,'galaxy');
  assert.equal(meter.sample(1220,null),null);
  meter.sample(8200,'galaxy');
  meter.sample(8216,'galaxy');
  const rows=meter.rows();
  assert.deepEqual(rows.map(x=>[x.id,x.frames,x.worst]),[
    ['orbits',50,20],['cut',4,80],['planet',1,16],['galaxy',1,16]
  ]);
  assert.equal(rows[1].seconds,.19);
  meter.clear();
  assert.deepEqual(meter.rows(),[]);
});

test('one stalled frame affects worst and mean without distorting the 95th percentile',()=>{
  const m=new Meter();
  let stamp=0;
  m.sample(0,'rise');
  for(let i=0;i<100;i++){
    stamp+=i===99?2350:i>=94?34:16;
    m.sample(stamp,'rise');
  }
  const [r]=m.rows();
  assert.equal(r.worst,2350);
  assert.equal(r.p95,34);
  assert.equal(r.fps,Math.round(100000/stamp));
});
