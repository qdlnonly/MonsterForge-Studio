"""Run from the workspace with python src/rev-qa/studio_check.py."""
import base64
import json
import math
from pathlib import Path
import subprocess
import sys
import tempfile
import time

HERE = Path(__file__).resolve().parent
PAGE = HERE.parent / "desktop-preview" / "index.html"
CHROME = Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe")

# Observe only the test page. AnalyserNode has no output connection, so it
# samples the existing post-gain signal without adding a second audible path.
MONITOR = """
window.__studioQA = {errors:[],peak:0,levels:0};
addEventListener("error",e=>__studioQA.errors.push(e.message+" @ "+e.lineno+":"+e.colno));
addEventListener("unhandledrejection",e=>__studioQA.errors.push(String(e.reason)));
"""
AUDIO = """(() => {
  const q=window.__studioQA;
  const node=typeof liveNode!=="undefined"&&liveNode;
  if(node && q.node!==node) {
    q.node=node;
    node.addEventListener?.("processorerror",()=>q.errors.push("AudioWorklet processor error"));
  }
  if(typeof ctx==="undefined" || !ctx || typeof master==="undefined" || !master) return null;
  if(!q.analyser){
    q.analyser=ctx.createAnalyser();
    q.analyser.fftSize=2048;
    q.buffer=new Float32Array(q.analyser.fftSize);
    master.connect(q.analyser);
  }
  q.analyser.getFloatTimeDomainData(q.buffer);
  let peak=0;
  for(const x of q.buffer)peak=Math.max(peak,Math.abs(x));
  if(!Number.isFinite(peak)) q.errors.push("Invalid master signal");
  q.peak=Math.max(q.peak,peak);
  if(peak>.001) q.levels++;
  return {state:ctx.state,t:ctx.currentTime,rate:ctx.sampleRate,
          node:node?node.constructor.name:null,peak:q.peak,levels:q.levels};
})()"""
STATE = """(() => {
  const l=active(), a=l.path;
  return {drawn:l.drawn,live:l.live,path:a,duration:l.duration,
    layers:doc.layers.length,index:doc.selected,preset:l.preset,seam:doc.seam,
    frames:typeof pcm!=="undefined" && pcm ? pcm.length : null};
})()"""


def verify(ok, message):
    if not ok:
        raise RuntimeError(message)


def wait_for(fn, label, timeout=6):
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        result = fn()
        if result:
            return result
        time.sleep(.035)
    raise RuntimeError("Timed out waiting for " + label)


def check_path(data):
    path = data["path"]
    verify(data["live"] and data["drawn"], "Expected a hand-drawn live layer")
    verify(2 <= len(path) <= 320, "Point count outside 2..320")
    verify(path[0][0] == 0 and path[-1][0] == 1, "Missing timeline endpoints")
    for i, point in enumerate(path):
        verify(len(point) == 3 and all(isinstance(v,(float,int)) and 0 <= v <= 1 for v in point),
               f"Invalid point {i}: {point}")
        verify(not i or path[i-1][0] < point[0], "Timestamps must strictly increase")
    for axis in (1, 2):
        values = [p[axis] for p in path]
        verify(max(values)-min(values) > .12, f"Insufficient movement on axis {axis}")
    verify(.2 <= data["duration"] <= 6, "Invalid gesture duration")


