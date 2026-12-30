// Render the examples through the Studio project validator and the export mixer.
"use strict";
const fs=require("node:fs"), path=require("node:path"), vm=require("node:vm");
const assert=require("node:assert/strict");
const folder=path.join(__dirname,"../desktop-preview/Examples/Live");
const ctx=vm.createContext({window:{addEventListener(){}},structuredClone,TextEncoder,atob,btoa});
for(const name of ["../desktop-dsp/dsp.js","../desktop-dsp/live.js","../desktop-dsp/color.js",
  "../desktop-dsp/seam.js","../desktop-dsp/master.js","state.js","cycle-model.js","editor.js","files.js"]) {
  vm.runInContext(fs.readFileSync(path.join(__dirname,name),"utf8"),ctx,{filename:name});
}
const rate=24000,duration=2.36;
// One closed two-part gesture, a short warning followed by a longer call.
const gesture=[
  [0,.54,.22],[.038,.55,.24],[.084,.72,.26],[.134,.93,.49],[.166,.89,.76],
  [.204,.63,.54],[.254,.39,.17],[.287,.42,.13],[.322,.70,.19],[.372,.88,.36],
  [.45,.94,.81],[.493,.99,.97],[.534,.91,.94],[.593,.83,.68],[.635,.73,.77],
  [.686,.56,.52],[.752,.35,.27],[.804,.29,.15],[.88,.43,.18],[.945,.55,.29],[1,.54,.22]
];
function layer(id,values) {
  const l=Object.assign(ctx.fresh(id,"growl"),{
    live:true,drawn:true,path:structuredClone(gesture),duration
  },values);
  l.basis=ctx.tone(l);
  return l;
}
const examples=[
  ["01-Dragon-Loop","Дракон · сторожевой рык",true,[
    layer(10,{seed:3194,size:55,threshold:44,inertia:41,roughness:38,tension:58,power:82})
  ]],
  ["02-Wraith","Призрак · ответ из тумана",false,[
    layer(16,{seed:2817,size:54,threshold:42,inertia:39,vibrato:29,cavity:63,air:17})
  ]],
  ["03-Brood","Матка роя · двойная глотка",false,[
    layer(14,{seed:1746,size:64,pitch:-2,roughness:33,air:13,cavity:54,inertia:31,
      threshold:38,split:36,chest:71,f1:2,f2:-2,f3:3,level:98}),
    layer(6,{seed:311,size:54,pitch:-5,power:85,roughness:55,inertia:37,cavity:69,
      offset:.09,duration:duration-.09,level:44,fi:.19,fo:.28,bi:1.55,bo:.85})
  ]]
];
function render(project) {
  ctx.project=project;
  return vm.runInContext("doc=project; dspCache.clear(); mix(doc.layers)",ctx);
}
fs.mkdirSync(folder,{recursive:true});
const reel=[];
for(const [name,title,seam,layers] of examples) {
  const project={title,seam,seamMs:320,seamAuto:true,selected:0,layers};
  const text=JSON.stringify({format:"MonsterForge Studio",version:4,project,recordings:{}});
  const [restored]=ctx.checkProject(JSON.parse(text));
  assert.deepEqual(JSON.parse(JSON.stringify(restored)),JSON.parse(text).project);
  const x=render(project), replay=render(restored);
  assert.equal(Buffer.compare(ctx.wav(x),ctx.wav(replay)),0);
  assert.equal(x.length,Math.round(duration*rate));
  const rms=Math.sqrt(x.reduce((s,v)=>s+v*v,0)/x.length),peak=x.reduce((s,v)=>Math.max(s,Math.abs(v)),0);
  assert(rms>.018 && peak<=.98);
  const file=seam?ctx.Seam.wav(ctx.wav(x)):ctx.wav(x);
  const data=Buffer.from(file);
  assert.equal(data.readUInt32LE(40),x.length*2);
  if(seam) {
    assert.equal(data.toString("ascii",data.length-68,data.length-64),"smpl");
    assert.equal(data.readUInt32LE(data.length-12),x.length-1);
    assert(Math.abs(x.at(-1)-x[0])<.025);
  }
  console.log(name,x.length,"RMS",rms.toFixed(3),"peak",peak.toFixed(3),"join",Math.abs(x.at(-1)-x[0]).toFixed(5));
  fs.writeFileSync(path.join(folder,name+".forge"),text);
  fs.writeFileSync(path.join(folder,name+".wav"),data);
  // Only the audition reel is level-matched and faded to silence between calls.
  if(reel.length)reel.push(new Float32Array(Math.round(.33*rate)));
  const level=Math.min(.91/peak,.148/rms);
  reel.push(x.map((v,i)=>v*level*Math.min(1,i/192,(x.length-1-i)/480)));
}
const all=new Float32Array(reel.reduce((n,x)=>n+x.length,0));
let at=0;
for(const clip of reel){all.set(clip,at);at+=clip.length}
fs.writeFileSync(path.join(folder,"One-Gesture.wav"),ctx.wav(all));
