"use strict";

const fs = require("node:fs/promises");
const { COPYFILE_EXCL } = require("node:fs").constants;
const { join } = require("node:path");
const { randomUUID } = require("node:crypto");
const { isUint8Array } = require("node:util").types;

const maxSeconds = 20;
const maxBytes = 44 + 48000 * 3 * maxSeconds + 68;
const invalid = /[<>:"/\\|?*\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069\ud800-\udfff]/u;
const device = /^(?:CON|PRN|AUX|NUL|CLOCK\$|CONIN\$|CONOUT\$|(?:COM|LPT)[0-9¹²³]) *(?:\.|$)/i;

// Preserve complete code points when reserving space for a collision suffix.
// NTFS counts UTF-16 code units; POSIX filesystems commonly count UTF-8 bytes.
function numbered(stem, index) {
  const suffix = index === 1 ? ".wav" : " (" + index + ").wav";
  let room = 255 - suffix.length, prefix = "";
  for (const c of stem) {
    room -= process.platform === "win32" ? c.length : Buffer.byteLength(c);
    if (room < 0) break;
    prefix += c;
  }
  return prefix.replace(/[ .]+$/u, "") + suffix;
}

function wavName(name) {
  if (typeof name !== "string" || name.length > 255 || invalid.test(name) || !/\.wav$/i.test(name))
    throw new Error("Ожидается имя .wav без пути и служебных символов.");
  const stem = name.slice(0, -4).normalize().trim().replace(/[ .]+$/u, "");
  if (!stem) throw new Error("Звуку нужно имя.");
  return numbered(device.test(stem) ? "_" + stem : stem, 1);
}

function checkSize(bytes) {
  if (!isUint8Array(bytes) || bytes.byteLength < 46 || bytes.byteLength > maxBytes)
    throw new Error("Ожидается WAV длительностью до 20 секунд.");
}

// Accept only Studio's canonical mono PCM, optionally followed by a single
// forward smpl loop. A subarray arriving via IPC may have a nonzero offset.
function validateWav(bytes) {
  checkSize(bytes);
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (pos, text) => b.toString("latin1", pos, pos + text.length) === text;
  const u16 = pos => b.readUInt16LE(pos), u32 = pos => b.readUInt32LE(pos);
  const rate = u32(24), bits = u16(34), stride = bits / 8;
  if (!tag(0, "RIFF") || u32(4) !== b.length - 8 || !tag(8, "WAVEfmt ") ||
      u32(16) !== 16 || u16(20) !== 1 || u16(22) !== 1 || !tag(36, "data") ||
      (rate !== 24000 && rate !== 48000) || (bits !== 16 && bits !== 24) ||
      u16(32) !== stride || u32(28) !== rate * stride)
    throw new Error("Ожидается WAV PCM, моно, 24 или 48 кГц, 16 или 24 бита.");

  const size = u32(40), end = 44 + size + (size & 1);
  if (!size || size % stride || size > maxSeconds * rate * stride ||
      b.length < end || ((size & 1) && b[end - 1] !== 0))
    throw new Error("Неверная длина звука или блока данных WAV.");
  if (b.length === end) return true;
  if (b.length !== end + 68 || !tag(end, "smpl") || u32(end + 4) !== 60 ||
      u32(end + 16) !== Math.round(1e9 / rate) || u32(end + 36) !== 1 ||
      u32(end + 40) !== 0 || u32(end + 48) !== 0 || u32(end + 52) !== 0 ||
      u32(end + 56) !== size / stride - 1 || u32(end + 60) !== 0 || u32(end + 64) !== 0)
    throw new Error("Неверная метка цикла WAV.");
  return true;
}

async function publish(temporary, target) {
  // Linking a complete file does not replace existing entries. FAT/exFAT
  // volumes may lack hard links, so retain exclusive creation on fallback.
  try {
    await fs.link(temporary, target);
  } catch (e) {
    if (!["EPERM", "ENOTSUP", "EOPNOTSUPP", "ENOSYS", "EINVAL", "EXDEV"].includes(e.code))
      throw e;
    await fs.copyFile(temporary, target, COPYFILE_EXCL);
  }
}

// Only the native folder picker supplies folder. Never take it from the page.
async function writeNew(folder, name, bytes) {
  if (typeof folder !== "string" || !folder.trim()) throw new Error("Выберите папку для WAV.");
  const stem = wavName(name).slice(0, -4);
  checkSize(bytes);
  const snapshot = Buffer.from(bytes);
  validateWav(snapshot);
  const temporary = join(folder, ".forge-" + randomUUID() + ".tmp");
  const file = await fs.open(temporary, "wx");
  try {
    try { await file.writeFile(snapshot); }
    finally { await file.close(); }
    for (let i = 1; i <= 10000; i++) {
      const result = numbered(stem, i), target = join(folder, result);
      try {
        await publish(temporary, target);
        return result;
      } catch (e) {
        if (e.code === "EEXIST" || e.code === "EISDIR") continue;
        // On Windows a colliding directory can also yield access denied.
        if ((e.code === "EPERM" || e.code === "EACCES") && await fs.lstat(target).catch(() => null))
          continue;
        throw e;
      }
    }
    throw new Error("Не удалось подобрать свободное имя WAV.");
  } finally {
    await fs.unlink(temporary);
  }
}

module.exports = {wavName, validateWav, writeNew};
