"use strict";
// Generate the two release files through Studio's actual v7 mixer and exporter.
const fs=require("node:fs"),vm=require("node:vm"),path=require("node:path");
const assert=require("node:assert/strict");
const read=p=>fs.readFileSync(path.resolve(__dirname,p),"utf8");
const out=path.resolve(__dirname,"../desktop-preview/Examples/Effects");
const LIB=JSON.parse(read("../desktop-preview/index.html").split("const LIB=")[1].split("</script>")[0]);
const ctx=vm.createContext({window:{addEventListener(){}},structuredClone,TextEncoder,atob,btoa,LIB,
  Math,Number,Float32Array,Float64Array,Int16Array,Uint8Array});
for(const name of ["../desktop-dsp/dsp.js","../desktop-dsp/color.js","../desktop-dsp/live.js",
  "../desktop-dsp/seam.js","../desktop-dsp/master.js","../desktop-dsp/wave.js","state.js","cycle-model.js",
  "editor.js","files.js","sounds.js","wav-export.js"]) {
  vm.runInContext(read(name),ctx,{filename:name});
}
const rate=24000;
const layer=(preset,action,duration,path,params)=>{
  const l=Object.assign(ctx.fresh(preset,action),{duration,drawn:true,path},params);
  l.basis=ctx.tone(l);
  return l;
};
const sound=(name,layers,preset="clean",amount=60,eq=Array(8).fill(0),gain=0,seam=false)=>({
  name,layers:structuredClone(layers),selected:0,seam,seamAuto:true,seamMs:320,
  fx:{...ctx.MasterFX.fresh(),preset,amount,eq,gain}
});

// Two comparison pairs are exact copies down to the seed and source clips.
const roar=[layer(36,"growl",1.24,[
  [0,.28,.16],[.056,.74,.28],[.15,.98,.71],[.21,.93,.95],[.34,.81,.76],
  [.41,.72,.52],[.52,.88,.84],[.58,.85,.82],[.70,.69,.66],[.82,.48,.42],
  [.91,.23,.26],[1,.02,.08]
],{seed:286,roughness:38,tension:60,power:83,chest:65,inertia:42,pitch:1,
  bend:[0,2,1,0,1,0,-1,-3,-5],recording:"grizzly",mix:21,fo:.11,level:81})];

const owl=[layer(25,"cry",1.26,[
  [0,.04,.12],[.08,.72,.47],[.16,.85,.39],[.27,.64,.27],[.34,.12,.17],
  [.435,.02,.16],[.51,.64,.31],[.59,.78,.62],[.73,.69,.32],[.87,.43,.22],[1,.01,.16]
],{seed:173,size:55,inertia:33,power:68,tension:40,vibrato:9,
  bend:[3,2,0,-2,2,0,-2,-4,-3],fi:.04,fo:.16})];

const marsh=[
  layer(34,"cry",1.12,[
    [0,.10,.08],[.06,.81,.31],[.105,.89,.82],[.27,.56,.47],[.32,.08,.23],
    [.47,.06,.12],[.56,.81,.45],[.69,.94,.76],[.81,.49,.21],[1,.02,.05]
  ],{seed:896,level:127,size:58,pitch:-2,air:7,threshold:40,vibrato:16,fo:.12}),
  layer(32,"growl",.82,[
    [0,.01,.15],[.19,.47,.21],[.42,.84,.83],[.70,.70,.38],[.78,.44,.28],[1,.02,.11]
  ],{seed:114,offset:.34,level:62,roughness:16,air:8,fi:.07,fo:.14})
];

const guard=[layer(40,"attack",.92,[
  [0,.07,.07],[.08,.90,.38],[.18,.92,.78],[.26,.60,.25],[.33,.12,.07],
  [.38,.15,.10],[.46,.86,.54],[.56,.98,.97],[.73,.74,.68],[.84,.43,.39],[1,.03,.10]
],{seed:2931,threshold:42,inertia:38,cavity:75,air:12,tension:49,split:45,roughness:27,pitch:-3,
  bend:[-4,-3,-5,-5,4,0,-3,-5,-6],fo:.10})];

const abyss=[
  layer(46,"growl",1.72,[
    [0,.57,.28],[.12,.87,.61],[.22,.62,.7],[.36,.41,.19],[.48,.61,.24],
    [.59,.91,.77],[.7,.76,.53],[.86,.42,.18],[1,.57,.28]
  ],{seed:640,level:117,inertia:38,cavity:67,tension:46,split:16}),
  layer(38,"breath",1.72,[
    [0,.51,.28],[.19,.65,.34],[.32,.52,.45],[.61,.71,.62],[.81,.69,.46],[1,.51,.28]
  ],{seed:374,level:59,pitch:-2,air:24,vibrato:13})
];

