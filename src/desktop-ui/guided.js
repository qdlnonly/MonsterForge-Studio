function steer(){
 const steps=[
  ['size','Сделать крупнее','Поднять размер и опустить резонансы. Длина останется прежней.',{size:18,formant:-2}],
  ['roughness','Убрать скрип','Снизить хрип и напряжение связок. Немного приглушить запись, если она преобладает.',{roughness:-28,tension:-16,mix:active().mix>65?-18:0}],
  ['breath','Убрать шипение','Уменьшить воздух и долю записи. Если это дыхание, попробуй также сменить действие на рык.',{air:-25,mix:-14}],
  ['power','Усилить угрозу','Добавить напор и чуть больше хрипа, сделать голос ниже.',{power:17,roughness:10,pitch:-2}],
  ['paw','Больше животного','Увеличить долю выбранной записи. Уменьшить дробление на зёрна.',{mix:23,grain:-16}],
  ['growl','Сделать голос ровнее','Снизить дрожание, напряжение и рассеивание фрагментов записи.',{vibrato:-30,tension:-14,grain:-15}]
 ];
 modal('Что крутить?', '<p>Выбери цель, чтобы изменить только выбранный слой и сразу услышать результат. Шаг можно отменить через Ctrl + Z.</p><div class="goals">'+steps.map(([icon,name,h,d],i)=>{
  let l=active(),next=shift(l,d),keys=Object.keys(d).filter(k=>l[k]!==next[k]);
  let effect=keys.map(k=>props[k][0]+' '+unit(k,next[k])).join(' · ');
  return '<button class="box goal" '+(!keys.length?'disabled':'')+'>'+I(icon,21)+'<div><b>'+name+'</b><small>'+h+'</small><small class="values">'+(effect||'Достигнут предел')+'</small></div>'+I('play',14)+'</button>'
 }).join('')+'</div>','assistance');
 $$('.goal').forEach((b,i)=>b.onclick=()=>{closeModal();edit(l=>{Object.assign(l,shift(l,steps[i][3]));l.mute=false;if(!l.level)l.level=80},true)})
}
const tipArea=$('#hotkeys'),tipBase=tipArea.innerHTML;
document.addEventListener('pointerover',e=>{
 let target=e.target.closest('.knob');
 if(target&&target.closest('#tools'))tipArea.textContent=knobSpec(target.dataset.key)[4];else if(!tipArea.querySelector('kbd'))tipArea.innerHTML=tipBase
})
