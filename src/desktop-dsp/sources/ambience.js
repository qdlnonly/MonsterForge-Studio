// Acoustic beds, moving near-field events and diffuse space. No audio files.
// Controls use separate noise, timbre and scheduling streams. The two short
// reflection lines have a fixed footprint for the life of a stream.
(()=>{
  "use strict";
  const {clamp,TAU,Mode,Filter}=ForgeSources.util;
  const {min,sin,round,exp}=Math;
  const families={
    room:["Помещение","roomtone"],wild:["Природа","wilds"],
    shore:["Вода","lagoon"],city:["Город","district"],
    plant:["Индустрия","factory"],world:["Иной мир","planet"]
  };
  // Low and middle registers of the space, characteristic foreground event,
  // then the editable mix. Keep the loop switch in the hands of the author.
  const rows=[
    ["woods","Утренний лес","wild",95,1520,"bird",6,71,68,31,76,15,62,47,63,38,51],
    ["vault","Подземелье","room",54,366,"drip",5.5,83,74,46,39,44,32,28,69,87,76],
    ["city","Город за окном","city",77,732,"traffic",6,79,69,38,69,37,77,64,74,32,41],
    ["reef","Под водой","shore",51,321,"bubble",5.7,87,72,29,53,52,68,64,79,64,82],
    ["yard","Заводской двор","plant",62,486,"iron",5.3,67,68,56,52,59,57,51,61,41,57],
    ["orbit","Орбитальная станция","world",69,622,"pulse",6,74,69,19,33,66,34,41,48,57,67],
    ["attic","Старый чердак","room",88,839,"creak",5,47,73,55,43,26,54,39,84,38,65],
    ["room","Пустая комната","room",101,494,"tick",4,32,71,26,47,28,24,51,43,36,22],
    ["cavern","Каменный свод","room",47,317,"rock",6,94,77,65,56,38,39,41,86,92,65],
    ["night","Летняя ночь","wild",121,2136,"cricket",5.7,61,66,34,47,16,75,78,73,26,51],
    ["marsh","Туманное болото","wild",87,820,"frog",6,71,71,48,62,25,62,63,71,41,61],
    ["alpine","Горный перевал","wild",144,912,"gale",6,92,76,59,91,16,19,27,64,51,93],
    ["surf","Пустынный берег","shore",98,1660,"wash",6,74,72,36,73,24,68,46,76,27,87],
    ["dock","Причал","shore",83,831,"bell",5.8,62,71,48,62,31,69,37,84,52,72],
    ["well","Глубокий колодец","shore",126,689,"drip",5.5,43,75,23,27,33,37,58,87,97,46],
    ["metro","Метро вдали","city",82,422,"train",6,68,74,63,41,71,52,28,79,73,78],
    ["alley","Двор после дождя","city",112,1164,"drip",5.5,52,69,28,62,24,66,69,76,63,65],
    ["road","Ночная трасса","city",88,1358,"traffic",6,61,69,52,78,38,89,82,91,19,81],
    ["vent","Вентиляционная шахта","plant",91,689,"fan",4.8,48,71,45,77,43,31,39,49,47,44],
    ["hold","Трюм корабля","plant",49,343,"creak",6,89,78,51,38,63,51,44,83,81,73],
    ["server","Серверная","plant",122,1876,"relay",4.5,36,68,58,68,36,73,72,62,34,32],
    ["void","Глубокий космос","world",44,184,"whale",6,92,73,33,28,81,43,23,79,89,76],
    ["moon","Лунная пустошь","world",63,934,"dust",6,84,74,61,71,37,56,53,88,78,91],
    ["alien","Чужие джунгли","world",116,1381,"alien",5.6,61,70,37,57,41,78,81,72,57,72]
  ];
  const items=rows.map(([key,title,kind,hz,mid,event,duration,size,power,roughness,airbed,rumble,detail,activity,near,space,drift],i)=>({
    id:"amb-"+key,key,title,kind,hz,mid,event,duration,size,power,roughness,
    tag:families[kind][0]+" · "+String(duration).replace(".",",")+" с",icon:families[kind][1],
    trim:({woods:1.26,vault:1.32,room:1.23,cavern:1.2,night:1.36,marsh:1.23,alpine:1.16,attic:1.22,well:1.14,metro:.67,surf:.79,road:.79,void:.84})[key],
    seed:11643+i*927,params:{airbed,rumble,detail,activity,near,space,drift},motion:"held"
  }));
  function build(q){
    const {item,s,sr,dt,grit,size}=q;
    const {event,kind}=item;
    const wild=kind==="wild",city=kind==="city",water=kind==="shore",plant=kind==="plant",cosmos=kind==="world";
    const reef=event==="bubble",shore=event==="wash"||event==="bell",traffic=event==="traffic";
    const drone=plant||cosmos||event==="train"||event==="tick";
    const air=s.airbed*.01,rumble=s.rumble*.01,detail=s.detail*.01,activity=s.activity*.01;
    const near=s.near*.01,space=s.space*.01,drift=s.drift*.01;
    const base=item.hz*2**((.56-size)*1.13),mid=item.mid;
    const origin=q.color()*TAU,slow=.47+.61*q.color(),lap=.93+q.color();
    const low=new Filter(base,sr),hiss=new Filter(3800,sr),band=new Filter(680,sr);
    const midtone=new Mode(mid,.023+.057*space,sr),wind=new Mode(base*2.15,.12+.46*size,sr);
    const dull=new Filter(2400,sr),echo=new Filter(1830,sr);
    const tap1=new Float32Array(round(sr*(.0181+.052*size)));
    const tap2=new Float32Array(round(sr*(.0273+.078*size)));
    const buzz=event==="cricket"||event==="frog"||event==="alien";
    const short=event==="drip"||reef||event==="tick"||event==="iron"||event==="relay"||event==="rock";
    const lift=event==="train"||event==="whale"||event==="gale";
    const moving=traffic||lift;
    const airCut=wild||kind==="room"||event==="dust"?.42:city?.64:1;
    const edge=event==="bell"||event==="iron"||event==="rock";
    const twig=event==="creak"||event==="relay"||event==="dust"||event==="rock";
    const burst=new Mode(mid,.11,sr),ring=new Mode(mid*1.73,edge?1.13:.14,sr);
    const life=exp(-dt/(.003+grit*.022));
    let i=0,j=0,phase=origin,ph2=0,ph3=0,call=0,per=0,extra=0,phaseTick=0;
    let windiness=0,humidity=0,swell=0,shade=0,droneAmp=0,rough=0,texture=0;
    let age=0,next=.073+.13*q.events(),length=0,aim=1,rand=0;
    let vol=0,sweep=0,speed=0,level=0,surge=0,floor=0;
    let whine=0,broken=0,coarse=0,tempo=0,click=0,scatter=0,swash=0;
    function trigger(){
      age=0;
      rand=q.events();
      const p=q.events();
      length=(lift?2.45:traffic?1.29:reef?.099:short?.21:event==="bell"?1.32:buzz?.48:.35)*(.61+1.23*p);
      if(event==="creak"||event==="dust")length*=1.35;
      const gap=(.084+(1.01-activity)**2*2.46)*(.43+1.44*q.events());
      next=gap+(short?.14:traffic?.51:1)*length;
      aim=(.56+.83*rand)*(.8+.34*q.events());
      speed=(.64+.81*p)*(.39+.61*near);
      tempo=8+22*rand;
      broken=1+round(p*3);
      if(short||event==="bell"){
        const a=edge?.33:event==="drip"?.13:.21;
        burst.real+=a*speed;
        ring.real+=(edge?.24:.053)*speed;
        click=(event==="drip"||reef?.18:event==="rock"?.82:.61)*speed;
      }
    }
    function control(){
      const t=q.t;
      const slowwave=sin(t*slow+origin);
      const current=sin(t*lap-.53+.21*slowwave);
      const k=(q.events()-.5);
      humidity+=.009*(k-humidity);
      windiness+=.0026*(k-windiness);
      const w=slowwave*.18+current*.16+6*humidity+8*windiness;
      const push=clamp(.48+.61*drift*w+.14*(q.p-.5));
      const distance=clamp(.43*q.x+.57*near);
      if(age>=next)trigger();
      const u=length?clamp(age/length):1;
      const curve=sin(Math.PI*u);
      const tail=exp(-u*5.7);
      const wobble=sin(t*tempo);
      const full=(.45+.73*q.p);
      const contact=(.17+.91*activity)*(.29+.94*distance);
      const v=q.pitch*2**((.52-size)*.66);
      let cf=mid*v*aim;
      let e=curve*curve;
      texture=push;
      swell=shore?.14+.86*(.5+.5*current)**1.37:reef?.53+.34*slowwave:city?.42+.52*push:.29+.8*push;
      surge=0;scatter=0;
      // Calls and events have local envelopes, independent of the bed.
      switch(event){
        case "bird":{
          const j=u*broken, syllable=j-(j|0);
          cf*=1.43+.51*sin((3.21+rand)*syllable)+.17*wobble+.046*grit*sin(189*t);
          e*=.192*sin(Math.PI*syllable)**2;break
        }
        case "cricket":
          cf*=1.94+.08*wobble+.018*k;
          e*=.103*(.57+.43*sin(t*TAU*(17+17*rand)))**3;break;
        case "frog":
          cf*=.34+.05*wobble+.025*sin(167*t);
          e*=.28*(.6+.4*sin(t*TAU*(23+11*rand)));break;
        case "alien":
          cf*=.81+.31*sin(u*8.6)+.13*sin(t*66);
          e*=.11*(.68+.32*sin(136*t));break;
        case "drip":case "bubble":
          cf*=(reef?1.8:1.11)+(.33+.69*rand)*(1-exp(-u*21));
          e=(reef?.24:.21)*tail*tail*min(1,u*54);break;
        case "creak":
          cf*=.31+.096*sin(3.53*u)+.03*wobble;
          scatter=e*(.41+.51*grit);
          e*=.236*(.58+.42*sin(t*TAU*tempo))**2;break;
        case "traffic":case "train":
          cf*=.17-.065*u+.011*humidity;
          surge=e*(event==="train"?1.3:1.02);
          e*=event==="train"?.14:.062;break;
        case "pulse":
          cf*=.48+.11*current+.17*curve;
          e*=.196*(.62+.38*sin(12*t));break;
        case "whale":
          cf*=.58+.33*curve+.041*sin(13*t);
          e*=.303;break;
        case "fan":
          cf*=.39+.024*current;
          e*=.067*(.55+.45*sin(t*69));break;
        case "gale":
          cf*=.37+.074*slowwave+.037*push;
          surge=e;e*=.12;break;
        case "wash":
          surge=e;e=0;scatter=swell*.63;break;
        default:
          if(twig)scatter=e*(.51+.61*grit);
          e=0;
      }
      const fast=sin(28*t+origin)*(.0017+.007*grit);
      const rate=TAU*base*q.pitch*dt*(1+.047*drift*w+fast);
      per=rate;extra=rate*(cosmos?1.518+.11*slowwave:plant?2.007:1.012);
      phaseTick=rate*(plant?3.46:cosmos?2.718:1.99);
      sweep=TAU*min(.42*sr,cf)*dt;
      vol=e*speed;
      level=contact*full*detail;
      droneAmp=rumble*full*(.83+.24*current*drift);
      shade=air*(.56+.78*distance)*full;
      swash=water||event==="gale"?.25+.89*swell:city?.43+.82*swell:.48+.56*push;
      rough=(.16+.84*grit)*(.34+.68*push);
      whine=(.012+.036*grit)*(wild?.47:1)*(.34+.84*space);
      floor=(.18+.8*rumble)*full;
      coarse=clamp((.36+.77*drift)*(.19+.76*distance)*(.4+.7*push));
      band.tune(mid*(.57+.83*distance)*v);
      low.tune(base*(.9+.43*push)*q.pitch);
      hiss.tune(mid*(1.7+1.6*push)*v);
      wind.tune(base*(1.64+.69*push)*q.pitch);
      midtone.tune(mid*(.76+.49*push)*v);
      burst.tune(mid*(event==="iron"?1.14:event==="rock"?.52:1)*v*aim);
      ring.tune(mid*(event==="bell"?2.21:1.76)*v*aim);
      dull.tune((reef?880:cosmos?2700:7800)*(.21+.94*distance));
    }
    return ()=>{
      if(q.control)control();
      age+=dt;
      phase+=per;ph2+=extra;ph3+=phaseTick;call+=sweep;
      const n=q.noise(),n2=q.noise();
      const l=low.tick(n),m=band.tick(n2),h=hiss.tick(n),top=h-m;
      const tone=sin(phase),other=sin(ph2);
      const room=wind.tick(n*.0045);
      const glass=midtone.tick(n2*.006);
      const broad=.97*l+.29*m+.19*airCut*h;
      const bass=drone?.18*tone+.086*other+.035*sin(ph3):.065*tone+.041*other;
      let bed=floor*(l*.88+room*.76)+droneAmp*bass;
      bed+=shade*(swash*(.58*broad+whine*glass+.078*top*rough*airCut)+coarse*.039*n2*airCut);
      if(shore)bed+=shade*(.31*h+.81*l+.069*n)*swell*swell;
      if(plant)bed+=.13*droneAmp*(.33+.67*rough)*(sin(ph3)+other*.5)*(.53+.33*tone);
      if(cosmos)bed+=droneAmp*(sin(ph3+.7*other)*.061+.33*room);
      if(buzz)bed+=sin(ph3*11.31)*(.004+.016*texture)*detail*(.48+.48*other);
      if(q.random()<(scatter*49+activity*rough*(wild?91:16))*dt){
        click+=q.noise()*(.071+.214*rough)*(twig||shore?1:.47);
        if(twig)burst.real+=.11*click;
      }
      click*=life;
      const contact=burst.tick(.027*click*top)+ring.tick(.013*click*h);
      const f=sin(call);
      const note=vol*(f+(buzz?.33:grit*.19)*sin(call*2.03)+.11*grit*n);
      const nearbed=surge*(.27*m+.047*top+1.1*l+(moving?.42:.51)*room);
      const foreground=level*(contact+note+nearbed+click*(h+.17*n2));
      const a=tap1[i],b=tap2[j];
      const dry=dull.tick(bed+foreground);
      const fb=.12+.48*space;
      tap1[i]=dry+.69*fb*(a+b);
      tap2[j]=dry+.69*fb*(b-a);
      if(++i===tap1.length)i=0;
      if(++j===tap2.length)j=0;
      return (dry+.39*space*echo.tick(a+b))*(.29+1.03*q.p);
    }
  }
  ForgeSources.register({
    id:"ambience",name:"Атмосферы",icon:"planet",color:"#80c9a0",items,
    axes:["Интенсивность","Близость"],main:["power","near","detail"],
    paths:["held","waves","push","drop","drag","swing"],
    fields:{
      airbed:["Воздух","Тише","Гуще","Уровень фонового ветра, шума улицы или помещения."],
      rumble:["Гул","Легко","Бас","Низкие вибрации и постоянные источники на дальнем плане."],
      detail:["Детали","Тихо","Выделить","Выдвигает отдельные события вперёд. Ноль оставляет основной фон."],
      activity:["Частота событий","Редко","Часто","Как часто слышны капли, машины, треск или голоса природы."],
      near:["Близость","Далеко","Рядом","Отодвинь источник, чтобы смягчить верхние частоты."],
      space:["Отражения","Сухо","Объёмно","Два рассеянных отражения зависят от размера пространства."],
      drift:["Изменчивость","Спокойно","Бурно","Сила медленных порывов, колебаний и движения среды."]
    },
    labels:{
      size:["Пространство","Камерное","Огромное","Меняет низкие резонансы и задержку ранних отражений."],
      power:["Уровень фона","Тише","Громче","Общая интенсивность среды и событий."],
      roughness:["Зернистость","Гладко","Фактурно","Колебания, треск и резкий верхний шум."]
    },
    description:"Сначала подбери «Воздух» и «Гул», затем добавь «Детали». Для непрерывного фона включи бесшовность всего звука. Отдельные слои сами не повторяются.",
    build
  });
})();
