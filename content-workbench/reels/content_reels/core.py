"""Paths, FFmpeg, validation and sample-accurate audio helpers. No shell commands."""
from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import wave

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
WORK = ROOT / ".work"
SR = 48000
FPS = 30


def read(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def write(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def sha256(path):
    h = hashlib.sha256()
    with Path(path).open("rb") as f:
        for chunk in iter(lambda: f.read(8 * 1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def binary(name):
    override = os.environ.get("CONTENT_" + name.upper())
    if override:
        return override
    exe = name + (".exe" if os.name == "nt" else "")
    local = ROOT / ".tools" / "ffmpeg" / "bin" / exe
    found = str(local) if local.is_file() else shutil.which(name)
    if not found:
        raise RuntimeError(f"{name} is missing. Install FFmpeg or run reels/setup-windows.ps1.")
    return found


def run(args, *, capture=False, log=None):
    args = [str(a) for a in args]
    if log:
        Path(log).parent.mkdir(parents=True, exist_ok=True)
        with Path(log).open("w", encoding="utf-8") as f:
            result = subprocess.run(args, stdout=f, stderr=f)
        if result.returncode:
            raise RuntimeError(f"Command failed ({result.returncode}); see {log}")
        return result
    return subprocess.run(args, check=True, stdout=subprocess.PIPE if capture else None,
                          stderr=subprocess.PIPE if capture else None)


def ffmpeg(*args, **kwargs):
    return run([binary("ffmpeg"), "-hide_banner", "-loglevel", "error", "-y", *args], **kwargs)


def probe(path, *, count=False):
    args = [binary("ffprobe"), "-v", "error", "-show_streams", "-show_format", "-of", "json"]
    if count:
        args += ["-count_frames"]
    return json.loads(run([*args, path], capture=True).stdout)


def load_recipe(path=None):
    value = read(path or ROOT / "recipes" / "demo.json")
    if value.get("schema") != 1:
        raise ValueError("Unsupported recipe schema")
    for p in value["reels"]:
        if p["fps"] != FPS:
            raise ValueError("This renderer requires 30 fps")
        cursor = 0
        for c in p["cuts"]:
            if round(c["target_start"] * FPS) != cursor or c["frames"] < 1:
                raise ValueError(f"Non-contiguous cuts: {p['no']}")
            if not c.get("blank") and not c.get("freeze") and c["end_frame"] - c["start_frame"] != c["frames"]:
                raise ValueError("Cut frame bounds disagree")
            cursor += c["frames"]
        if cursor != p["frames"]:
            raise ValueError("Recipe duration and cuts disagree")
        for layer in p["layers"]:
            if layer["asset"] not in p["assets"] or not 0 <= layer["start_frame"] < layer["end_frame"] <= cursor:
                raise ValueError(f"Invalid layer: {layer}")
    return value


def wav_write(path, audio):
    audio = np.asarray(audio)
    if audio.ndim == 1:
        audio = np.column_stack([audio, audio])
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "wb") as f:
        f.setparams((2, 2, SR, 0, "NONE", "not compressed"))
        f.writeframes((np.clip(audio, -1, 1) * 32767).round().astype("<i2").tobytes())


def wav_read(path):
    with wave.open(str(path), "rb") as f:
        if (f.getnchannels(), f.getsampwidth(), f.getframerate()) != (2, 2, SR):
            raise ValueError("Expected stereo 16-bit 48 kHz PCM")
        return np.frombuffer(f.readframes(f.getnframes()), dtype="<i2").reshape(-1, 2).astype(np.float64) / 32768


def srt(cues):
    def stamp(t):
        ms = round(t * 1000)
        return f"{ms//3600000:02}:{ms//60000%60:02}:{ms//1000%60:02},{ms%1000:03}"
    return "\n".join(f"{i}\n{stamp(c['start'])} --> {stamp(c['end'])}\n{c['text']}\n" for i, c in enumerate(cues, 1))
