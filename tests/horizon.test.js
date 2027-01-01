const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');

// Probe the same packed table that is uploaded to WebGL and sampled
// by the software renderer. No browser, canvas or network is required.
const src = readFileSync(require.resolve('../src/horizon.js'),'utf8');
const env = {};
runInNewContext(src.replace('let shared;', 'root.test={rays,COLS,ROWS,state,paths,radius,bands};let shared;'),env);
const { rays, COLS, ROWS, state, paths, radius, bands } = env.test;
const { table, sky } = rays();
const edge = (COLS-1)/6;
const read = (a,k) => (a[k]*255+a[k+1])/65025;
const value = (i,j) => read(table,2*(j*COLS+i));
const critical = Math.sqrt(27)/2;
const parameter = i => critical*(1+((i-edge)/edge)**2);

test('infall, photon orbit and return to the sky are distinct', () => {
  for (let i=0;i<COLS;i++) {
    assert.equal(value(i,0),0);
    if (i<edge-16) assert.equal(value(i,ROWS-1),1);
    if (i>edge+16) assert.equal(value(i,ROWS-1),0);
  }
  assert.ok(Math.abs(value(edge,ROWS-1)-2/3)<.0002);
  assert.ok(value(edge-1,ROWS-1)>2/3);
  assert.ok(value(edge+1,ROWS-1)<2/3);
});

test('escaping rays conserve the radial integral, with the expected far-field bending', () => {
  let prev=Infinity;
  for (let i=edge+40;i<COLS;i+=11) {
    const b=parameter(i);
    let u=0;
    for (let j=0;j<ROWS;j++) u=Math.max(u,value(i,j));
    // At closest approach du/dphi vanishes and b^-2 = u²(1-u).
    assert.ok(Math.abs(u*u*(1-u)-1/(b*b))<.00003);
    const x=read(sky,4*i)*2-1, z=read(sky,4*i+2)*2-1;
    assert.ok(Math.abs(x*x+z*z-1)<.00006);
    const angle=Math.atan2(-x,-z);
    if (i<edge+90) continue; // Wrapped angles near the photon sphere.
    assert.ok(angle>0 && angle<prev);
    prev=angle;
    if (b>50) assert.ok(Math.abs(angle*b/2-1)<.035);
  }
});

test('accelerated 2D annuli remain ordered and land on the two physical intersections', () => {
  const ring=paths({table});
  for(let i=0;i<bands;i++)for(let row=2;row<=320;row++) {
    const b=ring[i*ROWS+row];
    assert.ok(b>0&&b<=ring[(i+1)*ROWS+row]+1e-5);
    const x=edge*(1+Math.sign(b-1)*Math.sqrt(Math.abs(b-1)));
    const lo=Math.floor(x);
    const inv=value(lo,row)+(x-lo)*(value(lo+1,row)-value(lo,row));
    assert.ok(Math.abs(inv*radius(i)-1)<.00003);
  }
  assert.ok(ring[20*ROWS+18]<1);
  assert.ok(ring[20*ROWS+200]>1);
});

test('each of the eight parts lights its own ring and respects calm mode', () => {
  const frame={w:900,h:450,time:1.75,mode:'trails',hits:[]};
  const channels=new Float32Array(32);
  for (let i=0;i<8;i++) {
    frame.hits=[{id:i,velocity:.8,age:.05},{id:i,velocity:.1,age:.3}];
    const hit=state(frame,channels);
    for (let j=0;j<8;j++) {
      if (j===i) assert.ok(channels[j*4]>.65);
      else assert.equal(channels[j*4],0);
    }
    assert.ok(i%2?hit.cold>0&&hit.warm===0:hit.warm>0&&hit.cold===0);
    const quiet=state({...frame,reduce:true},channels);
    assert.equal(quiet.t,0);
    assert.ok(channels.every(n=>n===0));
    const off=state({...frame,mode:'off'},channels);
    assert.equal(off.t,1.75);
    assert.ok(channels.every(n=>n===0));
  }
});
