"use strict";
const engine=require("./engine.cjs");
const {presets,scenes,recipeLayer}=require("./catalog.cjs");
function pick(project,sound){
 const index=sound===undefined?project.selectedSound:typeof sound==="number"?sound-1:project.sounds.findIndex(s=>s.name===sound);
 if(!project.sounds[index])throw Error("Unknown sound. Use the exact sound name or 1-based number from mf_inspect.");
 return index
}
function checkedName(value){
 if(!engine.validName(value))throw Error("Use a nonempty name up to 64 characters, without leading/trailing spaces.");
 return value
}
function setParams(l,values){
 const allowed=engine.controls(l);
 for(const [key,value] of Object.entries(values)){
  if(!Object.hasOwn(allowed,key))throw Error("Unknown "+engine.id(l)+" control '"+key+"'. Consult mf_describe.");
  const dial=allowed[key];
  if(dial.choices){
   if(typeof value!=="string"||!Object.hasOwn(dial.choices,value))throw Error(key+": choose "+Object.keys(dial.choices).join(", "))
  }else if(!Number.isFinite(value)||value<dial.min||value>dial.max||dial.integer&&!Number.isInteger(value)||value===dial.except){
   throw Error(key+": expected "+(dial.integer?"integer ":"")+dial.min+".."+dial.max+(dial.except!==undefined?" except "+dial.except:""))
  }
  engine.set(l,key,value)
 }
}
function patch(l,settings,initial=false){
 if(settings.motion){
  engine.applyMotion(l,settings.motion);
  if(!l.source&&initial)l.duration=engine.defaultTime[settings.motion]
 }
 if(settings.params)setParams(l,settings.params);
 if(settings.path){
  if(settings.path[0][0]!==0||settings.path.at(-1)[0]!==1||settings.path.some((r,i,p)=>i>0&&r[0]<=p[i-1][0]))throw Error("Gesture time must increase strictly from 0 to 1.");
  l.path=settings.path;l.drawn=l.live=true;l.cycleShape="gesture"
 }
 if(settings.recording&&!Object.hasOwn(engine.fields,settings.recording)&&!engine.recordings().some(r=>r.id===settings.recording))throw Error("Unknown recording. Check mf_catalog with kind=recordings or mf_inspect.");
 for(const key of ["recording","amp","bend","steady","mute"])if(Object.hasOwn(settings,key))l[key]=settings[key];
 if(l.fi+l.fo>l.duration+1e-8)throw Error("fi + fo exceed duration. Reduce the fades or lengthen the layer.");
 if(initial)l.origin=engine.tone(l);
 l.basis=engine.tone(l);l.batch=0;
 return l
}
function fresh(settings){
 if(!presets.has(settings.preset))throw Error("Unknown preset '"+settings.preset+"'. Use mf_catalog and choose an exact id.");
 return patch(engine.sourceLayer(settings.preset),settings,true)
}
function inspect(ws,{project,sound}){
 const data=engine.load(ws.input(project));
 const index=pick(data,sound),s=data.sounds[index];
 const layers=s.layers.map((l,i)=>({layer:i+1,title:engine.title(l),...recipeLayer(l),seconds:l.duration,start:l.offset,level:l.level,classic:!l.live,cycleShape:l.cycleShape}));
 return {project,title:data.title,sounds:data.sounds.map((x,i)=>({sound:i+1,name:x.name,layers:x.layers.length,loop:x.seam})),
  selected:{sound:index+1,name:s.name,loop:s.seam,seamMs:s.seamAuto?"auto":s.seamMs,fx:s.fx,layers},recordings:engine.recordings(),
  example:{recipe:{project,sound:index+1,edit:[{layer:1,params:{pitch:-2}}]}},hint:"Edit the project reference to retain curves, recorded audio and original loop settings. The input file stays intact."}
}
function compile(ws,r){
 if([r.preset,r.scene,r.project,r.layers].filter(Boolean).length!==1)throw Error("Choose exactly one of recipe.preset, scene, layers or project.");
 if(r.params&&!r.preset)throw Error("For a scene, project or layered sound, use edit:[{layer:1,params:{...}}].");
 if(r.sound!==undefined&&!r.project)throw Error("sound selects a sound inside an existing project.");
 if(r.strength!==undefined&&!r.emotion)throw Error("strength requires emotion.");
 engine.clear();
 let s,project,index=0;
 if(r.project){
  project=engine.load(ws.input(r.project));
  index=pick(project,r.sound);
  s=project.sounds[index]
 }else if(r.scene){
  if(!scenes.has(r.scene))throw Error("Unknown scene '"+r.scene+"'. Use mf_catalog with kind=scenes.");
  s=engine.sceneSound(scenes.get(r.scene))
 }else{
  const layers=r.layers?r.layers.map(fresh):[fresh({preset:r.preset,params:r.params})];
  s={name:engine.title(layers[0]),layers,selected:0,seam:false,seamAuto:true,seamMs:320,fx:engine.newFx()}
 }
 if(r.name!==undefined)s.name=checkedName(r.name);
 for(const edit of r.edit||[]){
  const l=s.layers[edit.layer-1];
  if(!l)throw Error("No layer "+edit.layer+" in "+s.name);
  patch(l,edit)
 }
 if(r.add){
  if(s.layers.length+r.add.length>8)throw Error("At most 8 layers per sound.");
  s.layers.push(...r.add.map(fresh))
 }
 if(r.loop!==undefined)s.seam=r.loop;
 if(r.seamMs!==undefined){
  if(!s.seam)throw Error("seamMs requires loop=true.");
  s.seamAuto=false;s.seamMs=r.seamMs
 }
 if(r.emotion){
  if(!engine.emotions.some(e=>e.id===r.emotion))throw Error("Unknown emotion. Check mf_catalog with kind=emotions.");
  s=engine.emote(s,r.emotion,r.strength??100)
 }
 if(r.fx){
  const {normal,automation,...rest}=r.fx;
  if(rest.preset&&!engine.effects.some(f=>f.id===rest.preset))throw Error("Unknown FX preset. Check mf_catalog with kind=effects.");
  Object.assign(s.fx,rest);Object.assign(s.fx.normal,normal);Object.assign(s.fx.automation,automation)
 }
 engine.pack([s],s.name);
 if(project)project.sounds[index]=s;
 return {sound:s,project,index}
}
function variants(s,settings,preview=false){
 const target=(settings.target??(s.selected+1))-1;
 if(target>=s.layers.length)throw Error("Series target is outside the sound.");
 const opts=engine.series.settings(s,target);
 opts.seed=settings.seed;
 opts.count=preview?settings.index:settings.count??opts.count;
 opts.ranges=settings.ranges??opts.ranges;
 if(settings.prefix)opts.prefix=engine.series.prefix(settings.prefix);
 const list=engine.series.generate(s,opts);
 if(!list.length)throw Error("Set at least one positive variation range.");
 return {list,options:{...opts,target:target+1}}
}
function exportsFor(ws,args,series=false){
 if(!series&&!!args.recipe===!!args.sounds)throw Error("Choose recipe or sounds.");
 let title=args.title,items,index=0,options;
 if(args.sounds){
  if(args.allSounds||args.sounds.some(r=>r.project))throw Error("Use recipe.project and allSounds for existing files.");
  items=args.sounds.map(r=>compile(ws,r).sound)
 }else{
  const data=compile(ws,args.recipe);
  if(series){
   const selected=variants(data.sound,args);
   items=selected.list;options=selected.options;
   title??=options.prefix
  }else if(args.allSounds){
   if(!data.project)throw Error("allSounds requires recipe.project.");
   items=data.project.sounds;index=data.index;
   title??=data.project.title
  }else items=[data.sound]
 }
 const seen=new Set();
 for(const s of items){
  const k=s.name.normalize().toLowerCase();
  if(seen.has(k))throw Error("Duplicate sound name '"+s.name+"'. Set a distinct recipe.name for each sound.");
  seen.add(k)
 }
 title=checkedName(title??items[0].name);
 const data=engine.pack(items,title,index);
 return {items,data,title,options}
}
module.exports={compile,variants,inspect,exportsFor};
