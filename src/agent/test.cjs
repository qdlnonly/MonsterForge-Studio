"use strict";
// Development-only test suite. Run after building the editor. Test files are
// kept in a dedicated per-run directory supplied by the packaging test.
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const generated="../desktop-preview/agent/";
const {run,tools}=require(generated+"runtime.cjs");
const engine=require(generated+"engine.cjs");
const {pages}=require(generated+"guidance.cjs");
const {createSession}=require(generated+"mcp.cjs");
const {describe}=require(generated+"analysis.cjs");
const {ctx,project,sound}=require("../desktop-ui/source-harness.cjs");
const work=fs.mkdtempSync(path.resolve(process.argv[2]||os.tmpdir(),"mf-agent-"));
const call=async(name,args={})=>run("mf_"+name,args,{workspace:work});
const read=file=>fs.readFileSync(path.join(work,file));
const json=file=>JSON.parse(read(file));
const saved=(file,obj)=>fs.writeFileSync(path.join(work,file),JSON.stringify(obj),{flag:"wx"});
async function core(){
 const eg=pages.examples;
 const {result:catalog}=await call("catalog");
 assert.equal(catalog.total,264);
 assert.equal((await call("catalog",{kind:"families"})).result.total,10);
 assert((await call("catalog",{query:"footsteps stone"})).result.items.some(x=>x.id==="move-stone"));
 assert((await call("catalog",{query:"дракон"})).result.items.length);
 for(const id of engine.catalog){
  const {result:m}=await call("describe",{preset:id});
  assert.equal(m.preset,id);
  assert(m.hint&&m.axes.length===2&&m.controls.duration.max===6);
  for(const [k,d] of Object.entries(m.controls)){
   assert.notEqual(d.default,undefined,id+"/"+k+" default");
   if(d.choices)assert(Object.hasOwn(d.choices,d.default),id+"/"+k);
   else assert(d.default>=d.min&&d.default<=d.max&&d.hint,id+"/"+k+" bounds");
  }
 }
 const {result:all}=await call("catalog",{kind:"scenes",limit:64});
 assert.equal(all.items.length,30);
 for(const s of all.items)assert.equal((await call("describe",{scene:s.id})).result.layers.length,s.layers.length);
 const {result:short,audio}=await call("preview",eg.one);
 assert.equal(short.analysis.seconds,.09);
 assert.equal(Buffer.from(audio[0].data,"base64").length,44+2160*2);
 assert.equal(fs.readdirSync(work).length,0,"preview must not write");
 const {result:loop,audio:audition}=await call("preview",eg.loop);
 assert(loop.analysis.loop&&loop.audition.acrossLoop);
 assert.equal(Buffer.from(audition[0].data,"base64").length,44+72000*2);
 const {result:cmp,audio:pair}=await call("compare",eg.compare);
 assert.equal(pair.length,2);
 assert.notEqual(pair[0].data,pair[1].data);
 assert.equal(cmp.bMinusA.seconds,0);
 const {result:equal}=await call("compare",{a:{preset:"move-stone"},b:{preset:"move-stone"}});
 assert.deepEqual(equal.a.analysis,equal.b.analysis);
 assert.equal(equal.bMinusA.energyCentroidHz,0);
 const sine=Float32Array.from({length:24000},(_,i)=>.3*Math.sin(2*Math.PI*750*i/24000));
 const analysis=input=>describe({pcm:input,stats:{appliedDb:0},plan:{enabled:true,sec:1,ms:100,continuous:1}},{layers:[]});
 const measured=analysis(sine);
 assert.equal(measured.spectrum.strongestBandHz,750);
 assert(Math.abs(measured.spectrum.energyCentroidHz-750)<2);
 assert(Math.abs(measured.peakDbFS+10.46)<.02);
 assert(Math.abs(measured.rmsDbFS+13.47)<.02);
 assert(!measured.loop.review);
 sine[0]=.95;assert(analysis(sine).loop.review);
 const {result:silent}=await call("preview",{recipe:{preset:"ui-click",params:{level:0}}});
 assert.equal(silent.playable,false);assert.equal(silent.analysis.peakDbFS,null);
 console.log("PASS all 264 control schemas and 30 scenes, calibrated peak/RMS, spectral estimates, silence, loop and A/B previews");
 const {result:batch}=await call("series",eg.series);
 assert.equal(batch.count,30);assert.equal(batch.files.at(-1).file,"step_stone/step_stone_30.wav");
 const {audio:row}=await call("preview",eg.variation);
 const data=read(batch.files[2].file);
 assert(data.equals(Buffer.from(row[0].data,"base64")),"variation #3 must match exported WAV");
 const loaded=ctx.projectSounds(ctx.checkProject(json(batch.project))[0]);
 assert.equal(loaded.length,30);
 for(const [i,s] of loaded.entries())assert(read(batch.files[i].file).equals(Buffer.from(ctx.soundBytes(s,0))));
 const {result:set}=await call("export",eg.set);
 assert.equal(set.count,2);assert.equal(set.bits,24);assert.equal(set.rate,48000);
 const first=read(set.project),{result:revised}=await call("export",eg.revisit);
 assert.notEqual(set.directory,revised.directory);assert(read(set.project).equals(first));
 assert(read(revised.files[0].file).equals(read(set.files[0].file)));
 assert(!read(revised.files[1].file).equals(read(set.files[1].file)));
 assert.equal((await call("inspect",{project:revised.project})).result.selected.layers[0].params.pitch,-2);
 const {result:mixed}=await call("export",eg.layers);
 const {result:gestured}=await call("export",eg.gesture);
 const {result:cycled}=await call("export",{recipe:eg.loop.recipe,rate:48000,bits:24});
 const {result:emotion}=await call("export",{recipe:{preset:"voice-10",emotion:"anger",strength:57}});
 const bundle=JSON.parse(fs.readFileSync(path.resolve(__dirname,"../../AgentExamples/first-sounds.json"),"utf8"));
 const {result:game}=await call("export",bundle);
 assert.equal(game.count,5);
 assert.equal(game.files.at(-1).loop,true);
 const demo=ctx.projectSounds(ctx.checkProject(json(game.project))[0]);
 for(const [i,s] of demo.entries())assert(read(game.files[i].file).equals(Buffer.from(ctx.soundBytes(s,3))));
 for(const item of [mixed,gestured,cycled,emotion]){
  const stored=json(item.project);
  const loaded=ctx.projectSounds(ctx.checkProject(stored)[0])[0];
  const wave=read(item.files[0].file);
  assert(wave.equals(Buffer.from(ctx.soundBytes(loaded,item.rate===48000?3:0))),"Agent != editor: "+item.project);
  assert.equal(json(item.manifest).project,item.project)
 }
 // Custom recording and legacy projects made by the regular editor.
 const l=ctx.sourceLayer("voice-2");l.mix=62;
 const legacy=project("Запись",[sound(l)]);
 const imported=structuredClone(legacy);
 imported.project.sounds[0].layers[0].recording="user_456";
 imported.recordings.user_456={name:"Проба",data:ctx.LIB.bison.slice(0,32000)};
 saved("вход.forge",imported);
 const {result:res}=await call("export",{recipe:{project:"вход.forge",edit:[{layer:1,params:{pitch:-3}}]}});
 assert.deepEqual(json(res.project).recordings,imported.recordings);
 assert((await call("projects")).result.projects.includes(res.project));
 assert.equal((await call("inspect",{project:res.project})).result.recordings.length,1);
 const {result:long}=await call("series",{recipe:{preset:"ui-hover"},count:64,seed:857,prefix:"x".repeat(61)});
 assert(long.files.at(-1).file.endsWith("_64.wav"));
 console.log("PASS 30 distinct WAVs matching editor, 64 maximum, imported audio, Unicode, multi-sound edits, loop flags and 48/24");
}
async function references(){
 const file="Проба.WAV";
 const original=read("step_stone/step_stone_01.wav");
 fs.writeFileSync(path.join(work,file),original,{flag:"wx"});
 const listed=(await call("projects",{kind:"wav",limit:100})).result;
 assert(listed.total>=34);
 const tail=listed.next===null?[]:(await call("projects",{kind:"wav",offset:listed.next,limit:100})).result.files;
 assert([...listed.files,...tail].includes(file));
 assert((await call("projects")).result.projects.every(p=>p.endsWith(".forge")));
 const families=tools.find(t=>t.name==="mf_match").inputSchema.properties.family.enum;
 assert.deepEqual(new Set(families),new Set(["auto","creature",...engine.families.map(f=>f.id)]));
 const files=fs.readdirSync(work);
 const {result:analysis,audio:empty}=await call("reference",{file});
 assert.equal(empty.length,0);
 assert(!analysis.candidate&&!analysis.comparison&&!analysis.audioOrder);
 assert(analysis.reference.activeMs>0&&analysis.reference.bands.length===8);
 const args={file,family:"movement",preset:"move-stone",seed:72901,budget:4};
 const progress=[];
 const {result:fit,audio}=await run("mf_match",{...args,audio:true},{workspace:work,progress:n=>progress.push(n)});
 assert.equal(audio.length,1);
 assert.deepEqual(fit.audioOrder,["candidate"]);
 assert(progress.length>0&&progress.at(-1)<=args.budget);
 assert(fit.comparison.distance>=0&&fit.comparison.distance<=fit.firstDistance+.001);
 assert.equal(fit.family,args.family);assert.equal(fit.seed,args.seed);
 assert(fit.trials>0&&fit.trials<=args.budget);
 assert.deepEqual(analysis.reference,fit.reference);
 assert(!fit.recipe.project&&!fit.sound);
 const {result:repeat,audio:muted}=await call("match",args);
 assert.deepEqual(repeat.recipe,fit.recipe);
 assert.equal(muted.length,0);assert(!repeat.audioOrder);
 const recipe=JSON.parse(JSON.stringify(fit.recipe));
 const {result:check,audio:pair}=await call("reference",{file,recipe,audio:true});
 assert.deepEqual(check.candidate,fit.candidate);assert.deepEqual(check.comparison,fit.comparison);
 assert.deepEqual(check.audioOrder,["reference","candidate"]);
 assert.equal(pair.length,2);
 assert.equal(audio[0].data,pair[1].data);
 assert(original.equals(Buffer.from(pair[0].data,"base64")));
 const {result:clip}=await call("reference",{file,fromSeconds:.01,seconds:.07});
 assert.equal(clip.span.fromSeconds,.01);assert.equal(clip.span.seconds,.07);
 assert.equal(clip.reference.durationMs,70);
 const nested=(await call("reference",{file:"Кнопки/Нажатие.wav"})).result;
 assert(nested.reference.rmsDb<0);
 let stop=false;
 await assert.rejects(run("mf_match",args,{workspace:work,progress:()=>{stop=true},cancelled:()=>stop}));
 assert(stop);
 const {result:preview,audio:previewClip}=await call("preview",{recipe,audio:true});
 assert.equal(preview.layers[0].preset,args.preset);
 assert(preview.layers.every(l=>l.mix===0&&!l.recording));
 assert.equal(previewClip[0].data,audio[0].data);
 assert.deepEqual(fs.readdirSync(work),files);
 assert(read(file).equals(original));
 const {result:exported}=await call("export",{recipe,title:"По референсу"});
 assert.deepEqual(json(exported.project).recordings,{});
 assert(read(exported.files[0].file).equals(Buffer.from(audio[0].data,"base64")));
 assert(!read(exported.project).includes(Buffer.from(file)));
 fs.writeFileSync(path.join(work,"broken.wav"),"RIFF",{flag:"wx"});
 fs.writeFileSync(path.join(work,"silent.wav"),engine.encode(new Float32Array(2400)),{flag:"wx"});
 fs.writeFileSync(path.join(work,"long.wav"),engine.encode(new Float32Array(31*24000)),{flag:"wx"});
 for(const path of ["../read.wav","x/../y.wav","//folder/step.wav","C:\\other.wav","file.forge","AUX.WAV","file.wav:stream","broken.wav","silent.wav"]){
  await assert.rejects(call("reference",{file:path}))
 }
 await assert.rejects(call("match",{file:"long.wav"}),/30 s/);
 for(const params of [{fromSeconds:60},{seconds:31},{seconds:-1},{budget:1},{budget:41},{family:"movement",preset:"voice-0"},{preset:"unknown"},{seed:0},{recipe}]){
  await assert.rejects(call("match",{file,...params}))
 }
 assert(read(file).equals(original));
 console.log("PASS WAV workspace guard, selected intervals, deterministic matching, cancellation, procedural-only export, candidate and A/B parity")
}
async function invalid(){
 const snapshot=fs.readdirSync(work);
 for(const file of ["../read.forge","bad\\..\\x.forge","//folder/test.forge","C:\\other.forge","test.txt","aux.forge","file.forge:stream"]){
  await assert.rejects(call("inspect",{project:file}))
 }
 for(const r of [{},{preset:"bad"},{preset:"ui-click",params:{duration:.02}},{layers:[{preset:"voice-1",path:[[.2,0,0],[1,.4,.6]]}]},
  {scene:"fireball",edit:[{layer:8,params:{pitch:1}}]},{preset:"voice-0",params:{pitch:25}},
  {preset:"voice-0",params:{mix:110}},{preset:"mat-pipe",params:{surface:"snow"}},
  {preset:"move-stone",params:{shoe:"sword"}},{preset:"ui-click",params:{bad:42}},
  {preset:"ui-click",params:{level:0}},{preset:"ui-click",fx:{eq:[1]}},
  {preset:"ui-click",fx:{preset:"unknown"}},{preset:"ui-hover",params:{fi:.3}},
  {preset:"ui-hover",loop:false,seamMs:100},{preset:"move-stone",add:[{preset:"bad"}]},
  JSON.parse('{"preset":"ui-click","params":{"__proto__":8}}')]){
   await assert.rejects(call("export",{recipe:r}),undefined,JSON.stringify(r))
 }
 await assert.rejects(call("series",{recipe:{preset:"amb-room",loop:true},count:2,seed:1,ranges:{duration:50}}));
 await assert.rejects(call("series",{recipe:{preset:"amb-room"},count:65,seed:1}));
 await assert.rejects(run("mf_series",pages.examples.series,{workspace:work,cancelled:()=>true}));
 assert.deepEqual(fs.readdirSync(work),snapshot);
 console.log("PASS invalid recipes, path boundaries, accidental overwrites and cancellation")
}
async function protocol(){
 const out=[],session=createSession(work,m=>out.push(m));
 const rpc=(id,method,params={})=>session.receive(JSON.stringify({jsonrpc:"2.0",id,method,params}));
 const modern={_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}};
 rpc(1,"server/discover",modern);
 rpc(2,"tools/list",modern);
 rpc(3,"tools/list",{_meta:{"io.modelcontextprotocol/protocolVersion":"2099-12-31"}});
 rpc(4,"initialize",{protocolVersion:"2025-11-25",capabilities:{},clientInfo:{name:"test",version:"0"}});
 rpc(undefined,"notifications/initialized");
 rpc(5,"resources/list");rpc(6,"resources/read",{uri:"monsterforge://guide/analysis"});
 rpc(7,"prompts/get",{name:"design_sound",arguments:{brief:"short step"}});
 rpc(8,"tools/call",{name:"mf_preview",arguments:pages.examples.one});
 rpc(9,"tools/call",{name:"mf_preview",arguments:{recipe:{preset:"undefined"}}});
 rpc(10,"tools/call",{name:"mf_series",arguments:pages.examples.series});
 rpc(undefined,"notifications/cancelled",{requestId:10});
 rpc(11,"other");session.receive("{invalid");
 rpc(12,"tools/call",{name:"mf_reference",arguments:{file:"Проба.WAV"}});
 rpc(13,"tools/call",{name:"mf_match",arguments:{file:"Проба.WAV",budget:4},_meta:{progressToken:42}});
 rpc(14,"prompts/get",{name:"match_sound",arguments:{file:"Проба.WAV"}});
 await session.finish();
 const get=id=>out.find(r=>r.id===id);
 assert(get(1).result.supportedVersions.includes("2026-07-28"));assert.equal(get(2).result.resultType,"complete");
 for(const id of [1,2]){assert.equal(get(id).result.cacheScope,"private");assert(get(id).result.ttlMs>=0)}
 assert.equal(get(3).error.code,-32022);assert.equal(get(4).result.protocolVersion,"2025-11-25");
 assert(get(5).result.resources.length>=5);assert(get(6).result.contents[0].text.includes("RMS"));
 assert(get(7).result.messages[0].content.text.includes("short step"));
 assert.equal(get(8).result.content[1].type,"audio");assert(get(8).result.structuredContent.playable);
 assert.equal(get(9).result.isError,true);assert(!get(10));assert.equal(get(11).error.code,-32601);
 assert.equal(get(null).error.code,-32700);
 assert.equal(get(12).result.content.length,1);assert(get(12).result.structuredContent.reference);
 assert(get(13).result.structuredContent.recipe);
 assert(out.some(v=>v.method==="notifications/progress"&&v.params.progressToken===42));
 assert(get(14).result.messages[0].content.text.includes("mf_match"));
 console.log("PASS legacy and 2026 MCP, resources, prompts, audio, cancellation and errors")
}
(async()=>{await core();await references();await invalid();await protocol()})().catch(err=>{console.error(err);process.exitCode=1});
