'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Quality=require('../src/quality.js');
const run=(q,name,n,ms=16.67,active=true)=>{
  for(let i=0;i<n;i++)q.sample(name,q.time=(q.time||0)+ms,active);
  return q.level(name);
};

test('a single missed frame, a hidden tab or a transition does not lower detail',()=>{
  const q=new Quality();
  run(q,'orbits',54);
  run(q,'orbits',1,105);
  run(q,'orbits',120);
  run(q,'orbits',8,400);
  run(q,'orbits',70,50,false);
  assert.equal(q.level('orbits'),0);
});

test('a sustained slowdown affects one scene, recovery requires several smooth seconds',()=>{
  const q=new Quality();
  assert.equal(run(q,'orbits',60,28),1);
  assert.equal(run(q,'orbits',70,28),2);
  assert.equal(run(q,'galaxy',160),0);
  assert.equal(run(q,'orbits',350),2);
  assert.equal(run(q,'orbits',180),1);
  assert.equal(run(q,'orbits',530),0);
});

test('manual detail and smooth preferences work at any cadence',()=>{
  const q=new Quality();
  q.choose('detail');
  assert.equal(run(q,'planet',80,53),0);
  q.choose('smooth');
  assert.equal(run(q,'planet',700),2);
  assert.equal(q.level('rise'),2);
  q.choose('invalid');
  assert.equal(q.mode,'auto');
  assert.equal(q.level('planet'),0);
  assert.equal(run(q,'planet',72,49),2);
});
