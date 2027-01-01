// Everything on the timeline is a Studio layer. Only the excitation and
// its dials change when selecting a different kind of sound.
const sourceGroup=l=>l.source?ForgeSources.group(l).id:'creature';
function layerTitle(l){
 if(!l.source)return names[l.preset];
 const item=ForgeSources.preset(l),g=ForgeSources.group(l);
 const modified=Object.keys(ForgeSources.options(l)).some(k=>l.source[k]!==item.params[k]);
 return modified&&g.title?g.title(l):item.title
}
const sourceId=l=>l.source?.id||'voice-'+l.preset;
const axisNames=l=>l.source?ForgeSources.axes(l):['Напор','Пасть'];
function motionId(l){
 if(!l.source||l.drawn)return '';
 return Object.keys(ForgeSources.paths).find(k=>JSON.stringify(l.path)===JSON.stringify(ForgeSources.paths[k][1]))||''
}
function performanceName(l){
 if(l.live&&l.drawn)return 'Свой жест';
 if(!l.source)return actions[l.action];
 if(l.source.mode)return ForgeSources.options(l).mode[l.source.mode];
 return ForgeSources.paths[motionId(l)]?.[0]||'Свой жест'
}
function sourceLayer(id){
 if(id.startsWith('voice-'))return fresh(+id.slice(6));
 const spec=ForgeSources.bank.get(id),l=Object.assign(fresh(),ForgeSources.defaults(id));
 l.duration=spec.duration;l.path=ForgeSources.path(spec.motion);
 l.origin=tone(l);l.basis=copy(l.origin);
 return l
}
function presetDuration(l){
 return l.source?ForgeSources.preset(l).duration:defaultTime[l.action]
}
function replaceSource(l,id,keepTiming=false){
 const next=sourceLayer(id);
 // Keep authored timing, gesture, imported takes, layer edits and curves.
 // An untouched single layer can adopt the new preset's natural duration.
 const lengthFree=!keepTiming&&!l.drawn&&!l.fi&&!l.fo&&!l.offset&&Math.abs(l.duration-presetDuration(l))<.00001;
 if(!lengthFree)next.duration=Math.max(layerMinimum(next),l.duration);
 for(const k of ['fi','fo','bi','bo','offset','level','cycleShape','cycleEdits','amp','bend'])next[k]=copy(l[k]);
 if(l.drawn){next.path=copy(l.path);next.drawn=true}
 if(l.mix||takes.has(l.recording)){
  next.recording=l.recording;next.mix=l.mix;next.grain=l.grain
 }
 if(l.steady!==undefined)next.steady=l.steady;
 if(!l.source&&!l.drawn&&!next.source){next.action=l.action;next.path=copy(l.path)}
 next.origin=tone(next);next.basis=copy(next.origin);
 return next
}
function layerField(l,k){
 return l.source&&Object.hasOwn(l.source,k)?l.source[k]:l[k]
}
function setLayerField(l,k,v){
 if(l.source&&Object.hasOwn(l.source,k))l.source={...l.source,[k]:v};
 else l[k]=v
}
function sourceControl(l,k){
 const g=ForgeSources.group(l);
 const common={
   size:['Размер','Меньше','Больше','Увеличь размер, чтобы опустить резонансы. Длина слоя не изменится.'],
   power:['Сила','Слабее','Сильнее','Усиливает возбуждение источника. Громкость слоя на шкале настраивается отдельно.'],
   roughness:['Фактура','Гладкая','Грубая','Добавляет неровности и детали поверхности.'],
   gesture:['Отклик на жест','Спокойнее','Выразительнее','Меняет, насколько сильно две оси управляют источником.'],
   sub:['Низ','Чисто','Подтон','Добавляет сигнал на октаву ниже.'],
   pack:['Ширина строя','Унисон','Разброс','Уплотняет звук несколькими расстроенными копиями.'],
   shell:['Отзвук','Сухой','Полый','Подчёркивает металлический отзвук.'],
   fang:['Насыщение','Чисто','Плотно','Уплотняет и подчёркивает гармоники.'],
   pitch:['Высота','−24','+24','Сдвиг синтеза и подмешанной записи в полутонах.',-24,24],
   mix:['Доля записи','Синтез','Запись','Подмешай запись или загрузи собственный файл.']
 };
 const overrides=typeof g.labels==='function'?g.labels(l,ForgeSources.preset(l)):g.labels;
 return overrides?.[k]||ForgeSources.fields(l)[k]||common[k]
}
function sourceMain(l){
 const spec=ForgeSources.group(l).main;
 return typeof spec==='function'?spec(l,ForgeSources.preset(l)):spec
}
function sourceVariants(l){
 const g=ForgeSources.group(l);
 const base=[
  ['Глубже','Крупнее и ниже',{size:17,pitch:-3}],
  ['Ярче','Острее и сильнее',{size:-12,power:10,pitch:3}],
  ['Мягче','Тише и глаже',{power:-16,roughness:-24}],
  ['Жёстче','Сильнее и грубее',{power:17,roughness:27}],
  ['Плотнее','Дополнительный низ',{sub:32,fang:18}],
  ['Двойник','Смещённая копия',{pack:44,shell:17}]
 ];
 return typeof g.variants==='function'?g.variants(l,base):g.variants||base
}
function variantTone(t,amounts,seed){
 const x=tone(t);
 for(const [k,d] of Object.entries(amounts)){
   if(!Number.isFinite(layerField(x,k)))continue;
   const val=layerField(x,k)+d;
   const spec=sourceControl(x,k);
   setLayerField(x,k,clamp(spec?.[6]===1?Math.round(val):val,spec?.[4]??0,spec?.[5]??100))
 }
 if(seed)x.seed=1+Math.abs(seed%999999);
 return x
}
function randomSource(t,seed){
 const deltas={};
 const rnd=ForgeSources.util.random(seed);
 for(const k of ['size','roughness','power','pitch',...Object.keys(ForgeSources.fields(t))])
  deltas[k]=Math.round((rnd()-.5)*(k==='pitch'?13:k==='power'?29:sourceControl(t,k)?.[6]===1?6:55));
 return variantTone(t,deltas,seed)
}
function sourceChoices(l){
 const list=sourceVariants(l.basis),b=l.batch;
 if(!b)return [{name:'Основной',x:tone(l.basis)},...list.slice(0,3).map(([name,,d])=>({name,x:variantTone(l.basis,d)}))];
 return ['Первый','Второй','Третий','Четвёртый'].map((name,i)=>({name,x:randomSource(l.basis,b+i*17431)}))
}
