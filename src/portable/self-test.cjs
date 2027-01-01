"use strict";
// Test build only. Invoked after loadURL in a fresh hidden BrowserWindow.
// Use the application's own buttons and IPC before auto.test stubs download().
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

function filesIn(folder) {
  return fs.readdirSync(folder,{withFileTypes:true}).flatMap(entry=>{
    const file=path.join(folder,entry.name);
    if(entry.isDirectory()) return filesIn(file);
    return entry.isFile() && /\.(wav|forge)$/i.test(file) ? [file] : [];
  });
}

function readWave(file) {
  const b=fs.readFileSync(file), u32=i=>b.readUInt32LE(i);
  assert.equal(b.toString("ascii",0,4),"RIFF",file);
  assert.equal(u32(4),b.length-8,file);
  assert.equal(b.toString("ascii",8,16),"WAVEfmt ",file);
  assert.equal(u32(16),16,file);
  assert.equal(u32(20),0x10001,"Mono PCM: "+file);
  const rate=u32(24), bits=b.readUInt16LE(34), stride=bits/8;
  assert([24000,48000].includes(rate) && [16,24].includes(bits),file);
  assert.equal(u32(28),stride*rate,file);
  assert.equal(b.readUInt16LE(32),stride,file);
  assert.equal(b.toString("ascii",36,40),"data",file);
  const size=u32(40), end=44+size+(size&1), frames=size/stride;
  assert(size && !(size%stride) && end<=b.length && b.subarray(44,44+size).some(v=>v),file);
  const loop=b.length>end;
  if(loop) {
    assert.equal(b.length,end+68,file);
    assert.equal(b.toString("ascii",end,end+4),"smpl",file);
    assert.equal(u32(end+36),1,file);
    assert.equal(u32(end+52),0,file);
    assert.equal(u32(end+56),frames-1,file);
  }
  return {rate,bits,frames,loop,bytes:b};
}

