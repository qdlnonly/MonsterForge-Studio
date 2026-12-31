function dragonExample(){
const title = "Ледяной дракон";
const sounds = [];
function sound(name,seam,...layers) {
  sounds.push({name,fx:MasterFX.fresh(),selected:0,layers,seam,seamMs:320,seamAuto:true});
}
function layer(id,action,duration,gesture,options) {
  const l = Object.assign(fresh(id,action),{
    duration,live:true,steady:false,drawn:true,path:structuredClone(gesture),cycleShape:"gesture",
  },options);
  l.basis = structuredClone(tone(l));
  return l;
}
// One large larynx and a quieter, more tuneful upper register. Their
// respective gestures are offset slightly, like separate air passages.
function throat(action,duration,gesture,options) {
  return layer(10,action,duration,gesture,{
    seed:3318,size:65,power:76,pitch:1,formant:-1,f1:1,f2:-2,f3:2,roughness:19,
    air:9,tension:46,chest:75,split:28,threshold:47,cavity:62,inertia:36,vibrato:14,
    recording:"grizzly",mix:21,grain:3,donor:0,morph:19,...options
  });
}
function overtone(action,duration,gesture,options) {
  return layer(23,action,duration,gesture,{
    seed:373,size:57,power:61,pitch:2,formant:3,f1:2,f2:-1,f3:5,roughness:5,
    air:6,tension:47,chest:35,split:9,threshold:73,cavity:54,inertia:28,vibrato:12,
    recording:"wolves",mix:0,level:27,donor:18,morph:30,...options
  });
}

// A quiet intake through the nose, then a longer, voiced exhalation.
const breathing = [[0,.23,.18],[.06,.27,.15],[.17,.49,.21],[.26,.55,.3],
  [.32,.41,.29],[.39,.19,.16],[.44,.14,.12],[.52,.47,.29],[.59,.66,.48],
  [.68,.61,.52],[.77,.5,.4],[.88,.31,.25],[.96,.21,.18],[1,.23,.18]];
sound("Дыхание",true,
  throat("breath",3.28,breathing,{
    seed:3317,pitch:-2,power:60,air:21,mix:55,recording:"breath",tension:25,
    roughness:9,threshold:82,inertia:48,level:99,split:11,chest:67,morph:11,
    bend:[-1,0,1,1,-1,1,0,-1,-1],amp:[89,99,110,71,90,116,111,97,89]
  }),
  overtone("breath",3.28,[[0,.1,.11],[.16,.19,.18],[.24,.32,.25],[.39,.05,.13],
    [.5,.12,.17],[.61,.44,.43],[.69,.43,.48],[.82,.19,.25],[1,.1,.11]],{
    level:14,pitch:-2,inertia:49,vibrato:8,bend:[0,1,2,-1,0,2,1,-1,0]
  })
);

// Three uneven strides. The short third grunt leaves a pocket for the next breath.
const pursuit = [[0,.28,.19],[.04,.36,.25],[.09,.87,.62],[.14,.91,.77],
  [.19,.61,.46],[.25,.25,.25],[.31,.22,.21],[.36,.74,.5],[.4,.95,.84],
  [.49,.75,.66],[.55,.47,.39],[.62,.24,.21],[.69,.33,.23],[.74,.81,.56],
  [.79,.73,.68],[.83,.48,.42],[.91,.26,.23],[1,.28,.19]];
sound("Погоня",true,
  throat("growl",1.94,pursuit,{
    seed:3321,pitch:2,inertia:13,threshold:43,roughness:25,tension:56,level:89,
    f1:2,f2:0,air:11,mix:16,split:32,bend:[-2,1,-4,4,0,-3,1,-3,-2],
    amp:[98,93,95,115,106,82,91,97,98]
  }),
  overtone("growl",1.94,pursuit,{
    level:26,pitch:0,inertia:19,bend:[0,2,-2,3,2,-3,0,-1,0]
  }),
  throat("breath",.54,[[0,.13,.24],[.14,.68,.39],[.27,.85,.56],[.62,.4,.43],[1,.06,.12]],{
    offset:1.28,fi:.055,fo:.15,level:52,recording:"breath",mix:79,air:18,roughness:9,
    seed:5269,pitch:2,power:63,threshold:82,inertia:8
  })
);

// Fast upward jaw snap and a weightier second larynx entering just behind it.
const strike = [[0,.22,.14],[.04,.64,.27],[.09,.96,.81],[.14,1,.97],[.21,.92,.89],
  [.29,.97,.99],[.44,.79,.69],[.64,.52,.49],[.78,.24,.29],[.93,.03,.19],[1,0,.13]];
sound("Атака",false,
  throat("attack",1.08,strike,{
    seed:3319,power:96,roughness:36,tension:79,threshold:27,inertia:8,chest:82,
    pitch:4,f1:3,f2:1,split:44,mix:37,level:84,fang:13,fo:.19,
    bend:[-1,6,4,0,-3,-5,-6,-8,-9],amp:[89,123,111,110,90,81,77,64,52]
  }),
  layer(4,"attack",.77,strike,{
    seed:231,offset:.06,level:44,pitch:-3,size:68,f1:-2,f2:-2,roughness:32,
    threshold:39,chest:74,power:84,air:9,inertia:15,fi:.03,fo:.22,
    bend:[2,4,1,-3,-4,-3,-2,-4,-7]
  }),
  overtone("attack",.69,strike,{
    offset:.05,pitch:4,threshold:44,inertia:11,level:34,fi:.04,fo:.15,
    bend:[-2,5,4,3,1,-2,-4,-6,-8]
  })
);

// The sustained note briefly breaks, with a much quieter breath after it.
const flinch = [[0,.12,.16],[.045,.92,.69],[.13,.97,.88],[.22,.81,.94],[.28,.6,.75],
  [.32,.15,.41],[.38,.26,.34],[.46,.75,.62],[.55,.71,.67],[.64,.49,.47],
  [.77,.36,.41],[.91,.09,.19],[1,0,.09]];
sound("Ранение",false,
  throat("cry",1.36,flinch,{
    seed:3315,size:57,pitch:6,power:81,formant:2,f1:4,f2:2,f3:4,inertia:11,
    threshold:65,roughness:17,tension:67,vibrato:38,split:24,morph:8,mix:23,level:86,
    bend:[3,8,7,-4,4,1,-4,-5,-7],amp:[97,119,84,38,100,95,84,67,0],fo:.2
  }),
  overtone("cry",1.12,flinch,{
    offset:.03,seed:374,level:66,threshold:68,inertia:15,pitch:4,vibrato:32,morph:22,
    bend:[2,7,5,-2,5,2,-2,-5,-7],fi:.025,fo:.23
  }),
  throat("breath",.57,[[0,.12,.22],[.26,.66,.47],[.54,.48,.3],[1,0,.12]],{
    offset:.93,level:39,seed:3335,recording:"breath",mix:67,inertia:23,roughness:8,
    fi:.09,fo:.21,pitch:-1,tension:31
  })
);

// A short call, then a longer rising signal with an icy trailing harmonic.
const signal = [[0,.15,.11],[.06,.67,.4],[.11,.8,.68],[.17,.34,.44],[.21,.15,.17],
  [.26,.37,.31],[.34,.83,.62],[.44,.99,.93],[.57,.96,.98],[.66,.86,.89],
  [.75,.79,.76],[.81,.61,.56],[.88,.43,.39],[.95,.14,.28],[1,0,.17]];
sound("Зов",false,
  throat("cry",2.84,signal,{
    seed:3316,level:84,mix:19,recording:"bison",tension:56,roughness:23,
    f1:2,f2:-2,threshold:54,inertia:27,split:26,vibrato:21,power:89,
    bend:[-2,1,-4,2,5,4,2,-3,-6],fo:.39,sub:11
  }),
  overtone("cry",2.98,signal,{
    offset:.06,level:58,threshold:68,inertia:43,pitch:0,vibrato:18,morph:24,
    bend:[-1,1,-4,1,4,3,3,-2,-4],amp:[29,39,20,90,112,119,125,111,68],fo:.44
  })
);
return {format:"MonsterForge Studio",version:7,project:{title,selectedSound:0,sounds},recordings:{}}
}
