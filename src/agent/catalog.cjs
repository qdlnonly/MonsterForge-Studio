"use strict";
const engine=require("./engine.cjs");
const voiceKeywords=("mountain titan|basalt golem|tundra troll|ruins guardian|cave lion|red wolf|bone hound dog|hyena|swamp lizard|sand cobra snake|fire dragon|basilisk|scarab|glass wasp|insect queen|cicada|banshee|marsh ghost|ice shadow|knight|leviathan|deep eel|reef hunter|whale|storm eagle|white owl|stone raven|paradise bird|deer|boar|moss bear|tree ent|bullfrog|newt|tree frog|salamander|tyrannosaurus dinosaur|raptor|sauropod|pterosaur|brass sentry|steam beast|combat drone|clockwork spider|mushroom oracle|crystal serpent|tentacle hunter|stellar ray").split("|");
const sceneIds=("heavy-door thin-ice caged-beast steel-hum airlock-door revving security-post engine-room campfire storm-attic cave-drop short-circuit fireball healing broken-seal fighter-hangar hangar-shot weak-signal collapsed-bridge parry giant-fall bridge-run snow-steps takeoff inventory reward denied night-brook abandoned-mine rainy-city").split(" ");
if(sceneIds.length!==engine.sceneList.length)throw Error("Update stable scene IDs before packaging.");
const hints={
 creature:"Voice. Use breath/growl/attack/cry/death. Raise size and lower formant for a larger throat. Separate pitch from duration. Lower roughness and air for a cleaner voice.",
 material:"Select material, shape and mode separately. Contact changes which modes ring out. Ring controls decay, not clip duration. Lift pressure before the next strike.",
 machine:"Start from the appropriate engine. Use the rising push motion to accelerate, held for idle. Adjust the dials listed for this mechanism.",
 element:"Layer continuous beds and individual transients. For a sustained bed use held or waves, then enable loop on the sound.",
 magic:"Try swing for a projectile and held for a sustained aura. Keep a separate impact layer for animation timing.",
 scifi:"For a flyby move across the horizontal axis. A stationary control produces a different sound. Use the scene as a layered reference.",
 impact:"Keep the attack, debris and tail separate. A short duration can clip the decay. Add tail room or a fade out.",
 movement:"Use a single step for animation events. For gait choose walk or run and a longer layer. Shoe and surface are independent. Switch to a cloth, gear or air preset for a different object.",
 interface:"Minimum 0.05 s. Near-centre glide is flatter. Choose a waveform and adjust ring before adding reverb. FX tails extend one-shots.",
 ambience:"Mix air and rumble first. Detail controls foreground events, activity their rate. For a loop start with held, enable loop, then audition the seam."
};
const families=[{id:"creature",name:"Существа"},...engine.families].map(f=>({...f,guide:hints[f.id]}));
const presets=new Map(engine.catalog.map((id,i)=>{
 const l=engine.sourceLayer(id),m=engine.metadata(l);
 return [id,{id,title:m.title,family:m.family,tag:m.tag||m.hint,seconds:l.duration,keywords:id.startsWith("voice-")?voiceKeywords[i]:undefined}]
}));
const scenes=new Map(engine.sceneList.map((s,i)=>[sceneIds[i],s]));
const sceneNames=Array.from(scenes,([id,s])=>({id,title:s.name,family:s.group,hint:s.hint,layers:s.make().map(engine.id),loop:!!s.loop}));
const normalized=s=>s.toLowerCase().replaceAll("ё","е").replace(/[-_]/g," ");
const aliases={footsteps:"move",footstep:"move",steps:"move",step:"move",foot:"move",шаги:"шаг",шагов:"шаг",ui:"interface",storm:"гроз",monster:"creature",monsters:"creature",glass:"стекл",steel:"стал",mechanism:"machine",metal:"метал",fire:"огн",river:"руч",forest:"лес",wind:"вет",water:"вод",rain:"дожд",ice:"лед",fight:"удар",engine:"двигат",laser:"луч",explosion:"взрыв",wood:"дерев",stone:"кам",wings:"крыл",button:"кноп",ambient:"ambience",ambiental:"ambience",space:"космо",rock:"кам",animals:"recordings"};
function catalog({kind="presets",family,query="",offset=0,limit=24}={}){
 if(family&&!families.some(f=>f.id===family))throw Error("Unknown family. Call mf_catalog with kind=families.");
 const lists={presets:[...presets.values()],scenes:sceneNames,effects:engine.effects,families,emotions:engine.emotions,recordings:Object.entries(engine.fields).map(([id,title])=>({id,title}))};
 if(!Object.hasOwn(lists,kind))throw Error("Unknown kind. Try families, presets, scenes, recordings, emotions or effects.");
 const tokens=normalized(query).trim().split(/\s+/).filter(Boolean);
 const hits=lists[kind].filter(item=>{
  if(family&&item.family!==family&&item.id!==family)return false;
  const text=normalized(Object.values(item).join(" "));
  return tokens.every(t=>text.includes(t)||Object.hasOwn(aliases,t)&&text.includes(aliases[t]))
 });
 return {kind,total:hits.length,offset,next:offset+limit<hits.length?offset+limit:null,items:hits.slice(offset,offset+limit),
  nextStep:hits.length?"Use the exact id. For a preset or scene call mf_describe before editing.":"Try a shorter word, remove the family filter or list families."}
}
function recipeLayer(l,includeDefaults=false){
 const params={};
 const start=engine.sourceLayer(engine.id(l));
 for(const k of Object.keys(engine.controls(l))){
  const v=engine.field(l,k);
  if(includeDefaults||v!==engine.field(start,k))params[k]=v
 }
 const result={preset:engine.id(l),params,recording:l.recording,mute:l.mute,steady:!!l.steady};
 if(!l.source)result.motion=l.action;
 if(l.drawn||JSON.stringify(l.path)!==JSON.stringify(start.path))result.path=l.path;
 if(l.bend.some(v=>v))result.bend=l.bend;
 if(l.amp.some(v=>v!==100))result.amp=l.amp;
 return result
}
function describe({preset,scene}){
 if(!!preset===!!scene)throw Error("Choose exactly one preset or scene.");
 if(scene){
  if(!scenes.has(scene))throw Error("Unknown scene. Search mf_catalog with kind=scenes.");
  const s=engine.sceneSound(scenes.get(scene));
  return {scene,title:s.name,loop:s.seam,fx:s.fx,layers:s.layers.map((l,i)=>({layer:i+1,...recipeLayer(l)})),example:{recipe:{scene,edit:[{layer:1,params:{pitch:-2}}]}},hint:"Edit numbers start at 1. Describe each layer preset for its controls."}
 }
 if(!presets.has(preset))throw Error("Unknown preset. Search mf_catalog first.");
 const l=engine.sourceLayer(preset),m=engine.metadata(l);
 const sound={layers:[l],selected:0,seam:false,name:m.title};
 const series=engine.series.settings(sound);
 return {preset,...m,guide:hints[m.family],motionPoints:"[time fraction, vertical "+m.axes[0]+", horizontal "+m.axes[1]+"] in [0,1]. Start at 0, end at 1.",
  initialPath:l.path,recording:l.recording,controls:engine.controls(l),
  series:{count:series.count,ranges:series.ranges,limits:Object.fromEntries(engine.series.controls(sound).map(c=>[c.key,c.max]))},
  example:{recipe:{layers:[{preset,params:{power:68,pitch:-2}}]},audio:true},
  nextStep:"Pass exact keys under layer.params. Recording ID, motion, path, amp and bend belong on the layer, outside params. Preview and check metrics before export."}
}
module.exports={catalog,describe,presets,scenes,recipeLayer};
