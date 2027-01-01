"use strict";
// node src/desktop-dsp/reference-test.cjs
const assert=require("node:assert/strict");
const {decode,analyze,compare}=require("./reference.js");
require("./wave.js");
const {abs,PI,sin,sqrt}=Math;
const near=(a,b,tol)=>assert.ok(abs(a-b)<=tol,a+" differs from "+b);
const tone=(hz,n=24000,r=24000)=>Float32Array.from({length:n},(_,i)=>.7*sin(2*PI*hz*i/r));
const rms=a=>sqrt(a.reduce((sum,v)=>sum+v*v,0)/a.length);

function chunk(type,payload){
 const buf=Buffer.alloc(8+payload.length+(payload.length&1));
 buf.write(type);buf.writeUInt32LE(payload.length,4);payload.copy(buf,8);
 return buf
}
function wav({rate=24000,bits=16,fp=false,ext=false,ch=1,frames=[.5,-.5,.25]}={}){
 const fmt=Buffer.alloc(ext?40:16);
 const type=fp?3:1,step=bits/8;
 fmt.writeUInt16LE(ext?65534:type);
 fmt.writeUInt16LE(ch,2);fmt.writeUInt32LE(rate,4);
 fmt.writeUInt32LE(rate*ch*step,8);fmt.writeUInt16LE(ch*step,12);fmt.writeUInt16LE(bits,14);
 if(ext){
  fmt.writeUInt16LE(22,16);fmt.writeUInt16LE(bits,18);
  fmt.writeUInt32LE(type,24);Buffer.from("00001000800000aa00389b71","hex").copy(fmt,28)
 }
 const data=Buffer.alloc(frames.length*step);
 frames.forEach((v,i)=>{
  if(fp)data.writeFloatLE(v,i*step);
  else if(bits===8)data[i]=128+Math.round(v*128);
  else data.writeIntLE(Math.round(v*2**(bits-1)),i*step,step)
 });
 const out=Buffer.concat([Buffer.from("RIFF....WAVE"),chunk("fmt ",fmt),chunk("JUNK",Buffer.alloc(1)),chunk("data",data)]);
 out.writeUInt32LE(out.length-8,4);
 return out
}
for(const bits of [8,16,24,32]){
 for(const ext of [false,true]){
  for(const fp of bits===32?[false,true]:[false]){
   const b=wav({bits,ext,fp});
   const view=Buffer.concat([Buffer.alloc(17),b,Buffer.alloc(13)]).subarray(17,-13);
   assert.deepEqual(decode(view),Float32Array.of(.5,-.5,.25));
   const stereo=wav({bits,ch:2,ext,fp,frames:[.5,.25,.5,-.5,-.75,-.25]});
   assert.deepEqual(decode(stereo),Float32Array.of(.375,0,-.5))
  }
 }
}
for(const rate of [8000,16000,22050,24000,44100,48000,96000,192000]){
 const x=tone(891,rate/10,rate);
 const y=decode(wav({rate,frames:x}));
 assert.equal(y.length,2400);
 const reference=tone(891,y.length);
 const diff=y.map((v,i)=>v-reference[i]).slice(96,-96);
 assert.ok(rms(diff)<.00025,rate+" passband error "+rms(diff));
 if(rate>=44100){
  const above=decode(wav({rate,frames:tone(15500,rate/10,rate)}));
  assert.ok(rms(above.slice(96,-96))<.0002,rate+" alias rejection")
 }
}
for(const rate of [24000,48000])for(const bits of [16,24]){
 const bytes=StudioWav.encode(tone(320,4001),rate,bits,true);
 const p=analyze(decode(bytes));
 near(p.pitchHz,320,.1);near(p.durationMs,4001/24,.01)
}
for(const bad of [
 Buffer.alloc(0),Buffer.alloc(20),wav().subarray(0,-2),wav({frames:[]}),
 wav({ch:3}),wav({ch:2}),wav({rate:1}),wav({rate:384000}),
 wav({bits:32,fp:true,frames:[Infinity]}),wav({bits:32,fp:true,frames:[NaN]}),
 wav({rate:8000,frames:new Float32Array(60*8000+1)}),new Uint8Array(32*1024*1024+1)
])assert.throws(()=>decode(bad));
for(const [field,value] of [[4,0xffffffff],[16,12],[32,3],[34,30],[20,5],[44,0xffffffff]]){
 const bad=wav();bad.writeUInt32LE(value,field);assert.throws(()=>decode(bad))
}
const guid=wav({ext:true});guid[59]=0;assert.throws(()=>decode(guid));
console.log("PASS RIFF, PCM, float32, stereo, extensible, 8–192 kHz conversion, alias suppression, malformed inputs");

