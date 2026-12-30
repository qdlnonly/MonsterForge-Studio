"""Run python src/rev-qa/sounds_check.py after building Studio."""
import json
import math
import sys
import time
import zipfile

sys.dont_write_bytecode = True
import loop_check as browser
from loop_check import AUDIO, check_wav, verify, wait_for

NAMES = ("Зов стаи", "Тяжёлое дыхание", "Ледяное эхо")
CYCLE = ("seam", "seamAuto", "seamMs")
RECORDING = ("recording", "mix", "grain")
CURVES = ("bend", "amp")
GESTURE = ("action", "drawn", "duration", "path")


def same(a, b, keys, label):
    diff = [k for k in keys if a.get(k) != b.get(k)]
    verify(not diff, label+" differs in "+", ".join(diff))


def snapshot(s):
    s.errors()
    return s.js("projectSounds()")


def upload(s, selector, file):
    page = s.call("DOM.getDocument")["root"]["nodeId"]
    field = s.call("DOM.querySelector", nodeId=page, selector=selector)["nodeId"]
    verify(field, "Missing file input "+selector)
    s.call("DOM.setFileInputFiles", nodeId=field, files=[str(file)])


def stop(s):
    if s.js("!!voice"):
        s.click("#play")
    wait_for(lambda:s.js("!voice && !one"), "transport stop")


def name_sound(s, command, name):
    s.click(command)
    s.click("#soundName")
    s.ctrl("A")
    s.call("Input.insertText", text=name)
    verify(s.js("document.querySelector('#soundName').value")==name, "Sound name input mismatch")
    s.click("#confirmSound")
    wait_for(lambda:s.js("doc.soundName")==name, "sound "+name)
    print(command, name, "index", s.js("doc.soundIndex"), flush=True)


def select(s, selector, value):
    """Use Chrome's keyboard handling for native selects, including their change events."""
    el = "document.querySelector("+json.dumps(selector)+")"
    value = str(value)
    choices = wait_for(lambda:s.js(f"{el} && Array.from({el}.options,o=>o.value)"), selector)
    verify(value in choices, f"{selector} lacks {value!r} in {choices}")
    if s.js(el+".value")==value:
        return
    verify(not s.js(el+".disabled"), selector+" disabled")
    for _ in range(len(choices)+1):
        index = s.js(el+".selectedIndex")
        if s.js(el+".value")==value:
            return
        # Refocus after a change listener replaces dependent selects.
        s.js(el+".focus({preventScroll:true})")
        key, code = ("ArrowDown",40) if index < choices.index(value) else ("ArrowUp",38)
        for action in ("rawKeyDown","keyUp"):
            s.call("Input.dispatchKeyEvent", type=action, code=key, key=key,
                   windowsVirtualKeyCode=code, nativeVirtualKeyCode=code)
        time.sleep(.035)
    raise RuntimeError(f"Could not select {value} in {selector}")


def copy_part(s, kind, source=0, layer=0):
    s.click("#copyElement")
    select(s,"#fromSound",source)
    select(s,"#copyKind",kind)
    select(s,"#fromLayer",layer)
    if kind=="layer":
        before=snapshot(s)
        s.click("#previewPart",0)
        wait_for(lambda:s.js("!!one"), "copied layer preview")
        verify(snapshot(s)==before,"Preview modified the project")
        simulated=s.js("b64(pack16(one.source.buffer.getChannelData(0)))")
    s.click("#applyElement")
    wait_for(lambda:not s.box("#applyElement"), "apply "+kind)
    if kind=="layer":
        verify(s.js("b64(pack16(pcm))")==simulated,"Preview differs from copied layer mix")
    print("Copied",kind,"from",source,layer,"to",s.js("doc.soundIndex"),flush=True)
    return s.js("active()")


def switch(s, index, clean=False):
    stop(s)
    s.click(f'#soundTabs button[data-index="{index}"]')
    verify(s.js("doc.soundIndex")==index and s.js("doc.soundName")==NAMES[index], "Wrong sound tab")
    verify(s.js("!voice && !one"), "Switching a stopped sound triggered playback")
    if clean:
        verify(s.js("!dirty()"), "Changing tabs dirtied a saved project")