// The following two functions run in the page, without any Node bindings.
async function exercise() {
  const check=(ok,message)=>{if(!ok) throw Error(message)};
  const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const click=id=>{
    const button=$(id);
    check(button && !button.disabled,"Unavailable button "+id);
    button.click();
  };
  const errors=window.__portableIssues=[];
  addEventListener("error",event=>errors.push(event.message));
  addEventListener("unhandledrejection",event=>errors.push(String(event.reason)));
  check(typeof window.forgePortable?.begin==="function" && typeof window.forgePortable?.write==="function","Portable bridge missing");
  check(!dirty() && !voice && audible(pcm),"Expected fresh Studio");
  const original=stamp();
  click("#agentSetup");
  for(let i=0;i<80&&!$("#agentConfig").value;i++)await sleep(35);
  check($("#agentConfig").value.includes("[mcp_servers.monsterforge]"),"No Codex configuration");
  click('[data-client="claude"]');
  check(JSON.parse($("#agentConfig").value).mcpServers.monsterforge.args[1]==="mcp","No Claude configuration");
  click('[data-client="cli"]');
  check($("#agentConfig").value.includes("MonsterForge-Agent.cmd"),"CLI example missing");
  click("#dismiss");
  check(original===stamp()&&!dirty(),"Connection setup altered the document");
  await primeLive();
  check(window.AudioWorkletNode && liveNode instanceof AudioWorkletNode,"AudioWorklet fallback: "+liveNode?.constructor.name);
  liveNode.addEventListener("processorerror",()=>errors.push("AudioWorklet processor error"));
  if(ctx.state==="suspended") await ctx.resume();
  const analyser=ctx.createAnalyser();
  analyser.fftSize=1024;
  const samples=new Float32Array(analyser.fftSize);
  master.connect(analyser);
  async function listen(label) {
    const start=ctx.currentTime;
    let hits=0;
    for(let i=0;i<30;i++) {
      await sleep(40);
      analyser.getFloatTimeDomainData(samples);
      if(samples.some(v=>Math.abs(v)>.0005)) hits++;
      if(hits>=3 && ctx.currentTime-start>.16) break;
    }
    check(ctx.state==="running" && ctx.currentTime-start>.16 && hits>=3,label+" not audible: "+ctx.state+" hits="+hits+" t="+ctx.currentTime+" armed="+stroke?.armed+" errors="+JSON.stringify(errors));
  }
  const key=code=>document.body.dispatchEvent(new KeyboardEvent("keydown",{code,bubbles:true}));
  key("KeyW");
  await listen("Live worklet");
  check(stroke?.armed,"Live gesture not armed");
  key("Escape");
  await sleep(120);
  check(!stroke && original===stamp() && !dirty(),"Cancelled gesture altered project");
  click("#loop");click("#play");
  const source=voice.source;
  await listen("Loop");
  click("#themeToggle");
  await listen("Loop after theme change");
  check(voice?.source===source && source.loop && original===stamp(),"Playback restarted");
  click("#themeToggle");click("#play");click("#loop");
  for(const g of ForgeSources.groups.values()){
    // Sustain a signal across multiple analyser frames instead of a 70 ms click.
    if(g.id==="interface")lastPreset.set(g.id,"ui-open");
    if(g.id==="movement")lastPreset.set(g.id,"move-swoosh");
    click('[data-group="'+g.id+'"]');pause(true);
    await sleep(110);
    key("KeyW");await listen(g.id+" worklet");
    check(stroke?.armed && sourceGroup(stroke.layer)===g.id,"Live source unavailable: "+g.id);
    key("Escape");await sleep(110);
    click("#undo");pause(true);
    lastPreset.delete(g.id);
    check(!dirty() && original===stamp(),"Source history changed on cancellation");
  }
  master.disconnect(analyser);
  pause(true);

  click("#name");
  $("#title").value="Проверка голоса";
  $("#rename").requestSubmit();
  click("#addSound");
  $("#soundName").value="Дальний рёв";
  $("#soundName").dispatchEvent(new Event("input",{bubbles:true}));
  click("#confirmSound");click("#seam");pause(true);
  check(doc.soundIndex===1 && doc.seam && dirty(),"Two sounds should be dirty");
  const mark=stamp();
  click("#new");click("#back");
  check(dirty() && mark===stamp(),"Cancel new lost edits");

  async function write(button,event,extension) {
    let timer,listener;
    const completion=new Promise((resolve,reject)=>{
      listener=e=>resolve(e.detail);
      addEventListener(event,listener);
      timer=setTimeout(()=>reject(Error("No "+event+" after "+button)),15000);
    });
    try {
      click(button);
      const result=await completion;
      check(result?.status==="saved" && (extension?result.extension===extension:result.count===2),
            button+" failed: "+JSON.stringify(result));
    } finally {
      clearTimeout(timer);
      removeEventListener(event,listener);
    }
    check(!dirty() && stamp()===mark && pending===null && !batchBusy,button+" changed or left pending edits");
  }
  setFormat(0);
  await write("#save","forge-download",".forge");
  await write("#export","forge-download",".wav");
  click("#exportSounds");
  $("#batchFormat").value="3";
  $("#batchFormat").dispatchEvent(new Event("change",{bubbles:true}));
  await write("#batchStart","forge-wavs");
  setFormat(0);
  return {mark,project:JSON.stringify(projectData()),pcm:b64(pack16(pcm)),
          batch:projectSounds().map(sound=>b64(soundBytes(sound,3)))};
}

async function reopen(data) {
  $("#new").click();
  if(dirty() || stamp()===data.mark) throw Error("Could not reset document");
  const transfer=new DataTransfer();
  transfer.items.add(new File([Uint8Array.from(atob(data.bytes),c=>c.charCodeAt(0))],data.name));
  const field=$("#import");
  field.files=transfer.files;
  field.dispatchEvent(new Event("change",{bubbles:true}));
  const until=performance.now()+5000;
  while(doc.soundIndex!==1 && performance.now()<until) await new Promise(resolve=>setTimeout(resolve,25));
  if(dirty() || doc.soundIndex!==1 || b64(pack16(pcm))!==data.pcm) throw Error("Saved project did not reopen exactly");
  const project=JSON.stringify(projectData());
  $("#new").click();
  if(dirty() || doc.others.length || looping || !audible(pcm)) throw Error("Failed to restore initial project");
  return project;
}

