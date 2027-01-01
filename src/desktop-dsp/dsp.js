/* MonsterForge • deterministic mono voice renderer, 24 kHz. No audio device needed. */
(() => {
  "use strict";
  const { PI, sin, cos, exp, sqrt, max, min, abs, round, floor, imul } = Math;
  const SR = 24000, TAU = 2 * PI, STEP = 48;
  const clip = (x, low, high) => max(low, min(x, high));
  const unit = x => clip(x, 0, 1);
  const smooth = x => x * x * (3 - 2 * x);
  const rise = x => smooth(unit(x));
  const ratio = semitones => 2 ** (semitones / 12);
  const value = (x, fallback) => Number.isFinite(x) ? x : fallback;
  const knob = (x, fallback) => unit(value(x, fallback) * 0.01);
  const level = (energy, n) => sqrt(energy / n + 1e-14);
  const lerp = (a, b, t) => a + t * (b - a);
  const geometric = (a, b, t) => a * (b / a) ** t;

  // The families are arranged in groups of four.
  // Voice, F0, throat / mouth resonances, irregularity, aspiration, LFO.
  const table = [
    ["Горный титан",      51, 228, 620, .72, .22, 5.3],
    ["Базальтовый голем", 69, 343,1130, .95, .33,12.5],
    ["Тундровый тролль",  89, 420, 865, .64, .40, 7.0],
    ["Страж руин",        60, 192,1390, .35, .24, 3.4],
    ["Пещерный лев",      99, 524,1070, .61, .26, 8.5],
    ["Красный волк",     158, 620,1550, .32, .20, 5.4],
    ["Костяной пёс",     122, 375, 910, .84, .23,18.0],
    ["Сумрачная гиена",  213, 806,2010, .48, .27, 9.2],
    ["Болотный ящер",     78, 336,1600, .86, .59,15.0],
    ["Песчаная кобра",   141,1210,4170, .33, .95,24.0],
    ["Огненный дракон",   64, 475,1050, .76, .43, 6.5],
    ["Шипастый василиск",193, 725,2730, .70, .69,10.1],
    ["Скарабей",         242,1220,3050, .48, .51,27.0],
    ["Стеклянная оса",   388,1810,4380, .22, .31,51.0],
    ["Хитиновая матка",  117, 610,2360, .82, .47,21.0],
    ["Ночной цикадник",  310,1420,3360, .41, .71,13.8],
    ["Плакальщица",      249, 577,1520, .14, .16, 5.5],
    ["Болотный дух",     147, 435, 920, .23, .57, 3.1],
    ["Ледяная тень",     315, 957,2740, .18, .36, 7.2],
    ["Полый рыцарь",      92, 327,1260, .17, .25, 4.6],
    ["Левиафан",          57, 176, 510, .39, .28, 2.4],
    ["Глубинный угорь",  182, 525,1880, .57, .41,11.7],
    ["Рифовый охотник",  111, 684,1530, .53, .60, 7.8],
    ["Поющий кит",       126, 312, 750, .09, .11, 2.1],
    ["Грозовой орёл",    470,1070,2200, .17, .24, 7.2],
    ["Белая сова",       273, 388, 751, .08, .11, 2.2],
    ["Каменный ворон",   213, 719,1620, .86, .34, 3.8],
    ["Райская птица",    655,1280,3170, .09, .17,10.4],
    ["Лесной олень",     178, 455,1170, .19, .23, 3.9],
    ["Дикий кабан",      101, 555,1390, .83, .52, 4.7],
    ["Моховой медведь",   64, 244, 733, .96, .33, 8.0],
    ["Древень",           78, 195, 441, .65, .21, 3.8],
    ["Жаба-бык",          87, 181, 820, .24, .12, 2.9],
    ["Озёрный тритон",   334, 753,1680, .25, .18, 5.6],
    ["Древесная лягушка",735,1470,2980, .16, .15,15.2],
    ["Пещерная саламандра",160,502,1190,.62, .28, 8.7],
    ["Тираннозавр",       43, 338, 921, .93, .38, 3.2],
    ["Пернатый раптор",  246, 906,2110, .53, .28, 6.7],
    ["Длинношеий ящер",   79, 263, 475, .11, .13, 1.6],
    ["Птерозавр",        392, 816,2750, .39, .45, 8.8],
    ["Латунный страж",   127, 448, 932, .06, .08, 2.1],
    ["Паровой зверь",    218, 665,2180, .14, .74, 4.6],
    ["Боевой дрон",      101, 323, 938, .03, .17,28.0],
    ["Заводной паук",    328,1520,3150, .08, .14, 6.6],
    ["Грибной оракул",   142, 372, 810, .21, .29, 1.3],
    ["Кристальный змей", 498,1340,3420, .06, .20, 6.3],
    ["Щупальцевый ловец",116, 378, 699, .74, .44, 5.1],
    ["Звёздный скат",    156, 287, 993, .04, .09, 1.1]
  ];

  // Independent random streams keep gestures stable when blend and grain change.
  function random(seed) {
    let a = seed | 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      let z = imul(a ^ (a >>> 15), a | 1);
      z ^= z + imul(z ^ (z >>> 7), z | 61);
      return ((z ^ (z >>> 14)) >>> 0) / 2147483648 - 1;
    };
  }

  // Interpolate the two animals' variation streams as well as their anatomy.
  // Changing a donor at 0% or the original at 100% cannot change the output.
  function crossRandom(seed, other, blend) {
    const a = random(seed);
    if (!blend) return a;
    const b = random(other);
    return () => lerp(a(), b(), blend);
  }

  function bendAt(points, progress) {
    const u = unit(progress) * 8, k = min(7, floor(u));
    return lerp(points[k], points[k + 1], smooth(u - k));
  }

  // Map output time to source samples by integrating the instantaneous
  // pitch ratio. WSOLA first fills exactly that distance, so any pitch
  // envelope (including an upward glide) leaves the duration unchanged.
  function pitchedTake(src, n, grain, rng, points) {
    const path = new Float64Array(n);
    let distance = 0;
    for (let i = 0; i < n; i++) {
      path[i] = distance;
      distance += ratio(bendAt(points, (i + .5) / n));
    }
    const wave = stretch(src, Math.ceil(distance) + 1, grain, rng);
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const t = path[i], k = floor(t);
      out[i] = lerp(wave[k], wave[k + 1], t - k);
    }
    return out;
  }

  // Read only a bounded window around the strongest measured section. A long
  // user take with silence at its start must not turn a short roar silent.
  function prepare(input, frames, speed, bend, peakSpeed) {
    if (!input || input.length < 24) return null;
    const length = input.length;
    const span = min(length, SR * 8, max(SR, round(frames * speed * 3)));
    let begin = 0;
    if (span < length) {
      let best = -1;
      const stride = max(6, floor(length / 90000));
      for (let i = 0; i < length; i += 2400) {
        let energy = 0;
        for (let j = i, stop = min(length, i + 2400); j < stop; j += stride) {
          const s = value(input[j], 0);
          energy += s * s;
        }
        if (energy > best) {
          begin = clip(i - round(.33 * span), 0, length - span);
          best = energy;
        }
      }
    }
    const clean = new Float32Array(span);
    // DC rejection, plus an anti-alias low-pass before upward transposition.
    let dc = 0, y1 = 0, y2 = 0, x1 = 0, x2 = 0, sum = 0;
    const fastest = speed * (1 + abs(bend)) * peakSpeed;
    const omega = TAU * .405 / fastest;
    const a = sin(omega) * .707107;
    const b = (1 - cos(omega)) * .5 / (1 + a);
    const c = 2 * cos(omega) / (1 + a), d = (1 - a) / (1 + a);
    for (let i = 0; i < span; i++) {
      let s = clip(value(input[begin + i], 0), -1, 1);
      dc += .007 * (s - dc);
      s -= dc;
      if (fastest > 1.01) {
        const y = b * (s + 2 * x1 + x2) + c * y1 - d * y2;
        x2 = x1; x1 = s; y2 = y1; y1 = y; s = y;
      }
      clean[i] = s;
      sum += s * s;
    }
    if (sum / span < 1e-10) return null;
    if (speed === 1 && bend === 0) return clean;
    const src = new Float32Array(max(2, floor((span - 1) / speed)));
    for (let i = 0; i < src.length; i++) {
      // The sweep is tied to normalized progress, not the clip's duration.
      const progress = i / src.length;
      const t = min(span - 1.001, i * speed * (1 + bend * (1 - progress)));
      const k = floor(t);
      src[i] = clean[k] + (t - k) * (clean[k + 1] - clean[k]);
    }
    return src;
  }

  // Waveform-similarity overlap/add. Pitch comes from read speed, duration
  // from the distance between successive source windows, never from pitch.
  function stretch(src, n, grain, rng) {
    const m = src.length;
    if (m === n && grain === 0) return src;
    const out = new Float32Array(n);
    const hop = min(round(1368 - 1040 * grain), max(1, floor(m * .22)), floor(n / 3));
    if (hop < 12) {
      for (let i = 0; i < n; i++) out[i] = src[i % m];
      return out;
    }
    const radius = min(round(.78 * hop), 320);
    const span = 2 * hop;
    out.set(src.subarray(0, span));
    const scatter = grain * grain * min(.1 * m, 3800);
    const taps = new Int32Array(24);
    for (let k = 0; k < taps.length; k++)
      taps[k] = floor(hop * (k + .5 + .32 * sin(k * 13.7)) / taps.length);
    for (let start = hop; start + hop < n; start += hop) {
      const count = min(span, n - start);
      const rate = 1 + .046 * grain * grain * rng();
      const last = m - 2 - Math.ceil((count - 1) * rate);
      const center = clip(round(start * (m - span) / (n - span) + scatter * rng()), 0, last);
      let best = center, score = -2, norm = 1e-12;
      for (let k = 0; k < taps.length; k++) norm += out[start + taps[k]] ** 2;
      if (norm > 1e-8) {
        for (let pass = 0; pass <= 1; pass++) {
          const range = pass ? 9 : radius, step = pass ? 1 : 9;
          const lo = max(0, best - range), hi = min(last, best + range);
          for (let p = lo; p <= hi; p += step) {
            let dot = 0, energy = 1e-12;
            for (let k = 0; k < taps.length; k++) {
              const x = src[p + round(rate * taps[k])];
              dot += x * out[start + taps[k]];
              energy += x * x;
            }
            const match = dot / sqrt(energy * norm) - abs(p - center) * .00033;
            if (match > score) { score = match; best = p; }
          }
        }
      }
      const boost = 1.7 * (1 - rise((score - .42) * 1.9));
      const gain = 1 + .13 * grain * rng();
      for (let j = 0; j < count; j++) {
        const t = best + j * rate, k = floor(t);
        const x = (src[k] + (src[k + 1] - src[k]) * (t - k)) * gain;
        if (j < hop) {
          const w = smooth(j / (hop - 1));
          const old = out[start + j];
          out[start + j] = (old + (x - old) * w) / sqrt(1 - boost * w * (1 - w));
        } else out[start + j] = x;
      }
    }
    return out;
  }

  const secondaries = [.5, .50, .72, 1.43, 1.018, .665];
  // Additional resonator: frequency ratio, strength and index of phase
  // modulation. It shares the fold's jitter and can follow the articulation.
  const partials = [
    [1.834,.51, .67], [1.998,.84,.12], [.748,.32,1.93], [1.516,.78, .35],
    [2.161,.46, .42], [1.187,.27,2.1], [.500,.46, .71], [ .688,.42,2.24],
    [1.981,.72, .67], [1.751,.66,.35], [2.065,.6, .24], [1.420,.47,1.13],
    [ .5,  .52,1.55], [1.468,.37,1.4], [1.991,.72,.44], [1.273,.53,1.09],
    [1.414,.81,2.57], [2.026,.38,.72], [1.647,.79,3.8], [1.665,.73,3.16],
    [ .716,.64,1.38], [2.318,.61,.89], [.583,.38,1.54], [1.035,.85, .27]
  ];
  const secondaryRatio = id => id < 24 ? secondaries[id >> 2] : partials[id-24][0];
  // Both animals articulate the same gesture at their own blend of
  // modulation rates. Blending the control signals keeps one coherent voice.
  function articulate(out, idx, t, movement, wobble, lfo, repeated, amplitude, inflection, jaw) {
    const family = idx >> 2;
    let subRatio = secondaryRatio(idx);
    switch (family) {
      case 0:
        amplitude *= .93 + .07 * wobble;
        inflection += .86 * movement;
        break;
      case 1:
        inflection += 2.6 * sin(TAU * t) + .63 * wobble;
        amplitude *= .92 + .14 * wobble - .32 * repeated * exp(-98 * (t - .57) ** 2);
        break;
      case 2:
        jaw += .18 * wobble;
        amplitude *= .86 + .21 * wobble;
        break;
      case 3:
        amplitude *= (.15 + .85 * rise(.54 + .87 * lfo)) * (.68 + .32 * movement);
        inflection += 1.55 * lfo;
        break;
      case 4:
        subRatio += .013 * movement;
        inflection += 3.6 * sin(PI * t * 2.5);
        amplitude *= .88 + .10 * lfo;
        break;
      case 5:
        subRatio += .13 * movement;
        inflection += (idx === 23 ? 8.4 : 4.5) * sin(PI * t * 1.6);
        jaw += .18 * movement;
        break;
      default: {
        const valve = rise(.53 + .83*lfo);
        const syllable = rise(.48 + .68*movement);
        const sweep = sin(PI*t);
        switch (idx) {
          case 24: inflection += 7*sweep - 8*t + 1.8*wobble; jaw += .18*lfo; break;
          case 25: inflection += 2.2*movement - 2*valve; amplitude *= .26+.74*valve; jaw *= .61; break;
          case 26: inflection += 3*wobble - 4*syllable; amplitude *= .39+.61*valve; jaw += .19*lfo; break;
          case 27: inflection += 4.7*lfo + 4*movement; amplitude *= .3+.7*syllable; break;
          case 28: inflection += 9*rise(2*sweep-.58) + 2*wobble; jaw += .2*sweep; break;
          case 29: inflection += 4*valve - 3; amplitude *= .16+.84*valve; jaw -= .24*valve; break;
          case 30: inflection += 1.3*wobble - 4*sweep; jaw += .28*movement; break;
          case 31: inflection += 6*movement - 4*valve; amplitude *= .23+.77*valve**3; break;
          case 32: inflection -= 6*valve; amplitude *= .13+.87*valve; jaw += .4*valve-.19; break;
          case 33: inflection += 6*lfo - 4*movement; amplitude *= .17+.83*syllable; break;
          case 34: inflection += 2*lfo + 5*syllable; amplitude *= .1+.9*valve*syllable; break;
          case 35: inflection -= 5*valve; amplitude *= .3+.7*valve**2; jaw -= .22*wobble; break;
          case 36: inflection += 2*movement - 5*sweep; jaw += .24*sweep; amplitude *= .79+.21*valve; break;
          case 37: inflection += 5*valve - 4*movement; amplitude *= .42+.58*valve; jaw += .14*lfo; break;
          case 38: inflection += 3*lfo - 2*movement; jaw -= .26*wobble; break;
          case 39: inflection += 6*movement - 6*t + 3*lfo; jaw += .2*movement; break;
          case 40: inflection *= .47; jaw += .2*lfo; break;
          case 41: inflection += 6*sweep + lfo; amplitude *= .29+.71*valve; jaw += .28*lfo; break;
          case 42: inflection = .39*inflection + 3*sweep; amplitude *= .64+.36*valve; break;
          case 43: inflection += 9*syllable - 4; amplitude *= .08+.92*valve**4; jaw += .25*wobble; break;
          case 44: inflection += 2.8*movement - 3*lfo; jaw += .34*wobble; subRatio += .12*lfo; break;
          case 45: inflection += 1.25*lfo + 6*movement; subRatio += .12*wobble; break;
          case 46: inflection += 6*wobble - 5*valve; amplitude *= .27+.73*syllable; jaw += .28*lfo; break;
          case 47: inflection += 5*lfo + 2*movement; jaw -= .31*wobble; subRatio += .027*movement; break;
        }
      }
    }
    out[0] = amplitude; out[1] = inflection; out[2] = jaw; out[3] = subRatio;
  }

  function render(layer, recording, sustain = false) {
    const original = clip(round(value(layer.preset, 0)), 0, table.length - 1);
    const donor = clip(round(value(layer.donor, original)), 0, table.length - 1);
    const weight = donor === original ? 0 : knob(layer.morph, 0);
    const idx = weight === 1 ? donor : original;
    const blend = weight === 1 ? 0 : weight;
    const p = table[idx].slice(), q = table[donor];
    const third = geometric(1480 + .99 * p[3], 1480 + .99 * q[3], blend);
    if (blend) for (let k = 1; k < p.length; k++) p[k] = geometric(p[k], q[k], blend);
    const secondary = geometric(secondaryRatio(idx), secondaryRatio(donor), blend);
    const leftPartial = partials[idx-24], rightPartial = partials[donor-24];
    const amount = lerp(leftPartial?.[1] || 0, rightPartial?.[1] || 0, blend);
    const depth = lerp(leftPartial?.[2] || 0, rightPartial?.[2] || 0, blend);
    const aArt = new Float64Array(4), bArt = new Float64Array(4);
    const gestureDepth = knob(layer.gesture, 100);
    const chestTone = 2 * knob(layer.chest, 50) - 1;
    const double = knob(layer.split, 0);
    const offset = x => clip(value(x, 0), -12, 12);
    const points = Array.from({length: 9}, (_, k) => offset(layer.bend && layer.bend[k]));
    const curved = points.some(x => x !== 0);
    const n = round(SR * clip(value(layer.duration, 1.8), layer.source?.id?.startsWith("ui-") ? .05 : .2, 6));
    const seed = imul(round(value(layer.seed, 1)), 7919) + 17389 + 11939 * idx;
    const otherSeed = seed + 11939 * (donor - idx);
    const stream = salt => crossRandom(seed + salt, otherSeed + salt, blend);
    const size = knob(layer.size, 50) - .5;
    const pitch = clip(value(layer.pitch, 0), -24, 24);
    const formant = clip(value(layer.formant, 0), -12, 12);
    const power = knob(layer.power, 64), tension = knob(layer.tension, 46);
    const grit = knob(layer.roughness, 33), air = knob(layer.air, 16);
    const vibrato = knob(layer.vibrato, 20), grain = knob(layer.grain, 0);
    const breath = layer.action === "breath", attack = layer.action === "attack";
    const cry = layer.action === "cry", death = layer.action === "death";
    const anatomy = stream(0);
    const gesture = stream(317);
    const cycleNoise = stream(2051);
    const breeze = stream(3517);
    let mix = knob(layer.mix, 0);
    // Let animal and larynx articulate the same gesture. At 100% recording
    // we retain the source's native intonation and the user's pitch setting.
    const animate = 1 - rise((mix - .40) / .60);
    const take = stream(1921);
    const motion = breath ? -1.5 : attack ? 6.5 : cry ? 10.5 : death ? -3.7 : 0;
    const contour = breath ? .07 : attack ? .39 : cry ? -.18 : death ? .54 : .11;
    const speed = ratio(pitch - 10 * size + animate * (motion + 1.34 * take() + 2.9 * Math.log2(p[1] / 125)));
    const bend = animate * (contour + .094 * take()) * gestureDepth;
    const material = mix ? prepare(recording, n, speed, bend, ratio(max(0, ...points))) : null;
    const texture = !material ? null : curved ?
      pitchedTake(material, n, grain, stream(7229), points) : stretch(material, n, grain, stream(7229));
    if (!texture) mix = 0;
    const frames = new Float32Array(n);

    const scale = ratio(pitch - 10 * size + 1.12 * anatomy() + 2.1 * (power - .6));
    const f0 = p[1] * scale * (breath ? .84 : attack ? 1.2 : cry ? 1.63 : death ? .94 : 1);
    const tract = ratio(formant - 12 * size + 1.30 * anatomy());
    const low = p[2] * tract * ratio(offset(layer.f1)), mid = p[3] * tract * ratio(offset(layer.f2));
    const high = third * tract * ratio(offset(layer.f3));
    const rasp = unit(grit * (.39 + .92 * p[4]) * (1 + .12 * anatomy()));
    const rough = rasp * (.72 + .28 * power);
    const heavy = unit((185 - p[1]) / 125);
    const airBase = unit(.65 * p[5] ** 2 + air * (1 - .30 * p[5]));
    const asp = breath ? .87 + airBase * .13 : airBase;
    const pitchRise = 2.35 + gesture() * 1.65;
    const pitchFall = 4.25 + gesture() * 2.1;
    const callTime = .42 + .19 * gesture();
    const phase0 = gesture() * PI, phase1 = gesture() * PI;
    const modHz = p[6] * (1 + .14 * gesture());
    const repeated = .5 + .5 * gesture();
    const onset = attack ? min(.036, .007 * SR / n) :
      breath ? .20 : cry ? .045 : .095 + .038 * gesture() - .037 * power;
    const tail = death ? .51 : attack ? .26 : .70 + .115 * gesture();

    // State for coupled lower / upper vocal folds and pressure feedback.
    let phase = 0, partner = .014, sub = 0, lfoPhase = phase0;
    let jitter = 1, cycle = 1, swing = 1, instability = 0;
    let upperL = 0, upperR = 0, velL = 0, velR = 0;
    let flow = 0, reflux = 0, contact = 0, edgeLast = 0, softFlow = 0;
    let noiseLow = 0, noiseDark = 0, lowVoice = 0, slow = 0, flutter = 0;
    let z1 = 0, z2 = 0, a1 = 0, a2 = 0, b1 = 0, b2 = 0, c1 = 0, c2 = 0;
    let currentGain = 0, currentStep = 0, pressure = 0, prev = 0;
    let voiceEnergy = 0, sampleEnergy = 0, detail = 0, chest = 0;
    const asymmetry = .07 + rough * (.55 + .17 * anatomy());
    const coupling = (.049 - .036 * asymmetry) * (1 - .93 * double);
    const split = .001 + .066 * asymmetry ** 2;
    const bite = .30 + .54 * tension + .16 * power;
    const hpf = 1 - exp(-TAU * 35 / SR);
    const drive = .62 + .76 * power + .66 * rough;
    const bodyPole = 1 - exp(-TAU * clip(110 + 1.32 * f0, 175, 450) / SR);
    let body = 0;

    for (let i = 0; i < n; i += STEP) {
      const end = min(n, i + STEP), t = end / n, count = end - i;
      const center = sin(PI * t);
      slow = .94 * slow + .103 * gesture();
      flutter = .48 * flutter + .49 * gesture();
      lfoPhase += TAU * modHz * count / SR * (1 + .18 * sin(PI * t) + .43 * slow);
      const lfo = sin(lfoPhase);
      const wobble = .68 * lfo + .32 * sin(1.37 * lfoPhase + phase1);
      const movement = sin(4 * PI * t + phase0);
      const arc = sin(PI * t ** (.63 + callTime * .4));
      const accent = exp(-65 * (t - callTime) ** 2);
      let pressureEnv = rise(t / onset) * rise((1 - t) / (1 - tail));
      let inflection = pitchRise * arc - pitchFall * t + 1.28 * accent;
      let jaw = .16 + .58 * arc + .18 * accent + .10 * movement;
      let amplitude = .79 + .18 * accent + .09 * movement;
      let airFlow = asp;
      if (breath) {
        amplitude = .63 + .27 * sin(PI * (2.65 * t + .18)) + .07 * wobble;
        inflection = -1 + 1.6 * center - 4.2 * t;
        jaw = .20 + .29 * arc + .12 * movement;
      } else if (attack) {
        amplitude = .32 + .70 * exp(-3.9 * t) + .12 * sin(TAU * t);
        inflection = 6.5 * exp(-9 * t) - 7.5 * t + 1.9 * sin(PI * min(1, 4 * t));
        jaw = 1 - .83 * t;
        airFlow = unit(asp + .35 * exp(-18 * t));
      } else if (cry) {
        inflection += 6.5 * sin(PI * min(1, 1.50 * t)) - 2.8 * rise((t - .4) * 4);
        amplitude = .88 - .34 * exp(-160 * (t - callTime) ** 2);
        jaw = .68 + .27 * sin(PI * t * 1.55);
      } else if (death) {
        inflection = 3.4 * sin(PI * min(t * 3.5, 1)) - 15.0 * t ** 1.35;
        amplitude = .97 - .5 * t - .31 * exp(-130 * (t - .57) ** 2);
        jaw = .81 - .59 * t + .13 * movement;
        airFlow = asp + (1 - asp) * rise((t - .39) * 1.77);
      }
      articulate(aArt, idx, t, movement, wobble, lfo, repeated, amplitude, inflection, jaw);
      if (blend) {
        articulate(bArt, donor, t, movement, wobble, lfo, repeated, amplitude, inflection, jaw);
        for (let k = 0; k < 3; k++) aArt[k] = lerp(aArt[k], bArt[k], blend);
        aArt[3] = geometric(aArt[3], bArt[3], blend);
      }
      amplitude = aArt[0]; inflection = aArt[1]; jaw = aArt[2];
      let subRatio = aArt[3];
      if (gestureDepth < 1) {
        const held = rise(t * n / 540) * rise((1 - t) * n / 900);
        pressureEnv = lerp(held, pressureEnv, gestureDepth);
        amplitude = lerp(.84, amplitude, gestureDepth);
        jaw = lerp(.52, jaw, gestureDepth);
        airFlow = lerp(asp, airFlow, gestureDepth);
        subRatio = lerp(secondary, subRatio, gestureDepth);
        inflection *= gestureDepth;
      }
      // Classic layers retain their pitch and mouth motion in steady mode.
      const env = (layer.steady ? .84 : pressureEnv * max(.025, amplitude)) * (1 + .17 * vibrato * lfo);
      if (curved) inflection += bendAt(points, t);
      inflection += 2.6 * vibrato * wobble + (.32 + rough * 3.9) * slow + .49 * rough * flutter;
      const advance = clip(f0 * ratio(inflection), 20, 2600) / SR;
      if (i === 0) currentStep = advance;
      const deltaP = (advance - currentStep) / count;
      if (texture) {
        let energy = 0;
        for (let j = i; j < end; j++) energy += texture[j] * texture[j];
        const target = min(1.5, 5.0 * level(energy, count));
        detail += (target - detail) * (target > detail ? .34 : .07);
      }
      const gain = env * max(.22, 1 + rough * (.73 * slow + .19 * flutter)) *
        (1 + mix * .42 * (detail - .64));
      const deltaG = (gain - currentGain) / count;
      const stress = (.22 + .74 * env + .12 * slow) * (.51 + .87 * power);
      pressure += (stress - pressure) * (attack ? .42 : .18);
      const open = clip(.84 - .26 * tension - .13 * pressure + .035 * slow + .048 * airFlow, .38, .93);
      const closure = clip(open * (.45 - .21 * bite - .063 * pressure - .095 * rough), min(.24, advance * 3), .40);
      const riseL = max(.13, open - closure), riseR = riseL * (1 + .12 * asymmetry);
      const closeR = closure * (1 + .27 * asymmetry);
      const voiced = (1 - airFlow) * (.48 + .58 * pressure);
      const breathGain = (.014 + airFlow ** 1.5 * .79 + rough * .105) * (.54 + .46 * pressure);
      const springL = TAU * advance * (1.85 + 1.22 * tension + .26 * pressure);
      const springR = springL * (1 - .24 * asymmetry);
      const massL = 1 / (1 + 1.33 * springL + springL * springL);
      const massR = 1 / (1 + (1.33 + .29 * asymmetry) * springR + springR * springR);
      const closed = .044 + .16 * tension + .076 * power - .09 * airFlow;
      const derivative = min(160, closure / (advance * 1.50));
      const pole = 1 - exp(-TAU * clip(610 + 3.3 * f0 + 1300 * tension + 1800 * airFlow + 940 * rough, 850, 7100) / SR);
      // Parallel bandpass resonators. Widths grow with pressure and roughness.
      const w1 = TAU / SR * clip(low * (.78 + .45 * jaw + .11 * slow), 80, 3800);
      const w2 = TAU / SR * clip(mid * (1.12 - .27 * jaw + .08 * movement * gestureDepth), 250, 8000);
      const w3 = TAU / SR * clip(high * (.91 + .14 * jaw + .05 * slow), 840, 9350);
      const spread = 1 + .42 * rough + .15 * pressure;
      const aa = spread * sin(w1) / 6.8, ab = spread * sin(w2) / 8.1, ac = spread * sin(w3) / 10.1;
      const qa = aa / (1 + aa), qb = ab / (1 + ab), qc = ac / (1 + ac);
      const ka = 2 * cos(w1) / (1 + aa), kb = 2 * cos(w2) / (1 + ab), kc = 2 * cos(w3) / (1 + ac);
      // Weaker synchronisation lets the second fold drift down in pitch.
      // Pressure bends this second fundamental independently of the first.
      const partnerSpeed = 1 + split - double * (.35 + .078 * movement +
        .072 * slow + .036 * wobble - .067 * (pressure - .65));

      for (let j = i; j < end; j++) {
        currentStep += deltaP;
        currentGain += deltaG;
        const speed = currentStep * jitter;
        const sync = sin(TAU * (phase - partner)) * coupling;
        phase += speed * (1 - sync);
        partner += speed * (partnerSpeed + sync);
        sub += speed * subRatio;
        if (partner >= 1) partner--;
        if (sub >= 1) sub--;
        if (phase >= 1) {
          phase--;
          swing = -swing;
          instability = .61 * instability + .39 * cycleNoise();
          jitter = 1 + rough * (.119 * cycleNoise() + .056 * swing + .25 * heavy * instability);
          cycle = max(.2, 1 + rough * (.38 * cycleNoise() + .47 * swing + .67 * instability));
        }
        const left = phase < riseL ? smooth(phase / riseL) :
          phase < riseL + closure ? 1 - smooth((phase - riseL) / closure) : 0;
        const right = partner < riseR ? smooth(partner / riseR) :
          partner < riseR + closeR ? 1 - smooth((partner - riseR) / closeR) : 0;
        // Backward Euler for the coupled upper edges, including at high F0.
        const support = .63 + .52 * pressure - .065 * reflux;
        const lowerL = left * support * (.72 + .28 * cycle);
        const lowerR = right * support * (1 - .12 * asymmetry);
        const link = .065 * (upperR - upperL);
        velL = (velL + springL * springL * (lowerL - upperL + link + contact)) * massL;
        velR = (velR + springR * springR * (lowerR - upperR - link + contact)) * massR;
        upperL += velL;
        upperR += velR;
        const narrow = .5 * (lowerL + lowerR), upper = .5 * (upperL + upperR);
        const pinch = .5 * (narrow + upper - sqrt((narrow - upper) ** 2 + .0016)) - closed;
        contact = .32 * max(0, -pinch);
        const aperture = .5 * (pinch + sqrt(pinch * pinch + .001));
        const old = flow;
        flow += .64 * (aperture * sqrt(max(.05, pressure - .06 * reflux)) - flow);
        reflux += .055 * (flow + .21 * a1 - reflux);
        softFlow += .021 * (flow - softFlow);
        const edge = (flow - old) * derivative;
        const pulse = clip((.72 * edge + .28 * edgeLast) * (.58 + .42 * cycle), -1.6, 1.6);
        edgeLast = edge;
        const noise = breeze();
        noiseLow += .23 * (noise - noiseLow);
        noiseDark += .056 * (noiseLow - noiseDark);
        const turbulence = noiseDark * 2.25 + noiseLow * .85 + noise * (.14 + .14 * airFlow);
        let reed = pulse * (.19 + .52 * rough + .17 * bite) +
          (.42 - .17 * rough) * sin(TAU * phase) + (.17 + .34 * (1 - bite)) * (flow - softFlow) +
          (.044 + .12 * rough) * sin(TAU * sub);
        if (amount) {
          const modulator = sin(TAU * sub);
          // Limit the modulation at high notes before generating sidebands.
          const index = min(depth * (.48 + .63*pressure), .29 / (speed*subRatio));
          reed = lerp(reed, .46*sin(TAU*phase + index*modulator) + .21*modulator, amount);
        }
        if (double) reed += double * (.36 * sin(TAU * partner) + .23 * (right - left));
        const noiseJet = turbulence * (breathGain + (.14 + .41 * heavy + .12 * power) * rough * abs(pulse));
        let sample = texture ? texture[j] : 0;
        if (breath && texture) {
          chest += .18 * (sample - chest);
          sample -= animate * chest;
        }
        const excitation = voiced * reed + noiseJet + sample * mix * .40;
        const diff = excitation - z2;
        z2 = z1; z1 = excitation;
        const r1 = qa * diff + ka * a1 - (1 - 2 * qa) * a2;
        const r2 = qb * diff + kb * b1 - (1 - 2 * qb) * b2;
        const r3 = qc * diff + kc * c1 - (1 - 2 * qc) * c2;
        a2 = a1; a1 = r1; b2 = b1; b1 = r2; c2 = c1; c1 = r3;
        const direct = voiced * (.58 - .25 * rough) * reed + noiseJet * (.10 + .14 * airFlow);
        const v = direct + 1.85 * r1 + (.56 + .48 * bite + .38 * rough) * r2 +
          (.17 + .33 * rough + .4 * airFlow + .25 * bite) * r3;
        lowVoice += pole * (v - lowVoice);
        let throat = lowVoice * drive;
        if (chestTone) {
          body += bodyPole * (lowVoice - body);
          if (chestTone < 0) throat += chestTone * body * drive;
          else {
            const basal = sin(TAU * phase) + .36 * sin(2 * TAU * phase) +
              .27 * double * sin(TAU * partner);
            throat += chestTone * drive * (body * .83 + .84 * voiced * basal);
          }
        }
        const saturated = throat / sqrt(1 + throat * throat);
        prev += hpf * (saturated - prev);
        const a = (saturated - prev) * currentGain;
        frames[j] = a;
        voiceEnergy += a * a;
        if (texture) {
          const b = sample * (1 + animate * .93 * (env - 1));
          texture[j] = b;
          sampleEnergy += b * b;
        }
      }
    }

    // Equal-power crossfade with a common crest ceiling. No layer-by-layer
    // normalization in the caller is needed, and power remains audible.
    if (sampleEnergy < 1e-11) mix = 0;
    const vg = cos(.5 * PI * mix) * .165 / max(.002, level(voiceEnergy, n));
    const sg = sin(.5 * PI * mix) * .165 / max(.003, level(sampleEnergy, n));
    const attackFade = layer.steady || attack ? 48 : 96, releaseFade = layer.steady ? 72 : 360;
    let peak = 0, energy = 0;
    for (let j = 0; j < n; j++) {
      const x = frames[j] * vg + (texture ? texture[j] * sg : 0);
      const y = x / sqrt(1 + (.40 + .52 * power) * x * x) *
        (sustain ? 1 : rise(j / attackFade) * rise((n - 1 - j) / releaseFade));
      frames[j] = y;
      peak = max(peak, abs(y));
      energy += y * y;
    }
    const target = (.106 + .077 * power) * (breath ? .78 : attack ? .95 : 1);
    const gain = min(2, .75 / max(.001, peak), target / level(energy, n));
    for (let j = 0; j < n; j++) frames[j] *= gain;
    return frames;
  }
  globalThis.ForgeDSP = { render, presets: table.map(p => p[0]) };
})();
