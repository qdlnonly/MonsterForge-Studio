"use strict";
// node master-test.cjs                     regression and timing checks
// node master-test.cjs listen cave robot   Base64 PCM WAV to stdout
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
require("./master.js");
const M=globalThis.MasterFX, sr=24000, tau=2*Math.PI;
const make=(length,fn)=>Float32Array.from({length},(_,i)=>fn(i));
const energy=x=>x.reduce((s,v)=>s+v*v,0);
const rms=x=>Math.sqrt(energy(x)/x.length);
const peak=x=>x.reduce((s,v)=>Math.max(s,Math.abs(v)),0);
const gainDb=(x,y)=>10*Math.log10(energy(y)/energy(x));
const stats=(x,y)=>x.reduce((s,v,i)=>s+v*y[i],0)/Math.sqrt(energy(x)*energy(y));
const ids=M.presets.map(p=>p.id);
const settings=(preset,over={})=>({...M.fresh(),preset,amount:92,...over});
function voice(n) {
  let phase=0, seed=7393;
  return make(n,i=>{
    const t=i/n;
    seed=(Math.imul(seed,1664525)+1013904223)|0;
    phase+=tau*(74+34*Math.sin(3*t)+6*Math.sin(41*t))/sr;
    const env=Math.sin(t*Math.PI)**.66*(1+.14*Math.sin(t*69));
    return env*(.22*Math.sin(phase)+.19*Math.sin(2*phase)+.1*Math.sin(7*phase)+.07*Math.sin(15*phase)+.013*seed/2147483648);
  });
}
function listen(list) {
  const file=path.join(__dirname,"../desktop-preview/Examples/Live/01-Dragon-Loop.wav");
  let x=voice(26000);
  if(fs.existsSync(file)) {
    const b=fs.readFileSync(file);
    x=make(31000,i=>b.readInt16LE(44+2*(6200+i))/32768*Math.min(1,i/800,(30999-i)/2400));
  }
  const blocks=[];
  for(const id of list) {
    assert(ids.includes(id));
    blocks.push(M.process(x,settings(id),false),new Float32Array(3600));
  }
  const n=blocks.reduce((s,b)=>s+b.length,0),out=Buffer.alloc(44+2*n);
  out.write("RIFF",0);out.writeUInt32LE(out.length-8,4);out.write("WAVEfmt ",8);out.writeUInt32LE(16,16);
  out.writeUInt16LE(1,20);out.writeUInt16LE(1,22);out.writeUInt32LE(sr,24);out.writeUInt32LE(sr*2,28);
  out.writeUInt16LE(2,32);out.writeUInt16LE(16,34);out.write("data",36);out.writeUInt32LE(n*2,40);
  let p=44;
  for(const a of blocks)for(const v of a){out.writeInt16LE(Math.round(32767*v),p);p+=2;}
  process.stdout.write(out.toString("base64"));
}
function checkEq() {
  let graph=0,actual=0,other=0;
  const presets=[[9,-3,6,2,-9,5,-12,9],Array(8).fill(12),Array(8).fill(-12)];
  for(let i=0;i<256;i++)presets.push(M.bands.map((_,j)=>i&(1<<j)?12:-12));
  for(const eq of presets){
    for(let i=0;i<8;i++)graph=Math.max(graph,Math.abs(M.response(eq,M.bands[i])-eq[i]));
    for(let i=0;i<120;i++)other=Math.max(other,Math.abs(M.response(eq,18*2**(i/13))));
  }
  for(const f of [...M.bands,28,192,786,3723,11000]) {
    const x=make(sr,i=>.01*Math.sin(tau*i*f/sr));
    for(const eq of [presets[0],presets[88],presets[173]]) {
      const y=M.process(x,{eq},true);
      actual=Math.max(actual,Math.abs(gainDb(x,y)-M.response(eq,f)));
    }
  }
  console.log("EQ maximum absolute error, dB: centers",graph,"sine vs curve",actual,"maximum between centers",other);
  assert(graph<.1&&actual<.01);
  assert.equal(M.response(undefined,167),0);
}
function test() {
  assert.deepEqual(M.bands,[63,125,250,500,1000,2000,4000,8000]);
  assert.equal(ids[0],"clean");
  assert(ids.length>=13&&new Set(ids).size===ids.length);
  const x=voice(42000),backup=x.slice();
  const periodic=make(13939,i=>.14*Math.sin(tau*60*i/13939)+.1*Math.cos(tau*83*i/13939)+.07*Math.sin(tau*613*i/13939));
  const eq=[4,-2,7,-4,8,-2,4,0];
  assert(!M.active());assert(!M.active(M.fresh()));
  assert.equal(M.process(x),x);assert.equal(M.process(x,{}),x);
  assert.equal(M.process(x,{preset:"missing"}),x);
  for(const gain of [-18,-5,6]) {
    const a=periodic.map(v=>v*.2);
    assert(Math.abs(gainDb(a,M.process(a,{gain},true))-gain)<.0001);
  }
  checkEq();
  const outputs=[];
  const shift=397,rotated=make(periodic.length,i=>periodic[(i+shift)%periodic.length]);
  const stationary=["cave","hall","tunnel","radio","drive","echo","spring"];
  for(const id of ids) {
    const dry=settings(id,{amount:0}),s=settings(id);
    assert.equal(M.process(x,dry,false),x);
    assert.equal(M.tailFrames(dry,false),0);
    assert.equal(M.tailFrames(s,true),0);
    assert.equal(M.active(s),id!=="clean");
    const y=M.process(x,s,false),tail=y.length-x.length;
    assert.equal(tail,M.tailFrames(s));
    assert(tail>=0&&tail<=36000);
    assert(y instanceof Float32Array&&rms(y)>.009&&peak(y)<=.976);
    assert.deepEqual(x,backup);assert.deepEqual(y,M.process(x,s,false));
    if(tail){assert.equal(Math.abs(y.at(-1)),0);assert(peak(y.subarray(x.length))>1e-8);}
    assert.equal(peak(M.process(new Float32Array(4800),s,false)),0);
    const hot=M.process(x,settings(id,{amount:100,eq:Array(8).fill(12),gain:6}));
    assert(peak(hot)<=.976);
    const loop=M.process(periodic,{...s,eq},true);
    assert.equal(loop.length,periodic.length);assert(peak(loop)<=.976);
    const step=Math.abs(loop[0]-loop.at(-1));
    const diff=loop.slice(1).map((v,i)=>v-loop[i]);
    assert(step<peak(diff)*1.5+1e-5,id+" anomalous boundary");
    if(stationary.includes(id)) {
      const ref=M.process(rotated,{...s,eq},true);
      const error=peak(ref.map((v,i)=>v-loop[(i+shift)%loop.length]));
      assert(error<.0002,id+" residual warm-up error "+error);
    }
    const core=y.subarray(0,x.length);
    const closest=outputs.map(o=>[o.id,Math.abs(stats(core,o.core))]).sort((a,b)=>b[1]-a[1])[0];
    outputs.push({id,core});
    console.log(id.padEnd(10),"tail",tail/24,"ms | dB",gainDb(x,y).toFixed(2),"peak",peak(y).toFixed(3),
      "boundary",step.toFixed(5),"closest",closest?closest[0]+" "+closest[1].toFixed(2):"—");
  }
  for(const seconds of [1.75,6,18]) {
    const src=voice(sr*seconds),results=[];
    for(const id of ids) {
      const s=settings(id,{eq}),values=[];
      for(let j=0;j<6;j++){
        const start=performance.now();M.process(src,s,true);
        if(j>0)values.push(performance.now()-start);
      }
      results.push({id,ms:values.sort((a,b)=>a-b)[2]});
    }
    results.sort((a,b)=>a.ms-b.ms);
    console.log(seconds,"s with EQ, loop median ms",results[8].ms.toFixed(2),"worst",results.at(-1).id,results.at(-1).ms.toFixed(2));
  }
}
if(process.argv[2]==="listen")listen(process.argv.slice(3));else test();
