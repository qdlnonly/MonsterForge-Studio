"use strict";
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)], clamp=(x,a,b)=>Math.max(a,Math.min(x,b)), copy=x=>structuredClone(x);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(n,d=2)=>Number(n).toFixed(d).replace('.',','), uid=()=>1+Math.floor(Math.random()*999999),sr=24000;
const names=ForgeDSP.presets, families=['Исполины','Хищники','Рептилии','Рой','Призраки','Глубины','Птицы','Лесные','Амфибии','Древние','Механизмы','Иные'];
const traits=['Низкий, гулкий','Каменный, тяжёлый','Грубый, хриплый','Полый, тягучий','Грудной, сильный','Звонкий, дикий','Гортанный, резкий','Высокий, дрожащий','Сиплый, вязкий','Шипящий, тонкий','Мощный, огненный','Резкий, шуршащий','Сухой, дробный','Тонкий, жужжащий','Пульсирующий','Стрекочущий','Певучий, высокий','Воздушный, тёмный','Холодный, тонкий','Глухой, полый','Глубокий, тягучий','Вибрирующий','Рваный, хриплый','Плавный, чистый',
 'Пронзительный, свистящий','Мягкое уханье, округлый','Надтреснутый, резкий','Певучая трель, переливы',
 'Протяжный зов, трубный','Короткий хрип, фырканье','Тяжёлое урчание, низкий','Скрип дерева, полый',
 'Пульсирующий бас, влажный','Бульканье, полый','Короткий щебет, высокий','Шорох, шипящий',
 'Низкий рёв, мощный','Резкий клёкот, быстрый','Гудящий, тягучий','Свистящий крик, резкий',
 'Звон металла, броня','Шум пара, клапаны','Мотор, ровное жужжание','Щелчки, дробный',
 'Двойной голос, шёпот','Звон, стеклянный','Влажный рокот, дрожащий','Воздушный зов, скользящий'];
