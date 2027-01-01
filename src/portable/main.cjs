"use strict";
// This process owns the filesystem and native dialogs. The page has no Node API.
const {app, BrowserWindow, dialog, ipcMain, nativeTheme, protocol, screen, session, Menu} = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const {writeNew, wavName} = require("./batch.cjs");
const home = "studio://monsterforge/index.html";
const title = "MonsterForge Studio";

function installPage() {
  const ui = session.defaultSession;
  ui.setPermissionCheckHandler(()=>false);
  ui.setPermissionRequestHandler((_contents, _permission, finish)=>finish(false));
  ui.webRequest.onBeforeRequest((request, finish)=>{
    const scheme = new URL(request.url).protocol;
    finish({cancel: !["studio:", "blob:", "data:", "about:"].includes(scheme)});
  });
  const html = fs.readFileSync(path.join(__dirname, "index.html"),"utf8");
  // Only serve the embedded page. No directory mapping, localhost port or external URLs.
  const nonce = require("node:crypto").randomBytes(20).toString("base64");
  const content = html.replace(/<script(?=[ >])/g, '<script nonce="'+nonce+'"');
  const headers = {
    "Content-Type":"text/html; charset=utf-8",
    "Cache-Control":"no-store",
    "Content-Security-Policy":"default-src 'none'; script-src 'nonce-"+nonce+"' data:; "+
      "style-src 'unsafe-inline'; img-src data:; media-src blob: data:; worker-src data: blob:; "+
      "connect-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"
  };
  ui.protocol.handle("studio", req=>req.url===home && req.method==="GET" ?
    new Response(content,{headers}) : new Response(null,{status:404}));
}

function attachFiles(win, dialogs) {
  const wc = win.webContents;
  const fromStudio = e => !win.isDestroyed() && e.sender===wc && e.senderFrame===wc.mainFrame && wc.getURL()===home;
  const send = (channel, payload)=>{if(!wc.isDestroyed())wc.send(channel,payload)};
  const downloads = new Set();
  wc.session.on("will-download",(e,item,source)=>{
    if(source!==wc || wc.getURL()!==home || !item.getURL().startsWith("blob:")){
      e.preventDefault();return;
    }
    const proposed=path.basename(item.getFilename());
    const extension=path.extname(proposed).toLowerCase();
    const result=(status,name=proposed)=>send("studio:download",{status,extension,name});
    if(![".forge",".wav"].includes(extension)){
      e.preventDefault();result("error");return;
    }
    try{
      const name = extension===".wav" ? wavName(proposed) : proposed;
      const target = dialogs.save(win,{
        title:extension===".forge"?"Сохранить проект":"Экспорт WAV",
        defaultPath:name,
        filters:[{name:extension===".forge"?"Проект MonsterForge":"Аудио WAV",extensions:[extension.slice(1)]}]
      });
      if(!target){e.preventDefault();result("cancelled");return}
      if(path.extname(target).toLowerCase()!==extension || path.basename(target).includes(":")){
        e.preventDefault();result("error");return;
      }
      item.setSavePath(target);
      downloads.add(item);
      item.once("done",(_e,state)=>{
        downloads.delete(item);
        result(state==="completed"?"saved":state==="cancelled"?"cancelled":"error",path.basename(target));
      });
    }catch{e.preventDefault();result("error")}
  });

  // Only the native folder picker can change the workspace in a snippet.
  // Never write a client configuration or execute a command from this page.
  const agentConfig=require("./agent/configuration.cjs");
  const agentWorkspace=require("./agent/workspace.cjs");
  let agentRoot=agentWorkspace.defaultWorkspace();
  ipcMain.handle("studio:agent",async(e,action,kind)=>{
    if(!fromStudio(e)||!["choose","show","copy"].includes(action)||!["codex","claude","cli"].includes(kind)){
      throw Error("Invalid configuration request")
    }
    if(action==="choose"){
      const choice=await dialogs.folder(win,{
        title:"Выберите отдельную рабочую папку для ИИ-агента",properties:["openDirectory","createDirectory"]
      });
      if(!choice.canceled&&choice.filePaths.length){
        const selected=agentWorkspace.workspace(choice.filePaths[0]);
        selected.check();
        agentRoot=selected.root
      }
    }
    const value=agentConfig.snippets(agentRoot);
    if(action==="copy")require("electron").clipboard.writeText(value[kind]);
    return value
  });

  // One directory selection per export. Never accept a destination path from the page.
  let batch=null, timer=null;
  function reset(){
    clearTimeout(timer);
    batch=null;
  }
  function arm(){clearTimeout(timer);timer=setTimeout(reset,60000)}
  ipcMain.handle("studio:begin",async (e,total)=>{
    if(!fromStudio(e)||batch||!Number.isInteger(total)||total<1||total>64)throw Error("Invalid batch");
    const next={total,count:0,folder:null,writing:false};
    batch=next;
    try{
      const choice=await dialogs.folder(win,{
        title:"Выберите папку для всех звуков WAV",
        properties:["openDirectory","createDirectory"]
      });
      if(choice.canceled||!choice.filePaths.length){reset();return {status:"cancelled",count:0}}
      next.folder=choice.filePaths[0];
      arm();return {status:"ready"};
    }catch(err){reset();throw err}
  });
  ipcMain.handle("studio:write",async(e,index,name,bytes)=>{
    const b=batch;
    if(!fromStudio(e)||!b?.folder||b.writing||index!==b.count)throw Error("Invalid batch order");
    b.writing=true;clearTimeout(timer);
    try{
      await writeNew(b.folder,name,bytes);
      b.count++;
      if(b.count===b.total){reset();return {status:"saved",count:b.count,folder:b.folder}}
      b.writing=false;arm();return {status:"ready"};
    }catch{
      reset();
      return {status:"error",count:b.count,error:"Не удалось сохранить WAV. Проверьте имена и свободное место."};
    }
  });
  ipcMain.on("studio:cancel",e=>{if(fromStudio(e)&&batch?.folder&&!batch.writing)reset()});
  ipcMain.on("studio:theme",(e,mode)=>{
    if(fromStudio(e)&&(mode==="dark"||mode==="light"))nativeTheme.themeSource=mode;
  });
  win.on("close",e=>{
    if(batch||downloads.size){
      e.preventDefault();
      send("studio:busy","Дождись завершения сохранения.");
    }
  });
  win.on("closed",reset);
  wc.on("will-prevent-unload",e=>{
    const action=dialog.showMessageBoxSync(win,{
      type:"question",title,message:"Закрыть проект без сохранения?",
      detail:"Несохранённые изменения будут потеряны.",
      buttons:["Вернуться к проекту","Закрыть без сохранения"],cancelId:0,defaultId:0,noLink:true
    });
    if(action===1)e.preventDefault();
  });
}

