"""Record the guides' tour lines with Kokoro (runs locally, sends nothing anywhere).

Usage, from apps/web, with a Python that has kokoro-onnx and soundfile, and ffmpeg on the PATH:
  python ../../scripts/voice/make_voice.py <folder with kokoro-v1.0.onnx and voices-v1.0.bin>
Writes public/voice/*.mp3 and src/lib/voice-lines.json. Lines already recorded are kept.
"""
import hashlib, json, os, re, subprocess, sys
import soundfile as sf
from kokoro_onnx import Kokoro

MODEL = sys.argv[1]
VOICES = {"blue": ("af_heart", 1.05), "red": ("am_puck", 1.08)}
OUT, INDEX = "public/voice", "src/lib/voice-lines.json"


def spoken(line):
    line = re.sub(r"#(\d+)", r"number \1", line)
    line = re.sub(r"\b(\d+) s\b", r"\1 seconds", line)
    return line.replace('"', "").replace("Psst.", "Pst!")


raw = subprocess.run("npx tsx --tsconfig tsconfig.json ../../scripts/voice/lines.ts", shell=True, capture_output=True, check=True).stdout
lines = json.loads(raw.decode("utf-8"))
os.makedirs(OUT, exist_ok=True)
kokoro, index = Kokoro(f"{MODEL}/kokoro-v1.0.onnx", f"{MODEL}/voices-v1.0.bin"), {}
for x in lines:
    voice, speed = VOICES[x["side"]]
    name = hashlib.sha1(f"{voice}|{speed}|{spoken(x['line'])}".encode()).hexdigest()[:12] + ".mp3"
    path = f"{OUT}/{name}"
    if not os.path.exists(path):
        audio, rate = kokoro.create(spoken(x["line"]), voice=voice, speed=speed, lang="en-us")
        sf.write("voice-tmp.wav", audio, rate)
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", "voice-tmp.wav", "-ac", "1", "-b:a", "48k", path], check=True)
        os.remove("voice-tmp.wav")
    index[f"{x['side']}:{x['line']}"] = name
for f in os.listdir(OUT):
    if f not in index.values():
        os.remove(f"{OUT}/{f}")
with open(INDEX, "w", encoding="utf-8", newline="\n") as f:
    json.dump(index, f, indent=2, ensure_ascii=False)
    f.write("\n")
print(len(index), "lines")
