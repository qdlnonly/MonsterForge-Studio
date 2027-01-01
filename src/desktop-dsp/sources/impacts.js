// Transients and secondary events. Independent control over initial edge,
// body pressure, tail, fragments and the room around the source.
(()=>{
  "use strict";
  const {TAU,clamp,Mode,Filter}=ForgeSources.util;
  const {min,max,sin,abs,sqrt,exp,round,log}=Math;
  const groups={strikefx:"Удар",shot:"Выстрел",bang:"Взрыв",collapse:"Обвал",clash:"Столкновение",rush:"Пролёт"};
  const rows=[
    ["blast","Взрыв","bang",2.4,71,87,64,81,91,67,61,73,49,22,"strike"],
    ["punch","Удар кулаком","strikefx",.39,48,81,42,69,67,14,24,16,15,12,"strike"],
    ["shot","Одиночный выстрел","shot",1.17,37,78,59,97,51,14,39,12,39,27,"strike"],
    ["wall","Обрушение стены","collapse",2.9,74,87,86,71,86,87,73,78,37,46,"drop"],
    ["swords","Скрещение клинков","clash",1.25,44,74,33,81,23,17,76,15,31,16,"strike"],
    ["zip","Свист пролёта","rush",.82,24,79,22,47,19,17,63,71,26,38,"swing"],
    ["kick","Удар ногой","strikefx",.58,61,87,53,64,86,19,29,26,15,16,"strike"],
    ["smack","Пощёчина","strikefx",.25,21,76,31,98,19,12,14,16,17,8,"strike"],
    ["land","Тяжёлое падение","strikefx",1.21,86,89,72,48,93,51,47,47,24,39,"strike"],
    ["hammer","Боевой молот","clash",1.57,66,85,54,78,87,43,58,39,35,24,"strike"],
    ["shield","Удар по щиту","clash",1.35,69,78,38,77,64,28,71,21,22,33,"strike"],
    ["car","Смятая сталь","clash",1.86,83,86,86,82,88,84,66,65,41,37,"strike"],
    ["pistol","Лёгкий хлопок","shot",.68,27,73,27,91,31,9,23,11,26,18,"strike"],
    ["burst","Короткая очередь","shot",1.27,38,78,56,89,53,27,33,56,36,32,"strike"],
    ["cannon","Тяжёлая пушка","shot",2.54,81,89,67,89,94,53,69,46,57,51,"strike"],
    ["far","Дальний выстрел","shot",1.83,56,76,44,76,76,13,52,31,77,87,"strike"],
    ["pop","Хлопок петарды","bang",.76,19,78,43,96,23,37,24,16,23,26,"strike"],
    ["chain","Цепная реакция","bang",3.9,64,87,71,77,79,73,66,61,53,44,"strike"],
    ["deep","Подземный взрыв","bang",3.81,91,89,77,42,97,61,91,88,57,74,"strike"],
    ["wood","Деревянный завал","collapse",1.76,57,78,69,86,57,87,48,56,34,21,"strike"],
    ["rock","Камнепад","collapse",4.35,72,84,78,57,84,83,84,65,67,48,"waves"],
    ["roof","Обвал кровли","collapse",2.67,66,83,91,83,71,89,72,44,38,31,"strike"],
    ["ricochet","Рикошет","rush",1.18,26,76,42,82,21,29,77,45,56,29,"drop"],
    ["arrow","Стрела","rush",.97,44,71,46,57,28,37,51,59,23,34,"swing"]
  ];
  const items=rows.map(([key,title,kind,duration,size,power,roughness,edge,body,fragments,tail,spread,room,distance,motion],i)=>({
    id:"hit-"+key,key,title,kind,tag:groups[kind],icon:kind,
    trim:({cannon:1.28,blast:1.08,swords:.92,rock:.92,roof:.69,wall:.74,wood:.86,deep:1.18,zip:1.52,arrow:1.28,hammer:1.03,far:1.56,shield:1.28,car:1.04})[key],
    seed:5501+73*i,duration,size,power,roughness,motion,params:{edge,body,fragments,tail,spread,room,distance}
  }));
  function fields(l,item){
    const rush=item.kind==="rush";
    return {
     edge:[rush?"Свист":"Щелчок","Мягко","Остро",rush?"Тонкий след быстро летящего предмета.":"Выделяет первый жёсткий контакт и высокие частоты."],
     body:["Тяжесть","Легче","Тяжелее","Выраженность основного удара и низкого давления."],
     fragments:[rush?"Шорох":"Осколки","Меньше","Больше",rush?"Усиливает шум сорванного воздуха.":"Количество отдельных фрагментов после удара и их громкость."],
     tail:["Хвост","Короче","Длиннее","Скорость затухания удара, гула или свиста внутри слоя."],
     spread:[rush?"Скорость":"Разброс","Меньше","Больше",rush?"Меняет перепад высоты при пролёте.":"Растягивает разлёт фрагментов и интервалы между повторными ударами."],
     room:["Отражения","Сухо","Далеко","Меняет громкость быстрых отражений вокруг источника."],
     distance:["Расстояние","Рядом","Вдали","На расстоянии теряются детали первого удара и высокие частоты."]
    }
  }
  function build(q){
    const {item,s,sr,dt,grit,power,size}=q,key=item.key;
    const shot=item.kind==="shot",blast=item.kind==="bang",debris=item.kind==="collapse";
    const strike=item.kind==="strikefx",metal=item.kind==="clash",rush=item.kind==="rush";
    const ricochet=key==="ricochet",arrow=key==="arrow",chain=key==="chain",burst=key==="burst";
    const smack=key==="smack",swords=key==="swords",wood=key==="wood",car=key==="car";
    const hard=s.edge*.01,body=s.body*.01,dust=s.fragments*.01,length=s.tail*.01;
    const spread=s.spread*.01,room=s.room*.01,distance=s.distance*.01;
    const scale=2**((.5-size)*2.3),hz=(swords?826:metal?282:shot?152:blast?71:115)*scale;
    const span=.27+1.7*length;
    const floor=new Filter(226*scale,sr),outside=new Filter(1287*sqrt(scale),sr),space=new Filter(880*sqrt(scale),sr);
    const reflections=new Float32Array(8192);
    const canvas=new Mode(173*sqrt(scale),.082*span,sr);
    const sky=new Mode(261*sqrt(scale),.132*span,sr);
    const driftLife=exp(-dt/(.084+.33*size+.26*length));
    let scatterGain=0,pile=0,rumbling=0,swipe=0,gap=0;
    const bright=new Filter(4100,sr),warm=new Filter(1080,sr),chest=new Filter(354,sr);
    const low=new Filter(146,sr),ground=new Filter(82,sr),dull=new Filter(2700,sr),wall=new Filter(1383,sr);
    const resonance=[1,1.52,2.77,3.83,6.12,8.17,11.31].map((multiple,i)=>{
      const hzScale=multiple*(.985+.03*q.color());
      const seconds=(swords?1.31:car?.22:metal?.67:shot?.081:.125)*span/(1+.24*i);
      return {m:new Mode(hz*hzScale,seconds,sr),freq:hz*hzScale,gain:(.52+.48*q.color())/(1+i*(.29+.7*(1-hard)))}
    });
    const chunks=Array.from({length:15},()=>new Mode(365,.026,sr));
    const echoes=new Float32Array(8192);
    const delay1=round(sr*(.018+.016*spread)),delay2=round(sr*(.041+.036*size));
    const popLife=exp(-dt/((smack?.0018:shot?.0036:.0064)*(.57+.69*size+.38*grit)));
    const thudLife=exp(-dt/((blast?.087:debris?.126:shot?.026:.035)*(.43+.83*span)));
    const energyLife=exp(-dt/((shot?.082:blast?.27:debris?.39:car?.171:metal?.065:.042)*span));
    const gritLife=exp(-dt/(.0036+.0061*grit));
    const duration=(debris?1.68:blast?.92:car?.76:shot?.25:.12)*(.46+1.25*spread)*span;
    let drift=0,whistle=0,force=0,pressure=0,roll=0,snap=0;
    let hit=0,age=1000,tail=0,slap=0,wake=0;
    let angle=0,whizz=0,spin=0,bend=0,scaleHz=0,loss=0,rate=0;
    let launch=true,hasHit=false,count=0,repeat=Infinity,scatter=Infinity,chip=0,at=0;
    function smash(gain){
      age=0;force=gain*(.57+.56*q.p);
      snap=force;hit=force;tail=force;rumbling=force;
      gap=.009+q.events()*.016;
      scatterGain=.63+.42*q.events();
      bend=1;angle=0;scatter=.001+.02*spread*q.events();
      for(const row of resonance){
        row.m.real+=force*(.18+.82*q.color())*row.gain;
        row.m.imag+=force*(q.color()-.5)*.39*row.gain
      }
    }
    function start(){
      launch=false;hasHit=true;count=0;
      repeat=chain||burst?.04+.096*spread:Infinity;
      smash(1);
    }
    function update(){
      if(q.yTarget<.25)launch=true;
      if(!hasHit&&q.yTarget>.11||launch&&q.yTarget>.36&&age>.08)start();
      if(age>=repeat){
        count++;
        smash((chain?.58:.76)+.34*q.events());
        repeat=count<(burst?4:3)?burst?.044+.084*spread:.13+spread*q.events()*.84:Infinity;
      }
      drift+=.13*(q.events()-.5-drift);
      const motion=q.x,place=2*motion-1;
      const near=.16+.96*distance;
      const closest=1/sqrt(1+(place/near)**2);
      pressure=(.41+.76*q.p)*(.74+.29*power);
      loss=1-.43*distance;
      wake=closest*closest*(.41+.79*q.p);
      const travel=1/(1+(.09+.45*spread)*place*closest/near);
      whizz=TAU*dt*clamp((ricochet?1237:arrow?436:835)*scale*q.pitch*travel*(1+drift*.096*grit),100,sr*.29);
      rate=TAU*dt*(32+191*spread)*q.pitch;
      scaleHz=clamp((strike?96:blast?57:shot?84:104)*scale**.56*q.pitch,32,701);
      for(const row of resonance)row.m.tune(row.freq*q.pitch*(1+.077*drift*grit));
      bright.tune((670+3900*hard+2340*motion)*q.pitch);
      warm.tune((318+1200*hard+475*motion)*sqrt(q.pitch));
      chest.tune((128+431*motion)*sqrt(scale*q.pitch));
      low.tune((103+93*motion)*sqrt(scale*q.pitch));
      ground.tune((63+39*body)*sqrt(scale*q.pitch));
      dull.tune((620+8900*(1-distance)**2)*(.72+.56*motion)*sqrt(q.pitch));
      wall.tune((831+1760*(1-distance))*sqrt(q.pitch));
      if(age>=scatter){
        const left=clamp(1-age/duration);
        if(!left){scatter=Infinity;return}
        const level=(.24+.74*q.events()**2)*sqrt(left)*dust*(.33+.91*grit);
        const freq=(wood?464:metal?893:383)*(.64+q.color()**2*5.7)*scale*q.pitch;
        const life=(wood?.047:metal?.079:.032)*(.46+.95*q.color())*span;
        for(let i=0;i<3;i++){
          const m=chunks[chip++%chunks.length];
          m.decay=exp(-6.9/(sr*life/(1+i*.54)));
          m.tune(freq*(i===0?1:1.04+i*(1.1+.71*q.color())));
          m.real=level*(.34+.42*q.color())/(1+i*.73);
          m.imag=0;
        }
        slap=level;roll+=level*.146;
        pile=level*(.11+.87*q.color());
        scatter+=.001+.052*(.11+q.events()**2)*(1.13-.84*dust)*(.31+spread)*(1.69-left);
      }
    }
    return ()=>{
      if(q.control)update();
      const noise=q.noise(),h=bright.tick(noise),mid=warm.tick(h);
      const chestNoise=chest.tick(mid),bottom=low.tick(chestNoise),bass=ground.tick(bottom);
      if(age>gap){
        gap=Infinity;swipe=force*scatterGain;
        canvas.real+=swipe*.31
      }
      let chunk=0,tone=0;
      for(const m of chunks)chunk+=m.tick(0);
      for(const r of resonance)tone+=r.m.tick(.031*hit*mid*r.gain);
      let value=0;
      angle+=TAU*dt*scaleHz*(1+(strike?2.36:.91)*bend);
      spin+=rate;
      const knock=sin(angle)*hit;
      const tick=(.69*noise+.54*h-.41*mid)*snap*hard;
      const crack=(mid+.66*chestNoise)*hit;
      const lowHit=body*(.39*knock+hit*(.71*chestNoise+1.06*bottom));
      const rocks=.49*slap*(h+.71*mid)+roll*(.58*chestNoise+.97*bottom)+
        chunk*(metal?.177:wood?.23:.134)+pile*(.67*chestNoise+.38*mid+.49*bottom);
      const canvasTone=canvas.tick(.09*hit*mid+.024*swipe*h);
      const bodyNoise=floor.tick(h);
      const report=sky.tick(.126*hit*mid+.021*tail*chestNoise);
      const whump=outside.tick(.49*mid+.71*chestNoise+.51*bottom);
      const distant=space.tick(.56*reflections[(at-1871)&8191]-.42*reflections[(at-3259)&8191]+
        .31*reflections[(at-4987)&8191]+.27*reflections[(at-7358)&8191]);
      reflections[at]=whump*tail+report*.21+distant*.41;
      if(rush){
        whistle+=whizz*(1+grit*.12*drift+.04*sin(spin));
        const shape=ricochet?exp(-age/(.084+.48*length)):wake;
        const arrowTone=sin(whistle+(.23+grit*.46)*sin(.61*whistle));
        value=shape*(arrowTone*.21*hard+.103*hard*sin(whistle*.514)+
          (.23+.82*dust)*(mid+.21*h)+.29*body*bottom)*(.67+.34*length);
        if(ricochet)value+=.61*tick+.14*tone+.21*rocks;
        if(arrow)value+=wake*(.19*mid+.09*bottom)*sin(spin);
      }else if(strike){
        value=(smack?.98:.31)*tick+.39*crack+1.38*lowHit+.069*tone+.41*rocks;
        value+=swipe*(.46*mid+.28*h)+.23*canvasTone;
        value+=tail*(.68*bottom+.26*mid)+.19*hit*h*grit;
      }else if(metal){
        value=.77*tick+.46*crack+.87*lowHit+(swords?.29:.217)*tone+.81*rocks+
          .17*swipe*tone+.37*swipe*h+.26*canvasTone+
          tail*(.49*chestNoise+.16*h)*grit;
      }else if(shot){
        value=1.66*tick+.97*crack+.97*lowHit+.145*tone+.41*rocks;
        value+=tail*(1.12*bottom+.71*chestNoise+.47*mid+.29*h*grit)+.27*report;
        value+=rumbling*(.12+size*.81)*(1.02*bodyNoise+.47*mid+.19*h*grit)+
          (room+.14)*(distant*.68+whump*rumbling*.57);
        value+=.51*swipe*(.47*noise+.38*h+.14*mid);
      }else{
        const cloud=tail*(.34+body)*(1+.59*drift+.41*grit*sin(spin*.12));
        value=.73*tick+.32*crack+1.13*lowHit+.093*tone+rocks*(debris?1.34:.39);
        value+=(room+.12)*(.53*distant+.27*report)+
            (blast?1:.53)*rumbling*(.83*bodyNoise+.34*mid+.37*bottom);
        if(debris)value*=.49+.58*abs(sin(spin*.027)+.31*drift);
        value+=cloud*(1.43*bass+1.18*bottom+.44*chestNoise+.27*mid+.12*h*grit);
      }
      const rebound=wall.tick(.68*echoes[(at-delay1)&8191]-.57*echoes[(at-delay2)&8191]+
        .31*echoes[(at-3567)&8191]-.22*echoes[(at-5791)&8191]);
      echoes[at]=value+rebound*(.13+.39*room);
      at=(at+1)&8191;
      snap*=popLife;hit*=thudLife;tail*=energyLife;slap*=gritLife;roll*=.9991;
      bend*=.993;age+=dt;rumbling*=driftLife;swipe*=gritLife;pile*=.9971;
      return loss*pressure*dull.tick(value+rebound*(.093+.63*room))
    }
  }
  ForgeSources.register({
    id:"impact",name:"Удары",icon:"bang",color:"#f59b83",items,fields,
    search:"удары попадания разрушения воздействия взрывы выстрелы",
    axes:(l,i)=>i.kind==="rush"?["Сила","Положение"]:["Сила","Яркость"],
    main:["power","body","size"],paths:["strike","pair","pulse","swing","drop","held"],
    labels:{size:["Масштаб","Мелкий","Огромный","Чем больше масштаб, тем глубже и ниже основная часть удара."],
      roughness:["Разрушение","Чисто","Грубо","Усиление неровностей, шума и мелких осколков."]},
    hint:l=>ForgeSources.preset(l).kind==="rush"?"Движение слева направо создаёт пролёт. Настрой расстояние и скорость.":
      "Начни сверху для мгновенного удара. Чтобы повторить его, опусти указатель вниз и резко подними. Пример двух ударов — «Дважды».",
    transient:(l,i)=>i.kind!=="rush"||i.key==="ricochet",build
  });
})();
