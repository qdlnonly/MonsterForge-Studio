"use strict";
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const code = fs.readFileSync(path.join(__dirname, "dsp.js"),"utf8");
const ctx = {Float32Array};
vm.runInNewContext(code, ctx);
const dsp = ctx.ForgeDSP;
assert.equal(dsp.presets.length,48);
assert.equal(new Set(dsp.presets).size,48);
const sr = 24000;
const defaults = {preset:0, action:"growl", duration:1.75, seed:1, size:60, power:72, roughness:36, air:15, mix:50, grain:8, tension:45, vibrato:22, pitch:2, formant:0};
function load(name) {
  const b = fs.readFileSync(path.join(__dirname, "../wildlife/"+name+".wav"));
  assert.equal(b.readUInt16LE(22),1);
  assert.equal(b.readUInt32LE(24), sr);
  const pos=b.indexOf("data");
  const x = new Float32Array(b.readUInt32LE(pos+4)/2);
  for(let i=0;i<x.length;i++) x[i] = b.readInt16LE(pos+8+i*2)/32768;
  return x;
}
function save(name, pcm) {
  const b = Buffer.alloc(44+pcm.length*2);
  b.write("RIFF",0); b.writeUInt32LE(b.length-8,4); b.write("WAVEfmt ",8);
  b.writeUInt32LE(16,16); b.writeUInt16LE(1,20); b.writeUInt16LE(1,22);
  b.writeUInt32LE(sr,24); b.writeUInt32LE(sr*2,28); b.writeUInt16LE(2,32);
  b.writeUInt16LE(16,34); b.write("data",36); b.writeUInt32LE(b.length-44,40);
  pcm.forEach((v,i)=>b.writeInt16LE(Math.round(v*32767),44+i*2));
  fs.writeFileSync(path.join(__dirname,name+".wav"),b);
}
const animals = {bison:load("bison"), grizzly:load("grizzly"), breath:load("breath")};
const actions = ["breath","growl","attack","cry","death"];
const gen = (cfg,sound=null)=>dsp.render({...defaults,...cfg},typeof sound==="string"?animals[sound]:sound);
let maxPk = 0, minRms = 1, total = 0;
function test(cfg, sound=null) {
  const x=gen(cfg,sound);
  assert.ok(x instanceof Float32Array);
  assert.equal(x.length,Math.round((cfg.duration||defaults.duration)*sr));
  assert.equal(Math.abs(x[0])+Math.abs(x[x.length-1]),0);
  let e=0,pk=0;
  for(let i=0;i<x.length;i++) {
    e+=x[i]*x[i];pk=Math.max(pk,Math.abs(x[i]));
  }
  assert.ok(pk<=.750001 && e >1.e-10, JSON.stringify(cfg));
  minRms=Math.min(minRms,Math.sqrt(e/x.length));maxPk=Math.max(maxPk,pk);total++;
  return x;
}
function reel(name,clips) {
  const gap = 4800;
  const x = new Float32Array(clips.reduce((a,b)=>a+b.length+gap,-gap));
  let p=0; for(const clip of clips){x.set(clip,p);p+=clip.length+gap;}
  save(name,x);
}
// Titan + bison transformed into a siren, a snarling beast and a rattling insect.
const hybrids = [
  {donor:18,morph:96,f1:-5,f2:4,chest:65,split:13,gesture:42,mix:8,roughness:10,air:12,pitch:6,vibrato:28,bend:[-4,-2,2,3,2,0,-1,-1,-2]},
  {donor:7,morph:92,f1:6,f2:-5,f3:8,chest:41,split:91,gesture:90,mix:42,roughness:55,tension:74,pitch:5},
  {donor:14,morph:93,f1:8,f2:2,f3:1,chest:31,split:66,gesture:100,mix:24,roughness:60,air:26,pitch:6,tension:89},
];
if(process.argv.includes("--hybrid") || process.argv.includes("--compare")) {
  reel("hybrid",[{},...hybrids].map(layer=>test(layer,"bison")));
  if(process.argv.includes("--compare"))process.exit();
  const baseline = {Float32Array};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "fixtures/classic-v1.js"),"utf8"),baseline);
  const neutral = {donor:19,morph:0,f1:0,f2:0,f3:0,chest:50,split:0,gesture:100,bend:Array(9).fill(0)};
  const equal = (a,b,msg)=>assert.ok(Buffer.from(a.buffer).equals(Buffer.from(b.buffer)),msg);
  for(let preset=0;preset<24;preset++)for(const action of actions){
    const config={...defaults,preset,action,duration:.26667+(preset%4)*.047,pitch:preset*24/23-12,
      size:(preset*37)%101,seed:543216+preset,grain:(preset*31)%101};
    for (const input of [null, animals.bison]){
      const old = baseline.ForgeDSP.render(config,input);
      equal(old,test(config,input),"legacy "+preset+" "+action);
      equal(old,test({...config,...neutral},input),"neutral "+preset+" "+action);
      equal(old,test({...config,preset:23-preset,donor:preset,morph:100},input),"donor "+preset+" "+action);
    }
    const high=(preset+actions.indexOf(action))%2===0;
    test({...config,donor:23-preset,morph:50,duration:.2,pitch:high?24:-24,
      split:100,chest:high?100:0,f1:high?-12:12,f2:12,f3:-12,gesture:high?0:100,
      bend:[12,-12,12,-12,12,-12,12,-12,12],mix:57,roughness:100,power:100,air:100},"bison");
  }
  const tone=Float32Array.from({length:sr*2},(_,i)=>Math.sin(i*2*Math.PI*180/sr));
  const freq=(x,a,b)=>{
    const start=Math.floor(a*x.length), end=Math.floor(b*x.length);
    let c=0;
    for(let i=start;i<end;i++)c+=x[i-1]<0&&x[i]>=0;
    return c*sr/(end-start);
  };
  const bends=[-12,-12,-12,0,0,0,12,12,12];
  for(const pitch of [-24,0,24]){
    const x=test({duration:2,mix:100,grain:0,size:50,pitch,bend:bends},tone);
    const freqs=[.125,.5,.875].map(t=>freq(x,t-.1,t+.1));
    freqs.forEach((f,i)=>assert.ok(Math.abs(f-180*2**(pitch/12+i-1))<5,"bend "+pitch+" "+f));
    console.log("Bend on 100% recording",pitch, freqs);
  }
  const held=test({preset:23,duration:2,mix:0,vibrato:0,roughness:0,air:0,chest:100,
    size:50,pitch:0,gesture:0,bend:bends});
  const freqs=[.125,.5,.875].map(t=>freq(held,t-.1,t+.1));
  console.log("Bend on 100% synthesized",freqs);
  assert.ok(Math.abs(freqs[0]*2-freqs[1])<7 && Math.abs(freqs[2]-freqs[1]*2)<7);
  for (const donor of [4,9,13,16,23]) {
    const near=morph=>test({donor,morph,duration:.41,mix:0});
    const a=near(49.9999999), b=near(50.0000001);
    const delta=Math.sqrt(a.reduce((e,s,i)=>e+(b[i]-s)**2,0)/a.length);
    assert.ok(delta<.001,"midpoint "+donor+" "+delta);
  }
  const x = gen({},"bison");
  for(const [k,v] of Object.entries({...neutral,split:85,f1:-12,f2:-12,f3:-12,gesture:0,bend:bends,chest:100,morph:50,pitch:24})){
    if(k==="donor")continue;
    const y=test({donor:9,[k]:v},"bison");
    const delta=Math.sqrt(x.reduce((e,s,i)=>e+(y[i]-s)**2,0)/x.length);
    assert.ok(delta>.00005,"no audible effect "+k);console.log(k,delta.toFixed(5));
  }
  console.log("Hybrid tests passed",{total,maxPk,minRms});
  process.exit();
}
reel("big",[test({}),test({},"bison"),test({},"grizzly"),test({seed:19},"bison")]);
reel("actions",actions.map((action,i)=>test({action,duration:[1.18,1.8,.52,1.35,1.9][i]},i?"bison":"breath")));
reel("families",[0,4,9,12,16,23].map(preset=>test({preset,roughness:27,air:12,pitch:0,duration:1.08,size:50})));
if(process.argv.includes("--reels")) process.exit();
const old=animals.bison.slice();
for(let preset=0;preset<dsp.presets.length;preset++) {
  for(const action of actions) {
    const config={preset,action,duration:.77};
    test(config);
    test(config,"bison");
    const high=(preset+actions.indexOf(action))%2===0;
    test({...config, pitch:high?12:-12, formant:high?12:-12, duration: .201667,
      size:high?0:100, air:high?0:100, grain:100, mix:85, power:high?100:0,
      roughness:100, vibrato:100, tension:high?100:0}, "grizzly");
  }
}
for(const frames of [0,1,16,25,48,100,300,3000,12300,24000,3000000]){
  const recording=Float32Array.from({length:frames},(_,i)=>Math.sin(i*.0126));
  test({duration:.2, grain:100, pitch:12, size:0, mix:100},recording);
  test({duration:.3, grain:100, pitch:-12, size:100,mix:80},recording);
}
for(const duration of [.2, 1, 1.777, 6])test({duration,grain:80, mix:100},"bison");
assert.deepEqual(old,animals.bison);
assert.deepEqual(test({mix:0},"bison"),test({}));
const seed=test({},"bison");
assert.deepEqual(test({},"bison"),seed);
for (const k of ["size","power","roughness","air","mix","grain","tension","vibrato","pitch","formant","seed","preset"]){
  const cfg={[k]:k==="preset"?3: k==="seed"?2:k==="pitch"||k==="formant"?8:91};
  const pcm=test(cfg,"bison");
  assert.ok(!pcm.every((x,i)=>x===seed[i]),"No effect: "+k);
}
const input=Float32Array.from({length:24000},(_,i)=>Math.sin(i*2*Math.PI*180/sr));
for(const duration of [.45,1.67,3.8]){
  const x=test({duration, mix:100,grain:0,size:50,pitch:0},input);
  let crossings=0;
  for(let i=1;i<x.length;i++)crossings+=(x[i-1]<0&&x[i]>=0);
  assert.ok(Math.abs(crossings/duration - 180)<4,"pitch "+crossings/duration);
}
const times=[];
for(let i=0;i<20;i++){const t=performance.now();gen({seed:i+1},"bison");times.push(performance.now()-t);}
times.sort((a,b)=>a-b);
console.log({total,maxPk,minRms, median1750ms:times[10]});
console.log("PASS");
