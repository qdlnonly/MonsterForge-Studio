using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;

// The only supported input is a batch produced by Studio: PCM16 mono or
// the same canonical PCM with a single, full-length RIFF smpl loop.
internal static class WavBatch
{
    const int MaxCount = 64;
    const int MaxPcm = 20 * 24000 * 2;
    const int MaxBase64 = (44 + MaxPcm + 68 + 2) / 3 * 4;
    const int MaxJson = MaxCount * (MaxBase64 + 2048);

    internal sealed class Clip
    {
        internal string Stem;
        internal byte[] Wav;
    }

    internal static Clip[] Read(string json)
    {
        if (json.Length > MaxJson) throw new InvalidDataException("Пакет WAV слишком большой.");
        var parser = new JavaScriptSerializer { MaxJsonLength = MaxJson, RecursionLimit = 8 };
        var request = parser.DeserializeObject(json) as Dictionary<string, object>;
        object field;
        if (request == null || !request.TryGetValue("type", out field) || field as string != "forge-wavs")
            return null;
        var files = request.TryGetValue("files", out field) ? field as object[] : null;
        if (files == null || files.Length < 1 || files.Length > MaxCount)
            throw new InvalidDataException("Выберите от 1 до 64 звуков.");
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
                throw new InvalidDataException("Звук № " + (i + 1) + " не соответствует формату WAV PCM16, моно, 24 кГц.");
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
            BitConverter.ToUInt16(b, 22) != 1 || BitConverter.ToUInt32(b, 24) != 24000 ||
            BitConverter.ToUInt32(b, 28) != 48000 || BitConverter.ToUInt16(b, 32) != 2 ||
            BitConverter.ToUInt16(b, 34) != 16 || Encoding.ASCII.GetString(b, 36, 4) != "data")
            return false;
        int size = BitConverter.ToInt32(b, 40);
        if (size < 2 || size > MaxPcm || size % 2 != 0) return false;
        int end = 44 + size;
        if (b.Length == end) return true;
        return b.Length == end + 68 && Encoding.ASCII.GetString(b, end, 4) == "smpl" &&
            BitConverter.ToUInt32(b, end + 4) == 60 &&
            BitConverter.ToUInt32(b, end + 36) == 1 && BitConverter.ToUInt32(b, end + 40) == 0 &&
            BitConverter.ToUInt32(b, end + 48) == 0 && BitConverter.ToUInt32(b, end + 52) == 0 &&
            BitConverter.ToUInt32(b, end + 56) == size / 2 - 1;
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
                stream.Write(clip.Wav, 0, clip.Wav.Length);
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
