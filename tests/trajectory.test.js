'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {camera,tracks,point,tangent,turn,ellipse}=require('../src/trajectory.js');

const frames=[[320,131],[390,392],[390,844],[1344,356],[844,136],[1920,1080],
  [390,183],[720,1280],[1080,1920],[5120,1440],[800,90]];

test('moving projected orbits stay inside all four edges, including during overhead travel',()=>{
  for(const [w,h] of frames)for(const count of [1,2,4,6,8])
    for(let i=0;i<180;i++)for(const elevation of [0,.5,1]){
      const pose=camera(i/4,true,elevation);
      const {orbits}=tracks({w,h,count,padding:16,elevation,narrow:w<700,pose});
      for(const o of orbits){
        const e=ellipse(o),halfHeight=Math.hypot(e.ry,e.slope);
        assert.ok(e.rx>0&&e.ry>0&&e.rx<e.x&&e.rx<w-e.x);
        assert.ok(halfHeight<e.y&&halfHeight<h-e.y);
      }
    }
});

test('screen hits, the drawn conic and the tangent of a note all agree',()=>{
  for(const [w,h] of frames) for(const t of [0,4,7.66,11,15,28]){
    const pose=camera(t,true,0);
    const {orbits}=tracks({w,h,count:8,padding:17,elevation:0,narrow:w<700,pose});
    for(const o of orbits)for(let i=0;i<96;i++){
      const a=i/96,p=point(o,a),e=ellipse(o);
      const x=(p.x-e.x)/e.rx,y=(p.y-e.y+x*e.slope)/e.ry;
      assert.ok(Math.abs((x*x+y*y)-1)<1e-10);
      const hit=turn(o,p.x,p.y);
      assert.ok(Math.abs(Math.sin((hit-a)*Math.PI))<1e-10);
      const dt=1e-6,L=point(o,a-dt),R=point(o,a+dt),v=tangent(o,a);
      assert.ok(Math.abs((R.x-L.x)/(4*Math.PI*dt)-v.x)<1e-6);
      assert.ok(Math.abs((R.y-L.y)/(4*Math.PI*dt)-v.y)<1e-6);
    }
  }
});

test('overhead view is circular, reduced motion keeps the projection still',()=>{
  const base={w:1400,h:720,count:8,padding:40,narrow:false};
  for(const o of tracks({...base,elevation:1,pose:camera(12,true,1)}).orbits){
    assert.equal(o.k,0);
    assert.ok(o.slope===0&&Math.abs(o.rx-o.ry)<1e-8);
  }
  const posed=t=>tracks({...base,elevation:0,pose:camera(t,false,0)});
  assert.deepEqual(posed(15),posed(0));
});