const actions={breath:'Дыхание',growl:'Рык',attack:'Атака',cry:'Крик',death:'Смерть'};
const defaultTime={breath:1.55,growl:1.75,attack:.71,cry:1.33,death:2.22};
const fieldIds=['bison','grizzly','breath','elk','wolves','coyote','fox','raven','crane','loon','goose','frog'];
const fieldNames=['Бизон · рёв','Гризли · рык','Гризли · фырканье','Вапити · зов','Волки · вой','Койот · вой','Лисица · лай','Ворон · крик','Журавль · трель','Гагара · смех','Казарка · гогот','Лягушки · хор'];
const takes=new Map(),sampleCache=new Map(),dspCache=new Map();
function pack16(xs){let a=new Int16Array(xs.length);for(let i=0;i<xs.length;i++)a[i]=clamp(Math.round(xs[i]*32768),-32768,32767);return new Uint8Array(a.buffer)}
function b64(arr){let s='';for(let i=0;i<arr.length;i+=24576)s+=btoa(String.fromCharCode(...arr.subarray(i,i+24576)));return s}
function unpack(s){let buf=Uint8Array.from(atob(s),x=>x.charCodeAt(0));return Float32Array.from(new Int16Array(buf.buffer),x=>x/32768)}
function sample(id){if(!sampleCache.has(id))sampleCache.set(id,unpack(takes.get(id)?.data||LIB[id]));return sampleCache.get(id)}
function label(id){return takes.get(id)?.name||fieldNames[fieldIds.indexOf(id)]}
const originalKeys='preset seed size power roughness air mix grain tension vibrato pitch formant recording'.split(' ');
function anatomyDefaults(p){
 return {mechanism:'auto',inertia:50,threshold:50,cavity:50,donor:[10,13,16,5,20,7,18,3,14,10,12,23][p>>2],morph:0,f1:0,f2:0,f3:0,chest:50,split:0,gesture:100,
   sub:0,pack:0,shell:0,fang:0,bend:Array(9).fill(0),amp:Array(9).fill(100)}
}
const toneKeys=originalKeys.concat(Object.keys(anatomyDefaults(0)));
function tone(o){
 const t=Object.fromEntries(toneKeys.map(k=>[k,o[k]]));
 if(o.source)t.source=copy(o.source);
 return t
}
function standard(p) {
 const natural=[0,1,1,0,1,4,6,5,11,2,1,7,11,8,11,11,9,7,3,2,0,8,5,9,8,9,7,9,3,2,1,0,11,11,11,11,0,8,3,10,7,2,11,8,9,10,11,9];
 return {preset:p,seed:p+1,size:[60,52,54,46,49,60,46,53,48,53,50,50][p>>2],power:72,roughness:[36,30,27,19,10,16,13,34,25,32,14,15][p>>2],air:[15,13,39,20,34,11,11,18,11,15,12,16][p>>2],mix:[50,36,23,20,15,20,20,32,29,25,10,17][p>>2],grain:8,tension:45,vibrato:22,pitch:p===0?2:0,formant:0,recording:fieldIds[natural[p]],...anatomyDefaults(p)};
}
// Normalized time, pressure, jaw opening. The gesture is independent from tone.
function templatePath(action){
 return ({
  growl:[[0,.32,.17],[.12,.64,.27],[.28,.82,.59],[.4,.74,.72],[.58,.91,.85],[.67,.85,.66],[.82,.64,.58],[.94,.39,.4],[1,.3,.2]],
  breath:[[0,.21,.23],[.25,.48,.43],[.44,.55,.49],[.67,.42,.54],[.87,.27,.39],[1,.19,.29]],
  attack:[[0,.36,.15],[.08,.96,.59],[.2,1,.97],[.35,.86,.92],[.6,.59,.63],[.87,.32,.44],[1,.15,.23]],
  cry:[[0,.26,.23],[.15,.66,.54],[.28,.88,.92],[.52,.98,1],[.63,.88,.87],[.72,.96,.98],[.85,.64,.85],[1,.26,.41]],
  death:[[0,.58,.36],[.16,.93,.8],[.31,.6,.77],[.45,.48,.61],[.64,.55,.66],[.85,.32,.33],[1,.11,.14]]
 })[action]
}
function atPath(path,t){
 let i=1;while(i<path.length-1&&path[i][0]<t)i++;
 let a=path[i-1],b=path[i],x=clamp((t-a[0])/(b[0]-a[0]),0,1);
 return [a[1]+(b[1]-a[1])*x,a[2]+(b[2]-a[2])*x]
}
// Interface contacts can be much shorter than an articulated voice.
function layerMinimum(l){return l.source?.id.startsWith('ui-') ? .05 : .2}
function fresh(p=0,action="growl"){let base={...standard(p),mix:0};return {...base,action,live:true,steady:true,drawn:false,cycleShape:"gesture",cycleEdits:{},path:templatePath(action),duration:defaultTime[action],offset:0,level:100,mute:false,fi:0,fo:0,bi:1,bo:1,origin:base,basis:base,batch:0}}
// The editor works on one sound. Inactive sounds are immutable snapshots,
// shared by history entries. Imported PCM is stored once in the project.
const soundLimit=64, soundPrints=new WeakMap();
function soundData(d){
 return {name:d.soundName,selected:d.selected,seam:d.seam,seamAuto:d.seamAuto,seamMs:d.seamMs,fx:d.fx||MasterFX.fresh(),layers:d.layers}
}
function projectSounds(d=doc){
 const list=(d.others||[]).slice();
 list.splice(d.soundIndex||0,0,soundData(d));return list
}
function projectData(d=doc){return {title:d.title,selectedSound:d.soundIndex,sounds:projectSounds(d)}}
function workOn(title,list,index){
 const others=list.slice(),{name,...current}=copy(others.splice(index,1)[0]);
 return {title,soundIndex:index,soundName:name,others,fx:MasterFX.fresh(),...current}
}
function snapshotDoc(d){
 const {others,...current}=d;return {...copy(current),others:others||[]}
}
const initial=()=>({title:'Новый проект',soundName:'Звук 1',soundIndex:0,others:[],fx:MasterFX.fresh(),seam:false,seamAuto:true,seamMs:320,selected:0,layers:[fresh()]});
let doc=initial(),undoStack=[],redoStack=[],clean=stamp(),transaction=null,comparing=false,advanced=false,likes=new Set(),favorites=false,family=-1,wide=false,zoom=1;
try{likes=new Set(JSON.parse(localStorage.getItem('mf-stars')||'[]'))}catch{}
const active=()=>doc.layers[doc.selected];
function stamp(d=doc){
 const parts=projectSounds(d).map((s,i)=>{
  if(i!==d.soundIndex&&soundPrints.has(s))return soundPrints.get(s);
  const mark=JSON.stringify([s.name,s.seam,s.seamAuto,s.seamMs,s.fx,s.layers]);
  if(i!==d.soundIndex)soundPrints.set(s,mark);
  return mark
 });
 return '['+JSON.stringify(d.title)+','+parts.join(',')+']'
}
function dirty(){return stamp()!==clean}
function updateHistory(){
 $('#undo').disabled=!undoStack.length;$('#redo').disabled=!redoStack.length;
 $('#name b').textContent=doc.title;$('#name').classList.toggle('changed',dirty());
 $('#undo').title=undoStack.length?'Отменить · '+undoStack.at(-1).before.soundName+' · Ctrl + Z':'Отменить · Ctrl + Z';
 $('#redo').title=redoStack.length?'Повторить · '+redoStack.at(-1).after.soundName+' · Ctrl + Y':'Повторить · Ctrl + Y';
 $('#compare').disabled=JSON.stringify(tone(active()))===JSON.stringify(tone(active().origin));
}
function begin(){if(!transaction)transaction=snapshotDoc(doc);comparing=false}
function commit(){
 if(transaction&&stamp(transaction)!==stamp(doc)){
  undoStack.push({before:transaction,after:snapshotDoc(doc)});if(undoStack.length>80)undoStack.shift();redoStack.length=0;
 }
 transaction=null;updateHistory()
}
function edit(fn,audition=false){commit();begin();fn(active());commit();refresh(audition)}
function historyMove(from,to){
 commit();if(!from.length)return;
 const step=from.pop(),next=from===undoStack?step.before:step.after;
 const switching=next.soundIndex!==doc.soundIndex||next.others.length!==doc.others.length;
 const resume=switching&&!!voice;
 if(switching){pause(true);if(wide)closeModal()}
 to.push(step);doc=snapshotDoc(next);comparing=false;refresh(resume)
}
function star(p){starSource(p)}
function choose(p){
 if(active().source){selectSource('voice-'+p);return}
 if(active().preset===p){comparing=false;syncSound(true);return}
 edit(l=>{let base=standard(p);
 if(l.live||takes.has(l.recording)){base.mix=l.mix;if(l.mix||takes.has(l.recording)){base.recording=l.recording;base.grain=l.grain}}
 Object.assign(l,base,{origin:base,basis:base,batch:0,mute:false})},true);
}
function changeAction(a){if(a===active().action&&!active().drawn&&active().cycleShape==='gesture'){syncSound(true);return}
 edit(l=>{if(!l.drawn&&Math.abs(l.duration-defaultTime[l.action])<.0001&&!l.fi&&!l.fo)l.duration=defaultTime[a];l.action=a;l.cycleShape='gesture';l.path=templatePath(a);l.drawn=false;l.mute=false},true)}