def listen(s):
    stop(s)
    s.click("#rewind")
    s.js("__studioQA.peak=0; __studioQA.levels=0; true")
    s.click("#play",0)
    wait_for(lambda:s.js("!!voice"), "playback")
    verify(s.js("voice.source.buffer.getChannelData(0).every((v,i)=>pcm[i]===v) && voice.source.buffer.length===pcm.length"),
           "Transport is playing stale audio")
    wait_for(lambda:(s.js(AUDIO) or {}).get("levels",0)>=3, "audible output at master",2)
    stop(s)


def make_source(s):
    name_sound(s,"#renameSound",NAMES[0])
    s.click('#quick button[data-p="5"]')
    stop(s)
    s.drag("#pad",[(.12+.72*i/27, .73-.49*math.sin(math.pi*i/27)) for i in range(28)], .032)
    wait_for(lambda:s.js("active().drawn"),"mouse recording")
    # Import our own freshly exported sound so v7 must embed a real custom take.
    seed = s.download("#export",".wav")
    check_wav(seed,s.pcm16(),False)
    seed=seed.rename(seed.with_name("Запись животного.wav"))
    s.click("#recordTab")
    upload(s,"#audiofile",seed)
    wait_for(lambda:s.js("active().recording.startsWith('user_') && active().mix>0"), "custom audio")
    s.click("#controlsTab")
    s.click("#openLab")
    s.click('#labTabs button[data-tab="2"]')
    for key,cmd in (("bend","up"),("amp","down")):
        s.click(f'#contour [data-key="{key}"]')
        s.click(f'#contour [data-cmd="{cmd}"]')
    s.click("#applyLab")
    verify(s.js("active().bend.some(x=>x!==0) && active().amp.some(x=>x!==100)"),"No custom curves")
    s.click("#seam")
    s.click('#cycle [data-shape="hum"]')
    s.click("#curvesTab")
    s.drag("#motion .mo-grid",[(.46,.31),(.46,.22),(.46,.14)])
    wait_for(lambda:s.js("!!active().cycleEdits.hum"), "edited hum shape")
    stop(s)
    verify(s.js("doc.seam && active().live && active().drawn && active().preset===5"),"Source setup failed")
    return snapshot(s)[0], s.pcm16()


