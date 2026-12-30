"use strict";
// node studio-example.cjs — a small, editable character study, no UI needed.
const fs=require("node:fs"), path=require("node:path"), vm=require("node:vm");
const assert=require("node:assert/strict");
const root=__dirname, dir=path.join(root,"../desktop-preview/Examples/Studio");
const ctx=vm.createContext({window:{addEventListener(){}},structuredClone,TextEncoder,atob,btoa,
  Math,Number,Float32Array,Float64Array,Int16Array,Uint8Array});
for(const name of ["../desktop-dsp/dsp.js","../desktop-dsp/live.js","../desktop-dsp/color.js",
  "../desktop-dsp/seam.js","../desktop-dsp/master.js","../desktop-dsp/wave.js",
  "state.js","cycle-model.js","editor.js","files.js","sounds.js","wav-export.js","character.js"]) {
  vm.runInContext(fs.readFileSync(path.join(root,name),"utf8"),ctx,{filename:name});
}
const rate=24000;
const {emote,vary}=ctx.Character;
function voice(id,action,duration,gesture,changes={}) {
  const l=Object.assign(ctx.fresh(id,action),{
    seed:143,size:61,tension:38,vibrato:19,cavity:68,inertia:36,power:74,
    roughness:9,air:9,split:12,threshold:58,pitch:-2,f1:-2,f2:1,f3:2,
    duration,drawn:true,path:gesture
  },changes);
  l.origin=structuredClone(ctx.tone(l));
  l.basis=structuredClone(l.origin);
  return l;
}
function scene(name,layers,id,strength,index,preset,target,amount,gain,tone,seam=false) {
  const fx={...ctx.MasterFX.fresh(),preset,amount:amount[0][1],gain:gain[0][1],
    automation:{amount,gain,tone},normal:{mode:"lufs",target,peak:-1}};
  const raw={name,layers,fx,seam,seamMs:320,seamAuto:true,selected:0};
  // Capture a different performance of the same creature in each scene.
  const performance=vary(raw,{seed:33871,index,depth:23,timing:false,tone:true,gesture:true});
  return emote(performance,id,strength);
}

// The same star ray and its deep companion. The mix opens up as it approaches,
// turns into a rising answer, then dives and leaves one exhausted call behind.
const glide=[[0,.43,.27],[.12,.54,.35],[.34,.73,.62],[.55,.76,.58],[.72,.59,.42],[.91,.37,.22],[1,.43,.27]];
const answer=[[0,.14,.18],[.07,.67,.24],[.14,.86,.54],[.23,.54,.37],
  [.32,.07,.29],[.43,.17,.22],[.52,.68,.45],[.69,.86,.69],[.85,.78,.85],[.94,.37,.61],[1,.06,.22]];
const dive=[[0,.26,.17],[.06,.77,.41],[.12,1,.85],[.21,.97,.98],[.35,.93,.87],
  [.44,.76,.69],[.51,.91,.86],[.6,.81,.65],[.74,.44,.47],[.83,.21,.23],[1,.03,.17]];
const depart=[[0,.13,.2],[.1,.65,.29],[.19,.9,.65],[.33,.96,.78],[.45,.81,.77],
  [.56,.55,.48],[.64,.77,.56],[.74,.69,.47],[.83,.51,.31],[.92,.29,.26],[1,.07,.17]];