function shift(o,delta){let t=tone(o);for(let k in delta){let r=k==='pitch'?24:k==='formant'?12:0;t[k]=clamp(t[k]+delta[k],-r,r||100)}return t}
function choices(l){
 if(l.source)return sourceChoices(l);
 const a=l.basis,b=l.batch;
 const specs=b?[['Бархатный',{air:-8,roughness:-24,power:-10,formant:-3}],['Тяжёлый',{size:24,pitch:-2,power:17}],['Дикий',{tension:25,vibrato:28,mix:17,power:14,roughness:19}],['Чужой',{size:-13,grain:46,formant:5,pitch:-4,air:12}]]:
 [['Основной',{}],['Глубже',{size:24,pitch:-2,formant:-2,roughness:-10}],['Яростнее',{power:21,tension:32,roughness:30,vibrato:14,mix:-8}],['Мягче',{roughness:-30,air:-8,power:-20,tension:-16,mix:7,formant:-3}]];
 return specs.map(([name,delta],i)=>{let x=shift(a,delta);if(b||i)x.seed=1+((a.seed+b+i*1789)%999999);return {name,x}})
}
function applyOption(i){let x=choices(active())[i].x;edit(l=>Object.assign(l,x,{mute:false}),true)}
function amplitudeContour(pcm,points){
 if(!points||points.every(v=>v===100))return pcm;
 const result=new Float32Array(pcm.length);
 for(let i=0;i<pcm.length;i++){
   const x=8*i/(pcm.length-1),k=Math.min(7,Math.floor(x)),t=x-k;
   const level=points[k]+(points[k+1]-points[k])*t*t*(3-2*t);
   result[i]=pcm[i]*level*.01
 }
 return result
}
function sourcePCM(layer,wrap,plan){
 if(!layer.live){
  const classic=ForgeDSP.render(layer,layer.mix>0?sample(layer.recording):null,wrap);
  return wrap?Seam.blend(classic,plan.ms):classic
 }
 const l=wrap?{...layer,path:linkedPath(layer,true,plan),bend:closeContour(layer.bend,plan.ratio)}:{...layer,path:sourceGesture(layer,plan)};
 const synth=l.source?ForgeSources.render(l,wrap?plan.ms:0):wrap?LiveDSP.loop(l,plan.ms):LiveDSP.render(l,false);
 if(!l.mix)return synth;
 // Stretch first. Finish the recording's own seam before mixing the two
 // sources, so a phase jump in a sample cannot disturb a periodic voice.
 let field=ForgeDSP.render({...l,mix:100,gesture:0},sample(l.recording),wrap);
 if(wrap)field=Seam.blend(field,plan.ms);
 const a=Math.cos(l.mix*Math.PI/200),b=Math.sin(l.mix*Math.PI/200);
 let p=1;
 for(let i=0;i<synth.length;i++){
   let t=i/(synth.length-1);
   while(p<l.path.length-1&&l.path[p][0]<t)p++;
   let u=l.path[p-1],v=l.path[p],w=(t-u[0])/(v[0]-u[0]),pressure=u[1]+(v[1]-u[1])*w,jaw=u[2]+(v[2]-u[2])*w;
   // Keep the recording's own dynamics. Zero pressure still means silence.
   if(l.steady)synth[i]=synth[i]*a+field[i]*b*clamp((pressure-.01)*23,0,1);
   else synth[i]=synth[i]*a+field[i]*b*Math.min(1,1.35*pressure)*(.72+.38*jaw)
 }
 return synth
}
function render(l,plan=loopPlan()){
 const wrap=spansCycle(l,plan);
 let key=JSON.stringify([tone(l),l.duration,l.action,l.live,!!l.steady,l.live&&sourceGesture(l,plan),wrap&&plan.ms]);
 if(!dspCache.has(key)){
  let wave=sourcePCM(l,wrap,plan);
  wave=wrap?amplitudeContour(loopColor(wave,l,plan.ms),closeContour(l.amp,plan.ratio)):amplitudeContour(colorVoice(wave,l,false),l.amp);
  if(dspCache.size>=48)dspCache.delete(dspCache.keys().next().value);
  dspCache.set(key,wave);
 }
 return dspCache.get(key)
}
function fade(x,b){return Math.pow(Math.sin(Math.PI*.5*clamp(x,0,1)),b)}
function mix(layers,enabled=doc.seam,settings=doc){
 return MasterFX.process(dryMix(layers,enabled,settings),settings.fx,enabled)
}
function dryMix(layers,enabled=doc.seam,settings=doc){
 let plan=loopPlan(layers,enabled,settings),n=plan.frames,joinMix=false;
 let buf=new Float32Array(n);
 for(let l of layers){
  if(l.mute||!l.level)continue;
  let a=render(l,plan),start=Math.round(l.offset*sr),f=l.fi*sr,t=l.fo*sr;
  if((!start||start+a.length===n)&&(!spansCycle(l,plan)||f||t))joinMix=true;
  for(let i=0;i<a.length;i++){
    let g=i<f?fade(i/f,l.bi):a.length-i-1<t?fade((a.length-i-1)/t,l.bo):1;
    buf[start+i]+=a[i]*g*l.level*.01;
  }
 }
 if(plan.enabled&&joinMix)buf=Seam.blend(buf,plan.ms);
 let peak=0;for(let x of buf)peak=Math.max(peak,Math.abs(x));
 if(peak>.976){let s=.976/peak;for(let i=0;i<n;i++)buf[i]*=s}
 return buf
}
function wav(a){
 let out=new Uint8Array(a.length*2+44),d=new DataView(out.buffer);
 let tag=(i,s)=>[...s].forEach((c,j)=>out[i+j]=c.charCodeAt(0)),u=(i,v)=>d.setUint32(i,v,true),w=(i,v)=>d.setUint16(i,v,true);
 tag(0,'RIFF');u(4,out.length-8);tag(8,'WAVEfmt ');u(16,16);w(20,1);w(22,1);u(24,sr);u(28,2*sr);w(32,2);w(34,16);tag(36,'data');u(40,a.length*2);out.set(pack16(a),44);return out
}
