"use strict";
const fs=require("node:fs"), path=require("node:path"), assert=require("node:assert/strict");
require("./seam.js");
const root=path.join(__dirname,"../rev-qa/seam");
const project=path.join(root,"project");
fs.mkdirSync(project,{recursive:true});
const sr=24000;
const make=(n,fn)=>Float32Array.from({length:n},(_,i)=>fn(i));
const rms=x=>Math.sqrt(x.reduce((s,v)=>s+v*v,0)/x.length);
const ramp=(x,h=720)=>Float32Array.from([...x.slice(-h),...x.slice(0,h)]);
const peak=x=>x.reduce((s,v)=>Math.max(s,Math.abs(v)),0);
const jump=x=>Math.abs(x[0]-x.at(-1));
const fmt=x=>Number(x.toFixed(5));
function test(name,x,ms=60,print=true) {
  const before=x.slice(),y=Seam.close(x,ms),n=x.length;
  assert.notEqual(y,x); assert(y instanceof Float32Array); assert.equal(y.length,n);
  assert.deepEqual(x,before); assert.deepEqual(y,Seam.close(x,ms));
  assert(peak(y)<=.99);
  const h=Math.min(Math.floor(n/5),4320,Math.max(120,Math.round(ms*12)));
  if(peak(x)<=.98)assert.deepEqual(y.slice(h,n-h),x.slice(h,n-h));
  if(print)console.log(name,"delta",fmt(jump(x)),fmt(jump(y)),
    "RMS ratio (all / edges / middle 10ms)",
    fmt(rms(y)/rms(x)),fmt(rms(ramp(y,h))/rms(ramp(x,h))),fmt(rms(ramp(y,120))/rms(ramp(x,h))));
  return y;
}
function canonical(x) {
  const n=44+2*x.length,out=Buffer.alloc(n);
  out.write("RIFF",0);out.writeUInt32LE(n-8,4);out.write("WAVEfmt ",8);out.writeUInt32LE(16,16);
  out.writeUInt16LE(1,20);out.writeUInt16LE(1,22);out.writeUInt32LE(sr,24);out.writeUInt32LE(sr*2,28);
  out.writeUInt16LE(2,32);out.writeUInt16LE(16,34);out.write("data",36);out.writeUInt32LE(n-44,40);
  for(let i=0;i<x.length;i++)out.writeInt16LE(Math.round(32767*x[i]),44+2*i);
  return out;
}
function loopFile(x) {
  const file=canonical(x),before=Buffer.from(file),out=Buffer.from(Seam.wav(file));
  const s=file.length;
  assert.deepEqual(file,before);assert.deepEqual(out.subarray(44,s),before.subarray(44));
  assert.equal(out.length,s+68);assert.equal(out.readUInt32LE(4),out.length-8);
  assert.equal(out.toString("ascii",s,s+4),"smpl");
  assert.equal(out.readUInt32LE(s+36),1);assert.equal(out.readUInt32LE(s+52),0);
  assert.equal(out.readUInt32LE(s+56),x.length-1);
  fs.writeFileSync(path.join(project,"loop.wav"),out);
}
function demo(name,x,y) {
  const pieces=[];
  for(const a of [x,y]) {
    for(let i=0;i<4;i++)pieces.push(Buffer.from(a.buffer,a.byteOffset,a.byteLength));
    pieces.push(Buffer.alloc(sr));
  }
  const data=Buffer.concat(pieces);
  fs.writeFileSync(path.join(root,name+".wav"),canonical(new Float32Array(data.buffer,data.byteOffset,data.length/4)));
}
const zeros=new Float32Array(4800);
assert.deepEqual(Seam.close(zeros),zeros);
const rest=make(24000,i=>i>200&&i<23500?.4*Math.sin(i*.05):0);
assert.deepEqual(Seam.close(rest),rest);
for(let f of [28,42,55,80,110,220,440,990,3700]) {
  const n=Math.round((Math.round(f*.49)+.5)*sr/f);
  const x=make(n,i=>.37*Math.cos(2*Math.PI*f*i/sr));
  const y=test("antiphase-"+f,x);
  assert(Math.abs(rms(y)/rms(x)-1)<.01);
  assert(rms(ramp(y,240))>.55*rms(x));
  if(f===110)demo("sin",x,y);
}
let state=147;
const noise=()=>((state=Math.imul(state,1664525)+1013904223|0)/2147483648);
for(const n of [4800,432000]) {
  const x=make(n,i=>.26*Math.sin(.024*i)+.1*noise());
  for(const ms of [10,23,60,130,300])test(n+"/"+ms,x,ms,false);
  const inRange=make(n,i=>1.2*Math.sin(.075*i));
  test("hot",inRange,60,false);
}
const base=fs.readFileSync(path.join(__dirname,"fixtures/growl.wav"));
const full=make((base.length-44)/2,i=>base.readInt16LE(44+2*i)/32768);
const cropped=full.slice(8500,22731);
const treated=test("growl",cropped);
demo("growl",cropped,treated);
loopFile(treated);
const rich=make(12975,i=>.18*Math.cos(.035*i)+.13*Math.sin(.117*i)+.12*Math.cos(.164*i)+.065*noise());
demo("complex",rich,test("complex",rich));
test("faded",full);
if(fs.existsSync(path.join(__dirname,"live.js"))) {
  require("./live.js");
  for(let preset=0;preset<LiveDSP.count;preset++) {
    const x=LiveDSP.render({preset,seed:313+17*preset,duration:.64,
      path:[[0,.82,.6],[.39,.97,.56],[1,.82,.6]]},true);
    const y=test("live-"+preset,x);
    if([0,5,12,16,20].includes(preset))demo("live-"+preset,x,y);
  }
}
for(let n of [4800,42000,432000]) {
  const x=make(n,i=>.28*Math.cos(.079*i)+.1*noise()),timings=[];
  for(let i=0;i<45;i++) {
    const t=performance.now();
    Seam.close(x);
    if(i>9)timings.push(performance.now()-t);
  }
  console.log(n,"median ms",fmt(timings.sort((a,b)=>a-b)[17]));
}
