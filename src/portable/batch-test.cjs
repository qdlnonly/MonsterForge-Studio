"use strict";
// node src/portable/batch-test.cjs
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const {join} = require("node:path");
const {wavName, validateWav, writeNew} = require("./batch.cjs");
require("../desktop-dsp/wave.js");
const {encode} = StudioWav;

function checkFormats() {
  const x = Float32Array.of(.1, -.2, .3, -.4, .5);
  for (const rate of [24000, 48000]) for (const bits of [16, 24]) {
    for (const loop of [false, true]) {
      const file = encode(x,rate,bits,loop);
      assert.equal(validateWav(file),true);
      assert.equal(validateWav(Buffer.from(file)),true);
      const padded = new Uint8Array(file.length + 37);
      padded.set(file,17);
      assert.ok(validateWav(padded.subarray(17,17 + file.length)));
      const fields = [0,4,8,12,16,20,22,24,28,32,34,36,40];
      if (loop) fields.push(...[0,4,16,36,40,48,52,56,60,64].map(k=>file.length-68+k));
      if (rate === 24000 && bits === 24) fields.push(44 + 3*x.length);
      for (const index of fields) {
        const bad = file.slice();
        bad[index] ^= 0x80;
        assert.throws(()=>validateWav(bad),Error,"corrupt byte "+index);
      }
      const garbage = Buffer.concat([file, Buffer.alloc(2)]);
      garbage.writeUInt32LE(garbage.length-8,4);
      assert.throws(()=>validateWav(garbage));
      assert.throws(()=>validateWav(file.slice(0,-1)));
    }
    const limit = new Float32Array(20*24000+1);
    assert.ok(validateWav(encode(limit.subarray(0,-1),rate,bits,true)));
    assert.throws(()=>validateWav(encode(limit,rate,bits,false)));
  }
  for (const bad of [null, {}, "RIFF", [0], new Uint8Array(45), new Int16Array(90),
    new Uint8ClampedArray(128), new Uint8Array(2880113)]) assert.throws(()=>validateWav(bad));
  console.log("PASS mono PCM16/24, 24/48 kHz, offsets, loop bounds, padding and 20 s limit");
}

function checkNames() {
  assert.equal(wavName("  Василиск — Рык  ..WAV"), "Василиск — Рык.wav");
  assert.equal(wavName("Пое\u0308т 🐋.wav"), "Поёт 🐋.wav");
  for (const stem of ["NUL","lpt1","PRN", "aux","Con.foo", "com0", "COM¹", "LPT³ ", "CLOCK$", "CONOUT$"])
    assert.equal(wavName(stem+".wav"), "_"+stem.trim()+".wav");
  for (const name of [null, {}, 3, "", " ", ".wav", "... .wav", "а".repeat(252)+".wav",
      "file", "a.wav.exe", "../a.wav", "..\\a.wav", "\\\\server\\a.wav", "D:a.wav", "x:y.wav",
      "a\0.wav", "b\n.wav", "c?.wav", "x|y.wav", "x\u202e.wav", "x\ud800.wav", "x\udfff.wav"])
    assert.throws(()=>wavName(name),Error,String(name));
  console.log("PASS WAV file names, Unicode, Windows devices and rejected paths");
}

async function checkWrites(dir) {
  const wav = encode(Float32Array.of(.21,-.37,.46),24000,24,true);
  const old = Buffer.from("keep");
  const read = name => fs.readFile(join(dir,name));
  await assert.rejects(writeNew("","cancelled.wav",wav));
  await assert.rejects(writeNew(dir,"../outside.wav",wav));
  await assert.rejects(writeNew(dir,"bad.wav",wav.subarray(0,40)));
  assert.deepEqual(await fs.readdir(dir),[]);
  await fs.writeFile(join(dir,"Крик.wav"),old,{flag:"wx"});
  await fs.mkdir(join(dir,"Крик (2).wav"));
  const contenders = Array.from({length:8},(_,k)=>encode([k/16,-.1,.1],48000,24,true));
  const names = await Promise.all(contenders.map(bytes=>writeNew(dir,"Крик.wav",bytes)));
  const expected = contenders.map((_,k)=>"Крик ("+(k+3)+").wav");
  assert.deepEqual(new Set(names),new Set(expected));
  assert.deepEqual(await read("Крик.wav"),old);
  for (const [i,name] of names.entries()) assert.deepEqual(await read(name),Buffer.from(contenders[i]));

  // The bytes on disk must be the same ones that passed validation.
  const source = wav.slice(), saving = writeNew(dir,"Сова.WAV",source);
  source.fill(0);
  assert.equal(await saving,"Сова.wav");
  assert.deepEqual(await read("Сова.wav"),Buffer.from(wav));
  const stem = "🐾".repeat(125);
  const a = await writeNew(dir,stem+".wav",wav);
  const b = await writeNew(dir,stem+".wav",wav);
  assert.notEqual(a,b);
  assert.ok(b.endsWith(" (2).wav") && wavName(b)===b);

  // Simulate an external drive without hard links.
  const original = fs.link;
  try {
    fs.link = async () => { throw Object.assign(new Error("unsupported"), {code:"ENOTSUP"}); };
    assert.equal(await writeNew(dir,"Сова.wav",contenders[0]),"Сова (2).wav");
    assert.deepEqual(await read("Сова.wav"),Buffer.from(wav));
    assert.deepEqual(await read("Сова (2).wav"),Buffer.from(contenders[0]));
    fs.link = async () => { throw Object.assign(new Error("disk error"), {code:"EIO"}); };
    await assert.rejects(writeNew(dir,"failed.wav",wav),{code:"EIO"});
    assert.ok(!(await fs.readdir(dir)).includes("failed.wav"));
  } finally { fs.link = original; }
  assert.ok((await fs.readdir(dir)).every(name=>name.endsWith(".wav")));
  console.log("PASS concurrent saves, duplicate names, immutable data, long names and exclusive fallback");
}

async function main() {
  checkFormats();
  checkNames();
  const dir = await fs.mkdtemp(join(__dirname,".batch-test-"));
  try {
    await checkWrites(dir);
  } finally {
    for (const f of await fs.readdir(dir,{withFileTypes:true})) {
      if (f.isDirectory()) await fs.rmdir(join(dir,f.name));
      else await fs.unlink(join(dir,f.name));
    }
    await fs.rmdir(dir);
  }
}
main().catch(e=>{ console.error(e); process.exitCode = 1; });