const sky=[layer(47,"cry",1.85,[
  [0,.09,.13],[.12,.51,.23],[.24,.75,.49],[.43,.93,.88],[.50,.90,.98],
  [.61,.68,.77],[.71,.76,.63],[.78,.58,.35],[.90,.32,.18],[1,.03,.09]
],{seed:8434,air:9,threshold:36,power:74,vibrato:17,chest:57,inertia:46,
  bend:[-4,-2,0,2,3,1,0,-3,-6],fi:.10,fo:.23})];

const sounds=[
  sound("01 Рёв · без обработки",roar),
  sound("02 Рёв · пещера",roar,"cave",94,[2,0,-3,1,3,2,2,-2],-1),
  sound("03 Сова · эхо",owl,"echo",54,[-4,-2,2,2,-2,-2,-4,-6],3),
  sound("04 Хор у пруда",marsh,"chorus",51,[-3,1,2,0,-2,-3,-4,-4],0),
  sound("05 Страж · без обработки",guard),
  sound("06 Страж · рация",guard,"radio",91,[-6,-4,-1,1,1,0,-2,-5],0),
  sound("07 Из глубины · цикл",abyss,"deep",69,[-1,3,1,-1,0,-3,-4,-5],0,true),
  sound("08 Звёздный скат · сияние",sky,"shimmer",61,[-2,-1,2,1,0,-1,-3,-4],-4)
];
const data={format:"MonsterForge Studio",version:7,recordings:{},
  project:{title:"Голоса и пространство",selectedSound:0,sounds}};
const text=JSON.stringify(data);
const [validated]=ctx.checkProject(JSON.parse(text));
const restored=ctx.projectData(validated);
assert.deepEqual(JSON.parse(JSON.stringify(restored)),JSON.parse(text).project);
ctx.projectDoc=validated;
vm.runInContext("doc=projectDoc",ctx);
assert.equal(new Set(ctx.wavStems(sounds)).size,sounds.length);
for(const i of [0,4])assert.deepEqual(sounds[i].layers,sounds[i+1].layers);
const peak=x=>x.reduce((p,v)=>Math.max(p,Math.abs(v)),0);
const rms=x=>Math.sqrt(x.reduce((s,v)=>s+v*v,0)/x.length);
const reel=[];
let frames=0;
for(const [i,s] of sounds.entries()){
  if(i) {
    const gap=new Float32Array(Math.round(rate*([1,5].includes(i) ? .21 : [2,3].includes(i) ? .07 : .30)));
    reel.push(gap);frames+=gap.length;
  }
  const raw=ctx.dryMix(s.layers,s.seam,s);
  const pcm=ctx.soundMix(s);
  const tail=ctx.MasterFX.tailFrames(s.fx,s.seam);
  assert.equal(pcm.length,raw.length+tail);
  const standalone=Buffer.from(s.seam?ctx.Seam.wav(ctx.wav(pcm)):ctx.wav(pcm));
  vm.runInContext("dspCache.clear()",ctx);
  assert.equal(Buffer.compare(standalone,ctx.soundBytes(restored.sounds[i])),0);
  assert.equal(standalone.readUInt32LE(40),pcm.length*2);
  if(tail)assert(peak(pcm.subarray(raw.length))>.00001 && pcm.at(-1)===0);
  if(s.seam){
    assert.equal(tail,0);
    assert.equal(standalone.toString("ascii",standalone.length-68,standalone.length-64),"smpl");
    assert.equal(standalone.readUInt32LE(standalone.length-12),pcm.length-1);
  }
  console.log((frames/rate).toFixed(3),s.name,(pcm.length/rate).toFixed(3),"s, tail",tail/rate,
    "peak",peak(pcm).toFixed(3),"RMS",rms(pcm.subarray(0,raw.length)).toFixed(3));
  assert(peak(pcm)<.96 && rms(pcm)>.012,s.name);
  // The cycle in the project stays continuous. Only frame it for the reel.
  reel.push(s.seam?pcm.map((x,j)=>x*Math.min(1,j/930,(pcm.length-1-j)/2112)):pcm);
  frames+=pcm.length;
}
const all=new Float32Array(frames);
let offset=0;
for(const clip of reel){all.set(clip,offset);offset+=clip.length}
fs.mkdirSync(out,{recursive:true});
fs.writeFileSync(path.join(out,"Showcase.forge"),text);
fs.writeFileSync(path.join(out,"Showcase.wav"),ctx.wav(all));
console.log("Reel",frames/rate,"s");
