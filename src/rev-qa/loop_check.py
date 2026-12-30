"""QA for the assembled Studio cycle controls. Run python src/rev-qa/loop_check.py."""
import base64
import json
import math
import struct
import subprocess
import sys
import tempfile
import time
from pathlib import Path

sys.dont_write_bytecode = True
from studio_check import AUDIO, CHROME, HERE, MONITOR, PAGE, verify, wait_for


STATE = """(() => {
  const l=active(), range=document.querySelector('#seamRange'), q=window.__studioQA;
  const on=id=>{
    const b=document.getElementById(id);
    if(!b || !b.getClientRects().length)return null;
    for (const attr of ['aria-checked','aria-pressed','aria-selected']) {
      if(b.hasAttribute(attr))return b.getAttribute(attr)==='true';
    }
    if (b.matches('input[type=checkbox]')) return b.checked;
    return b.classList.contains('on')||b.classList.contains('active') ? true : null;
  };
  let peak=0,power=0,near=0,n=pcm.length;
  for(let i=0;i<n;i++) {
    peak=Math.max(peak,Math.abs(pcm[i]));
    power+=pcm[i]**2;
    if(i>0&&(i<=240||i>=n-240))near=Math.max(near,Math.abs(pcm[i]-pcm[i-1]));
  }
  return {page, preset:l.preset, drawn:l.drawn, shape:l.cycleShape, path:l.path, duration:l.duration,
    seam:doc.seam, auto:doc.seamAuto, ms:doc.seamMs, looping,
    seamButton:on('seam'), toggle:on('cycleToggle'), autoButton:on('seamAuto'), repeat:on('loop'),
    range:range&&[+range.min,+range.max,+range.value,+range.step||1,range.disabled],
    n,peak,rms:Math.sqrt(power/n),jump:Math.abs(pcm[0]-pcm[n-1]),near,
    errors:q.errors, playing:!!voice, preview:one?.button?.id||null};
})()"""


class Studio:
    def __init__(self, socket, downloads):
        self.socket, self.downloads, self.session, self.seq = socket, downloads, None, 0

    def call(self, method, **params):
        self.seq += 1
        packet = dict(id=self.seq, method=method, params=params)
        if self.session and not method.startswith("Browser."):
            packet["sessionId"] = self.session
        self.socket.send(json.dumps(packet))
        while True:
            response = json.loads(self.socket.recv(timeout=12))
            if response.get("id") != self.seq:
                continue
            verify("error" not in response, method+" "+str(response.get("error")))
            return response["result"]

    def js(self, code):
        reply = self.call("Runtime.evaluate", expression=code, returnByValue=True)
        verify("exceptionDetails" not in reply, reply["result"].get("description","JS exception"))
        return reply["result"].get("value")

    def start(self):
        target = self.call("Target.createTarget", url="about:blank")["targetId"]
        self.session = self.call("Target.attachToTarget", targetId=target, flatten=True)["sessionId"]
        self.call("Browser.setDownloadBehavior",behavior="allow",downloadPath=str(self.downloads))
        self.call("Page.addScriptToEvaluateOnNewDocument",source=MONITOR)
        self.call("Page.navigate",url=PAGE.as_uri())
        wait_for(lambda:self.js("location.protocol==='file:' && document.readyState==='complete'"),"Studio")
        self.call("Page.bringToFront")
        time.sleep(.25)
        if not self.js("!!window.__studioQA"):
            self.js(MONITOR)
        self.errors()

    def errors(self):
        errors = self.js("window.__studioQA?.errors || []")
        verify(not errors," | ".join(errors))

    def state(self, label):
        self.errors()
        data = self.js(STATE)
        print(label,{**data,"path":len(data["path"])},flush=True)
        verify(data["peak"] and .001 < data["peak"] < 1 and data["rms"] > .0001,"Silent or invalid PCM")
        return data

    def snap(self, name):
        png = self.call("Page.captureScreenshot",format="png")["data"]
        (HERE/("loop_"+name+".png")).write_bytes(base64.b64decode(png))

    def box(self, selector):
        return self.js("""(() => {
          const el=document.querySelector(%s);
          if(!el || el.disabled || !el.getClientRects().length) return null;
          el.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
          const b=el.getBoundingClientRect();
          return b.width && b.height ? [b.x,b.y,b.width,b.height] : null;
        })()""" % json.dumps(selector))

    def mouse(self, action, box, point):
        x,y,w,h = box
        self.call("Input.dispatchMouseEvent",type="mouse"+action,x=x+w*point[0],y=y+h*point[1],
                  button="left",buttons=0 if action=="Released" else 1,clickCount=0 if action=="Moved" else 1)

    def drag(self, selector, points, delay=.022):
        r = wait_for(lambda:self.box(selector),selector,3)
        self.mouse("Pressed",r,points[0])
        try:
            for p in points[1:]:
                time.sleep(delay)
                self.mouse("Moved",r,p)
        finally:
            self.mouse("Released",r,points[-1])
        self.errors()

    def click(self, selector, settle=.12):
        self.drag(selector,[(.5,.5)])
        time.sleep(settle)
        self.errors()

    def ctrl(self, key):
        for action in ("rawKeyDown","keyUp"):
            self.call("Input.dispatchKeyEvent",type=action,code="Key"+key,key=key.lower(),
                      windowsVirtualKeyCode=ord(key),nativeVirtualKeyCode=ord(key),modifiers=2)
        time.sleep(.14)

    def preview(self, selector):
        self.js("__studioQA.peak=0; __studioQA.levels=0; true")
        self.click(selector,0)
        started = wait_for(lambda:self.js("""one && ({button:one.button?.id,loop:one.source.loop,
                 duration:one.source.buffer.duration,channels:one.source.buffer.numberOfChannels})"""),selector,2)
        verify(started["button"] == selector[1:] and not started["loop"],"Unexpected preview source")
        verify(started["duration"]>0 and started["channels"]==1,"Invalid preview buffer")
        times = []
        end = time.monotonic()+started["duration"]+2
        while self.js("!!one") and time.monotonic()<end:
            times.append(self.js(AUDIO))
            time.sleep(.030)
        verify(not self.js("!!one"),selector+" did not finish")
        verify(times and times[-1]["levels"]>0 and times[-1]["state"]=="running","Silent "+selector)
        print(selector,started,"master peak",times[-1]["peak"],flush=True)
        self.errors()

    def download(self, selector, suffix):
        def files():
            return {(f, f.stat().st_mtime_ns) for f in self.downloads.glob("*"+suffix)}
        before=files()
        self.click(selector)
        return wait_for(lambda:next((f for f,mtime in files()-before),None),suffix+" download")

    def pcm16(self):
        return base64.b64decode(self.js("b64(pack16(pcm))"))


