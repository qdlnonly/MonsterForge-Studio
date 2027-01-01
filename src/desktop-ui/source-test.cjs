"use strict";
// node src/desktop-ui/source-test.cjs [family]
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const {ctx,evaluate,scenes,sound,project,load,rms,ForgeSources:F}=require("./source-harness.cjs");
const {sourceLayer,sceneSound,soundMix,soundBytes,copyInto,replaceSource,layerField,setLayerField}=ctx;
const identical=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
const rate=24000;
const filter=process.argv[2];
const groups=Array.from(F.groups.values()).filter(g=>!filter||g.id===filter);
assert.ok(groups.length);
if(F.bank.has("sci-fly")){
  // A pass across the field should be loudest at the closest point and
  // shift down in pitch as the craft moves away. Isolate the moving tone.
  const aircraft=sourceLayer("sci-fly");
  Object.assign(aircraft,{duration:2,path:[[0,.87,0],[1,.87,1]],roughness:0});
  Object.assign(aircraft.source,{airfx:0,depth:0,echo:0,mod:0,width:16});
  const x=F.render(aircraft);
  const a=x.subarray(5200,11200),b=x.subarray(-11200,-5200),mid=x.subarray(21000,27000);
  const crosses=s=>s.reduce((n,v,i)=>n+(v>0&&s[i-1]<=0?1:0),0);
  assert.ok(crosses(a)>crosses(b)*1.25,"flyby pitch");
  assert.ok(rms(mid)>rms(a)*1.55&&rms(mid)>rms(b)*1.55,"flyby distance");
  console.log("PASS flyby",crosses(a),crosses(b));
}
const human=sourceLayer("voice-10");
assert.equal(ctx.ForgeDSP.presets.length,48);
assert.equal(project("Голос",[sound(human)]).version,7);
const check=(x,name,silent=false)=>{
  assert.ok(x.every(v=>Number.isFinite(v)&&Math.abs(v)<.98),"finite and limited "+name);
  if(!silent)assert.ok(rms(x)>.0005,"inaudible "+name);
};
const stamp=p=>JSON.stringify(p);
const expectSame=(a,b,id)=>assert.ok(identical(a,b),"Non-deterministic PCM: "+id);
if(!filter||filter==="interface"){
  const short=sourceLayer("ui-hover");
  ctx.duration(short,.01);assert.equal(short.duration,.05);
  for(const seam of [true,false])for(const field of [0,60,100]){
    const shot=sound({...short,mix:field,recording:"bison"},"Щелчок",seam);
    const doc=project("50 мс",[shot]);
    check(soundMix(shot),"50 ms");
    const wav=Buffer.from(soundBytes(load(doc)[0],3));
    assert.equal(wav.readUInt32LE(40),2400*3);
    assert.equal(wav.includes("smpl"),seam);
    doc.project.sounds[0].layers[0].duration=.04;
    assert.throws(()=>ctx.checkProject(doc));
  }
  for(const key of ["timing","gesture"]){
    const dest=sound(structuredClone(human));
    copyInto(dest,sound(short),short,key,short.path);
    assert.equal(dest.layers[0].duration,.2);
    project("Перенос",[dest])
  }
}
function testSource(item){
  const id=item.id,l=sourceLayer(id),start=stamp(l);
  assert.deepEqual(F.validate(l.source),l.source);
  assert.ok(ctx.sourceMain(l).length===3);
  assert.equal(F.axes(l).length,2);
  assert.ok(Array.from(ctx.sourceVariants(l)).length>=4);
  const a=F.render(l);
  assert.equal(a.length,Math.round(l.duration*rate));
  assert.equal(Math.abs(a[0])+Math.abs(a.at(-1)),0,id+" edges");
  check(a,id);
  expectSame(a,F.render(l),id);
  const loop=F.render(l,220);
  check(loop,id+" loop");
  assert.equal(loop.length,a.length);
  const muted=F.render({...l,path:[[0,0,.4],[1,0,.9]],duration:.25});
  assert.equal(rms(muted),0,id+" zero pressure");
  // Exercise the stateful streaming interface at a different device rate.
  const stream=F.create(l,48000);
  stream.set(.84,.24);
  const fragment=new Float32Array(14400);
  for(let i=0;i<fragment.length;i+=128){
    stream.set(.62+.29*Math.sin(i/1200),i/fragment.length);
    stream.render(fragment.subarray(i,i+128))
  }
  check(fragment,id+" live",true);
  for(const high of [false,true]){
    const v=high?100:0,w={...l,source:{...l.source},duration:.24,size:v,roughness:v,power:v,pitch:high?24:-24,bend:Array(9).fill(high?12:-12)};
    for(const [k,field] of Object.entries(F.fields(l)))w.source[k]=high?field[5]??100:field[4]??0;
    check(F.render(w,100),id+" extreme",true)
  }
  for(const k of ["size","power","roughness","pitch",...Object.keys(F.fields(l))]){
    assert.ok(ctx.sourceControl(l,k)?.[3],id+" hint "+k);
    const spec=ctx.sourceControl(l,k);
    const v=spec[6]===1?(layerField(l,k)===spec[5]?spec[4]:spec[5]):layerField(l,k)>50?8:92;
    const w=structuredClone(l);
    setLayerField(w,k,k==="pitch"?5:v);
    const b=F.render(w);
    if(identical(a,b))throw Error(id+" has no response to "+k);
  }
  assert.equal(stamp(l),start,"generator mutated layer");
  return rms(a)
}
for(const g of groups){
  assert.ok(g.items.length>=20&&g.items.length<=30,g.id);
  const names=new Set(g.items.map(x=>x.title));
  assert.equal(names.size,g.items.length,g.id+" duplicate name");
  const levels=g.items.map(testSource);
  const doc=project(g.name,g.items.map(item=>sound(sourceLayer(item.id),item.title)));
  assert.equal(doc.version,8);
  const loaded=load(doc);
  assert.equal(loaded.length,g.items.length);
  for(let i=0;i<g.items.length;i++){
    const l=sourceLayer(g.items[i].id);
    assert.deepEqual(loaded[i].layers[0].source,l.source);
    assert.equal(stamp(loaded[i].layers[0].path),stamp(l.path))
  }
  const bad=[
    s=>s.id="missing",s=>s.mystery=77,s=>delete s.id,
    s=>s[Object.keys(F.fields({source:s}))[0]]=-1,
    s=>s[Object.keys(F.fields({source:s}))[0]]=101
  ];
  for(const mutate of bad){
    const p=structuredClone(doc);
    mutate(p.project.sounds[0].layers[0].source);
    assert.throws(()=>ctx.checkProject(p));
  }
  const first=sourceLayer(g.items[0].id);
  for(const [k,spec] of Object.entries(F.fields(first))){
    if(spec[6]!==1)continue;
    for(const n of [spec[4]-1,spec[5]+1,spec[4]+.5]){
      const p=structuredClone(doc);
      p.project.sounds[0].layers[0].source[k]=n;
      assert.throws(()=>ctx.checkProject(p));
    }
  }
  for(const item of g.items){
    const l=sourceLayer(item.id);
    for(const seed of [1,72145,123456]){
      const t=ctx.randomSource(l,seed);
      assert.deepEqual(F.validate(t.source),structuredClone(t.source))
    }
  }
  const legacy=structuredClone(doc);legacy.version=7;
  assert.throws(()=>ctx.checkProject(legacy));
  const l=loaded[0].layers[0],x=soundMix(sound(l));
  const b={...l,source:{...l.source}};
  const k=Object.keys(F.fields(b))[0];b.source[k]=b.source[k]>50?12:88;
  assert.ok(!identical(x,soundMix(sound(b))),g.id+" stale dry cache");
  const recorded={...l,mix:100,recording:"bison"};
  const field=soundMix(sound(recorded));
  check(field,g.id+" field");
  expectSame(soundMix(sound({...recorded,source:b.source})),field,g.id+" field only");
  for(const to of [human,l]){
    const other=to===human?l:human;
    const dest=sound(structuredClone(to)),old=dest.layers[0],before=stamp(old.path),length=old.duration;
    copyInto(dest,sound(other),other,"voice");
    assert.equal(stamp(old.path),before);
    assert.equal(old.duration,Math.max(ctx.layerMinimum(old),length));
    assert.equal(old.source?.id,other.source?.id);
    project("Перенос",[dest]);
    const drawn=replaceSource({...to,drawn:true},other.source?.id||"voice-10");
    assert.equal(stamp(drawn.path),stamp(to.path));assert.equal(drawn.duration,Math.max(ctx.layerMinimum(drawn),to.duration));
  }
  const db=v=>(20*Math.log10(v)).toFixed(1);
  console.log("PASS",g.id,g.items.length,"sources, RMS",db(Math.min(...levels)),"to",db(Math.max(...levels)),"dBFS")
}
const chosen=scenes.filter(s=>!filter||s.group===filter);
const takes=chosen.map(sceneSound);
assert.ok(takes.length);
const doc=project("Сцены",takes);
const after=load(doc);
for(const [i,s] of takes.entries()){
  const a=soundMix(s);
  check(a,s.name);
  evaluate("dspCache.clear()");
  expectSame(soundMix(after[i]),a,s.name+" file roundtrip");
  const wav=Buffer.from(soundBytes(after[i],3));
  assert.equal(wav.readUInt32LE(24),48000);
  assert.equal(wav.readUInt16LE(34),24);
  assert.equal(wav.readUInt32LE(40),a.length*6);
  assert.equal(wav.includes("smpl"),s.seam);
}
const dir=path.join(__dirname,"../../Examples/Sources");
if(!filter){
  const names=fs.readdirSync(dir).filter(x=>x.endsWith(".forge"));
  const shipped=names.flatMap(f=>Array.from(load(JSON.parse(fs.readFileSync(path.join(dir,f),"utf8"))),s=>s.name));
  assert.deepEqual(shipped.sort(),Array.from(takes,s=>s.name).sort(),"Regenerate the shipped examples");
}
console.log("PASS",takes.length,"scenes, editable projects, layer transfer and 48/24 WAV");
