"use strict";
const path=require("node:path");
const {defaultWorkspace}=require("./workspace.cjs");
function configuration(workspace=defaultWorkspace(),executable=process.execPath){
 const command=path.resolve(executable),script=path.join(path.dirname(command),"resources","app","agent","cli.cjs");
 const args=[script,"mcp","--workspace",path.resolve(workspace)];
 const env={ELECTRON_RUN_AS_NODE:"1"};
 const toml=["[mcp_servers.monsterforge]","command = "+JSON.stringify(command),"args = "+JSON.stringify(args),
  "startup_timeout_sec = 30","tool_timeout_sec = 240","[mcp_servers.monsterforge.env]",'ELECTRON_RUN_AS_NODE = "1"'].join("\n");
 const json={mcpServers:{monsterforge:{type:"stdio",command,args,env}}};
 return {workspace:path.resolve(workspace),codex:toml,claude:json}
}
function snippets(workspace=defaultWorkspace(),executable=process.execPath){
 const {codex,claude}=configuration(workspace,executable);
 const app=path.dirname(executable);
 const quote=s=>"'"+s.replaceAll("'","''")+"'";
 const cli="& "+quote(path.join(app,"MonsterForge-Agent.cmd"));
 const place=" --workspace "+quote(workspace);
 return {workspace,codex,claude:JSON.stringify(claude,null,2),
  cli:cli+" help"+place+"\n"+cli+" export"+place+" --request "+quote(path.join(app,"AgentExamples","layers.json"))}
}
module.exports={configuration,snippets};
