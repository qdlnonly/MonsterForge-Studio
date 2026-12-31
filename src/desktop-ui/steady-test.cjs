"use strict";
// node src/desktop-ui/steady-test.cjs
// Exercise the editor mixer and both export modes without opening a window.
const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const {join} = require("node:path");
const {createContext,runInContext} = require("node:vm");
for (const name of ["dsp","live","color","seam","master","wave"]) require("../desktop-dsp/"+name+".js");
const {ForgeDSP,LiveDSP,colorVoice,Seam,MasterFX,StudioWav} = globalThis;
const bison = readFileSync(join(__dirname,"../wildlife/bison.wav"));
const data = bison.indexOf("data");
assert.ok(data>=0);
const ctx = createContext({
  ForgeDSP,LiveDSP,colorVoice,Seam,MasterFX,StudioWav,
  window:{addEventListener(){}},structuredClone,TextEncoder,atob,btoa,
  LIB:{bison:bison.subarray(data+8,data+8+bison.readUInt32LE(data+4)).toString("base64")}
});
for (const file of ["state","cycle-model","editor","files","sounds","wav-export"]) {
  const filename=join(__dirname,file+".js");
  runInContext(readFileSync(filename,"utf8"),ctx,{filename});
}
const rate=24000, span=rate/10; // Compare equal 100 ms windows.
const start=x=>x.subarray(0,span), end=x=>x.subarray(-span);
const middle=x=>x.subarray((x.length-span)>>1,((x.length-span)>>1)+span);
const rms=x=>Math.sqrt(x.reduce((e,v)=>e+v*v,0)/x.length);
const db=(a,b)=>20*Math.log10((rms(a)+1e-12)/(rms(b)+1e-12));
function median(values) {
  const a=values.slice().sort((x,y)=>x-y);
  return (a[(a.length-1)>>1]+a[a.length>>1])/2;
}
const sound=(layer,seam=false)=>({
  name:"Рык",layers:[layer],selected:0,seam,seamAuto:true,seamMs:320,fx:MasterFX.fresh()
});
function play(layer,seam=false) {
  const x=ctx.soundMix(sound(layer,seam));
  assert.equal(x.length,Math.round(layer.duration*rate)+Math.round(layer.offset*rate));
  assert.ok(x.every(v=>Number.isFinite(v)&&Math.abs(v)<=.977)&&rms(x)>.001);
  return x;
}
const layer=ctx.fresh(0,"growl");
const legacy={...layer};
delete legacy.steady;
const old=play(legacy);
const current=play(layer);
assert.notDeepEqual(current,old,"Changing the level mode must invalidate the dry cache");
assert.deepEqual(play(legacy),old,"Switching back must restore the original take");
runInContext("dspCache.clear()",ctx);
assert.deepEqual(play({...layer,steady:false}),old,"Missing setting must preserve legacy audio");

// Save using the actual project writer, then validate each mode independently.
ctx.toSave=[sound(layer),{...sound({...layer,steady:false}),name:"Жест"},{...sound(legacy),name:"Архив"}];
ctx.download=(_title,text,ext)=>{assert.equal(ext,".forge");ctx.saved=JSON.parse(text)};
runInContext('doc=workOn("Проверка",toSave,0);save()',ctx);
assert.equal(ctx.saved.version,7);
assert.equal(ctx.saved.format,"MonsterForge Studio");
const [restored]=ctx.checkProject(ctx.saved);
const loaded=ctx.projectSounds(restored).map(s=>s.layers[0]);
assert.equal(loaded[0].steady,true);
assert.equal(loaded[1].steady,false);
assert.deepEqual(play(loaded[0]),current);
assert.deepEqual(play(loaded[1]),old);
assert.deepEqual(play(loaded[2]),old);
for(const bad of ["false",1,0,null,{},[]]) {
  const copy=structuredClone(ctx.saved);
  copy.project.sounds[1].layers[0].steady=bad;
  assert.throws(()=>ctx.checkProject(copy),/Неверные данные проекта/);
}

// A constant drive must never bypass the user's level controls or fill a rest.
const faded=play({...layer,fi:.42,fo:.42,bi:1.5,bo:1.5});
assert.ok(db(start(faded),start(current)) < -10 && db(end(faded),end(current)) < -10);
assert.deepEqual(middle(faded),middle(current));
const amp=play({...layer,amp:[100,100,100,0,0,0,100,100,100]});
assert.equal(rms(middle(amp)),0);
assert.deepEqual(start(amp),start(current));
const path=[[0,.7,.5],[.21,.7,.5],[.26,0,.5],[.74,0,.5],[.79,.7,.5],[1,.7,.5]];
for(const mix of [0,45,100]) {
  const paused=play({...layer,drawn:true,path,mix,recording:"bison"});
  assert.ok(rms(middle(paused))<1e-6 && rms(start(paused))>.001 && rms(end(paused))>.001);
}
for(const seam of [false,true]) {
  const x=play(layer,seam);
  const bytes=Buffer.from(ctx.soundBytes(sound(layer,seam),0));
  const marker=44+x.length*2;
  assert.equal(bytes.length,marker+(seam?68:0));
  assert.equal(bytes.readUInt32LE(24),rate);
  assert.equal(bytes.readUInt16LE(34),16);
  assert.deepEqual(bytes.subarray(44,marker),Buffer.from(ctx.pack16(x)));
  if(seam) {
    assert.equal(bytes.toString("ascii",marker,marker+4),"smpl");
    assert.equal(bytes.readUInt32LE(marker+56),x.length-1);
    assert.ok(Math.abs(x.at(-1)-x[0])<.025 && rms(start(x))>.001 && rms(end(x))>.001);
  } else {
    assert.ok(x[0]===0 && x.at(-1)===0,"Short click protection is still needed");
  }
}

// Individual voices may pulse or strike. Test the distribution across the
// catalogue, so a change to any one creature cannot hide a universal fade.
const attacks=[],tails=[];
for(let id=0;id<LiveDSP.count;id++) {
  const l=ctx.fresh(id,"growl");
  assert.equal(l.steady,true);
  const before=play({...l,steady:false}),after=play(l);
  attacks.push(db(start(after),start(before)));
  tails.push(db(end(after),middle(after)));
}
assert.ok(attacks.length>=48);
console.log("Steady growls",attacks.length,"median attack change (dB)",median(attacks).toFixed(2),
            "median tail vs middle (dB)",median(tails).toFixed(2));
assert.ok(median(attacks)>=7,"Weak onset across the voice catalogue");
assert.ok(median(tails)>=-3,"Unwanted release across the voice catalogue");
console.log("PASS level modes, manual fades, amplitude, rests, cache, projects and WAV");
