"use strict";
// Cross-check the in-editor result against real compile, project and export
// paths. Make a sample read fatal even if a recording was packaged.
const assert=require("node:assert/strict"),path=require("node:path"),fs=require("node:fs"),vm=require("node:vm");
const agent=path.resolve(__dirname,"../desktop-preview/agent");
const {compile}=require(path.join(agent,"recipe.cjs"));
const engine=require(path.join(agent,"engine.cjs"));
const source=fs.readFileSync(path.join(agent,"engine.cjs"),"utf8");
const ctx=vm.createContext({module:{exports:{}},structuredClone,atob,btoa,setTimeout,console});
vm.runInContext(source,ctx);
vm.runInContext('sample=()=>{throw Error("Recording accessed")}',ctx);
const isolated=ctx.module.exports;
async function test(){
 const {analyze,decode}=engine.reference;
 const pcm=decode(fs.readFileSync(path.resolve(__dirname,"../wildlife/grizzly.wav")));
 const profile=analyze(pcm.slice(0,14400));
 const progress=[];
 const config={family:"creature",preset:"voice-30",seed:339,budget:14};
 const a=await isolated.fit(profile,config,{progress:n=>progress.push(n)});
 assert.equal(progress.length,14);
 assert.equal(a.recipe.layers[0].preset,config.preset);
 assert.equal(a.family,"creature");
 assert.ok(a.improvements>0);
 assert.equal(a.trace.length,a.improvements+1);
 assert.ok(a.trace.every((row,i)=>!i||row.distance<a.trace[i-1].distance));
 assert.equal(a.trace.at(-1).distance,a.comparison.distance);
 assert.ok(a.comparison.distance<a.firstDistance);
 assert.ok(a.recipe.layers.every(l=>l.params.mix===0&&!l.recording));
 assert.ok(!a.recipe.project);
 const expected=Buffer.from(isolated.render(a.sound).wave);
 const recipe=JSON.parse(JSON.stringify(a.recipe));
 const restored=compile(null,recipe).sound;
 const packed=engine.pack([restored],"С нуля");
 assert.deepEqual(packed.recordings,{});
 const actual=engine.render(engine.load(packed).sounds[0]);
 assert.deepEqual(Buffer.from(actual.wave),expected);
 assert.equal(JSON.stringify(a.profile),JSON.stringify(analyze(actual.pcm)));
 const shorter=await engine.fit(profile,{...config,budget:6});
 assert.ok(shorter.comparison.distance>=a.comparison.distance);
 const replay=await engine.fit(profile,config);
 assert.deepEqual(recipe,replay.recipe);
 const forced=structuredClone(a.sound);forced.layers[0].mix=1;
 assert.throws(()=>isolated.render(forced),/Recording accessed/);
 await assert.rejects(engine.fit(profile,{family:"movement",preset:"voice-0"}),/disagree/);
 await assert.rejects(engine.fit(profile,{budget:100}),/budget/);
 let current=0;
 await assert.rejects(engine.fit(profile,{},{
  progress:n=>{current=n},cancelled:()=>current===2
 }),/отмен/);
 assert.equal(current,2);
 const stepProfile=analyze(pcm.slice(0,12500));
 for(const preset of ["move-metal","move-wood","move-sand"]){
  const step=await engine.fit(stepProfile,{preset,budget:12});
  assert.equal(step.recipe.layers[0].params.mode,"step");
  assert.ok(step.recipe.layers[0].path.every(point=>point[1]>.22));
  assert.ok(preset==="move-metal"||!step.recipe.layers.some(l=>l.preset==="mat-plate"))
 }
 console.log("Reference fitting, no sample access, editable recipe, replay, cancellation OK")
}
test().catch(err=>{console.error(err);process.exitCode=1});