const sounds=[
  scene("Парение · Спокойствие",[
    voice(47,"breath",2.4,glide,{pitch:0,level:98}),
    voice(20,"breath",2.4,glide,{level:37,pitch:2,seed:337,inertia:46})
  ],"calm",68,0,"deep",-21,
    [[0,54],[.23,39],[.46,12],[.74,33],[1,54]],
    [[0,-3],[.35,-1],[.62,0],[.88,-4],[1,-3]],
    [[0,-3],[.48,2],[.81,-2],[1,-3]],true),
  scene("Отклик · Любопытство",[
    voice(47,"cry",1.24,answer,{pitch:1,inertia:7,threshold:67,fo:.12}),
    voice(25,"cry",.59,answer,{seed:44,pitch:-3,level:24,offset:.49,fi:.07,fo:.09})
  ],"curious",85,1,"chorus",-18,
    [[0,7],[.3,18],[.61,11],[1,53]],
    [[0,-2],[.16,0],[.35,-5],[.59,1],[1,-2]],
    [[0,-1],[.33,1],[.8,5],[1,1]]),
  scene("Выпад · Агрессия",[
    voice(47,"attack",1.08,dive,{inertia:22,power:84,level:93,split:33,fo:.19}),
    voice(20,"attack",.97,dive,{seed:337,power:92,tension:64,chest:82,level:89,
      pitch:4,offset:.03,inertia:22,roughness:31,fo:.18,fang:17})
  ],"anger",94,2,"beast",-16,
    [[0,9],[.16,47],[.45,35],[.77,83],[1,72]],
    [[0,0],[.12,2],[.42,-1],[.62,1],[1,-4]],
    [[0,1],[.12,4],[.44,-1],[.69,-3],[1,-6]]),
  scene("Последний зов · Усталость",[
    voice(47,"death",2.16,depart,{level:99,pitch:4,inertia:28,fo:.28,
      bend:[0,2,4,3,1,1,-1,-3,-4]}),
    voice(20,"death",1.87,depart,{level:41,seed:337,offset:.19,fi:.22,fo:.42,pitch:3})
  ],"tired",84,3,"shimmer",-19,
    [[0,3],[.27,14],[.52,32],[.75,54],[1,78]],
    [[0,-1],[.19,1],[.59,0],[.84,-2],[1,-5]],
    [[0,2],[.28,1],[.55,-1],[1,-5]])
];
const data={format:"MonsterForge Studio",version:7,project:{title:"Звёздный скат",selectedSound:0,sounds},recordings:{}};
const text=JSON.stringify(data);
const [validated]=ctx.checkProject(JSON.parse(text));
const project=ctx.projectData(validated);
assert.deepEqual(JSON.parse(JSON.stringify(project)),JSON.parse(text).project);

const segments=[];
const ceiling=10**(-1/20);
let frames=0;
for(const [i,s] of project.sounds.entries()) {
  if(i) {
    const gap=new Float32Array(Math.round(.28*rate));
    segments.push(gap);frames+=gap.length;
  }
  const raw=ctx.dryMix(s.layers,s.seam,s);
  const stats={}, pcm=ctx.MasterFX.process(raw,s.fx,s.seam,stats);
  assert.equal(pcm.length,raw.length+ctx.MasterFX.tailFrames(s.fx,s.seam));
  assert.ok(Number.isFinite(stats.afterLUFS) && stats.afterPeak<=-1+1e-5);
  const bytes=Buffer.from(ctx.StudioWav.encode(pcm,48000,24,s.seam,ceiling));
  vm.runInContext("dspCache.clear()",ctx);
  assert.equal(Buffer.compare(bytes,ctx.soundBytes(sounds[i],3)),0);
  if(s.seam) {
    assert.equal(bytes.toString("ascii",bytes.length-68,bytes.length-64),"smpl");
    assert.equal(bytes.readUInt32LE(bytes.length-12),2*pcm.length-1);
  }
  console.log((frames/rate).toFixed(3),s.name,(pcm.length/rate).toFixed(3)+" s",
    stats.afterLUFS.toFixed(1)+" LUFS",stats.afterPeak.toFixed(1)+" dBFS");
  // Only the audition reel fades the sustained note at its boundaries.
  segments.push(s.seam ? pcm.map((x,j)=>x*Math.min(1,j/850,(pcm.length-1-j)/1700)):pcm);
  frames+=pcm.length;
}
const all=new Float32Array(frames);
let start=0;
for(const part of segments){all.set(part,start);start+=part.length;}
const demo=Buffer.from(ctx.StudioWav.encode(all,48000,24,false,ceiling));
assert.equal(demo.readUInt32LE(24),48000);
assert.equal(demo.readUInt16LE(34),24);
assert.equal(demo.readUInt32LE(40),frames*6);
fs.mkdirSync(dir,{recursive:true});
fs.writeFileSync(path.join(dir,"Character.forge"),text);
fs.writeFileSync(path.join(dir,"Character.wav"),demo);
console.log("Reel",frames/rate,"s");
