'use strict';
const {contextBridge,ipcRenderer}=require('electron');
// Fixed commands only. No shell, arbitrary IPC, or filesystem path APIs in the page.
contextBridge.exposeInMainWorld('forgePortable',{
 agent:(action,kind)=>ipcRenderer.invoke('studio:agent',action,kind),
 theme:mode=>ipcRenderer.send('studio:theme',mode),
 begin:total=>ipcRenderer.invoke('studio:begin',total),
 write:(index,name,bytes)=>ipcRenderer.invoke('studio:write',index,name,bytes),
 cancel:()=>ipcRenderer.send('studio:cancel')
});
ipcRenderer.on('studio:download',(_,detail)=>window.dispatchEvent(new CustomEvent('forge-download',{detail})));
ipcRenderer.on('studio:busy',(_,message)=>window.dispatchEvent(new CustomEvent('forge-busy',{detail:message})));
