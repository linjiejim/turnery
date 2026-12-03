"""Narration for the played lessons and teardowns: one clip per step, spoken by MiniMax.

  set -a; source ~/.config/letpot-film/minimax.env; set +a
  python3 scripts/voice/build.py lesson sketch-to-solid
  python3 scripts/voice/build.py teardown mug
  python3 scripts/voice/build.py --all          every played lesson and every teardown
  python3 scripts/voice/build.py --lang en …    the English narration (Chinese without --lang)

What is spoken is what the page shows (docs/specs/2026-11-30-lesson-playback.md → 配音), in that language:
  lesson    each step's `say` (its t("…", "…") pair in src/content/lessons/<id>.tsx), in step order
  teardown  each feature's `why` in public/models/<id>/manifest.json (in English with the overlay in
            src/content/en/teardown-text.ts laid over it); an assembly: each part's `note`, in assembly order
scripts/voice/words-cli.mjs reads them through the same modules the pages use. A few symbols are said in
words (mm → 毫米 / millimeters, ° → 度 / degrees, …; SPOKEN below).

Writes public/voice/<kind>/<id>/<step>-<hash>.<lang>.mp3 (trimmed, -16 LUFS, 48 kbps mono) and
manifest.<lang>.json: { "clips": [ { "text": <the words as shown>, "file": <name>, "duration": <seconds> } ] }.
The page plays step i's clip while that step is on screen; src/tests/unit/voice.test.ts fails when a
step's words no longer match its clip (rebuild). Lines are cached in .cache/voice by text and voice, so
a rebuild only pays for what changed.
"""
import hashlib, json, os, re, subprocess, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
CACHE = os.path.join(ROOT, ".cache", "voice")
OUT = os.path.join(ROOT, "public", "voice")
# The Chinese settings are part of every cached line's key: keep them as they are, or every line is paid again.
VOICES = {
    "zh": {"voice": "Chinese (Mandarin)_Sincere_Adult", "speed": 1.0, "pitch": 0},
    "en": {"voice": "English_Trustworthy_Man", "speed": 1.0, "pitch": 0, "language": "English"},
}
SR = 44100

# Symbols read aloud as words. Plain substitutions, in order.
SPOKEN = {
    "zh": [
        (r"(\d)\s*mm\b", r"\1毫米"),
        (r"\bmm\b", "毫米"),
        (r"(\d)\s*°", r"\1度"),
        ("×", "乘"),
        ("π", "派"),
        ("Ø", "直径"),
        ("≥", "大于等于"),
        ("≤", "小于等于"),
        ("→", "，然后"),
        (" · ", "，"),
    ],
    "en": [
        (r"(\d)\s*µm\b", r"\1 microns"),
        (r"(\d)\s*mm\b", r"\1 millimeters"),
        (r"\bmm\b", "millimeters"),
        (r"(\d)\s*°", r"\1 degrees"),
        (r"(\d)\s*×\s*(\d+(?:\.\d+)?)(?=\s*=)", r"\1 times \2"),
        (r"(\d)\s*×\s*(\d)", r"\1 by \2"),
        (r"\s*×\s*", " times "),
        (r"\s*−\s*", " minus "),
        (r"\s*=\s*", " equals "),
        (r"[Ø⌀]\s*", "diameter "),
        (r"\s*≥\s*", " at least "),
        (r"\s*≤\s*", " at most "),
        ("π", "pi"),
        (r"(\d)\s*–\s*(\d)", r"\1 to \2"),
        ("–", "-"),
        (r"\s*→\s*", ", then "),
        (" · ", ", "),
    ],
}


def spoken(text, lang="zh"):
    for a, b in SPOKEN[lang]:
        text = re.sub(a, b, text)
    return text


_words = {}


def words(lang):
    """Every played lesson's and teardown's words in this language, as the pages show them (words-cli.mjs)."""
    if lang not in _words:
        out = subprocess.run(["node", os.path.join(os.path.dirname(__file__), "words-cli.mjs"), lang], cwd=ROOT, check=True, capture_output=True, text=True).stdout
        _words[lang] = json.loads(out)
    return _words[lang]


