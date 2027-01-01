"use strict";
// Local stdio only. Each line is a single UTF-8 JSON-RPC message.
// The renderer has a per-project recording cache. Serialize tool calls so a
// second client request cannot substitute samples while the first is running.
const {tools,version,run}=require("./runtime.cjs");
const {pages,instructions}=require("./guidance.cjs");
const current="2026-07-28",legacy=["2025-11-25","2025-06-18","2025-03-26","2024-11-05"];
const app={name:"monsterforge-studio",title:"MonsterForge Studio",version};
const capabilities={tools:{},resources:{},prompts:{}};
const ns="io.modelcontextprotocol/";
const resources=Object.keys(pages).map(page=>({uri:"monsterforge://guide/"+page,name:"MonsterForge · "+page,mimeType:"application/json",description:"Offline sound design guide: "+page}));
const prompts=[
 {name:"design_sound",description:"Design, measure, audition and refine a game effect.",arguments:[{name:"brief",description:"Sound, animation timing, loop and target mood.",required:true}]},
 {name:"review_sound",description:"Check an existing .forge without editing the original.",arguments:[{name:"project",description:"Workspace-relative .forge path.",required:true}]},
 {name:"match_sound",description:"Measure a reference WAV and iterate on a procedural recipe.",arguments:[{name:"file",description:"Workspace-relative WAV path.",required:true}]}
];
const record=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const validId=x=>typeof x==="string"||Number.isSafeInteger(x);
const error=(id,code,message,data)=>({jsonrpc:"2.0",id,error:{code,message,data}});
const ok=(id,result,modern)=>({jsonrpc:"2.0",id,result:modern?{resultType:"complete",...result}:result});
const textBlock=text=>({type:"text",text});
function createSession(ws,send){
 const pending=new Map();
 let protocol=null,queue=Promise.resolve(),queued=0;
 async function handle(message,job){
  const {id,method,params={}}=message;
  if(!record(params))return error(id,-32602,"Params must be an object.");
  const meta=params._meta||{},requested=meta[ns+"protocolVersion"];
  const modern=requested!==undefined;
  if(modern&&requested!==current)return error(id,-32022,"Unsupported protocol version",{supported:[current,...legacy],requested});
  if(modern&&!record(meta[ns+"clientCapabilities"]))return error(id,-32602,"Missing _meta.io.modelcontextprotocol/clientCapabilities");
  if(method==="initialize"&&!modern){
   if(typeof params.protocolVersion!=="string")return error(id,-32602,"Missing protocolVersion");
   protocol=legacy.includes(params.protocolVersion)?params.protocolVersion:legacy[0];
   return ok(id,{protocolVersion:protocol,serverInfo:app,capabilities,instructions},false)
  }
  if(method==="ping")return ok(id,{},modern);
  if(!modern&&!protocol)return error(id,-32602,"Use initialize or include the MCP protocolVersion and clientCapabilities in _meta.");
  const cacheable=["server/discover","tools/list","prompts/list","resources/list","resources/templates/list","resources/read"];
  const done=result=>ok(id,modern&&cacheable.includes(method)?{...result,ttlMs:300000,cacheScope:"private"}:result,modern);
  switch(method){
   case "server/discover":
    return done({supportedVersions:[current,...legacy],capabilities,_meta:{[ns+"serverInfo"]:app},instructions});
   case "tools/list":return done({tools});
   case "resources/list":return done({resources});
   case "resources/templates/list":return done({resourceTemplates:[]});
   case "resources/read":{
    const r=resources.find(v=>v.uri===params.uri);
    if(!r)return error(id,modern?-32602:-32002,"Resource not found.");
    const topic=r.uri.split("/").at(-1);
    return done({contents:[{uri:r.uri,mimeType:r.mimeType,text:JSON.stringify(pages[topic],null,2)}]})
   }
   case "prompts/list":return done({prompts});
   case "prompts/get":{
    const p=prompts.find(p=>p.name===params.name);
    if(!p)return error(id,-32602,"Unknown prompt.");
    const value=params.arguments?.[p.arguments[0].name];
    if(typeof value!=="string"||!value.trim()||value.length>4000)return error(id,-32602,"Missing or invalid prompt argument.");
    const purpose={
     design_sound:"Design this game effect. Preview and discuss the result before writing files. Brief: ",
     review_sound:"Inspect this project. Report timing, layers, level and seam risks using mf_inspect and mf_preview. Do not write files. Project path: ",
     match_sound:"Use mf_help topic reference. Measure this WAV with mf_reference. Use mf_match, then check and refine the recipe against the same selection. Keep mix at zero and return the editable recipe. Report limits. Avoid sending original audio and do not write files. WAV path: "
    }[p.name];
    return done({description:p.description,messages:[{role:"user",content:textBlock(instructions+"\n"+purpose+value)}]})
   }
   case "tools/call":{
    if(!tools.some(t=>t.name===params.name))return error(id,-32602,"Unknown MonsterForge tool. Use tools/list.");
    const progressToken=meta.progressToken;
    const context={workspace:ws,cancelled:()=>job.cancelled};
    if(validId(progressToken))context.progress=(progress,total,message)=>send({jsonrpc:"2.0",method:"notifications/progress",params:{progressToken,progress,total,message}});
    try{
     if(!modern&&protocol==="2024-11-05"&&params.arguments?.audio)throw Error("Use audio=false with this MCP protocol version.");
     const {result,audio}=await run(params.name,params.arguments,context);
     return done({content:[textBlock(JSON.stringify(result)),...audio],
      structuredContent:modern||protocol>="2025-06-18"?result:undefined,isError:false})
    }catch(err){
     const issue={error:String(err.message||err).slice(0,700),help:["mf_reference","mf_match"].includes(params.name)?"Use mf_help with topic=reference and mf_projects with kind=wav.":"Use mf_help or mf_describe to check keys and ranges."};
     return done({content:[textBlock(JSON.stringify(issue))],isError:true})
    }
   }
   default:return error(id,-32601,"Method not found.")
  }
 }
 function receive(line){
  let msg;
  try{msg=JSON.parse(line)}catch{send(error(null,-32700,"Invalid JSON."));return}
  if(!record(msg)||msg.jsonrpc!=="2.0"||typeof msg.method!=="string"){
   send(error(null,-32600,"Invalid request."));return
  }
  if(!Object.hasOwn(msg,"id")){
   if(msg.method==="notifications/cancelled"){
    const job=pending.get(msg.params?.requestId);
    if(job&&job.method!=="initialize")job.cancelled=true
   }
   return
  }
  if(!validId(msg.id)||pending.has(msg.id)){
   send(error(null,-32600,"Use distinct string or integer request IDs."));return
  }
  if(pending.size>=128||queued+line.length>8*1024*1024){
   send(error(msg.id,-32603,"Too many queued requests."));return
  }
  const job={method:msg.method,cancelled:false};
  const length=line.length;
  pending.set(msg.id,job);queued+=length;
  queue=queue.then(async()=>{
   try{
    if(job.cancelled)return;
    const result=await handle(msg,job);
    if(!job.cancelled)send(result)
   }catch{send(error(msg.id,-32603,"MonsterForge could not process this request."))}
   finally{pending.delete(msg.id);queued-=length}
  })
 }
 return {receive,finish:()=>queue}
}
async function serve(ws,input=process.stdin,output=process.stdout){
 const write=message=>output.write(JSON.stringify(message)+"\n");
 const session=createSession(ws,write);
 let remaining="",oversize=false;
 input.setEncoding("utf8");
 for await(const chunk of input){
  let pos=0;
  while(pos<chunk.length){
   const end=chunk.indexOf("\n",pos),piece=chunk.slice(pos,end<0?chunk.length:end);
   if(!oversize){
    remaining+=piece;
    if(remaining.length>2*1024*1024){
     oversize=true;remaining="";write(error(null,-32600,"MCP request exceeds 2 Mi characters. Use a project reference."))
    }
   }
   if(end<0)break;
   if(!oversize&&remaining.trim())session.receive(remaining);
   remaining="";oversize=false;pos=end+1;
  }
 }
 if(!oversize&&remaining.trim())session.receive(remaining);
 await session.finish()
}
module.exports={serve,createSession};
