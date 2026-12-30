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
  const result=await require("./self-test.cjs")(win,output);
  log("PASS "+JSON.stringify(result));
  app.exit(0);
})().catch(err=>{log("FAILED "+(err.stack||err));app.exit(1)});
