"use strict";
const path=require("node:path"),fs=require("node:fs");
const engine=require("./engine.cjs");
const {catalog,describe,presets}=require("./catalog.cjs");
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
 // A full one-shot already has a 24 kHz/16-bit encoding. Reuse its exact
 // peak-ceiling rounding instead of introducing a one-bit difference.
 const wave=render.wave&&!render.plan.enabled&&samples.length===pcm.length?render.wave:engine.encode(samples,sr,16,false,1);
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
function referenceSpan(ws,args){
 const sr=24000;
 const input=engine.reference.decode(ws.wav(args.file));
 const start=Math.round((args.fromSeconds??0)*sr);
 if(start>=input.length)throw Error("fromSeconds must precede the end of the WAV ("+metrics.round(input.length/sr,5)+" s).");
 const end=args.seconds===undefined?input.length:Math.min(input.length,start+Math.round(args.seconds*sr));
 if(end-start>30*sr)throw Error("Select at most 30 s of the WAV with fromSeconds and seconds. Use one event of up to 6 s for mf_match.");
 return {pcm:input.subarray(start,end),span:{fromSeconds:metrics.round(start/sr,5),seconds:metrics.round((end-start)/sr,5),totalSeconds:metrics.round(input.length/sr,5)}}
}
async function referenceRequest(ws,args,audio,job,match){
 const {file,family="auto",preset,seed,budget=12}=args;
 if(preset){
  if(!presets.has(preset))throw Error("Unknown preset. Choose a preset id from mf_catalog.");
  if(family!=="auto"&&presets.get(preset).family!==family)throw Error("Preset does not belong to the requested family. Check mf_describe.");
 }
 const {pcm,span}=referenceSpan(ws,args);
 const reference=engine.reference.analyze(pcm);
 const result={file,span,reference};
 function attach(key,render,profile){
  // Keep the measured interval intact. For long clips, audition near the first event.
  const fromSeconds=Math.max(0,Math.min(render.pcm.length/24000-6,profile.onsetMs/1000-.08));
  const sample=audition(render,{fromSeconds});
  audio.push(sample.block);
  (result.audioOrder??=[]).push(key);
  (result.auditions??={})[key]=sample.info
 }
 if(args.audio&&!match)attach("reference",{pcm,plan:{enabled:false}},reference);
 let recipe=args.recipe;
 if(match){
  await pause();checkpoint(job);
  // Only a compact feature profile crosses the synthesis boundary.
  const fit=await engine.fit(reference,{family,preset,seed,budget},job);
  await pause();checkpoint(job);
  // Validate exactly the JSON a client can pass back to preview or export.
  recipe=JSON.parse(JSON.stringify(fit.recipe));
  const schema=tools.find(t=>t.name==="mf_preview").inputSchema.properties.recipe;
  validate(recipe,schema,"recipe");
  if(recipe.project)throw Error("Reference matching requires a standalone recipe.");
  const {trials,firstDistance,improvements,trace,notes}=fit;
  Object.assign(result,{recipe,seed:fit.seed,family:fit.family,trials,firstDistance,improvements,trace,notes})
 }
 if(recipe){
  const {sound}=compile(ws,recipe);
  if(match){
   if(sound.layers.some(l=>l.mix!==0))throw Error("The generated recipe must be purely procedural.");
   if(preset&&engine.id(sound.layers[0])!==preset)throw Error("Generated recipe does not match the requested preset.");
   if(family!=="auto"&&engine.metadata(sound.layers[0]).family!==family)throw Error("Generated recipe does not match the requested family.");
  }
  const render=engine.render(sound);
  result.candidate=engine.reference.analyze(render.pcm);
  result.comparison=engine.reference.compare(reference,result.candidate);
  if(args.audio)attach("candidate",render,result.candidate);
  result.nextStep="Use comparison.hints to revise the recipe. Repeat mf_reference with the same file and span plus recipe to check changes. Lower distance means closer measured features. Audition before mf_export."
 }else{
  result.nextStep="Use mf_match on this selection for a procedural recipe. Specify a family or preset if you know the source. Add recipe to mf_reference for feedback."
 }
 return result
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
   case "mf_reference":case "mf_match":result=await referenceRequest(ws,args,audio,job,name==="mf_match");break;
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
