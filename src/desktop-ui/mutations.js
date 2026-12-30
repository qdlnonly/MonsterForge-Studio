// A transformation always starts from the voice that opened the editor.
// This keeps A/B comparisons reproducible even after trying another recipe.
const mutations=[
 {name:'Костолом',hint:'Звериный оскал',donor:6,alt:4,
  settings:{morph:68,pitch:1,size:53,power:87,roughness:38,tension:75,air:12,mix:38,chest:80,split:25,f1:5,f2:-2,f3:3,fang:70,sub:17,
    bend:[1,6,3,-2,0,3,-2,-4,-7]}},
 {name:'Бездна',hint:'Глубокий гул',donor:20,alt:0,
  settings:{morph:78,pitch:-2,size:65,power:72,roughness:11,air:8,mix:24,chest:97,split:12,f1:-3,f2:-5,f3:-5,vibrato:29,tension:23,gesture:72,sub:67,pack:15,
    bend:[-3,0,3,4,3,2,-1,-3,-5]}},
 {name:'Стеклянный рой',hint:'Сотни крыльев',donor:13,alt:15,
  settings:{morph:84,pitch:5,size:31,power:67,roughness:17,tension:66,air:22,mix:10,chest:12,split:52,f1:2,f2:4,f3:1,vibrato:42,sub:4,pack:69,shell:59,
    bend:[-6,3,-2,4,0,6,2,1,-6]}},
 {name:'Фантом',hint:'Холодный вой',donor:16,alt:18,
  settings:{morph:85,pitch:0,size:43,power:68,roughness:5,tension:37,air:18,mix:15,chest:24,split:9,f1:-4,f2:4,f3:6,vibrato:34,pack:34,shell:37,gesture:48,
    bend:[-8,-2,2,3,5,4,3,-1,-7],amp:[10,57,90,120,105,95,116,72,8]}},
 {name:'Стая',hint:'Несколько глоток',donor:5,alt:7,
  settings:{morph:68,pitch:2,size:43,power:69,roughness:26,air:16,mix:35,chest:65,split:71,f1:0,f2:1,f3:-1,sub:30,pack:89,fang:15,
    bend:[-2,4,3,-2,-5,1,3,1,-3],amp:[42,114,80,40,56,120,102,83,60]}},
 {name:'Дракон',hint:'Огненный выдох',donor:10,alt:8,
  settings:{morph:86,pitch:-3,size:58,power:91,roughness:24,tension:62,air:51,mix:31,chest:80,split:58,f1:4,f2:-1,f3:4,sub:38,fang:44,shell:13,
    bend:[-4,2,7,5,4,1,-3,-7,-12],amp:[100,140,130,100,86,75,53,35,0]}}
];
function mutant(original,index){
 const recipe=mutations[index],s=recipe.settings;
 const donor=recipe.donor===original.preset?recipe.alt:recipe.donor;
 return copy({...original,...anatomyDefaults(original.preset),formant:0,tension:45,vibrato:22,...s,donor,
   mix:Math.min(original.mix,s.mix)});
}
function randomMutant(original){
 const n=(lo,hi)=>lo+Math.floor(Math.random()*(hi-lo+1));
 const donor=(original.preset+n(1,names.length-1))%names.length;
 const x=mutant(original,n(0,mutations.length-1));
 Object.assign(x,{donor,seed:uid(),morph:n(45,99),pitch:n(-6,7),size:n(25,75),f1:n(-8,8),f2:n(-8,8),f3:n(-9,9),
  chest:n(8,95),split:n(4,86),gesture:n(15,100),roughness:n(4,44),mix:Math.min(original.mix,n(12,44)),
  bend:Array.from({length:9},()=>n(-5,5)),amp:Array(9).fill(100)});
 return x
}