for(const x of [new Float32Array(),new Float32Array(2400),Float32Array.of(NaN),Float32Array.of(Infinity)])
 assert.throws(()=>analyze(x));
for(const n of [1,2,3,8,11,101,239,319,1281]){
 const x=new Float32Array(n);x[n-1]=.9;
 const p=analyze(x);
 assert.deepEqual(JSON.parse(JSON.stringify(p)),p);
 assert.equal(p.pitchHz,null);assert.equal(p.pitchConfidence,0);
 assert.equal(p.envelope.length,9);assert.equal(p.bands.length,8);
 near(p.bands.reduce((a,b)=>a+b),100,.005);
 assert.equal(compare(p,p).distance,0)
}
for(const hz of [40,110,220,440,990,1520]){
 const x=tone(hz),copy=x.slice(),p=analyze(x);
 assert.deepEqual(x,copy);assert.deepEqual(p,analyze(copy));
 assert.ok(p.pitchConfidence>.96&&p.pitchConfidence<=1);
 assert.ok(p.flatness<.01);
 near(p.centroidHz,hz,1);near(p.pitchHz,hz,.3);
 near(p.peakDb,-3.1,.02);near(p.rmsDb,-6.11,.02);
 near(p.activeMs,1000,1);assert.ok(p.attackMs<=8)
}
const gliss=analyze(Float32Array.from([...tone(110,4800),...tone(220,4800),...tone(330,4800)]));
assert.deepEqual(gliss.pitchByPartHz,[110,220,330]);
assert.equal(gliss.brightnessCurveHz.length,9);
for(const i of [1,4,7])near(gliss.brightnessCurveHz[i],(1+Math.floor(i/3))*110,6);
gliss.brightnessByPartHz.forEach((v,i)=>near(v,(i+1)*110,6));
let seed=123;
const noise=Float32Array.from({length:24000},()=>{
 seed=(Math.imul(seed,1664525)+1013904223)>>>0;
 return seed/2147483648-1
});
const flat=analyze(noise);
assert.equal(flat.pitchHz,null);assert.ok(flat.flatness>.9);
near(flat.centroidHz,6000,180);
const pulse=new Float32Array(24000);pulse[2400]=1;pulse[4800]=.8;
const pair=analyze(pulse);
near(pair.onsetMs,100,.05);near(pair.activeMs,100,.05);
assert.deepEqual(pair.transientMs,[0,100]);assert.equal(pair.attackMs,0);
const ramp=tone(1000).map((v,i)=>v*Math.max(0,Math.min(1,(i-2400)/2400,(19200-i)/9600)));
const sound=analyze(ramp);
near(sound.onsetMs,100,3);near(sound.activeMs,700,10);
near(sound.attackMs,90,5);near(sound.decayMs,570,8);
assert.ok(sound.envelope[8]<sound.envelope[7]&&sound.envelope[7]<sound.envelope[6]);

const low=analyze(tone(220)),high=analyze(tone(440));
assert.equal(compare(low,low).distance,0);
assert.deepEqual(compare(flat,flat).hints,[]);
assert.ok(compare(low,high).distance>compare(low,analyze(tone(230))).distance);
assert.equal(compare(low,high).distance,compare(high,low).distance);
assert.equal(compare(low,high).delta.semitones,12);
assert.equal(compare(high,low).delta.semitones,-12);
assert.equal(compare(high,flat).delta.semitones,null);
assert.ok(compare(low,high).hints.some(t=>t.includes("Опусти")));
assert.ok(compare(high,low).hints.some(t=>t.includes("Подними")));
console.log("PASS short clips, silence, time profile, transients, pitch track, flatness, bands and ranking feedback");
