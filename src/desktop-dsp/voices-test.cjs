"use strict";
// node voices-test.cjs — no audio device or installed browser required.
const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const {join} = require("node:path");
const {runInNewContext} = require("node:vm");
require("./dsp.js");
require("./live.js");
assert.equal(LiveDSP.count, 48);
assert.equal(ForgeDSP.presets.length, LiveDSP.count);
assert.equal(new Set(ForgeDSP.presets).size, LiveDSP.count);

// Float32 fingerprints captured in Node 24.14.1 x64 before extending the
// catalogue. Include a recording, morph, bend, movement and two sample rates.
const {createHash} = require("node:crypto");
const legacy = [];
const sample = Float32Array.from({length: 8121}, (_,i) => ((i * 73 + (i*i>>4)) & 511) / 512 - .5);
const path = [[0,.21,.23],[.16,.65,.24],[.31,.91,.79],[.54,.6,.93],[.8,.56,.58],[1,.21,.23]];
for (const mode of ["classic", "live", "loop", "monitor"]) {
  const digest = createHash("sha256");
  for (let preset = 0; preset < 24; preset++) {
    for (const morph of [0, 37]) {
      const layer = {preset, seed:1458+preset, donor:(preset+7)%24, morph, path, duration:.237,
        action:["growl","attack","cry","death","breath"][preset%5], mix:22, pitch:-3, split:29,
        bend:[0,1,3,6,2,-1,-3,1,0], f1:-2, roughness:28, power:65};
      let y;
      if (mode === "classic") y = ForgeDSP.render(layer, sample);
      if (mode === "loop") y = LiveDSP.loop(layer, 75);
      if (mode === "live") y = LiveDSP.render(layer);
      if (mode === "monitor") {
        const voice = LiveDSP.create(layer, 48000);
        y = new Float32Array(6144);
        for (let k=0; k<6; k++) {
          voice.set(path[k][1],path[k][2]);
          voice.render(y.subarray(k*1024,(k+1)*1024));
        }
      }
      digest.update(y);
    }
  }
  legacy.push(digest.digest("hex"));
}
assert.deepEqual(legacy, [
  "7524f9839df6cee42344d43027d6c951d399fd99035f9fc45b0cde0c96279dbc",
  "059ce4c526f8f7f7610a282ba739f48ba0de2871b21982be721d4ea83c4c9cbd",
  "91171aaef10309e503f1477ecba891aefdca15fe8455f2707bc1514101a00b0d",
  "ea9a50ad7b8f0f33f32a7a1edb6917e7f068e057c5091e9be1e283b4c9d78069"
], "legacy PCM (classic, live, loop, monitor)");
console.log("PASS legacy PCM: 24 profiles × 2 morph settings × 4 renderers");

// Exercise the monitor script in a separate global scope without DOM access.
// Compare 128-frame AudioWorklet-sized buffers to the host's per-sample API.
const isolated = {};
runInNewContext(readFileSync(join(__dirname,"live.js"),"utf8"), isolated);
function monitor(layer) {
  const block = isolated.LiveDSP.create(layer, 24000), host = LiveDSP.create(layer, 24000);
  const x = new Float32Array(128), y = new Float32Array(128);
  let energy = 0;
  for (const [, p, m] of path) {
    block.set(p,m); host.set(p,m);
    for (let k=0;k<8;k++) {
      block.render(x);
      for (let i=0;i<128;i++) {
        y[i] = host.tick();
        energy += y[i]*y[i];
      }
      assert.deepEqual(x, y, "monitor " + layer.preset);
    }
  }
  assert.ok(energy > .001);
}

const hash = samples => createHash("sha256").update(samples).digest("hex");
const rms = y => Math.sqrt(y.reduce((a,x)=>a+x*x,0)/y.length);
function check(y, layer, mode) {
  const label = mode + "/" + layer.preset + "/" + (layer.morph||0);
  assert.equal(y.length, Math.round(24000*layer.duration),label);
  assert.ok(y.every(v=>Number.isFinite(v) && Math.abs(v)<.891),label);
  assert.ok(rms(y)>.002, "silent "+label);
  if (mode === "loop") {
    let edge = 0;
    for(let i=1;i<240;i++)
      edge = Math.max(edge,Math.abs(y[i]-y[i-1]),Math.abs(y.at(-i)-y.at(-i-1)));
    assert.ok(Math.abs(y[0]-y.at(-1)) <= Math.max(.035,1.65*edge), "seam "+label);
    assert.ok(rms(y.subarray(0,480)) + rms(y.subarray(-480))>.0001,label);
  } else assert.equal(Math.abs(y[0])+Math.abs(y.at(-1)),0,label);
  return hash(y);
}

const cases = {
  classic: layer => ForgeDSP.render(layer),
  live: layer => LiveDSP.render(layer),
  loop: layer => LiveDSP.loop(layer, 120)
};
for (const [mode, render] of Object.entries(cases)) {
  const layer = {seed:431, action:"growl", duration:.45671, path};
  const run = settings => check(render(settings),settings,mode);
  const dry = ForgeDSP.presets.map((_,preset) => run({...layer,preset}));
  assert.equal(new Set(dry).size,48,mode+" duplicate output");
  for (let preset=0; preset<48; preset++) {
    // Every profile is exercised as a donor, including across generations.
    const donor = (preset+17)%48, cfg = {...layer,preset,donor};
    assert.equal(run({...cfg,morph:0}),dry[preset],mode+" morph 0");
    assert.equal(run({...cfg,morph:100}),dry[donor],mode+" morph 100");
    const half = {...cfg,morph:50}, hybrid = run(half);
    assert.notEqual(hybrid,dry[preset]);
    assert.notEqual(hybrid,dry[donor]);
    if (mode === "live" && preset>=24) {
      monitor(cfg);
      monitor(half);
    }
  }
  console.log("PASS",mode,"48 different voices, endpoints and blended timbres");
}
