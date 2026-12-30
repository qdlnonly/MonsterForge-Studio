"use strict";
// node blend-test.cjs for QA; node blend-test.cjs listen growl for a base64
// WAV with untreated / treated repeats. The listening tests write no files.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
require("./seam.js");
const sr=24000,tau=2*Math.PI;
const make=(n,fn)=>Float32Array.from({length:n},(_,i)=>fn(i));
const rms=x=>Math.sqrt(x.reduce((s,v)=>s+v*v,0)/x.length);
const peak=x=>x.reduce((s,v)=>Math.max(s,Math.abs(v)),0);
const jump=x=>Math.abs(x[0]-x.at(-1));
const curvature=x=>Math.max(Math.abs(x.at(-2)-2*x.at(-1)+x[0]),Math.abs(x.at(-1)-2*x[0]+x[1]));
const db=ratio=>+(20*Math.log10(Math.max(1e-10,ratio))).toFixed(2);
const short=x=>+x.toFixed(5);
const tone=(f,n,shift=0)=>make(n,i=>.36*Math.cos(tau*f*i/sr+shift));
function wav(x) {
  const n=44+2*x.length,out=Buffer.alloc(n);
  out.write("RIFF",0);out.writeUInt32LE(n-8,4);out.write("WAVEfmt ",8);out.writeUInt32LE(16,16);
  out.writeUInt16LE(1,20);out.writeUInt16LE(1,22);out.writeUInt32LE(sr,24);out.writeUInt32LE(sr*2,28);
  out.writeUInt16LE(2,32);out.writeUInt16LE(16,34);out.write("data",36);out.writeUInt32LE(n-44,40);
  for(let i=0;i<x.length;i++)out.writeInt16LE(Math.round(32767*x[i]),44+2*i);
  return out;
}
function read(file) {
  const b=fs.readFileSync(path.join(__dirname,file));
  const off=b.indexOf("data")+8;
  assert.equal(b.readUInt32LE(24),sr);
  return make(b.readUInt32LE(off-4)>>1,i=>b.readInt16LE(off+2*i)/32768);
}
const fixtures={
  growl:()=>read("fixtures/growl.wav").slice(8500,22731),
  animal:()=>read("../wildlife/wolves.wav").slice(7900,42000),
  shell:()=>read("../wildlife/frog.wav").slice(5700,26000),
  bison:()=>read("../wildlife/bison.wav").slice(7500,23790),
  sin:()=>tone(110,12109),
  shift:()=>make(sr,i=>.19*Math.sin(tau*(i*145+i*i*92/sr)/sr)+.05*Math.cos(i*.32)),
  level:()=>make(sr,i=>(.41-.34*i/sr)*Math.cos(.028431*i)),
  mixed:()=>{
    const x=fixtures.growl(),y=fixtures.animal();
    return make(x.length,i=>.45*x[i]+.7*y[i]+.2*Math.sin(.023*i));
  }
};
if(process.argv[2]==="listen") {
  const name=process.argv[3]||"growl",ms=Number(process.argv[4]||160);
  const x=fixtures[name](),y=Seam.blend(x,ms);
  const clip=new Float32Array(2*(4*x.length+sr*.30));
  for(let i=0;i<4;i++){clip.set(x,i*x.length);clip.set(y,(4+i)*x.length+sr*.3)}
  process.stdout.write(wav(clip).toString("base64"));process.exitCode=0;
} else {
  function verify(x,ms) {
    const z=x.slice(),y=Seam.blend(x,ms);
    const h=Math.min(Math.floor(x.length*.225),Math.round(12*ms));
    assert.deepEqual(x,z);assert.equal(x.length,y.length);assert(y instanceof Float32Array);
    assert.deepEqual(y.slice(h,-h),x.slice(h,-h));
    assert(peak(y)<=.99);
    return y;
  }
  for(const ms of [10,60,160,480,2000]) {
    for(let f of [28,44,55,110,220,440,990,3100]) {
      const clean=tone(f,sr,1.015);
      assert.deepEqual(Seam.blend(clean,ms),clean);
      const x=tone(f,Math.round((Math.round(f*.55)+.5)*sr/f));
      const y=verify(x,ms);
      if(ms===160)console.log(f,"Hz anti-phase jump",short(jump(x)),short(jump(y)),
        "energy dB",db(rms(y)/rms(x)),"start/end RMS dB",db(rms(y.slice(0,480))/rms(y.slice(-480))));
      assert(Math.abs(db(rms(y)/rms(x)))<.9);
    }
  }
  const gap=tone(90,sr);gap.fill(0,1900,4500);gap.fill(0,sr-5700,sr-4400);
  const closed=verify(gap,2000);
  assert.deepEqual(closed.slice(1900,sr-4400),gap.slice(1900,sr-4400));
  gap.fill(0,0,1800);
  assert.equal(peak(verify(gap,2000).slice(0,1800)),0);
  gap.fill(0,sr-200);
  assert.deepEqual(verify(gap,160),gap);
  assert.deepEqual(verify(new Float32Array(4800),2000),new Float32Array(4800));
  for(let n of [4800,7200,14137,432000]) {
    const x=tone(146.1,n);
    for(let ms of [10,160,2000])verify(x,ms);
  }
  const attack=tone(120,4800);attack.fill(0,0,4100);
  const retained=verify(attack,2000);
  assert.deepEqual(attack.slice(0,4450),retained.slice(0,4450));
  for(const [name,fn] of Object.entries(fixtures)) {
    const x=fn(),y=verify(x,160);
    assert.deepEqual(y,Seam.blend(x,160));
    assert.deepEqual(y,Seam.blend(y,160));
    console.log(name,"jump",short(jump(x)),short(jump(y)),
      "curvature",short(curvature(x)),short(curvature(y)),"energy dB",db(rms(y)/rms(x)),
      "start/end RMS dB",db(rms(x.slice(0,480))/rms(x.slice(-480))),db(rms(y.slice(0,480))/rms(y.slice(-480))));
  }
  for(const ms of [10,160,500,2000]) {
    const x=tone(465.25,8*sr+11),t=[];
    for(let i=0;i<19;i++){let start=performance.now();Seam.blend(x,ms);if(i>3)t.push(performance.now()-start)}
    console.log(ms,"ms blend: median runtime",short(t.sort((a,b)=>a-b)[7]));
  }
}
