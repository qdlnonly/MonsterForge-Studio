// Rotating machines and reciprocating drives. Speed follows a flywheel;
// combustion, blade passages, teeth and valves each excite a different body.
(()=>{
  "use strict";
  const {sin,min,max,abs,exp,sqrt,round,PI}=Math;
  const {TAU,clamp,Mode,Filter}=ForgeSources.util;
  // kind, sound of the secondary mechanism, moving elements per turn
  const types={
    engine:["ДВС","Цилиндры","1","12",1,12,"Подача топлива","Мало","Много","Меняет длительность импульса сгорания."],
    turbine:["Турбина","Лопатки","3","40",3,40,"Свист","Поток","Свист","Добавляет тон компрессора к воздушной струе."],
    rotor:["Винт","Лопасти","2","9",2,9,"Шаг лопасти","Малый","Большой","Меняет ширину воздушного толчка и силу низких пульсаций."],
    motor:["Электромотор","Полюса","2","20",2,20,"Обмотка","Тише","Звонче","Прибавляет электрический тон обмотки поверх вращения вала."],
    gear:["Передача","Зубья","4","56",4,56,"Люфт","Плотно","Свободно","Даёт неровные удары зубьев и короткий дребезг при смене нагрузки."],
    piston:["Поршень","Клапаны","1","6",1,6,"Давление масла","Меньше","Больше","Меняет удар в конце хода и шипение при открытии клапана."]
  };
  function fields(l,item){
    const t=types[item.model];
    return {
     speed:["Скорость","Медленнее","Быстрее","Диапазон рабочих оборотов. Жест вверх разгоняет привод внутри этого диапазона."],
     load:["Нагрузка","Холостой ход","Под нагрузкой","Усиливает рабочие толчки. Движение вправо добавляет сопротивление."],
     flywheel:["Инерция","Мгновенно","Тяжёлый вал","Определяет, как быстро меняются обороты вслед за движением руки."],
     parts:[t[1],t[2],t[3],"Число рабочих элементов. Меняет частоту повторения событий за оборот.",t[4],t[5],1,""],
     drive:[t[6],t[7],t[8],t[9]],
     casing:["Корпус","Открытый","Гулкий","Добавляет резонансы рамы и отзвук кожуха."],
     airway:["Воздух","Тише","Шумнее","Впуск, выхлоп, шум обдува или сброс воздуха в зависимости от механизма."]
    }
  }
  // title, type, maximum turns/s, seconds, size, force, grit, speed,
  // load, inertia, number of cylinders / blades / teeth, secondary, body, air
  const rows=[
    ["v8","Разгон V8","engine",96,3.8,64,78,32,79,63,38,8,68,67,48,"push"],
    ["jet","Взлёт турбины","turbine",134,4.7,66,74,13,87,68,63,19,66,51,89,"push"],
    ["servo","Сустав робота","motor",71,.97,34,71,26,72,65,21,9,83,56,29,"swing"],
    ["chopper","Вертолёт","rotor",6.4,4.1,79,79,42,82,69,67,4,82,66,76,"waves"],
    ["press","Гидропресс","piston",1.24,2.1,76,88,36,82,87,41,2,81,69,66,"swing"],
    ["ratchet","Трещотка","gear",3.3,1.31,26,79,23,58,68,8,23,75,31,9,"swing"],
    ["diesel","Дизель","engine",36,3.2,76,87,74,55,78,65,6,86,75,35,"waves"],
    ["bike","Мотоцикл","engine",167,2.64,43,78,47,82,73,21,2,43,54,59,"push"],
    ["idle","Холостой ход","engine",51,3.41,51,65,59,12,17,75,4,31,71,32,"held"],
    ["racing","Гоночный мотор","engine",225,3.3,42,73,23,94,83,18,10,87,32,59,"push"],
    ["tractor","Старый трактор","engine",27,3.74,69,85,87,56,64,55,2,73,82,34,"waves"],
    ["compressor","Компрессор","turbine",98,2.9,41,69,21,71,46,22,12,84,66,58,"held"],
    ["spool","Выбег турбины","turbine",181,4.82,59,74,16,96,26,68,22,66,51,68,"drop"],
    ["blower","Промышленная вытяжка","turbine",67,4.5,91,73,56,60,54,88,13,18,79,93,"waves"],
    ["fan","Вентилятор","rotor",23,3.7,32,66,31,67,28,66,5,39,42,49,"held"],
    ["quad","Квадрокоптер","rotor",181,2.4,19,73,29,81,62,18,3,33,49,61,"waves"],
    ["prop","Воздушный винт","rotor",41,3.71,62,81,59,83,81,62,2,77,80,74,"push"],
    ["drill","Электродрель","motor",249,1.82,18,72,62,87,81,24,12,67,55,57,"swing"],
    ["stepper","Шаговый привод","motor",44,1.92,26,67,27,64,56,6,17,84,59,18,"pulse"],
    ["lift","Лифт","motor",32,4.12,78,69,23,53,81,62,8,48,88,41,"swing"],
    ["winch","Лебёдка","gear",7,2.7,63,79,51,72,76,43,37,48,76,32,"push"],
    ["clock","Часовой механизм","gear",.62,3.94,15,68,18,63,25,72,6,31,45,5,"held"],
    ["pump","Насос","piston",4.2,2.95,61,73,45,55,46,51,2,45,72,68,"held"],
    ["airlock","Пневмозамок","piston",1.7,1.03,39,76,37,72,78,24,1,92,55,94,"drop"]
  ];
  const items=rows.map(([key,title,model,hz,duration,size,power,roughness,speed,load,flywheel,parts,drive,casing,airway,motion],i)=>({
    id:"mech-"+key,title,tag:types[model][0]+" · "+ForgeSources.paths[motion][0],
    trim:({v8:.52,diesel:.44,bike:.36,tractor:.72,racing:.54,idle:1.04,jet:.72,compressor:.81,spool:.83,blower:.77,quad:.66,prop:.55,chopper:.88,ratchet:1.24,servo:1.2,drill:.97,lift:1.34,stepper:1.41,press:.91,pump:.64,airlock:1.26,winch:.58,clock:2.4})[key],
    icon:model,seed:4471+i*113,duration,size,power,roughness,motion,model,hz,
    params:{speed,load,flywheel,parts,drive,casing,airway}
  }));
  function build(q){
    const {item,s,sr,dt,size,grit,power}=q,model=item.model;
    const c=s.casing*.01,d=s.drive*.01,air=s.airway*.01,load=s.load*.01;
    const speed=s.speed*.01,parts=s.parts;
    const inertia=s.flywheel*.01,delta=1-exp(-dt/(.008+.52*inertia*inertia));
    const radius=2**((.5-size)*2.56),rev=item.hz*(.23+1.01*speed);
    const frame=new Mode(105*radius,.048+.14*c,sr);
    const body=new Mode(260*radius,.041+.078*c,sr);
    const casing=new Mode(671*radius,.029+.071*c,sr);
    const hiss=new Filter(2600,sr),warm=new Filter(510,sr),rumble=new Filter(140,sr);
    const edge=new Filter(5250,sr),duct=new Filter(660,sr),smooth=new Filter(46,sr);
    const discharge=new Filter(1300,sr),shell=new Filter(460,sr);
    const pipe=new Mode(172*radius,.082,sr),box=new Mode(2120*radius,.027,sr);
    const flash=exp(-dt/.0012),valveLife=exp(-dt/.0038),leak=exp(-dt/.035);
    const turbo=model==="turbine",piston=model==="piston",gear=model==="gear";
    const motor=model==="motor",rotor=model==="rotor",combustion=model==="engine";
    const drone=item.id==="mech-quad",stepper=item.id==="mech-stepper",clock=item.id==="mech-clock";
    const geometry=.89+.18*q.color(),teeth=combustion?parts*.5:parts;
    // Once per combustion cycle, individual cylinders have slightly different
    // timings and compression. Keep that identity when the throttle changes.
    const cylinders=Array.from({length:parts},(_,i)=>
      (i%2?.83:1.04)*(.94+(.1+.21*grit)*q.color()));
    const fourStroke=combustion&&parts<=2;
    const popDecay=exp(-dt/((.0011+.0057*d)*(.58+size)));
    const clapDecay=exp(-dt/(.0018+.0067*size+.003*d));
    const timeCoef=1-exp(-.001/(.018+.12*inertia));
    let target=0,rpm=0,resist=0,aim=0,dir=0,burden=0,drift=0,rough=1;
    let shaft=0,part=0,order=0,hit=0,thump=0,puff=0,gas=0,slap=0,end=0;
    let skew=0,shake=.7,flame=0,airPulse=0;
    let beat=0,whine=0,sweep=0,pressure=0,bodyTilt=1;
    const dist=(x)=>x/sqrt(1+x*x);
    function control(){
      const initial=q.index===1;
      const n=q.events()-.5;
      drift+=.077*(n-drift);
      shake+=.021*(abs(n)*2-shake);
      const old=aim;
      aim=clamp(.05+.62*load+(.16+.51*load)*q.x+.045*drift*grit);
      resist=initial?aim:resist+timeCoef*(aim-resist);
      dir+=.06*(min(1,abs(aim-old)*32)-dir);
      const idle=combustion?.19:piston?.11:turbo?.18:gear?.035:.065;
      const handle=stepper?round(q.p*10)*.1:q.p;
      target=rev*(idle+(1-idle)*handle)*(1-(gear?.29:.16)*resist)*(1+grit*.092*drift);
      if(initial)rpm=target;
      burden=clamp(.16+.79*resist+.22*q.p+.12*power+(target-rpm)/rev*.19);
      bodyTilt=radius*q.pitch;
      frame.tune((combustion?96:piston?78:121)*geometry*bodyTilt);
      body.tune((combustion?213:gear?379:279)*bodyTilt);
      casing.tune((piston?890:718)*geometry*bodyTilt);
      hiss.tune((900+2900*q.p+2450*burden)*sqrt(radius));
      warm.tune((175+425*burden+190*q.p)*sqrt(radius));
      rumble.tune((57+88*q.p)*sqrt(radius));
      duct.tune((combustion?135+410*d+420*resist:315+1650*d)*sqrt(bodyTilt));
      edge.tune(1700+5900*(.18+grit*.6+.22*q.p));
      discharge.tune((turbo?1440+1920*q.p:rotor?490+920*speed:1710+2470*resist)*sqrt(radius));
      shell.tune((combustion?262:rotor?127:321)*sqrt(radius));
      pipe.tune((combustion?142:rotor?78:piston?224:128)*bodyTilt);
      box.tune((clock?1650+363*(order%2):piston?440:1324)*bodyTilt);
    }
    function fire(){
      order=(order+1)%parts;
      const a=(1+grit*(q.color()-.5)*.81)*burden;
      rough=1+grit*(q.events()-.5)*(combustion?.19:gear?.23:.055);
      if(combustion&&parts===8)rough*=order%4===0?.85:order%4===2?1.19:1;
      if(combustion){
        const power=cylinders[order]*a*(fourStroke?1.32:1);
        flame+=power;
        gas+=power*(.35+.59*d);
        hit+=power*(.2+.65*grit);
        puff=power;
        skew+=power*(q.color()-.5);
      }else if(piston){
        puff=(.72+.35*q.color())*burden;
        thump=a*(.6+.58*d);slap=a;
        airPulse=.1+burden;
        pressure=.78+.22*q.color();
      }else if(gear){
        const accent=clock?(order%2?.54:1):order===0?1.24:1;
        hit+=a*accent*(.48+.85*d);
        slap+=a*accent;
        end=(.0009+(.0012+.012*d)*q.events())*sr|0;
      }else if(rotor){
        pressure=a;
        puff+=a*(.24+.56*d);
        hit+=a*.34
      }else if(motor){
        hit+=a*(.16+.42*grit);
      }
    }
    return ()=>{
      if(q.control)control();
      rpm+=delta*(target-rpm);
      const advance=clamp(dt*rpm*q.pitch,.000001,.388),spin=TAU*shaft;
      const speedFraction=rpm/rev;
      const work=advance*teeth;
      shaft+=advance;
      if(shaft>=1)shaft-=1;
      // Use band-limited harmonics above the useful strike rate. In particular
      // a pitched-up gear must not turn into a second, slower engine.
      const stride=min(.449,work*rough);
      const band=clamp((.449-work)/.082);
      if(q.index===1)part=piston||gear||combustion?1:0;
      part+=stride;
      if(part>=1){part-=1;fire()}
      const angle=TAU*part,noise=q.noise(),dark=warm.tick(noise);
      const dull=rumble.tick(dark),wind=hiss.tick(noise),fizz=noise-wind;
      const grain=edge.tick(noise),moving=wind-.78*dark;
      const base=sin(spin),octave=sin(2*spin);
      const pulse=sin(angle),harmonic=sin(2*angle)*clamp((.446-work*2)*16);
      const velocity=clamp(.25+speedFraction*.91);
      const tension=burden*(.62+.42*power);
      let drive=0,tone=0,breeze=0,clack=0;
      const pressureWave=shell.tick(dark),filteredWind=discharge.tick(wind);
      if(combustion){
        // Short ignition edges drive the exhaust tube. The pressure envelope
        // is separate from the periodic crankshaft and low frequency intake.
        flame*=flash;gas*=popDecay;hit*=valveLife;skew*=valveLife;puff*=leak;
        const firing=flame+.25*gas;
        const exhaust=duct.tick(firing*(1.08+grit*dark)+.096*hit*grain);
        const flow=exhaust-smooth.tick(exhaust);
        const idle=1+grit*.12*sin(TAU*q.t*5.4)*(.97-.54*q.p);
        drive=(flow*.035+hit*.019*grain+skew*.019)*idle;
        const stack=pipe.tick(.021*flow+.019*hit*dark);
        const spark=box.tick(hit*.028*grain+skew*.017);
        tone=dist(flow*(1.06+.77*d)+stack*.48)*.41+.28*dist(stack)+spark*.33
          +(.069*pulse+.043*harmonic)*tension*band
          +(.14*base+.14*octave)*(.31+c)*tension+.063*grit*hit*base;
        breeze=(dark*.29+dull*.95+(.13*filteredWind+.021*fizz)*grit)*(.21+air)*(.31+velocity)*(.18+puff+tension*.37);
        clack=hit*(.051+.143*grit)*(grain-.71*dark);
      }else if(turbo){
        const fm=grit*(1.7*dark+.3*sin(7*spin));
        beat+=TAU*advance*(1.031+grit*.19);
        whine+=TAU*advance*(2.18+1.19*resist);
        const compressor=sin(angle+fm)*.62+sin(angle+beat+.16*dark)*.29+.22*harmonic;
        sweep+=.002*(dark-sweep);
        const swirl=1+.38*grit*sin(3*spin)+.28*shake+.24*sweep;
        tone=(.065*base+.086*sin(beat)+.073*sin(whine+.19*pulse)+
          band*(.026+.087*d)*compressor)*velocity*(.48+tension);
        const turbulence=duct.tick((dark*.73+moving*.46)*swirl);
        drive=.009*dark+.005*wind+.013*turbulence;
        breeze=(.21+air)*(.37+velocity)*(.41+.71*tension)*
          (.13*dark+.075*filteredWind+.015*fizz+.39*dull+.18*turbulence+.38*pressureWave)*swirl;
        tone+=pipe.tick(.008*dark+.009*pressureWave)*(.25+.4*c);
      }else if(rotor){
        const sweep=1-part,beats=sweep*sweep*(.38+.71*sweep);
        const chop=beats*pressure;
        const chop2=sin(angle+.075*q.grit*sin(5*spin));
        const wash=.28+.38*d+.43*chop2+.21*harmonic;
        beat+=TAU*work*(1.014+.012*resist+.032*drift);
        whine+=TAU*work*(.965-.018*resist);
        const array=drone?(.11*sin(beat)+.084*sin(whine+grit*pulse)+.037*sin(2*beat))*band:0;
        hit*=valveLife;puff*=clapDecay;
        drive=.008*dark*wash+.017*puff*filteredWind+.012*hit;
        tone=(.12*base+.073*octave+(.21*chop2+.089*harmonic+array)*band)*velocity*tension;
        tone+=(.37*pipe.tick(.013*hit+.026*puff*pressureWave)+.088*puff)*(1+.22*grit*base);
        if(!drone)tone+=.045*sin(angle*3.0+.17*base)+.061*sin(angle*4.0+.35*octave);
        breeze=(.25+air)*(.43+.83*velocity)*(.31+.43*wash+chop*.96+puff*.91)*
          (.22*dark+.45*dull+.041*filteredWind+.006*grit*grain+.37*pressureWave);
        clack=.061*filteredWind*hit*grit;
      }else if(motor){
        hit*=flash;
        const modulation=grit*(1.24*dark+.31*base);
        const ripple=(.36+.63*d)*tension;
        const poles=(sin(angle+modulation)+.33*harmonic)*band;
        beat+=TAU*advance*(4.97+1.62*resist);
        whine+=TAU*advance*(10.61+speedFraction+2.6*resist);
        const PWM=sin(beat+.31*base)*clamp((.44-advance*7)*12)+
          .51*sin(whine+.38*pulse)*clamp((.44-advance*15)*12);
        const rotorNoise=.094*base+.064*octave;
        tone=velocity*(rotorNoise+(.163*poles+.113*PWM)*ripple);
        drive=(.019*hit+.006*grain*grit+.0019*pulse*band)*velocity;
        breeze=(.065+air)*velocity*(.35*dark+.23*wind+.073*fizz*grit);
        clack=(stepper?.17:.09)*grain*hit*band;
      }else if(gear){
        hit*=flash;slap*=clapDecay;
        if(end>0&&!--end)thump=slap*(.34+.67*d);
        thump*=valveLife;
        const tap=hit-.61*thump;
        const loose=.43+.53*d+.32*grit;
        const mesh=pulse+.37*harmonic;
        tone=clock?0:velocity*tension*(.046*base+(.055+.051*resist)*mesh*band);
        drive=tap*(clock?.068:.057)+(.031+.052*grit)*grain*slap+.003*dark*velocity;
        const click=box.tick((.073+.121*grit)*tap+.094*hit*grain);
        tone+=click*(clock?1.47:.34);
        breeze=(.015+air)*(.076*wind+.17*dark)*velocity;
        clack=loose*((.57*hit+.71*thump)*grain+.25*slap*fizz+.14*dir*noise);
      }else{
        // Compression and release at opposite ends of each piston stroke.
        if(part>=.59&&part-stride<.59){
          slap=.52*burden;thump=.73*pressure*tension;
          airPulse=.84*burden
        }
        thump*=clapDecay;slap*=flash;
        airPulse*=.9996-.0008*speed;
        puff*=leak;
        const cycle=sin(PI*part),stroke=cycle*cycle;
        const valve=airPulse*(.36+.73*d)+.47*stroke*pressure;
        beat+=TAU*(127+141*stroke+127*resist)*bodyTilt*dt;
        drive=.078*thump+.057*slap+.022*grain*valve+.012*dark;
        tone=stroke*tension*(.108*base+.094*sin(beat+.29*dark));
        tone+=pipe.tick(.044*thump+.018*slap*grain+.31*valve*dark*.044)*.57;
        tone+=box.tick(.084*slap+.061*thump*grain)*.46;
        breeze=(.075+air)*(.23*moving+.08*fizz+.27*dark+.21*filteredWind)*valve;
        clack=.62*slap*grain+.21*thump*dark+.19*puff*dull;
      }
      const metal=frame.tick(drive)+.61*body.tick(drive*.76+clack*.027)+.31*casing.tick(drive*.62+clack*.091);
      return tone+breeze+clack+metal*(.062+.28*c);
    }
  }
  ForgeSources.register({
    id:"machine",name:"Механизмы",icon:"gear",color:"#80c9f4",items,fields,
    axes:["Обороты","Нагрузка"],main:["speed","load","size"],
    paths:["push","drop","held","swing","pulse","waves"],
    labels:{roughness:["Износ","Новый","Изношенный","Добавляет биение вала, неравномерный ход и дребезг."],
      size:["Размер","Компактный","Крупный","Чем больше корпус, тем ниже и глуше его резонансы. Обороты задаются отдельно."]},
    hint:l=>"Вверх — разгон, вправо — нагрузка. Выбери «Разгон» для набора оборотов или «Спад» для выбега. В «Настроить источник» можно менять инерцию и число рабочих элементов. Модель «"+types[ForgeSources.preset(l).model][0]+"».",
    build
  });
})();
