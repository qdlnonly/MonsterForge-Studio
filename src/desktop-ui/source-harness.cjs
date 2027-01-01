"use strict";
// Run the real UI data model, DSP and file reader together without a window.
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const root=path.join(__dirname,"../desktop-dsp"),src=path.join(root,"sources");
for(const file of ["dsp","live","color","seam","master","wave"])require(path.join(root,file+".js"));
require(path.join(src,"core.js"));
for(const name of fs.readdirSync(src).sort())if(name.endsWith(".js")&&name!=="core.js")require(path.join(src,name));
const {ForgeDSP,LiveDSP,colorVoice,Seam,MasterFX,StudioWav,ForgeSources}=globalThis;
const ctx=vm.createContext({
  ForgeDSP,LiveDSP,colorVoice,Seam,MasterFX,StudioWav,ForgeSources,
  Math,Number,Float32Array,Float64Array,Int16Array,Uint8Array,LIB:{},
  window:{addEventListener(){}},structuredClone,TextEncoder,atob,btoa
});
const evaluate=s=>vm.runInContext(s,ctx);
function install(file){
  const filename=path.join(__dirname,file+".js");
  vm.runInContext(fs.readFileSync(filename,"utf8"),ctx,{filename});
}
for(const file of ["icons","state","source-model","cycle-model","editor","lab","series-model","files","sounds","wav-export","creature","character","scenes"])install(file);
for(const id of evaluate("fieldIds")){
  const b=fs.readFileSync(path.join(__dirname,"../wildlife",id+".wav"));
  const at=b.indexOf("data");
  if(at<0)throw Error("Missing WAV data: "+id);
  ctx.LIB[id]=b.subarray(at+8,at+8+b.readUInt32LE(at+4)).toString("base64");
}
const scenes=evaluate("studioScenes");
const sound=(layer,name="Тест",seam=false)=>({
  name,layers:[layer],selected:0,seam,seamAuto:true,seamMs:320,fx:MasterFX.fresh()
});
function project(title,sounds){
  let saved;
  ctx.download=(_title,text,ext)=>{
    if(ext!==".forge")throw Error("Wrong extension");
    saved=JSON.parse(text)
  };
  ctx.toSave=sounds;
  evaluate("pending=null;doc=workOn("+JSON.stringify(title)+",toSave,0);save()");
  if(!saved)throw Error("Empty project");
  ctx.checkProject(saved);
  return saved
}
const load=p=>ctx.projectSounds(ctx.checkProject(p)[0]);
const rms=x=>Math.sqrt(x.reduce((e,v)=>e+v*v,0)/x.length);
module.exports={ctx,evaluate,install,scenes,sound,project,load,rms,ForgeSources};
