// Use precisely the same signal, marker and safe filename for both export paths.
const formats=[[24000,16],[24000,24],[48000,16],[48000,24]];
const formatText=([hz,bits])=>hz/1000+' кГц · '+bits+' бит';
let wavFormat=0;
try{const idx=Number(localStorage.getItem('mf-wav'));if(formats[idx])wavFormat=idx}catch{}
function setFormat(idx){
 wavFormat=idx;
 try{localStorage.setItem('mf-wav',idx)}catch{}
 const label=formatText(formats[idx]);
 $('#status').innerHTML='WAV · '+label+' · Моно '+I('down',13);
 $('#export').title='Экспорт WAV · '+label+' · Ctrl + E'
}
function formatChoices(){
 return formats.map((pair,i)=>[i===wavFormat?'check':'right',formatText(pair),()=>{
  setFormat(i);notify('WAV · '+formatText(pair)+(pair[0]===48000?' · пересчёт из 24 кГц':''))
 },i===wavFormat])
}
function soundBytes(s,format=wavFormat){
 const a=soundMix(s);
 if(!audible(a))return null;
 const n=s.fx?.normal,ceiling=n&&n.mode!=='off'?10**(n.peak/20):1;
 const [rate,bits]=formats[format];
 return StudioWav.encode(a,rate,bits,!!s.seam,ceiling)
}
function wavStems(sounds){
 const safe=s=>s.normalize().replace(/[<>:"\/\\|?*\x00-\x1f]/g,'-').trim().replace(/[ .]+$/,'');
 let project=safe(doc.title)||'Проект',used=new Set();
 if(/^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])\s*\./i.test(project))project='_'+project;
 return sounds.map(s=>{
  const part=safe(s.name)||'Звук',stem=cutLabel(project,87-part.length)+' — '+part;
  let name=stem;
  for(let n=2;used.has(nameKey(name));n++){
   const suffix=' ('+n+')';name=cutLabel(stem,90-suffix.length)+suffix
  }
  used.add(nameKey(name));return name
 })
}
// Browser fallback: store PCM without recompression in a UTF-8 ZIP.
function wavArchive(files){
 const table=new Uint32Array(256),encoder=new TextEncoder();
 for(let n=0;n<256;n++){let v=n;for(let i=0;i<8;i++)v=(v>>>1)^((v&1)?0xedb88320:0);table[n]=v}
 let entries=[],directory=[],offset=0,length=0;
 const today=new Date(),date=(today.getFullYear()-1980)<<9|(today.getMonth()+1)<<5|today.getDate(),time=today.getHours()<<11|today.getMinutes()<<5|today.getSeconds()>>1;
 for(const {name,bytes} of files){
  const filename=encoder.encode(name);
  let crc=-1;for(const b of bytes)crc=(crc>>>8)^table[(crc^b)&255];crc^=-1;
  function header(central){
   const start=central?46:30,buf=new Uint8Array(start+filename.length),view=new DataView(buf.buffer);
   const u16=(i,n)=>view.setUint16(i,n,true),u32=(i,n)=>view.setUint32(i,n,true);
   u32(0,central?0x02014b50:0x04034b50);
   if(central){u16(4,20);u32(42,offset)}
   const pos=central?6:4;
   u16(pos,20);u16(pos+2,0x800);u16(pos+6,time);u16(pos+8,date);
   u32(pos+10,crc);u32(pos+14,bytes.length);u32(pos+18,bytes.length);u16(pos+22,filename.length);
   buf.set(filename,start);return buf
  }
  const a=header(false),b=header(true);
  entries.push(a,bytes);directory.push(b);offset+=a.length+bytes.length;length+=b.length
 }
 const end=new DataView(new ArrayBuffer(22));
 end.setUint32(0,0x06054b50,true);end.setUint16(8,files.length,true);end.setUint16(10,files.length,true);end.setUint32(12,length,true);end.setUint32(16,offset,true);
 return new Blob([...entries,...directory,end],{type:'application/zip'})
}
let batchBusy=false;
function stopBatch(){
 if(batchBusy==='render'){batchBusy=false;closeModal();notify('Экспорт отменён')}
}
function batchSound(s){
 const mode=$('#batchNorm').value;
 if(mode==='keep')return s;
 const normal={mode,target:+$('#batchTarget').value,peak:+$('#batchPeak').value};
 return {...s,fx:{...s.fx,normal}}
}
function exportSounds(list,backToTakes,series=false){
 if(batchBusy)return;
 pause();release();
 const native=!!window.forgePortable,sounds=Array.isArray(list)?list:projectSounds(),stems=series?sounds.map(s=>s.name):wavStems(sounds);
 const help=native?'Выбери звуки, затем папку. Если файл уже есть, к имени добавится номер.':'Браузер скачает ZIP с отдельным WAV для каждого выбранного звука.';
 modal('Экспорт звуков в WAV','<p>'+help+'</p>'+
 '<div id="batchSetup" class="row"><label>WAV · Моно<select id="batchFormat">'+formats.map((pair,i)=>'<option value="'+i+'">'+formatText(pair)+'</option>').join('')+'</select></label>'+
 '<label>Нормализация<select id="batchNorm"><option value="keep">Как в проекте</option><option value="lufs">По LUFS</option><option value="peak">По пику</option><option value="off">Отключить</option></select></label>'+
 '<label>LUFS<select id="batchTarget">'+[-30,-27,-24,-23,-21,-20,-18,-16,-14,-12,-10].map(v=>'<option>'+v+'</option>').join('')+'</select></label>'+
 '<label>Пик, дБ<select id="batchPeak">'+[-12,-9,-6,-3,-2,-1,-.5].map(v=>'<option>'+v+'</option>').join('')+'</select></label></div>'+
 '<p id="batchNote"></p><div class="row allSounds"><label class="row"><input type="checkbox" id="selectSounds" checked>Выбрать все</label><span class="spacer"></span><small>Прослушивание с обработкой</small></div><div class="soundRows">'+sounds.map((s,i)=>
  '<div class="row soundRow"><label class="row"><input type="checkbox" class="batchCheck" checked value="'+i+'"><span title="'+esc(stems[i])+'.wav">'+esc(stems[i])+'.wav</span><small>'+soundDetail(s)+'</small></label><button class="icon listenSound" title="Послушать '+esc(s.name)+'">'+I('play',16)+'</button></div>').join('')+
  '</div><p id="batchInfo" role="status" hidden></p><div class="row"><button id="batchCancel" class="box">Отмена</button><span class="spacer"></span><button class="primary" id="batchStart"></button></div>','soundDialog batchDialog');
 const setup=$$('#batchSetup select');
 const [format,norm,target,peak]=setup;
 format.value=wavFormat;target.value=-18;peak.value=-1;
 function syncBatch(){
  release();
  target.disabled=!!batchBusy||norm.value!=='lufs';
  peak.disabled=!!batchBusy||!['lufs','peak'].includes(norm.value);
  $('#batchNote').textContent=(norm.value==='keep'?'Используются настройки каждого звука.':'Громкость меняется только при экспорте.')+
   (formats[+format.value][0]===48000?' 48 кГц через пересчёт из 24 кГц.':'')
 }
 for(const select of setup)select.onchange=()=>{if(select===format)setFormat(+format.value);syncBatch()};
 syncBatch();
 $$('.listenSound').forEach((b,i)=>b.onclick=()=>preview(soundMix(batchSound(sounds[i])),b));
 const boxes=$$('.batchCheck'),all=$('#selectSounds'),button=$('#batchStart'),cancel=$('#batchCancel'),info=$('#batchInfo');
 const indices=()=>boxes.filter(c=>c.checked).map(c=>+c.value);
 function count(){
  const n=indices().length;
  all.checked=n===boxes.length;all.indeterminate=n>0&&n<boxes.length;
  button.disabled=!n||!!batchBusy;
  button.innerHTML=I(native?'folder':'download',17)+(native?'Выбрать папку':'Скачать ZIP')+' · '+n
 }
 function lock(value){
  batchBusy=value;
  for(const el of [all,...boxes,...setup,...$$('.listenSound')])el.disabled=!!value;
  syncBatch();
  $('#dismiss').disabled=cancel.disabled=value==='save';
  count()
 }
 function report(msg,error=false){
  info.hidden=false;info.classList.toggle('warning',error);info.textContent=msg
 }
 all.onchange=()=>{for(const box of boxes)box.checked=all.checked;count()};
 for(const box of boxes)box.onchange=count;
 count();
 if(backToTakes)cancel.textContent=series?'Назад к серии':'Назад к дублям';
 cancel.onclick=()=>{
  if(batchBusy==='save')return;
  if(batchBusy)stopBatch();else closeModal();
  if(backToTakes)backToTakes()
 };
 $('#dismiss').onclick=cancel.onclick;
 button.onclick=async()=>{
  if(batchBusy)return;
  const selected=indices();if(!selected.length)return;
  release();lock('render');
  try{
   const files=[],silent=[];
   for(const i of selected){
    report('Подготовка WAV · '+(files.length+silent.length+1)+' из '+selected.length+' · '+sounds[i].name);
    await new Promise(resolve=>setTimeout(resolve,12));
    if(!batchBusy||!button.isConnected)return;
    const bytes=soundBytes(batchSound(sounds[i]),+format.value);
    if(!bytes){silent.push(sounds[i].name);continue}
    const name=stems[i]+'.wav';
    files.push({name,bytes})
   }
   if(silent.length){
    lock(false);report('Тишина в звуках «'+silent.join('», «')+'». Сними с них отметки или проверь громкость. Файлы пока не записаны.',true);return
   }
   if(native){
    lock('save');report('Выбери папку для WAV');
    const api=window.forgePortable;
    let detail=await api.begin(files.length),written=0;
    try{
     while(detail.status==='ready'&&written<files.length){
      const {name,bytes}=files[written];
      report('Запись WAV · '+(written+1)+' из '+files.length);
      detail=await api.write(written,name,bytes);
      if(detail.status!=='error')written++
     }
    }catch{
     api.cancel();
     detail={status:'error',count:written,error:'Не удалось передать WAV.'}
    }
    window.dispatchEvent(new CustomEvent('forge-wavs',{detail}))
   }else{
    const archive=wavArchive(files);
    download(doc.title+' — WAV',archive,'.zip');lock(false);closeModal()
   }
  }catch{lock(false);report('Не удалось подготовить WAV. Выбери меньше звуков и попробуй снова.',true)}
 };
 window.onBatchResult=detail=>{
  if(batchBusy!=='save'||!button.isConnected)return;
  const {status,count,folder,error}=detail;
  lock(false);
  if(status==='saved'){closeModal();notify('Сохранено WAV · '+count+' · '+folder)}
  else if(status==='cancelled')info.hidden=true;
  else report('Записано WAV · '+(count||0)+'. '+(error||'Не удалось сохранить файлы. Проверь доступ к папке.'),true)
 }
}
window.addEventListener('forge-wavs',e=>window.onBatchResult?.(e.detail));
