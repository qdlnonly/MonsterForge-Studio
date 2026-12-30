"""Run python src/rev-qa/fx_check.py after assembling MonsterForge Studio."""
import json
import sys

sys.dont_write_bytecode = True
import loop_check as browser
from loop_check import check_wav, verify, wait_for
from sounds_check import name_sound, select, snapshot, stop, upload

CAVE_TAIL = 1460 * 24  # frames at 24 kHz
BAND = 4


def select_ray(s):
    s.click("#browse")
    verify(s.js("document.querySelectorAll('#shelf .voice').length===48"), "Full voice catalogue")
    s.click("#newVoices")
    ids = s.js("Array.from(document.querySelectorAll('#shelf .voice'),b=>+b.dataset.p)")
    verify(ids == list(range(24,48)), "New voices filter: "+str(ids))
    s.click('.voice[data-p="47"]')
    wait_for(lambda:s.js("active().preset===47 && !!voice"), "ray audition")
    verify(s.js("names[47]")=="Звёздный скат", "Last voice name")
    stop(s)


def drag_eq(s):
    # The graph leaves 15 CSS pixels above +12 dB and below -12 dB.
    _, _, _, h = wait_for(lambda:s.box("#eqPath"), "EQ canvas")
    x = (BAND+.5)/8
    verify(h > 60, "Collapsed equalizer")
    s.drag("#eqPath", [(x,.5-db*(h-30)/(24*h)) for db in range(7)])
    wait_for(lambda:s.js("rack && !rack.entry && !rack.frame"), "EQ pointer release")
    eq = s.js("rack.fx.eq")
    verify(eq == [0]*BAND+[6]+[0]*(7-BAND), "EQ drag modified unexpected bands: "+str(eq))
    verify(s.js("""+document.querySelector('[data-band="4"]').value===6 &&
                   document.querySelector('#eqPreset').value==='-1'"""), "Sliders disagree with graph")


def cave(s, dry):
    s.click("#effects")
    verify(s.js("rack && !MasterFX.active(rack.fx) && !voice"), "Unexpected initial effects")
    s.click('#fxChoices [data-fx="cave"]')
    s.drag("#fxAmount", [(.6,.5),(.7,.5),(.81,.5)])
    wait_for(lambda:s.js("rack && !rack.entry && !rack.frame"), "amount commit")
    settings = s.js("rack.fx")
    verify(settings["preset"]=="cave" and 73<=settings["amount"]<=90, "Effect slider: "+str(settings))
    first = s.pcm16()
    verify(len(first)==len(dry)+2*CAVE_TAIL, "Cave tail length")
    verify(any(first[len(dry):]) and first[:len(dry)]!=dry, "Effect or reverb tail silent")
    drag_eq(s)
    eq_pcm = s.pcm16()
    verify(eq_pcm!=first, "EQ made no change")
    s.ctrl("Z")
    verify(s.js("rack.fx")==settings and s.pcm16()==first, "Local undo did not group the drag")
    s.ctrl("Y")
    verify(s.pcm16()==eq_pcm, "Local redo changed audio")
    s.drag("#fxGain", [(.75,.5),(.65,.5),(.54,.5)])
    wait_for(lambda:s.js("rack && !rack.entry && !rack.frame"), "level commit")
    settings = s.js("rack.fx")
    wet = s.pcm16()
    verify(-8 <= settings["gain"] <= -3 and wet!=eq_pcm, "Output gain made no change")
    verify(s.js("!MasterFX.active(doc.fx) && effectsChanged()"), "Preview leaked into document")
    s.snap("fx")
    if s.js("!!voice"):
        s.click("#fxPlay")
    s.click("#fxDry")
    verify(s.js("rack.bypass && !!voice") and s.pcm16()==dry, "A/B dry signal")
    s.click("#fxDry")
    verify(s.js("!rack.bypass && rack.fx.preset==='cave'") and s.pcm16()==wet, "A/B wet signal")
    verify(s.js("""!!voice && voice.source.buffer.length===pcm.length &&
                   voice.source.buffer.getChannelData(0).every((v,i)=>pcm[i]===v)"""), "Stale monitor")
    s.click("#fxApply")
    stop(s)
    verify(s.js("!rack && document.querySelector('#effects').classList.contains('hasFx')"),
           "Effects button indicator")
    verify(s.js("doc.fx")==settings and s.pcm16()==wet, "Applied audio != preview")
    s.ctrl("Z")
    verify(s.pcm16()==dry and s.js("!MasterFX.active(doc.fx) && active().preset===47"), "Undo whole rack")
    s.ctrl("Y")
    verify(s.pcm16()==wet and s.js("doc.fx")==settings, "Redo whole rack")
    print("Cave, EQ and gain",settings,"tail",CAVE_TAIL,flush=True)
    return settings,wet


