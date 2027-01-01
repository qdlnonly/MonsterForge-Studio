// Footfalls have a heel, a time-varying transfer of weight to the toe,
// grains displaced by the step, the sole and a separately resonating floor.
(()=>{
  "use strict";
  const {clamp,TAU,Mode,Filter}=ForgeSources.util;
  const {min,max,sin,sqrt,exp,abs,round,PI}=Math;
  // Surface modes, decay, sharpness, loose grains, friction, water.
  const surfaces={
    stone:["Камень",520,.086,.74,.16,.29,0],
    concrete:["Бетон",428,.063,.76,.26,.38,0],
    board:["Дерево",181,.207,.53,.11,.31,0],
    steel:["Металл",368,.42,.89,.16,.21,0],
    gravel:["Гравий",977,.063,.83,.98,.46,0],
    soil:["Земля",344,.027,.41,.42,.58,0],
    grass:["Трава",746,.023,.24,.68,.81,0],
    sand:["Песок",1100,.015,.43,.83,.76,0],
    snow:["Снег",708,.058,.57,.99,.97,0],
    water:["Лужа",539,.046,.33,.32,.71,.99],
    mud:["Грязь",305,.043,.19,.57,.78,.64],
    rug:["Ковёр",311,.026,.13,.12,.43,0]
  };
  // Hardness of sole, body tone, heel-to-toe balance.
  const shoes={
    boot:["Ботинок",.79,1,.69],
    soft:["Кроссовок",.32,.93,.49],
    heels:["Каблук",.99,1.54,.87],
    bare:["Босиком",.17,1.16,.41],
    armor:["Доспех",.88,.74,.76],
    hoof:["Копыто",.95,1.13,.91],
    paw:["Лапа",.42,.71,.34]
  };
  const labels=o=>Object.fromEntries(Object.entries(o).map(([k,a])=>[k,a[0]]));
  const stepOptions={surface:labels(surfaces),shoe:labels(shoes),mode:{step:"Один шаг",walk:"Ходьба",run:"Бег",slide:"Скольжение"}};
  const rows=[
    ["stone","Шаг по камню","stone","boot","step",.61,54,76,37,48,62,47,51,43,29,53,"strike"],
    ["swoosh","Взмах меча","air","sword",null,.67,45,79,31,76,71,63,38,47,27,73,"swing"],
    ["cloak","Взмах плаща","cloth","cloth",null,1.09,67,73,53,43,35,67,62,72,49,21,"swing"],
    ["run","Бег по гравию","gravel","soft","run",2.4,47,79,63,52,54,49,27,67,64,61,"held"],
    ["armor","Лязг доспехов","gear","armor",null,1.23,63,78,59,48,74,57,51,43,68,71,"pair"],
    ["wing","Взмах крыла","air","wing",null,1.18,89,81,62,47,76,69,71,64,37,33,"swing"],
    ["wood","Шаг по доскам","board","boot","walk",2.79,61,73,39,48,68,42,45,29,21,68,"held"],
    ["metal","Стальная лестница","steel","armor","walk",2.53,64,79,53,61,68,42,52,39,46,74,"held"],
    ["heel","Стук каблуков","concrete","heels","walk",2.21,29,68,24,64,92,67,61,23,11,53,"held"],
    ["soil","Грунтовая тропа","soil","boot","walk",2.92,53,75,61,46,57,44,52,59,64,39,"waves"],
    ["grass","Шаг в траве","grass","soft","step",.72,49,75,67,56,48,54,49,75,78,33,"strike"],
    ["sand","Следы на песке","sand","bare","walk",2.97,52,76,65,41,37,44,65,77,68,31,"held"],
    ["snow","Хруст снега","snow","boot","step",.82,58,77,81,37,56,49,54,69,85,47,"strike"],
    ["wet","Шаг в лужу","water","soft","step",.86,52,81,59,49,61,41,42,79,74,41,"strike"],
    ["mud","Шаг в грязи","mud","boot","step",.93,64,82,73,27,49,54,62,75,71,39,"strike"],
    ["bare","Босые шаги","rug","bare","walk",2.82,41,66,21,43,38,51,49,38,24,37,"held"],
    ["hoof","Цокот копыт","stone","hoof","run",2.66,66,83,42,68,92,53,38,19,32,63,"held"],
    ["beast","Лапа зверя","soil","paw","step",1.01,89,87,56,38,57,34,73,57,44,77,"strike"],
    ["skid","Скольжение подошвы","concrete","soft","slide",1.17,46,79,84,54,48,65,51,97,54,53,"swing"],
    ["silk","Шорох одежды","cloth","silk",null,.89,31,67,32,67,28,44,57,84,43,19,"drag"],
    ["leather","Скрип кожи","cloth","leather",null,1.15,41,77,56,56,43,43,37,85,71,62,"waves"],
    ["chain","Звенья цепи","gear","chain",null,1.32,39,74,47,61,59,61,53,46,67,83,"drag"],
    ["whip","Щелчок кнута","air","whip",null,.68,39,82,64,86,89,44,34,68,54,68,"swing"],
    ["staff","Взмах посоха","air","staff",null,.93,61,76,42,62,69,64,46,65,26,32,"swing"]
  ];
  const items=rows.map(([key,title,kind,object,mode,duration,size,power,roughness,speed,weight,contact,transfer,scrape,density,ring,motion],i)=>({
    id:"move-"+key,title,key,kind:mode?"foot":kind,object,
    tag:mode?surfaces[kind][0]+" · "+shoes[object][0]:({air:"Воздух",gear:"Снаряжение",cloth:"Ткань"})[kind],
    icon:mode?"foot":kind==="gear"?"chain":kind==="air"?"rush":"cloth",
    trim:({armor:.88,run:.78,bare:1.55,beast:1.27,hoof:.71,wet:.82,mud:.79,snow:.85,silk:.84,leather:.91,staff:1.24,skid:1.53,chain:.84})[key],
    seed:1689+337*i,duration,size,power,roughness,motion,
    params:{...(mode?{surface:kind,shoe:object,mode}:{}),speed,weight,contact,transfer,scrape,density,ring}
  }));
  function fields(l,item){
    const foot=item.kind==="foot",air=item.kind==="air";
    return {
      speed:[foot?"Темп":"Скорость","Медленно","Быстро",foot?"Частота шагов. В режиме одного шага меняет время переноса веса.":"Скорость движения и темп отдельных событий."],
      weight:["Масса","Легче","Тяжелее","Добавляет низкий вес движению."],
      contact:[foot?"Точка контакта":"Положение","Слева","Справа",foot?"Сдвиг точки опоры. Чуть меняет высоту, силу пятки и носка.":"Меняет расстояние до центра взмаха и резонансы."],
      transfer:[foot?"Перекат":"Размах","Короткий","Длинный",foot?"Интервал от пятки до носка.":"Протяжённость слышимой части движения."],
      scrape:[foot?"Скольжение":"Шорох","Чище","Шумнее",foot?"Трение подошвы во время шага.":"Доля шелеста или воздушного шума."],
      density:[foot?"Крошка":air?"Вихри":"Детали","Реже","Чаще",foot?"Гранулы, капли и неровности под ногой.":"Мелкие события поверх основного движения."],
      ring:["Резонанс","Глухо","Звонко","Задаёт отзвук поверхности или движущегося предмета."]
    }
  }
  function footstep(q){
    const {sr,dt,s,size,grit,power}=q;
    const [,base,t60,hard,loose,friction,wet]=surfaces[s.surface];
    const [,sole,shoeTone,heel]=shoes[s.shoe];
    const pad=s.shoe==="soft"||s.shoe==="bare"||s.shoe==="paw";
    const speed=s.speed*.01,weight=s.weight*.01,contact=s.contact*.01,spread=s.transfer*.01;
    const scrape=s.scrape*.01,density=s.density*.01,ring=s.ring*.01;
    const run=s.mode==="run",slide=s.mode==="slide",single=s.mode==="step";
    const snow=s.surface==="snow",grass=s.surface==="grass",steel=s.surface==="steel";
    const armor=s.shoe==="armor",hoof=s.shoe==="hoof",paw=s.shoe==="paw";
    const radius=2**((.5-size)*1.78+(.5-weight)*.53),touch=.93+.14*q.color();
    const height=base*radius*shoeTone**.27*(1.1-.22*contact)*touch;
    const surfaceTone=t60*(.23+1.62*ring);
    const modes=[1,1.51,2.27,3.54,4.87,6.12].map((r,i)=>{
      const hz=height*r*(.91+.18*q.color());
      return {m:new Mode(hz,surfaceTone/(1+i*(.09+.18*grit)),sr),hz,
        gain:(.56+.64*q.color())/(1+i*(.18+.41*(1-sole)))}
    });
    const bone=new Mode((102+153*(1-size))*shoeTone,.077+.07*weight,sr);
    const box=new Mode(74+146*radius,.091+.061*ring,sr);
    const bend=new Mode(height*.41,.074,sr);
    const fragments=Array.from({length:12},()=>new Mode(1190,.027,sr));
    const bright=new Filter(3800,sr),dust=new Filter(2700,sr),crush=new Filter(1240,sr);
    const dark=new Filter(517,sr),bottom=new Filter(131,sr),tone=new Filter(6200,sr);
    const space=new Float32Array(4096);
    const floorNoise=new Filter(650*radius,sr),soil=new Filter(860*sqrt(radius),sr);
    const airHigh=new Filter(2330*sqrt(radius),sr);
    const transfer=new Filter(2730,sr),scratch=new Filter(1450,sr);
    const weightFall=exp(-dt/(.034+.033*weight));
    let padThump=0,scatterGain=0,grainTarget=0,patch=0,scuffAge=0;
    const creakTone=new Mode(428*sqrt(radius),.031,sr);
    const waterLife=exp(-dt/(.036+.023*size));
    let scuffNoise=0,after=0,stepShape=0,slip=0,ripple=0,gap=0;
    const decay=exp(-dt/(.0027+.004*weight+.0029*(1-sole)));
    const softFall=exp(-dt/(.012+.019*weight+.013*size));
    const grainFall=exp(-dt/(.0019+.003*grit+.001*wet));
    const waterFall=exp(-dt/(.021+.018*wet));
    let age=100,next=0,rollAt=0,shuffle=0,active=false,canStart=true,heelHit=true;
    let force=0,click=0,stomp=0,soleNoise=0,crackle=0;
    let at=0,head=0,angle=0,under=0,tilt=1,pitch=1;
    let thrust=0,side=1,leg=0,compression=0,drift=0,flex=0,stepGain=0;
    let water=0,walk=1,scuff=0,drag=0;
    function impulse(g,toe){
      force=g*(toe?.94:1.04);
      click=force*(.059+.36*sole+.26*hard)*(toe?.49:1)*(pad?.53:1);
      padThump+=force*(toe?.21:.73)*(.46+.62*weight);
      scuffAge=0;
      after+=force*(.45+.73*grit);
      stepShape=toe?.56:1;
      stomp+=force*(.35+.32*weight)*(toe?.47:.76);
      soleNoise+=force*(toe?.36:.71);
      thrust=toe?.56:1;
      const pos=clamp(.12+.46*q.x+.31*contact+.14*(q.color()-.5)+.057*side);
      for(let i=0;i<modes.length;i++){
        const m=modes[i];
        const amount=.32+.68*abs(sin(PI*(i+1)*pos));
        m.m.real+=m.gain*amount*force*(.14+.53*hard)*(.19+.58*sole)*(toe?.42:.74);
      }
      bone.real+=force*(.26+.26*weight);
      box.real+=force*(.22+.24*size);
      if(wet)water+=.8*force;
    }
    function start(){
      canStart=false;age=0;heelHit=true;active=true;shuffle=0;
      side=-side;leg++;
      const variation=.82+.29*q.events();
      walk=(run?.184+.226*(1-speed):.33+.46*(1-speed))*(1.17-.31*q.p);
      if(hoof&&run)walk*=leg%4===0?1.32:leg%4===1?.71:leg%4===2?.62:1.12;
      next=walk*(1+grit*.18*(q.events()-.5));
      rollAt=(.029+.13*spread)*(.68+.74*(1-speed))*variation*(run?.69:hoof?.54:1);
      gap=.61+.73*q.events();
      tilt=(1+.09*(q.color()-.5)+.036*side)*(.91+.19*q.x);
      stepGain=(.62+.49*q.p)*variation*(.79+.36*power);
      impulse(stepGain*(.48+.65*heel)*(1.12-.26*contact)*(slide?.24:1),false)
    }
    function update(){
      if(q.yTarget<.22)canStart=true;
      if(!active&&(q.yTarget>.16||q.index===1&&q.yTarget>.03)||
        single&&canStart&&age>.13&&q.yTarget>.48||
        active&&!single&&!slide&&age>=next&&q.yTarget>.04)start();
      if(active&&heelHit&&age>=rollAt){
        heelHit=false;
        if(!slide)impulse(stepGain*(1.13-heel*.79)*(.76+.41*contact),true)
      }
      pitch=q.pitch*tilt;
      drift+=.11*(q.events()-.5-drift);
      const duration=rollAt+.057+.22*scrape;
      const motion=clamp(age/max(.01,duration));
      const slideStrength=slide?(.29+.78*q.p)*(.52+.67*speed)*(.63+.78*spread):0;
      const gait=sin(PI*motion);
      if(--patch<=0){
        patch=3+q.events()*(8+13*loose);
        grainTarget=.19+1.24*q.color()**2;
      }
      drag=gait*gait*(.39+.61*stepGain)*(.87+.25*gap+.29*drift+.176*sin(27*age*gap))+slideStrength;
      compression=clamp(1-age/(duration*1.4));
      scuff=drag*(.08+.91*scrape)*(.22+friction)*(.71+.31*scatterGain);
      transfer.tune((647+2730*hard+783*grit)*(hoof?1.67:steel?1.19:1)*sqrt(pitch));
      scratch.tune((847+1866*hard+736*grit)*(.71+.49*scatterGain)*sqrt(pitch));
      under=(87+76*(1-weight))*radius**.49*shoeTone*pitch;
      const shape=clamp(.51+.44*q.x+.21*grit+.08*side);
      bright.tune((880+3900*sole+2350*hard)*shape*sqrt(pitch));
      dust.tune((1050+3440*hard+1930*grit)*shape*sqrt(pitch));
      crush.tune((514+1550*loose+920*hard)*shape*sqrt(pitch));
      dark.tune((287+626*sole+144*contact)*sqrt(pitch));
      tone.tune((1910+4320*hard+1920*grit)*shape*sqrt(pitch));
      bone.tune(under*1.39);
      box.tune((73+163*radius)*pitch);
      bend.tune((snow?589+710*drag:height*.41)*pitch*(1+.21*drift));
      creakTone.tune((snow?354:wet?760:armor?1863:689)*pitch*(.81+.34*drag+drift*.51));
      for(const row of modes)row.m.tune(row.hz*pitch);
      if(wet)for(const m of fragments)if(abs(m.real)+abs(m.imag)>.005)m.tune(m.freq=min(7530,(m.freq||500)*(1+.0021*wet)));
    }
    function scatter(){
      const level=(.24+.81*q.events()**2)*(.13+.89*density)*(.39+.61*grit);
      const amount=level*clamp((.21+1.12*drag)*(.68+.32*compression)+.21*click);
      const m=fragments[head++%fragments.length];
      const hz=(wet?567:armor?1224:snow?366:grass?1590:802)*(.54+3.1*q.color()**2)*pitch;
      m.freq=hz;
      m.decay=exp(-6.9/(sr*(.01+.047*q.color())*(armor||wet?1.86:.55+.79*ring)));
      m.tune(hz);
      m.real=amount*(wet?.107:armor?.165:grass?.041:snow?.094:.173)*(.16+.96*loose+.87*wet+.47*armor);
      m.imag=0;
      crackle=amount;slip=amount*(.36+.65*q.events());
      if(wet)water+=.083*amount;
      const count=(28+382*density)*(.14+loose+.37*armor+.68*wet)*(1.28+.57*speed);
      shuffle=sr*(.092+1.96*q.events()**2)/max(1,count);
    }
    return ()=>{
      if(q.control)update();
      scatterGain+=min(1,370*dt)*(grainTarget-scatterGain);
      scuffAge+=dt;
      if(--shuffle<=0&&(compression>0||slide&&active||wet&&age<.54))scatter();
      const n=q.noise(),top=bright.tick(n),grain=dust.tick(n),bite=crush.tick(top);
      const dull=dark.tick(bite),sub=bottom.tick(dull);
      flex+=TAU*dt*(81+137*speed+143*q.x+47*drift)*pitch;
      angle+=TAU*dt*under*(1+thrust*.91);
      const creak=sin(flex+.38*sin(2.17*flex)+.28*grain);
      const mud=soil.tick(grain);
      const sand=airHigh.tick(top);
      const crumple=creakTone.tick(.087*crackle*grain+.019*scuff*grain);
      ripple+=.014*(slip-ripple);
      scuffNoise=.994*scuffNoise+.006*n;
      const rubbing=(.12*grain+.33*bite+.071*top+.16*mud)*(.41+.23*creak+.37*ripple+.28*drift+scuffNoise*4);
      const fabric=snow?bend.tick(.042*crackle*grain+.019*bite*drag):
        bend.tick(.009*dull*scuff+.023*click*bite);
      const texture=(snow?.85:grass?1.08:1)*scuff*(rubbing+.16*fabric)*(.38+.71*scatterGain)+
        (snow?.22:grass?.11:.17)*crumple;
      let direct=click*((.13+.48*hard)*top+.37*bite+.042*n)+soleNoise*(.46*dull+.19*bite);
      direct+=after*(.28*floorNoise.tick(n)+.18*dull+.25*sub+.041*sand)*(.39+.46*stepShape);
      direct+=padThump*(.78*sub+.23*mud)*min(1,scuffAge*165);
      direct+=scratch.tick((.37*grain+.21*bite+.027*n)*drag*scatterGain)*(.38+.44*scrape)*(.49+.76*friction);
      direct+=stomp*(.72*sub+.33*dull+.106*sin(angle))*(.71+.61*weight);
      if(slide)direct+=scuff*sole*creak*(.062+.17*q.p);
      let floor=0,particles=0;
      for(const r of modes)floor+=r.m.tick(.052*click*bite*r.gain);
      for(const m of fragments)particles+=m.tick(0);
      direct+=floor*(steel?.19:.14)+bone.tick(.052*stomp*dull)*.23+box.tick(.024*click*sub)*.18;
      direct+=texture+particles+crackle*(.26*grain+.072*n+.26*dull+.11*mud)*(.16+.51*loose)*(.21+.86*scatterGain);
      direct+=slip*(.32*mud+.16*sand)*friction;
      if(snow)direct+=scuff*.046*creak+.11*crumple;
      if(grass)direct+=.06*crackle*(n-mud)+.15*scuff*top;
      direct+=wet*water*(.046*n+.257*bite+.22*dull)*(.38+.91*scatterGain);
      if(paw)direct+=.49*sub*stomp;
      direct=.27*direct+.73*transfer.tick(direct);
      padThump*=weightFall;
      const echo=.24*space[(at-209)&4095]-.17*space[(at-496)&4095]+.15*space[(at-812)&4095]+.11*space[(at-1435)&4095]-.083*space[(at-1778)&4095];
      space[at++&4095]=direct+.56*echo;
      click*=decay;stomp*=softFall;soleNoise*=softFall;crackle*=grainFall;
      water*=waterFall;after*=waterLife;slip*=grainFall;thrust*=.992;age+=dt;
      return tone.tick(direct+echo*(.63+ring))*(single?1.07:.96);
    }
  }
  function other(q){
    const {item,s,sr,dt,size,grit}=q;
    const cloth=item.kind==="cloth",air=item.kind==="air",chain=item.kind==="gear";
    const leather=item.key==="leather",silk=item.key==="silk",whip=item.key==="whip",wing=item.key==="wing";
    const speed=s.speed*.01,weight=s.weight*.01,contact=s.contact*.01,width=s.transfer*.01;
    const scrape=s.scrape*.01,density=s.density*.01,ring=s.ring*.01;
    const radius=2**((.5-size)*2.1),f0=(leather?423:air?wing?165:433:718)*radius;
    const bright=new Filter(6800,sr),warm=new Filter(820,sr);
    const chest=new Filter(293,sr),bass=new Filter(126,sr),swirl=new Filter(1600,sr);
    const body=new Mode(181,.073+.11*ring,sr),edge=new Mode(f0,.077+.15*ring,sr);
    const pieces=Array.from({length:14},()=>new Mode(1240,.041,sr));
    const fall=exp(-dt/(.003+.011*grit)),wind=exp(-dt/(.031+.072*weight));
    let at=0,next=0,flash=0,impact=0,crackle=0,energy=0,move=0;
    let rate=0,angle=0,glide=0,press=0,airflow=0,swish=0;
    let history=.5,sharp=0,focus=0,drift=0,near=0,freq=0,x=0;
    function control(){
      x=q.x-.5+(contact-.5)*.51;
      drift+=.091*(q.events()-.5-drift);
      const n=.088+.41*width;
      near=n/sqrt(x*x+n*n);
      const turn=-x/sqrt(x*x+n*n);
      const velocity=clamp(abs(history-q.x)*321);
      move+=.083*(velocity-move);history=q.x;
      const doppler=1/(1-(.11+.42*speed)*turn);
      freq=clamp(f0*doppler*q.pitch*(.69+.67*speed+.063*drift),48,6600);
      glide=TAU*freq*dt;
      sharp=(.19+.83*q.p)*(.83+.31*move);
      const flex=.27+.71*near+.63*move;
      press=(.13+.84*q.p)*flex*(.79+.41*speed);
      airflow=(.21+.92*q.p*q.p)*(.24+.78*near*near)*(.63+.44*speed+.37*move);
      if(whip&&swish<.2&&q.p>.79){flash=1;impact=1;swish=1}
      if(q.p<.34)swish=0;
      rate=(chain?36:cloth?82:54)*(.11+2.01*density)*(.27+press)*(.66+speed);
      bright.tune((1420+3260*scrape+1980*x)*sqrt(q.pitch));
      warm.tune((240+630*near+215*move+318*x)*sqrt(radius*q.pitch));
      chest.tune((182+302*near+341*x)*sqrt(radius*q.pitch));
      bass.tune((19+104*near+43*q.p)*sqrt(radius*q.pitch));
      swirl.tune((430+1881*near+1100*x)*sqrt(radius*q.pitch));
      body.tune((77+74*radius+173*q.x)*q.pitch);
      edge.tune(freq*(1+.11*grit*drift));
    }
    function event(){
      const amp=(.29+.79*q.events())*press*(.33+.73*grit);
      const tone=(.72+q.events()*.97)*freq*(chain?1.53:1);
      if(chain){
        for(let i=0;i<3;i++){
          const m=pieces[at++%pieces.length];
          m.decay=exp(-6.9/(sr*(.021+.093*ring)*(.39+.72*q.color())));
          m.tune(tone*(i===0?1:1.04+(.96+.71*q.color())*i));
          m.real=amp*(.28+.47*ring)/(1+.74*i);
          m.imag=0
        }
      }
      crackle=amp;energy+=.34*amp;
      next=sr*(.097+q.events()**2*1.72)/rate;
    }
    return ()=>{
      if(q.control)control();
      if(--next<=0)event();
      const n=q.noise(),high=bright.tick(n),mid=warm.tick(high),dark=chest.tick(mid),low=bass.tick(dark);
      const airBand=swirl.tick(high)-.86*mid;
      angle+=glide;
      const rub=sin(angle+.56*sin(1.007*angle)+.43*high);
      const ringTone=edge.tick(.013*airBand+.012*high*crackle+.018*mid);
      const deep=body.tick(.026*dark+.029*crackle*high);
      const fabric=(.54*high+.26*mid+.32*airBand)*(.14+.85*scrape);
      let value;
      if(air){
        const pressure=(wing?.49:.27)*mid+.072*high*grit+.29*airBand*scrape;
        const whistle=.18*ringTone+.071*rub;
        value=airflow*(pressure+(.64*dark+1.26*low+.14*deep)*weight+
          ring*whistle+.049*crackle*n+.051*energy*mid);
        if(whip)value+=flash*(.76*high+.51*n+.87*mid)+impact*(.74*dark+.21*deep);
        if(wing)value+=.27*airflow*dark+.11*airflow*energy*high;
      }else if(cloth){
        const flutter=clamp(.65+.37*sin(.061*angle)+.71*drift+.21*energy);
        value=(.17+.54*flutter)*fabric*press+.18*scrape*crackle*high+
          (.089*ringTone*ring+.27*deep*weight+.41*dark*weight)*sharp;
        if(leather)value+=.16*press*ring*ringTone+.12*rub*press*flutter+.18*crackle*mid;
        if(silk)value+=.14*(n-high)*press*scrape;
      }else{
        let clink=0;
        for(const m of pieces)clink+=m.tick(0);
        value=.44*clink+.59*high*crackle+.23*energy*mid+
          (.31*deep+.41*dark)*weight*press+.17*fabric*sharp;
      }
      flash*=.973;impact*=wind;crackle*=fall;energy*=wind;
      return value;
    }
  }
  ForgeSources.register({
    id:"movement",name:"Движение",icon:"foot",color:"#e5b57d",items,fields,
    options:(l,item)=>item.kind==="foot"?stepOptions:{},
    optionLabels:{surface:"Покрытие",shoe:"Обувь",mode:"Действие"},
    modeIcons:{step:"foot",walk:"foot",run:"rush",slide:"rub"},
    axes:(l,item)=>item.kind==="foot"?["Нажим","Опора"]:["Сила","Положение"],
    main:(l,item)=>["size","power",item.kind==="foot"?"speed":"scrape"],
    paths:["strike","pair","swing","held","drag","waves"],
    labels:{size:["Размер","Меньше","Больше","Масштаб стопы или движущегося предмета. Длительность устанавливается отдельно."],
      roughness:["Фактура","Гладко","Шероховато","Добавляет мелкие неровности и детали поверхности."]},
    title:l=>l.source.surface?surfaces[l.source.surface][0]+" · "+shoes[l.source.shoe][0].toLowerCase():ForgeSources.preset(l).title,
    transient:l=>l.source.mode&&l.source.mode!=="slide",
    hint:l=>l.source.mode?"Выбери покрытие и обувь независимо. Для одного шага начни сверху. Для серии переключись на ходьбу или бег. В «Деталях» настрой перекат от пятки до носка.":
      "Проведи указатель от края до края через середину. По вертикали меняется сила движения.",
    build:q=>q.item.kind==="foot"?footstep(q):other(q)
  });
})();
