// Empty lanes use the corresponding manual setting. Positions follow the dry mix.
const fxLanes={
 amount:{name:'Сила эффекта',min:0,max:100,low:0,high:95,unit:'%',hint:'Кривая задаёт силу обработки вместо регулятора «Сила».'},
 gain:{name:'Громкость',min:-18,max:6,low:-15,high:0,unit:'дБ',hint:'Кривая заменяет «Выход». Для тихого начала выбери «Подъём».'},
 tone:{name:'Яркость',min:-12,max:12,low:-7,high:7,unit:'дБ',hint:'Подними кривую для ясного верха или опусти для тёмного голоса.'}
};
function automationPanel(){
 return '<div class="row fxTabs"><button id="fxStatic" aria-pressed="true">Эффект и EQ</button><button id="fxAutomate">'+I('curve',16)+'Автоматизация и нормализация</button></div>'+
 '<div id="fxAutoPanel" hidden><section><div class="row fxHeading"><h3>Автоматизация</h3><span class="spacer"></span><select id="fxSceneList" aria-label="Эффект">'+MasterFX.presets.map(p=>'<option value="'+p.id+'">'+esc(p.name)+'</option>').join('')+'</select></div>'+
 '<div class="row fxPick">'+Object.keys(fxLanes).map(k=>'<button data-lane="'+k+'">'+fxLanes[k].name+'</button>').join('')+
 '<span class="spacer"></span><button id="fxLaneOff" title="Отключить выбранную кривую и вернуть ручную настройку">'+I('reset',14)+'Сбросить</button></div>'+
 '<div id="fxPlot"><canvas id="fxLine" aria-label="График автоматизации"></canvas><i id="fxCursor"></i></div>'+
 '<div class="row fxShape">'+['Ровно','Подъём','Спад','Волна','Пульс'].map((x,i)=>'<button data-shape="'+i+'">'+x+'</button>').join('')+'<span class="spacer"></span><output id="fxCoord"></output></div>'+
 '<p id="fxTip"></p><small>Щелчок добавит точку. Перетащи её мышью или удали правой кнопкой.</small></section>'+
 '<section class="fxBands"><div class="row fxHeading"><h3>Нормализация</h3></div>'+
 '<div class="row fxPick"><button data-normal="off">Выкл.</button><button data-normal="lufs">По LUFS</button><button data-normal="peak">По пику</button></div>'+
 '<p id="normalHint"></p>'+
 '<label class="fxSlider"><b>Цель</b><input type="range" min="-30" max="-10" step=".5" id="normalTarget"><output></output></label>'+
 '<label class="fxSlider"><b>Пик</b><input type="range" min="-12" max="-.5" step=".5" id="normalPeak"><output></output></label>'+
 '<div id="fxMeters"><span>Уровень</span><span>До</span><span>После</span><span>LUFS</span><b></b><b></b><span>Пик · дБFS</span><b></b><b></b></div>'+
 '<p id="fxResult" role="status"></p></section></div>'
}
function curvePoints(){
 const k=rack.lane,val=rack.fx[k]??0,a=rack.fx.automation[k];
 if(!a.length)return [[0,val],[1,val]];
 if(doc.seam)return [...a.slice(0,-1),[1,a[0][1]]];
 return a
}
function bindAutomation(){
 rack.lane=rack.fx.preset==='clean'?'gain':'amount';
 const page=on=>{
  $('#fxAutoPanel').hidden=!on;$('.fxColumns').hidden=on;
  $('#fxStatic').ariaPressed=!on;$('#fxAutomate').ariaPressed=on;
  updateFxControls();updateTime()
 };
 $('#fxStatic').onclick=()=>page(false);$('#fxAutomate').onclick=()=>page(true);
 $('#fxSceneList').onchange=e=>fxChoose(f=>{f.preset=e.target.value;if(f.preset!=='clean'&&!f.amount)f.amount=60});
 for(const b of $$('[data-normal]'))b.onclick=()=>fxChoose(f=>f.normal.mode=b.dataset.normal);
 for(const [id,key] of [['normalTarget','target'],['normalPeak','peak']]){
  const el=$('#'+id);el.oninput=()=>fxEdit(f=>f.normal[key]=+el.value);el.onchange=()=>fxCommit(true)
 }
 for(const b of $$('[data-lane]'))b.onclick=()=>{rack.lane=b.dataset.lane;$('#fxCoord').textContent='';updateAutomation()};
 $('#fxLaneOff').onclick=()=>fxChoose(f=>f.automation[rack.lane]=[]);
 for(const b of $$('[data-shape]'))b.onclick=()=>fxChoose(f=>{
  const k=rack.lane,{low:l,high:h}=fxLanes[k],base=f[k]??0;
  const patterns=[[[0,base],[1,base]],doc.seam?[[0,l],[.8,h],[1,l]]:[[0,l],[1,h]],
   doc.seam?[[0,h],[.8,l],[1,h]]:[[0,h],[1,l]],[[0,l],[.5,h],[1,l]],[[0,l],[.2,h],[.45,l],[.65,h],[1,l]]];
  f.automation[k]=patterns[+b.dataset.shape]
 });
 bindFxLine()
}
function updateAutomation(){
 const {lane:k,fx:f}=rack,n=f.normal;
 $('#fxAutomate').classList.toggle('used',Object.values(f.automation).some(a=>a.length)||n.mode!=='off');
 if($('#fxAutoPanel').hidden)return;
 $('#fxSceneList').value=f.preset;
 for(const b of $$('[data-lane]')){
  b.ariaPressed=b.dataset.lane===k;
  b.classList.toggle('used',!!f.automation[b.dataset.lane].length)
 }
 $('#fxLaneOff').disabled=!f.automation[k].length;
 const clean=k==='amount'&&f.preset==='clean';
 $('#fxTip').textContent=clean?'Выбери эффект в списке сверху, чтобы услышать эту кривую.':doc.seam?'Цикл включён. Первая и последняя точки движутся вместе.':fxLanes[k].hint;
 $('#fxTip').classList.toggle('warn',clean);
 for(const b of $$('[data-normal]'))b.ariaPressed=b.dataset.normal===n.mode;
 $('#normalHint').textContent={
  off:'Сравни громкость и пики готового микса. Для набора звуков выбери «По LUFS».',
  lufs:'Выравнивает воспринимаемую громкость с учётом предела пиков.',
  peak:'Самая громкая точка достигнет заданного пика. Динамика сохранится.'
 }[n.mode];
 for(const [id,num,unit,off] of [['normalTarget',n.target,' LUFS',n.mode!=='lufs'],['normalPeak',n.peak,' дБ',n.mode==='off']]){
  const el=$('#'+id);el.value=num;el.disabled=off;rangeStyle(el);
  el.nextElementSibling.textContent=off?'—':dbLabel(num)+unit
 }
 drawAutomation()
}
function updateMeters(s){
 const label=v=>Number.isFinite(v)?v.toFixed(1).replace('.',','):'—';
 const vals=[s.beforeLUFS,s.afterLUFS,s.beforePeak,s.afterPeak];
 $$('#fxMeters b').forEach((el,i)=>el.textContent=label(vals[i]));
 const result=$('#fxResult');
 result.classList.toggle('warn',!!s.limited);
 result.textContent=rack.bypass?'Сейчас звучит чистый микс.':!Number.isFinite(s.beforePeak)?'В миксе тишина.':
  (rack.fx.normal.mode==='off'?'Без нормализации':'Усиление '+dbLabel(Math.round(s.appliedDb*10)/10)+' дБ')+
  (s.limited?' · цель ограничена пиком':'')+(pcm.length<.4*sr?' · короткий звук, LUFS приблизительно':'')
}
function plotScale(w,h){
 const {min,max}=fxLanes[rack.lane];
 return {x:t=>38+t*(w-54),y:v=>16+(max-v)*(h-43)/(max-min),
  time:x=>clamp((x-38)/(w-54),0,1),value:y=>clamp(max-(y-16)*(max-min)/(h-43),min,max)}
}
function drawAutomation(){
 const el=$('#fxLine');if(!el||$('#fxAutoPanel').hidden)return;
 const {w,h,c}=fitCanvas(el);if(!c)return;
 const {min,max}=fxLanes[rack.lane],{x,y}=plotScale(w,h),a=curvePoints(),active=rack.fx.automation[rack.lane].length;
 const end=rack.dry.length/sr;
 c.font='11px "Segoe UI",sans-serif';c.textBaseline='middle';
 for(let i=0;i<5;i++){
  const t=i/4,v=min+(max-min)*t;
  c.fillStyle='#bad6c82b';c.fillRect(38,y(v),w-54,1);c.fillRect(x(t),16,1,h-43);
  c.fillStyle='#aec6bb';c.textAlign='right';c.fillText(String(v),30,y(v));
  c.textAlign=i===4?'right':'center';c.fillText(fmt(t*end)+' с',x(t),h-12)
 }
 // Cache the dry waveform envelope. A drag only redraws the visible columns.
 if(rack.peaks?.length!==w-54){
  const peaks=rack.peaks=new Float32Array(w-54),dry=rack.dry;
  for(let i=0;i<dry.length;i++){const j=Math.floor(i*peaks.length/dry.length);peaks[j]=Math.max(peaks[j],Math.abs(dry[i]))}
 }
 c.fillStyle='#6ebba845';
 rack.peaks.forEach((v,i)=>c.fillRect(38+i,(h-11-v*(h-43))/2,1,v*(h-43)));
 c.beginPath();for(let j=0;j<=w;j++)c.lineTo(x(j/w),y(MasterFX.at(a,j/w,0)));
 c.strokeStyle=active?'#97ebbf':'#b0c2ba';c.lineWidth=2.3;if(!active)c.setLineDash([5,4]);c.stroke();c.setLineDash([]);
 for(const [t,v] of a){
  c.beginPath();c.arc(x(t),y(v),5.5,0,Math.PI*2);c.fillStyle='#1b3d34';c.fill();c.stroke()
 }
}
function bindFxLine(){
 const el=$('#fxLine');
 const point=e=>{
  const b=el.getBoundingClientRect(),p=plotScale(b.width,b.height),x=e.clientX-b.left,y=e.clientY-b.top;
  const t=Math.round(p.time(x)*10000)/10000,v=Math.round(p.value(y)*(rack.lane==='amount'?1:2))/(rack.lane==='amount'?1:2);
  return {t,v,hit:curvePoints().findIndex(([a,b])=>Math.hypot(p.x(a)-x,p.y(b)-y)<11)}
 };
 const show=({t,v})=>$('#fxCoord').textContent=fmt(t*rack.dry.length/sr)+' с · '+dbLabel(v)+' '+fxLanes[rack.lane].unit;
 el.onpointermove=e=>show(point(e));
 el.onpointerleave=()=>$('#fxCoord').textContent='';
 el.oncontextmenu=e=>{
  e.preventDefault();const {hit}=point(e),a=copy(curvePoints());
  if(hit>0&&hit<a.length-1)fxChoose(f=>{a.splice(hit,1);f.automation[rack.lane]=a})
 };
 el.onpointerdown=e=>{
  if(e.button||!e.isPrimary)return;
  const k=rack.lane,a=copy(curvePoints()),{t,v,hit}=point(e);
  let i=hit;
  if(i<0)i=a.findIndex(([u])=>Math.abs(t-u)<.005);
  if(i<0){
   if(a.length>=64){$('#fxTip').textContent='Предел в 64 точки. Удали лишнюю правой кнопкой.';return}
   i=a.findIndex(([u])=>u>t);a.splice(i,0,[t,v])
  }
  const last=a.length-1;
  const move=ev=>{
   if(!rack||rack.lane!==k)return;
   const {t,v}=point(ev);
   if(i>0&&i<last){
    const lo=a[i-1][0]+.001,hi=a[i+1][0]-.001;
    if(lo<=hi)a[i][0]=clamp(t,lo,hi)
   }
   a[i][1]=v;if(doc.seam&&(i===0||i===last))a[0][1]=a[last][1]=v;
   show({t:a[i][0],v});fxEdit(f=>f.automation[k]=copy(a))
  };
  el.setPointerCapture(e.pointerId);el.onpointermove=move;
  if(hit<0)move(e);
  el.onlostpointercapture=()=>{el.onpointermove=ev=>show(point(ev));if(rack?.entry)fxCommit(true)}
 }
}
