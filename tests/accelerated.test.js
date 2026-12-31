'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function renderer(fast) {
  let buffers=0;
  const gradient=()=>({addColorStop(){}});
  const env = {
    Path2D: class {moveTo(){}lineTo(){}closePath(){}},
    OffscreenCanvas: class {
      constructor(w,h) {assert.equal(w,96);assert.equal(h,96);buffers++}
      getContext() {return {createRadialGradient:gradient,fillRect(){}}}
    }
  };
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/constellation.js'),'utf8'), env);
  const lights = new env.OrbitaLights();
  const positions = Array.from({length:8},(_,id)=>{
    const a=id*.123, angle=2*Math.PI*a,rx=36+id*17,ry=29+id*13,slope=rx*.19;
    return {p:{id},a,orbit:{rx,ry,slope},x:195+rx*Math.cos(angle),y:155+ry*Math.sin(angle)-slope*Math.cos(angle),
      r:7+id,color:'#'+(0xe4cc11+id*312).toString(16)};
  });
  const options={cx:195,cy:155,radius:20,scale:.44,mode:'constellation',reduce:false};
  for(let i=0;i<8;i++)lights.flash(i,i*31,true,{gate:.5,voice:i,midi:48+i,velocity:.9});
  return function render(ms) {
    const paths=[],glows=[],dots=[];
    let segments,depth=0;
    const ctx = {
      save(){depth++},restore(){depth--},transform(...values){assert.ok(values.every(Number.isFinite))},
      beginPath(){segments=[]},closePath(){},
      moveTo(){},lineTo(...p){segments.push(p)},
      bezierCurveTo(...p){segments.push(p)},
      fill(path){if(!path)paths.push(segments)},stroke(){},
      drawImage(img,...rect){glows.push(rect)},
      createRadialGradient(x,y,_,a,b,r){glows.push([x-r,y-r,2*r,2*r]);return gradient()},
      createLinearGradient:gradient,
      fillRect(...p){if(typeof this.fillStyle==='string' && p[2]<=2)dots.push([this.fillStyle,this.globalAlpha,...p])}
    };
    if (!fast){delete ctx.bezierCurveTo;delete ctx.drawImage;}
    lights.draw(ctx,positions,ms,options);
    assert.equal(depth,0);
    return {glows:glows.sort(),dots:dots.sort(),paths,buffers};
  };
}

test('Each cubic edge contains the intended four trace samples',()=>{
  const base=renderer(false),next=renderer(true);
  for(const time of [263,871,1400,2161,2820]) {
    const a=base(time),b=next(time);
    const lines=a.paths.filter(p=>p.length===66),curves=b.paths.filter(p=>p.length===10);
    assert.ok(lines.length>0);
    assert.equal(lines.length,curves.length);
    for(let i=0;i<lines.length;i++)for(let side=0;side<2;side++) {
      const row=curves[i].slice(side*5,side*5+5),target=lines[i].slice(side*33,side*33+33);
      for(let j=1;j<=4;j++)for(const t of [0,.25,.75,1])for(let dim=0;dim<2;dim++) {
        const a=row[j-1].at(dim-2),b=row[j][dim],c=row[j][dim+2],d=row[j][dim+4];
        const u=1-t,actual=u**3*a+3*u*u*t*b+3*u*t*t*c+t**3*d;
        const expected=target[(j-1+t)*8][dim];
        assert.ok(Math.abs(actual-expected)<1e-10);
      }
    }
  }
});

test('All grain and halo positions retained. Cached canvas count bounded. Seek stable',()=>{
  const base=renderer(false),next=renderer(true);
  const first=next(910);
  for(const time of [263,871,1400,2161,2820,3313,3410]) {
    const a=base(time),b=next(time);
    assert.deepEqual(b.glows,a.glows);
    assert.deepEqual(b.dots,a.dots);
    assert.ok(b.buffers<=9);
  }
  assert.deepEqual(next(910),first);
});
