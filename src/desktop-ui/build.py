from pathlib import Path
import base64,wave,json,shutil,subprocess
root=Path(__file__).resolve().parent
repo=root.parents[1]
work=root.parent
assets=work/'wildlife'
dist=work/'desktop-preview'
dist.mkdir(exist_ok=True)
def read(p):return (root/p).read_text('utf-8-sig')
def b(data):return base64.b64encode(data).decode('ascii')
d={}
for fn in sorted(assets.glob('*.wav')):
 with wave.open(str(fn)) as wav:
  assert (wav.getframerate(),wav.getsampwidth(),wav.getnchannels())==(24000,2,1)
  d[fn.stem]=b(wav.readframes(wav.getnframes()))
code='\n;\n'.join(read(x+'.js') for x in ['icons','state','cycle-model','audio','editor','timeline','files','guided','contour','mutations','lab','motion','gestures','performance','cycle-ui','creature','sounds','../desktop-dsp/wave','wav-export','effects','automation','character','takes-ui','start'])
(root/'testsyntax.js').write_text(code,'utf-8')
subprocess.run(['node','--check',str(root/'testsyntax.js')],check=True)
data={'logo':read('mark.svg'),'styles':read('style.css')+read('more.css')+read('polish.css')+read('contour.css')+read('lab.css')+read('motion.css')+read('live.css')+read('cycle.css')+read('sounds.css')+read('effects.css')+read('automation.css')+read('takes.css')+read('theme.css'),'favicon':b((root/'icon64.png').read_bytes()),'atlas':b((root/'bestiary.png').read_bytes()),'atlas2':b((root/'bestiary2.png').read_bytes()),'dsp':read('../desktop-dsp/dsp.js')+'\n;\n'+read('../desktop-dsp/color.js'),'live':read('../desktop-dsp/live.js'),'seam':read('../desktop-dsp/seam.js'),'master':read('../desktop-dsp/master.js'),'library':'const LIB='+json.dumps(d),'code':code}
html=read('view.html')
for k,v in data.items():html=html.replace('%%'+k+'%%',v)
(dist/'index.html').write_text(html,encoding='utf-8')
host=work/'desktop-host/dist'
if host.exists():
 for name in ['MonsterForge.exe','WebView2Loader.dll','Microsoft.Web.WebView2.WinForms.dll','Microsoft.Web.WebView2.Core.dll','WebView2-LICENSE.txt','WebView2-NOTICE.txt']:
  shutil.copy2(host/name,dist/name)
shutil.copy2(repo/'SOURCES.md',dist/'SOURCES.md')
for source,dest in [('LICENSE','LICENSE'),('GUIDE.md','README.md'),('THIRD_PARTY.md','THIRD_PARTY.md')]:
 f=repo/source
 shutil.copy2(f,dist/dest)
print(dist,len(html))