def decode(path):
    import numpy as np

    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-f", "f32le", "-ac", "1", "-ar", str(SR), "-"], check=True, capture_output=True).stdout
    return np.frombuffer(raw, dtype=np.float32)


def trimmed_bounds(x, floor_db=-45, head=0.05, tail=0.15):
    import numpy as np

    hop = SR // 100
    n = len(x) // hop
    rms = np.sqrt((x[: n * hop].reshape(n, hop) ** 2).mean(axis=1) + 1e-12)
    on = np.nonzero(20 * np.log10(rms) > floor_db)[0]
    if not len(on):
        return 0.0, len(x) / SR
    return max(0.0, on[0] * 0.01 - head), min(len(x) / SR, (on[-1] + 1) * 0.01 + tail)


def clip(text, out_mp3, lang):
    """One line: synthesized (or from the cache), trimmed, levelled to -16 LUFS. Returns its duration."""
    said = spoken(text, lang)
    voice = VOICES[lang]
    key = hashlib.sha1(json.dumps([said, voice], ensure_ascii=False, sort_keys=True).encode()).hexdigest()[:16]
    raw = os.path.join(CACHE, key + ".mp3")
    if not os.path.exists(raw):
        import minimax

        os.makedirs(CACHE, exist_ok=True)
        d = minimax.synth(said, voice["voice"], raw, voice["speed"], voice["pitch"], language=voice.get("language", "Chinese"))
        print(f"  synth {d:5.2f}s  {said}")
    a, b = trimmed_bounds(decode(raw))
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-ss", f"{a:.3f}", "-to", f"{b:.3f}", "-i", raw, "-af", "loudnorm=I=-16:TP=-1.5:LRA=11", "-ar", str(SR), "-ac", "1", "-b:a", "48k", out_mp3],
        check=True,
    )
    probe = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", out_mp3], check=True, capture_output=True, text=True)
    return round(float(probe.stdout.strip()), 2)


def build(kind, name, lang):
    key = f"{kind}/{name}"
    lines = words(lang).get(key)
    if lines is None:
        sys.exit(f"{key}: not a played lesson or a baked teardown")
    d = os.path.join(OUT, kind, name)
    os.makedirs(d, exist_ok=True)
    voice = VOICES[lang]
    keep, clips = set(), []
    for i, text in enumerate(lines):
        h = hashlib.sha1(json.dumps([spoken(text, lang), voice], ensure_ascii=False, sort_keys=True).encode()).hexdigest()[:8]
        file = f"{i + 1:02d}-{h}.{lang}.mp3"
        path = os.path.join(d, file)
        duration = clip(text, path, lang)
        keep.add(file)
        clips.append({"text": text, "file": file, "duration": duration})
    for f in os.listdir(d):
        if f.endswith(f".{lang}.mp3") and f not in keep:
            os.remove(os.path.join(d, f))
    json.dump({"voice": voice["voice"], "clips": clips}, open(os.path.join(d, f"manifest.{lang}.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    total = sum(c["duration"] for c in clips)
    size = sum(os.path.getsize(os.path.join(d, c["file"])) for c in clips) // 1024
    print(f"{kind}/{name} ({lang}): {len(clips)} clips, {total:.1f} s, {size} KB")


if __name__ == "__main__":
    sys.path.insert(0, os.path.dirname(__file__))
    args = sys.argv[1:]
    lang = "zh"
    if args[:1] == ["--lang"] and len(args) >= 2:
        lang, args = args[1], args[2:]
    if lang not in VOICES:
        sys.exit(f"--lang: one of {', '.join(VOICES)}")
    if args == ["--all"]:
        jobs = [tuple(k.split("/", 1)) for k in words(lang)]
    elif len(args) >= 2 and args[0] in ("lesson", "teardown"):
        jobs = [(args[0], x) for x in args[1:]]
    else:
        sys.exit(__doc__)
    for kind, name in jobs:
        build(kind, name, lang)
