// An immutable source + a seed + a row number are enough to rebuild a take.
// Give each dial its own sequence so locking one never reshuffles the others.
const ForgeSeries=(()=>{
 const {max,min,round,ceil,floor,imul}=Math;
 const trim=(n,d=4)=>Math.round(n*10**d)/10**d;
 const isFoot=l=>l.source&&ForgeSources.preset(l).kind==='foot';
 const motionName=l=>isFoot(l)?({step:'step',walk:'walk',run:'run',slide:'slide'})[l.source.mode]+'_'+l.source.surface:'';
 function prefix(name){
  let s=String(name).normalize().replace(/[<>:"/\\|?*\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069\ud800-\udfff]+/gu,'-').trim().replace(/[ ._]+$/,'');
  if(/^(?:CON|PRN|AUX|NUL|CLOCK\$|CONIN\$|CONOUT\$|(?:COM|LPT)[0-9¹²³]) *(?:\.|$)/i.test(s))s='_'+s;
  return cutLabel(s,61)||'sound'
 }
 const named=(s,i)=>prefix(s)+'_'+String(i+1).padStart(2,'0');
 function dial(l,k){
  if(k==='seed')return {key:k,name:'Зерно синтеза',hint:'Новая последовательность мелких деталей у каждого варианта.',max:1,step:1,unit:'',initial:1};
  const spec=knobSpec(k,l)||designControls[k];
  const [name,low,high,,help,lo=0,hi=100,step=1,unit=' %']=spec;
  const design=!props[k]&&!l.source?designControls[k]:null;
  const meta={key:k,name,min:design?.[4]??lo,limit:design?.[5]??hi,hint:design?.[3]||help};
  // Strength is relative to the original setting. Pitch is a frequency
  // ratio, independent of whether the source starts above or below 0 st.
  if(k==='pitch')return {...meta,unit:' %',max:50,step:1,initial:5,hint:'Изменение частоты в процентах. Например, 5 % от 200 Гц дают 190–210 Гц.'};
  if(k==='power'||k==='duration')return {...meta,unit:' %',max:100,step:1,initial:k==='power'?15:8,hint:'От исходного значения в процентах. '+help};
  if(k==='offset'||k==='fi'||k==='fo')return {...meta,unit:' с',max:2,step:.01,initial:.1};
  if(k==='bi'||k==='bo')return {...meta,unit:'',max:3.8,step:.05,initial:.3};
  if(meta.min<0)return {...meta,unit:' пт',max:12,step:1,initial:2};
  const range=meta.limit-meta.min;
  return {...meta,unit:unit===' %'?' п.':unit,max:range,step:1,initial:k==='contact'?30:max(1,round(range*.1))}
 }
 function keys(l,loop){
  const tone=l.source?Object.keys(ForgeSources.fields(l)):['air','vibrato','tension','formant','inertia','threshold','cavity','morph','chest','split','f1','f2','f3'];
  const synth=l.mix!==100;
  const common=['pitch',...(!loop?['duration']:[]),'level','mix',...(l.mix>0?['grain']:[]),'sub','pack','shell','fang'];
  const extra=synth?['power','size','roughness',...tone,'gesture']:[];
  return [...new Set([...extra,...common,'seed',...(!loop?['offset','fi','fo','bi','bo']:[])])]
 }
 const focusKeys=['power','pitch','duration','contact','seed'];
 function controls(sound,target=sound.selected){
  const layers=target===-1?sound.layers:[sound.layers[target]];
  if(!layers[0])throw Error('Нет такого слоя');
  const available=layers.map(l=>keys(l,sound.seam));
  const options=available[0].filter(k=>available.every(all=>all.includes(k)));
  const dials=[...focusKeys,...options.filter(k=>!focusKeys.includes(k))].filter(k=>options.includes(k));
  return dials.map(k=>{
   const d=dial(layers[0],k);
   if(target===-1){
    const labels={power:'Сила',size:'Размер',roughness:'Фактура',contact:'Точка контакта'};
    if(labels[k])d.name=labels[k];
    if(k==='duration')d.min=Math.max(...layers.map(layerMinimum));
   }
   return d
  })
 }
 function settings(sound,target=sound.selected){
  const l=sound.layers[target===-1?sound.selected:target];
  const options=controls(sound,target);
  const preset=motionName(l);
  const starts=options.filter(d=>focusKeys.includes(d.key)&&(d.key!=='contact'||!!preset||sourceGroup(l)==='material'));
  return {target,count:preset?30:8,seed:uid(),prefix:preset||prefix(/^Звук \d+$/.test(sound.name)?layerTitle(l):sound.name),
    ranges:Object.fromEntries(starts.map(d=>[d.key,d.initial]))}
 }
 function stream(seed,index,key){
  let n=imul(seed,0x71e35a7d)^imul(index+1,0x67fb6505);
  for(let i=0;i<key.length;i++)n=imul(n^key.charCodeAt(i),16777619);
  return ForgeSources.util.random(n)()
 }
 function variation(source,opts,index,available=controls(source,opts.target)){
  const s=copy(source);
  s.name=named(opts.prefix,index);
  const delta=k=>(2*stream(opts.seed,index,k)-1)*(opts.ranges[k]||0);
  for(const [i,l] of s.layers.entries()){
   if(opts.target!==-1&&i!==opts.target)continue;
   const before=source.layers[i];
   for(const d of available){
    const k=d.key,r=opts.ranges[k];
    if(!r)continue;
    const init=layerField(before,k);
    if(k==='seed'){
     // 104729 is coprime to 999999, giving different seeds for all 64 rows.
     l.seed=1+(floor(stream(opts.seed,i,'seed')*999999)+index*104729)%999999;
    }else if(k==='duration'){
     const left=max(layerMinimum(l),init*(1-r/100),l.fi+l.fo);
     const right=min(6,init*(1+r/100));
     l.duration=clamp(round(24000*init*(1+delta(k)/100)),ceil(left*24000-1e-7),floor(right*24000+1e-7))/24000;
     if(l.duration+1e-8<left||l.duration>right+1e-8)l.duration=init;
    }else if(k==='pitch'){
     const semitones=12*Math.log2(1+delta(k)/100);
     l.pitch=clamp(trim(init+Math.trunc(semitones*10000)/10000,6),-24,24)
    }else if(k==='power'){
     l.power=clamp(trim(init*(1+delta(k)/100)),max(0,init*(1-r/100)),min(100,init*(1+r/100)))
    }else{
     let value=init+delta(k);
     if(d.step>=1)value=round(value);
     else value=trim(value,3);
     const cap=k==='fi'?l.duration-l.fo:k==='fo'?l.duration-l.fi:d.limit;
     setLayerField(l,k,clamp(value,d.min,max(d.min,cap)))
    }
   }
   l.basis=tone(l);l.batch=0
  }
  return s
 }
 function generate(source,opts){
  if(!Number.isInteger(opts.count)||opts.count<1||opts.count>64)throw Error('Число вариантов от 1 до 64');
  if(!Number.isInteger(opts.seed)||opts.seed<1||opts.seed>999999)throw Error('Код серии от 1 до 999999');
  if(!Number.isInteger(opts.target)||opts.target< -1||opts.target>=source.layers.length)throw Error('Нет такого слоя');
  const list=controls(source,opts.target);
  for(const [k,v] of Object.entries(opts.ranges)){
   const d=list.find(o=>o.key===k);
   if(!d||!Number.isFinite(v)||v<0||v>d.max||(d.key==='seed'&&!Number.isInteger(v)))throw Error('Недопустимый разброс · '+k)
  }
  if(!Object.values(opts.ranges).some(Boolean))return [];
  return Array.from({length:opts.count},(_,index)=>variation(source,opts,index,list))
 }
 function projectNames(items,project){
  const used=new Set(project.map(s=>nameKey(s.name)));
  return items.map(s=>{
   let name=s.name;
   for(let n=2;used.has(nameKey(name));n++){
    const end=' ('+n+')';name=cutLabel(s.name,64-end.length)+end
   }
   used.add(nameKey(name));
   return {...s,name}
  })
 }
 return {settings,controls,generate,projectNames,prefix}
})();