def cancel(s, expected):
    stop(s)
    before = snapshot(s)
    dirty = s.js("dirty()")
    s.click("#effects")
    verify(s.pcm16()==expected and s.js("!effectsChanged() && !voice"), "Reopening changed preview")
    s.click("#fxClear")
    verify(s.js("!MasterFX.active(rack.fx)") and s.pcm16()!=expected, "Clear did not reset effects")
    s.click("#fxCancel")
    verify(snapshot(s)==before and s.js("dirty()")==dirty, "Cancel changed document")
    verify(s.js("!rack && !voice") and s.pcm16()==expected, "Cancel did not restore transport and mix")


def transfer(s, settings):
    name_sound(s,"#addSound","Сигнал в пещере")
    s.click('#quick button[data-p="42"]')
    stop(s)
    original, clean = snapshot(s)
    verify(s.js("doc.soundIndex===1 && !MasterFX.active(doc.fx)"), "New sound inherited effect")
    s.click("#copyElement")
    select(s,"#fromSound",0)
    select(s,"#copyKind","fx")
    verify(s.js("document.querySelector('#fromLayer').disabled"), "Sound-wide FX allowed layer selection")
    s.click("#previewPart",0)
    wait_for(lambda:s.js("!!one"), "transfer audition")
    simulated = s.js("b64(pack16(one.source.buffer.getChannelData(0)))")
    verify(snapshot(s)==[original,clean], "Transfer audition modified the project")
    s.click("#applyElement")
    stop(s)
    verify(s.js("b64(pack16(pcm))")==simulated,"Copied settings differ from audition")
    verify(snapshot(s)==[original,{**clean,"fx":settings}], "Transfer changed layers or original sound")
    wet = s.pcm16()
    s.click("#seam")
    wait_for(lambda:s.js("doc.seam"), "activate seamless cycle")
    stop(s)
    loop = s.pcm16()
    verify(len(loop)==2*s.js("Math.round(active().duration*24000)"), "Wrong cycle period")
    verify(len(wet)-len(loop)==2*CAVE_TAIL, "Tail was retained or cycle shortened")
    verify(s.js("MasterFX.active(doc.fx) && b64(pack16(pcm))!==b64(pack16(dryMix(doc.layers)))"),
           "Cycle bypassed effects")
    verify(s.js("pcm.every(v=>Number.isFinite(v) && Math.abs(v)<=1)"), "Invalid loop samples")
    s.click("#seam")
    verify(s.pcm16()==wet, "Disabling cycle did not restore cave tail")
    s.click("#seam")
    stop(s)
    verify(s.pcm16()==loop and snapshot(s)[0]==original,"Cycle not deterministic or original changed")
    return loop


def scenario(s):
    s.start()
    select_ray(s)
    dry = s.pcm16()
    settings, wet = cave(s,dry)
    cancel(s,wet)
    check_wav(s.download("#export",".wav"),wet,False)
    loop = transfer(s,settings)
    sounds = snapshot(s)
    project = s.download("#save",".forge")
    file = json.loads(project.read_text(encoding="utf-8-sig"))
    verify(file["version"]==7 and file["project"]["selectedSound"]==1, "Expected v7 project")
    verify(file["project"]["sounds"]==sounds, "Saved contents differ")
    s.click("#new")
    if s.box("#discard"):
        s.click("#discard")
    verify(s.js("projectSounds().length===1 && !MasterFX.active(doc.fx)"),"New project retained FX")
    upload(s,"#import",project)
    wait_for(lambda:s.js("projectSounds().length===2 && doc.soundIndex===1"),"opening v7 project")
    verify(snapshot(s)==sounds and s.js("!dirty()") and s.pcm16()==loop,"Loop roundtrip")
    cancel(s,loop)
    check_wav(s.download("#export",".wav"),loop,True)
    s.click('#soundTabs button[data-index="0"]')
    verify(s.js("active().preset===47 && !dirty()") and s.pcm16()==wet,"One-shot roundtrip")
    check_wav(s.download("#export",".wav"),wet,False)
    s.errors()
    print("PASS 48 voices, cave tail, EQ, level, A/B, local/global undo, cancel, copy, loop, v7 and WAV")


if __name__=="__main__":
    sys.stdout.reconfigure(errors="backslashreplace")
    browser.HERE=browser.HERE/"effects"
    browser.HERE.mkdir(exist_ok=True)
    browser.scenario=scenario
    try:
        browser.main()
    except Exception as exc:
        print("FAIL",repr(exc))
        sys.exit(1)
