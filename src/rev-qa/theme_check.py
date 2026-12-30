"""Run python -B src/rev-qa/theme_check.py after assembling Studio."""
import sys
import tempfile
import time
from pathlib import Path

sys.dont_write_bytecode = True
import loop_check as browser
from loop_check import AUDIO, verify, wait_for


# The selected controls must remain reachable on a narrow desktop. A title may
# use ellipsis, but no control may overlap its neighbour or fall off the edge.
MENU = """(() => {
  const header=document.querySelector('header'), bar=header.getBoundingClientRect();
  const issues=[], ids=['new','name','undo','redo','effects','open','save','export','more','themeToggle'];
  const elements=Array.from(header.querySelectorAll('.brand,button'));
  const visible=elements.filter(el=>el.getClientRects().length && getComputedStyle(el).visibility!=='hidden');
  for(const id of ids) if(!visible.some(el=>el.id===id)) issues.push(id+': hidden');
  const title=header.querySelector('#name b');
  if(title && (title.clientWidth<32 || title.scrollWidth>title.clientWidth+1 && getComputedStyle(title).textOverflow!=='ellipsis'))
    issues.push('project title unreadable: '+title.clientWidth+'px');
  if(header.scrollWidth>header.clientWidth+1) issues.push('header overflow '+(header.scrollWidth-header.clientWidth));
  if(document.documentElement.scrollWidth>innerWidth+1) issues.push('horizontal page overflow');
  if(bar.left<-.5||bar.right>innerWidth+.5||bar.top<-.5||bar.bottom>innerHeight+.5) issues.push('header outside viewport');
  let right=bar.left;
  for(const el of visible.sort((a,b)=>a.getBoundingClientRect().left-b.getBoundingClientRect().left)) {
    const b=el.getBoundingClientRect(), name=el.id||el.className;
    if(b.left<right-.5 || b.right>bar.right+.5 || b.top<bar.top-.5 || b.bottom>bar.bottom+.5)
      issues.push(name+': clipped or overlapping');
    if(b.width<16 || b.height<16 || el.scrollWidth>el.clientWidth+1 || el.scrollHeight>el.clientHeight+1)
      issues.push(name+': clipped contents '+[b.width,b.height,el.scrollWidth,el.scrollHeight].join('/'));
    if(el.tagName==='BUTTON' && !el.disabled && !el.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)))
      issues.push(name+': centre not clickable');
    right=b.right;
  }
  return {issues,buttons:visible.filter(e=>e.tagName==='BUTTON').length,margin:innerWidth-right,
    headerWidth:bar.width, boxes:visible.map(el=>[el.id||el.className,Math.round(el.getBoundingClientRect().right)])};
})()"""

# Sample resolved background colors, independent of the app's variable names.
PALETTE = """(() => {
  const c=document.createElement('canvas').getContext('2d',{willReadFrequently:true});
  return ['body','header','#quick button','#right'].map(selector=>{
    const css=getComputedStyle(document.querySelector(selector)).backgroundColor;
    c.clearRect(0,0,1,1); c.fillStyle=css; c.fillRect(0,0,1,1);
    const [r,g,b,a]=c.getImageData(0,0,1,1).data;
    return {selector,css,alpha:a,brightness:Math.round(.2126*r+.7152*g+.0722*b)};
  });
})()"""


def resize(s, width, height):
    s.call("Emulation.setDeviceMetricsOverride",width=width,height=height,
           deviceScaleFactor=1,mobile=False)
    wait_for(lambda:s.js(f"innerWidth==={width} && innerHeight==={height}"), "Chrome viewport")
    time.sleep(.15)


def inspect(s, theme):
    wait_for(lambda:s.js("document.documentElement.dataset.theme") == theme, theme+" theme")
    colors = s.js(PALETTE)
    for surface in colors[:2]:
        value = surface["brightness"]
        verify(surface["alpha"]>200 and (value<120 if theme=="dark" else value>170),
               f"Unexpected {theme} background {surface}")
    menu = s.js(MENU)
    if menu["issues"]:
        s.header_issues.append(f"Header in {theme}: {menu}")
    print(theme,s.js("[innerWidth,innerHeight]"),[c["css"] for c in colors],
          menu["buttons"],"buttons, right margin",round(menu["margin"],1),flush=True)
    s.errors()
    return colors


