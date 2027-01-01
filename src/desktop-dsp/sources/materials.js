// Modal contact model. The excited modes belong to the object, the time
// pattern of forces to the interaction. All dimensions are artistic controls.
(() => {
  "use strict";
  const {TAU,clamp,mix,Mode,Filter}=ForgeSources.util;
  const {sin,cos,abs,round,min,max,sqrt,exp,PI}=Math;
  // Nominal frequency, ring time (T60), high partial retention, impact noise,
  // inharmonic spread. Values are design targets, not a physical data table.
  const bodies={
    steel:   ["Сталь",  422,1.52,.83,.14,.012],
    iron:    ["Железо", 281,.72,.56,.27,.030],
    bronze:  ["Бронза", 355,2.38,.79,.095,.019],
    gold:    ["Золото", 528,1.20,.69,.08,.008],
    wood:    ["Дерево", 266,.225,.36,.33,.06],
    stone:   ["Камень", 365,.185,.44,.44,.13],
    concrete:["Бетон",  182,.118,.24,.63,.18],
    glass:   ["Стекло", 851,1.62,.93,.13,.011],
    plastic: ["Пластик",469,.205,.48,.30,.095],
    rubber:  ["Резина", 149,.134,.18,.18,.078],
    cloth:   ["Ткань",  181,.082,.14,.87,.23],
    ice:     ["Лёд",    696,.54,.88,.29,.046],
    clay:    ["Керамика",562,.66,.68,.22,.031],
  };
  const shapes={
    tube: ["Труба",.77,1.13,[1,1.91,2.64,3.98,5.08,6.12,8.13,10.6,14.2]],
    plate:["Лист",.57,1.04,[1,1.32,1.96,2.61,3.72,4.87,5.23,7.92,10.14,12.6,16.9]],
    bell: ["Колокол",.61,1.35,[.5,1,1.20,1.51,2,2.68,3.23,3.95,5.12,6.62,8.45]],
    bowl: ["Чаша",.96,1.08,[1,1.03,1.81,2.84,3.12,4.36,5.27,6.41,7.63,9.93]],
    bar:  ["Стержень",1.14,1,[1,2.756,5.404,8.933,13.34,18.64,24.8,31.9]],
    block:["Блок",1,.77,[1,1.59,2.14,2.39,3.49,4.28,5.93,7.77,10.72,13.35]],
    box:  ["Короб",.66,.92,[1,1.31,1.76,2.17,2.89,3.35,4.91,6.25,8.43,11.02]],
    ball: ["Шар",.83,.77,[1,1.62,2.08,2.43,3.17,4.6,5.1,7.29,9.12]],
  };
  const interactions={hit:"Удар",rub:"Трение",roll:"Качение",scratch:"Царапанье",break:"Разлом",vibrate:"Вибрация"};
  const labels=o=>Object.fromEntries(Object.entries(o).map(([id,a])=>[id,a[0]]));
  const fields={
    weight:["Масса","Легче","Тяжелее","Масса уменьшает частоту колебаний и добавляет низкий стук."],
    hardness:["Твёрдость","Глуше","Острее","Жёсткий контакт короче и передаёт больше энергии высоким частотам."],
    hollow:["Полость","Цельный","Пустой","Добавляет низкий резонанс внутреннего объёма."],
    elastic:["Упругость","Вязкий","Прыгучий","Меняет отскоки, отдачу и прилипание к поверхности."],
    ring:["Резонанс","Глухо","Звонко","Задаёт время затухания собственных колебаний."],
    contact:["Точка контакта","Край","Центр","Сдвигает место приложения силы относительно горизонтальной оси жеста."],
    speed:["Скорость","Медленнее","Быстрее","Плотность контактов при движении и темп отскоков при ударе."]
  };
  // label, material, shape, interaction, length, size, force, grit, mass,
  // hardness, hollowness, elasticity, resonance, contact, speed, motion
  const rows=[
    ["pipe","Стальная труба","steel","tube","hit",1.6,54,76,23,53,82,74,18,59,46,49,"strike"],
    ["gong","Литой колокол","bronze","bell","hit",3.9,54,71,11,57,84,38,21,61,36,45,"strike"],
    ["knock","Стук в дверь","wood","box","hit",.82,43,86,47,52,67,81,21,63,42,64,"pair"],
    ["glass","Битое стекло","glass","bowl","break",1.32,39,77,47,34,98,37,77,57,38,51,"strike"],
    ["wheel","Каменный каток","stone","ball","roll",2.4,69,76,78,88,74,30,39,46,45,61,"waves"],
    ["grate","Скрежет ворот","iron","plate","scratch",1.85,72,72,74,75,71,26,32,38,50,26,"drag"],
    ["coin","Золотая монета","gold","plate","hit",1.18,7,67,13,16,96,10,87,39,24,76,"strike"],
    ["cutlery","Железный прут","iron","bar","hit",.9,41,74,24,45,90,18,39,42,45,55,"strike"],
    ["plate","Удар по листу","steel","plate","hit",1.29,76,80,54,54,86,33,49,46,26,44,"strike"],
    ["ice","Треск льда","ice","plate","break",1.38,70,78,21,52,94,34,61,55,31,34,"strike"],
    ["brick","Крошащийся бетон","concrete","block","break",1.11,62,89,80,83,60,8,25,42,44,59,"strike"],
    ["timber","Ломается доска","wood","bar","break",.94,58,87,60,64,58,30,50,44,48,44,"strike"],
    ["cup","Фарфоровая чашка","clay","bowl","hit",.85,28,69,18,29,79,63,14,54,58,57,"pair"],
    ["box","Щелчок пластика","plastic","box","hit",.34,25,74,21,21,90,82,19,40,60,63,"strike"],
    ["bounce","Резиновый мяч","rubber","ball","hit",1.78,44,85,11,45,28,72,94,70,49,38,"strike"],
    ["silk","Шелест ткани","cloth","plate","rub",1.34,32,71,22,22,44,10,11,17,45,56,"swing"],
    ["creak","Скрип дерева","wood","box","rub",1.65,55,70,51,60,55,70,78,64,46,24,"waves"],
    ["rim","Поющий бокал","glass","bowl","rub",2.7,44,72,8,40,68,46,87,72,74,50,"push"],
    ["pebble","Камень по камню","stone","block","scratch",1.1,48,75,87,79,87,11,14,39,46,45,"drag"],
    ["beads","Бусины","plastic","ball","roll",1.37,16,70,45,22,71,42,68,46,35,69,"drop"],
    ["drum","Пустая бочка","iron","tube","roll",2.12,73,71,53,72,68,98,52,61,58,34,"push"],
    ["chatter","Дребезг листа","steel","plate","vibrate",1.61,56,77,62,57,94,22,61,45,42,38,"waves"],
    ["spring","Стальная пружина","steel","bar","vibrate",1.29,58,70,11,37,65,37,94,68,65,66,"drop"],
    ["hum","Гул в трубе","bronze","tube","vibrate",2.69,80,73,13,81,39,92,42,61,62,25,"held"]
  ];
  const items=rows.map(([key,title,material,shape,mode,duration,size,power,roughness,weight,hardness,hollow,elastic,ring,contact,speed,motion],i)=>({
    id:"mat-"+key,title,tag:interactions[mode]+" · "+bodies[material][0],icon:shape,seed:3021+79*i,
    trim:({wheel:.8,drum:.53,hum:.67,spring:1.55,grate:1.24,beads:1.24,silk:1.31,rim:.78,bounce:1.33,timber:1.28,brick:1.17,coin:.82,glass:.82})[key],
    duration,size,power,roughness,motion,params:{material,shape,mode,weight,hardness,hollow,elastic,ring,contact,speed},
  }));
  function build(q){
    const s=q.s, sr=q.sr, air=new Filter(2050,sr),low=new Filter(540,sr);
    const [,base,t60,bright,dust,scatter]=bodies[s.material], [,shape,ring,partials]=shapes[s.shape];
    const weight=s.weight*.01, hard=s.hardness*.01, hollow=s.hollow*.01, elastic=s.elastic*.01;
    const rate=s.speed*.01, grit=q.grit, softness=1-hard;
    const f0=clamp(base*shape*2**((.5-q.size)*3.35+(.5-weight)*.94),42,3130);
    const decay=t60*ring*2**((s.ring*.01-.5)*4.7+(q.size-.5)*1.23)*(1.08-.15*grit);
    const impact=s.mode==="hit", fracture=s.mode==="break", roll=s.mode==="roll";
    const rub=s.mode==="rub", buzz=s.mode==="vibrate", fabric=s.material==="cloth";
    const continuous=!(impact||fracture);
    const elasticBody=s.material==="rubber";
    const brittle=["glass","ice","clay"].includes(s.material);
    const timber=s.material==="wood";
    const chime=s.shape==="bell";
    const singing=rub&&bright>.7;
    const flex=buzz&&s.shape==="bar";
    const response=continuous?roll?.77:1:fracture?brittle?.54:.31:elasticBody?.85:.78-.21*bright;
    const contactLife=exp(-6.9/(sr*(.006+.012*softness+.021*weight+.012*dust)*(.88+.43*elastic)));
    const bump=new Filter(120+650*(1-weight),sr);
    const hull=new Filter(640+860*hard+480*bright,sr);
    const chipTone=new Filter(timber?2900:brittle?8200:2300,sr);
    const reflections=new Float32Array(1024);
    let at=0;
    const modes=[],frequencies=[],amplitudes=[];
    function addMode(f,life,a){
      frequencies.push(f);amplitudes.push(a);
      modes.push(new Mode(f,life,sr))
    }
    for(let i=0;i<partials.length;i++){
      const harmonic=partials[i];
      const hz=f0*harmonic*(1+scatter*(q.color()-.5)*1.7);
      const life=decay*(.83+.34*q.color())/(1+(.074+.32*(1-bright))*i)*(fracture?brittle?.45:.23:roll?.68:1);
      addMode(hz,life,(.72+.46*q.color())/(1+i*(.16+.38*(1-bright)+.33*softness))*(i===0?chime?.48:.73:1));
    }
    // A close pair gives ringing metals a slow beat. The air chamber and
    // short support knock keep contact audible even on a very dull object.
    if(bright>.68)addMode(frequencies[0]*(1.0018+.006*grit),decay*.81,.32);
    // Several small regions at the contact ring briefly and independently.
    // They diffuse the initial impulse, especially on wood and stone.
    if(!continuous||roll)for(let j=0;j<7;j++){
      const hz=clamp(f0*(1.9+q.color()**1.5*19)+190*q.color(),100,10100);
      addMode(hz,(.016+.069*q.color())*(.56+.64*hard),(.12+.26*dust+.19*hard)*(.5+q.color()))
    }
    const main=modes.length;
    addMode(max(42,f0*(.34+.42*(1-hollow))),.056+.38*hollow,1.08*hollow);
    addMode(49+f0*.28,.062+.075*weight,.26+.5*weight);
    const n=modes.length, gains=new Float64Array(n);
    const filter=new Filter((1100+hard*8700)*(.74+.52*rate),sr);
    let touch=0,previous=-1,phase=0,time=0,hitLeft=0,hitLength=1,hitSize=1,click=0;
    let spike=0,blast=0,fast=0,variation=1,crackle=0,stroke=0;
    let rebound=0,scatterTick=0,frictionPhase=0,flexTone=0,squeak=0;
    const support=new Filter(300+2700*hard,sr),floor=new Filter(85+160*(1-q.size),sr);
    const spray=exp(-6.9/(sr*(.019+.026*weight+.047*grit)));
    const softBody=timber||elasticBody||fabric;
    const tail=exp(-6.9/(sr*(.026+.091*weight+.041*grit)));
    let wheel=0,pull=0,screech=0,wiggle=0;
    let lastStroke=-1,armed=true,drift=0,drive=0,slip=0,lastX=0;
    let next=Infinity,bounces=0,eventScale=1,period=0,chunk=0,grain=0;
    const debris=Array.from({length:fracture?27:0},()=>new Mode(2400,.038,sr));
    let debrisIndex=0,chip=0,breaking=0;
    function strike(v){
      hitLength=max(3,round(sr*(.00014+.00154*softness**2+.0005*weight)*(1.24-.58*q.p)*(.75+.46*q.events())*(1.33-.58*rate+.16*elastic)));
      hitLeft=hitLength;hitSize=v;
      click+=v*(.54+.54*hard);
      spike=v*(.23+.46*hard)*(elasticBody?.17:1)*(1.12-.45*elastic);
      blast=v;rebound=v*(fracture&&brittle?.54:roll?.63:1);scatterTick=0;
      if(!continuous||roll){
        // The striking object contacts several spots. High partials arrive
        // at slightly different times, particularly after bouncing.
        for(let j=main-7;j<main;j++){
          const f=frequencies[j]*(.97+.16*q.events())*q.pitch;
          modes[j].tune(f);
          modes[j].imag+=v*amplitudes[j]*(q.events()-.5)*clamp((sr*.46-f)/(sr*.1))
        }
      }
    }
    function start(){
      lastStroke=q.t;armed=false;time=0;eventScale=1;breaking=0;bounces=0;
      period=(.09+.26*(1-rate))*(.7+.6*elastic);
      next=fracture?.005+.018*(1-rate):elastic>.41?period:Infinity;
      strike((.41+.72*q.p)*(fracture?.81:1))
    }
    function update(){
      // Moving the contact through a node reduces that mode's excitation.
      const place=clamp(.07+.51*q.x+.46*(s.contact*.01-.5),.028,.93);
      const tuning=q.pitch*(flex?1+.16*sin(TAU*q.t*8)*exp(-q.t*2)+.09*(q.p-.5):1);
      if(previous!==tuning||abs(place-touch)>.001){
        touch=place;
        for(let i=0;i<n;i++){
          const hz=frequencies[i]*tuning;
          if(previous!==tuning)modes[i].tune(hz);
          const shape=i<main?.11+.89*abs(sin(PI*(i+1)*place)):.94;
          gains[i]=amplitudes[i]*shape*clamp((sr*.46-hz)/(sr*.105));
        }
        previous=tuning
      }
      if(q.yTarget<.28)armed=true;
      const moved=abs(q.x-lastX);
      lastX=q.x;
      if(!continuous){
        if(lastStroke<0){
          // A stroke drawn from silence should strike once on the way up.
          if(q.yTarget>=.3||q.t===0&&q.yTarget>.03)start()
        }else if(armed&&q.yTarget>.48&&q.t-lastStroke>.08)start();
        if(time>=next){
          if(fracture){
            const r=clamp(1-time/((.3+.82*(1-rate))*(.36+q.layer.duration*.5)));
            if(r<=0){next=Infinity;return}
            const v=(.16+1.02*q.events())*sqrt(r);
            if(q.events()>.64)strike(.18*v);
            // A fragment has several short, inharmonic modes of its own.
            // Randomise arrival by cluster, not a series of single sine pings.
            const hz=f0*(brittle?.8+q.events()**1.3*6:.47+q.events()*1.76)*(1+.67*(1-r));
            for(let j=0;j<3;j++){
              const m=debris[debrisIndex++%debris.length];
              m.decay=exp(-6.9/(sr*(.006+min(brittle?.212:.052,decay*.52)*(.13+.87*q.events()))));
              m.tune(clamp(hz*(j===0?1:1.04+j*(.64+.65*q.events()))*q.pitch,85,10100));
              m.real=v*(.11+.16*bright)/(1+.58*j);
              m.imag=0;
            }
            breaking=v;chip=v*.88;
            next+=.001+(.009+.065*(1-rate))*q.events()**2*(1.92-r)*(brittle?.61:timber?.92:1.1)
          }else{
            bounces++;
            eventScale*=elastic*.85;
            strike(eventScale*(.51+.26*q.events()));
            previous=-1;
            period*=.38+.44*elastic;
            next+=period;
            if(eventScale<.045||period<.011||bounces>16)next=Infinity;
          }
        }
      }else{
        const speed=(.25+1.6*rate)*(.17+q.p)*(.77+.49*q.x+min(.65,moved*32));
        drift=.91*drift+.09*(q.events()-.5);
        const hz=(roll?8+26*grit:rub?35+104*elastic:buzz?32+128*rate:84+376*grit)*speed*(1+drift*.87);
        stroke=clamp(.19+q.p*.89+moved*15);
        wiggle+=.16*(q.events()-.5-wiggle);
        drive=hz/sr;
        air.tune(310+hard*1460+q.x*3360+rate*980);
        filter.tune(180+hard*2470+speed*935+q.x*2110)
      }
    }
    if(continuous)phase=.93;
    const glassHz=TAU*f0/sr;
    return ()=>{
      if(q.control)update();
      time+=q.dt;
      const noise=q.noise(), smooth=air.tick(noise),bass=low.tick(smooth);
      let input=0,direct=0;
      if(continuous){
        wheel+=drive*.069;
        phase+=drive*variation*(1+noise*grit*.35);
        if(roll||rub){
          fast+=drive*(1.2+grit*6.9);
          if(fast>=1){
            fast-=1;
            if(q.events()<.52)crackle=(.37+grit*.59)*q.events();
          }
        }
        if(phase>=1){
          phase-=1;
          const weight=(.35+.65*q.events())*(.31+.8*q.p);
          if(roll){
            variation=.49+1.41*q.events();
            const eccentric=sin(TAU*wheel);
            strike(weight*(.27+.18*elastic)*(.42+.74*q.events()+.41*eccentric));
          }else if(buzz){
            variation=1+grit*.34*(q.events()-.5);
            strike(weight*(.055+.16*grit));
          }else {
            variation=.94+(.12+.46*grit)*(q.events()-.5);
            if(!fabric&&q.events()<.28+grit*.65)slip=weight;
          }
        }
        const pressure=(.25+.75*q.p);
        if(roll){
          const lump=sin(TAU*phase)*.5+.5;
          input+=(bass+.61*crackle*noise)*(.017+.044*grit)*pressure;
          direct+=smooth*(.017+.19*grit)*(.24+.54*lump)*pressure;
          direct+=.083*crackle*noise*pressure;
          crackle*=.972;
        }else if(buzz){
          const rate=TAU*phase;
          input+=.0017*(sin(rate)+.5*sin(rate*2+sin(2*PI*q.t*8)))*pressure;
          input+=.0028*noise*grit;
          direct+=.046*(smooth-bass)*(.2+grit)*pressure;
        }else{
          const tooth=sin(TAU*phase);
          const vibration=tooth+.37*sin(2*TAU*phase+2*tooth*grit);
          grain=.87*grain+.13*noise;
          const drag=(smooth-bass*.84)*(.37+.72*abs(grain));
          const friction=(.54+.46*sin(TAU*phase+2*grain))*pressure;
          if(fabric){
            pull+=.004*(crackle-pull);
            const rustle=.08+(.37+abs(grain)+pull*3)*q.p**1.6;
            direct+=((smooth-.73*bass)*(.27+.27*hard)+.077*(noise-smooth)+
              crackle*.18*noise+(.06*friction)*bass)*rustle;
            input+=.0029*bass;
            crackle*=.991;
          }else if(singing){
            screech+=glassHz*q.pitch*(.998+.0034*sin(11*time)+.021*drift+.0032*wiggle);
            frictionPhase+=glassHz*1.03*q.pitch;
            const chirp=sin(frictionPhase+sin(screech)*.44);
            direct+=.037*chirp*(.21+q.p)+.019*sin(2.84*frictionPhase)+drag*.14;
            input+=(sin(screech)*(.00016+.00028*q.p)+drag*.0055*grit)*(.31+q.p);
            direct+=drag*.11*grit;
          }else{
            const rasp=grit*(rub?.32:.88)+.05;
            const strength=1/sqrt(max(.18,decay));
            const flexing=clamp(.6+.31*sin(TAU*q.t*4.2)+wiggle+.16*sin(TAU*q.t*15.3));
            const weight=(timber?.52:.9)*(.28+flexing)*stroke;
            input+=(drag*(.011+.049*rasp)*pressure+(.0021+.0041*elastic)*vibration*friction+
              .027*slip*(.63+grit*noise)+crackle*.02*noise)*strength*weight;
            direct+=weight*(drag*(.056+.32*rasp)*(.65+friction)+.048*slip*noise);
            if(timber&&rub){
              squeak+=.037*(slip-squeak);
              flexTone+=TAU*q.pitch*f0*(1.17+.54*q.p+.16*flexing+.063*wiggle)/sr;
              const grain=sin(flexTone+1.1*sin(1.121*flexTone)+.31*noise);
              direct+=grain*(.13+.28*squeak)*(.068+.92*flexing)*stroke;
              input+=grain*.016*squeak;
            }
            slip*=.77;crackle*=.984;
          }
        }
        if(!rub&&!buzz&&q.events()<(.0006+grit*.0075))chunk=q.events()*.7;
        direct+=chunk*noise*.19;chunk*=.82;
      }
      if(hitLeft){
        const position=(hitLength-hitLeft+.5)/hitLength;
        input+=sin(PI*position)*1.57*hitSize/hitLength;hitLeft--
      }
      const snap=hull.tick(noise),thud=bump.tick(noise);
      direct+=click*((.31+.75*dust)*(.8*snap+.2*noise)+(.66+weight)*thud)*(fabric?1.8:1);
      const touchNoise=support.tick(noise);
      if(rebound>.00001){
        const body=floor.tick(noise);
        if(--scatterTick<=0){
          scatterTick=round((.00029+.0031*q.events())*sr);
          input+=rebound*(q.events()-.5)*(.21+.74*grit+.29*hard);
        }
        direct+=rebound*((softBody?.94:1.26)*body+(.17+.71*grit+.48*hard)*touchNoise);
        rebound*=tail;
      }
      direct+=blast*(.08+.31*dust)*(.52*noise+.48*smooth);
      let y=0;
      const exc=filter.tick(input)+spike+(.12+.23*grit)*click*(.57+dust)*smooth+.039*blast*noise;
      spike=0;blast*=spray;click*=fabric?.9981:contactLife;
      for(let i=0;i<n;i++)y+=modes[i].tick(exc*gains[i]);
      if(fracture){
        for(const m of debris)direct+=m.tick(0)*(brittle?.51:.32);
        const bits=chipTone.tick(noise);
        direct+=(breaking*(.22+.58*dust)*(bits+.61*bass)+chip*(noise-smooth)*.26)*(brittle?.52:.94);
        breaking*=timber?.983:.994;chip*=.954
      }
      const top=fabric?.2:buzz?.35:roll?.54:singing?1.05:continuous?.56:.41;
      const dry=top*y*response+direct;
      const echo=.14*reflections[(at-137)&1023]-.097*reflections[(at-263)&1023]+
        .083*reflections[(at-421)&1023]+.042*reflections[(at-748)&1023];
      reflections[at]=dry+echo*.65;at=(at+1)&1023;
      return dry+echo;
    };
  }
  ForgeSources.register({
    id:"material",name:"Материалы",icon:"cube",color:"#ecad71",items,fields,
    options:{material:labels(bodies),shape:labels(shapes),mode:interactions},
    optionLabels:{material:"Материал",shape:"Форма",mode:"Действие"},
    axes:["Давление","Контакт"],main:["size","power","ring"],
    paths:["strike","pair","drag","pulse","waves","held"],
    description:"Выбери предмет и действие. Положение по горизонтали задаёт точку контакта. Для нового удара ослабь нажим и снова подними мышь.",
    title:l=>bodies[l.source.material][0]+' · '+shapes[l.source.shape][0].toLowerCase(),
    variants:[
      ["Массивнее","Плотный низ",{size:17,weight:16,pitch:-2}],
      ["Звонче","Длиннее отзвук",{ring:22,hardness:16}],
      ["Приглушить","Мягкий контакт",{hardness:-33,ring:-22}],
      ["Грубее","Неровные края",{power:11,roughness:27,contact:27}],
      ["Полый","Гул в объёме",{hollow:37,size:16,sub:18}],
      ["Пружинит","Упругая отдача",{elastic:45,speed:14,contact:-15}],
    ],
    transient:l=>["hit","break"].includes(l.source.mode),build
  });
})();
