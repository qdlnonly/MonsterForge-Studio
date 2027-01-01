"use strict";
const assert=require("node:assert/strict");
const {ctx,project,load,sound,evaluate,scenes,ForgeSources:F}=require("./source-harness.cjs");
const Series=evaluate("ForgeSeries");
const stamp=JSON.stringify;
const stone=sound(ctx.sourceLayer("move-stone"));
const base=stone.layers[0],before=stamp(stone);
const opts={...Series.settings(stone),seed:123456};
const list=Series.generate(stone,opts);
assert.equal(list.length,30);
assert.equal(list[0].name,"step_stone_01");
assert.equal(list.at(-1).name,"step_stone_30");
assert.equal(stamp(list),stamp(Series.generate(stone,opts)));
const seedChanges=Series.generate(stone,{...opts,seed:123457});
assert.notEqual(seedChanges[0].layers[0].seed,list[0].layers[0].seed);
assert.equal(stamp(stone),before);
const again=load(project("Шаги",list)),bytes=new Set(),seeds=new Set();
for(const [i,s] of list.entries()){
 const l=s.layers[0],ratio=2**((l.pitch-base.pitch)/12);
 assert(l.duration>=.92*base.duration&&l.duration<=1.08*base.duration);
 assert(l.power>=.85*base.power&&l.power<=1.15*base.power);
 assert(ratio>=.95&&ratio<=1.05);
 assert(Math.abs(l.source.contact-base.source.contact)<=30);
 assert.equal(l.source.shoe,base.source.shoe);
 assert.equal(l.source.surface,base.source.surface);
 const a=Buffer.from(ctx.soundBytes(s,0));
 evaluate("dspCache.clear()");
 assert(a.equals(Buffer.from(ctx.soundBytes(again[i],0))));
 bytes.add(a.subarray(44,1500).toString("base64"));
 seeds.add(l.seed)
}
assert.equal(bytes.size,30);
assert.equal(seeds.size,30);
for(const k of Object.keys(opts.ranges)){
 const locked=Series.generate(stone,{...opts,ranges:{...opts.ranges,[k]:0}});
 for(const [i,s] of locked.entries()){
  const l=s.layers[0];
  assert.equal(ctx.layerField(l,k),ctx.layerField(base,k));
  for(const other of Object.keys(opts.ranges))if(other!==k){
   assert.equal(ctx.layerField(l,other),ctx.layerField(list[i].layers[0],other))
  }
 }
}
assert.equal(stamp(Series.generate(stone,{...opts,count:5})),stamp(list.slice(0,5)));
assert.equal(Series.generate(stone,{...opts,ranges:{}}).length,0);
assert.throws(()=>Series.generate(stone,{...opts,count:65}));
assert.throws(()=>Series.generate(stone,{...opts,seed:0}));
assert.throws(()=>Series.generate(stone,{...opts,ranges:{pitch:98}}));
assert.throws(()=>Series.generate(stone,{...opts,ranges:{surprise:10}}));
assert.equal(Series.prefix("  CON.test./.."),"_CON.test.-");
assert(!Series.prefix("🚪".repeat(100)).endsWith("\ud83d"));
assert.equal(Series.projectNames(list,[list[2]])[2].name,"step_stone_03 (2)");
console.log("PASS 30 distinct WAVs, PCM roundtrip, individual locks, prefix and deterministic generation");
const all=[...F.bank.keys(),...Array.from({length:48},(_,i)=>"voice-"+i)];
for(const id of all){
 const s=sound(ctx.sourceLayer(id)),l=s.layers[0],key=stamp(s);
 const dials=Series.controls(s);
 assert(dials.every(d=>d.name&&d.hint&&d.max>0),id+" exposed ranges");
 const ranges=Object.fromEntries(dials.map(d=>[d.key,d.max]));
 const settings={...Series.settings(s),count:4,seed:134864,ranges};
 const variants=Series.generate(s,settings);
 assert.equal(stamp(s),key);
 for(const v of variants)assert(v.layers[0].duration>=ctx.layerMinimum(l));
 try{project("Все регуляторы",variants)}catch(err){console.error(id);throw err}
}
for(const scene of scenes){
 const s=ctx.sceneSound(scene);
 for(const target of [-1,0]){
  const params={...Series.settings(s,target),seed:789,count:3};
  const items=Series.generate(s,params);
  if(s.seam){
   assert(!Series.controls(s,target).some(d=>d.key==="duration"));
   assert.throws(()=>Series.generate(s,{...params,ranges:{duration:8}}));
   for(const v of items)for(const [i,l] of v.layers.entries()){
    assert.equal(l.offset,s.layers[i].offset);
    assert.equal(l.duration,s.layers[i].duration);
    assert(v.seam)
   }
  }
  for(const v of items){
   if(target!==-1)assert.equal(stamp(s.layers.slice(1)),stamp(v.layers.slice(1)));
   assert.equal(stamp(s.fx),stamp(v.fx))
  }
  project("Слои",items)
 }
}
console.log("PASS",all.length,"presets with maximum ranges and",scenes.length,"scenes, selected layer, linked dials and loop safety");
