from pathlib import Path
import shutil
root=Path(__file__).parent.resolve()
test=root.parent/'desktop-native-test'
test.mkdir(exist_ok=True)
for p in (root.parent/'desktop-host/test').iterdir():
 if p.is_file() and p.suffix in ['.exe','.dll']:shutil.copy2(p,test/p.name)
doc=(root.parent/'desktop-preview/index.html').read_text('utf8')
code=(root/'auto.test').read_text("utf-8-sig").replace("tests++","tests++;log('PASS '+t)")
controls="""<script>
function log(x){chrome.webview.postMessage(String(x))}
let step=0;
function nextDownload(){
 if(step===0){doc.title='Тест';$('#save').click()}
 if(step===1)$('#export').click();
 if(step===2){doc.title='Отмена';$('#save').click()}
 step++
}
window.addEventListener('forge-download',e=>{
 if(e.detail.name==='A.forge')return;
 log('DOWNLOAD '+JSON.stringify(e.detail)+' dirty '+dirty());
 if(step<3)setTimeout(()=>log('next'),100);
 else setTimeout(async()=>{
  doc.title='Новый проект';clean=stamp();
  try{"""+code+"""
  log(document.title);log('ok');
  }catch(e){log('FAIL '+e.message+' '+e.stack)}finally{clean=stamp();log('close')}
 },200);
});
window.onload=()=>{log('FULLUI '+pcm.length+' '+document.querySelectorAll('.voice').length);setTimeout(()=>log('next'),300)};
</script>"""
doc=doc.replace('<head>','<head><script>window.onerror=(msg,s,l)=>chrome.webview.postMessage("BAD "+msg+" "+l)</script>').replace('</body>',controls+'</body>')
(test/'index.html').write_text(doc,encoding='utf-8')
(test/'selftest.log').write_text('',encoding='utf-8')
