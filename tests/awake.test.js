const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');

const source=readFileSync(require.resolve('../src/awake.js'),'utf8');
const flush=()=>new Promise(resolve=>setImmediate(resolve));

class Lock extends EventTarget {
  released=false;
  drops=0;
  revoke() {this.released=true;this.dispatchEvent(new Event('release'));}
  async release() {this.drops++;this.revoke();}
}

// Only these fake objects are visible to the browser script.
function tab(options={}) {
  const page=new EventTarget(),document=new EventTarget();
  const requests=[],changes=[];
  const wakeLock={request(type){
    assert.equal(type,'screen');
    return new Promise((resolve,reject)=>requests.push({resolve,reject}));
  }};
  const scope={document,navigator:{wakeLock},addEventListener:page.addEventListener.bind(page),...options};
  runInNewContext(source,scope);
  const a=new scope.OrbitaAwake((...args)=>{
    assert.deepEqual(args,[]);
    changes.push([a.chosen,a.held,a.failed]);
  });
  const visibility=hidden=>{
    document.hidden=hidden;
    document.visibilityState=hidden?'hidden':'visible';
    document.dispatchEvent(new Event('visibilitychange'));
  };
  const emit=type=>page.dispatchEvent(new Event(type));
  async function grant(i,lock=new Lock()) {
    requests[i].resolve(lock);
    await flush();
    return lock;
  }
  return {a,changes,requests,grant,visibility,emit,document,wakeLock};
}

test('no startup request or choice on unsupported, blocked or insecure pages',()=>{
  for(const options of [{navigator:{}},{isSecureContext:false},{navigator:{get wakeLock(){throw Error();}}}]) {
    const {a,requests,changes}=tab(options);
    a.play(true);a.choose(true);a.leave();
    assert.deepEqual([a.available,a.chosen,a.held,a.failed],[false,false,false,false]);
    assert.deepEqual([requests,changes],[[],[]]);
  }
});

test('only an explicit choice and playback together acquire once, leave resets the choice',async()=>{
  const {a,changes,requests,grant}=tab();
  assert.equal(a.available,true);
  a.play(true);a.play(false);a.choose(true);a.choose(true);
  assert.equal(requests.length,0);
  a.play(true);a.play(true);a.choose(true);
  assert.equal(requests.length,1);
  const first=await grant(0);
  a.play(false);a.play(false);
  assert.equal(first.drops,1);
  a.play(true);
  const second=await grant(1);
  a.leave();a.leave();a.play(true);
  assert.equal(second.drops,1);
  assert.equal(requests.length,2);
  assert.deepEqual(changes,[
    [true,false,false],[true,true,false],[true,false,false],[true,true,false],[false,false,false]
  ]);
  a.choose(true);
  assert.equal(requests.length,3);
  const third=await grant(2);
  a.choose(false);
  assert.equal(third.drops,1);
});

test('hidden document and page cache require both visible and playing before resuming',async()=>{
  const {a,requests,grant,visibility,emit}=tab();
  visibility(true);a.choose(true);a.play(true);
  assert.equal(requests.length,0);
  visibility(false);
  const first=await grant(0);
  emit('pagehide');visibility(true);visibility(false);
  assert.equal(first.drops,1);
  assert.equal(requests.length,1);
  visibility(true);emit('pageshow');
  assert.equal(requests.length,1);
  visibility(false);emit('pageshow');
  const second=await grant(1);
  visibility(true);
  assert.equal(second.drops,1);
  a.play(false);visibility(false);
  assert.equal(requests.length,2);
  a.play(true);
  const third=await grant(2);
  emit('pagehide');a.leave();emit('pageshow');
  assert.equal(third.drops,1);
  assert.equal(requests.length,3);
});

test('late grants are released and old failures cannot clear the new lock',async()=>{
  const {a,requests,grant,changes,visibility}=tab();
  a.play(true);a.choose(true);
  visibility(true);visibility(false);
  a.play(false);a.play(true);
  a.leave();a.choose(true);
  assert.equal(requests.length,4);
  const current=await grant(3);
  const count=changes.length;
  assert.equal((await grant(1)).drops,1);
  requests[2].reject(Error('obsolete'));
  assert.equal((await grant(0)).drops,1);
  assert.equal(changes.length,count);
  assert.deepEqual([a.held,a.failed,current.drops],[true,false,0]);
  a.leave();a.choose(true);a.leave();
  assert.equal((await grant(4)).drops,1);
  assert.deepEqual([a.chosen,a.held,a.failed],[false,false,false]);
});

test('refusal or unexpected release never loops, explicit retry is possible',async()=>{
  const {a,requests,grant,visibility,wakeLock}=tab();
  a.play(true);a.choose(true);
  requests[0].reject(Error('denied'));
  await flush();
  assert.deepEqual([a.chosen,a.held,a.failed],[true,false,true]);
  a.play(true);visibility(false);
  assert.equal(requests.length,1);
  a.choose(true);
  const current=await grant(1);
  current.revoke();
  a.play(true);visibility(false);
  assert.deepEqual([a.chosen,a.held,a.failed,requests.length],[true,false,true,2]);
  visibility(true);visibility(false);
  const gone=new Lock();gone.revoke();
  await grant(2,gone);
  assert.equal(a.failed,true);
  let calls=0;
  wakeLock.request=()=>{calls++;throw Error('disabled');};
  a.choose(true);a.play(true);
  assert.deepEqual([a.held,a.failed,calls],[false,true,1]);
  a.leave();
  assert.equal(a.failed,false);
});

test('a late release event or rejected cleanup cannot invalidate the next grant',async()=>{
  const {a,grant,document,visibility}=tab();
  a.play(true);a.choose(true);
  document.hidden=true; // document changed just before visibilitychange
  assert.equal((await grant(0)).drops,1);
  visibility(true);visibility(false);
  const first=await grant(1);
  first.release=async()=>{throw Error('already lost');};
  a.play(false);a.play(true);
  const next=await grant(2);
  first.revoke();
  assert.deepEqual([a.held,a.failed,next.drops],[true,false,0]);
  a.leave();
  assert.equal(next.drops,1);
});
