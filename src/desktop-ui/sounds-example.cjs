"use strict";
// Build after build.py. Render through Studio's actual layer mixer and
// include only references to its bundled field recordings in the project.
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const assert = require("node:assert/strict");
const read = file => fs.readFileSync(path.resolve(__dirname,file),"utf8");
const out = path.resolve(__dirname,"../desktop-preview/Examples/Creature");
const rate = 24000;
const LIB = JSON.parse(read("../desktop-preview/index.html").split("const LIB=")[1].split("</script>")[0]);
const ctx = vm.createContext({window:{addEventListener(){}},structuredClone,TextEncoder,atob,btoa,LIB,
  Math,Number,Float32Array,Float64Array,Int16Array,Uint8Array});
const run = code => vm.runInContext(code,ctx);
for(const name of ["../desktop-dsp/dsp.js","../desktop-dsp/color.js","../desktop-dsp/live.js",
  "../desktop-dsp/seam.js","../desktop-dsp/master.js","../desktop-dsp/wave.js","state.js","cycle-model.js","editor.js","files.js","sounds.js","wav-export.js","creature.js"]) {
  vm.runInContext(read(name),ctx,{filename:name});
}
const data=ctx.dragonExample();
const {title,sounds}=data.project;
for(const s of sounds)for(const l of s.layers)assert.ok(l.mix===0 || LIB[l.recording]);
const text = JSON.stringify(data);
const [validated]=ctx.checkProject(JSON.parse(text));
const restored=ctx.projectData(validated);
assert.deepEqual(JSON.parse(JSON.stringify(restored)),JSON.parse(text).project);
ctx.validated=validated;
run("doc=validated");
assert.equal(ctx.wavStems(restored.sounds).length,5);
const independent=restored.sounds.map(s=>Buffer.from(ctx.soundBytes(s)));
const reel = [], audio = [];
const renderSound = sound => {
  ctx.soundDoc = {title,...sound};
  return run("doc=soundDoc; dspCache.clear(); mix(doc.layers)");
};
for (const [i,s] of sounds.entries()) {
  const pcm = renderSound(s), replay = renderSound(restored.sounds[i]);
  const peak = pcm.reduce((p,x)=>Math.max(p,Math.abs(x)),0);
  const rms = Math.sqrt(pcm.reduce((e,x)=>e+x*x,0)/pcm.length);
  const frames = Math.max(...s.layers.map(l=>Math.round(l.duration*rate)+Math.round(l.offset*rate)));
  assert.equal(pcm.length,frames);
  assert.ok(peak<=.977 && rms>.018,JSON.stringify({name:s.name,peak,rms}));
  assert.equal(Buffer.compare(ctx.wav(pcm),ctx.wav(replay)),0);
  const bytes = Buffer.from(s.seam ? ctx.Seam.wav(ctx.wav(pcm)) : ctx.wav(pcm));
  if(s.seam){
    assert.equal(bytes.toString("ascii",bytes.length-68,bytes.length-64),"smpl");
    assert.equal(bytes.readUInt32LE(bytes.length-12),frames-1);
  } else assert.equal(bytes.length,44+2*frames);
  assert.equal(Buffer.compare(independent[i],bytes),0);
  audio.push([s.name,bytes]);
  console.log(s.name,"duration",frames/rate,"layers",s.layers.length,"peak",peak.toFixed(3),"rms",rms.toFixed(3));
  if(i) reel.push(new Float32Array(Math.round(.31*rate)));
  // Keep the relative dynamics, just open and close sustained loops for listening.
  reel.push(s.seam ? pcm.map((x,j)=>x*Math.min(1,j/640,(frames-1-j)/1600)) : pcm);
}
const all = new Float32Array(reel.reduce((n,x)=>n+x.length,0));
let at=0;
for(const pcm of reel){ all.set(pcm,at); at+=pcm.length; }
fs.mkdirSync(out,{recursive:true});
fs.writeFileSync(path.join(out,title+".forge"),text);
for(const [name,bytes] of audio) fs.writeFileSync(path.join(out,title+" — "+name+".wav"),bytes);
fs.writeFileSync(path.join(out,title+" — Все звуки.wav"),ctx.wav(all));
console.log("Demo",all.length/rate,"s");
