"""Run python src/rev-qa/automation_check.py against the assembled Studio."""
import json
import math
import struct
import sys
import tempfile
import zipfile
from pathlib import Path

sys.dont_write_bytecode = True
import loop_check as browser
from loop_check import verify, wait_for
from fx_check import select_ray
from sounds_check import select, snapshot, stop, upload


def settled(s):
    wait_for(lambda: s.js("rack && !rack.entry && !rack.frame"), "effect commit")
    s.errors()
    return s.js("rack.fx")


def edit_line(s, points, right=False):
    """Drive the canvas with Chrome pointer events, not synthetic DOM callbacks."""
    box = wait_for(lambda: s.box("#fxLine"), "automation canvas")
    left, top, w, h = box
    verify(w > 200 and h > 90, f"Collapsed canvas {box}")
    lo, hi = {"amount": (0, 100), "gain": (-18, 6), "tone": (-12, 12)}[s.js("rack.lane")]
    pixels = [(38+t*(w-54), 16+(hi-v)*(h-43)/(hi-lo)) for t,v in points]
    if right:
        x, y = pixels[0]
        for kind, buttons in [("mousePressed", 2), ("mouseReleased", 0)]:
            s.call("Input.dispatchMouseEvent", type=kind, x=left+x, y=top+y,
                   button="right", buttons=buttons, clickCount=1)
    else:
        s.drag("#fxLine", [(x/w, y/h) for x,y in pixels], .035)
    return settled(s)["automation"][s.js("rack.lane")]


def near(point, t, value):
    verify(abs(t-point[0])<.003 and abs(value-point[1])<=1, f"Point {point} != ({t}, {value})")


def draw(s):
    dry = s.pcm16()
    s.click("#effects")
    s.click('#fxChoices [data-fx="cave"]')
    s.click("#fxAutomate")
    s.click('[data-lane="amount"]')
    fixed = s.pcm16()
    points = edit_line(s, [(.27, 21)])
    verify(len(points)==3 and s.pcm16()!=fixed, f"Failed to add point {points}")
    near(points[1], .27, 21)
    moved = edit_line(s, [points[1], (.29, 34), (.36, 47), (.39, 68), (.44, 91)])
    verify(len(moved)==3, "Drag created extra points")
    near(moved[1], .44, 91)
    s.ctrl("Z")
    verify(settled(s)["automation"]["amount"]==points, "Undo should group a drag")
    s.ctrl("Y")
    verify(settled(s)["automation"]["amount"]==moved, "Redo moved point")
    more = edit_line(s, [(.73, 16)])
    verify(len(more)==4, "Second point missing")
    removed = edit_line(s, [more[2]], right=True)
    verify(removed==moved, f"Right click did not remove the selected point: {removed}")
    verify(edit_line(s, [removed[0]], right=True)==moved, "Deleted an endpoint")
    s.click('[data-lane="gain"]')
    s.click('[data-shape="1"]')
    rise = edit_line(s, [(.36, -4.5)])
    near(rise[1], .36, -4.5)
    verify(rise[0]==[0,-15] and rise[-1]==[1,0], "Rise endpoints")
    s.click('[data-lane="tone"]')
    tone = edit_line(s, [(.44, -7.5), (.57, -8.5), (.73, -10)])
    near(tone[1], .73, -10)
    s.click("#fxStatic")
    verify(s.js("$('#fxGain').disabled && $('#fxAmount').disabled"), "Automated controls still manual")
    s.click("#fxAutomate")
    verify(not s.js("MasterFX.active(doc.fx)") and s.pcm16()!=dry, "Draft edited project")
    print("Canvas add, drag, undo, redo, right-click delete, protected endpoints:", settled(s)["automation"], flush=True)


def meters(s):
    labels = s.js("Array.from(document.querySelectorAll('#fxMeters b'),b=>b.textContent)")
    values = [float(t.replace(",", ".")) for t in labels]
    actual = s.js("(()=>{const m={}; MasterFX.process(pcm,{},false,m);return [m.beforeLUFS,m.beforePeak]})()")
    verify(all(abs(a-b)<.051 for a,b in zip(actual, values[1::2])), f"Meters stale {labels} vs {actual}")
    return values


def normalize(s):
    off = meters(s)
    verify(off[0]==off[1] and off[2]==off[3], "Off meters")
    s.click('[data-normal="peak"]')
    s.drag("#normalPeak", [(.94,.5), (.68,.5), (.54,.5)])
    peak = settled(s)["normal"]["peak"]
    levels = meters(s)
    verify(-7<peak<-4 and levels[3]==peak and levels[::2]==off[::2], "Peak normalization")
    s.click('[data-normal="lufs"]')
    s.drag("#normalPeak", [(.5,.5), (.29,.5), (.001,.5)])
    s.drag("#normalTarget", [(.6,.5), (.77,.5), (.999,.5)])
    limited = settled(s)["normal"]
    verify(limited==dict(mode="lufs", target=-10, peak=-12), f"Unexpected controls {limited}")
    verify(s.js("$('#fxResult').classList.contains('warn')") and meters(s)[3]==-12, "Unreachable LUFS warning")
    s.drag("#normalPeak", [(.01,.5), (.46,.5), (.94,.5)])
    s.drag("#normalTarget", [(.98,.5), (.65,.5), (.30,.5)])
    settings = settled(s)
    levels = meters(s)
    verify(-25<=settings["normal"]["target"]<=-23 and levels[1]==settings["normal"]["target"],
           f"Reachable LUFS miss {settings['normal']} vs {levels}")
    verify(not s.js("$('#fxResult').classList.contains('warn')"), "Stale peak warning")
    rendered = s.pcm16()
    s.click("#fxApply")
    stop(s)
    verify(s.js("doc.fx")==settings and s.pcm16()==rendered, "Committed mix differs from audition")
    print("Peak", peak, "dBFS, LUFS cap warning and target:", levels, flush=True)
    return rendered


