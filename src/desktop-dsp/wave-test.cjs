"use strict";
// node src/desktop-dsp/wave-test.cjs
const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const {runInNewContext} = require("node:vm");
require("./wave.js");
require("./seam.js");
const {encode} = StudioWav;
const {floor, min, max, abs, round, PI, sin, sqrt} = Math;

// Independent reference for the original wav() / pack16() code.
function legacy(x, loop) {
  const b = Buffer.alloc(44+2*x.length);
  b.write("RIFF"); b.writeUInt32LE(b.length-8,4); b.write("WAVEfmt ",8);
  b.writeUInt32LE(16,16); b.writeUInt16LE(1,20); b.writeUInt16LE(1,22);
  b.writeUInt32LE(24000,24); b.writeUInt32LE(48000,28);
  b.writeUInt16LE(2,32); b.writeUInt16LE(16,34);
  b.write("data",36); b.writeUInt32LE(2*x.length,40);
  x.forEach((v,i)=>b.writeInt16LE(min(32767,max(-32768,round(v*32768))),44+2*i));
  return loop ? Seam.wav(b) : new Uint8Array(b.buffer);
}

function decode(bytes, frames, rate, bits, loop) {
  const b = Buffer.from(bytes);
  const step = bits/8, n = frames*step, next = 44+n+(n&1);
  assert.equal(b.length,next+(loop?68:0));
  assert.equal(b.toString("ascii",0,4),"RIFF");
  assert.equal(b.readUInt32LE(4),b.length-8);
  assert.equal(b.toString("ascii",8,16),"WAVEfmt ");
  assert.equal(b.readUInt32LE(16),16);
  assert.equal(b.readUInt16LE(20),1);
  assert.equal(b.readUInt16LE(22),1);
  assert.equal(b.readUInt32LE(24),rate);
  assert.equal(b.readUInt32LE(28),step*rate);
  assert.equal(b.readUInt16LE(32),step);
  assert.equal(b.readUInt16LE(34),bits);
  assert.equal(b.toString("ascii",36,40),"data");
  assert.equal(b.readUInt32LE(40),n);
  if (n&1) assert.equal(b[next-1],0);
  if (loop) {
    assert.equal(b.toString("ascii",next,next+4),"smpl");
    assert.deepEqual(Array.from({length:16},(_,i)=>b.readUInt32LE(next+4+i*4)),
      [60,0,0,round(1e9/rate),60,0,0,0,1,0,0,0,0,frames-1,0,0]);
  }
  return Int32Array.from({length:frames},(_,i)=>b.readIntLE(44+step*i,step));
}
function render(x,rate=48000,bits=24,loop=true,ceiling=1) {
  return decode(encode(x,rate,bits,loop,ceiling),x.length*rate/24000,rate,bits,loop);
}
const full = 8388608;
const peak = x => x.reduce((p,v)=>max(p,abs(v)),0);
const shift = (x,k) => Int32Array.from({length:x.length},(_,i)=>x[(i+k)%x.length]);
const probe = Float32Array.of(-1.25,-1,-.99999,-.5,-1/65536,0,1/65536,.5,.99999,1,1.25);
for (const loop of [false,true]) {
  const golden = Float32Array.from({length:7777},(_,i)=>sin(i*1.23)*.97);
  for(const x of [probe,golden])
    assert.deepEqual(encode(x,24000,16,loop),legacy(x,loop));
  for (const n of [1,2,7,95,96,191,192,193,777]) {
    const x = Float32Array.from({length:n},(_,i)=>.2*sin(i*.497)+.08*sin(i*1.43));
    const before = x.slice();
    for (const bits of [16,24]) {
      const original = render(x,24000,bits,loop), up = render(x,48000,bits,loop);
      assert.deepEqual(up.filter((_,k)=>!(k&1)),original,"even phase or output length");
    }
    assert.deepEqual(x,before,"input modified");
  }
  const tiny = Float32Array.of(0,1/full,-1/full,9/full,-27/full);
  assert.equal(peak(render(tiny,24000,16,loop)),0);
  assert.deepEqual([...render(tiny,24000,24,loop)],[0,1,-1,9,-27]);
  assert.deepEqual([...render(tiny,48000,24,loop)].filter((_,i)=>!(i&1)),[0,1,-1,9,-27]);
}
assert.deepEqual([...render([-1,1],24000,24)],[-full,full-1]);
assert.throws(()=>encode([],24000,16));
assert.throws(()=>encode([NaN],24000,16));
assert.throws(()=>encode([0],44100,16));
assert.throws(()=>encode([0],48000,32));
assert.throws(()=>encode([0],48000,24,false,0));
console.log("PASS legacy PCM16, all four formats, smpl, odd-byte padding and sub-16-bit detail");

