"""Record the guides' tour lines with Chatterbox (runs locally, sends nothing anywhere).

Usage, from apps/web, with a Python that has chatterbox-tts and faster-whisper, and ffmpeg on the PATH:
  python ../../scripts/voice/make_voice.py
Writes public/voice/*.mp3 and src/lib/voice-lines.json. Lines already recorded are kept, so it can be stopped and
run again. On a processor alone a line takes about half a minute.

Each guide's voice is taken from a short clip beside this file, iggy.mp3 and jinx.mp3. Both were made with Kokoro
(af_heart and am_puck), so no real person's voice is copied. How a line is said follows from its mood, which
lines.ts reads from the tour. Every take is written down again by Whisper, and one with a wrong word is redone.
"""
import difflib, hashlib, json, os, re, subprocess, time
import numpy as np
import torch
import torchaudio
from chatterbox.tts import ChatterboxTTS
from faster_whisper import WhisperModel

HERE = os.path.dirname(os.path.abspath(__file__))
OUT, INDEX = "public/voice", "src/lib/voice-lines.json"
VOICES = {"blue": "iggy", "red": "jinx"}
# How strongly it is felt, and how closely it keeps to the reference's own pace (lower: freer and slower).
MOODS = {"plain": (0.55, 0.45), "warm": (0.65, 0.4), "cheer": (0.75, 0.35), "worry": (0.7, 0.35), "tease": (0.7, 0.35)}
TAKES = 4
ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split()
TENS = "_ _ twenty thirty forty fifty sixty seventy eighty ninety".split()


# Written differently, said the same: Whisper hears "account two" as "account, too".
SAME = {"too": "two", "to": "two", "for": "four", "won": "one", "iggie": "iggy", "iggi": "iggy", "jinks": "jinx", "ok": "okay", "ah": "aww", "aw": "aww", "oh": "ooh", "psst": "pst"}


def number(n):
    return ONES[n] if n < 20 else TENS[n // 10] + ("" if n % 10 == 0 else "-" + ONES[n % 10])


def spoken(line):
    line = re.sub(r"#(?=\d)", "number ", line)
    line = re.sub(r"\b(\d+) s\b", r"\1 seconds", line)
    line = re.sub(r"\b\d{1,2}\b", lambda m: number(int(m[0])), line)
    return line.replace('"', "")


def plain(text):
    text = re.sub(r"\b\d{1,2}\b", lambda m: number(int(m[0])), text.lower())
    return [SAME.get(w, w) for w in re.sub(r"[^a-z ]", "", text.replace("-", " ")).split()]


def trimmed(wav, rate):
    """Without the silence, or the breath, before and after the words."""
    x = wav.squeeze(0).numpy()
    n = rate // 100
    level = np.sqrt(np.convolve(x**2, np.ones(n) / n, "same"))
    loud = np.flatnonzero(level > 0.02 * level.max())
    a, b = max(0, loud[0] - rate // 25), min(len(x), loud[-1] + rate // 6)
    return torch.from_numpy(x[a:b].copy()).unsqueeze(0)


def main():
    raw = subprocess.run("npx tsx --tsconfig tsconfig.json ../../scripts/voice/lines.ts", shell=True, capture_output=True, check=True).stdout
    lines = json.loads(raw.decode("utf-8"))
    os.makedirs(OUT, exist_ok=True)
    index, todo = {}, []
    for x in lines:
        voice, mood = VOICES[x["side"]], MOODS[x["mood"]]
        name = hashlib.sha1(f"chatterbox|{voice}|{mood}|{spoken(x['line'])}".encode()).hexdigest()[:12] + ".mp3"
        index[f"{x['side']}:{x['line']}"] = name
        if not os.path.exists(f"{OUT}/{name}"):
            todo.append((voice, mood, spoken(x["line"]), name))
    print(len(index), "lines,", len(todo), "to record", flush=True)
    if todo:
        # More threads than fast cores only makes them wait for the slow ones.
        torch.set_num_threads(min(8, os.cpu_count() or 4))
        model = ChatterboxTTS.from_pretrained(device="cpu")
        ear = WhisperModel("small.en", device="cpu", compute_type="int8")
        now = None
        for i, (voice, (feeling, pace), text, name) in enumerate(sorted(todo)):
            if voice != now:
                model.prepare_conditionals(f"{HERE}/{voice}.mp3", exaggeration=feeling)
                now = voice
            best, t0 = None, time.time()
            for take in range(TAKES):
                torch.manual_seed(7 + take)
                wav = trimmed(model.generate(text, exaggeration=feeling, cfg_weight=pace), model.sr)
                torchaudio.save("voice-tmp.wav", wav, model.sr)
                heard = " ".join(s.text for s in ear.transcribe("voice-tmp.wav", beam_size=5, initial_prompt="Iggy, Jinx, the Hive, antibody.")[0])
                match = difflib.SequenceMatcher(None, plain(text), plain(heard)).ratio()
                seconds = wav.shape[-1] / model.sr
                # A take that rambles on after the words is as bad as a wrong word.
                score = match - max(0.0, seconds - (1.5 + 0.5 * len(text.split()))) * 0.1
                if best is None or score > best[0]:
                    best = (score, wav, heard, seconds)
                print(f"  take {take + 1}: {seconds:.1f} s, {score:.2f} | {heard.strip()}", flush=True)
                if score > 0.97:
                    break
            torchaudio.save("voice-tmp.wav", best[1], model.sr)
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", "voice-tmp.wav", "-af", "loudnorm=I=-17:TP=-1.5:LRA=11", "-ar", "24000", "-ac", "1", "-b:a", "64k", f"{OUT}/{name}"], check=True)
            print(f"{i + 1}/{len(todo)} {voice} {feeling} {best[3]:.1f} s, take {take + 1}, {best[0]:.2f}, in {time.time() - t0:.0f} s | {text}" + ("" if best[0] > 0.97 else f"  HEARD:{best[2]}"), flush=True)
        os.remove("voice-tmp.wav")
    for f in os.listdir(OUT):
        if f not in index.values():
            os.remove(f"{OUT}/{f}")
    with open(INDEX, "w", encoding="utf-8", newline="\n") as f:
        json.dump(index, f, indent=2, ensure_ascii=False)
        f.write("\n")


main()
