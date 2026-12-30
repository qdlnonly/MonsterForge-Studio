"use strict";
// node live-loop-test.cjs
// node live-loop-test.cjs --listen 0 17 14   -> base64 WAV on stdout
const assert = require("node:assert/strict");
require("./live.js");
const {loop,render,mechanism} = globalThis.LiveDSP;
const SR = 24000;
const path = [[0,.66,.42],[.12,.69,.45],[.32,.93,.87],[.56,.84,.73],
  [.72,.54,.24],[.85,.61,.39],[1,.66,.42]];
const flat = [[0,.83,.62],[1,.83,.62]];
const bend = [0,.5,2,4,0,-3,-1,-.5,0];
const make = (id, opts={}) => ({
  preset:id, duration:1.75, seed:id+1, path, bend,
  size:[60,52,54,46,49,60,46,53,48,53,50,50][id>>2], power:72, roughness:[36,30,27,19,10,16,13,34,25,32,14,15][id>>2],
  air:[15,13,39,20,34,11,11,18,11,15,12,16][id>>2], pitch:id===0?2:0,
  tension:45, vibrato:22, mechanism:"auto", ...opts
});
function listen(tokens) {
  const clips=tokens.map(token=>{
    const [id,ms,mode="move",dur] = token.split("/");
    const layer=make(+id,{duration:+dur||1.42});
    if(mode==="flat") Object.assign(layer,{path:flat,bend:[]});
    if(mode==="wind") Object.assign(layer,{path:flat,air:91,bend:[]});
    if(mode==="pair") Object.assign(layer,{donor:14,morph:41});
    const src=ms==="raw"?render(layer,true):loop(layer,+ms||160);
    const out=new Float32Array(src.length*3);
    for(let i=0;i<3;i++)out.set(src,i*src.length);
    for(let i=0;i<240;i++){out[i]*=i/240;out[out.length-1-i]*=i/240;}
    return out;
  });
  const gap = 2400, size = clips.reduce((n,x)=>n+x.length+gap,-gap);
  const b = Buffer.alloc(44+2*size);
  b.write("RIFF"); b.writeUInt32LE(b.length-8,4); b.write("WAVEfmt ",8); b.writeUInt32LE(16,16);
  b.writeUInt16LE(1,20); b.writeUInt16LE(1,22); b.writeUInt32LE(SR,24);
  b.writeUInt32LE(SR*2,28); b.writeUInt16LE(2,32); b.writeUInt16LE(16,34);
  b.write("data",36); b.writeUInt32LE(2*size,40);
  let k=44;
  for(const x of clips){
    x.forEach(s=>{b.writeInt16LE(Math.round(s*32767),k); k+=2;});
    k+=gap*2;
  }
  process.stdout.write(b.toString("base64"));
}
function rms(x){
  return Math.sqrt(x.reduce((e,s)=>e+s*s,0)/x.length);
}
function percentile(x,p){
  return +x.slice().sort((a,b)=>a-b)[Math.floor((x.length-1)*p)].toFixed(4);
}
// Normalize the first and second differences at the wrap point by those
// *inside* the adjacent 60 ms on either side. The two samples are separated
// by a normal sample interval, so equality would not be a valid criterion.
function measure(x){
  const n=x.length, w=Math.min(1440,Math.floor(n/3));
  let a=0,b=0;
  for(let i=2;i<w;i++) {
    for(const k of [i,n-i-1]){
      a+=(x[k]-x[k-1])**2;
      b+=(x[k+1]-2*x[k]+x[k-1])**2;
    }
  }
  const left=x[n-1]-x[n-2], middle=x[0]-x[n-1],right=x[1]-x[0];
  const first=Math.abs(middle)/Math.sqrt(a/(2*w-4)+1e-14);
  const second=Math.max(Math.abs(middle-left),Math.abs(right-middle))/Math.sqrt(b/(2*w-4)+1e-14);
  const energy=20*Math.log10((rms(x.subarray(0,w))+1e-7)/(rms(x.subarray(n-w))+1e-7));
  return {first,second,energy:Math.abs(energy)};
}
function summary(rows) {
  return Object.fromEntries(["first","second","energy"].map(k=>[k,
    [.5,.95,1].map(p=>percentile(rows.map(r=>r[k]),p))]));
}
if(process.argv[2]==="--listen") {
  listen(process.argv.slice(3));
} else {
  const same=(a,b)=>assert.ok(Buffer.from(a.buffer).equals(Buffer.from(b.buffer)));
  const stats=[],before=[],after=[],silent=[[0,0,.4],[1,0,.4]];
  let peak=0,calls=0;
  function check(layer,ms) {
    const frozen=JSON.stringify(layer);
    const x=loop(layer,ms);
    assert.equal(JSON.stringify(layer), frozen);
    assert.ok(x instanceof Float32Array && x.length===Math.round(SR*layer.duration));
    const max=x.reduce((p,s)=>Math.max(p,Math.abs(s)),0);
    assert.ok(max<=.891);
    if(layer.path===silent)assert.equal(max,0);
    else assert.ok(rms(x)>.0001);
    peak=Math.max(peak,max); calls++;
    return x;
  }
  for(let id=0;id<LiveDSP.count;id++){
    const layer=make(id);
    const closed=check(layer,160);
    before.push(measure(render(layer,true)));after.push(measure(closed));
    same(closed,check(layer,160));
    same(closed,check({...layer,preset:(id+1)%LiveDSP.count,donor:id,morph:100},160));
    for(const ms of [10,160,2000]){
      for(const duration of [.20367,1.31113]){
        const x=check({...layer,path:flat,bend:[],duration,seed:1973+id},ms);
        const s=measure(x);stats.push({...s,id,ms,duration});
      }
    }
    check({...layer,path:silent,duration:.21},2000);
    check({...layer,duration:.31,donor:(id+6)%LiveDSP.count,morph:54,inertia:100,cavity:100,split:100},2000);
  }
  for(const id of [0,14,17]){
    const a=check(make(id,{path:flat}),10);
    const b=check(make(id,{path:flat}),2000);
    assert.ok(a.some((x,i)=>x!==b[i]));
    const alt=check(make(id,{path:flat,seed:47}),10);
    assert.ok(a.some((x,i)=>x!==alt[i]));
    const dynamic=check(make(id,{path:[[0,.18,.3],[.2,.18,.3],[.32,.99,.8],[.72,.99,.8],[.88,.18,.3],[1,.18,.3]]}),160);
    const dim=rms(dynamic.subarray(3500,7300)),loud=rms(dynamic.subarray(21500,29200));
    assert.ok(loud>1.6*dim,"gesture response");
  }
  console.log("Median, p95, max of derivative / local RMS, curvature / local RMS, energy difference dB");
  console.log("raw",summary(before));console.log("loop",summary(after));
  for(const type of ["fold","jet","shell"])console.log("flat",type,summary(stats.filter(s=>mechanism(s.id)===type)));
  console.log("outliers",stats.filter(s=>s.first>4||s.second>5));
  const times=[];
  for(let i=0;i<15;i++){
    const start=performance.now();loop(make(0),160);times.push(performance.now()-start);
  }
  console.log({peak,calls,median1750ms:percentile(times,.5)});
  assert.ok(percentile(after.map(s=>s.first),.95)<3.8);
  assert.ok(percentile(after.map(s=>s.second),.95)<4.5);
  console.log("PASS");
}
