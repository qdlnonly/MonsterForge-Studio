using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;

// Only the mono PCM variants produced by Studio, optionally with one
// full-length forward RIFF smpl loop.
internal static class WavBatch
{
    const int MaxCount = 64;
    const int MaxSeconds = 20;
    const int MaxPcm = MaxSeconds * 48000 * 3;
    const int MaxBase64 = (44 + MaxPcm + 68 + 2) / 3 * 4;
    // One 20 s PCM24 WAV is under 3.85 million characters. Allow small
    // multi-file packets from older pages; cap the overall JSON allocation.
    const int MaxJson = 8 * 1024 * 1024;

    internal sealed class Clip
    {
        internal string Stem;
        internal byte[] Wav;
        internal FileStream Spool;
    }

    // Each acknowledged packet is released before requesting the next one.
    // The bytes survive only in exclusive delete-on-close temporary files.
    // No target directory is opened until all WAVs have passed validation.
    internal sealed class Transfer : IDisposable
    {
        readonly List<Clip> staged = new List<Clip>();
        int expected;
        internal int Next { get { return staged.Count; } }

        // null = unrelated message, empty = request the next packet.
        internal Clip[] Receive(string json)
        {
            int index, total;
            var clips = Read(json, out index, out total);
            if (clips == null) return null;
            if (index == 0) {
                Clear();
                expected = total;
            }
            if (total == 0) return clips; // Legacy, bounded single packet.
            if (total != expected || index != staged.Count)
                throw new InvalidDataException("Неверная последовательность передачи WAV.");
            var clip = clips[0];
            staged.Add(clip);
            if (staged.Count == expected) return staged.ToArray();
            string path = Path.Combine(Path.GetTempPath(), Path.GetRandomFileName());
            clip.Spool = new FileStream(path, FileMode.CreateNew, FileAccess.ReadWrite,
                FileShare.None, 4096, FileOptions.DeleteOnClose | FileOptions.SequentialScan);
            clip.Spool.Write(clip.Wav, 0, clip.Wav.Length);
            clip.Spool.Position = 0;
            clip.Wav = null;
            return new Clip[0];
        }

        internal void Clear()
        {
            foreach (var clip in staged) {
                if (clip.Spool != null) {
                    try { clip.Spool.Dispose(); } catch (IOException) { }
                }
            }
            staged.Clear();
            expected = 0;
        }

        public void Dispose() { Clear(); }
    }

    static Clip[] Read(string json, out int index, out int total)
    {
        index = total = 0;
        if (json.Length > MaxJson) throw new InvalidDataException("Пакет WAV слишком большой.");
        var parser = new JavaScriptSerializer { MaxJsonLength = MaxJson, RecursionLimit = 8 };
        var request = parser.DeserializeObject(json) as Dictionary<string, object>;
        object field;
        if (request == null || !request.TryGetValue("type", out field) || field as string != "forge-wavs")
            return null;
        var files = request.TryGetValue("files", out field) ? field as object[] : null;
        if (files == null || files.Length < 1 || files.Length > MaxCount)
            throw new InvalidDataException("Выберите от 1 до 64 звуков.");
        if (request.ContainsKey("index") || request.ContainsKey("total")) {
            if (files.Length != 1 || !request.TryGetValue("index", out field) || !(field is int))
                throw new InvalidDataException("Не указан номер WAV.");
            index = (int)field;
            if (!request.TryGetValue("total", out field) || !(field is int))
                throw new InvalidDataException("Не указано число WAV.");
            total = (int)field;
            if (total < 1 || total > MaxCount || index < 0 || index >= total)
                throw new InvalidDataException("Неверный номер WAV в пакете.");
        }
        var clips = new Clip[files.Length];
        for (int i = 0; i < clips.Length; i++) {
            var file = files[i] as Dictionary<string, object>;
            string name = file != null && file.TryGetValue("name", out field) ? field as string : null;
            string data = file != null && file.TryGetValue("data", out field) ? field as string : null;
            string stem = SafeStem(name);
            if (data == null || data.Length > MaxBase64)
                throw new InvalidDataException("Неверный размер WAV. Максимальная длительность одного файла 20 с.");
            var bytes = Convert.FromBase64String(data);
            if (!Valid(bytes))
                throw new InvalidDataException("Звук № " + (index + i + 1) + " не соответствует формату WAV PCM, моно, 24 или 48 кГц, 16 или 24 бита.");
            clips[i] = new Clip { Stem = stem, Wav = bytes };
        }
        return clips;
    }

