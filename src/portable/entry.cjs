'use strict';
const {app,dialog}=require('electron');
let studio;
app.on('window-all-closed',()=>app.quit());
require('./main.cjs').start().then(win=>{studio=win}).catch(err=>{
 dialog.showErrorBox('MonsterForge Studio','Не удалось открыть редактор. Распакуйте архив целиком в новую папку.\n\n'+err.message);
 app.exit(1);
});