def playing(s):
    if not s.js("looping"):
        s.click("#loop")
    if not s.js("!!voice"):
        s.click("#play")
    wait_for(lambda:s.js("voice && voice.source.loop && ctx.state==='running'"), "looping transport")
    wait_for(lambda:s.js(AUDIO)["levels"]>0, "audible start")
    s.js("""Object.assign(__studioQA,{source:voice.source,clock:ctx.currentTime,mark:stamp(),
        bytes:new Uint8Array(pcm.buffer,pcm.byteOffset,pcm.byteLength).slice(),
        history:[dirty(),undoStack.length,redoStack.length]}); true""")


def switch(s, theme):
    s.js("__studioQA.levels=0; __studioQA.peak=0; true")
    s.click("#themeToggle",.35)
    colors = inspect(s,theme)
    verify(s.js("localStorage.getItem('mf-theme')")==theme,"Theme was not stored locally")
    verify(s.js("""(() => {
      const q=__studioQA, bytes=new Uint8Array(pcm.buffer,pcm.byteOffset,pcm.byteLength);
      return stamp()===q.mark && bytes.length===q.bytes.length && bytes.every((v,i)=>v===q.bytes[i]) &&
        JSON.stringify(q.history)===JSON.stringify([dirty(),undoStack.length,redoStack.length]);
    })()"""), "Theme changed PCM, project or history")
    verify(s.js("voice?.source===__studioQA.source && ctx.state==='running' && ctx.currentTime>__studioQA.clock"),
           "Playback stopped or restarted while switching themes")
    wait_for(lambda:s.js(AUDIO)["levels"]>0, "audible signal after switching")
    verify(s.js("voice?.source===__studioQA.source && voice.source.loop"),"Loop interrupted")
    return colors


def reload(s, theme, expected):
    s.click("#play")
    verify(s.js("!voice && !dirty()"), "Unexpected state before reload")
    previous = s.js("performance.timeOrigin")
    s.call("Page.enable")
    s.call("Page.reload",ignoreCache=True)
    def loaded():
        try:
            return s.js(f"""performance.timeOrigin!=={previous} && document.readyState==='complete'
                && !!document.querySelector('#themeToggle') && !!pcm""")
        except RuntimeError:
            return False  # The old JavaScript context is destroyed during navigation.
    wait_for(loaded, "fresh document after reload", 12)
    if not s.js("!!window.__studioQA"):
        s.js(browser.MONITOR)
    time.sleep(.3)
    verify(inspect(s,theme)==expected,"Reload did not restore the selected palette")


def long_name(s):
    title=("Каменная стая — пещера под ледником, дальняя галерея, гул стража")[:64]
    s.click("#name")
    s.click("#title")
    s.ctrl("A")
    s.call("Input.insertText",text=title)
    s.click("#rename button")
    verify(s.js("doc.title")==title and s.js("dirty()"),"Rename failed")
    playing(s)
    for width in (1040,1151,1211):
        resize(s,width,700)
        inspect(s,"dark")
        switch(s,"light")
        switch(s,"dark")
    s.click("#play")
    s.ctrl("Z")
    verify(not s.js("dirty()"),"Theme toggle left an undo step after rename")


def scenario(s):
    s.start()
    s.header_issues=[]
    resize(s,1040,700)
    dark=inspect(s,"dark")
    playing(s)
    light=switch(s,"light")
    verify(sum(a["css"]!=b["css"] for a,b in zip(dark,light))>=3,"Only the header changed")
    reload(s,"light",light)
    resize(s,1440,920)
    inspect(s,"light")
    playing(s)
    verify(switch(s,"dark")==dark,"Dark palette not restored")
    reload(s,"dark",dark)
    long_name(s)
    verify(not s.header_issues,"\n".join(s.header_issues))
    print("PASS dark default, both palettes, continuous playback, unchanged PCM and stamp, persistence, headers")


if __name__=="__main__":
    sys.stdout.reconfigure(errors="backslashreplace")
    browser.scenario=scenario
    with tempfile.TemporaryDirectory(prefix="forge-theme-",ignore_cleanup_errors=True) as temp:
        browser.HERE=Path(temp)
        browser.main()
