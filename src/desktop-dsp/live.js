// MonsterForge Studio • pressure-driven voices, shared by AudioWorklet and export.
(() => {
  "use strict";
  const {PI, sin, cos, abs, exp, sqrt, min, max, floor, round, imul} = Math;
  const TAU = 2 * PI, SR = 24000;
  const clamp = (x, a = 0, b = 1) => max(a, min(x, b));
  const number = (x, fallback = 0) => Number.isFinite(x) ? x : fallback;
  const knob = (x, base = 50) => clamp(number(x, base) * .01);
  const ratio = st => 2 ** (st / 12);
  const smooth = x => x * x * (3 - 2 * x);
  const lerp = (a, b, t) => a + (b - a) * t;
  const index = x => clamp(round(number(x)), 0, profiles.length - 1);
  const F = "fold", J = "jet", S = "shell";

  // Mechanism, fundamental (or strikes/s), three resonances, reflection Hz,
  // damping, second oscillator ratio, jitter, attack/release/jaw (ms),
  // register pressure, pulsation Hz, turbulence, gain, brightness of source.
  const profiles = [
    [F, 54, 232, 530,1360,102,.61,1.063,.088,160,128,105,.63, 4.5, .76,1.25,.36], // Титан
    [S,4.6, 310, 674,1230, 89,.78, .727,.139, 94,157, 69,.72, 3.3, .46,3.54,.18], // Голем
    [F, 87, 427, 879,2010,141,.54, .762,.141, 72,105, 48,.56, 6.7,1.15,1.32,.56], // Тролль
    [F, 61, 190,1240,2480, 76,.81,1.018,.032,112,154, 76,.75, 2.8, .38,1.01,.22], // Страж
    [F, 91, 505,1050,1870,142,.64, .958,.074, 54, 87, 56,.53, 8.6, .83,1.27,.52], // Лев
    [J,167, 601,1410,2720,306,.64,2.018,.021, 48, 84, 37,.68, 5.3, .56,1.09,.76], // Волк
    [F,118, 362, 878,2340,189,.54,1.115,.102, 27, 55, 24,.48,17.1, .84,1.12,.82], // Пёс
    [F,195, 823,1560,2600,346,.56,1.321,.069, 32, 60, 29,.61, 9.8, .65,1.32,.89], // Гиена
    [F, 78, 344,1540,3060,178,.74, .641,.132, 71,102, 47,.61,13.2,1.63,1.14,.47], // Ящер
    [J,418,1250,3890,5670,541,.56,1.733,.047, 37, 91, 28,.81,19.5,2.33, .85,.15], // Кобра
    [F, 64, 478,1010,2160, 94,.72, .892,.097,115,142, 59,.71, 6.6,1.38,1.25,.41], // Дракон
    [S, 12, 731,2440,3450,387,.61,1.216,.256, 31, 78, 19,.59,10.3,1.61,3.39,.72], // Василиск
    [S,5.6,1100,2720,4870,439,.58,1.471,.121, 21, 33, 13,.64,13.6, .49,4.68,.74], // Скарабей
    [S, 49,1740,3780,5810,680,.79,1.012,.009, 25, 53, 16,.73,21.5, .31,2.35,.88], // Оса
    [S,7.8, 694,1570,2800,278,.72,1.490,.210, 39, 57, 19,.53, 6.0,1.00,3.85,.56], // Матка
    [S, 22,1510,3060,4550,538,.67,1.176,.068, 15, 41, 12,.38,12.7, .82,3.45,.96], // Цикадник
    [J,243, 577,1420,2870,346,.65,2.025,.009,109,123, 48,.61, 5.8, .38, .82,.87], // Плакальщица
    [J,265, 562,1030,1700,399,.76,1.511,.012, 88, 94, 40,.70, 5.1,1.00,1.09,.55], // Дух
    [J,369, 906,2260,3960,517,.78,1.992,.007, 47,112, 31,.57, 7.3, .58, .99,.92], // Тень
    [F, 93, 297,1250,2810,117,.83,1.027,.023, 69,121, 75,.72, 4.6, .54,1.07,.26], // Рыцарь
    [F, 51, 185, 509,1230, 69,.84, .669,.034,181,174,116,.69, 2.1, .68,1.04,.18], // Левиафан
    [J,181, 509,1820,2900,281,.71,1.366,.064, 51, 87, 44,.49,11.4,1.18, .89,.48], // Угорь
    [S, 10, 666,1460,2330,212,.81, .825,.332, 47, 76, 33,.54, 7.7,1.49,3.02,.37], // Охотник
    [J,126, 332, 767,1450,218,.77,2.007,.004,138,169, 82,.77, 2.5, .22,1.01,.80], // Кит
    [J,549,1080,2170,3840,648,.60,1.834,.021, 25, 77, 16,.61, 3.2, .87, .89,.86], // Орёл
    [J,287, 393, 786,1590,185,.73,1.998,.006, 69,117, 41,.87, 2.2, .28,1.03,.32], // Сова
    [F,204, 684,1585,3210,321,.58, .748,.126, 31, 54, 25,.33, 3.8, .88,1.30,.78], // Ворон
    [J,731,1256,2940,4540,911,.54,1.516,.008, 16, 43, 13,.53,10.4, .24,1.04,.91], // Райская птица
    [J,192, 449,1184,2500,386,.76,2.161,.015, 96,118, 52,.48, 3.8, .50, .98,.62], // Олень
    [F,106, 548,1340,2460,205,.57,1.187,.125, 35, 41, 32,.48, 4.7,1.31,1.19,.67], // Кабан
    [F, 68, 267, 765,1550,115,.71, .794,.183,127,132, 72,.58, 8.0,1.27,1.23,.33], // Медведь
    [S,3.8, 201, 446,1180, 76,.85, .688,.269, 88,167, 94,.65, 1.8, .46,3.38,.19], // Древень
    [F, 82, 178, 802,1540,132,.83,1.981,.028, 38, 84, 37,.58, 2.9, .40,1.08,.38], // Жаба
    [J,326, 740,1708,2900,487,.78,1.751,.018, 19, 57, 14,.72, 5.6, .39, .97,.55], // Тритон
    [J,688,1510,2930,4870,933,.63,2.065,.017, 16, 35, 12,.49,15.2, .33,1.09,.79], // Лягушка
    [S,8.7, 518,1170,2610,170,.82,1.420,.164, 37, 88, 52,.47, 3.1, .77,3.34,.40], // Саламандра
    [F, 45, 349, 936,1970, 68,.78,1.346,.162, 63,158, 84,.41, 3.2,1.31,1.32,.61], // Тираннозавр
    [F,249, 940,2070,3520,313,.55,1.468,.051, 21, 64, 18,.66, 6.7, .67,1.32,.93], // Раптор
    [J, 81, 259, 501,1290,108,.84,1.991,.007,193,201,125,.78, 1.6, .33,1.04,.59], // Длинношеий
    [J,399, 804,2560,4100,447,.70,1.273,.043, 54, 80, 38,.67, 8.8,1.05, .96,.74], // Птерозавр
    [F,127, 458, 965,2390,188,.87,1.414,.004, 47,183, 41,.68, 2.1, .12,1.05,.64], // Латунь
    [J,235, 622,2140,3880,294,.60,2.026,.018, 83,129, 25,.59, 4.6,2.47,1.01,.69], // Пар
    [J, 96, 334, 930,3020,117,.71,1.647,.003, 32, 63, 23,.49,28.0, .22,1.04,.86], // Дрон
    [S,6.6,1560,3090,6050,797,.80,1.665,.025, 15, 44, 13,.56, 7.3, .19,4.62,.87], // Паук
    [F,141, 373, 840,1640,194,.80, .716,.025,158,166, 97,.72, 1.3, .68,1.06,.22], // Оракул
    [J,566,1360,3250,5520,740,.86,2.318,.005, 67,164, 39,.64, 6.3, .47, .76,.90], // Змей
    [S,5.1, 393, 703,1620,132,.74, .583,.314, 54,108, 72,.58, 4.1,1.11,3.70,.23], // Ловец
    [J,149, 278,1015,2230,233,.84,1.035,.004,141,197,110,.63, 1.1, .27, .88,.68]  // Скат
  ];
  // Extra pitch movement from opening the jaw, in semitones. A whale bends
  // strongly with aperture while a hissing cobra hardly follows the jaw.
  const jawPitch = [0,-5,2,-1, -3,7,-2,5, -2,-5,1,3, 5,-3,0,2, 4,0,6,-3, -6,-3,7,10,
    8,-2,3,11, 6,-6,-2,3, -4,9,4,-7, 1,10,-7,6, 3,1,-1,5, -5,6,-8,12];
  // Pulsed airflow / grouped impacts are intrinsic to the creature.
  const pulses = [0,.45,.12,0, .23,.04,.16,.50, .33,.15,.09,.38, .20,.07,.07,.94, .08,0,.26,.09, .12,.44,.60,.02,
    .23,.29,.45,.42, .12,.63,.24,.21, .66,.45,.78,.28, .18,.51,.07,.27, .06,.31,.59,.22, .21,.13,.45,.19];
  const mechanism = id => profiles[index(id)][0];

  // Articulation at the control rate. A second, slower pulse lets a call
  // alternate syllables. Feed the resulting pitch, jaw and valve position
  // through the existing periodic control pass as well as the live monitor.
  function articulate(v, p, m) {
    const a = sin(v.wob), half = sin(.5*v.wob+.4), skew = sin(2*v.wob+.7);
    const lift = smooth(clamp(.5+.69*a)), accent = smooth(clamp(.5+.8*half));
    let pitch = 0, valve = 0, jaw = 0;
    switch (v.id) {
      case 24: pitch = 2.5*v.heat - 4.6*half + .63*skew; jaw = .14*a; break;
      case 25: pitch = 1.8*half - 2*lift; valve = .61*(1-lift); jaw = -.19*p; break;
      case 26: pitch = 4*skew - 2*lift; valve = .39*(1-accent); jaw = .22*a; break;
      case 27: pitch = 4.5*a + 4*half; valve = .48*(1-accent); jaw = .17*skew; break;
      case 28: pitch = 9*v.heat - 2 + 1.9*half; jaw = .18*v.heat; break;
      case 29: pitch = 2.9*lift - 1.7*half; valve = .44*(1-accent); jaw = -.28*lift; break;
      case 30: pitch = -3*v.heat + 1.2*skew; jaw = .23*half; break;
      case 31: pitch = 6*half + 3*skew; jaw = .24*a; break;
      case 32: pitch = -5*lift + 1.4*half; jaw = .32*lift - .12; valve = .31*(1-lift); break;
      case 33: pitch = 6*a - 3*half; valve = .55*(1-accent); jaw = .19*skew; break;
      case 34: pitch = -2.3*lift + 4*accent; valve = .93*(1-accent); break;
      case 35: pitch = -7*lift + 2.5*skew; jaw = -.26*a; break;
      case 36: pitch = 2.3*half - 5*v.heat; jaw = .22*v.heat; break;
      case 37: pitch = 5*lift - 4*half; valve = .4*(1-accent); jaw = .19*a; break;
      case 38: pitch = 4*a - 2*half; jaw = -.21*a; break;
      case 39: pitch = 3*skew + 5.1*half - 4*v.heat; jaw = .2*half; break;
      case 40: pitch = .29*a; jaw = .27*p-.16; break;
      case 41: pitch = 6.2*v.heat + a; valve = .62*(1-lift); jaw = .3*a; break;
      case 42: pitch = 3.4*v.heat + .21*skew; jaw = .15*half; break;
      case 43: pitch = 9*accent - 4; valve = .58*(1-lift); jaw = .24*skew; break;
      case 44: pitch = 2.8*skew - 3*half; jaw = .34*a; break;
      case 45: pitch = .32*a + 1.9*half; jaw = .29*skew; break;
      case 46: pitch = 7*skew - 5*lift; valve = .47*(1-accent); jaw = .28*half; break;
      case 47: pitch = 5*a + 2*skew; jaw = -.3*half; break;
    }
    v.tremoloTarget += (1-v.tremoloTarget)*valve;
    v.aperture = clamp(m+jaw);
    return ratio(pitch*(.35+.65*v.gesture));
  }

  // Rotating, damped resonator. Rotation preserves energy when retuned,
  // including when a live gesture makes large, rapid frequency changes.
  class Mode {
    constructor(rate) {
      this.rate = rate;
      this.x = this.y = 0;
    }
    tune(hz, width) {
      const omega = TAU * clamp(hz, 39, this.rate * .425) / this.rate;
      const r = exp(-PI * min(width, hz * .76) / this.rate);
      this.c = cos(omega) * r;
      this.s = sin(omega) * r;
      this.g = (1 - r) / r;
    }
    tick(input) {
      const x = this.x + input * this.g, y = this.y;
      this.x = this.c * x - this.s * y;
      this.y = this.s * x + this.c * y;
      return this.y;
    }
  }
  function random(seed) {
    let x = seed | 0 || 0x154ad6c9;
    return () => {
      x ^= x << 13;
      x ^= x >>> 17;
      x ^= x << 5;
      return x / 2147483648;
    };
  }
  function bendAt(points, progress) {
    const u = clamp(progress) * 8, k = min(7, floor(u));
    return lerp(points[k], points[k + 1], smooth(u - k));
  }
  class Voice {
    constructor(layer, id, rate, cycle) {
      const [native, base, f1, f2, f3, pipe, damping, partner, jitter, attack, release,
        jaw, threshold, wobble, noise, gain, brightness] = profiles[id];
      const forced = layer.mechanism;
      this.id = id;
      const type = this.type = [F, J, S].includes(forced) ? forced : native;
      this.rate = rate;
      this.length = round(rate * max(.001, number(layer.duration, 1.75)));
      this.cycle = cycle;
      const seed = imul(1 + round(number(layer.seed, 1)), 0x57c53a63) + imul(41 + id, 0x18b23f21);
      const shape = random(seed);
      this.noise = random(seed + 48191);
      this.jitter = random(seed + 198245);
      this.wind = random(seed + 42753);
      this.size = knob(layer.size) - .5;
      this.power = knob(layer.power, 72);
      this.grit = knob(layer.roughness, 33);
      this.tension = knob(layer.tension, 45);
      this.air = knob(layer.air, 15);
      this.vib = knob(layer.vibrato, 22);
      this.gesture = knob(layer.gesture, 100);
      this.steady = layer.steady === true;
      // The gesture can articulate the voice independently of level.
      this.drive = layer.action === "breath" ? .47 : .74;
      this.body = knob(layer.chest);
      this.split = knob(layer.split, 0);
      this.bend = Array.from({length: 9}, (_, k) => clamp(number(layer.bend && layer.bend[k]), -12, 12));
      const inertia = 2 ** ((knob(layer.inertia) - .5) * 3.25);
      const thresholdShift = (knob(layer.threshold) - .5) * .83;
      const cavity = knob(layer.cavity) - .5;
      this.up = clamp(threshold + thresholdShift, .13, .965);
      this.down = max(.055, this.up - .17 - attack * .00048);
      const pole = seconds => 1 - exp(-1 / (rate * seconds));
      this.kRise = pole(attack * .001 * inertia);
      this.kFall = pole(min(.292, release * .001 * inertia));
      this.kJaw = pole(jaw * .001 * sqrt(inertia));
      this.kHeat = pole(.035 + .015 * (1 - this.tension));
      this.kWhistle = pole(.028);
      this.kAir = pole(1 / 9960);
      this.kNoise = rate <= SR ? 1 : pole(1 / 71000);
      this.noiseGain = sqrt(rate / SR);
      this.kLow = pole(1 / 1850);
      this.kRefl = pole(1 / (13700 - 6900 * cavity));
      this.kDC = pole(1 / 138);
      this.kGate = pole(.004);
      this.kTap = pole(.007);
      const tuning = clamp(number(layer.pitch), -24, 24) - this.size * 11 + 1.64 * shape();
      const tract = ratio(clamp(number(layer.formant), -12, 12) - this.size * 12 + 1.55 * shape());
      const shift = x => ratio(clamp(number(x), -12, 12));
      // When forcing a mechanism, map note rates to plausible strike rates
      // and back. Keep the creature's own tract, timing and register.
      const equivalent = native === S ? 54 + base * 6 : base;
      const source = native === type ? base : type === S ? 3 + equivalent / 18 :
        type === J ? 75 + equivalent * .94 : 49 + equivalent * .40;
      this.base = source * ratio(tuning);
      this.low = f1 * tract * shift(layer.f1);
      this.mid = f2 * tract * shift(layer.f2);
      this.high = f3 * tract * shift(layer.f3);
      this.pipeHz = pipe * tract * ratio(-24 * cavity);
      this.damping = clamp(damping + .25 * cavity + .10 * (this.body - .5), .28, .897);
      this.echoGain = (.54 + .47 * cavity) * (.58 + .84 * this.body);
      this.partner = native === type ? partner : type === J ? 1.49 + .19 * brightness :
        type === F ? .98 + .092 * brightness : partner;
      this.irregular = (native === type ? jitter : type === F ? .082 : type === S ? .18 : .021) *
        (.17 + 2.42 * this.grit);
      this.lfoHz = wobble * (1 + shape() * .13);
      this.jawPitch = jawPitch[id];
      this.pulses = pulses[id];
      this.strikeDust = id === 13 ? .17 : id === 1 ? .5 : 1;
      this.dust = noise * (.38 + 2.53 * this.air + .65 * this.grit);
      this.gain = (native === type ? gain : type === S ? 3.48 : type === J ? .81 : 1.27) *
        (.78 + .31 * this.power);
      this.bright = clamp(brightness + .43 * (this.tension - .45));
      this.decay = exp(-(114 + 234 * this.bright + 52 * this.tension) / rate);
      if (id >= 24) {
        // Long, hollow knocks in wood; wet, slack membrane in amphibians;
        // sharp paired ratchet ticks in metal. Switched mechanisms inherit it.
        const material = id >> 2;
        this.decay = exp(-([280,57,132,225,465,105][material-6]+65*this.tension)/rate);
        this.strikeDust = [.48,.47,.29,.83,.17,.65][material-6];
        this.afterstrike = lerp([0,.14,.29,0,.72,.44][material-6], 1, this.split);
      }
      this.r1 = new Mode(rate);
      this.r2 = new Mode(rate);
      this.r3 = new Mode(rate);
      this.pipe = new Float32Array(2 ** Math.ceil(Math.log2(rate / 17 + 4)));
      this.mask = this.pipe.length - 1;
      this.push = this.p = this.heat = this.surge = this.gate = 0;
      this.open = this.m = .3;
      this.ptr = this.age = this.lagged = this.last = this.tap = 0;
      this.alt = this.dt = 1;
      this.a = this.b = this.grain = this.ring = this.drift = 0;
      this.wob = PI * shape();
      this.volume = this.lo = this.whistle = this.hiss = this.hit = this.buzz = 0;
      this.white = this.tremolo = 0;
      this.echoHit = this.echoRing = this.increment = 0;
      this.block = max(1, round(rate * .001));
      this.left = 0;
    }
    set(p, m) {
      this.push = clamp(number(p));
      this.open = clamp(number(m, .3));
      // Begin at the first control point, including in the real-time monitor.
      // Subsequent moves still use the creature's own attack and inertia.
      if (this.steady && !this.age && !this.cycle) {
        this.p = this.push;
        this.m = this.open;
        const pressure = lerp(.59, this.p, this.gesture);
        this.heat = this.surge = pressure > this.up ? 1 : 0;
        this.gate = clamp((this.p - .01) * 23);
        this.whistle = 1;
      }
    }
    control() {
      // At minimum expression the player retains amplitude and the gate.
      // Bend stays independent of gesture so a drawn melody is always heard.
      const p = lerp(.59, this.p, this.gesture);
      let m = lerp(.5, this.m, this.gesture);
      if (p > this.up) this.surge = 1;
      else if (p < this.down) this.surge = 0;
      const t = this.age / this.length;
      const tune = ratio(bendAt(this.bend, t));
      this.drift = .953 * this.drift + .047 * this.wind();
      this.wob += TAU * this.block / this.rate * this.lfoHz * (.65 + .52 * m + .15 * p);
      const wob = sin(this.wob) + .4 * sin(1.7 * this.wob + .7);
      let f = this.base * tune * ratio(this.jawPitch * (m - .5)) *
        (1 + .11 * this.vib * wob + (.065 + .59 * this.grit) * this.drift);
      this.buzz = sin(1.52 * this.wob);
      this.tremoloTarget = this.pulses * (1 - smooth(clamp(.56 + .75 * sin(this.wob))));
      if (this.id >= 24) {
        f *= articulate(this,p,m);
        m = this.aperture;
      }
      const spread = .77 + .59 * this.grit + .15 * this.air;
      const energy = .84 + .23 * this.power;
      let hz;
      if (this.type === F) {
        hz = f * (.89 + .83 * p + .21 * m + .27 * this.vib * this.buzz + 1.82 * this.grit * this.drift);
        this.r1.tune(this.low * (.74 + .9 * m + .058 * wob), spread * (81 + 42 * p));
        this.r2.tune(this.mid * (1.11 + .73 * m), spread * (121 + 104 * p));
        this.r3.tune(this.high * (.93 + .48 * m), spread * 251);
      } else if (this.type === J) {
        hz = f * (.73 + .3 * p + .35 * m + (.28 + .24 * this.bright) * this.heat + .21 * this.vib * wob);
        this.r1.tune(this.low * (.84 + .55 * m), spread * 86);
        this.r2.tune(this.mid * (1.4 - .414 * m), spread * 158);
        this.r3.tune(this.high * (1 + .32 * m), spread * 390);
      } else {
        hz = f * (.7 + 1.85 * p + 2.72 * this.heat * p);
        this.r1.tune(this.low * (.60 + .64 * m), spread * (25 + 20 * p));
        this.r2.tune(this.mid * (.67 + .55 * m), spread * (65 + 44 * p));
        this.r3.tune(this.high * (1 + .26 * m), spread * 160);
        this.ringStep = clamp(this.low * (.96 + .88 * m) * sqrt(tune), 69, this.rate * .18) * TAU / this.rate;
      }
      const next = clamp(hz * energy, this.type === S ? 1.4 : 20, this.type === S ? 640 : this.rate * .092) / this.rate;
      // Start a percussive voice just past the 2 ms anti-click ramp.
      // Waiting an entire strike period can cost the first 200 ms.
      if (this.steady && this.type === S && !this.age && !this.cycle && this.gate)
        this.a = max(0, 1 - next * this.rate * .002);
      if (!this.increment) this.increment = next;
      this.delta = (next - this.increment) / this.block;
      this.tapTarget = this.rate / clamp(this.pipeHz * (.93 + .26 * m + .024 * wob), 18, this.rate * .24);
      if (!this.tap) this.tap = this.tapTarget;
      this.splitRatio = this.partner + .056 * this.drift + .016 * this.heat +
        this.split * (-.36 + .087 * this.buzz + .074 * p);
      this.splitRatio = clamp(this.splitRatio, .28, 2.35);
    }
    tick() {
      if (!this.left) {
        this.control();
        this.left = this.block;
      }
      this.left--;
      this.age++;
      if (this.cycle && this.age >= this.length) this.age = 0;
      this.p += (this.push - this.p) * (this.push > this.p ? this.kRise : this.kFall);
      this.m += (this.open - this.m) * this.kJaw;
      const p = lerp(.59, this.p, this.gesture), m = lerp(.5, this.m, this.gesture);
      const gatePressure = this.steady ? this.push : this.p;
      this.gate += (clamp((gatePressure - .01) * 23) - this.gate) * this.kGate;
      this.heat += (this.surge - this.heat) * this.kHeat;
      // Separate random streams keep the pitch gesture and cycle variations
      // independent of the number of noise samples at the device rate.
      this.white += this.kNoise * (this.noise() * this.noiseGain - this.white);
      const noise = this.white;
      this.hiss += this.kAir * (noise - this.hiss);
      this.lo += this.kLow * (this.hiss - this.lo);
      const puff = (.17 * noise + .52 * this.hiss + this.lo) * this.dust;
      this.increment += this.delta;
      const inc = this.increment * this.dt;
      this.a += inc;
      this.b += inc * (this.splitRatio - (this.type === F ?
        .019 * (1 - this.split) * sin(TAU * (this.b - this.a)) : 0));
      const pulse = this.a >= 1;
      if (pulse) {
        this.a--;
        this.alt = -this.alt;
        this.dt = clamp(1 + this.irregular * (.56 + .95 * p) * this.jitter(), .42, 1.57);
        this.grain = this.jitter();
      }
      const second = this.b >= 1;
      if (second) this.b--;
      let out;
      if (this.type === F) {
        // Two weakly coupled folds. As pressure crosses the upper threshold,
        // alternating closures bring out a lower, gravelly register.
        const width = clamp(.79 - .27 * p - .27 * this.tension + .18 * this.grit * this.grain, .24, .93);
        const edge = this.a < width ? sin(TAU * (this.a / width) ** (1.39 + .58 * this.bright)) : 0;
        const pair = this.b < .56 ? sin(TAU * (this.b / .56) ** 1.45) : 0;
        const contact = (.68 * edge + (.34 + .29 * this.split) * pair) *
          (1 + .4 * this.grit * this.grain + (.33 + .89 * this.grit) * this.heat * this.alt);
        const base = sin(TAU * this.a) + this.split * .46 * sin(TAU * this.b);
        const x = (contact + (.06 + .50 * this.body) * base) * (1 - .63 * this.air) +
          (.092 + .74 * abs(contact) + .09 * p + .21 * this.air) * puff;
        out = .32 * x + (1.12 + .72 * this.body) * this.r1.tick(x) +
          (.53 + .46 * m) * this.r2.tick(x) + (.61 + .75 * this.bright) * this.r3.tick(x);
      } else if (this.type === J) {
        // A turbulent jet starts to whistle, then changes register. The
        // return threshold is lower, so releasing follows a different path.
        // Do not fade the jet in and out again as pressure changes.
        this.whistle += this.kWhistle * ((this.steady ? 1 : clamp((p - .11) * 3)) - this.whistle);
        const harmonic = sin(TAU * this.b + this.lo * (.32 + this.grit));
        const whistle = sin(TAU * this.a + (.075 + .24 * this.tension + .18 * this.grit) *
          harmonic + this.lo * (.11 + 1.34 * this.grit));
        const stream = whistle * (.56 + .33 * this.vib * this.buzz + .19 * (this.body - .5)) +
          (.046 + .22 * this.heat + .36 * this.split) * harmonic;
        const x = puff * (.87 - .48 * this.whistle + .25 * this.air) +
          this.whistle * (.56 + .91 * this.bright) * (1 - .69 * this.air) * stream;
        out = .44 * x + (.63 + .59 * this.body) * this.r1.tick(x) +
          .76 * this.r2.tick(x) + .84 * this.r3.tick(x);
      } else {
        // Each impact excites a pitched, rapidly decaying shell. Splitting
        // adds an independently moving train of secondary mandible strikes.
        if (pulse) {
          this.hit = 1;
          this.volume = (.77 + .22 * this.grain) * (1 + .25 * this.alt);
          this.ring = 0;
        }
        const strike = this.id >= 24 ? this.afterstrike : this.split;
        if (second && strike) {
          this.echoHit = strike;
          this.echoRing = 0;
        }
        this.ring += this.ringStep * (1 + (1.03 + .71 * this.tension) * this.hit);
        this.echoRing += this.ringStep * (.71 + .92 * this.echoHit);
        const knock = (sin(this.ring) + (.39 + .79 * this.grit + .32 * this.air) * this.strikeDust * noise) *
          this.hit * this.volume + .72 * this.echoHit * sin(this.echoRing);
        this.hit *= this.decay;
        this.echoHit *= this.decay;
        const trill = .69 + .31 * sin(this.wob * 1.93 + this.grain * .33);
        const x = knock * (.83 + .24 * m) * trill + (.054 + .21 * this.air) * puff;
        out = .47 * x + (2.12 + 1.73 * this.body) * this.r1.tick(x) +
          2.63 * this.r2.tick(x) + 1.98 * this.r3.tick(x);
      }
      // Reuse the two phase-locked trajectories for secondary resonances:
      // no free-running oscillator that could click at a loop boundary.
      if (this.id >= 24 && this.type !== S) {
        switch (this.id) {
          case 24: // Two edges of the syrinx in a sharp, strained call
            out += .14*sin(TAU*this.b + .98*p*sin(TAU*this.a));
            break;
          case 25: // Round, quiet hoot
            out = .63*out + .21*sin(TAU*this.a);
            break;
          case 30: case 36: // Alternating closures of the heavy outer folds
            if (this.type === F) out += (.16 + .26*this.heat)*this.alt*sin(PI*this.a);
            break;
          case 32: // Inflating vocal sac
            out = .74*out + (.22 + .26*m)*sin(TAU*this.a + .43*sin(TAU*this.b));
            break;
          case 34: // Short, hollow chirps
            out = .53*out + .21*sin(TAU*this.a + .22*sin(TAU*this.b));
            break;
          case 40: // Inharmonic brass partials emerge with pressure
            out = .61*out + .33*sin(TAU*this.a + (.7 + 1.53*p)*sin(TAU*this.b));
            break;
          case 41:
            out = .76*out + .13*puff*(1 + .68*p);
            break;
          case 42: // Rotor-driven sidebands
            out = out*(.84 + .61*sin(TAU*this.b)) + .15*sin(TAU*(this.a+this.b));
            break;
          case 44:
            out = .71*out + .23*sin(TAU*this.b + .78*sin(TAU*this.a));
            break;
          case 45: // Glass overtones
            out = .45*out + .25*sin(TAU*this.b) + .13*sin(TAU*(this.a + this.b));
            break;
          case 47: // Slow beating between nearly matched notes
            out = .56*out + .26*sin(TAU*this.b) + .13*sin(TAU*this.a);
            break;
        }
      }
      // A low-passed reflection moves through a variable-length cavity.
      // Smooth the tap itself so retuning never jumps between read heads.
      this.tap += this.kTap * (this.tapTarget - this.tap);
      const where = this.ptr - this.tap, at = floor(where);
      const echo = lerp(this.pipe[at & this.mask], this.pipe[(at + 1) & this.mask], where - at);
      this.lagged += this.kRefl * (echo - this.lagged);
      this.tremolo += this.kGate * (this.tremoloTarget - this.tremolo);
      out *= (1 - this.tremolo) * (1 + .46 * this.pulses);
      const drive = this.steady ? this.drive : this.p;
      this.pipe[this.ptr] = .59 * out * drive + this.lagged * this.damping;
      this.ptr = (this.ptr + 1) & this.mask;
      const z = this.gain * (.77 * drive * out + this.echoGain * this.lagged) * this.gate;
      this.last += this.kDC * (z - this.last);
      const clean = z - this.last;
      return .77 * clean / sqrt(1 + clean * clean);
    }
    render(buffer) {
      for (let i = 0; i < buffer.length; i++) buffer[i] = this.tick();
    }
  }

  // Morph both excitation and resonances when crossing mechanisms.
  // Endpoints bypass the mixer completely, including each animal's seed.
  class Pair {
    constructor(a, b, weight) {
      this.a = a; this.b = b;
      this.left = cos(.5 * PI * weight);
      this.right = sin(.5 * PI * weight);
    }
    set(p, m) { this.a.set(p, m); this.b.set(p, m); }
    tick() {
      const x = this.left * this.a.tick() + this.right * this.b.tick();
      const excess = max(0, abs(x) - .77);
      return excess ? Math.sign(x) * (.77 + .12 * excess / (.12 + excess)) : x;
    }
    render(buffer) {
      for (let i = 0; i < buffer.length; i++) buffer[i] = this.tick();
    }
  }
  function make(layer, rate, cycle) {
    const id = index(layer.preset), donor = index(number(layer.donor, id));
    const weight = knob(layer.morph, 0);
    if (!weight || donor === id) return new Voice(layer, id, rate, cycle);
    if (weight === 1) return new Voice(layer, donor, rate, cycle);
    return new Pair(new Voice(layer, id, rate, cycle), new Voice(layer, donor, rate, cycle), weight);
  }
  function create(layer, rate = SR) {
    return make(layer, rate, false);
  }
  function render(layer, seam = false) {
    const length = max(1, round(SR * number(layer.duration, 1.75)));
    const voice = make(layer, SR, seam);
    const out = new Float32Array(length);
    const path = layer.path && layer.path.length ? layer.path : [[0, .75, .5], [1, .75, .5]];
    for (let pass = seam ? -1 : 0; pass <= 0; pass++) {
      let k = 0;
      for (let i = 0; i < length; i++) {
        const t = i / max(1, length - 1);
        while (k + 1 < path.length && path[k + 1][0] <= t) k++;
        const a = path[k], b = path[k + 1] || a;
        const u = b === a ? 0 : clamp((t - a[0]) / (b[0] - a[0]));
        voice.set(lerp(a[1], b[1], u), lerp(a[2], b[2], u));
        out[i] = voice.tick();
      }
    }
    if (!seam) {
      const fadeIn = min(layer.steady ? 48 : 96, length);
      const fadeOut = min(layer.steady ? 72 : 336, length);
      for (let i = 0; i < fadeIn; i++) out[i] *= smooth(i / fadeIn);
      for (let i = 0; i < fadeOut; i++) out[length - i - 1] *= smooth(i / fadeOut);
    }
    return out;
  }
  // Loop mode closes the sources *before* exciting the tract. Overlapping
  // arbitrary PCM would otherwise create an audible second whistle or an
  // extra row of shell strikes, even with perfectly smooth pressure curves.
  function targets(layer, n) {
    const path = layer.path && layer.path.length ? layer.path : [[0, .75, .5], [1, .75, .5]];
    const p = new Float32Array(n), m = new Float32Array(n);
    for (let i = 0, k = 0; i < n; i++) {
      const t = i / n;
      while (k + 1 < path.length && path[k + 1][0] <= t) k++;
      const a = path[k], b = path[k + 1] || a;
      const u = a === b ? 0 : clamp((t - a[0]) / (b[0] - a[0]));
      p[i] = clamp(lerp(a[1], b[1], u));
      m[i] = clamp(lerp(a[2], b[2], u));
    }
    return {p, m};
  }

  // Control frames straddle the join. Run the register and pressure model
  // round the same path first so hysteresis and slow inertia can settle.
  function periodicControls(v, path, width) {
    const n = path.p.length, steps = max(1, round(n / v.block));
    const half = min(floor(steps / 2), max(1, round(width * steps / (2 * n))));
    const frames = [];
    const warm = max(steps, Math.ceil(2200 / steps) * steps);
    for (let j = -warm - half; j < steps + half; j++) {
      const k = (j + warm * 2) % steps;
      const first = floor(k * n / steps), last = floor((k + 1) * n / steps);
      v.age = first;
      v.increment = 0;
      v.control();
      if (j >= -half) {
        frames.push({
          first, last, p:v.p, m:v.m, heat:v.heat, surge:v.surge, wob:v.wob,
          data:[v.increment, v.splitRatio, v.tapTarget, v.tremoloTarget, v.buzz, v.ringStep || 0,
            v.r1.c, v.r1.s, v.r1.g, v.r2.c, v.r2.s, v.r2.g, v.r3.c, v.r3.s, v.r3.g]
        });
      }
      for (let i = first; i < last; i++) {
        v.p += (path.p[i] - v.p) * (path.p[i] > v.p ? v.kRise : v.kFall);
        v.m += (path.m[i] - v.m) * v.kJaw;
        v.heat += (v.surge - v.heat) * v.kHeat;
      }
    }
    // Blend adjacent *drives*, never two waveforms. The midpoint between
    // consecutive samples is the join. The first and last weights have
    // zero slope. Resonator rotations stay inside the unit disc.
    for (let k = 0; k < 2 * half; k++) {
      const a = frames[steps + k].data, b = frames[k].data;
      const dest = k < half ? a : b;
      const weight = smooth((k + .5) / (2 * half));
      for (let j = 0; j < dest.length; j++) dest[j] = lerp(a[j], b[j], weight);
    }
    if (v.type === S && half) {
      // Trill is evaluated directly from wob in Voice.tick.
      const turns = (frames[half + steps].wob - frames[half].wob) * 1.93 / TAU;
      const correction = (round(turns) - turns) * TAU / 1.93;
      for (let i = 0; i < steps; i++) frames[half + i].wob += correction * i / steps;
    }
    return frames.slice(half, half + steps);
  }

  // Place whole periods of both oscillators inside the exact sample count.
  // Alternating closures require an even number of primary periods. Vary
  // the timing of individual closures with circular, seeded jitter.
  function periodicPitch(v, frames, n, seed) {
    let turns = 0;
    for (let k = 0; k < frames.length; k++) {
      const f = frames[k], next = frames[(k + 1) % frames.length];
      turns += .5 * (f.data[0] + next.data[0]) * (f.last - f.first);
    }
    const steps = v.type === F ? 2 : 1;
    const count = max(steps, round(turns / steps) * steps);
    const rng = random(seed + 9151);
    const jitter = new Float64Array(count + 1);
    for (let i = 0; i < count; i++) jitter[i] = rng() * min(.225, .81 * v.irregular);
    jitter[count] = jitter[0];
    const pos = new Float64Array(n), pair = new Float64Array(n);
    let phase = 0, previous = jitter[0], second = 0;
    const coupling = v.type === F ? .019 * (1 - v.split) : 0;
    for (let k = 0; k < frames.length; k++) {
      const frame = frames[k], a = frame.data, b = frames[(k + 1) % frames.length].data;
      for (let i = frame.first; i < frame.last; i++) {
        const u = (i - frame.first + .5) / (frame.last - frame.first);
        phase += lerp(a[0], b[0], u) * count / turns;
        const t = min(count - 1, floor(phase));
        const current = phase + lerp(jitter[t], jitter[t + 1], phase - t);
        const inc = current - previous;
        const speed = lerp(a[1], b[1], u) - coupling * sin(TAU * (second - current));
        pos[i] = inc;
        pair[i] = speed;
        second += inc * speed;
        previous = current;
      }
    }
    const correction = max(1, round(second)) / second;
    for (let i = 0; i < n; i++) pair[i] *= correction;
    return {pos, pair, coupling};
  }

  function loopVoice(layer, id, path, width) {
    const n = path.p.length;
    const v = new Voice(layer, id, SR, true);
    const frames = periodicControls(v, path, width);
    const seed = imul(1 + round(number(layer.seed, 1)), 0x57c53a63) + imul(41 + id, 0x18b23f21);
    const pitch = periodicPitch(v, frames, n, seed);
    const out = new Float32Array(n);
    const warm = max(1, Math.ceil(SR * .43 / n));
    // Run the unmodified audio model continuously. Excitation is periodic,
    // while delays, chamber energy, air filters and DC rejection all carry
    // through the boundary. The last pass removes any settling residual.
    for (let pass = -warm; pass <= 1; pass++) {
      v.noise = random(seed + 48191);
      v.jitter = random(seed + 198245);
      v.a = .381;
      v.b = .223;
      v.alt = 1;
      v.age = 0;
      v.left = n + 1; // supply the periodic controls instead of a fresh LFO
      v.delta = 0;
      const end = pass === 1 ? width : n;
      for (const f of frames) {
        if (f.first >= end) break;
        const d = f.data;
        v.p = f.p; v.m = f.m; v.heat = f.heat; v.surge = f.surge; v.wob = f.wob;
        v.tapTarget = d[2]; v.tremoloTarget = d[3]; v.buzz = d[4]; v.ringStep = d[5];
        v.r1.c = d[6]; v.r1.s = d[7]; v.r1.g = d[8];
        v.r2.c = d[9]; v.r2.s = d[10]; v.r2.g = d[11];
        v.r3.c = d[12]; v.r3.s = d[13]; v.r3.g = d[14];
        for (let i = f.first, stop = min(end, f.last); i < stop; i++) {
          v.push = path.p[i]; v.open = path.m[i];
          v.increment = pitch.pos[i]; v.dt = 1;
          // The coupling term is already included in the closed trajectory.
          v.splitRatio = pitch.pair[i] + pitch.coupling * sin(TAU * (v.b - (v.a + v.increment)));
          const x = v.tick();
          if (pass === 0) out[i] = x;
          else if (pass === 1) out[i] = lerp(x, out[i], smooth(i / width));
        }
      }
    }
    return out;
  }

  // Closed gesture and bend in, exactly round(24000 * duration) samples out.
  // ms sets the span for reconciling the two control trajectories, capped
  // at 70% of the phrase. Play this buffer as-is without another crossfade.
  // A finite cycle quantizes mean frequency to 1/duration Hz (twice that
  // for alternating folds), most noticeable on very short, low notes.
  function loop(layer, ms = 160) {
    const n = max(1, round(SR * number(layer.duration, 1.75)));
    const width = max(1, min(round(n * .7), round(clamp(number(ms, 160), 10, 2000) * SR / 1000)));
    const path = targets(layer, n);
    const id = index(layer.preset), donor = index(number(layer.donor, id));
    const weight = knob(layer.morph, 0);
    if (!weight || donor === id) return loopVoice(layer, id, path, width);
    if (weight === 1) return loopVoice(layer, donor, path, width);
    const a = loopVoice(layer, id, path, width), b = loopVoice(layer, donor, path, width);
    const left = cos(.5 * PI * weight), right = sin(.5 * PI * weight);
    for (let i = 0; i < n; i++) {
      const x = left * a[i] + right * b[i];
      const excess = max(0, abs(x) - .77);
      a[i] = excess ? Math.sign(x) * (.77 + .12 * excess / (.12 + excess)) : x;
    }
    return a;
  }
  globalThis.LiveDSP = {create, render, mechanism, loop, count: profiles.length};
})();
