// A reference is reduced to measurements. No sample data is kept in the profile.
const ForgeReference=(()=>{
 "use strict";
 const sr=24000,limit=60*sr;
 const {abs,sqrt,sin,cos,PI,log2,min,max,round,floor,ceil}=Math;
 const fixed=(x,n=2)=>Number(x.toFixed(n));
 const db=x=>20*Math.log10(x);
 const ms=x=>fixed(x/24);
 const eq=[63,125,250,500,1000,2000,4000,8000];

 // Blackman-windowed sinc. Widen the filter for decimation, cache only
 // the fractional phases actually used (one phase for 48 -> 24 kHz).
 function convert(x,rate){
  if(rate===sr)return x;
  const ratio=rate/sr,r=ceil(13*max(1,ratio)),cutoff=ratio>1?.92/ratio:1;
  const out=new Float32Array(max(1,round(x.length/ratio))),cache=[];
  function kernel(phase){
   const f=new Float64Array(2*r);
   let sum=0;
   for(let j=0;j<f.length;j++){
    const t=j-r+1-phase/1024,w=PI*t/r,z=PI*cutoff*t;
    f[j]=(z?sin(z)/z:1)*(.42+.5*cos(w)+.08*cos(2*w));
    sum+=f[j]
   }
   for(let j=0;j<f.length;j++)f[j]/=sum;
   return f
  }
  for(let i=0;i<out.length;i++){
   const k=i*rate,offset=floor(k/sr)-r+1,phase=round((k%sr)*1024/sr);
   const f=cache[phase]??=kernel(phase);
   let v=0;
   if(offset>=0&&offset+f.length<=x.length){
    for(let j=0;j<f.length;j++)v+=x[offset+j]*f[j]
   }else{
    for(let j=0;j<f.length;j++)v+=x[max(0,min(offset+j,x.length-1))]*f[j]
   }
   out[i]=v
  }
  return out
 }
 function decode(bytes){
  if(!(bytes instanceof Uint8Array)||bytes.length<12)throw Error("Ожидается WAV в формате RIFF.");
  if(bytes.length>32*1024*1024)throw Error("Выбери WAV до 32 МиБ.");
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const u16=p=>view.getUint16(p,true),u32=p=>view.getUint32(p,true);
  const tag=p=>String.fromCharCode(bytes[p],bytes[p+1],bytes[p+2],bytes[p+3]);
  const end=u32(4)+8;
  if(tag(0)!=="RIFF"||tag(8)!=="WAVE"||end>bytes.length||end<12)throw Error("Проверь заголовок WAV и размер файла.");
  let fmt=0,data=0,size=0,type,channels,rate,bits,stride;
  for(let p=12;p<end;){
   if(p+8>end)throw Error("Неполный заголовок блока WAV.");
   const id=tag(p),n=u32(p+4);
   p+=8;
   if(p+n>end)throw Error("Обрезанный блок WAV.");
   if(id==="fmt "){
    if(n<16||fmt)throw Error("Некорректный блок формата WAV.");
    fmt=p;type=u16(p);channels=u16(p+2);rate=u32(p+4);stride=u16(p+12);bits=u16(p+14);
    if(type===65534){
     // WAVE_FORMAT_EXTENSIBLE. The PCM or IEEE float subtype must match
     // the complete GUID, not just its first two bytes.
     if(n<40||u16(p+16)<22||18+u16(p+16)>n||u16(p+18)>bits||
        u32(p+28)!==0x00100000||u32(p+32)!==0xaa000080||u32(p+36)!==0x719b3800)
      throw Error("Неизвестный расширенный формат WAV.");
     type=u32(p+24)
    }
   }else if(id==="data"){
    if(data)throw Error("Выбери WAV с одним блоком звука.");
    data=p;size=n
   }
   p+=n+(n&1) // Some encoders omit the last padding byte.
  }
  if(!fmt||!data||!size)throw Error("В WAV нет формата или звуковых данных.");
  if(!(type===1&&[8,16,24,32].includes(bits)||type===3&&bits===32))
   throw Error("Нужен WAV PCM 8, 16, 24, 32 бит или float32.");
  if(channels!==1&&channels!==2||rate<8000||rate>192000)
   throw Error("Нужен моно или стерео WAV с частотой от 8 до 192 кГц.");
  if(stride!==channels*bits/8||u32(fmt+8)!==rate*stride||size%stride)
   throw Error("Проверь разрядность и размер кадров WAV.");
  const count=size/stride;
  if(count>60*rate)throw Error("Выбери WAV до 60 секунд.");
  const read=type===3?p=>view.getFloat32(p,true):
   bits===8?p=>(bytes[p]-128)/128:
   bits===16?p=>view.getInt16(p,true)/32768:
   bits===24?p=>(u16(p)+65536*view.getInt8(p+2))/8388608:
    p=>view.getInt32(p,true)/2147483648;
  const pcm=new Float32Array(count);
  for(let i=0,p=data;i<count;i++,p+=stride){
   let x=read(p);
   if(channels===2)x=.5*(x+read(p+bits/8));
   if(!Number.isFinite(x)||abs(x)>1e6)throw Error("Недопустимая амплитуда в WAV.");
   pcm[i]=x
  }
  return convert(pcm,rate)
 }

 // Hann frames, precomputed bit-reversal, twiddles and octave boundaries.
 const N=1024,half=N/2;
 const hann=Float64Array.from({length:N},(_,i)=>.5-.5*cos(2*PI*i/(N-1)));
 const rev=new Uint16Array(N),band=new Uint8Array(half);
 const wr=new Float64Array(half),wi=new Float64Array(half);
 for(let i=1;i<N;i++)rev[i]=(rev[i>>1]>>1)|((i&1)<<9);
 for(let i=0,b=0;i<half;i++){
  while(b<7&&i*sr/N>=sqrt(eq[b]*eq[b+1]))b++;
  band[i]=b;wr[i]=cos(-2*PI*i/N);wi[i]=sin(-2*PI*i/N)
 }
 function fft(re,im){
  for(let size=2;size<=N;size*=2){
   const h=size/2,step=N/size;
   for(let p=0;p<N;p+=size){
    for(let i=p,k=0;i<p+h;i++,k+=step){
     const q=i+h,r=re[q]*wr[k]-im[q]*wi[k],z=re[q]*wi[k]+im[q]*wr[k];
     re[q]=re[i]-r;im[q]=im[i]-z;re[i]+=r;im[i]+=z
    }
   }
  }
 }
 function spectrum(x,peakAt,transients){
  const n=x.length,steps=min(96,ceil(n/384));
  const centers=new Set();
  for(let i=0;i<steps;i++)centers.add(floor(n*(i+.5)/steps));
  if(n>steps*half){
   centers.add(peakAt);
   for(const at of transients)centers.add(round(24*at))
  }
  const re=new Float64Array(N),im=new Float64Array(N),power=new Float64Array(half);
  const energy=eq.map(()=>0),totals=[0,0,0],weighted=[0,0,0];
  const segments=Array.from({length:9},()=>({energy:0,moment:0}));
  let total=0,moment=0;
  for(const center of centers){
   im.fill(0);
   for(let i=0;i<N;i++)re[rev[i]]=(x[center+i-half]||0)*hann[i];
   fft(re,im);
   let level=0,freq=0;
   for(let i=1;i<half;i++){
    const e=re[i]**2+im[i]**2;
    power[i]+=e;energy[band[i]]+=e;level+=e;freq+=e*i
   }
   const part=min(2,floor(3*center/n));
   totals[part]+=level;weighted[part]+=freq*sr/N;
   const section=segments[min(8,floor(9*center/n))];
   section.energy+=level;section.moment+=freq*sr/N;
   total+=level;moment+=freq*sr/N
  }
  const centroidHz=fixed(moment/total,1);
  const brightnessByPartHz=totals.map((v,i)=>v?fixed(weighted[i]/v,1):centroidHz);
  const bands=energy.map(v=>fixed(100*v/total,3));
  let logSum=0;
  const mean=total/(half-1);
  for(let i=1;i<half;i++)logSum+=Math.log(max(1e-14,power[i]/mean));
  const brightnessCurveHz=segments.map((s,i)=>s.energy>total*.00001?
   fixed(s.moment/s.energy,1):brightnessByPartHz[floor(i/3)]);
  return {centroidHz,brightnessByPartHz,brightnessCurveHz,bands,flatness:fixed(Math.exp(logSum/(half-1)),4)}
 }

 // Normalized square difference (NSDF). Choose the first strong local
 // maximum after a zero crossing, and require at least three periods.
 function period(x){
  const n=x.length;
  if(n<288)return null;
  let mean=0;
  for(let i=0;i<n;i++)mean+=x[i];
  mean/=n;
  const data=new Float32Array(n);
  let energy=0;
  for(let i=0;i<n;i++){
   data[i]=x[i]-mean;energy+=data[i]**2
  }
  if(energy<1e-10)return null;
  const maxLag=min(ceil(sr/36),floor(n/3)),a=new Float64Array(maxLag+2);
  let denom=energy*2,first=0,strongest=0;
  for(let lag=1;lag<a.length;lag++){
   denom-=data[n-lag]**2+data[lag-1]**2;
   let product=0;
   for(let i=0;i<n-lag;i++)product+=data[i]*data[i+lag];
   a[lag]=2*product/denom;
   if(!first&&a[lag]<=0)first=lag;
   if(first&&lag>first+1&&a[lag-1]>=a[lag]&&a[lag-1]>a[lag-2])
    strongest=max(strongest,a[lag-1])
  }
  if(strongest<.74)return null;
  for(let i=first+1;i<=maxLag;i++){
   const l=a[i-1],m=a[i],r=a[i+1];
   if(m<l||m<=r||m<max(.74,.9*strongest))continue;
   if(i<15)return null;
   const shift=.5*(l-r)/(l-2*m+r);
   return {hz:fixed(sr/(i+shift),1),confidence:fixed(min(1,m),3)}
  }
  return null
 }
 function pitch(x){
  // Track the loudest 12 ms of each third, extending the window outwards
  // on short clips so low fundamentals can complete several cycles.
  const n=x.length,parts=[],len=min(n,max(1152,min(2048,floor(n/3))));
  for(let k=0;k<3;k++){
   const start=floor(n*k/3),end=floor(n*(k+1)/3);
   let best=start,energy=0;
   for(let p=start;p<end;p+=288){
    const q=min(end,p+288);
    let sum=0;
    for(let i=p;i<q;i++)sum+=x[i]**2;
    if(sum>energy){best=floor((p+q)/2);energy=sum}
   }
   const lo=len<=end-start?start:0,hi=len<=end-start?end:n;
   const offset=max(lo,min(hi-len,best-floor(len/2)));
   const estimate=energy?period(x.subarray(offset,offset+len)):null;
   parts.push({estimate,energy})
  }
  const pitchByPartHz=parts.map(p=>p.estimate?.hz??null);
  const strongest=parts.reduce((a,b)=>a.energy>b.energy?a:b);
  const voiced=parts.filter(p=>p.estimate&&p.energy>=strongest.energy*.01);
  const chosen=voiced.sort((a,b)=>b.energy*b.estimate.confidence-a.energy*a.estimate.confidence)[0]?.estimate;
  return {pitchHz:chosen?.hz??null,pitchConfidence:chosen?.confidence??0,pitchByPartHz}
 }

 function transients(level,onset,end){
  // A fresh rise after a local trough, separated from the previous peak.
  const peaks=[];
  for(let i=0;i<level.length;i++){
   const v=level[i];
   if(v<.13||v<level[i-1]||v<=level[i+1])continue;
   const before=i<4?0:max(level[i-2],level[i-3],level[i-4]);
   if(v>before*1.72)peaks.push({at:i*96,strength:v-before})
  }
  const picked=[];
  peaks.sort((a,b)=>b.strength-a.strength);
  for(const p of peaks){
   const at=max(0,p.at-onset);
   if(p.at<end&&picked.every(t=>abs(t-at)>=960))picked.push(at);
   if(picked.length>=8)break
  }
  return picked.sort((a,b)=>a-b).map(ms)
 }
 function analyze(pcm){
  if(!(pcm instanceof Float32Array)||!pcm.length||pcm.length>limit)
   throw Error("Длительность фрагмента должна быть больше нуля и не дольше 60 секунд.");
  const hop=96,blocks=new Float64Array(ceil(pcm.length/hop));
  let peak=0,peakAt=0;
  for(let i=0;i<pcm.length;i++){
   const a=abs(pcm[i]);
   if(!Number.isFinite(a))throw Error("Некорректный отсчёт в звуке.");
   if(a>peak){peak=a;peakAt=i}
   blocks[floor(i/hop)]+=a*a
  }
  if(peak<=1e-5)throw Error("Во фрагменте тишина. Выбери участок со звуком.");
  // 4 ms bins and a triangular smoothing kernel. Find the first 90%
  // crossing instead of the absolute peak, which can occur much later.
  let top=0;
  const level=Float64Array.from(blocks,(v,i)=>{
   const a=sqrt((2*v+(blocks[i-1]||0)+(blocks[i+1]||0))/(4*hop));
   top=max(top,a);return a
  });
  const gate=10**(-36/20);
  for(let i=0;i<level.length;i++)level[i]/=top;
  let onset=level.findIndex(x=>x>=gate)*hop;
  let end=min(pcm.length,(level.findLastIndex(x=>x>=gate)+1)*hop);
  while(onset<peakAt&&abs(pcm[onset])<gate*top)onset++;
  while(end>peakAt+1&&abs(pcm[end-1])<gate*top)end--;
  const attack=min(end-1,max(onset,level.findIndex(x=>x>=.9)*hop));
  const tail=min(end,(level.findLastIndex(x=>x>=.1)+1)*hop);
  const x=pcm.subarray(onset,end),n=x.length;
  let energy=0;
  const envelope=[];
  for(let i=0;i<9;i++){
   const lo=floor(n*i/9),hi=floor(n*(i+1)/9);
   let sum=0;
   for(let j=lo;j<hi;j++)sum+=x[j]**2;
   energy+=sum;
   envelope.push(hi>lo?sqrt(sum/(hi-lo)):abs(x[lo]))
  }
  const loudest=max(...envelope),rms=sqrt(energy/n);
  const transientMs=transients(level,onset,end);
  return {
   durationMs:ms(pcm.length),onsetMs:ms(onset),activeMs:ms(n),
   attackMs:ms(attack-onset),decayMs:ms(max(0,tail-attack)),
   peakDb:fixed(db(peak)),rmsDb:fixed(db(rms)),crestDb:fixed(db(peak/rms)),
   envelope:envelope.map(v=>fixed(v/loudest,4)),transientMs,
   ...spectrum(x,peakAt-onset,transientMs),...pitch(x)
  }
 }

 // A ranking loss, not a perceptual similarity percentage. Compare the
 // active intervals independently of file padding and recording latency.
 function compare(target,candidate){
  const delta={};
  for(const key of ["durationMs","onsetMs","activeMs","attackMs","decayMs","peakDb","rmsDb","crestDb","centroidHz","flatness"])
   delta[key]=fixed(candidate[key]-target[key],4);
  for(const key of ["bands","envelope","brightnessByPartHz","brightnessCurveHz"])
   delta[key]=candidate[key].map((x,i)=>fixed(x-target[key][i],4));
  const pitched=target.pitchHz&&candidate.pitchHz;
  delta.pitchHz=pitched?fixed(candidate.pitchHz-target.pitchHz,1):null;
  delta.semitones=pitched?fixed(12*log2(candidate.pitchHz/target.pitchHz)):null;
  const octave=(a,b,pad)=>abs(log2((a+pad)/(b+pad)));
  const stretch=(key,pad)=>octave(candidate[key],target[key],pad);
  const meanSquare=a=>sqrt(a.reduce((sum,x)=>sum+x*x,0)/a.length);
  const tone=pitched?min(1.5,abs(delta.semitones)/12):target.pitchHz!==candidate.pitchHz?.7:0;
  const shape=sqrt(target.bands.reduce((sum,v,i)=>sum+(sqrt(v)-sqrt(candidate.bands[i]))**2,0)/200);
  const contour=meanSquare(delta.envelope);
  const motion=meanSquare(target.brightnessByPartHz.map((v,i)=>octave(v,candidate.brightnessByPartHz[i],200)));
  const brightnessMotion=meanSquare(target.brightnessCurveHz.map((v,i)=>
   sqrt(target.envelope[i]*candidate.envelope[i])*octave(v,candidate.brightnessCurveHz[i],180)));
  const attack=stretch("attackMs",18),duration=stretch("activeMs",40),decay=stretch("decayMs",40);
  // An isolated late excitation can sound like an extra step even if
  // the overall decay and energy match. Only count pronounced returns.
  function lateHit(p){
   return p.activeMs<1000&&p.envelope[8]>max(.24,2*p.envelope[7])&&
    p.transientMs.some(t=>t>p.activeMs*.78)
  }
  const extra=lateHit(candidate)!==lateHit(target);
  const loss=2.4*shape+.36*stretch("centroidHz",120)+.12*motion+.46*abs(delta.flatness)+
   1.2*contour+.64*duration+.26*decay+.28*attack+1.25*tone+
   .032*abs(delta.crestDb)+.018*abs(delta.rmsDb)+.21*brightnessMotion+(extra?.38:0);
  const hints=[];
  function suggest(priority,text){hints.push({priority,text})}
  if(extra)suggest(.38,lateHit(candidate)?
   "В конце появился лишний всплеск. Проверь повтор удара и последние точки громкости.":
   "В конце записи есть ещё один всплеск. Проверь, нужен ли там отдельный слой.");
  if(duration>.17)suggest(.64*duration,(delta.activeMs>0?"Сократи":"Продли")+" звучание на "+round(abs(delta.activeMs))+" мс.");
  if(attack>.28)suggest(.28*attack,delta.attackMs>0?
   "Укороти нарастание, чтобы раньше выйти на пик.":"Увеличь время нарастания или смягчи начало кривой.");
  if(decay>.24&&duration<=.17)suggest(.26*decay,delta.decayMs>0?
   "Ускорь спад после атаки, убавь резонанс или послезвучие.":"Растяни спад после атаки, добавь резонанс или послезвучие.");
  if(pitched&&abs(delta.semitones)>.6)suggest(1.25*tone,(delta.semitones>0?"Опусти":"Подними")+
   " основной тон примерно на "+fixed(abs(delta.semitones),1)+" пт.");
  else if(!pitched&&tone)suggest(.65,candidate.pitchHz?
   "Убавь тональный слой или сократи звон резонатора.":"Добавь тональный слой около "+round(target.pitchHz)+" Гц.");
  const deviations=delta.bands.map(abs),index=deviations.indexOf(max(...deviations));
  if(deviations[index]>4)suggest(2.4*shape,(delta.bands[index]>0?"Убавь":"Прибавь")+
   " полосу "+eq[index]+" Гц и проверь баланс соседних полос.");
  if(contour>.19){
   const err=delta.envelope.map(abs),at=err.indexOf(max(...err));
   suggest(1.2*contour,(delta.envelope[at]>0?"Опусти":"Подними")+" кривую громкости "+
    ["в начале.","в середине.","в конце."][floor(at/3)])
  }
  if(abs(delta.flatness)>.18)suggest(.46*abs(delta.flatness),delta.flatness>0?
   "Убавь широкополосный шум.":"Добавь тихий шумовой слой.");
  if(abs(delta.rmsDb)>3)suggest(.018*abs(delta.rmsDb),delta.rmsDb>0?
   "Убавь общий уровень для сравнения на близкой громкости.":"Подними общий уровень, сохраняя запас до перегрузки.");
  return {distance:fixed(loss,5),delta,hints:hints.sort((a,b)=>b.priority-a.priority).slice(0,4).map(h=>h.text)}
 }
 return {decode,analyze,compare}
})();
if(typeof module!=="undefined"&&module.exports)module.exports=ForgeReference;
