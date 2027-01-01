'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');

// Exercise the packaged worker source, including its transferable PCM.
// The harness exposes no Web Audio classes, media element or audio output.
function setup(mode='worker'){
  const urls=new Map(),jobs=[];
  const URL={
    createObjectURL(blob){const url='blob:'+jobs.length;urls.set(url,blob);return url;},
    revokeObjectURL(url){assert.ok(urls.delete(url));}
  };
  class Worker{
    constructor(url){
      if(mode==='blocked')throw new Error('Blocked');
      jobs.push(this);
      this.source=urls.get(url).text();
    }
    async postMessage(data){
      if(data.samples){this.samples=data;return;}
      this.request=data;
      if(mode==='wait')return;
      if(mode==='error')return this.onerror({preventDefault(){}});
      const self={Math,atob,ArrayBuffer,postMessage:(bytes,transfer)=>{
        this.bytes=bytes?.byteLength;
        this.onmessage?.({data:structuredClone(bytes,{transfer})});
      }};
      self.self=self;
      runInNewContext(await this.source,self);
      self.onmessage({data:this.samples});
      self.onmessage({data});
    }
    terminate(){this.closed=true;}
  }
  const page={Math,atob,Blob,ArrayBuffer,DOMException,URL,setTimeout,clearTimeout,performance,
    navigator:{userAgent:'iPhone'},Worker:mode==='inline'?undefined:Worker};
  page.window=page;
  for(const name of ['assets/samples','src/score','src/synth','src/audio','src/transport','src/media']){
    runInNewContext(readFileSync(require.resolve('../'+name+'.js'),'utf8'),page);
  }
  function released(){
    assert.equal(urls.size,0);
    assert.ok(jobs.every(job=>job.closed));
  }
  return {page,jobs,released,audio:new page.OrbitaAudio()};
}

const strike=Object.freeze({time:.125,midi:60,voice:0,velocity:.65,hold:.06,pan:-1});
const notes=Object.freeze([Object.freeze({...strike,time:.5,voice:19,pan:1}),strike]);
const seconds=1.125;
const read=async blob=>Buffer.from(await blob.arrayBuffer());

test('Without Web Audio the worker exports stereo PCM16 for WAV and video, without monitor clicks',async()=>{
  const {audio,page,jobs,released}=setup();
  const Player=page.OrbitaPlayer;
  const expected=await read(Player.recording(notes,seconds,.45,false,null,44100));
  const monitor={bpm:120,meter:4,from:0};
  const playback=await read(Player.recording(notes,seconds,.45,false,monitor));
  assert.equal(playback.readUInt32LE(24),22050);
  assert.ok(playback.subarray(44,1000).some(Boolean));
  // A restricted browser can play AAC only. Export must bypass that codec.
  page.AudioEncoder=page.AudioData=class {};
  page.document={createElement:()=>({canPlayType:type=>type.includes('mp4')?'probably':''})};
  page.OrbitaFilm={radio(){assert.fail('Unexpected AAC');}};
  assert.ok(Player.needsAAC());
  page.OrbitaAudio.sample=()=>assert.fail('Unexpected synchronous mix');
  audio.volume(0);
  const wav=await audio.render(notes,seconds,.45);
  const pcm=await read(wav);
  assert.equal(wav.type,'audio/wav');
  assert.equal(pcm.toString('ascii',0,4),'RIFF');
  assert.equal(pcm.toString('ascii',8,16),'WAVEfmt ');
  assert.equal(pcm.length,44+Math.round(44100*seconds)*4);
  assert.equal(pcm.readUInt32LE(4),pcm.length-8);
  assert.equal(pcm.readUInt32LE(40),pcm.length-44);
  assert.deepEqual([20,22,32,34].map(i=>pcm.readUInt16LE(i)),[1,2,4,16]);
  assert.equal(pcm.readUInt32LE(24),44100);
  assert.equal(pcm.readUInt32LE(28),44100*4);
  assert.ok(pcm.subarray(44,44+Math.round(44100*strike.time)*4).every(x=>!x));
  assert.ok(pcm.subarray(44).some(Boolean));
  assert.ok(pcm.equals(expected));
  assert.equal(jobs.length,1);
  assert.equal(jobs[0].request.sampleRate,44100);
  assert.ok(!jobs[0].request.monitor);
  assert.equal(jobs[0].bytes,pcm.length);
  released();
});

test('Blocked, absent or failed workers use the same local master without starting playback',async()=>{
  for(const mode of ['blocked','inline','error']){
    const {audio,page,released}=setup(mode);
    const wav=await read(await audio.render([strike],.625,0));
    const direct=page.OrbitaPlayer.recording([strike],.625,0,false,null,44100);
    assert.ok(wav.equals(await read(direct)));
    await assert.rejects(audio.render([],0),{name:'RangeError'});
    released();
  }
});

test('Closing an export terminates its worker and never starts a replacement mix',async()=>{
  const {audio,page,jobs,released}=setup('wait');
  page.OrbitaAudio.sample=()=>assert.fail('Cancelled work restarted');
  await assert.rejects(audio.render(notes,seconds,0,AbortSignal.abort()),{name:'AbortError'});
  assert.equal(jobs.length,0);
  const controller=new AbortController();
  const result=audio.render(notes,seconds,0,controller.signal);
  assert.equal(jobs.length,1);
  controller.abort();
  await assert.rejects(result,{name:'AbortError'});
  assert.equal(jobs[0].onmessage,null);
  released();
});
