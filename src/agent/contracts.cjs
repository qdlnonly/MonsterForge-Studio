"use strict";
// One schema per request: used for MCP discovery, CLI help and validation.
const text=(description,maxLength=96)=>({type:"string",description,minLength:1,maxLength});
const number=(minimum,maximum,description,integer=false)=>({type:integer?"integer":"number",minimum,maximum,description});
const choice=(values,description)=>({type:"string",enum:values.split(" "),description});
const bool=description=>({type:"boolean",description});
const obj=(properties,required=[],description)=>({type:"object",properties,required,additionalProperties:false,description});
const array=(items,minItems,maxItems,description)=>({type:"array",items,minItems,maxItems,description});
const dict=(item,description)=>({type:"object",additionalProperties:item,maxProperties:64,description});
const id=text("Exact id from mf_catalog.");
const name=text("Short name, max 64 UTF-16 code units.",64);
const project=text("Local .forge path relative to the configured workspace. Use mf_projects to discover files.",230);
const n=number(1,8,"Layer number, starting at 1.",true);
const pct=number(0,100,"Percent");
const params=dict({type:["number","string"]},"Exact numeric dials or enum choices from mf_describe. Common keys include pitch in semitones, size, power, duration and offset in seconds, level, fi and fo in seconds, seed and mix. Do not put motion here.");
const curve=(len,count,lo,hi,label)=>array(array(number(lo,hi,"Coordinate"),len,len,"Point"),2,count,label);
const body={
 params,motion:text("Named motion from mf_describe. A voice action chooses its usual length unless duration is explicit."),
 path:curve(3,320,0,1,"Gesture. [time,vertical,horizontal] knots in [0,1]. Time starts at 0 and ends at 1."),
 amp:array(number(0,150,"Percent"),9,9,"Volume contour, nine values. Flat is 100."),
 bend:array(number(-12,12,"Semitones"),9,9,"Pitch offsets, nine values. Flat is 0."),
 recording:text("Recording id. Set mix above zero in params to hear it."),
 mute:bool("Mute this layer."),steady:bool("Keep the gesture from changing the level directly. Does not remove physical decay.")
};
const layer=obj({preset:id,...body},["preset"],"One procedural source with optional edits.");
const edit=obj({layer:n,...body},["layer"],"Patch one existing layer. No preset replacement.");
const fx=obj({
 preset:text("Effect id from mf_catalog with kind=effects."),
 amount:pct,gain:number(-18,6,"dB"),
 eq:array(number(-12,12,"dB"),8,8,"Gain at 63, 125, 250, 500, 1000, 2000, 4000, 8000 Hz."),
 normal:obj({mode:choice("off peak lufs","Normalization"),peak:number(-12,-.5,"Maximum sample peak dBFS"),target:number(-30,-10,"Target LUFS")}),
 automation:obj({amount:curve(2,64,0,100,"[time,value]"),gain:curve(2,64,-18,6,"[time,dB]"),tone:curve(2,64,-12,12,"[time,dB]")})
},[],"Master effects applied to this sound. Automation times start at 0 and end at 1.");
const recipe=obj({
 preset:id,params,scene:id,layers:array(layer,1,8,"Mix these layers."),
 project,sound:{type:["integer","string"],minimum:1,maximum:64,minLength:1,maxLength:64,description:"1-based sound number or exact name in project. Defaults to selected."},
 name,edit:array(edit,1,8,"Patches applied in order. Layer 1 is the first."),
 add:array(layer,1,7,"Append layers after edits, up to 8 total."),
 loop:bool("Close the whole mix. A shorter layer is not repeated inside it."),
 seamMs:number(10,2000,"Manual loop crossfade in ms, capped to 45% of duration. Omit for automatic on new sounds."),
 emotion:text("Optional emotion id for a creature performance."),strength:pct,fx
},[],"Choose exactly one source: preset (and optional params), scene, layers, or project. Then apply edit, add, loop and fx.");
const seed=number(1,999999,"Series code. Reuse it to reproduce a batch.",true);
const variation={
 seed,target:number(0,8,"1-based layer. 0 links all layers. Defaults to selected.",true),
 ranges:dict(number(0,1000000,"Nonnegative radius"),"Only listed dials vary. Power and duration are relative %, pitch is frequency %, seed=1 varies the generator, other controls use dial units. Omit for preset defaults. Loop timing is fixed.")
};
const output={title:name,rate:{type:"integer",enum:[24000,48000],description:"WAV sample rate. Synthesis is 24000 Hz."},bits:{type:"integer",enum:[16,24],description:"Integer PCM bits per sample."}};
const preview={
 recipe,variation:obj({...variation,index:number(1,64,"1-based row to audition.",true)},["seed","index"]),
 audio:bool("Attach a short mono WAV audio block. Default false. Enable only if the client supports audio."),
 fromSeconds:number(0,20,"Start offset for audition only."),seconds:number(.05,6,"Audition length up to 6 s. Measurements always cover the full sound."),
 acrossLoop:bool("Audition through the loop point. Requires a looping recipe and no fromSeconds.")
};
const reference={
 file:text("Local WAV from mf_projects with kind=wav. Workspace-relative filename or folder/file.wav. Mono or stereo, 32 MiB and 60 s maximum.",230),
 fromSeconds:number(0,60,"Start of the reference selection in seconds. Defaults to 0."),
 seconds:number(.001,30,"Length of selection, trimmed to available audio. Omit for all remaining audio up to 30 s. Select one event, ideally 6 s or less for matching.")
};
const tools=[];
function tool(name,title,description,inputSchema,write=false){
 tools.push({name,title,description,inputSchema,annotations:{title,readOnlyHint:!write,destructiveHint:false,idempotentHint:!write,openWorldHint:false}})
}
tool("mf_help","Как работать со звуком","Start here. Offline workflow, units, sound design guidance, recipes, output metrics, reference matching, file rules and examples.",obj({topic:choice("overview recipe analysis reference series examples","Defaults to overview.")}));
tool("mf_catalog","Каталог звуков","Search Russian names or English IDs and keywords. Families, 264 presets, 30 layered scenes, recordings, effects and emotions.",obj({
 kind:choice("families presets scenes effects recordings emotions","Default presets."),family:text("Family id, e.g. movement, material or creature."),query:text("Search words in Russian or English."),
 offset:number(0,10000,"Zero-based offset.",true),limit:number(1,64,"Page size, default 24.",true)
}));
tool("mf_describe","Параметры источника","Describe one preset or scene. Returns valid controls, units, X/Y meanings, ranges, editable layers and starter JSON.",obj({preset:id,scene:id}));
tool("mf_projects","Локальные проекты и WAV","List .forge files or WAV references at the workspace root and one folder below. Does not search the rest of the computer.",obj({kind:choice("projects wav","Default projects returns projects[]. Set wav for files[] usable by mf_reference and mf_match."),offset:number(0,100000,"Offset.",true),limit:number(1,100,"Page size.",true)}));
tool("mf_inspect","Устройство проекта","Read a .forge project summary and editable settings of the selected sound. Use recipe.project and edit to preserve its recordings.",obj({project,sound:recipe.properties.sound},["project"]));
tool("mf_preview","Прослушивание и измерения","Render locally without writing files. Returns measured levels, spectrum, timing, loop check and optionally an audio clip. Do not claim to have heard a metrics-only response.",obj(preview,["recipe"]));
tool("mf_compare","Сравнение двух звуков","Compare the same render path for A and B. Returns levels, timbre and duration changes (B minus A). Optional paired WAV clips.",obj({a:recipe,b:recipe,audio:preview.audio,seconds:preview.seconds},["a","b"]));
tool("mf_reference","Анализ WAV и сравнение с синтезом","Measure a local reference WAV. Add a recipe to compare its rendering with the selection, returning candidate minus reference deltas and editing hints. No files written.",obj({
 ...reference,recipe,audio:bool("Default false. True sends up to 6 s of the original selection to the client, followed by candidate audio if a recipe was given. Use only if permitted.")
},["file"]));
tool("mf_match","Синтез по референсу","Use measured WAV features to fit an editable synthesis recipe without sampling the recording. Verify and refine it via mf_reference, then use mf_preview or mf_export. No files written. The distance is a heuristic, not a listening score.",obj({
 ...reference,family:choice("auto creature material machine element magic scifi impact movement interface ambience","Primary source family. Default auto. Choose a known family to narrow the search."),
 preset:text("Optional exact preset id for the primary layer. Must belong to family if specified. See mf_catalog."),
 seed:number(1,1000000,"Deterministic search seed. Repeat it to compare adjustments.",true),
 budget:number(4,40,"Maximum trial renders, default 12. Larger values take longer.",true),
 audio:bool("Attach up to 6 s of the synthesized candidate only. Default false.")
},["file"]));
tool("mf_export","Экспорт проекта и WAV","Write an editable .forge, WAVs and manifest.json in a NEW subfolder. Supply recipe or sounds. allSounds keeps all sounds in a loaded project.",obj({...output,recipe,sounds:array(recipe,1,64,"New sounds with unique names. Use recipe.project for existing projects."),allSounds:bool("Preserve and export the entire existing project, applying edits only to its selected sound.")}),true);
tool("mf_series","Серия вариантов","Export deterministic variations to a new folder. One editable .forge, numbered WAVs and a manifest. Audition a row with mf_preview.variation first.",obj({...output,recipe,...variation,prefix:text("File stem before _01. Defaults to a useful preset name.",61),count:number(1,64,"Variants, default 30 for steps and 8 otherwise.",true)},["recipe","seed"]),true);
function validate(data,schema,at="arguments"){
 const fail=reason=>{throw Error(at+": "+reason)};
 const kind=Array.isArray(data)?"array":data===null?"null":typeof data;
 const possible=[schema.type].flat();
 if(!possible.includes(kind)&&!(possible.includes("integer")&&Number.isInteger(data)))fail("expected "+possible.join(" or "));
 if(schema.enum&&!schema.enum.includes(data))fail("choose "+schema.enum.join(", "));
 switch(kind){
  case "object":
   if(typeof schema.maxProperties==="number"&&Object.keys(data).length>schema.maxProperties)fail("too many properties");
   for(const k of schema.required||[])if(!Object.hasOwn(data,k))fail("missing "+k);
   for(const k of Object.keys(data)){
    if(["__proto__","prototype","constructor"].includes(k)||k.length>64)fail("invalid key");
    const next=Object.hasOwn(schema.properties||{},k)?schema.properties[k]:schema.additionalProperties;
    if(!next)fail("unknown "+k+". Allowed: "+Object.keys(schema.properties).join(", "));
    validate(data[k],next,at+"."+k)
   }break;
  case "number":
   if(!Number.isFinite(data)||data<schema.minimum||data>schema.maximum)fail("out of range "+schema.minimum+".."+schema.maximum);
   break;
  case "string":
   if(data.length<schema.minLength||data.length>schema.maxLength||!data.trim()||/[\u0000-\u001f\ud800-\udfff]/u.test(data))fail("invalid or empty string");
   break;
  case "array":
   if(data.length<schema.minItems||data.length>schema.maxItems)fail("expected "+schema.minItems+".."+schema.maxItems+" items");
   data.forEach((v,i)=>validate(v,schema.items,at+"["+i+"]"));break
 }
}
module.exports={tools,validate};
