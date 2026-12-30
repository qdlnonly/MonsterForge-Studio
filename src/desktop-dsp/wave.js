// Offline mono WAV export. The synthesis and mixing rate stays at 24 kHz.
(() => {
  "use strict";
  const {abs, max, min, round, sqrt, PI} = Math;
  const sourceRate = 24000;

  // Polyphase 2x interpolation. The even phase is an exact copy. The odd
  // phase is a zero-delay, symmetric half-sample sinc, windowed by Kaiser.
  // Compute one half of the 192 nonzero taps just once, then normalize DC.
  const radius = 96, beta = 14;
  const taps = new Float64Array(radius);
  function i0(x) {
    let sum = 1, term = 1;
    for (let k=1; k<=32; k++) {
      term *= x*x / (4*k*k);
      sum += term;
      if (term < 1e-16*sum) break;
    }
    return sum;
  }
  let total = 0;
  for (let j=0; j<radius; j++) {
    const t = j+.5, w = i0(beta*sqrt(1-(t/radius)**2));
    taps[j] = (j&1 ? -1 : 1)*w / (PI*t);
    total += 2*taps[j];
  }
  for (let j=0; j<radius; j++) taps[j] /= total;

  function interpolate(x, loop) {
    const n = x.length, odd = new Float64Array(n);
    const edge = i => loop ? x[((i%n)+n)%n] : x[max(0,min(i,n-1))];
    let peak = 0;
    for (let i=0; i<n; i++) {
      let sum = 0;
      if (i>=radius-1 && i+radius<n) {
        for (let j=0; j<radius; j++) sum += taps[j]*(x[i-j] + x[i+1+j]);
      } else {
        for (let j=0; j<radius; j++) sum += taps[j]*(edge(i-j) + edge(i+1+j));
      }
      odd[i] = sum;
      peak = max(peak, abs(x[i]), abs(sum));
    }
    return {odd, peak};
  }

  function encode(pcm, rate=sourceRate, bits=16, loop=false, ceiling=1) {
    if (rate!==sourceRate && rate!==2*sourceRate || bits!==16 && bits!==24)
      throw new RangeError("Ожидается частота 24 или 48 кГц и разрядность 16 или 24 бита.");
    if (!Number.isFinite(ceiling) || ceiling<=0 || ceiling>1)
      throw new RangeError("Предел амплитуды должен быть больше нуля и не выше 1.");
    const n = pcm?.length, stride = bits/8, frames = n*(rate/sourceRate);
    const size = frames*stride, end = 44+size+(size&1), length = end+(loop?68:0);
    if (!Number.isSafeInteger(n) || n<1 || length-8>0xffffffff)
      throw new RangeError("Недопустимая длина WAV.");
    let originalPeak = 0;
    for (let i=0; i<n; i++) {
      if (!Number.isFinite(pcm[i])) throw new TypeError("Недопустимое значение в звуке.");
      if (ceiling<1) originalPeak = max(originalPeak,abs(pcm[i]));
    }
    const out = new Uint8Array(length), view = new DataView(out.buffer);
    const tag = (pos,s) => { for(let k=0;k<s.length;k++) out[pos+k]=s.charCodeAt(k); };
    const u16 = (pos,x) => view.setUint16(pos,x,true);
    const u32 = (pos,x) => view.setUint32(pos,x,true);
    tag(0,"RIFF"); u32(4,length-8); tag(8,"WAVEfmt "); u32(16,16);
    u16(20,1); u16(22,1); u32(24,rate); u32(28,rate*stride);
    u16(32,stride); u16(34,bits); tag(36,"data"); u32(40,size);
    if (loop) {
      // smpl starts on an even byte. Its last sample index is inclusive.
      tag(end,"smpl"); u32(end+4,60); u32(end+16,round(1e9/rate));
      u32(end+20,60); u32(end+36,1); u32(end+56,frames-1);
    }

    // Resampling can uncover peaks between the original frames. Attenuate
    // the whole take only when needed, including both sides of the seam.
    const {odd,peak} = rate===sourceRate ? {odd:null,peak:originalPeak} : interpolate(pcm,loop);
    const full = 2**(bits-1), limit = Math.floor(full*ceiling);
    const upper = min(full-1,limit), scale = peak>ceiling ? upper/peak : full;
    let pos = 44;
    for (let i=0; i<frames; i++) {
      const sample = !odd ? pcm[i] : i&1 ? odd[i>>1] : pcm[i>>1];
      const q = min(upper,max(-limit,round(sample*scale)));
      out[pos++] = q;
      out[pos++] = q>>8;
      if (bits===24) out[pos++] = q>>16;
    }
    return out;
  }

  function asData({name,bytes}) {
    let binary = "";
    for (let pos=0; pos<bytes.length; pos+=24576)
      binary += String.fromCharCode(...bytes.subarray(pos,pos+24576));
    return {name,data:btoa(binary)};
  }

  // Synchronous start, asynchronous completion via the existing forge-wavs
  // event. The host requests the next file only after staging this one.
  let sending = false;
  function batch(files) {
    if (sending || !Array.isArray(files) || !files.length || files.length>64)
      throw new Error("Проверьте количество WAV и дождитесь завершения экспорта.");
    const webview = globalThis.chrome.webview;
    if (!globalThis.forgeBatchStream) {
      // Older hosts only accept a monolithic JSON packet. Never construct
      // a huge message for them, even if a newer page was installed alone.
      if (files.reduce((sum,f)=>sum+f.bytes.length,0)>6*1024*1024)
        throw new RangeError("Обновите приложение или выберите меньше звуков.");
      webview.postMessage(JSON.stringify({type:"forge-wavs",files:files.map(asData)}));
      return;
    }
    let index = 0, timeout;
    const total = files.length;
    function done() {
      clearTimeout(timeout);
      removeEventListener("forge-wav-next",next);
      removeEventListener("forge-wavs",done);
      sending = false;
      files = null;
    }
    function fail() {
      done();
      dispatchEvent(new CustomEvent("forge-wavs",{detail:{
        status:"error", count:0, folder:"", error:"Не удалось передать WAV. Повторите экспорт."
      }}));
    }
    function post() {
      const file = asData(files[index]);
      webview.postMessage(JSON.stringify({type:"forge-wavs",index,total,files:[file]}));
      // The final message opens a user-controlled folder dialog. There is
      // no deadline for making that choice.
      if (++index<total) timeout=setTimeout(fail,60000);
      else files = null;
    }
    function next(e) {
      if (index>=total || e.detail?.index!==index) return;
      clearTimeout(timeout);
      try { post(); } catch { fail(); }
    }
    sending = true;
    addEventListener("forge-wav-next",next);
    addEventListener("forge-wavs",done);
    try { post(); } catch (e) { done(); throw e; }
  }

  globalThis.StudioWav = {encode,batch};
})();
