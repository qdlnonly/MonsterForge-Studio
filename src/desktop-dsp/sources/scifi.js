// Electronic cuts, energy machinery, sweeps and flybys. A gesture controls
// the carrier, modulator, rhythm and proximity without an external instrument.
(()=>{
  "use strict";
  const {TAU,clamp,Filter,Mode}=ForgeSources.util;
  const {abs,sin,min,max,exp,round,sqrt}=Math;
  const kinds={beam:"Луч",reactor:"Ядро",scan:"Сканер",jump:"Прыжок",sword:"Клинок",radiofx:"Связь"};
  const rows=[
    ["pulse","Импульсный лазер","beam",1041,.63,38,77,18,87,56,26,34,22,42,37,"strike"],
    ["core","Реактор","reactor",114,4.35,76,73,28,21,62,47,45,56,73,79,"waves"],
    ["scanner","Сканер","scan",615,1.66,37,69,11,54,38,62,78,18,37,24,"drag"],
    ["jump","Гиперпрыжок","jump",204,2.13,71,81,36,81,62,54,38,69,73,79,"swing"],
    ["blade","Энергоклинок","sword",136,1.45,51,78,42,41,73,34,57,38,46,74,"swing"],
    ["radio","Радиопомехи","radiofx",753,2.12,47,69,83,56,69,63,59,86,42,37,"waves"],
    ["burst","Очередь бластера","beam",568,1.56,52,84,53,78,78,61,72,41,51,54,"pulse"],
    ["rail","Рельсовый импульс","beam",282,1.51,78,84,58,98,57,25,28,57,74,89,"strike"],
    ["cutter","Плазморез","beam",347,2.41,51,75,68,31,76,86,92,77,27,42,"held"],
    ["blip","Мини-лазер","beam",1802,.28,25,71,19,91,36,11,17,14,26,12,"strike"],
    ["shield","Защитное поле","reactor",217,3.8,58,68,21,29,69,51,47,17,47,61,"held"],
    ["motor","Ионный двигатель","reactor",186,3.14,68,78,45,72,66,42,57,76,43,78,"push"],
    ["charge","Заряд конденсатора","reactor",291,2.27,46,79,31,97,46,74,62,36,67,48,"push"],
    ["power","Отключение питания","reactor",351,2.8,61,74,42,93,61,51,38,28,56,68,"drop"],
    ["sonar","Сонар","scan",927,2.8,49,71,8,7,9,13,16,15,91,37,"held"],
    ["sweep","Радар","scan",686,2.51,51,65,21,67,43,32,28,26,67,31,"waves"],
    ["lock","Захват цели","scan",898,1.29,31,69,15,39,28,58,61,12,35,18,"push"],
    ["warp","Искривление","jump",163,3.51,77,71,42,61,88,45,66,52,73,76,"waves"],
    ["fly","Пролёт корабля","jump",281,2.43,64,78,35,58,42,19,46,71,45,61,"swing"],
    ["arrival","Выход из скачка","jump",389,1.5,72,81,52,91,82,62,24,75,69,79,"drop"],
    ["bladeOn","Запуск клинка","sword",183,1.18,49,76,36,87,68,47,39,26,49,58,"push"],
    ["bladeOff","Гашение клинка","sword",114,1.29,62,76,21,71,76,34,35,17,55,59,"drop"],
    ["packet","Передача данных","radiofx",1716,1.11,21,72,49,52,44,89,82,36,24,21,"pulse"],
    ["glitch","Сбой сигнала","radiofx",418,1.84,42,75,80,74,68,72,91,61,31,47,"swing"]
  ];
  const items=rows.map(([key,title,kind,hz,duration,size,power,roughness,sweep,mod,rate,width,airfx,echo,depth,motion],i)=>({
    id:"sci-"+key,key,title,kind,hz,tag:kinds[kind]+" · "+ForgeSources.paths[motion][0],icon:kind,
    trim:({pulse:1.55,core:.81,scanner:.88,jump:.83,radio:.82,rail:1.43,cutter:.71,blip:1.4,shield:.92,motor:.86,charge:.92,sonar:1.45,sweep:1.9,lock:.75,warp:.81,arrival:.69,glitch:.71})[key],
    seed:45230+i*151,duration,size,power,roughness,motion,params:{sweep,mod,rate,width,airfx,echo,depth}
  }));
  function fields(l,item){
    const fly=item.key==="fly",scan=item.kind==="scan";
    return {
     sweep:[fly?"Скорость пролёта":"Размах","Уже","Шире","Насколько далеко меняется частота луча, поля или летящего источника."],
     mod:["Модуляция","Чисто","Сложно","Добавляет к основному тону боковые призвуки."],
     rate:["Частота импульсов","Редко","Часто","Задаёт частоту пульсации, отдельных разрядов или фрагментов сигнала."],
     width:[fly?"Дистанция":"Ширина импульса",fly?"Близко":"Узкий",fly?"Далеко":"Широкий",fly?"Сдвинь пролёт ближе и получи более резкую смену высоты.":"Время между срабатыванием и спадом каждого импульса."],
     airfx:[scan?"Шум приёмника":"Шум","Чисто","С помехами","Шумовой фон, воздушный след или шипение разряда."],
     echo:["Отражения","Сухо","С эхом","Сила и длительность внутренних задержек."],
     depth:["Низ","Легче","Мощнее","Добавляет низкий тон и гул корпуса."]
    }
  }
  function build(q){
    const {item,s,sr,dt,size,grit}=q,k=item.key,kind=item.kind;
    const beam=kind==="beam",core=kind==="reactor",scan=kind==="scan",jump=kind==="jump";
    const sword=kind==="sword",data=kind==="radiofx",burst=k==="burst",cutter=k==="cutter",fly=k==="fly";
    const sonar=k==="sonar",ping=k==="lock",glitch=k==="glitch",radio=k==="radio";
    const sweep=s.sweep*.01,mod=s.mod*.01,rate=s.rate*.01,width=s.width*.01,air=s.airfx*.01;
    const echo=s.echo*.01,bass=s.depth*.01,base=item.hz*2**((.5-size)*1.79);
    const echoes=new Float32Array(8192),tone=new Filter(3600,sr),hiss=new Filter(2890,sr);
    const warm=new Filter(377,sr),rumble=new Filter(136,sr),filtered=new Filter(2440,sr);
    const glass=new Mode(1201,.16,sr),cavity=new Mode(165,.17,sr);
    const lag=round((sonar?.237:.055+.049*size)*sr);
    const fall=exp(-dt/((beam?.021:scan?.008:.04)+width*width*(sonar?2.9:scan?.21:burst?.086:beam?.32:.19)));
    const attack=1-exp(-dt/(scan?.0018:.00057));
    let carrier=0,modulator=0,side=0,sub=0,lfo=0,secondary=0;
    let angular=0,amount=0,band=0,volume=0,depth=0,dist=0;
    let click=0,step=0,hold=0,counter=0,rand=0,airflow=0;
    let phase=1,impulse=0,pulse=0,fire=true,armed=false,strike=0,previous=0;
    let gate=0,drift=0,fuzz=0,whistle=0;
    let echoAt=0,feedback=0;

    function trigger(){
      click=.5+.5*q.p;impulse=1;armed=false;
      strike=.87+.25*q.events();
      if(data){
        hold=.39+q.events()**2*2.7;
        gate=glitch&&q.events()<.3?.082:1;
      }
    }
    function update(){
      const n=q.events()-.5;
      drift+=.081*(n-drift);
      const pressure=q.p,x=q.x,z=2*x-1;
      if(q.yTarget<.26)fire=true;
      if(fire&&q.yTarget>.30){phase=1;fire=false;armed=true}
      const drive=.12+.88*pressure;
      const intensity=.21+.86*drive;
      volume=intensity;
      if(previous>0)airflow+=.18*(min(1,abs(previous-x)*186)-airflow);
      previous=x;
      const proximity=(.16+.84*width);
      dist=1/sqrt(1+(z/proximity)**2);
      const towards=-z/sqrt(proximity*proximity+z*z);
      const doppler=1/(1-(.11+.53*sweep)*towards);
      const pulses=sonar?.3+rate*rate*1.17:scan?(ping?7:1.55)+rate*rate*(ping?28:9)*(.47+pressure):
         burst?2+rate*rate*16:data?7+rate*rate*89:.61+rate*rate*17.3;
      step=pulses*(1+drift*grit*.64)*dt;
      const charging=k==="charge"||k==="power";
      const fieldSpread=charging?2.19:core?.87:.42;
      let bend=1;
      if(jump){
        bend=fly?doppler:k==="arrival"?2**((.2-q.u)*sweep*3.1):k==="warp"?
          2**(sweep*(x-.5+sin(lfo*.37)*.41)):2**(sweep*(x-.5)*2.21)*doppler;
        volume*=fly?.13+dist*dist:1;
      }else if(core||sword){
        const off=k==="bladeOff",on=k==="bladeOn";
        bend=2**((pressure-.52)*sweep*fieldSpread+z*.13+airflow*.62*sweep);
        if(on||off)bend*=2**(sweep*(off?-.94:.94)*(q.u-.5));
      }else if(scan)bend=2**((sonar?.13*z:1.44*z)*sweep+.11*pressure);
      else if(data)bend=2**(sweep*(x-.5));
      else if(cutter)bend=.72+.51*pressure+sweep*(.53*x+.12*sin(lfo));
      else bend=.79+.44*pressure+.24*x;
      angular=TAU*base*bend*q.pitch*dt;
      amount=mod*(.49+2.18*x)+grit*.17;
      band=clamp((2.61-angular*2.35)*1.42);
      depth=.15+bass*.91;
      hiss.tune((580+5480*x+1700*pressure)*sqrt(q.pitch));
      warm.tune((142+621*x+289*pressure)*sqrt(q.pitch));
      rumble.tune((74+(1-size)*129)*q.pitch);
      filtered.tune((radio?1020+1700*x:4600+2100*x)*sqrt(q.pitch));
      glass.tune(clamp((411+1294*x)*q.pitch,81,8100));
      cavity.tune((88+116*(1-size)+57*x)*q.pitch);
      fuzz=.81+.44*grit*drift;
      whistle=.51+.49*sin(lfo*.81);
    }
    return ()=>{
      if(q.control)update();
      phase+=step;
      if(phase>=1){
        phase-=1;
        if(!beam||burst||cutter||armed||q.index===1&&q.yTarget>.07)trigger()
      }
      lfo+=step*TAU;
      const noise=q.noise(),clear=hiss.tick(noise),middle=warm.tick(clear),dark=rumble.tick(middle);
      pulse+=attack*(impulse-pulse);
      impulse*=fall;
      const f=beam&&!cutter?(.26+.91*pulse*pulse*sweep*strike+.41*(1-sweep)):
          data?(.74+hold*sweep):1;
      const a=clamp(angular*f*fuzz,.003,1.71);
      const t=clamp((2.46-1.96*a)*1.27);
      carrier+=a;modulator+=a*(.53+.47*width);side+=a*(1.008+.038*grit+.031*whistle);
      secondary+=a*1.81;sub+=a*.5;
      const fm=sin(modulator+.27*sin(side)),clean=sin(carrier);
      const voice=sin(carrier+amount*fm+.61*grit*clear);
      const overtone=sin(secondary+grit*.46*middle)*band*t;
      const pair=sin(side+.16*fm),low=sin(sub),pulseShape=.5+.5*sin(lfo);
      const breath=glass.tick(.006*middle+.011*click*clear);
      const shift=cavity.tick(.028*dark+.047*click*middle+.002*low);
      const hum=depth*(.18*low+.14*shift);
      const turbulence=(.26*middle+.08*clear+.51*dark);
      let dry=0;
      if(beam){
        const hot=cutter?.72+.28*pulse:pulse;
        const beamTone=.184*voice+.083*clean+.077*pair+.057*overtone;
        dry=hot*((.87+.13*pulseShape)*beamTone+hum+.22*breath+air*(.21*clear+.39*middle));
        dry+=click*(.13+.44*grit)*noise*air;
      }else if(scan){
        const lead=sonar?.3*clean+.045*voice:.15*voice+.11*clean+.046*pair;
        dry=pulse*(lead+.43*hum+.067*overtone*mod+.045*air*clear+.134*breath)+
          .025*air*(clear-middle);
      }else if(data){
        const jitter=glitch?.34:.084;
        const time=round((1+grit*20)*(radio?1.12:.45));
        if(--counter<=0){counter=max(1,time);rand=voice*.127+pair*.069+fm*jitter+noise*air*.29}
        const digital=filtered.tick(rand);
        dry=gate*(.16+.84*pulse)*(.087*clean+.58*hum+digital)+
            (radio?.33:.071)*air*(clear-middle)+.18*air*breath;
      }else if(sword){
        const movement=.21+.77*airflow+.53*q.p;
        const rasp=sin(2*carrier+.86*fm+grit*.64*noise)*t;
        dry=(.159*voice+.093*pair+.082*rasp+.041*overtone+.76*hum)*(.84+.16*pulseShape);
        dry+=movement*air*(.44*middle+.89*dark+.14*clear)+.13*breath+.031*click*pulse;
      }else if(core){
        const charge=.64+.29*pulseShape+.12*whistle;
        dry=(.097*clean+.139*voice+.11*pair+.067*overtone+hum)*charge+
          air*(turbulence+.13*breath)*(.82+.21*pulse)+.057*pulse*middle;
      }else{
        const wake=fly?.29+dist:.47+q.p;
        const bend=sin(carrier+.79*pair+.45*fm*mod);
        dry=(.112*bend+.118*voice+.068*pair+hum+.039*overtone)*(.78+.22*pulseShape);
        dry+=air*wake*(turbulence+.56*dark+.093*clear+.13*breath)+.057*pulse*middle;
      }
      click*=.964;
      const value=dry*volume;
      const reflected=echoes[(echoAt-lag)&8191]+.3*echoes[(echoAt-1373)&8191];
      feedback=tone.tick(reflected);
      echoes[echoAt]=value+(.091+.54*echo)*feedback;
      echoAt=(echoAt+1)&8191;
      return value+echo*.56*feedback;
    }
  }
  ForgeSources.register({
    id:"scifi",name:"Фантастика",icon:"beam",color:"#80c5ff",items,fields,
    axes:(l,i)=>i.key==="fly"?["Тяга","Положение"]:["Энергия","Частота"],
    main:["power","sweep","mod"],paths:["strike","pulse","swing","push","drop","held"],
    transient:(l,i)=>i.kind==="beam"||i.kind==="scan",
    labels:{size:["Масштаб","Мелкий","Крупный","Чем больше масштаб, тем ниже частота синтеза и длиннее отражения."],
      roughness:["Нестабильность","Чисто","С помехами","Разброс частоты и цифровой шум."]},
    hint:l=>ForgeSources.preset(l).key==="fly"?"Проведи мышью слева направо. По центру корабль ближе всего. Дистанция и скорость задаются в деталях.":
      "Вверх — энергия, вправо — частота. Настрой модуляцию для более сложного тембра. Для ритмического сигнала выбери «Ритм».",build
  });
})();