    static string SafeStem(string name)
    {
        // Never interpret page data as a directory or an alternate data stream.
        if (String.IsNullOrWhiteSpace(name) || name.Length > 255 ||
            name.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0 ||
            !name.EndsWith(".wav", StringComparison.OrdinalIgnoreCase))
            throw new InvalidDataException("Ожидается имя .wav без пути и служебных символов.");
        string stem = name.Substring(0, name.Length - 4).Trim().TrimEnd('.', ' ').Normalize();
        if (stem.Length == 0) throw new InvalidDataException("Звуку нужно имя.");
        if (Regex.IsMatch(stem, @"^(CON|PRN|AUX|NUL|CLOCK\$|CONIN\$|CONOUT\$|(?:COM|LPT)[0-9¹²³]) *(?:\.|$)",
            RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)) stem = "_" + stem;
        return stem;
    }

    static bool Valid(byte[] b)
    {
        if (b.Length < 46 || Encoding.ASCII.GetString(b, 0, 4) != "RIFF" ||
            BitConverter.ToUInt32(b, 4) != b.Length - 8 ||
            Encoding.ASCII.GetString(b, 8, 8) != "WAVEfmt " ||
            BitConverter.ToUInt32(b, 16) != 16 || BitConverter.ToUInt16(b, 20) != 1 ||
            BitConverter.ToUInt16(b, 22) != 1 || Encoding.ASCII.GetString(b, 36, 4) != "data")
            return false;
        int rate = BitConverter.ToInt32(b, 24);
        int bits = BitConverter.ToUInt16(b, 34);
        int stride = bits / 8;
        if ((rate != 24000 && rate != 48000) || (bits != 16 && bits != 24) ||
            BitConverter.ToUInt16(b, 32) != stride || BitConverter.ToInt32(b, 28) != rate * stride)
            return false;
        int size = BitConverter.ToInt32(b, 40);
        if (size < stride || size > MaxSeconds * rate * stride || size % stride != 0) return false;
        int end = 44 + size + (size & 1);
        if (b.Length < end || ((size & 1) != 0 && b[end - 1] != 0)) return false;
        if (b.Length == end) return true;
        return b.Length == end + 68 && Encoding.ASCII.GetString(b, end, 4) == "smpl" &&
            BitConverter.ToUInt32(b, end + 4) == 60 &&
            BitConverter.ToUInt32(b, end + 16) == Math.Round(1e9 / rate) &&
            BitConverter.ToUInt32(b, end + 36) == 1 && BitConverter.ToUInt32(b, end + 40) == 0 &&
            BitConverter.ToUInt32(b, end + 48) == 0 && BitConverter.ToUInt32(b, end + 52) == 0 &&
            BitConverter.ToUInt32(b, end + 56) == size / stride - 1 &&
            BitConverter.ToUInt32(b, end + 60) == 0 && BitConverter.ToUInt32(b, end + 64) == 0;
    }

    internal static void Save(string folder, Clip clip)
    {
        // Create the file under an unguessable temporary name first. Move on
        // the same volume never replaces an existing file, even after a race.
        string temporary = Path.Combine(folder, Path.GetRandomFileName());
        bool created = false;
        try {
            using (var stream = new FileStream(temporary, FileMode.CreateNew, FileAccess.Write, FileShare.None)) {
                created = true;
                if (clip.Spool != null) clip.Spool.CopyTo(stream);
                else stream.Write(clip.Wav, 0, clip.Wav.Length);
            }
            for (int i = 1; i <= 10000; i++) {
                string suffix = (i == 1 ? "" : " (" + i + ")") + ".wav";
                int room = Math.Min(255, 258 - folder.Length) - suffix.Length;
                if (room < 2) throw new PathTooLongException();
                string stem = clip.Stem;
                if (stem.Length > room) {
                    if (Char.IsHighSurrogate(stem[room - 1])) room--;
                    stem = stem.Substring(0, room).TrimEnd('.', ' ');
                }
                string path = Path.Combine(folder, stem + suffix);
                if (File.Exists(path) || Directory.Exists(path)) continue;
                try {
                    File.Move(temporary, path);
                    created = false;
                    return;
                } catch (IOException) {
                    if (!File.Exists(path) && !Directory.Exists(path)) throw;
                }
            }
            throw new IOException("Не удалось подобрать свободное имя WAV.");
        } finally {
            if (created) File.Delete(temporary);
        }
    }
}
