'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

function load(name,context) {
  context.window=context;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..','src',name+'.js'),'utf8'),context);
}

function listener(idle) {
  const queued=[],drawn=[];
  const selected={width:192,height:192,cloneNode(){return {width:this.width,height:this.height}}};
  const context={
    setTimeout:fn=>queued.push(fn),requestIdleCallback:idle?fn=>queued.push(fn):undefined,
    OrbitaRadio:{album:[],night:[],windows:[],classics:[],sketches:[],duration:()=>60},
    document:{getElementById:id=>id==='art'?selected:{hidden:true}},
    OrbitaCovers:{draw(canvas,score,compact){
      assert.notEqual(canvas,selected);
      assert.equal(canvas.width,192);assert.ok(compact);drawn.push(score.seed);
    }}
  };
  load('listening',context);
  const radio={items:[{score:{seed:11}},{score:{seed:0}}],index:0,upcoming:()=>1};
  const clock={seconds:4,playing:true,media:{}};
  const slider={parentElement:{style:{setProperty(){}}},setAttribute(){}};
  const player=Object.assign(Object.create(context.OrbitaListening.prototype),{radio,clock,slider,active:()=>true});
  return {radio,clock,player,drawn,queued};
}
for(const idle of [true,false]){
  test('warm only the confirmed broadcast and keep selected art intact ('+(idle?'idle':'timer')+')',()=>{
    const {radio,clock,player,drawn,queued}=listener(idle);
    player.tick(false,0);player.tick(false,1);player.tick(false,2);
    assert.equal(queued.length,0);
    player.tick(false,3);player.tick(false,4);
    assert.equal(queued.length,1);
    queued.shift()();
    assert.deepEqual(drawn,[0]);
    player.tick(false,5);player.tick(false,6);
    assert.equal(queued.length,0);
    radio.items[1]={score:{seed:99}};
    player.warmCover();radio.items[1]={score:{seed:100}};queued.shift()();
    player.warmCover();radio.repeat=true;queued.shift()();
    radio.repeat=false;player.warmCover();clock.playing=false;queued.shift()();
    clock.playing=true;player.warmCover();clock.media=null;queued.shift()();
    clock.media={};player.warmCover();clock.seconds=59;queued.shift()();
    assert.deepEqual(drawn,[0]);
    clock.seconds=6;player.warmCover();queued.shift()();
    assert.deepEqual(drawn,[0,100]);
    radio.items[1]={score:{name:'unseeded'}};player.warmCover();
    assert.equal(queued.length,0);
  });
}

test('do not tint an outgoing scene, do paint the next visible orbits exactly once',()=>{
  const keys=[];
  const layer={setTransform(){},drawImage(){},fillRect(){},createRadialGradient(){return{addColorStop(){}}}};
  const context={
    OrbitaTrajectory:{},OrbitaScore:{},OrbitaSun:{rng:()=>()=>.9},
    OrbitaNebula:{ready:()=>true,draw:(ctx,w,h,palette)=>keys.push(palette)},
    document:{createElement:()=>({getContext:()=>({...layer,rotate(){},translate(){},beginPath(){},moveTo(){},lineTo(){},arc(){},fill(){},closePath(){},createLinearGradient(){return{addColorStop(){}}}})})}
  };
  load('scene',context);
  // Replace only the decorative star sprites. Geometry, cache checks and
  // the compositor use exactly the application implementations.
  const sky=Object.assign(Object.create(context.OrbitaSky.prototype),{
    actions:{renderSize:{clientWidth:320,clientHeight:568},invalidate(){}},
    ctx:layer,canvas:{},view:{nebula:true},score:{},project(){},debris:{layout(){}},
    space:{getContext:()=>layer},palette:9,pan:{},pose:{drift:0,rise:0,dolly:0}
  });
  const frame=()=>sky.background(layer,0,0,false);
  sky.layout();frame();frame();
  assert.deepEqual(keys,[9]);
  sky.palette=7;sky.layout();
  assert.deepEqual(keys,[9]);
  sky.palette=3;sky.layout();frame();frame();
  assert.deepEqual(keys,[9,3]);
  sky.view.nebula=false;sky.palette=6;sky.layout();frame();
  sky.view.nebula=true;sky.layout();frame();
  assert.deepEqual(keys,[9,3,6]);
  // Only the foreground stars move into the inset rectangle when the
  // player opens. Preparing an alternative shot cannot alter those bounds.
  const stars=sky.stars;
  assert.ok(stars.length&&stars.every(p=>p.y>448));
  sky.backdrop(320,568,1);
  Object.assign(sky.actions.renderSize,{clientHeight:448,top:120});
  sky.layout();frame();
  assert.notEqual(sky.stars,stars);
  assert.ok(sky.stars.length&&sky.stars.every(p=>p.y<448));
  assert.deepEqual(keys,[9,3,6]);
});
