"use strict";
// node character-test.cjs
// node character-test.cjs --listen 10     base64 WAV on stdout, no files
const {readFileSync} = require("node:fs");
const {join} = require("node:path");
const {createContext,runInContext,runInNewContext} = require("node:vm");
const assert = require("node:assert/strict");
const read = file=>readFileSync(join(__dirname,file),"utf8");
const lib = {};
const ctx = createContext({window:{addEventListener(){}},structuredClone,TextEncoder,atob,btoa,
  Math,Number,Float32Array,Float64Array,Int16Array,Uint8Array,LIB:lib});
const evaluate = src=>runInContext(src,ctx);
for(const name of ["../desktop-dsp/dsp.js","../desktop-dsp/live.js","../desktop-dsp/color.js",
  "../desktop-dsp/seam.js","../desktop-dsp/master.js","state.js","cycle-model.js",
  "editor.js","files.js","sounds.js","creature.js","character.js"]) {
  runInContext(read(name),ctx,{filename:name});
}
for(const id of evaluate("fieldIds")) {
  const b = readFileSync(join(__dirname,"../wildlife",id+".wav"));
  const at = b.indexOf("data");
  assert.ok(at>=0);
  lib[id] = b.subarray(at+8,at+8+b.readUInt32LE(at+4)).toString("base64");
}
const {emotions,emote,vary} = ctx.Character;
const layer = (id,extra={})=>({...ctx.fresh(id),...extra});
const sound = (layers,settings={})=>({
  name:"Проба",seam:false,seamAuto:true,seamMs:320,selected:0,layers,
  fx:ctx.MasterFX.fresh(),...settings
});
const plain = x=>JSON.parse(JSON.stringify(x));
const same = (x,y)=>assert.deepEqual(plain(x),plain(y));
const motionKeys = ["offset","duration","fi","fo","bi","bo"];
const levels = ["level","mute","mix","recording","preset","donor","morph","action","mechanism","live","origin","seed"];
const values = (obj,keys)=>keys.map(k=>obj[k]);
const rms = x=>Math.sqrt(x.reduce((e,s)=>e+s*s,0)/x.length);
const peak = x=>x.reduce((p,s)=>Math.max(p,Math.abs(s)),0);
const SR=24000;
const custom="user_140";
const assets = {[custom]:{name:"Тестовая запись",data:lib.grizzly.slice(0,12800)}};
ctx.assets=assets;
evaluate("takes.set('user_140',assets.user_140)");
let projects=0,renders=0,highest=0;
function roundTrip(s) {
  const recordings=s.layers.some(l=>l.recording===custom)?assets:{};
  const data = plain({format:"MonsterForge Studio",version:7,project:{title:"Пример",selectedSound:0,sounds:[s]},recordings});
  const [doc] = ctx.checkProject(data);
  const result = ctx.soundData(doc);
  same(result,s);
  projects++;
  return result;
}
function render(s) {
  const y=ctx.mix(s.layers,s.seam,s);
  const expected=ctx.loopPlan(s.layers,s.seam,s).frames+ctx.MasterFX.tailFrames(s.fx,s.seam);
  assert.equal(y.length,expected);
  const pk=peak(y);
  assert.ok(pk<=.978 && rms(y)>1e-6,"silent, invalid or clipped "+s.name+" "+pk);
  highest=Math.max(highest,pk);renders++;
  return y;
}
function verify(source,take,retime=false) {
  assert.notEqual(source,take);
  assert.notEqual(source.layers,take.layers);
  assert.notEqual(source.fx,take.fx);
  same({...source,layers:[]},{...take,layers:[]});
  assert.equal(source.layers.length,take.layers.length);
  for(let i=0;i<source.layers.length;i++) {
    const a=source.layers[i],b=take.layers[i];
    same(Object.keys(a).sort(),Object.keys(b).sort());
    same(values(a,levels),values(b,levels));
    if(!retime || source.seam)same(values(a,motionKeys),values(b,motionKeys));
    same(a.path.map(v=>v[0]),b.path.map(v=>v[0]));
    assert.notEqual(a.path,b.path);
    assert.notEqual(a.origin,b.origin);
    assert.ok(b.fi+b.fo<=b.duration+1e-8);
  }
  return roundTrip(take);
}
function audition(id,variants) {
  const c=sound([layer(id,{duration:1.07,roughness:19,air:12})]);
  const clips=[c,...(variants?Array.from({length:6},(_,index)=>vary(c,{seed:231,index,depth:68})):
    emotions.map(e=>emote(c,e.id,85)))].map(render);
  const gap = 4320;
  const output = new Float32Array(clips.reduce((n,x)=>n+x.length+gap,-gap));
  let at=0;
  for(const x of clips) {
    output.set(x,at);
    at+=x.length+gap;
  }
  process.stdout.write(Buffer.from(ctx.wav(output)).toString("base64"));
}
function test() {
  assert.ok(emotions.length>=6&&emotions.length<=8);
  assert.equal(new Set(emotions.map(e=>e.id)).size,emotions.length);
  for(const e of emotions)assert.ok(e.name && e.hint);
  const standalone={};
  runInNewContext(read("character.js"),standalone);
  const source=sound([layer(0),layer(46,{live:false,offset:.12,duration:1.1,mix:37,fi:.19,fo:.3})]);
  const frozen=plain(source);
  const none={tone:false,gesture:false,timing:false};
  same(vary(source,none),source);
  same(vary(source,{depth:0}),source);
  same(emote(source,"anger",0),source);
  same(emote(source,"missing"),source);
  const independent=emote(source,"pain");
  independent.fx.eq[0]=6;
  independent.layers[0].origin.bend[1]=7;
  independent.layers[0].path[0][1]=.9;
  same(source,frozen);
  const opts={seed:83122,index:19,depth:89};
  const all=vary(source,opts);
  const toneOnly=vary(source,{...opts,...none,tone:true});
  const gestOnly=vary(source,{...opts,...none,gesture:true});
  const timeOnly=vary(source,{...opts,...none,timing:true});
  for(const c of [all,toneOnly,gestOnly,timeOnly]) {
    verify(source,c,c===all||c===timeOnly);
    render(c);
  }
  for(let i=0;i<source.layers.length;i++) {
    const l=source.layers[i],t=toneOnly.layers[i],g=gestOnly.layers[i],a=all.layers[i];
    const gestureKeys=["path","cycleEdits","drawn","amp","bend"];
    const timbreKeys=Object.keys(ctx.tone(l)).filter(k=>!gestureKeys.includes(k));
    same(values(l,gestureKeys),values(t,gestureKeys));
    same(values(l,timbreKeys),values(g,timbreKeys));
    same(values(t,timbreKeys),values(a,timbreKeys));
    same(values(g,gestureKeys),values(a,gestureKeys));
    same(values(a,motionKeys),values(timeOnly.layers[i],motionKeys));
    same(ctx.tone(l),ctx.tone(timeOnly.layers[i]));
    same(ctx.tone(a),a.basis);
    same(ctx.tone(g),g.basis);
  }
  const factor=all.layers[0].duration/source.layers[0].duration;
  for(const key of ["duration","offset","fi","fo"]) {
    assert.ok(Math.abs(all.layers[1][key]-factor*source.layers[1][key])<2/SR);
  }
  same(source,frozen);
  const long=Array.from({length:320},(_,i)=>[i/319,i%5===0?0:.45+i/900,.5]);
  const complex=sound(Array.from({length:8},(_,i)=>layer(i*6,{
    offset:i===7?12:i*.153, duration:i===0?6:i===1?.2:1,fi:.06,fo:i===1?.14:.18,
    level:i===7?0:97,live:i%3!==1,drawn:true,path:long,
    mute:i===3,mix:i===2?100:23,recording:i===2?custom:"breath",
    bend:[-12,9,10,11,0,12,12,10,9],amp:[0,80,40,130,150,129,15,0,0]
  })),{selected:5,fx:{...ctx.MasterFX.fresh(),preset:"cave",amount:38,gain:-3,eq:[1,0,2,0,-1,-2,-2,-3]}});
  const edgeCases=[complex,sound([layer(2,{duration:.2,offset:12,fi:.11,fo:.09})]),
    sound([layer(44,{duration:6,live:false,fi:1.8,fo:4.2,mix:100,recording:custom})])];
  for(const s of edgeCases) {
    for(let i=0;i<20;i++)verify(s,vary(s,{seed:999999,index:i,depth:100}),true);
    for(const {id} of emotions)verify(s,emote(s,id));
  }
  render(emote(complex,"pain",70));
  for(const cycleShape of ["hum","breath","pulse"]) {
    for(const edited of [true,false]){
      const path=ctx.shapePoints(cycleShape);
      if(edited)path[2][1]=.78;
      const layerData=layer(14,{cycleShape,cycleEdits:edited?{[cycleShape]:path}:{},duration:.73});
      const base=sound([layerData],{seam:true});
      same(vary(base,{...none,timing:true}),base);
      const active=emote(base,"alarm");
      same(active,standalone.Character.emote(base,"alarm"));
      same(active.layers[0].path,layerData.path);
      const next=active.layers[0].cycleEdits[cycleShape];
      assert.notDeepEqual(plain(next),plain(path));
      same(next.map(v=>v[0]),path.map(v=>v[0]));
      same(next[0].slice(1),next.at(-1).slice(1));
      const checked=verify(base,active);
      assert.equal(render(checked).length,Math.round(.73*SR));
    }
  }
  for(let preset=0;preset<48;preset++){
    const base=sound([layer(preset,{duration:.32,live:preset%3!==0,mix:preset%5===2?100:0})],
      {seam:preset%4===0});
    for(const e of emotions)verify(base,emote(base,e.id));
    const rendered=new Set();
    for(let i=0;i<20;i++) {
      const opts={index:i,seed:449,depth:62};
      const y=vary(base,opts);
      same(y,vary(base,opts));
      verify(base,y,true);
      rendered.add(JSON.stringify(y));
      if(i===0)render(y);
    }
    assert.equal(rendered.size,20);
    render(emote(base,emotions[preset%emotions.length].id));
  }
  const dragon = ctx.dragonExample();
  for(const s of dragon.project.sounds){
    const example={...s,fx:ctx.MasterFX.fresh()};
    const take=vary(example,{seed:5,index:18,depth:100});
    const check=verify(example,take,true);
    const pcm=render(check);
    evaluate("dspCache.clear()");
    assert.equal(Buffer.compare(ctx.wav(pcm),ctx.wav(render(take))),0);
  }
  const template=sound([layer(10,{duration:.87})]);
  for(const list of [emotions.map(e=>emote(template,e.id)),Array.from({length:20},(_,index)=>vary(template,{seed:5,index,depth:42,timing:false}))]){
    const waves=list.map(s=>Buffer.from(ctx.wav(render(s))).toString("base64"));
    assert.equal(new Set(waves).size,list.length);
  }
  console.log("PASS",{projects,renders,highest});
}
if(process.argv[2]==="--listen")audition(Number(process.argv[3]||10),process.argv[4]==="variants");
else test();