// Cyclic sinc is time-shift invariant even for periods shorter than its kernel.
for (const n of [3,67,211,4001]) {
  const a = Float32Array.from({length:n},(_,i)=>.44*sin(i*.73));
  const b = Float32Array.from(a,(_,i)=>a[(i+2)%n]);
  assert.deepEqual(render(b),shift(render(a),4));
}
const impulse = new Float32Array(400);
impulse[0] = .4;
assert.equal(render(impulse,48000,24,false).at(-1),0,"one-shot wrapped");
const ring = render(impulse);
assert.ok(ring[1]>.2*full);
for(let i=1;i<200;i++) assert.equal(ring[i],ring.at(-i));
assert.ok(render([.25]).every(v=>v===full/4));
for (const frequency of [17,1031,7403,10997,11400]) {
  const tone = t => .7*sin(2*PI*frequency*t+.39);
  const a = Float32Array.from({length:24000},(_,i)=>tone(i/24000));
  const y = render(a);
  const rmsError = sqrt(y.reduce((sum,v,i)=>sum+(v/full-tone(i/48000))**2,0)/y.length);
  assert.ok(rmsError<3e-7,"Passband error at "+frequency+" Hz: "+rmsError);
}

// A 6 kHz tone sampled near its flanks hides the peak precisely across the seam.
// The converter must reduce gain once, preserving the original waveform.
for (const bits of [16,24]) {
  for (const db of [0,-1,-6]) {
    const scale=2**(bits-1), ceiling=10**(db/20);
    const x = Float32Array.from({length:480},(_,i)=>.94*ceiling*(i%4<1||i%4===3?1:-1));
    const y = render(x,48000,bits,true,ceiling);
    const top = min(scale-1,floor(ceiling*scale));
    assert.equal(y.at(-1),top);
    assert.ok(peak(y)<=top);
    assert.ok(abs(y[0]-top/Math.SQRT2)<1);
    assert.ok(abs(y[2]+top/Math.SQRT2)<1);
    assert.ok(peak(render(x,24000,bits,false,ceiling))<=top);
  }
}
const long = encode(new Float32Array(19.5*24000),48000,24,true);
assert.equal(long.length,2808112);
console.log("PASS periodic seams, FIR response through 11.4 kHz, peak protection and 19.5 s export");

// Isolate the browser-side transport. The host asks for just one WAV at a time.
const listeners = new EventTarget(), queue = [];
const context = {btoa, CustomEvent, setTimeout, clearTimeout,
  addEventListener:listeners.addEventListener.bind(listeners),
  removeEventListener:listeners.removeEventListener.bind(listeners),
  dispatchEvent:listeners.dispatchEvent.bind(listeners),
  forgeBatchStream:true, chrome:{webview:{postMessage:text=>queue.push(JSON.parse(text))}}
};
runInNewContext(readFileSync(require.resolve("./wave.js"),"utf8"),context);
const {batch} = context.StudioWav;
const files = Array.from({length:64},(_,i)=>({name:"Голос "+i+".wav",bytes:i===63?long:encode(probe)}));
batch(files);
assert.throws(()=>batch(files));
for(let i=0;i<64;i++) {
  if(i) listeners.dispatchEvent(new CustomEvent("forge-wav-next",{detail:{index:i}}));
  assert.equal(queue.length,1);
  const request = queue.shift();
  assert.equal(request.type,"forge-wavs");
  assert.equal(request.index,i);
  assert.equal(request.total,64);
  assert.equal(request.files.length,1);
  assert.equal(request.files[0].name,files[i].name);
  assert.equal(request.files[0].data,Buffer.from(files[i].bytes).toString("base64"));
}
listeners.dispatchEvent(new CustomEvent("forge-wavs",{detail:{status:"saved"}}));
batch(files.slice(0,2));
listeners.dispatchEvent(new CustomEvent("forge-wavs",{detail:{status:"error"}}));
listeners.dispatchEvent(new CustomEvent("forge-wav-next",{detail:{index:1}}));
assert.equal(queue.length,1,"error must stop transmission");
console.log("PASS streamed 64-file handoff, acknowledgements and failure cleanup");