async function start({profile,hidden=false,dialogs={save:dialog.showSaveDialogSync,folder:dialog.showOpenDialog}}={}) {
  const profilePath=profile||path.join(process.env.LOCALAPPDATA||app.getPath("appData"),"MonsterForge","Studio");
  fs.mkdirSync(profilePath,{recursive:true});
  app.setPath("userData",profilePath);
  app.setPath("sessionData",profilePath);
  app.commandLine.appendSwitch("disable-background-networking");
  app.commandLine.appendSwitch("disable-component-update");
  app.commandLine.appendSwitch("disable-sync");
  app.commandLine.appendSwitch("disable-domain-reliability");
  app.commandLine.appendSwitch("autoplay-policy","no-user-gesture-required");
  protocol.registerSchemesAsPrivileged([{scheme:"studio",privileges:{standard:true,secure:true,supportFetchAPI:true}}]);
  await app.whenReady();
  Menu.setApplicationMenu(null);
  nativeTheme.themeSource="dark";
  installPage();
  const work=screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
  const width=Math.min(work.width,1440),height=Math.min(work.height,920);
  const win=new BrowserWindow({
    title,show:false,width,height,minWidth:Math.min(1040,work.width),minHeight:Math.min(700,work.height),
    x:work.x+Math.floor((work.width-width)/2),y:work.y+Math.floor((work.height-height)/2),
    backgroundColor:"#101619",icon:path.join(__dirname,"app.ico"),
    webPreferences:{
      preload:path.join(__dirname,"preload.cjs"),nodeIntegration:false,contextIsolation:true,
      sandbox:true,webSecurity:true,webviewTag:false,devTools:false,spellcheck:false,
      backgroundThrottling:false
    }
  });
  const wc=win.webContents;
  wc.setWindowOpenHandler(()=>({action:"deny"}));
  wc.on("will-navigate",e=>e.preventDefault());
  wc.on("will-attach-webview",e=>e.preventDefault());
  win.on("page-title-updated",e=>e.preventDefault());
  const fit=()=>{
    if(win.isDestroyed())return;
    const [w,h]=win.getContentSize();
    if(w>0&&h>0)wc.setZoomFactor(Math.max(.5,Math.min(w/1040,h/700,1)));
  };
  win.on("resize",fit);
  attachFiles(win,dialogs);
  await win.loadURL(home);
  fit();
  if(!hidden){
    if(width===work.width||height===work.height)win.maximize();
    win.show();
  }
  return win;
}
module.exports={start};
