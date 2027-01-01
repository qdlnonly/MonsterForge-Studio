// The editor and the agent run the same bounded search. Only summary
// statistics cross this boundary. No decoder, audio data or filename here.
const ForgeFit=(()=>{
 "use strict";
 const {max,min,abs,round,log2,sqrt}=Math;
 const limit=(v,a,b)=>min(b,max(a,v)), fixed=(v,k=3)=>+v.toFixed(k)+0;
 const voice=id=>/^voice-(?:0|[1-9]\d?)$/.test(id)&&+id.slice(6)<names.length;
 function familyOf(id){
  if(voice(id))return "creature";
  const entry=ForgeSources.bank.get(id);
  if(!entry)throw Error("Unknown preset. Use mf_catalog.");
  return entry.group
 }
 // These are search priors, never a classification of the recording.
 function shortlist(p,family){
  const tone=p.pitchHz, short=p.activeMs<600, sharp=p.attackMs<40;
  const bright=p.centroidHz>1600, deep=p.centroidHz<480;
  const voices=tone>260?[16,39,26,13,22,32,17,14]:[30,2,36,0,6,9,20,28];
  const seeds={
   creature:voices.map(n=>"voice-"+n),
   movement:short?(sharp?["move-stone","move-wood","move-metal","move-soil","move-sand","move-heel","move-bare"]:
    ["move-sand","move-soil","move-grass","move-snow","move-cloak","move-skid"]):["move-cloak","move-run","move-swoosh","move-chain","move-wing"],
   material:tone?["mat-plate","mat-knock","mat-gong","mat-pipe","mat-glass","mat-drum"]:
    ["mat-brick","mat-timber","mat-bounce","mat-silk","mat-box","mat-grate"],
   impact:deep?["hit-land","hit-deep","hit-punch","hit-wall","hit-hammer"]:["hit-smack","hit-shot","hit-swords","hit-rock","hit-wall","hit-punch"],
   element:["env-gale","env-fire","env-rain","env-falls","env-gas","env-brook"],
   machine:["mech-idle","mech-v8","mech-diesel","mech-jet","mech-fan","mech-servo"],
   ambience:["amb-room","amb-vent","amb-cavern","amb-woods","amb-hold","amb-metro"],
   interface:tone?["ui-pop","ui-ok","ui-hover","ui-tab","ui-message"]:["ui-click","ui-tick","ui-switch","ui-release","ui-scroll"],
   scifi:["sci-pulse","sci-core","sci-sonar","sci-charge","sci-motor","sci-radio"],
   magic:["arcane-shield","arcane-bolt","arcane-light","arcane-curse","arcane-frost","arcane-void"]
  };
  if(family!=="auto"){
   const all=family==="creature"?names.map((_,i)=>"voice-"+i):
    [...ForgeSources.bank].filter(([,v])=>v.group===family).map(([id])=>id);
   if(!all.length)throw Error("Unknown family. Use mf_catalog with kind=families.");
   return [...new Set([...(seeds[family]||[]),...all])]
  }
  if(p.activeMs<105)return [...seeds.interface,"mat-knock","hit-punch","move-stone"];
  if(short&&sharp)return tone?
   ["mat-plate","ui-pop","move-metal","mat-knock","hit-shield","sci-pulse","voice-37","mat-gong"]:
   [bright?"ui-click":"move-stone","hit-punch","move-wood","mat-brick","move-sand","hit-land","move-metal","env-gale"];
  if(tone)return [seeds.creature[0],tone>240?"sci-sonar":"mech-idle","mat-hum",seeds.creature[1],"mech-fan","sci-core","arcane-light","ui-hover"];
  if(short)return ["move-sand","move-soil","env-gale","mat-silk","hit-land","move-cloak","env-fire"];
  if(sharp&&p.crestDb>14)return ["hit-land","hit-wall","hit-blast","mat-gong","mat-plate","hit-shot","env-lightning"];
  return [bright?"env-rain":"env-gale",deep?"voice-30":"env-fire","amb-room","mech-idle","voice-9","env-falls","amb-woods","sci-core"]
 }
 // Construct the exact subset of a recipe generated below. This also
 // avoids passing the reference through the import or recording cache.
 function build(r){
  const layers=r.layers.map(spec=>{
   const l=sourceLayer(spec.preset);
   for(const [k,v] of Object.entries(spec.params))setLayerField(l,k,v);
   l.live=l.drawn=true;l.cycleShape="gesture";l.steady=true;
   l.amp=spec.amp.slice();l.path=copy(spec.path);l.bend=spec.bend.slice();
   l.origin=tone(l);l.basis=tone(l);
   return l
  });
  const fx=MasterFX.fresh();
  fx.eq=r.fx.eq.slice();Object.assign(fx.normal,r.fx.normal);
  return {name:r.name,selected:0,layers,seam:false,seamAuto:true,seamMs:320,fx}
 }
 function initial(id,p,seed){
  const l=sourceLayer(id),family=sourceGroup(l);
  const dur=fixed(limit(p.activeMs/1000,layerMinimum(l),6));
  const impact=["impact","movement","material","interface"].includes(family)&&p.attackMs<60;
  const f=p.brightnessCurveHz,high=limit(log2(max(90,p.centroidHz)/650),-2.5,3);
  const shape=p.envelope.map((v,i)=>[i/8,fixed(limit(.21+.65*sqrt(v),.21,.95)),
   fixed(limit(.48+.09*high+.25*log2((f[i]||p.centroidHz||1)/max(1,p.centroidHz)),.12,.92))]);
  const amp=p.envelope.map(v=>round(impact?25+78*sqrt(v):max(2,v*103)));
  if(impact){shape[0][1]=.88;amp[0]=max(amp[0],83)}
  const bend=Array(9).fill(0);
  if(p.pitchHz&&p.pitchByPartHz&&["machine","creature","scifi","magic"].includes(family)){
   const diff=p.pitchByPartHz.map(h=>h&&abs(log2(h/p.pitchHz))<.55?12*log2(h/p.pitchHz):0);
   for(let i=0;i<9;i++){
    const a=i<4?0:1,t=i/4-a;
    bend[i]=fixed(diff[a]*(1-t)+diff[a+1]*t,2)
   }
  }
  const params={seed,duration:dur,level:80,mix:0,grain:0,
   fi:fixed(min(dur*.33,max(.001,p.attackMs*.00063*(1-.92*p.envelope[0])))),fo:fixed(min(dur*.18,.055)),
   size:round(limit(l.size*.55+.45*(53-high*12),8,92)),pitch:0,
   roughness:round(limit(.5*l.roughness+min(43,sqrt(p.flatness||0)*66),3,95))};
  // A walk preset starts another step on its own. A single contact can
  // have several internal peaks from heel, sole and a resonating floor.
  if(l.source?.surface&&l.source.mode!=="slide"&&p.activeMs<900){
   params.mode="step";
   for(const knot of shape)knot[1]=max(.24,knot[1]);
   const next=p.transientMs.find(t=>t>=35&&t<=155);
   params.transfer=round(limit(((next||min(78,p.activeMs*.23))-29)/1.3,1,86));
   params.ring=round(limit(l.source.ring*.46+p.decayMs*.13,3,85));
   if(l.source.surface==="sand"){
    params.density=5;params.roughness=9;params.scrape=42;
    params.fi=fixed(min(params.fi,.017))
   }
  }
  if(family==="creature"){
   params.air=round(limit(9+sqrt(p.flatness||0)*78,6,83));params.vibrato=p.pitchHz?10:17
  }
  const layer={preset:id,params,steady:true,amp,path:shape,bend};
  return {name:"Подбор · "+layerTitle(l).slice(0,49).trim(),loop:false,layers:[layer],
   fx:{eq:Array(8).fill(0),normal:{mode:"peak",peak:fixed(limit(p.peakDb,-12,-1))}}}
 }
 // Equalise energy, in dB. A noise floor and damped steps keep empty
 // bands from producing extreme boosts. Re-measure after every edit.
 function equalize(r,p,q,strength){
  r.fx.eq=r.fx.eq.map((v,i)=>fixed(limit(v+strength*10*Math.log10((p.bands[i]+.23)/(q.bands[i]+.23)),-12,12),2))
 }
 function shapeTime(r,p,q){
  const l=r.layers[0],a=l.params,old=a.duration;
  const minLen=layerMinimum(sourceLayer(l.preset));
  // Extra silent frames cannot extend a decaying physical oscillator.
  const maxLen=limit(p.activeMs*.00117+.015,minLen,6);
  const dur=fixed(limit(old*limit((p.activeMs+6)/(q.activeMs+6),.7,1.55),minLen,maxLen));
  a.duration=dur;
  a.fi=fixed(limit(a.fi+(p.attackMs-q.attackMs)*.00072,.001,dur*(.45-.39*p.envelope[0])));
  a.fo=fixed(limit(a.fo+(q.decayMs-p.decayMs)*.00032,.003,dur*.36));
  l.amp=l.amp.map((v,i)=>round(limit(v*((p.envelope[i]+.04)/(q.envelope[i]+.04))**.61,1,150)))
  if(a.mode==="step"){
   a.ring=round(limit(a.ring+(p.decayMs-q.decayMs)*.16,0,100));
   a.transfer=round(limit(a.transfer+(p.activeMs-q.activeMs)*.105,0,87))
  }
 }
 function retune(r,p,q,amount){
  const a=r.layers[0].params;
  const voiced=p.pitchHz&&q.pitchHz;
  const relative=voiced?log2(p.pitchHz/q.pitchHz):log2((p.centroidHz+32)/(q.centroidHz+32));
  a.pitch=fixed(limit(a.pitch+limit(relative*(voiced?12:5)*amount,-16,16),-24,24),2);
  if(!voiced)a.size=round(limit(a.size-8*relative*amount,0,100))
 }
 // A second excitation can model a delayed contact or a missing noise
 // floor. Only retain the extra layer when it lowers the measured error.
 function support(r,p,q,seed,kind){
  const events=p.transientMs||[];
  const contact=events.find(t=>t>=36&&t<min(5800,p.activeMs*.88));
  const tail=p.decayMs>q.decayMs+65;
  const noise=kind===1||(kind===0&&!contact&&(tail||p.centroidHz>q.centroidHz*1.1));
  const main=r.layers[0].preset;
  const resonator={"move-wood":"mat-knock","move-stone":"mat-brick","move-metal":"mat-plate"};
  const accent=voice(main)?"voice-9":main==="move-sand"?"mat-silk":
   kind===2?(resonator[main]||"hit-land"):"hit-punch";
  const id=noise?"env-gale":accent;
  const l=initial(id,p,seed).layers[0],a=l.params;
  a.offset=noise?0:fixed(contact?contact/1000:min(.012,p.activeMs/6000));
  a.duration=fixed(limit((noise?min(p.activeMs,6000):min(p.activeMs-a.offset*1000,kind===2?900:360))/1000,.2,max(.2,6-a.offset)));
  a.level=noise?24:29;a.fi=noise?min(.016,a.fi):.003;a.fo=fixed(min(.12,a.duration*.26));
  if(noise)Object.assign(a,{detail:0,depth:0,stream:87,brightness:round(limit(36+p.centroidHz/46,12,95))});
  else if(voice(id)||id==="mat-silk"){
   Object.assign(a,{level:18,fi:.023,roughness:19});
   if(voice(id))Object.assign(a,{air:84,power:29})
  }
  else{
   l.amp=[94,87,72,48,36,23,12,6,0];
   l.path=ForgeSources.path("strike");
   if(id.startsWith("mat-"))Object.assign(a,{ring:22,hardness:32,weight:68});
   else Object.assign(a,{body:62,edge:16,fragments:0,tail:21})
  }
  r.layers[1]=l
 }
 function improve(r,p,q,stage,rand){
  const a=r.layers[0].params;
  if(stage===0)equalize(r,p,q,.72);
  if(stage===1){retune(r,p,q,1);shapeTime(r,p,q)}
  if(stage===2)shapeTime(r,p,q);
  if(stage===3||stage===6||stage===8)support(r,p,q,1+Math.floor(rand()*999999),stage===3?0:stage===6?1:2);
  if(stage===4||stage===9)equalize(r,p,q,.55);
  if(stage===5){
   retune(r,p,q,.64);
   if(voice(r.layers[0].preset)){
    const l=r.layers[0];
    l.path.forEach((point,i)=>{
     const shift=log2((p.brightnessCurveHz[i]+100)/(q.brightnessCurveHz[i]+100));
     point[2]=fixed(limit(point[2]+.32*shift,.05,.97))
    })
   }
  }
  if(stage===7){
   a.power=round(35+rand()*55);
   a.roughness=round(limit(a.roughness+(rand()-.5)*53,0,100));
   if(r.layers[1])r.layers[1].params.level=round(8+rand()*56)
  }
 }
 const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
 async function fit(target,options={},job={}){
  const {family="auto",preset,seed=182863,budget=12}=options;
  if(!Number.isInteger(budget)||budget<4||budget>40||!Number.isInteger(seed)||seed<1||seed>1e6)
   throw Error("Use budget 4..40, seed 1..1000000.");
  if(preset!==undefined&&familyOf(preset)!==family&&family!=="auto")throw Error("Preset and family disagree.");
  const ids=preset===undefined?shortlist(target,family):[preset],random=ForgeSources.util.random(seed);
  let best,firstDistance,improvements=0,index=0,stage=0;
  const trace=[],changes=["eq","pitch+time","time","contact","eq","pitch","noise","texture","body","eq"];
  // A larger budget always runs the smaller budget's trials first.
  // Interleave exploration of new excitations with local adjustments.
  for(let i=0;i<budget;i++){
   await tick();
   if(job.cancelled?.())throw Error("Подбор отменён.");
   const explore=!best||(!preset&&(i===1||i===3||i===5||i%5===3))||(preset&&i>0&&i%8===7);
   let recipe,change="source";
   if(explore){
    const id=ids[index++%ids.length];
    recipe=initial(id,target,i===0?seed:1+Math.floor(random()*999999));
   }else{
    recipe=copy(best.recipe);
    change=changes[stage%changes.length];
    improve(recipe,target,best.profile,stage++%10,random);
   }
   const sound=build(recipe);
   const pcm=mix(sound.layers,false,sound);
   if(audible(pcm)){
    const profile=ForgeReference.analyze(pcm);
    const comparison=ForgeReference.compare(target,profile);
    if(!best||comparison.distance<best.comparison.distance){
     if(best)improvements++;else firstDistance=comparison.distance;
     best={recipe,sound,profile,comparison};
     trace.push({trial:i+1,change,preset:recipe.layers[0].preset,distance:comparison.distance})
    }
   }
   job.progress?.(i+1,budget,"Подбор · "+layerTitle(sound.layers[0]))
  }
  if(job.cancelled?.())throw Error("Подбор отменён.");
  if(!best)throw Error("Источник не дал слышимого результата. Попробуй другое семейство.");
  const notes=["Сравнение учитывает измеренные признаки. Проверь характер звука на слух."];
  if(target.activeMs>6000)notes.push("Длинный фрагмент сжат до 6 с. Для более точного подбора выдели одно событие.");
  if(target.activeMs<layerMinimum(best.sound.layers[0])*1000)notes.push("Длина слоя ограничена минимумом выбранного источника.");
  return {...best,seed,family:sourceGroup(best.sound.layers[0]),trials:budget,firstDistance,improvements,trace,notes}
 }
 return {fit}
})();
