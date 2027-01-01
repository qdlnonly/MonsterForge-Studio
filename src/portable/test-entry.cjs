"use strict";
// This file and all test data live in an isolated build tree only.
const {app}=require("electron");
const fs=require("node:fs"),path=require("node:path");
const root=process.env.MF_TEST_DIR;
const log=text=>fs.appendFileSync(path.join(root,"test.log"),text+"\n");
const output=path.join(root,"экспорт");
fs.mkdirSync(output);
app.commandLine.appendSwitch("mute-audio");
app.on("session-created",ses=>ses.enableNetworkEmulation({offline:true}));
app.on("web-contents-created",(_,wc)=>{
  wc.on("console-message",(_e,details)=>{
    if(details?.level==="error"||details?.level==="warning")log(details.message.slice(0,500));
  });
  wc.on("render-process-gone",(_,d)=>log("Renderer exited: "+d.reason));
});
const dialogs={
  save:(_win,options)=>path.join(output,path.basename(options.defaultPath)),
  folder:async()=>({canceled:false,filePaths:[output]})
};
(async()=>{
  const win=await require("./main.cjs").start({profile:path.join(root,"profile"),hidden:true,dialogs});
  const wc=win.webContents;
  // Also notify the renderer. Session-level offline emulation alone can leave
  // navigator.onLine reporting the host computer's network interface state.
  wc.debugger.attach();
  await wc.debugger.sendCommand("Network.enable");
  await wc.debugger.sendCommand("Network.emulateNetworkConditions",{
    offline:true,latency:0,downloadThroughput:0,uploadThroughput:0,connectionType:"none"
  });
  await wc.loadURL(wc.getURL());
  if(!await wc.executeJavaScript("isSecureContext && typeof require==='undefined' && typeof process==='undefined' && !!window.forgePortable"))
    throw Error("Renderer isolation or local protocol failed");
  if(await wc.executeJavaScript("navigator.onLine"))throw Error("Session is not offline");
  log("Isolated renderer, offline session OK");
  const samples=path.resolve(__dirname,"../../Examples");
  const projects=fs.readdirSync(samples,{recursive:true}).filter(name=>name.endsWith(".forge"));
  if(!projects.length)throw Error("No sample projects");
  for(const name of projects){
    const data=fs.readFileSync(path.join(samples,name),"utf8");
    const ok=await wc.executeJavaScript('!!checkProject(JSON.parse('+JSON.stringify(data)+'))[0]');
    if(!ok)throw Error("Project failed: "+name);
  }
  log("Example projects loaded: "+projects.length);
  const fixtures=JSON.parse(fs.readFileSync(path.join(root,"agent-check.json"),"utf8"));
  let matched=0;
  for(const test of fixtures){
    const text=fs.readFileSync(test.project,"utf8");
    const result=await wc.executeJavaScript(`(()=>{
      const all=projectSounds(checkProject(JSON.parse(${JSON.stringify(text)}))[0]);
      const format=formats.findIndex(([rate,bits])=>rate===${test.rate} && bits===${test.bits});
      return all.map(s=>b64(soundBytes(s,format)))
    })()`);
    if(result.length!==test.waves.length)throw Error("Wrong count for agent export");
    for(const [i,x] of result.entries()){
      if(!Buffer.from(x,"base64").equals(fs.readFileSync(test.waves[i])))throw Error("Agent and editor differ: "+test.waves[i]);
      matched++
    }
  }
  log("PASS agent and editor byte comparison: "+matched+" WAV");
  const result=await require("./self-test.cjs")(win,output);
  // Exercise an actual pointer capture and drag, separately from KeyW and
  // programmatic edits. CDP input belongs to this isolated test window only.
  const rect=await wc.executeJavaScript(`(()=>{
    selectSource('env-gale');pause(true);tabPage('pad');
    const r=pad.getBoundingClientRect();return [r.left,r.top,r.width,r.height]
  })()`);
  const drag=async(type,x,y)=>wc.debugger.sendCommand("Input.dispatchMouseEvent",{
    type,button:"left",buttons:type==="mouseReleased"?0:1,clickCount:1,
    x:Math.round(rect[0]+x*rect[2]),y:Math.round(rect[1]+(1-y)*rect[3])
  });
  await drag("mousePressed",.12,.28);
  for(const [x,y] of [[.23,.54],[.39,.86],[.53,.47],[.68,.64],[.83,.26]]){
    await new Promise(resolve=>setTimeout(resolve,64));
    await drag("mouseMoved",x,y)
  }
  await drag("mouseReleased",.83,.26);
  const take=await wc.executeJavaScript(`(()=>{
    pause(true);const l=active();
    return {drawn:l.drawn,points:l.path.length,travel:l.path.at(-1)[2]-l.path[0][2],
      level:Math.max(...l.path.map(p=>p[1])),audible:audible(pcm),seconds:l.duration}
  })()`);
  if(!take.drawn||take.points<4||take.travel<.6||take.level<.78||!take.audible||take.seconds<.2)
    throw Error("Mouse gesture capture failed: "+JSON.stringify(take));
  log("PASS mouse gesture and audible render");
  log("PASS "+JSON.stringify(result));
  app.exit(0);
})().catch(err=>{log("FAILED "+(err.stack||err));app.exit(1)});
