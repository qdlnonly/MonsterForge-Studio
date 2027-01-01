"use strict";
const path=require("node:path"),fs=require("node:fs");
const engine=require("./engine.cjs");
const {catalog,describe}=require("./catalog.cjs");
const {tools,validate}=require("./contracts.cjs");
const {pages}=require("./guidance.cjs");
const {compile,inspect,exportsFor,variants}=require("./recipe.cjs");
const metrics=require("./analysis.cjs");
const {workspace}=require("./workspace.cjs");
const version=JSON.parse(fs.readFileSync(path.join(__dirname,"..","package.json"),"utf8")).version;
const pause=()=>new Promise(resolve=>setImmediate(resolve));
function checkpoint(job){
 if(job.cancelled?.())throw Error("Cancelled before writing.")
}
function audition(render,params){
 const {pcm}=render,sr=24000;
 if(params.acrossLoop){
  if(!render.plan.enabled)throw Error("acrossLoop requires a looping sound.");
  if(params.fromSeconds!==undefined)throw Error("Choose acrossLoop or fromSeconds.");
 }
 const n=Math.round((params.seconds??Math.min(6,params.acrossLoop?2*pcm.length/sr:pcm.length/sr))*sr);
 let samples,offset;
 if(params.acrossLoop){
  offset=(pcm.length-Math.floor(n/2)%pcm.length)%pcm.length;
  samples=Float32Array.from({length:n},(_,i)=>pcm[(offset+i)%pcm.length])
 }else{
  offset=Math.round((params.fromSeconds||0)*sr);
  if(offset>=pcm.length)throw Error("fromSeconds is beyond the end of the preview.");
  samples=pcm.slice(offset,offset+n)
 }
 // Avoid clicks at preview-only cut points, leaving the seam itself intact.
 if(params.acrossLoop||offset>0||samples.length!==pcm.length||render.plan.enabled){
  const fade=Math.min(96,Math.floor(samples.length/4));
  for(let i=0;i<fade;i++){
   if(params.acrossLoop||offset>0||render.plan.enabled)samples[i]*=i/fade;
   if(params.acrossLoop||offset+n<pcm.length||render.plan.enabled)samples[samples.length-1-i]*=i/fade
  }
 }
 const wave=engine.encode(samples,sr,16,false,1);
 return {info:{fromSeconds:metrics.round(offset/sr,5),seconds:metrics.round(samples.length/sr,5),acrossLoop:!!params.acrossLoop,rate:sr,bits:16},
  block:{type:"audio",data:Buffer.from(wave).toString("base64"),mimeType:"audio/wav"}}
}
function preview(ws,args,audio){
 const compiled=compile(ws,args.recipe);
 const s=args.variation?variants(compiled.sound,args.variation,true).list.at(-1):compiled.sound;
 const audioData=engine.render(s);
 const info={name:s.name,loop:s.seam,layers:s.layers.map((l,i)=>({layer:i+1,preset:engine.id(l),title:engine.title(l),seed:l.seed,
  start:l.offset,seconds:metrics.round(l.duration,6),level:l.level,power:l.power,pitch:l.pitch,contact:l.source?.contact,
  mute:l.mute,recording:l.mix?l.recording:undefined,mix:l.mix})),effect:s.fx.preset,
  playable:engine.playable(audioData.pcm),analysis:metrics.describe(audioData,s)};
 if(!args.audio&&(args.fromSeconds!==undefined||args.seconds!==undefined||args.acrossLoop))throw Error("Set audio=true to request a listening excerpt.");
 if(args.audio){
  const sample=audition(audioData,args);
  audio.push(sample.block);info.audition=sample.info
 }
 return info
}
function uniqueStem(name,used){
 const base=engine.series.prefix(name);
 let stem=base;
 for(let i=2;used.has(stem.toLowerCase());i++)stem=base+" ("+i+")";
 used.add(stem.toLowerCase());return stem
}
async function save(ws,args,series,job){
 const {items,data,title,options}=exportsFor(ws,args,series);
 const used=new Set(),pending=[];
 const rate=args.rate??24000,bits=args.bits??16;
 for(const [index,s] of items.entries()){
  await pause();checkpoint(job);
  const rendered=engine.render(s,rate,bits);
  if(!engine.playable(rendered.pcm))throw Error("Silent mix in "+s.name+". Check mute, level, gain and gesture. Nothing saved.");
  const name=(series?s.name:uniqueStem(s.name,used))+".wav";
  pending.push({name,bytes:rendered.wave,sound:s.name,analysis:metrics.describe(rendered,s),loop:s.seam});
  job.progress?.(index+1,items.length,"Rendered "+s.name)
 }
 await pause();checkpoint(job);
 const base=engine.series.prefix(title),dir=ws.reserve(base);
 const files=[];
 let project,manifest;
 try{
  project=dir.write(base+".forge",JSON.stringify(data)+"\n");
  for(const p of pending){
   const file=dir.write(p.name,p.bytes);
   files.push({file,sound:p.sound,bytes:p.bytes.byteLength,loop:p.loop,analysis:p.analysis})
  }
  manifest=dir.write("manifest.json",JSON.stringify({application:"MonsterForge Studio",version,
   tool:series?"mf_series":"mf_export",arguments:args,project,series:options,rate,bits,channels:1,files},null,2)+"\n")
 }catch(err){
  throw Error("Incomplete export in "+dir.directory+" ("+files.length+" WAV written). Existing files were not replaced. "+err.message)
 }
 const output={workspace:ws.root,directory:dir.directory,project,manifest,count:files.length,rate,bits,channels:1,series:options,
  files:files.map(({file,sound,analysis:a,loop})=>({file,sound,seconds:a.seconds,peakDbFS:a.peakDbFS,rmsDbFS:a.rmsDbFS,loop})),
  nextStep:"Paths are relative to workspace. Inspect the new .forge or open it in MonsterForge Studio. manifest.json contains the exact request and full per-file measurements."};
 if(files.length===1)output.analysis=files[0].analysis;
 return output
}
async function run(name,args={},job={}){
 const tool=tools.find(t=>t.name===name);
 if(!tool)throw Error("Unknown tool. Call tools/list.");
 validate(args,tool.inputSchema);
 const ws=workspace(job.workspace);
 let result;const audio=[];
 checkpoint(job);
 try{
  switch(name){
   case "mf_help":result={version,workspace:ws.root,...pages[args.topic||"overview"]};break;
   case "mf_catalog":result=catalog(args);break;
   case "mf_describe":result=describe(args);break;
   case "mf_projects":result=ws.list(args);break;
   case "mf_inspect":result=inspect(ws,args);break;
   case "mf_preview":result=preview(ws,args,audio);break;
   case "mf_compare":{
    const params={audio:args.audio,seconds:args.seconds};
    const a=preview(ws,{...params,recipe:args.a},audio);
    await pause();checkpoint(job);
    const b=preview(ws,{...params,recipe:args.b},audio);
    result={a,b,bMinusA:metrics.differences(a.analysis,b.analysis),audioOrder:args.audio?["a","b"]:undefined};
    break
   }
   case "mf_series":case "mf_export":result=await save(ws,args,name==="mf_series",job);break;
  }
  return {result,audio}
 }finally{engine.clear()}
}
module.exports={run,tools,version};
