for(let i of $$('i[i]'))i.outerHTML=I(i.getAttribute('i'));
function displayTheme(){
 const mode=document.documentElement.dataset.theme,dark=mode==='dark';
 const b=$('#themeToggle');
 b.innerHTML=I(dark?'sun':'moon',19);
 b.title=dark?'Включить светлую тему':'Включить тёмную тему';
 b.setAttribute('aria-label',b.title);
 window.forgePortable?.theme(mode)
}
displayTheme();
$('#themeToggle').onclick=()=>{
 const root=document.documentElement;
 root.dataset.theme=root.dataset.theme==='dark'?'light':'dark';
 try{localStorage.setItem('mf-theme',root.dataset.theme)}catch{}
 displayTheme();
 drawTracks()
};
window.addEventListener('forge-busy',e=>notify(e.detail));
$('#q').oninput=drawShelf;
$('#likes').onclick=()=>{favorites=!favorites;drawShelf()};
$('#filter').onclick=e=>popup(e.currentTarget,['Все семейства',...families].map((n,i)=>[i-1===family?'check':'right',n,()=>{family=i-1;drawShelf()},i-1===family]));
$('#undo').onclick=()=>historyMove(undoStack,redoStack);
$('#redo').onclick=()=>historyMove(redoStack,undoStack);
$('#reset').onclick=()=>edit(l=>{Object.assign(l,l.origin);l.basis=l.origin;l.batch=0},true);
$('#roll').onclick=()=>{if(page!=='versions')tabPage('versions');edit(l=>{l.batch=uid();l.basis=tone(l)})};

$('#expand').onclick=openTracks;
$('#name').onclick=renameProject;
$('#new').onclick=()=>replaceDocument(initial());
$('#save').onclick=save;$('#open').onclick=()=>$('#import').click();
$('#import').onchange=e=>{loadFile(e.target.files[0]);e.target.value=''};
$('#audiofile').onchange=e=>{takeFile(e.target.files[0]);e.target.value=''};
$('#export').onclick=exportAudio;
$('#more').onclick=e=>popup(e.currentTarget,[['download','Текущий звук · WAV',exportAudio],['layers','Несколько звуков · WAV',exportSounds],...formatChoices()]);
$('#status').onclick=e=>popup(e.currentTarget,formatChoices());
$('#openSeries').onclick=()=>openSeries();
$('#openTakes').onclick=()=>openTakes();
setFormat(wavFormat);
$('#help').onclick=guide;
if(window.forgePortable?.agent){$('#agentSetup').hidden=false;$('#agentSetup').onclick=agentSetup}
$('#effects').onclick=openEffects;
$('#newVoices').onclick=()=>{family=family===-2?-1:-2;favorites=false;$('#q').value='';drawShelf();$('#shelf').scrollTop=0};
$('#modal').oncancel=e=>{e.preventDefault();if($('#batchCancel')){$('#batchCancel').click();return}if(rack)finishEffects(false);else if(lab)finishLab(false);else closeModal()};
document.addEventListener('pointerdown',e=>{if(!e.target.closest('#popover'))$('#popover').hidden=true});
window.addEventListener('beforeunload',e=>{if(dirty()||lab&&labChanged()||rack&&effectsChanged()){e.preventDefault();e.returnValue=true}});
window.addEventListener('keydown',e=>{
 if(e.code==='Escape'&&seamDrag){seamDrag=null;widthEnd(true);return}
 if(e.code==='Escape'&&!$('#picker').hidden){$('#popover').hidden=true;showPicker(false);return}
 if(rack){effectsKey(e);return}
 if(e.target.matches('input:not([type=range]),select,textarea'))return;
 if(stroke){if(e.code==='Escape')endStroke(true);e.preventDefault();return}
 if(!$('#picker').hidden){if(e.code==='Escape')showPicker(false);return}
 if(lab){labShortcut(e);return}
 if(gesture||transaction){if(e.ctrlKey||e.metaKey)e.preventDefault();return}
 const k=e.code,ctrl=e.ctrlKey||e.metaKey;
 if(k==='KeyW'&&!ctrl&&!e.repeat&&!e.altKey&&!$('#modal').open){e.preventDefault();startStroke(e);return}
 if(k==='Escape'){$('#popover').hidden=true;if(comparing&&!$('#modal').open)compare();return}
 if($('#modal').open&&!wide)return;
 let commands=ctrl?{KeyZ:e.shiftKey?'redo':'undo',KeyY:'redo',KeyO:'open',KeyS:'save',KeyE:'export'}:{Space:'play',Home:'rewind',KeyL:'loop',KeyA:'compare',KeyR:'roll',KeyV:'openLab',KeyF:'effects'};
 if(k==='F2'&&!ctrl&&!wide){e.preventDefault();if(!e.repeat)$('#renameSound').click();return}
 if(!ctrl&&!wide&&/^Digit[1234]$/.test(k)){e.preventDefault();if(!e.repeat)applyOption(Number(k.at(-1))-1);return}
 let id=commands[k];if(!id||wide&&!['play','rewind','undo','redo','loop'].includes(id))return;
 e.preventDefault();if(!e.repeat){$('#'+id).click();if(wide)$('#wloop').classList.toggle('on',looping)}
});
installLive();installSounds();installSources();listen();refresh();
let resizeTimer;
window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{drawScope();drawCards();drawTracks()},50)});
new ResizeObserver(()=>{drawScope()}).observe($('#scope'));
document.fonts.ready.then(()=>{drawScope();drawCards();drawTracks()});
