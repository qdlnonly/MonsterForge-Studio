// Short user-interface feedback: elastic displacement, key contacts, a
// filtered chip oscillator and glass. Each event has its own internal decay.
(()=>{
  "use strict";
  const {TAU,clamp,Filter,Mode}=ForgeSources.util;
  const {exp,min,max,abs,sin,round,sqrt}=Math;
  const kinds={button:"Кнопка",pop:"Пузырёк",notify:"Сигнал",swipe:"Переход",pixel:"Цифровой",glassui:"Стекло"};
  const rows=[
    ["click","Щелчок","button","soft",1184,.10,34,73,18,16,76,19,32,14,32,48,"strike"],
    ["ok","Подтвердить","notify","pure",726,.38,41,69,7,67,13,51,55,9,47,38,"strike"],
    ["cancel","Отмена","notify","soft",412,.34,54,71,22,32,25,48,57,12,51,44,"strike"],
    ["pop","Всплытие","pop","pure",493,.21,51,67,9,89,13,38,77,7,27,83,"strike"],
    ["tab","Вкладка","swipe","soft",658,.29,39,74,16,72,37,44,69,53,18,61,"swing"],
    ["award","Награда","glassui","pure",1136,.96,31,66,8,56,17,89,68,16,67,38,"strike"],
    ["hover","Наведение","button","pure",1531,.07,21,59,12,52,61,17,45,11,26,32,"strike"],
    ["press","Нажатие","button","soft",516,.14,63,76,37,42,79,32,71,31,43,59,"strike"],
    ["release","Отпускание","button","soft",1045,.13,43,61,31,61,63,25,61,29,71,53,"strike"],
    ["switch","Тумблер","button","bright",726,.22,57,71,47,38,87,41,51,29,74,57,"pair"],
    ["toggle","Выключатель","button","soft",521,.17,69,74,53,21,91,36,64,26,62,81,"strike"],
    ["message","Сообщение","pop","pure",731,.36,42,67,6,78,11,56,69,8,59,81,"pair"],
    ["close","Закрыть","pop","soft",311,.24,57,71,14,8,21,41,76,14,33,78,"strike"],
    ["drop","Перетащить","pop","pure",444,.32,48,72,16,22,34,63,67,21,41,86,"strike"],
    ["error","Ошибка","notify","bright",229,.42,54,66,35,34,27,53,57,26,61,37,"pair"],
    ["warning","Предупреждение","notify","soft",596,.64,44,63,17,52,19,58,66,9,68,53,"pair"],
    ["inbox","Оповещение","glassui","pure",858,.79,45,73,7,53,23,84,59,8,47,28,"strike"],
    ["tick","Отметка","glassui","soft",1673,.27,28,69,13,47,42,46,54,21,52,21,"strike"],
    ["open","Открыть панель","swipe","pure",442,.49,57,73,17,85,16,51,85,58,37,69,"swing"],
    ["back","Назад","swipe","soft",466,.37,61,69,22,13,26,52,66,62,29,61,"swing"],
    ["scroll","Прокрутка","swipe","soft",1178,.53,31,69,42,54,59,28,43,38,76,34,"pulse"],
    ["pixel","Пиксель","pixel","square",687,.18,42,61,47,63,28,29,42,13,42,61,"strike"],
    ["bonus","Бонус","pixel","bright",837,.43,35,64,31,89,21,58,77,23,56,67,"push"],
    ["deny","Запрещено","pixel","square",283,.31,61,66,63,22,33,67,43,24,71,51,"pair"]
  ];
  const items=rows.map(([key,title,kind,waveform,hz,duration,size,power,roughness,glide,click,ring,width,hiss,rebound,spring,motion],i)=>({
    id:"ui-"+key,key,title,kind,hz,tag:kinds[kind]+" · "+round(duration*1000)+" мс",icon:kind,
    trim:kind==="pixel"?1.55:kind==="swipe"?1.04:1.23,
    seed:918+101*i,duration,size,power,roughness,motion,params:{waveform,glide,click,ring,width,hiss,rebound,spring}
  }));
  function build(q){
    const {item,s,sr,dt,grit,size}=q,key=item.key,kind=item.kind;
    const touch=kind==="button",pop=kind==="pop",glass=kind==="glassui";
    const swipe=kind==="swipe",digital=kind==="pixel",scroll=key==="scroll";
    const glide=(s.glide-50)*.02,click=s.click*.01,ring=s.ring*.01,width=s.width*.01;
    const hiss=s.hiss*.01,bounce=s.rebound*.01,spring=s.spring*.01;
    const base=item.hz*2**((.5-size)*1.57);
    const tapLife=exp(-dt/((.0007+.0031*size)*(.36+1.11*width)));
    const noiseLife=exp(-dt/(.003+.036*width));
    const duration=q.layer.duration;
    const span=(.34+1.01*width)*min(touch?.13:glass?.94:.54,duration);
    const fall=exp(-dt*5.7/((.27+1.18*ring)*span));
    const response=1-exp(-dt/(touch?.00044:swipe?.009:.0023+.005*spring));
    const metal=new Mode(base*1.61,.011+.38*ring,sr);
    const shell=new Mode(base*.53,.009+.067*ring,sr);
    const top=new Filter(4900,sr),warm=new Filter(710,sr),smoothTone=new Filter(4600,sr);
    const dtone=.94+.12*q.color();
    let phase=0,tone=0,harmonic=0,age=10,arm=true,first=true,after=0;
    let force=0,drift=0,unit=0,pitch=0,trigger=0,shock=0,energy=0;
    let samples=0,hold=0,clock=0,vol=0,tilt=0,brush=0,near=0;
    function fire(strength){
      age=0;arm=false;first=false;
      force=strength*(.41+.66*q.p);
      energy=force;shock=force;trigger=force;brush=force;
      after=(.012+.052*bounce)*(.68+.74*size);
      metal.real+=.37*force*click;
      shell.real+=.45*force;
    }
    function control(){
      if(q.yTarget<.25)arm=true;
      if(first&&(q.yTarget>.13||q.index===1&&q.yTarget>.03)||arm&&q.yTarget>.52&&age>.043)fire(1);
      const n=q.events()-.5;
      drift+=.18*(n-drift);
      const t=age/span;
      const travel=1-exp(-t*(2.5+5*spring));
      const square=s.waveform==="square";
      near=clamp(1-abs(q.x-.5)*1.82);
      const shift=swipe?q.x-.5:(travel-.45)*(pop?1.67:touch?.37:.89);
      const wobble=sin(t*(8+13*spring))*exp(-t*5);
      const scale=glide*shift+spring*wobble*(pop?.4:.071)+.24*(q.x-.43)+.13*(q.p-.64);
      const delta=digital?round(scale*13)/13:scale;
      pitch=clamp(base*q.pitch*2**(delta+drift*grit*.17),48,6600);
      unit=TAU*pitch*dt;
      tilt=clamp((sr*.454-pitch*3.13)/(sr*.061));
      top.tune((1100+5370*q.x+2140*click)*sqrt(q.pitch));
      warm.tune((240+891*(1-size)+360*near)*sqrt(q.pitch));
      metal.tune(pitch*1.61*dtone);shell.tune(pitch*.53);
      smoothTone.tune((square?1520:2140)+pitch*2.9);
      vol=.29+.88*q.p;
      if(age>=after){
        after=Infinity;trigger+=bounce*.71*force;
        shell.real-=bounce*.39*force;
        metal.real+=bounce*.23*force;
        energy+=bounce*.14*force;
      }
    }
    return ()=>{
      if(q.control)control();
      age+=dt;
      const n=q.noise(),high=top.tick(n),low=warm.tick(high);
      const edge=high-.67*low;
      const x=sin(phase);
      phase+=unit;
      harmonic+=unit*(2.51+.14*grit);
      const overtone=sin(harmonic)*tilt;
      const fm=sin(phase+grit*.57*overtone);
      let osc=x;
      if(s.waveform==="soft")osc=.79*fm+.14*sin(2*phase)*tilt+.14*overtone;
      if(s.waveform==="bright")osc=.73*fm+.24*overtone+.16*sin(3*phase)*tilt;
      if(s.waveform==="square")osc=x/sqrt(.069+x*x);
      tone+=response*(energy-tone);
      const casing=shell.tick(.057*trigger*high);
      const clink=metal.tick(.021*trigger*edge);
      const short=click*trigger*(edge*.74+n*.29)+.24*casing;
      let dry=0;
      if(touch){
        dry=short+.25*clink+.17*tone*osc+.56*shock*low;
      }else if(glass){
        dry=short*.51+.22*tone*(osc+.27*overtone)+.34*clink+.071*tone*sin(.51*phase);
      }else if(pop){
        dry=.49*tone*osc+.39*short+.27*casing+.14*clink;
      }else if(swipe){
        const position=clamp(near*(.53+.47*q.p));
        clock+=dt*(8+22*bounce)*vol;
        if(clock>=1){clock--;if(scroll){trigger=.78*vol;shell.real+=.22*vol}}
        dry=(.15*osc+.06*overtone)*position*position*vol*(.37+.73*ring)+
          .49*short+.083*clink+position*hiss*(.37*low+.24*edge);
      }else if(digital){
        if(--samples<=0){
          samples=1+round(grit*(1+5*width));
          hold=round((.24*osc+.078*overtone+.047*n*hiss)*(24-18*grit))/(24-18*grit)
        }
        dry=tone*hold+.42*short+.18*clink;
      }else{
        dry=.331*tone*osc+.46*short+.19*clink+.067*overtone*tone;
      }
      dry+=brush*hiss*(.21*high+.16*low+.37*n*grit);
      energy*=fall;shock*=noiseLife;trigger*=tapLife;brush*=noiseLife;
      return smoothTone.tick(dry);
    }
  }
  ForgeSources.register({
    id:"interface",name:"Интерфейс",icon:"button",color:"#eea9cd",items,
    options:{waveform:{pure:"Чистый",soft:"Мягкий",bright:"Яркий",square:"Прямоугольный"}},
    optionLabels:{waveform:"Тон"},
    fields:{
      glide:["Изгиб","Вниз","Вверх","Направление движения высоты. Середина оставляет высоту почти на месте."],
      click:["Щелчок","Мягко","Чётко","Сила короткого нажатия в начале."],
      ring:["Звон","Глухо","Звонко","Затухание тона и стеклянных резонансов."],
      width:["Ширина","Коротко","Протяжно","Продолжительность импульса внутри слоя."],
      hiss:["Шум","Чисто","Шумно","Добавляет фактуру поверхности или шелест перехода."],
      rebound:["Отдача","Мало","Больше","Время и сила повторного контакта кнопки."],
      spring:["Пружина","Спокойно","Упруго","Усиливает отскок и меняет движение частоты после нажатия."]
    },
    axes:["Нажим","Высота"],main:["power","glide","ring"],
    paths:["strike","pair","swing","push","pulse","drop"],
    labels:{size:["Масштаб","Мелкий","Крупный","Чем меньше кнопка, тем выше основной тон."],
      roughness:["Фактура","Гладко","Зернисто","Эффект поверхности и цифрового дробления."]},
    description:"Выбери тон. Поставь «Изгиб» около середины для ровного щелчка, левее для спада и правее для подъёма. Длину можно ввести по числу рядом с регулятором.",
    transient:(l,i)=>i.kind!=="swipe",build
  });
})();