def roundtrip(s, expected):
    before = snapshot(s)
    project = s.download("#save", ".forge")
    data = json.loads(project.read_text(encoding="utf-8-sig"))
    verify(data["version"]==7 and data["project"]["sounds"]==before, "Saved v7 state differs")
    s.click("#new")
    if s.box("#discard"):
        s.click("#discard")
    verify(not s.js("MasterFX.active(doc.fx)"), "New project retained FX")
    upload(s, "#import", project)
    wait_for(lambda: s.js("active().preset===47 && doc.fx.normal.mode==='lufs'"), "v7 import")
    verify(snapshot(s)==before and s.pcm16()==expected and not s.js("dirty()"), "v7 roundtrip")
    s.click("#seam")
    stop(s)
    s.click("#effects")
    s.click("#fxAutomate")
    s.click('[data-lane="gain"]')
    ends = s.js("curvePoints()")
    verify(ends[-1]==[1,ends[0][1]], "Cycle did not link endpoints")
    points = edit_line(s, [ends[-1], (1,-13), (1,-7), (1,-3)])
    near(points[0], 0, -3)
    near(points[-1], 1, -3)
    s.click("#fxCancel")
    s.click("#seam")
    stop(s)
    verify(snapshot(s)==before and s.pcm16()==expected, "Loop toggle or cancelled curve lost settings")
    print("v7 roundtrip, linked loop endpoints and cancellation OK", flush=True)


def check_zip(path, names, peak):
    with zipfile.ZipFile(path) as archive:
        verify(archive.testzip() is None and len(archive.namelist())==len(names), "ZIP count or CRC")
        for file,name in zip(archive.namelist(), names):
            verify(file.endswith(name+".wav"), "Unexpected UTF-8 take name "+file)
            wav = archive.read(file)
            verify(wav[:4]==b"RIFF" and wav[8:16]==b"WAVEfmt " and wav[36:40]==b"data", "WAV header")
            verify(struct.unpack_from("<HHIIHH",wav,20)==(1,1,48000,144000,3,24), "Expected mono PCM 48/24")
            size = struct.unpack_from("<I",wav,40)[0]
            verify(size>48000 and size%6==0 and size==len(wav)-44, "Wrong PCM size")
            high = max(abs(int.from_bytes(wav[i:i+3],"little",signed=True)) for i in range(44,len(wav),3))
            db = 20*math.log10(high/8388608)
            verify(abs(peak-db)<.001, "Batch peak "+str(db))
            print(file, size//3, "frames 48 kHz / 24 bit, dBFS", round(db,3), flush=True)


def takes(s):
    before = snapshot(s)
    s.click("#openTakes")
    verify(s.js("$$('.takePreview').length===10"), "Missing takes")
    s.click('[data-emotion="anger"]')
    select(s,"#takeCount",4)
    s.drag("#takeDepth", [(.41,.5),(.52,.5),(.61,.5)])
    s.click("#takeList .takePreview",0)
    wait_for(lambda:s.js("!!one && one.button.classList.contains('takePreview')"), "Take audition")
    s.click("#takeList .row:nth-child(2) input")
    names = s.js("$$('#takeList input:checked').map(el=>el.nextElementSibling.title)")
    verify(len(names)==3 and len(set(names))==3, "Take selection")
    s.click("#exportTakes")
    verify(s.js("$$('.batchCheck:checked').length===3"), "Unselected take leaked into export")
    select(s,"#batchFormat",3)
    select(s,"#batchNorm","peak")
    select(s,"#batchPeak",-6)
    archive = s.download("#batchStart",".zip")
    check_zip(archive,names,-6)
    verify(snapshot(s)==before, "Batch export or audition overwrote project")
    s.errors()


def scenario(s):
    s.start()
    select_ray(s)
    draw(s)
    wet = normalize(s)
    roundtrip(s, wet)
    takes(s)
    print("PASS Chrome automation, normalization, v7, loop endpoints, takes, ZIP batch 48/24")


if __name__=="__main__":
    sys.stdout.reconfigure(errors="backslashreplace")
    browser.scenario=scenario
    with tempfile.TemporaryDirectory(prefix="forge-automation-",ignore_cleanup_errors=True) as temp:
        browser.HERE=Path(temp)
        browser.main()
