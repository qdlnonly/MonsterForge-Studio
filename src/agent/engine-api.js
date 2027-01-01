// Public adapter appended to the Studio build. Only declarative input crosses
// the tool boundary. Projects are parsed by the real desktop file reader.
const AgentEngine=(()=>{
 function clear(){
  dspCache.clear();sampleCache.clear();takes.clear()
 }
 function load(data){
  clear();
  const [parsed,assets]=checkProject(data);
  for(const [id,t] of assets)takes.set(id,t);
  if(data.version<5){
   const {title,...s}=parsed;
   return {title,selectedSound:0,sounds:[{name:"Звук 1",fx:MasterFX.fresh(),...s}]}
  }
  return projectData(parsed)
 }
 function pack(sounds,title,index=0){
  const files={};
  for(const s of sounds)for(const l of s.layers)for(const variant of [l,l.origin,l.basis]){
   const id=variant.recording;
   if(takes.has(id))files[id]=takes.get(id)
  }
  const version=sounds.some(s=>s.layers.some(l=>l.source))?8:7;
  const data={format:"MonsterForge Studio",version,project:{title,selectedSound:index,sounds},recordings:files};
  checkProject(data);
  return data
 }
 function render(s,rate=24000,bits=16){
  const stats={};
  const pcm=MasterFX.process(dryMix(s.layers,s.seam,s),s.fx,s.seam,stats);
  const ceiling=s.fx.normal.mode==="off"?1:10**(s.fx.normal.peak/20);
  if(!pcm.every(Number.isFinite))throw Error("Non-finite audio");
  const wave=StudioWav.encode(pcm,rate,bits,s.seam,ceiling);
  return {pcm,wave,stats,plan:loopPlan(s.layers,s.seam,s)}
 }
 function controls(l){
  const options=l.source?ForgeSources.options(l):{mechanism:Object.fromEntries(Object.entries(engines).map(([id,a])=>[id,a[0]]))};
  const available=l.source?["roughness",...Object.keys(ForgeSources.fields(l))]:["roughness","tension","air","vibrato","formant","inertia","cavity","threshold","morph","chest","split","f1","f2","f3"];
  const list=["duration","offset","level","fi","fo","bi","bo","power","size","pitch",...available,"gesture","mix","grain","sub","pack","shell","fang"];
  const out={};
  for(const k of list){
   let a=knobSpec(k,l);
   if(!a){
    const [label,lo,hi,hint,min,max]=designControls[k];
    a=[label,lo,hi,"",hint,min,max]
   }
   const [label,lo,hi,,hint,min=0,max=100,step=1,unit=min<0?" пт":" %"]=a;
   const ints=!!(l.source&&ForgeSources.fields(l)[k]?.[6]===1);
   out[k]={label,min,max,default:layerField(l,k),unit:unit.trim(),step,integer:ints||undefined,low:lo,high:hi,hint};
  }
  out.seed={label:"Зерно синтеза",min:1,max:1000000,integer:true,default:l.seed,hint:"Keep the seed to reproduce timbre and particle timing."};
  for(const [k,choices] of Object.entries(options)){
   out[k]={choices,default:layerField(l,k),label:l.source?ForgeSources.group(l).optionLabels?.[k]||k:"Механизм голоса"}
  }
  if(!l.source)out.donor={label:"Номер второго голоса",default:l.donor,min:0,max:47,integer:true,except:l.preset,hint:"Use a different voice index and raise morph."};
  return out
 }
 function metadata(l){
  if(!l.source)return {family:"creature",title:layerTitle(l),hint:traits[l.preset],motions:Object.keys(actions),axes:axisNames(l)};
  const g=ForgeSources.group(l),item=ForgeSources.preset(l);
  return {family:g.id,title:layerTitle(l),hint:g.hint?.(l,item)||g.description,tag:item.tag,
   main:sourceMain(l),axes:axisNames(l),motions:Object.keys(ForgeSources.paths)}
 }
 function applyMotion(l,motion){
  if(l.source){
   if(!Object.hasOwn(ForgeSources.paths,motion))throw Error("Unknown motion. Use mf_describe.");
   l.path=ForgeSources.path(motion);
  }else{
   if(!Object.hasOwn(actions,motion))throw Error("Unknown voice action. Use mf_describe.");
   l.action=motion;l.path=templatePath(motion);
  }
  l.live=true;l.drawn=false;l.cycleShape="gesture"
 }
 return {
  clear,load,pack,render,controls,metadata,applyMotion,
  reference:ForgeReference,fit:ForgeFit.fit,
  id:sourceId,title:layerTitle,field:layerField,set:setLayerField,tone,sourceLayer,sceneSound,
  sceneList:studioScenes,series:ForgeSeries,emotions:Character.emotions,emote:Character.emote,
  fields:Object.fromEntries(fieldIds.map((id,i)=>[id,fieldNames[i]])),
  recordings:()=>Array.from(takes,([id,t])=>({id,name:t.name})),
  families:Array.from(ForgeSources.groups.values(),g=>({id:g.id,name:g.name})),
  catalog:[...names.map((_,i)=>"voice-"+i),...ForgeSources.bank.keys()],
  newFx:MasterFX.fresh,effects:MasterFX.presets,bands:MasterFX.bands,encode:StudioWav.encode,
  validName:validSoundName,layerMinimum,playable:audible,defaultTime
 }
})();
module.exports=AgentEngine;