def scenario(s):
    s.start()
    verify(s.js("projectSounds().length===1 && doc.soundIndex===0 && !dirty()"),"Unexpected initial document")
    tone = [k for k in s.js("toneKeys") if k not in RECORDING+CURVES] + ["live"]
    first, first_pcm = make_source(s)
    source = first["layers"][first["selected"]]
    name_sound(s,"#addSound",NAMES[1])
    verify(s.js("doc.soundIndex===1 && doc.layers.length===1 && projectSounds().length===2"),"New sound location")
    dst = s.js("active()")
    same(dst,source,tone+list(RECORDING),"Inherited voice and recording")
    verify(dst["action"]=="growl" and not dst["drawn"] and dst["path"]!=source["path"], "Unexpected inherited motion")
    verify(dst["bend"]==[0]*9 and dst["amp"]==[100]*9, "New sound inherited intonation")
    s.click('#quick button[data-p="10"]')
    s.click("#recordTab")
    select(s,"#animal","raven")
    s.click("#controlsTab")
    s.click("#padTab")
    s.click('#actions button[data-action="attack"]')
    before=s.js("active()")
    verify(before["preset"]==10 and before["recording"]=="raven","Target setup failed")
    voice=copy_part(s,"voice")
    same(voice,source,tone,"Voice")
    same(voice,before,RECORDING+CURVES+GESTURE,"Voice isolation")
    curves=copy_part(s,"curves")
    same(curves,source,CURVES,"Intonation")
    same(curves,voice,RECORDING+GESTURE,"Curve isolation")
    gesture=copy_part(s,"gesture")
    same(gesture,source,("duration","action","drawn"),"Gesture")
    verify(gesture["path"]==source["cycleEdits"]["hum"],"Gesture did not use active cycle shape")
    same(gesture,curves,RECORDING+CURVES,"Gesture isolation")
    recording=copy_part(s,"recording")
    same(recording,source,RECORDING,"Recording")
    same(recording,gesture,CURVES+GESTURE,"Recording isolation")
    cycle=copy_part(s,"cycle")
    same(snapshot(s)[1],first,CYCLE,"Cycle settings")
    same(cycle,source,("cycleShape","cycleEdits"),"Cycle source")
    same(cycle,recording,GESTURE,"Cycle replaced raw gesture")
    s.click('#quick button[data-p="10"]')
    target=s.js("active()")
    copy_part(s,"layer")
    second=snapshot(s)[1]
    verify(len(second["layers"])==2 and second["layers"][0]==target,"Layer copy overwrote the destination")
    same(second["layers"][1],source,tone+list(RECORDING+CURVES+GESTURE),"Copied layer")
    verify(snapshot(s)[0]==first,"Modifying a copied element changed the original")
    second_pcm=s.pcm16()
    name_sound(s,"#cloneSound",NAMES[2])
    clone=snapshot(s)[2]
    verify(s.js("doc.soundIndex===2 && projectSounds().length===3"),"Clone did not append")
    same(clone,second,("layers",)+CYCLE,"Cloned sound")
    verify(s.pcm16()==second_pcm,"Clone does not sound like its source")
    s.click('#quick button[data-p="23"]')
    copied=copy_part(s,"voice",source=1,layer=1)
    same(copied,second["layers"][1],tone,"Non-first source layer")
    s.click('#quick button[data-p="17"]')
    if s.js("doc.seam"):
        s.click("#seam")
    stop(s)
    verify(snapshot(s)[:2]==[first,second],"Editing a clone changed a sibling")
    third_pcm=s.pcm16()
    verify(len({first_pcm,second_pcm,third_pcm})==3,"Different sounds produced identical PCM")
    expected=[first_pcm,second_pcm,third_pcm]
    switch(s,1)
    verify(s.pcm16()==second_pcm,"Returning to the original changed its PCM")
    sounds=snapshot(s)
    s.snap("sounds")
    project=s.download("#save",".forge")
    file=json.loads(project.read_text(encoding="utf-8-sig"))
    data=file["project"]
    verify(file["version"]==7 and data["selectedSound"]==1,"Version or saved selection mismatch")
    verify(data["sounds"]==sounds and [a["name"] for a in sounds]==list(NAMES),"Saved sound order or content mismatch")
    material=s.js("takes.get("+json.dumps(source["recording"])+").data")
    verify(file["recordings"][source["recording"]]["data"]==material,"Embedded take mismatch")
    s.click("#new")
    if s.box("#discard"):
        s.click("#discard")
    verify(s.js("projectSounds().length===1"),"New project did not reset the sound list")
    upload(s,"#import",project)
    wait_for(lambda:s.js("projectSounds().length===3"),"opening v7 document")
    verify(s.js("doc.soundIndex===1 && !dirty()") and snapshot(s)==sounds,"Project roundtrip or selection mismatch")
    wavs={}
    for index in (0,2,1):
        switch(s,index,clean=True)
        verify(s.pcm16()==expected[index],f"Reloaded PCM differs for {index}")
        listen(s)
        wav=s.download("#export",".wav")
        check_wav(wav,expected[index],sounds[index]["seam"])
        wavs[data["title"]+" — "+NAMES[index]+".wav"]=wav.read_bytes()
        verify(s.js("!dirty()"),"Listening or export changed the project")
    s.click("#exportSounds")
    s.snap("batch")
    archive=s.download("#batchStart",".zip")
    with zipfile.ZipFile(archive) as z:
        verify(z.testzip() is None and len(z.namelist())==3 and set(z.namelist())==set(wavs),
               "Unexpected ZIP content: "+str(z.namelist()))
        for name,expected_wav in wavs.items():
            verify(z.read(name)==expected_wav,"Single vs batch WAV mismatch: "+name)
    verify(s.js("!dirty() && doc.soundIndex===1") and snapshot(s)==sounds,"Batch changed document")
    s.errors()
    print("PASS 3 named sounds, 6 copy modes, clone, v7, custom take, playback, WAVs and ZIP")


if __name__=="__main__":
    sys.stdout.reconfigure(errors="backslashreplace")
    # Reuse the isolated browser launcher. Only this process sees these bindings.
    browser.HERE=browser.HERE/"sounds"
    browser.HERE.mkdir(exist_ok=True)
    browser.scenario=scenario
    try:
        browser.main()
    except Exception as exc:
        print("FAIL",repr(exc))
        sys.exit(1)
