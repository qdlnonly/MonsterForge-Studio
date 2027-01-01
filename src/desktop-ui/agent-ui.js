// The page can ask for connection snippets or a system folder picker.
// It cannot run commands, read arbitrary files or edit client settings.
function agentSetup(){
 if(!window.forgePortable?.agent||stroke||gesture||seamDrag||lab||rack)return;
 const modes={
  codex:['Codex','Добавь этот блок в <b>~/.codex/config.toml</b>. Если там уже есть monsterforge, замени его блок. Перезапусти клиент и проверь список MCP.'],
  claude:['Claude Code','Добавь запись <b>monsterforge</b> в раздел <b>mcpServers</b> файла <b>.mcp.json</b> в папке проекта. Сохрани остальные серверы. Подтверди подключение в клиенте.'],
  cli:['PowerShell','Запусти команды в PowerShell. Первая выводит справку, вторая создаёт проект и WAV с помощью запроса из папки AgentExamples.']
 };
 modal('Подключить ИИ-агента',
  '<div class="agentIntro">Агент сможет подобрать звук, прослушать его в совместимом клиенте, сравнить параметры и сохранить проект. Всё работает локально. Клиент запускает отдельный процесс без окна.</div>'+
  '<div class="agentPath"><div><b>Рабочая папка агента</b><div id="agentFolder" dir="ltr"></div></div>'+
  '<button class="box" id="agentChoose">'+I('folder',16)+'Выбрать</button></div>'+
  '<small>Агенту доступны проекты .forge и записи WAV в этой папке и на один уровень ниже. По запросу агент может получить до 6 с исходной записи. Выбери отдельную папку для звуков.</small>'+
  '<div class="row agentModes">'+Object.entries(modes).map(([k,[name]])=>'<button data-client="'+k+'">'+name+'</button>').join('')+'</div>'+
  '<div id="agentHow"></div><textarea id="agentConfig" aria-label="Настройки для клиента" readonly spellcheck="false" dir="ltr"></textarea>'+
  '<div class="row agentBottom"><small id="agentNote" role="status"></small><span class="spacer"></span><button class="primary" id="agentCopy">'+I('copy',16)+'Скопировать</button></div>'+
  '<div class="agentExample"><b>Попробуй попросить агента</b><div>«В MonsterForge проанализируй шаг.wav, синтезируй шаг без подмешивания записи, сравни с оригиналом и сохрани проект и WAV».</div></div>',
  'agentDialog');
 const field=$('#agentConfig'),note=$('#agentNote'),button=$('#agentCopy'),folder=$('#agentFolder'),choose=$('#agentChoose');
 let kind='codex',data=null;
 const tabs=$$('.agentModes button');
 function draw(){
  if(!field.isConnected)return;
  for(const tab of tabs)tab.ariaPressed=tab.dataset.client===kind;
  $('#agentHow').innerHTML=modes[kind][1];
  if(!data)return;
  field.value=data[kind];field.scrollTop=field.scrollLeft=0;
  folder.title=folder.textContent=data.workspace;
  note.textContent='После переноса приложения или смены папки скопируй настройки заново. Файлы клиента не меняются автоматически.'
 }
 async function update(action){
  button.disabled=choose.disabled=true;
  const mode=kind;
  try{
   data=await window.forgePortable.agent(action,mode);
   if(!field.isConnected)return;
   draw();
   if(action==='copy'&&mode===kind)note.textContent='Скопировано. Вставь '+(kind==='cli'?'команды в PowerShell.':'настройки в конфигурацию клиента.')
  }catch{note.textContent='Не удалось подготовить настройки. Выбери доступную локальную папку или скопируй текст вручную.'}
  finally{button.disabled=!data;choose.disabled=false}
 }
 for(const tab of tabs)tab.onclick=()=>{kind=tab.dataset.client;draw()};
 choose.onclick=()=>update('choose');
 button.onclick=()=>update('copy');
 draw();update('show')
}