def exercise(ws):
    session = None
    seq = 0

    def call(method, **params):
        nonlocal seq
        seq += 1
        packet = dict(id=seq, method=method, params=params)
        if session and not method.startswith("Browser."):
            packet["sessionId"] = session
        ws.send(json.dumps(packet))
        while True:
            response = json.loads(ws.recv(timeout=10))
            if response.get("id") != seq:
                continue
            verify("error" not in response, method+" "+str(response.get("error")))
            return response["result"]

    def js(expression):
        result = call("Runtime.evaluate", expression=expression, returnByValue=True)
        verify("exceptionDetails" not in result, result["result"].get("description","JS exception"))
        return result["result"].get("value")

    def errors():
        issues = js("window.__studioQA?.errors || []")
        verify(not issues, " | ".join(issues))

    def state(label):
        errors()
        data = js(STATE)
        print(label, {**data, "path": len(data["path"] or [])}, flush=True)
        return data

    def snap(name):
        image = call("Page.captureScreenshot", format="png")["data"]
        (HERE / ("studio_"+name+".png")).write_bytes(base64.b64decode(image))

    def box(selector):
        return js("""(() => {
          const el=document.querySelector(%s);
          if(!el || el.disabled || !el.getClientRects().length) return null;
          el.scrollIntoView({block:"nearest",inline:"nearest",behavior:"instant"});
          const r=el.getBoundingClientRect();
          return r.width && r.height ? [r.x,r.y,r.width,r.height] : null;
        })()""" % json.dumps(selector))

    def mouse(action, rect, xt, yt):
        x,y,w,h = rect
        call("Input.dispatchMouseEvent", type="mouse"+action, x=x+w*xt, y=y+h*yt,
             button="left", buttons=0 if action=="Released" else 1,
             clickCount=0 if action=="Moved" else 1)

    def click(selector):
        rect = wait_for(lambda:box(selector), selector, 3)
        mouse("Pressed",rect,.5,.5)
        mouse("Released",rect,.5,.5)
        time.sleep(.10)
        errors()

    def ctrl(key):
        for action in ("rawKeyDown","keyUp"):
            call("Input.dispatchKeyEvent", type=action, modifiers=2, code="Key"+key,
                 key=key.lower(), windowsVirtualKeyCode=ord(key), nativeVirtualKeyCode=ord(key))
        time.sleep(.14)

    try:
        target = call("Target.createTarget", url="about:blank")["targetId"]
        session = call("Target.attachToTarget", targetId=target, flatten=True)["sessionId"]
        call("Page.addScriptToEvaluateOnNewDocument",source=MONITOR)
        call("Page.navigate",url=PAGE.as_uri())
        wait_for(lambda:js("location.protocol==='file:' && document.readyState==='complete'"), "Studio")
        call("Page.bringToFront")
        time.sleep(.2)
        js(MONITOR)
        original = state("loaded")
        pad = wait_for(lambda:box("#pad"), "recording pad")
        snap("before")
        mouse("Pressed",pad,.12,.76)
        try:
            start = wait_for(lambda:js(AUDIO), "master AudioNode", 3)
            samples = []
            for i in range(1,33):
                u = i/32
                mouse("Moved",pad,.12+.75*u,.76-.61*math.sin(math.pi*u))
                time.sleep(.030)
                samples.append(js(AUDIO))
            held = samples[-1]
            print("master while held",held,flush=True)
            snap("held")
        finally:
            mouse("Released",pad,.87,.76)
        wait_for(lambda:js("!!active().drawn"), "drawn gesture", 3)
        time.sleep(.2)
        recorded = state("recorded")
        check_path(recorded)
        verify(recorded["layers"] == original["layers"] and recorded["index"] == original["index"],
               "Recording changed the layer count or selection")
        verify(held["state"] == "running" and held["t"] > start["t"]+.4, "Audio clock did not advance")
        verify(held["levels"] >= 3, "No sustained signal on master")
        engine = next((s["node"] for s in samples if s and s["node"]),None)
        verify(engine, "liveNode was unavailable throughout the drag")
        print("Live engine:", engine, "(worklet)" if engine=="AudioWorkletNode" else "(fallback)")
        js("master.disconnect(__studioQA.analyser); true")

        click("#curvesTab")
        grid = wait_for(lambda:box("#motion .mo-grid"), "curve editor")
        snap("curves")
        i = min(range(1,len(recorded["path"])-1), key=lambda j: abs(recorded["path"][j][0]-.5))
        t,p,_ = recorded["path"][i]
        y = 1-p
        target_y = .15 if p < .5 else .85
        mouse("Pressed",grid,t,y)
        try:
            for j in range(1,7):
                mouse("Moved",grid,t,y+(target_y-y)*j/6)
                time.sleep(.026)
        finally:
            mouse("Released",grid,t,target_y)
        time.sleep(.14)
        edited = state("edited")
        verify(edited["path"] != recorded["path"], "Curve drag did not change points")
        verify(len(edited["path"]) == len(recorded["path"]), "A point was inserted instead of moved")
        check_path(edited)
        ctrl("Z")
        verify(state("undo")["path"] == recorded["path"], "Ctrl+Z did not restore the recording")
        ctrl("Y")
        verify(state("redo")["path"] == edited["path"], "Ctrl+Y did not restore the manual edit")

        creature = '#quick button[data-p="5"]'
        if not box(creature) and box("#padTab"):
            click("#padTab")
        click(creature)
        switched = state("switched")
        verify(switched["preset"] == 5 and edited["preset"] != 5, "Creature 5 not selected")
        verify(all(switched[k] == edited[k] for k in ("path","duration","live","drawn","layers","index")),
               "Switching creature lost gesture, duration or layer state")
        verify(not switched["seam"], "Unexpected seam state before click")
        click("#seam")
        verify(state("seam")["seam"], "Seam was not enabled")
        snap("after")
        errors()
        print("PASS Live mouse, master audio, curves, undo/redo, creature switch and seam")
    except Exception:
        if session:
            try:
                print("JS issues",js("window.__studioQA?.errors"),"page",js("document.body.innerText.slice(-650)"))
                snap("failure")
            except Exception as exc:
                print("Snapshot unavailable:",exc)
        raise
    finally:
        try:
            call("Browser.close")
        except Exception:
            pass


def main():
    from websockets.sync.client import connect
    verify(PAGE.is_file(), f"Build Studio first: {PAGE}")
    with tempfile.TemporaryDirectory(dir=HERE,prefix="studio-qa-",ignore_cleanup_errors=True) as profile:
        args = [str(CHROME),"--headless=new","--mute-audio","--user-data-dir="+profile,
                "--remote-debugging-port=0","--remote-debugging-address=127.0.0.1",
                "--no-default-browser-check","--no-first-run","--disable-background-networking",
                "--disable-sync","--disable-extensions","--autoplay-policy=no-user-gesture-required",
                "--window-size=1440,940","--force-device-scale-factor=1","about:blank"]
        with (HERE/"studio_chrome.log").open("wb") as log:
            process = subprocess.Popen(args,stdout=log,stderr=log,creationflags=subprocess.CREATE_NO_WINDOW)
            def endpoint():
                verify(process.poll() is None, "Chrome exited early. See src/rev-qa/studio_chrome.log")
                path = Path(profile)/"DevToolsActivePort"
                lines = path.read_text().splitlines() if path.exists() else []
                if len(lines)==2 and lines[0].isdigit() and lines[1].startswith("/devtools/browser/"):
                    return "ws://127.0.0.1:"+lines[0]+lines[1]
            try:
                with connect(wait_for(endpoint,"isolated Chrome",12),proxy=None,open_timeout=5,close_timeout=2) as ws:
                    exercise(ws)
            finally:
                try:
                    process.wait(timeout=4)
                except subprocess.TimeoutExpired:
                    process.terminate()
                    process.wait(timeout=4)


if __name__ == "__main__":
    sys.stdout.reconfigure(errors="backslashreplace")
    try:
        main()
    except Exception as exc:
        print("FAIL",exc)
        sys.exit(1)
