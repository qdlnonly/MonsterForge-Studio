// Fire, air, rain, water, thunder and electric arcs. Short events and the
// underlying continuous stream are correlated but use different random seeds.
(()=>{
  "use strict";
  const {min,max,round,exp,abs,sin,sqrt,log}=Math;
  const {TAU,clamp,Filter,Mode}=ForgeSources.util;
  const profiles={
    fire:["Огонь","Жар","Тяга","Искры","Пламя","Угли","Гул"],
    wind:["Ветер","Сила ветра","Свист","Порывы","Вихри","Листва","Ущелье"],
    rain:["Дождь","Напор","Капли","Частота капель","Пелена","Поверхность","Лужи"],
    water:["Вода","Поток","Глубина","Пузырьки","Течение","Всплески","Глубина"],
    arc:["Электричество","Напряжение","Частота","Разряды","Поле","Искрение","Катушка"],
    storm:["Гроза","Мощность","Расстояние","Раскаты","Грохот","Треск","Расстояние"]
  };
  const hints={
    fire:["Частота лопающихся угольков.","Плавный шум пламени и его движение.","Выраженность коротких вспышек и треска углей.","Доля низкого рокота у основания пламени."],
    wind:["Как быстро меняется сила ветра.","Меняет густоту широкого потока.","Шорох и отдельные шелестящие порывы.","Выделяет низкий гул и свист воздушных полостей."],
    rain:["Плотность отдельных капель.","Добавляет шум дождя вдали.","От тихих мокрых ударов до звонких капель по крыше.","Звон воздушных пузырьков на воде."],
    water:["Задаёт частоту пузырьков разного размера.","Доля непрерывного потока.","Сила коротких всплесков и брызг.","Опускает звон пузырьков, смягчает верхние частоты."],
    arc:["Как часто воздух пробивает разряд.","Добавляет гудение электрического поля.","Повышает громкость разрядов и их послезвучия.","Меняет резонанс контактов и тон катушки."],
    storm:["Число отражений после удара.","Добавляет низкий раскат, следующий за вспышкой.","Выраженность первого резкого удара и отдельных трещин.","Приглушает верх и размывает передний фронт грома."]
  };
  function fields(l,item){
    const t=profiles[item.kind],h=hints[item.kind];
    return {
      density:[t[3],"Реже","Чаще",h[0]],
      stream:[t[4],"Меньше","Больше",h[1]],
      detail:[t[5],"Тише","Сильнее",h[2]],
      depth:[t[6],"Меньше","Больше",h[3]],
      brightness:["Яркость","Глухо","Светло","Делает звук более открытым или смягчает высокие частоты."],
      variation:["Изменчивость","Ровнее","Живее","Случайные волны интенсивности. Один и тот же вариант воспроизводится одинаково."]
    }
  }
  // clip, model, event scale, seconds, dimensions and model parameters
  const rows=[
    ["fire","Костёр","fire",14,4.7,51,78,59,48,59,79,49,61,73,"waves"],
    ["rain","Ливень","rain",420,4.3,36,74,45,79,75,47,51,72,41,"held"],
    ["gale","Порывы ветра","wind",1.3,4.9,62,81,35,62,79,24,61,56,84,"waves"],
    ["brook","Лесной ручей","water",160,4.1,38,77,32,63,59,67,48,68,61,"waves"],
    ["lightning","Удар молнии","storm",27,3.8,72,87,68,75,73,91,36,79,71,"strike"],
    ["spark","Искры проводки","arc",32,1.56,27,73,78,47,31,86,59,86,91,"pulse"],
    ["torch","Факел","fire",29,2.4,28,69,32,39,68,49,29,60,78,"drag"],
    ["bonfire","Горящий лес","fire",44,4.9,84,86,78,72,89,87,92,42,82,"waves"],
    ["gas","Газовая горелка","fire",6,2.7,23,72,24,16,92,11,45,82,28,"push"],
    ["leaves","Ветер в листве","wind",2.4,3.78,34,72,59,79,47,96,7,82,81,"waves"],
    ["canyon","Поёт ущелье","wind",.67,4.8,68,74,16,52,48,6,93,33,61,"push"],
    ["blizzard","Метель","wind",1.81,4.27,43,83,58,66,87,38,77,78,68,"drag"],
    ["drizzle","Морось","rain",182,3.55,17,68,27,38,33,43,48,71,49,"waves"],
    ["roof","Дождь по крыше","rain",137,3.9,44,74,67,62,47,89,17,61,54,"held"],
    ["tent","Дождь по палатке","rain",159,3.74,63,72,54,51,49,74,19,45,62,"held"],
    ["drop","Капля","water",1,.77,47,72,18,16,8,79,56,74,24,"strike"],
    ["bubbles","Под водой","water",21,3.34,64,76,21,38,15,37,93,27,52,"push"],
    ["wave","Прибой","water",147,5.1,88,84,72,47,90,81,37,50,53,"swing"],
    ["splash","Всплеск","water",280,1.31,55,81,71,81,46,87,48,83,69,"strike"],
    ["falls","Водопад","water",490,4.63,81,81,41,88,93,78,81,71,37,"held"],
    ["distant","Далёкий гром","storm",11,5.7,89,81,49,53,85,27,86,24,55,"drop"],
    ["hum","Трансформатор","arc",4,3.25,79,68,17,12,93,12,74,33,27,"held"],
    ["plasma","Плазменная дуга","arc",103,2.94,40,78,63,89,77,54,83,61,54,"swing"],
    ["short","Замыкание","arc",203,.62,32,79,84,77,25,97,46,81,63,"strike"]
  ];
  const items=rows.map(([key,title,kind,rate,duration,size,power,roughness,density,stream,detail,depth,brightness,variation,motion],i)=>({
    id:"env-"+key,title,kind,rate,tag:profiles[kind][0]+" · "+ForgeSources.paths[motion][0],icon:kind,
    trim:({rain:.56,roof:.86,tent:1.22,fire:1.19,bonfire:.86,torch:1.26,gas:1.08,canyon:1.13,leaves:.96,drizzle:1.09,bubbles:1.64,brook:.93,drop:1.29,splash:1.18,falls:.65,wave:.81,distant:1.41,short:1.62,plasma:.84})[key],
    seed:9185+211*i,duration,size,power,roughness,motion,params:{density,stream,detail,depth,brightness,variation}
  }));
  function build(q){
    const {item,s,sr,dt,grit,size,power}=q,kind=item.kind;
    const fire=kind==="fire",rain=kind==="rain",water=kind==="water";
    const wind=kind==="wind",bolt=kind==="arc",storm=kind==="storm";
    const drop=item.id==="env-drop",splash=item.id==="env-splash",wave=item.id==="env-wave";
    const roof=item.id==="env-roof",tent=item.id==="env-tent",gas=item.id==="env-gas";
    const short=item.id==="env-short",mains=item.id==="env-hum";
    const bubbles=item.id==="env-bubbles",falls=item.id==="env-falls";
    const density=s.density*.01,stream=s.stream*.01,detail=s.detail*.01,depth=s.depth*.01;
    const variation=s.variation*.01,bright=s.brightness*.01;
    const radius=2**((.5-size)*2.1),span=2**((.5-size)*.9),densityScale=.08+2.25*density*density;
    const freq=item.rate*densityScale,weight=clamp(sqrt(37/max(freq,1)),.25,1.3);
    const air=new Filter(3100,sr),hiss=new Filter(7900,sr),low=new Filter(175,sr);
    const lower=new Filter(74,sr),hull=new Filter(320,sr),roar=new Filter(820,sr);
    const sparks=new Mode(1300,.014,sr),cavity=new Mode(270,.085,sr),bass=new Mode(86,.14,sr);
    const flute=new Mode(500,.107,sr),rumble=new Mode(120,.61,sr);
    const spread=.8+.36*q.color();
    const drizzle=new Filter(1480*span,sr),soft=new Filter(720*span,sr);
    const whine=new Mode(318,.282,sr),tin=new Mode(792,.029,sr);
    const ripple=new Mode(950,.048,sr),whorl=new Mode(442,.14,sr);
    let roarTone=0,clatter=0;
    const length=rain||water?16:0;
    const drops=Array.from({length},()=>({m:new Mode(700,.012,sr),x:0,hz:0,glide:0}));
    // For a large stream use the same bounded pool as a few isolated drops.
    // Severe storms and waterfalls never increase the amount of storage.
    let at=0,grain=0,flash=0,spit=0,foam=0,accent=0,press=0,thump=0;
    let whistling=0,flow=0,blow=0,gust=0,gustAim=0,flicker=0,roil=0,wash=0;
    let blast=0,crackle=0,angle=0,tilt=1,advance=0,flame=1;
    let motion=0,noiseRate=0,opening=0,impact=0,bloom=0,echo=0,pulses=0;
    let next=1+q.events()*sr*.73/max(.1,freq),stutter=0,cutoff=1,lastPressure=0,drag=0;
    let ticks=0,tail=0,watermark=0,startTime=-1,ready=true;
    const chipLife=exp(-dt/(.001+.0018*size));
    const scatterLife=exp(-dt/(.006+.012*size+.009*grit));
    const mistLife=exp(-dt/(.018+.046*size));
    const huffLife=exp(-dt/(.096+.44*size));
    const leaveLife=exp(-dt/(.025+.075*grit));
    const stormLife=exp(-dt/(.31+size*.87+depth*.51));
    function launch(){
      startTime=q.t;ready=false;next=0;
      if(storm){
        blast=1;echo=.16;impact=1;watermark=1;tail=1;thump=1;
      }else if(drop||splash){
        foam=1;impact=1;tail=1;watermark=1;
      }else if(short){
        impact=1;flash=1;tail=1;press=1;
      }
    }
    function droplet(a,first){
      const voice=drops[at++%length];
      const rnd=q.color();
      const depthFactor=water?1.12-.57*depth-.29*q.x:.74+.42*depth;
      const base=drop?(first?1130:1920):splash?820:bubbles?750:wave||falls?1120:roof?1040:tent?726:rain?1340:742;
      const hz=base*radius*q.pitch*depthFactor*(.52+2.25*rnd*rnd);
      voice.hz=clamp(hz,91,7900);
      voice.x=1;
      voice.glide=(drop?.81:water?.48:.082)*(1.08+grit*.5)*(.64+.82*q.color());
      const seconds=(drop?.123:rain?roof?.041:tent?.013:.018:bubbles?.087:.064)*(.4+q.color())*(1.22-.61*rnd+.31*size);
      voice.m.decay=exp(-6.9/(sr*seconds));
      voice.m.tune(voice.hz);
      voice.m.real=a*(.41+.56*depth)*(splash?.71+min(2.4,(q.t-startTime)*10):1);
      voice.m.imag=0;
    }
    function update(){
      const n=q.events()-.5;
      flicker+=.19*(n-flicker);
      roil+=.066*(q.color()-.5-roil);
      if(--ticks<=0){
        ticks=(wind?156:53)*(.29+q.events()*1.45)/(density+.43);
        gustAim=q.events()*2-1;
      }
      gust+=(gustAim-gust)*(wind?.002+.008*freq:.009+.016*density);
      const pressure=q.p;
      const change=pressure-lastPressure;
      if(q.index!==1)drag+=.04*(clamp(abs(change)*120)-drag);
      lastPressure=pressure;
      const first=drop||splash||storm||short;
      if(first){
        if(q.yTarget<.22)ready=true;
        if(startTime<0&&(q.yTarget>.16||q.index===1&&q.yTarget>.02)||ready&&q.yTarget>.58&&q.t-startTime>.17)launch()
      }
      const dt0=startTime<0?100:q.t-startTime;
      const slip=sin(TAU*(.28+freq*.41)*q.t);
      flow=clamp(.17+.85*q.p+.16*q.power+.18*q.x+.52*variation*gust,.025,1.38);
      blow=clamp(1+.39*gust*variation+roil*(.51+variation*1.35)+flicker*.44,.2,1.78);
      tilt=q.pitch*radius;
      const d=q.x*.51+depth*.49;
      opening=bright*(.76+.39*q.x);
      cutoff=clamp((.36+opening)*sqrt(q.pitch*span),.14,2.4);
      air.tune((storm?520*(1.13-d):water?2140*(1.15-.78*d):fire?1070+540*q.x:wind?990+1030*q.p:2450)*cutoff);
      hiss.tune((storm?4400*(1.23-d):water?6700*(1.27-d):1200+7110*bright)*sqrt(q.pitch));
      roar.tune((storm?131:fire?448:wind?374:water?553:734)*cutoff*(.68+q.x*.72));
      low.tune((storm?68:wind?139:158)*cutoff);
      lower.tune((storm?40:76)*sqrt(tilt));
      hull.tune((tent?242:roof?1163:water?690:251)*cutoff);
      cavity.tune((tent?330:roof?1300:bolt?550+460*d:storm?127:wind?198+360*d:249)*tilt*(1+.38*flicker*grit));
      bass.tune((storm?37:80+47*q.x)*tilt);
      rumble.tune((storm?57:114)*tilt);
      const whistle=123+310*q.x+108*q.p+41*gust*variation;
      if(wind){
        whine.tune(tilt*whistle*spread*(1.021+.014*roil));
        whorl.tune(tilt*(171+254*q.p+72*gust*variation)*1.214);
      }
      if(water||rain){
        ripple.tune(tilt*(531+322*q.x+98*gust));
        drizzle.tune((tent?894:roof?2280:water?1700:2700)*cutoff);
        soft.tune((water?463:rain?668:510)*cutoff);
      }
      flute.tune((wind?whistle:gas?720:bolt?560+836*q.x:424)*tilt);
      motion=clamp(.52+.57*q.p+.28*q.x+.42*variation*gust+.27*drag,.13,1.55);
      noiseRate=freq*motion;
      if(storm)noiseRate*=exp(-dt0/(.59+1.3*depth));
      if(short)noiseRate*=exp(-dt0/(.052+.11*depth));
      if(splash)noiseRate*=.68*exp(-dt0/(.16+.38*depth));
      if(drop)noiseRate*=(.25+3.4*density)*exp(-dt0/.095);
      if(wave)noiseRate*=.12+q.p*q.p*2.35;
      if(fire)noiseRate*=.58+.58*q.x;
      if(roof||tent)noiseRate*=.68;
      if(bolt){
        const volts=mains?50*(.97+.052*q.x):short?133+171*q.x:108+417*q.x;
        advance=TAU*volts*q.pitch*dt;
        press=(short?clamp(1-dt0/(.073+.18*depth)):1)*clamp(.13+.89*q.p+.31*variation*gust);
      }
      if(wind){
        whistling=(.071+.85*depth*depth)*(.18+.82*q.x)*(.75+.25*slip);
        noiseRate*=6+22*detail;
      }
      if(water||rain){
        for(const v of drops)if(v.x>.0002){
          v.x*=.86;
          v.m.tune(v.hz*(1+v.glide*(1-v.x)))
        }
      }
    }
    function event(){
      const mag=(.26+.94*q.events()**2)*motion;
      const first=startTime>=0&&watermark;
      if(water||rain){
        if(drop&&first){
          droplet(.89*motion*(.87+.22*density),true);spit=.45;watermark=0;
        }else{
          const a=mag*(drop?.39:1)*weight*(.67+.44*grit);
          if(roof||tent){
            tin.tune((roof?910:371)*tilt*(.68+q.color()**1.5*1.52));
            tin.real+=a*(.51+.61*q.color())*(roof?1:.86);
            clatter+=a*.43;
          }
          droplet(a,false);spit=min(1.7,spit+.54*a);flash=a;
          foam=min(1.7,foam+.19*a);
          if(splash&&first){droplet(.86,true);watermark=0}
        }
      }else if(fire){
        const v=mag*weight*(.27+.79*grit)*(.16+.51*q.color()**2);
        spit=min(1,spit+.47*v);flash=v;accent=min(1,accent+v*.49);thump+=v*.52;
        if(!stutter&&q.events()<.13+.47*grit)stutter=round(q.events()*6);
        sparks.tune((514+q.color()**2*4700)*tilt);
        sparks.real+=v*(.19+.45*detail);
      }else if(wind){
        crackle=mag*detail;spit=crackle*.39;accent+=mag*.032;
      }else if(bolt){
        const v=mag*(.36+.84*weight);
        flash=v;spit=.77*v;accent+=v*.29;
        sparks.tune((900+4300*q.color())*tilt);
        sparks.real+=v*.54;
        if(!stutter&&q.events()<.07+.38*grit)stutter=1+round(q.events()*4);
      }else if(storm){
        const v=mag*tail;
        thump+=v*.49;blast+=v*.36;impact+=v*.22;echo+=v*.25;
        if(first)watermark=0;
      }
      const time=stutter?(.0017+.023*q.events()**2):(.18-log(max(.00001,q.events())))/max(.0001,noiseRate);
      if(stutter)stutter--;
      next=max(1,time*sr);
    }
    return ()=>{
      if(q.control)update();
      if(--next<=0&&noiseRate>.0001)event();
      const noise=q.noise(),clear=hiss.tick(noise),mist=air.tick(clear);
      const middle=roar.tick(mist),dark=low.tick(middle),bottom=lower.tick(dark);
      const high=clear-mist,shower=mist-.89*middle,chest=hull.tick(clear);
      let out=0;
      if(fire){
        const flutter=1+.64*grit*flicker+.39*roil+variation*(.18*gust+.17*sin(19*q.t));
        const core=bottom*(1.13+1.81*depth)+.47*dark;
        const oxygen=.22*middle+(.046+.092*q.x)*shower+.018*high;
        const body=bass.tick(.021*bottom+.04*flash*clear);
        flame+=.005*(flow*blow-flame);
        const fireBed=(core+.25*body+oxygen*(gas?4.7:1.04))*(.12+stream)*flame*flutter;
        const pops=flash*(.28*high+.61*clear)+spit*(.39*shower+.21*clear)+.64*sparks.tick(0)+.66*thump*dark;
        const whuff=whorl.tick(.009*dark+.002*middle);
        out=(gas?.47:.91)*fireBed+(.038+.87*detail)*pops+.17*accent*middle+.13*whuff*flow;
        if(gas)out+=flute.tick(.008*mist)*.31;
      }else if(wind){
        const hollow=flute.tick(.013*middle)+.6*cavity.tick(.014*shower)+
            .62*whine.tick(.014*mist)+.44*whorl.tick(.013*middle);
        const howlBed=whistling*(.071*sin(roarTone)+.024*sin(roarTone*1.94+roil));
        roarTone+=TAU*tilt*(213+233*q.x+125*q.p+46*gust*variation+11*flicker)*dt;
        const howl=hollow*whistling*(.46+.92*q.p)+howlBed;
        const leaves=(.17*high+.21*mist)*(.05+.22*grit+crackle+.12*drag)*detail;
        const bed=(1.34*bottom+.71*dark+.34*middle+.13*shower+.054*high*grit)*(.16+stream);
        out=flow*(bed*(.7+.3*blow)+howl+leaves)+.21*spit*clear;
      }else if(rain||water){
        let ring=0;
        for(let i=0;i<length;i++)ring+=drops[i].m.tick(0);
        const softened=drizzle.tick(clear),velvet=soft.tick(softened);
        const showering=spit*(.43*softened+.19*shower)+flash*(.11*high+.24*softened);
        const effervesce=ripple.tick(.016*velvet+.007*shower);
        const buildup=(stream+.046)*flow*(.76+.24*blow);
        if(rain){
          const bed=(.16*shower+.091*high+.27*middle+.17*dark+.24*bottom+.28*softened)*buildup;
          const shell=cavity.tick(spit*(.034*clear+.021*chest))+.38*bass.tick(.013*middle+.012*spit*chest);
          const roofHit=tin.tick(clatter*softened*.11);
          clatter*=chipLife;
          out=bed+(.17+detail)*(.55*showering+.32*shell+.44*roofHit)+
            (.052+.19*depth)*ring*(.51+q.x*.79)*(roof||tent?.56:1)+.27*effervesce;
          if(tent)out=.72*out+.32*shell+spit*.17*chest;
        }else{
          const rise=wave?(.061+1.48*q.p*q.p):1;
          const swell=(.11*shower+.24*middle+.37*dark+.41*bottom+.05*high+.28*softened);
          wash+=.00031*(rise-wash);
          const base=falls?1.33:wave?.91:bubbles?.78:.86;
          const streambed=base*swell*buildup*(wave?.74*rise+.56*wash:1);
          const detailBand=(.14+.57*detail)*(.32*showering+.17*foam*middle+.19*effervesce);
          const bubblesTone=ring*(drop?.89:bubbles?.57:falls?.082:wave?.131:.61);
          const wake=(wave||splash)?(.119+.18*detail)*(.31*high+.42*mist+.78*softened)*(wave?abs(wash-rise)*2.1:impact+foam*.41):0;
          out=streambed+detailBand+bubblesTone+wake;
          if(drop||splash)out=out*tail+impact*(.71*dark+.31*middle+.072*high);
          if(splash){
            const strike=clamp((q.t-startTime)/.031);
            out=out*(.08+.92*strike)+.24*tail*foam*(softened+.49*middle)+.21*tail*foam*dark;
          }
          if(bubbles)out*=.63+.59*flow;
        }
      }else if(bolt){
        angle+=advance*(1+.046*roil*grit);
        const a=sin(angle),b=sin(2*angle+flicker*grit*.61),c=sin(3*angle+.38*a),buzz=b+.47*c;
        const voltage=press*(.4+.68*power);
        const whirr=(.13*a+.18*buzz+.036*sin(8*angle+flicker))*(stream+.08);
        const arc=(flash*.69*clear+spit*.69*mist+.24*sparks.tick(0))*(detail+.05);
        const corona=cavity.tick(.013*grain+.008*clear*spit);
        grain=.51*grain+.49*noise;
        const fizz=(.07+.15*grit)*(.25+.74*abs(b))*(grain+.31*high);
        out=(whirr+arc+.41*depth*corona+fizz*(mains?.31:1))*voltage;
      }else{
        const pressure=clamp(tail*1.23);
        const shock=blast*(.22*middle+.54*dark+.11*shower);
        const crack=(.39*high+.83*mist)*impact*detail*(1.17-.83*depth);
        const distantRoll=rumble.tick(.018*bottom+.02*thump*middle);
        const body=bass.tick(.047*thump*dark+.009*blast*chest);
        const rolling=(.38*body+.31*distantRoll+1.27*dark+1.69*bottom)*(.29+stream)*(.47+echo);
        out=crack+shock+rolling*pressure*blow;
        echo*=huffLife;blast*=mistLife;
      }
      impact*=storm?scatterLife:mistLife;
      tail*=storm?stormLife:drop?.99973:.99990;
      flash*=chipLife;spit*=scatterLife;foam*=mistLife;accent*=mistLife;
      thump*=mistLife;crackle*=leaveLife;
      return out;
    }
  }
  ForgeSources.register({
    id:"element",name:"Стихии",icon:"rain",color:"#7ed9cb",items,fields,
    axes:(l,item)=>profiles[item.kind].slice(1,3),main:["power","density","size"],
    paths:["held","waves","swing","push","drop","strike"],
    transient:(l,item)=>item.kind==="storm"||["env-drop","env-splash","env-short"].includes(item.id),
    labels:{roughness:["Зернистость","Гладко","Резко","Неровности отдельных капель, искр и порывов."],
      size:["Масштаб","Мелкий","Крупный","Увеличивает размер капель, полости или источника шума. При этом основные резонансы становятся ниже."]},
    hint:l=>{
      const item=ForgeSources.preset(l);
      if(item.kind==="storm"||["env-drop","env-splash","env-short"].includes(item.id))
        return "Начни сверху. Опусти указатель к нижней границе и подними, чтобы повторить событие.";
      return "Для фона начни с «Ровно». Для порывов попробуй «Волны». В деталях настрой непрерывный поток и отдельные события.";
    },build
  });
})();
