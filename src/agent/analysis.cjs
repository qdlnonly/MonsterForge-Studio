"use strict";
// Metrics on the original 24 kHz mono master, before WAV resampling/dither.
// FFT of evenly spaced Hann frames, including a frame centred on the peak.
// These are signal measurements, not labels, an opinion, or a pitch detector.
const sr=24000;
const round=(x,n=2)=>Number.isFinite(x)?+x.toFixed(n):null;
const db=x=>20*Math.log10(x);
function spectrum(pcm,peakAt){
 const n=1024,half=n/2,steps=Math.min(72,Math.ceil(pcm.length/half));
 const real=new Float64Array(n),imag=new Float64Array(n),mag=new Float64Array(half);
 const hann=Float64Array.from({length:n},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/(n-1)));
 const positions=new Set([peakAt]);
 for(let i=0;i<steps;i++)positions.add(Math.floor(pcm.length*(i+.5)/steps));
 for(const center of positions){
  imag.fill(0);
  for(let i=0,j=0;i<n;i++){
   real[j]=(pcm[center+i-half]||0)*hann[i];
   let bit=half;
   for(;j&bit;bit>>=1)j^=bit;
   j^=bit
  }
  for(let size=2;size<=n;size*=2){
   const angle=-2*Math.PI/size,cr=Math.cos(angle),ci=Math.sin(angle);
   for(let base=0;base<n;base+=size){
    let wr=1,wi=0;
    for(let i=base;i<base+size/2;i++){
     const q=i+size/2,r=real[q]*wr-imag[q]*wi,z=real[q]*wi+imag[q]*wr;
     real[q]=real[i]-r;imag[q]=imag[i]-z;real[i]+=r;imag[i]+=z;
     const tmp=wr;wr=wr*cr-wi*ci;wi=tmp*ci+wi*cr
    }
   }
  }
  for(let i=1;i<half;i++)mag[i]+=real[i]**2+imag[i]**2
 }
 let dominant=1,total=0,weighted=0;
 const energy=[0,0,0,0];
 for(let i=1;i<half;i++){
  const hz=sr*i/n;
  if(mag[i]>mag[dominant])dominant=i;
  energy[hz<150?0:hz<800?1:hz<4000?2:3]+=mag[i];
  total+=mag[i];weighted+=mag[i]*hz
 }
 if(!total)return null;
 const [bass,body,presence,air]=energy.map(x=>round(100*x/total,1));
 return {strongestBandHz:round(dominant*sr/n),energyCentroidHz:round(weighted/total),energyPct:{below150:bass,hz150to800:body,hz800to4000:presence,above4000:air}}
}
function joinMetrics(pcm,plan){
 if(!plan.enabled)return null;
 const count=Math.min(Math.floor(pcm.length/4),sr*.02);
 let slope=0,a=0,b=0;
 for(let i=0;i<count;i++){
  const k=pcm.length-i-1;
  slope+=(pcm[i+1]-pcm[i])**2+(pcm[k]-pcm[k-1])**2;
  a+=pcm[i]**2;b+=pcm[k]**2
 }
 const step=Math.abs(pcm[0]-pcm.at(-1)),local=Math.sqrt(slope/(2*count));
 const change=db(Math.sqrt((a+1e-14)/(b+1e-14)));
 return {crossfadeMs:plan.ms,fullSpanLayers:plan.continuous,boundaryStep:round(step,6),
  typicalStep:round(local,6),headMinusTailDb:round(change),edgeWindowMs:round(count*1000/sr),
  review:step>Math.max(.003,local*5)||Math.abs(change)>6&&a+b>.00001}
}
function describe({pcm,stats,plan},sound){
 let sum=0,peak=0,at=0;
 const bins=new Float64Array(Math.ceil(pcm.length/240));
 for(let i=0;i<pcm.length;i++){
  const x=pcm[i];
  if(Math.abs(x)>peak){peak=Math.abs(x);at=i}
  sum+=x*x;bins[(i/240)|0]+=x*x
 }
 const trace=Array.from(bins,(x,i)=>Math.sqrt(x/Math.min(240,pcm.length-240*i)));
 const max=Math.max(...trace),gate=Math.max(1e-5,max*.01);
 const first=trace.findIndex(x=>x>=gate),last=trace.findLastIndex(x=>x>=gate);
 const duration=pcm.length/sr,loop=joinMetrics(pcm,plan),spec=spectrum(pcm,at),rms=Math.sqrt(sum/pcm.length);
 const notes=[];
 if(peak<=.0001)notes.push("Silent mix. Check layer mutes, level, pressure and gain before exporting.");
 if(sound.layers.some(l=>l.mute||!l.level))notes.push("Muted or zero-level layers are retained in the project but excluded from the mix.");
 if(duration<.4)notes.push("For a short transient compare peak and RMS. Integrated loudness is only indicative.");
 if(stats.limited)notes.push("The peak ceiling constrained normalization. Raising target LUFS alone will not make it louder.");
 if(loop?.review)notes.push("Listen across the wrap. Try a longer crossfade, quieter boundary or a full-span bed.");
 if(loop&&!loop.fullSpanLayers)notes.push("No layer spans the whole loop. Short layers play once per cycle.");
 if(first>9&&!loop)notes.push("Starts after 100 ms. Check the first offset, attack or gesture if timing matters.");
 if(spec?.energyPct.above4000>32)notes.push("Strong high band. For a softer effect try reducing noise or EQ at 4 and 8 kHz.");
 if(spec?.energyPct.below150>67)notes.push("Low-frequency energy dominates. Check on a small speaker or add a midrange layer.");
 if(sound.layers.some(l=>l.mix===100))notes.push("At 100% recording mix, changes to the synthetic source can be inaudible.");
 const envelope=[];
 for(let i=0;i<12;i++){
  const begin=Math.floor(i*pcm.length/12),end=Math.floor((i+1)*pcm.length/12);
  let e=0;for(let j=begin;j<end;j++)e+=pcm[j]**2;
  envelope.push(round(db(Math.sqrt(e/(end-begin))),1))
 }
 return {seconds:round(duration,6),sourceFrames:pcm.length,masterRate:sr,channels:1,fxTailSeconds:round(duration-plan.sec,5),
  peakDbFS:round(db(peak)),rmsDbFS:round(db(rms)),integratedLUFS:round(stats.afterLUFS),normalizationDb:round(stats.appliedDb),
  peakAtMs:round(at*1000/sr),crestDb:round(db(peak/rms)),activeFromMs:first<0?null:first*10,
  activeUntilMs:last<0?null:round(Math.min(duration*1000,(last+1)*10)),envelopeDbFS:envelope,spectrum:spec,loop,notes}
}
function differences(a,b){
 const changes={};
 for(const k of ["seconds","peakDbFS","rmsDbFS","integratedLUFS","peakAtMs","crestDb"]){
  if(Number.isFinite(a[k])&&Number.isFinite(b[k]))changes[k]=round(b[k]-a[k],3)
 }
 if(a.spectrum&&b.spectrum)changes.energyCentroidHz=round(b.spectrum.energyCentroidHz-a.spectrum.energyCentroidHz);
 return changes
}
module.exports={describe,differences,round};
