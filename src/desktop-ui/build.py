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
synth=work/'desktop-dsp'/'sources'
modules=['core.js']+sorted(p.name for p in synth.glob('*.js') if p.name!='core.js')
source_code='\n;\n'.join((synth/x).read_text('utf-8-sig') for x in modules)
code='\n;\n'.join(read(x+'.js') for x in ['icons','state','source-model','cycle-model','audio','editor','timeline','files','guided','contour','mutations','lab','motion','gestures','performance','cycle-ui','creature','sounds','../desktop-dsp/wave','wav-export','effects','automation','character','takes-ui','series-model','series-ui','agent-ui','sources','scenes','../desktop-dsp/reference','../desktop-dsp/reference-fit','reference-ui','start'])
(root/'testsyntax.js').write_text(code,'utf-8')
subprocess.run(['node','--check',str(root/'testsyntax.js')],check=True)
data={'logo':read('mark.svg'),'styles':read('style.css')+read('more.css')+read('polish.css')+read('contour.css')+read('lab.css')+read('motion.css')+read('live.css')+read('cycle.css')+read('sounds.css')+read('effects.css')+read('automation.css')+read('takes.css')+read('theme.css')+read('sources.css')+read('series.css')+read('agent.css')+read('reference.css'),'favicon':b((root/'icon64.png').read_bytes()),'atlas':b((root/'bestiary.png').read_bytes()),'atlas2':b((root/'bestiary2.png').read_bytes()),'dsp':read('../desktop-dsp/dsp.js')+'\n;\n'+read('../desktop-dsp/color.js'),'live':read('../desktop-dsp/live.js')+'\n;\n'+source_code,'seam':read('../desktop-dsp/seam.js'),'master':read('../desktop-dsp/master.js'),'library':'const LIB='+json.dumps(d),'code':code}
html=read('view.html')
for k,v in data.items():html=html.replace('%%'+k+'%%',v)
(dist/'index.html').write_text(html,encoding='utf-8')
shutil.copy2(repo/'SOURCES.md',dist/'SOURCES.md')
for source,dest in [('LICENSE','LICENSE'),('GUIDE.md','README.md'),('THIRD_PARTY.md','THIRD_PARTY.md')]:
 f=repo/source
 shutil.copy2(f,dist/dest)
subprocess.run(['node',str(work/'agent'/'build.cjs')],check=True)
print(dist,len(html))
