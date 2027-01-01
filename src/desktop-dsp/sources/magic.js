// Fantasy effects: layered breath, an inharmonic cluster, a moving filter
// and discrete energy particles. No recorded music or external assets.
(()=>{
  "use strict";
  const {TAU,clamp,Filter,Mode}=ForgeSources.util;
  const {abs,sin,min,exp,round}=Math;
  const fields={
    spark:["Частицы","Редкие","Рассыпь","Частота появления отдельных светлых или тёмных искр."],
    shine:["Свечение","Матово","Звонко","Подчёркивает яркие верхние призвуки и искры."],
    airfx:["Ветер","Сухо","Вихрь","Добавляет порыв воздуха вокруг источника."],
    spin:["Вращение","Медленно","Быстро","Период движения и дрожания магического поля."],
    sweep:["Скольжение","Удержание","Полёт","Насколько далеко смещается основной тон за время заклинания."],
    bloom:["Послесвечение","Коротко","Долго","Время отклика частиц и затухания внутреннего эха. Длина слоя остаётся прежней."],
    depth:["Глубина","Прозрачно","Темно","Сдвигает часть энергии вниз к низкому резонансу."]
  };
  const names={cast:"Заклинание",ice:"Кристалл",aura:"Аура",rift:"Портал",shadow:"Тьма",ember:"Пламя"};
  // kind, centre frequency, duration, body/drive/grit, particle density,
  // colour/air/spin/sweep/bloom/depth, gesture
  const rows=[
    ["fireball","Огненный шар","ember",142,1.52,64,83,64,78,56,86,57,79,44,71,"swing"],
    ["heal","Исцеление","aura",416,2.4,35,68,16,61,73,34,32,55,78,19,"push"],
    ["portal","Открытие портала","rift",196,3.5,73,79,32,49,56,61,63,89,71,68,"push"],
    ["frost","Ледяное копьё","ice",737,1.13,27,73,45,77,91,36,47,82,57,31,"strike"],
    ["curse","Проклятие","shadow",125,2.43,58,79,74,45,37,48,57,71,73,81,"drop"],
    ["bolt","Тайная стрела","cast",437,.88,46,74,33,64,66,34,68,76,45,37,"strike"],
    ["shield","Силовой купол","aura",212,3.84,69,67,26,29,53,18,37,34,64,67,"waves"],
    ["ward","Защитная печать","cast",354,1.71,54,76,37,48,61,25,53,55,79,54,"pair"],
    ["sparkle","Звёздная пыль","ice",927,2.64,24,61,9,92,93,15,34,37,71,7,"waves"],
    ["crystal","Кристалл маны","ice",533,2.18,49,74,15,47,88,11,23,21,92,47,"pair"],
    ["freeze","Заморозка","ice",389,2.1,54,76,59,86,71,47,68,52,55,38,"drag"],
    ["spell","Чары","cast",496,1.57,33,69,35,72,76,27,67,94,58,26,"swing"],
    ["rune","Древняя руна","cast",176,2.47,68,71,43,32,33,23,28,42,82,77,"pulse"],
    ["light","Сгусток света","aura",621,2.1,36,71,11,74,86,43,54,72,87,14,"swing"],
    ["forest","Дух леса","aura",268,4.55,55,62,18,33,57,66,16,19,89,41,"waves"],
    ["gate","Врата миров","rift",99,4.08,81,85,58,52,45,79,31,76,88,85,"waves"],
    ["warp","Телепортация","rift",387,1.17,44,79,26,69,72,46,82,98,57,28,"swing"],
    ["time","Остановка времени","rift",281,3.3,61,72,39,56,72,22,81,83,79,42,"drop"],
    ["drain","Похищение сил","shadow",234,2.85,66,79,55,38,33,65,57,81,62,72,"drag"],
    ["wraith","Шёпот призрака","shadow",353,3.41,51,67,63,36,43,94,26,47,94,54,"waves"],
    ["void","Бездна","shadow",113,4.8,84,82,48,26,26,61,31,31,71,95,"held"],
    ["flame","Струя пламени","ember",202,3.17,54,83,81,84,68,97,74,44,56,61,"waves"],
    ["meteor","Метеор","ember",109,2.3,82,88,76,66,42,91,36,93,64,85,"drop"],
    ["ash","Пепел","ember",281,2.76,39,68,59,89,49,51,32,64,26,29,"drop"]
  ];
  const items=rows.map(([key,title,kind,hz,duration,size,power,roughness,spark,shine,airfx,spin,sweep,bloom,depth,motion],i)=>({
    id:"arcane-"+key,title,kind,hz,tag:names[kind],icon:kind,
    trim:({fireball:1.04,flame:.87,meteor:1.21,ash:1.23,sparkle:.67,frost:1.27,freeze:1.1,crystal:1.24,ward:1.44,spell:1.71,bolt:1.64,rune:1.43,forest:1.23,light:1.21,shield:1.17,drain:1.17,time:1.19,warp:1.23})[key],
    seed:36821+151*i,duration,size,power,roughness,motion,params:{spark,shine,airfx,spin,sweep,bloom,depth}
  }));
  function build(q){
    const {item,s,sr,dt,grit,size,power}=q;
    const ash=item.kind==="ember",ice=item.kind==="ice",shadow=item.kind==="shadow";
    const aura=item.kind==="aura",rift=item.kind==="rift",cast=item.kind==="cast";
    const sparse=item.id==="arcane-sparkle",meteor=item.id==="arcane-meteor";
    const charge=item.id==="arcane-fireball",warp=item.id==="arcane-warp";
    const dart=item.id==="arcane-bolt"||item.id==="arcane-frost";
    const shine=s.shine*.01,spark=s.spark*.01,airfx=s.airfx*.01;
    const spin=s.spin*.01,sweep=s.sweep*.01,bloom=s.bloom*.01,depth=s.depth*.01;
    const base=item.hz*2**((.5-size)*1.57),rate=.37+spin*spin*10.4;
    const fog=new Filter(530,sr),hiss=new Filter(4800,sr),clutter=new Filter(1640,sr);
    const low=new Filter(137,sr),dull=new Filter(2500,sr);
    const breath=new Mode(280,.093,sr),throat=new Mode(780,.062,sr),body=new Mode(78,.18,sr);
    const shards=Array.from({length:10},()=>new Mode(700,.28,sr));
    const buffer=new Float32Array(4096);
    const d1=round(sr*(.031+.021*size)),d2=round(sr*(.052+.034*size));
    const speed=.77+.49*q.color(),phase=TAU*q.color();
    const fall=exp(-dt/(.005+.023*size)),after=exp(-dt/(.18+.53*bloom));
    let f=0,h=0,mod=0,wheel=0,wobble=0,one=0,two=0,three=0;
    let pos=0,offset=0,tint=1,spinRate=0,next=0,excite=0,release=1;
    let freq=0,oct=0,energy=0,glint=0;
    let flow=0,flutter=0,depths=0;
    let flight=0,light=0,attack=0,sharp=0,enabled=true;
    function control(){
      flutter+=.084*(q.color()-.5-flutter);
      const hand=q.x,force=q.p,t=q.u;
      if(q.yTarget<.26)enabled=true;
      if(enabled&&q.yTarget>.32){
        enabled=false;attack=1;release=1;
      }
      const path=2*hand-1;
      spinRate=TAU*rate*dt*(.47+force)*speed;
      const sweepShape=meteor||dart?1.19-2.67*t:warp?1.8-3.23*t:
        rift?1.17*path-.42+.31*sin(wheel):ice?.37*path:
        shadow?-.82*path+.24*sin(wheel):aura?.39*(force-.57):path*.96;
      const bend=sweep*(sweepShape+.53*(force-.43));
      freq=clamp(base*q.pitch*2**(bend+grit*.12*flutter+.029*sin(wheel)),32,sr*.245);
      f=TAU*freq*dt;
      h=clamp((sr*.454-freq*2.83)/(sr*.061));
      oct=clamp((sr*.448-freq*1.83)/(sr*.071));
      sharp=clamp(.19+.73*shine+.22*hand+.19*flutter);
      depths=(.27+.79*depth);
      energy=clamp((.24+.88*force)*(.88+.21*power));
      flow=.36+.64*force+.29*hand+.46*grit*flutter;
      tint=.11+.72*shine+.3*hand;
      light=.67+.16*sin(wheel)+.17*flutter+.15*hand;
      flight=charge||warp?(.27+1.07*force*force):1;
      hiss.tune(520+sharp*(950+4110*hand)+q.p*1740);
      clutter.tune(270+2210*hand+1250*sharp);
      fog.tune(88+min(1270,freq*.89)+171*hand);
      low.tune(59+100*(1-size)+61*force);
      breath.tune((shadow?320+530*hand:ash?203+164*force:freq*.76)*q.pitch**.28);
      throat.tune((shadow?1090+690*force:ash?610+610*hand:freq*1.31)*q.pitch**.24);
      body.tune((62+.17*base+28*hand)*q.pitch);
    }
    function sprinkle(){
      const n=q.events(),w=q.color(),gain=(.25+.75*q.color())*energy;
      const amount=(ice?1.36:aura?.71:ash?.65:shadow?.43:.84)*gain;
      const pitch=clamp(freq*(ice?.85+w*1.65:ash?2+5*w:.89+3.46*w),106,5300);
      for(let j=0;j<2;j++){
        const m=shards[pos++%shards.length];
        const stay=(ash?.046:ice?.27+1.12*bloom:.18+.96*bloom)*(.43+.61*w)/(1+j*.73);
        m.decay=exp(-6.9/(sr*stay));
        m.tune(pitch*(j===0?1:1.21+.53*grit+.29*q.color()));
        m.real=(.113+.173*shine)*amount/(1+1.03*j);
        m.imag=0
      }
      glint=gain;excite=gain;
      const r=(ash?47:ice?17:rift?19:14)*(.048+spark*spark*1.37)*(.23+.88*q.p+.47*q.x);
      next=sr*(.11+1.87*n*n)/r;
    }
    return ()=>{
      if(q.control)control();
      if(--next<=0)sprinkle();
      const noise=q.noise(),high=hiss.tick(noise),middle=clutter.tick(high);
      const chest=fog.tick(middle),dark=low.tick(chest);
      wheel+=spinRate;
      wobble=sin(wheel+phase);
      one+=f;two+=f*(1.008+.017*grit+.007*wobble);three+=f*(shadow?.73:ice?2.676:1.41);
      mod+=f*(.36+.19*depths);
      const ring=sin(one),fine=sin(two),over=sin(three+.46*wobble+grit*.23*high);
      const pulse=sin(mod+grit*.91*ring);
      const pair=sin(one+.42*over*tint)+.72*fine;
      const tap=sin(2*one+.64*fine)*oct;
      const whisper=middle-chest*.76;
      const vowel=breath.tick(.019*chest+.005*high+.003*ring);
      const outer=throat.tick(.013*middle+.007*excite*high);
      const sub=body.tick(.028*dark+.002*pulse+.033*excite*chest);
      let glitter=0;
      for(const m of shards)glitter+=m.tick(0);
      let bed=0,hissBed=0;
      if(ash){
        const flare=(.73+.27*sin(2*wheel+.61*high)+.23*flutter)*flow;
        const soot=high-.82*middle;
        bed=(.114*pulse+.103*sub+.071*ring)*depths+.084*vowel+.026*over;
        hissBed=(dark*1.29+chest*.58+whisper*.31+high*.071)*flare+
          (.27*middle+.077*soot)*excite*grit;
      }else if(ice){
        bed=(sparse?.14:.74)*(.067*pair+.075*h*over*shine+.081*pulse*depths)+.016*outer;
        hissBed=.21*whisper+.19*high*excite+.13*outer*shine;
      }else if(shadow){
        const gulp=.57+.43*abs(sin(wheel*.46+.71*chest));
        bed=(.16*pulse+.086*sin(one*.5+.52*over)+.13*sub)*depths+
            .069*over+.081*ring+.17*vowel+.104*outer;
        hissBed=(.16*whisper+.032*(high-middle)+.48*vowel+.32*outer)*gulp;
      }else if(rift){
        const pull=sin(one+.93*over+.52*wobble);
        bed=.11*pull+.076*over*oct+.096*fine+.027*tap*tint+depths*(.13*sub+.104*pulse);
        hissBed=.31*chest+.88*dark+.17*whisper+.16*outer;
      }else if(aura){
        bed=.098*pair+.041*over*oct+.033*tap*tint+(.12*pulse+.112*sub)*depths+.08*vowel;
        hissBed=.18*middle+.14*vowel+.12*outer;
      }else{
        bed=.126*sin(one+(.45+tint)*over)+.067*fine+.048*tap+
          .11*depths*(pulse+.81*sub)+.082*outer;
        hissBed=.28*middle+.09*high+.53*dark;
      }
      const auraLevel=energy*(.78+.22*wobble)*flight;
      const sparkLevel=(.14+.42*shine)*(.54+.68*spark)*(ash?.61:1);
      const motion=cast||ice&&!sparse||meteor?release:1;
      const sparkles=(glitter*sparkLevel+.116*high*glint*grit)*(.41+.71*light);
      const source=(bed*auraLevel+(.014+airfx)*hissBed*flow*(ash?.81:1))*motion+
        sparkles*(dart?release:1)+attack*(.11*chest+.076*high)*(cast||dart?1:.2);
      const delayed=.69*buffer[(offset-d1)&4095]+.41*buffer[(offset-d2)&4095]-.22*buffer[(offset-3193)&4095];
      const wet=dull.tick(delayed);
      buffer[offset]=source+wet*(.21+.48*bloom);
      offset=(offset+1)&4095;
      excite*=fall;glint*=fall;attack*=fall;release*=after;
      return source+wet*(.081+.47*bloom);
    }
  }
  ForgeSources.register({
    id:"magic",name:"Магия",icon:"cast",color:"#c8a4ff",items,fields,
    axes:["Энергия","Раскрытие"],main:["power","spark","size"],paths:["push","strike","swing","drop","pulse","waves"],
    labels:{size:["Масштаб","Мелкий","Огромный","Чем больше масштаб, тем глубже резонансы и ниже основной тон."],
      roughness:["Хаос","Плавно","Нестабильно","Добавляет неровность и пульсацию к частицам и вихрям."]},
    description:"Вверх — сила заклинания. Вправо — раскрытие и движение тембра. Начни со «Взмаха» для броска или с «Волн» для длительной ауры.",
    transient:(l,item)=>item.kind==="cast"||item.id==="arcane-frost",build
  });
})();
