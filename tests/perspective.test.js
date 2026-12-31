'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Lights = require('../src/constellation.js');
const T = require('../src/trajectory.js');

test('Perspective wake retains exact orbit, normals and leading impact through camera motion',()=>{
  let count=0,maxGap=0,maxAngleError=0,maxImpact=0;
  let points=[];
  const gradient={addColorStop(){}};
  const ctx={
    save(){},restore(){},moveTo(){},lineTo(){},beginPath(){},closePath(){},
    stroke(){},fill(){},fillRect(){},bezierCurveTo(...values){assert.ok(values.every(Number.isFinite))},
    createRadialGradient(x,y,zero,ax,ay,r){points.push({x,y,r});return gradient},
    createLinearGradient(){return gradient},
  };
  for (const [w,h] of [[320,216],[390,311],[390,580],[1300,622],[1536,428],[1080,1920],[1920,1080]]) {
    for(const elevation of [0,.45,1]) for(const time of [0,5,19,44,91]){
      const pose=T.camera(time,true,elevation),narrow=w<700;
      const scale=Math.min(1.56,Math.max(narrow?.43:.53,Math.min(w*.437/590,h/545)))*(1-elevation*.16)*(1.08+pose.dolly*.046);
      const {cx,cy,orbits}=T.tracks({w,h,count:8,padding:24*scale*1.04+5,elevation,narrow,pose});
      const options={cx,cy,scale,radius:20,mode:'constellation',reduce:false};
      const lights=new Lights();
      for(const [id,orbit] of orbits.entries()) {
        for(const a of [.003,.245,.416,.499,.621,.771,.98]){
          const p={id},r=Math.max(7,scale*(14+id*3));
          const body={p,orbit,r,a,...T.point(orbit,a),color:'#e4cc11'};
          lights.clear();lights.flash(id,0,false,{velocity:.9,voice:0});
          points=[];
          lights.draw(ctx,[body],80,options);
          const flares=points.filter(v=>Math.abs(v.r-21*(.49+.51*scale))<1e-7);
          const d=T.tangent(orbit,a),n=Math.hypot(d.x,d.y);
          assert.ok(flares.length>0);
          const alignment=Math.max(...flares.map(v=>{
            const x=v.x-body.x,y=v.y-body.y;
            return (x*d.x+y*d.y)/(Math.hypot(x,y)*n);
          }));
          maxImpact=Math.max(maxImpact,Math.abs(alignment-1));
          lights.draw(ctx,[body],710,options);
          for(const pt of lights.path){
            const angle=T.turn(orbit,pt.x,pt.y);
            const q=T.point(orbit,angle),t=T.tangent(orbit,angle);
            maxGap=Math.max(maxGap,Math.hypot(pt.x-q.x,pt.y-q.y));
            const length=Math.hypot(t.x,t.y);
            maxAngleError=Math.max(maxAngleError,Math.hypot(pt.nx-t.y/length,pt.ny+t.x/length));
            count++;
          }
        }
      }
    }
  }
  assert.equal(count,194040);
  assert.ok(maxGap<1e-9);
  assert.ok(maxAngleError<1e-12);
  assert.ok(maxImpact<1e-12);
});