def check_wav(file, expected, loop):
    buf = file.read_bytes()
    u32 = lambda pos:struct.unpack_from("<I",buf,pos)[0]
    verify(buf[:4]==b"RIFF" and buf[8:12]==b"WAVE" and u32(4)==len(buf)-8,"Malformed RIFF")
    chunks = {}
    cursor = 12
    while cursor+8<=len(buf):
        size = u32(cursor+4)
        verify(cursor+8+size<=len(buf),"Truncated WAV chunk")
        chunks[buf[cursor:cursor+4]]=cursor+8,size
        cursor += 8+size+(size&1)
    fmt = chunks[b"fmt "][0]
    verify(struct.unpack_from("<HHIIHH",buf,fmt)==(1,1,24000,48000,2,16),"Wrong PCM format")
    data,size = chunks[b"data"]
    verify(buf[data:data+size]==expected,"WAV PCM differs from preview")
    verify((b"smpl" in chunks)==loop,"Wrong loop metadata state")
    if loop:
        smpl,size = chunks[b"smpl"]
        verify(size>=60 and u32(smpl+28)==1 and u32(smpl+40)==0,"Expected one forward smpl loop")
        verify(u32(smpl+44)==0 and u32(smpl+48)==len(expected)//2-1,"Wrong smpl endpoints")
    print("WAV: PCM exact, frames",len(expected)//2,"smpl",loop,flush=True)


def checked(s, label, reference):
    data=s.state(label)
    verify(data["path"]==reference["path"],label+": destructive gesture change")
    verify(data["duration"]==reference["duration"] and data["n"]==reference["n"],label+": timing changed")
    verify(data["drawn"],label+": lost recording")
    if data["seam"]:
        verify(data["jump"]<=max(.06,data["near"]*1.5),label+": large seam discontinuity")
    for k,target in (("seamButton","seam"),("toggle","seam"),("autoButton","auto"),("repeat","looping")):
        if data[k] is not None and (data["page"]=="cycle" or k in ("repeat","seamButton")):
            verify(data[k]==data[target],label+": stale button "+k)
    return data


def scenario(s):
    s.start()
    s.js(MONITOR)
    s.drag("#pad",[(.08+.83*i/30,.80-.49*i/30-.21*math.sin(math.pi*i/15)) for i in range(31)],.035)
    wait_for(lambda:s.js("active().drawn"),"new live performance")
    time.sleep(.2)
    ref=s.state("recorded")
    verify(not ref["seam"] and ref["preset"]==0 and len(ref["path"])>=4,"Unexpected fresh project")
    original=s.pcm16()
    s.click("#cycleTab")
    verify(s.box("#cycle") and s.js("page==='cycle'"),"Cycle tab unavailable")
    s.click("#padTab")
    s.click("#seam")
    auto=checked(s,"enabled",ref)
    verify(auto["seam"] and auto["auto"] and auto["looping"] and auto["page"]=="cycle","Seam activation")
    s.snap("auto")
    s.preview("#seamTest")
    s.preview("#seamBefore")
    verify(s.js("!one"),"Preview leaked")
    auto_pcm=s.pcm16()
    s.drag("#joinRight",[(.7,.5),(.1,.5),(-1,.5),(-2,.5)])
    grip=checked(s,"grip",ref)
    verify(not grip["auto"] and grip["ms"]<auto["range"][2],"Right handle did not shrink the bridge")
    s.ctrl("Z")
    verify(s.js("doc.seamAuto") and s.pcm16()==auto_pcm,"Width handle did not undo")
    s.click("#curvesTab")
    s.drag("#motion .mo-grid",[(.425,.18),(.43,.39),(.43,.48)])
    verify(s.js("JSON.stringify(active().path)")!=json.dumps(ref["path"],separators=(",",":")),"Point editing failed")
    current=s.js("active().path")
    verify(current[0]==ref["path"][0] and current[-1]==ref["path"][-1],"Middle edit destroyed raw endpoints")
    s.ctrl("Z")
    verify(s.pcm16()==auto_pcm,"Undo middle edit failed")
    s.click("#cycleTab")
    lo,hi,value,step,disabled=auto["range"]
    verify(lo==20 and abs(hi-min(2000,450*ref["duration"]))<=max(step,1),"Seam range limits")
    if disabled:
        s.click("#seamAuto")
    before=checked(s,"before drag",ref)
    # A saturated automatic width places the thumb at the right edge. Its
    # centre is still inside the input, unlike getBoundingClientRect().right.
    width=s.box("#seamRange")[2]
    start=(7+(width-14)*(before["range"][2]-lo)/(hi-lo))/width
    end=.82 if start<.5 else .18
    s.drag("#seamRange",[(start+(end-start)*i/10,.5) for i in range(11)])
    time.sleep(.2)
    manual=checked(s,"manual width",ref)
    verify(not manual["auto"] and lo<=manual["ms"]<=hi and manual["ms"]!=before["ms"],"Manual width was ignored")
    verify(abs(manual["range"][2]-manual["ms"])<=step,"Slider and selected width disagree")
    manual_pcm=s.pcm16()
    verify(manual_pcm!=auto_pcm,"Manual width produced unchanged audio")
    s.ctrl("Z")
    previous=checked(s,"undo width",ref)
    verify((previous["auto"],previous["ms"])==(before["auto"],before["ms"]),"Width drag did not undo as one edit")
    s.ctrl("Y")
    restored=checked(s,"redo width",ref)
    verify(not restored["auto"] and restored["ms"]==manual["ms"] and s.pcm16()==manual_pcm,"Width redo mismatch")
    s.click("#seamAuto")
    reset=checked(s,"automatic width",ref)
    verify(reset["auto"] and reset["ms"]==manual["ms"],"Automatic mode forgot the last manual value")
    s.ctrl("Z")
    verify(s.pcm16()==manual_pcm and not s.js("doc.seamAuto"),"Undo automatic width")

    hum='#cycle [data-shape="hum"]'
    s.click(hum)
    changed=checked(s,"hum",ref)
    hum_pcm=s.pcm16()
    verify(changed["shape"]=="hum" and hum_pcm!=manual_pcm,"Shape did not affect sound")
    s.ctrl("Z")
    undo=checked(s,"undo shape",ref)
    verify(undo["shape"]==manual["shape"] and s.pcm16()==manual_pcm,"Undo shape was not PCM exact")
    s.ctrl("Y")
    verify(checked(s,"redo shape",ref)["shape"]=="hum" and s.pcm16()==hum_pcm,"Redo shape mismatch")
    s.click('#cycle [data-shape="gesture"]')
    verify(checked(s,"original gesture",ref)["shape"]=="gesture" and s.pcm16()==manual_pcm,"Gesture did not restore")
    s.click(hum)
    s.click('#quick button[data-p="5"]')
    wolf=checked(s,"transferred",ref)
    verify(wolf["preset"]==5 and wolf["shape"]=="hum" and wolf["ms"]==manual["ms"],"Voice transfer lost settings")
    final=s.pcm16()
    verify(final!=hum_pcm,"Preset change did not change sound")
    s.snap("manual")
    check_wav(s.download("#export",".wav"),final,True)
    project=s.download("#save",".forge")
    saved=json.loads(project.read_text(encoding="utf-8-sig"))["project"]
    saved=saved["sounds"][saved["selectedSound"]]
    layer=saved["layers"][saved["selected"]]
    verify(saved["seam"] and not saved["seamAuto"] and saved["seamMs"]==manual["ms"],"Saved mix lost seam controls")
    verify(layer["path"]==ref["path"] and layer["cycleShape"]=="hum","Saved layer lost gesture or shape")

    s.click("#new")
    if s.box("#discard"):
        s.click("#discard")
    verify(s.js("!doc.seam && !active().drawn"),"New project did not reset the state")
    root=s.call("DOM.getDocument")["root"]["nodeId"]
    node=s.call("DOM.querySelector",nodeId=root,selector="#import")["nodeId"]
    s.call("DOM.setFileInputFiles",nodeId=node,files=[str(project)])
    wait_for(lambda:s.js("active().drawn && doc.seam"),"reopen saved project")
    s.click("#cycleTab")
    loaded=checked(s,"reloaded",ref)
    verify(all(loaded[k]==wolf[k] for k in ("preset","shape","ms","auto","seam")) and s.pcm16()==final,"Project roundtrip mismatch")
    s.click("#cycleToggle")
    verify(not checked(s,"disabled",ref)["seam"],"Cycle toggle did not disable loop")
    s.ctrl("Z")
    verify(checked(s,"undo disable",ref)["seam"] and s.pcm16()==final,"Undo disable changed loop")
    s.ctrl("Y")
    verify(not checked(s,"redo disable",ref)["seam"],"Redo disable failed")
    s.click('#quick button[data-p="0"]')
    checked(s,"dry again",ref)
    verify(s.pcm16()==original,"Unlooped voice no longer matches the original")
    check_wav(s.download("#export",".wav"),original,False)
    s.errors()
    print("PASS loop controls, previews, history, gesture integrity, transfer, save/open and PCM export")


def main():
    from websockets.sync.client import connect
    verify(PAGE.is_file(),f"Build Studio first: {PAGE}")
    with tempfile.TemporaryDirectory(dir=HERE,prefix="loop-",ignore_cleanup_errors=True) as temp:
        profile=Path(temp)/"chrome"
        downloads=Path(temp)/"downloads"
        downloads.mkdir()
        args=[str(CHROME),"--headless=new","--mute-audio","--user-data-dir="+str(profile),
              "--remote-debugging-port=0","--remote-debugging-address=127.0.0.1",
              "--no-default-browser-check","--no-first-run","--disable-background-networking",
              "--disable-sync","--disable-extensions","--autoplay-policy=no-user-gesture-required",
              "--window-size=1440,940","--force-device-scale-factor=1","about:blank"]
        with (HERE/"loop_chrome.log").open("wb") as log:
            proc=subprocess.Popen(args,stdout=log,stderr=log,creationflags=subprocess.CREATE_NO_WINDOW)
            def endpoint():
                verify(proc.poll() is None,"Chrome exited. See src/rev-qa/loop_chrome.log")
                f=profile/"DevToolsActivePort"
                lines=f.read_text().splitlines() if f.exists() else []
                if len(lines)==2 and lines[0].isdigit() and lines[1].startswith("/devtools/browser/"):
                    return "ws://127.0.0.1:"+lines[0]+lines[1]
            try:
                with connect(wait_for(endpoint,"temporary Chrome",12),proxy=None,open_timeout=5,close_timeout=2) as ws:
                    s=Studio(ws,downloads)
                    try:
                        scenario(s)
                    except Exception:
                        try:
                            s.snap("failure")
                            print("JS issues",s.js("window.__studioQA?.errors"),"page",s.js("document.body.innerText.slice(-650)"))
                        except Exception as error:
                            print("No snapshot:",error)
                        raise
                    finally:
                        try:
                            s.call("Browser.close")
                        except Exception:
                            pass
            finally:
                try:
                    proc.wait(timeout=4)
                except subprocess.TimeoutExpired:
                    proc.terminate()
                    proc.wait(timeout=4)


if __name__=="__main__":
    sys.stdout.reconfigure(errors="backslashreplace")
    try:
        main()
    except Exception as exc:
        print("FAIL",repr(exc))
        sys.exit(1)