module.exports=async function run(win,outputFolder) {
  const suite=fs.readFileSync(path.join(__dirname,"auto.test"),"utf8");
  // Carry the original renderer stack across Electron's serialization boundary.
  async function evaluate(stage,body,timeout=45000) {
    const code=`(async()=>{try{return {value:await (async()=>{${body}\n})()}}
      catch(error){return {error:String(error?.stack||error)}}})()\n//# sourceURL=portable-${stage}.js`;
    let timer;
    try {
      const result=await Promise.race([
        win.webContents.executeJavaScript(code,true),
        new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(stage+" timed out")),timeout)})
      ]);
      if(result.error) throw Error(stage+": "+result.error);
      return result.value;
    } finally {clearTimeout(timer)}
  }

  const before=new Set(filesIn(outputFolder));
  const recent=()=>filesIn(outputFolder).filter(file=>!before.has(file));
  const waves=()=>recent().filter(file=>/\.wav$/i.test(file)).map(readWave);
  const data=await evaluate("native",`return (${exercise})();`,120000);
  const projects=recent().filter(file=>/\.forge$/i.test(file));
  assert.equal(projects.length,1,"Expected one native .forge file");
  const bytes=fs.readFileSync(projects[0]);
  const saved=JSON.parse(bytes.toString("utf8").replace(/^\uFEFF/,""));
  assert.equal(saved.format,"MonsterForge Studio");
  assert.equal(saved.version,7);
  assert.deepEqual(saved.project,JSON.parse(data.project));
  const initial=waves();
  assert.equal(initial.length,3,"One single and two batch WAV files");
  const solo=initial.find(w=>w.rate===24000 && w.bits===16 && w.loop);
  assert(solo && solo.bytes.subarray(44,44+2*solo.frames).equals(Buffer.from(data.pcm,"base64")),
         "Exported loop does not match preview");
  for(const expected of data.batch) {
    const b=Buffer.from(expected,"base64");
    assert(initial.some(w=>w.rate===48000 && w.bits===24 && w.bytes.equals(b)),"Incorrect 48/24 batch WAV");
  }
  const input={name:path.basename(projects[0]),bytes:bytes.toString("base64"),mark:data.mark,pcm:data.pcm};
  // The importer may reconstruct layer keys in a different property order.
  const reopened=await evaluate("reopen",`return (${reopen})(${JSON.stringify(input)});`);
  assert.deepEqual(JSON.parse(reopened),saved.project);
  const scene=await evaluate("nativeScene",`
    $("#scenes").click();$$(".sceneAdd")[2].click();pause(true);
    const layers=doc.layers;
    if(doc.soundIndex!==1||!layers.some(l=>l.source)||!layers.some(l=>!l.source))throw Error("Expected mixed scene");
    const save=id=>new Promise((resolve,reject)=>{
      window.addEventListener("forge-download",e=>e.detail.status==="saved"?resolve():reject(Error(id)),{once:true});
      $(id).click()
    });
    $("#name").click();$("#title").value="Смешанная сцена";$("#rename").requestSubmit();
    setFormat(0);await save("#save");await save("#export");
    return {mark:stamp(),pcm:b64(pack16(pcm)),wave:b64(soundBytes(soundData(doc)))}
  `);
  const sceneFiles=recent().filter(file=>file.endsWith(".forge")&&file!==projects[0]);
  assert.equal(sceneFiles.length,1);
  const sceneData=fs.readFileSync(sceneFiles[0]);
  const stored=JSON.parse(sceneData.toString("utf8"));
  assert.equal(stored.version,8);
  assert(waves().some(w=>w.bytes.equals(Buffer.from(scene.wave,"base64"))),"Scene WAV differs from preview");
  const mixed={name:path.basename(sceneFiles[0]),bytes:sceneData.toString("base64"),mark:scene.mark,pcm:scene.pcm};
  const replay=await evaluate("restoreScene",`return (${reopen})(${JSON.stringify(mixed)});`);
  assert.deepEqual(JSON.parse(replay),stored.project);
  const result=await evaluate("auto",`const realDownload=download;
    try {
      ${suite}
      return {tests,audio:liveNode.constructor.name,errors:window.__portableIssues};
    } finally {download=realDownload}`,220000);
  assert.deepEqual(result.errors,[],"Uncaught renderer errors");
  assert(result.tests>=215,"Incomplete auto.test: "+result.tests);
  const wav=waves().length;
  const steps=recent().filter(file=>/^step_stone_\d{2}\.wav$/.test(path.basename(file))).sort();
  assert.equal(steps.length,30);
  const fragments=new Set();
  for(const [i,file] of steps.entries()){
    assert.equal(path.basename(file),"step_stone_"+String(i+1).padStart(2,"0")+".wav");
    const clip=readWave(file);
    assert(!clip.loop&&clip.frames/clip.rate>=.61*.92&&clip.frames/clip.rate<=.61*1.08);
    fragments.add(clip.bytes.subarray(44,1500).toString("base64"))
  }
  assert.equal(fragments.size,30,"series produced duplicates");
  assert.equal(wav,3+1+2+5+2+30,"Missing or overwritten native batch WAV files");
  return {tests:result.tests,audio:result.audio,roundtrip:true,wav};
};
