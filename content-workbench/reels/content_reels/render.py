"""CPU FFmpeg renderer: frames and 48 kHz samples share one source cut timeline."""
from __future__ import annotations

import copy
import hashlib
import io
import os
from pathlib import Path
import shutil
import wave

import numpy as np
from PIL import Image

from . import audio, graphics
from .core import FPS, SR, WORK, ffmpeg, probe, sha256, srt, wav_read, wav_write, write


def source_check(source, recipe, *, check_hash=False):
    source = Path(source).resolve()
    info = probe(source)
    v = next(s for s in info["streams"] if s["codec_type"] == "video")
    expect = recipe["source"]
    if (v["width"],v["height"]) != (expect["width"],expect["height"]) or abs(float(eval_rate(v["avg_frame_rate"]))-30) > .001:
        raise ValueError("Source must match the recipe: 1080 x 1920, 30 fps. Do not use a resized/download variant.")
    if check_hash and expect.get("sha256") and sha256(source) != expect["sha256"]:
        raise ValueError("Source SHA-256 differs from the original full broadcast")
    return source


def eval_rate(value):
    a,b = value.split("/")
    return float(a)/float(b)


def frame(source, index):
    result = ffmpeg("-ss", f"{index/FPS:.9f}", "-i", source, "-frames:v", "1", "-f", "image2pipe", "-vcodec", "png", "pipe:1", capture=True)
    return Image.open(io.BytesIO(result.stdout)).convert("RGB")


def source_pcm(source):
    """Decode once without input seeking: AAC priming must not shift the first cut."""
    source=Path(source).resolve()
    stat=source.stat()
    key=hashlib.sha256(f"{source}|{stat.st_size}|{stat.st_mtime_ns}|pcm-v1".encode()).hexdigest()[:24]
    path=WORK/"audio"/(key+".wav")
    if not path.exists():
        path.parent.mkdir(parents=True,exist_ok=True)
        temp=path.with_name(key+".partial.wav")
        ffmpeg("-i",source,"-vn","-af","aresample=48000:async=1:first_pts=0","-ar",SR,"-ac",2,"-c:a","pcm_s16le",temp)
        temp.replace(path)
    return path


def voice_cut(pcm, start_frame, frames):
    with wave.open(str(pcm),"rb")as f:
        offset=start_frame*1600
        if offset>=f.getnframes():
            raise ValueError("Audio cut starts past the source")
        f.setpos(offset)
        out=np.frombuffer(f.readframes(frames*1600),dtype="<i2").reshape(-1,2).astype(np.float64)/32768
    if len(out)!=frames*1600:
        raise ValueError("Audio cut extends past the source")
    t=np.arange(len(out))/SR
    envelope=np.minimum(t/.006,1)*np.minimum((len(out)/SR-t)/.006,1)
    return out*envelope[:,None]*10**(-5/20)


def covers(recipe, source, output, only=None):
    output = Path(output)
    output.mkdir(parents=True,exist_ok=True)
    for p in recipe["reels"]:
        if only and p["no"] not in only:
            continue
        c = p["cover"]
        x,y,w,h = c["crop"]
        photo = frame(source,c["source_frame"]).crop((x,y,x+w,y+h))
        if photo.size != (1080,1642):
            raise ValueError("Cover recipe must retain the native-width photo")
        if c.get("tone_curve"):
            points = [list(map(float,v.split("/"))) for v in c["tone_curve"].split()]
            lut = np.interp(np.arange(256)/255,[v[0]for v in points],[v[1]for v in points])*255
            photo = photo.point(np.rint(lut).astype(int).tolist()*3)
        base = Image.new("RGB",(1080,1920),"#1D1C20")
        base.paste(photo,(0,0))
        arr = np.array(base)
        alpha = np.clip((np.arange(1920)-1442)/200,0,1)[:,None,None]
        arr = np.rint(arr*(1-alpha)+np.array([29,28,32])*alpha).astype(np.uint8)
        cover = Image.alpha_composite(Image.fromarray(arr).convert("RGBA"),graphics.text_plate(c["type"]))
        stem = f"{p['no']}-{p['style']}-portable"
        cover.save(output/(stem+".png"))
        cover.convert("RGB").save(output/(stem+".jpg"),quality=95)
        print("Cover ready:",p["no"],flush=True)


def render_one(profile, source, output, *, width=1080, seconds=None):
    p = copy.deepcopy(profile)
    if seconds is not None:
        p["frames"] = min(p["frames"],round(seconds*FPS))
    if p["frames"] < 1 or width < 128 or width%2:
        raise ValueError("Duration must be positive; width must be an even integer >= 128")
    height = round(width*16/9/2)*2
    folder = WORK/"render"/(p["no"]+f"-{width}-{p['frames']}")
    folder.mkdir(parents=True,exist_ok=True)
    output = Path(output)
    output.mkdir(parents=True,exist_ok=True)
    parts=[]
    voices=[]
    pcm=source_pcm(source)if p["audio"]!="music"else None
    for i,c in enumerate(p["cuts"]):
        offset = round(c["target_start"]*FPS)
        frames = min(c["frames"],p["frames"]-offset)
        if frames <= 0:
            break
        part = folder/f"cut-{i:02}.mp4"
        duration = frames/FPS
        if c.get("blank"):
            ffmpeg("-f","lavfi","-i",f"color=c=black:s={width}x{height}:r=30","-frames:v",frames,"-an","-c:v","libx264","-preset","fast","-crf","18","-pix_fmt","yuv420p",part,log=folder/f"cut-{i:02}.log")
            voice=np.zeros((frames*1600,2))
        else:
            x,y,w,h=c["crop"]
            vf=f"fps=30,crop={w}:{h}:{x}:{y},scale={width}:{height}:flags=lanczos,setsar=1,setpts=PTS-STARTPTS"
            ffmpeg("-ss",f"{c['start_frame']/FPS:.9f}","-i",source,"-vf",vf,"-frames:v",frames,"-an","-c:v","libx264","-preset","fast","-crf","18","-pix_fmt","yuv420p",part,log=folder/f"cut-{i:02}.log")
            if p["audio"] == "music":
                voice=np.zeros((frames*1600,2))
            else:
                voice=voice_cut(pcm,c["start_frame"],frames)
        voices.append(voice)
        parts.append(part)
        print(f"{p['no']} cut {i+1}: {frames} frames",flush=True)
    listing=folder/"concat.txt"
    # Only safe generated basenames go into concat syntax; source paths use argv.
    listing.write_text("".join(f"file '{f.name}'\n"for f in parts),encoding="utf-8")
    base=folder/"base.mp4"
    ffmpeg("-f","concat","-safe","1","-i",listing,"-an","-c:v","copy",base)
    mix=audio.mix(np.concatenate(voices),p)
    wav_write(folder/"mix.wav",mix)
    assets={key:graphics.text_plate(j).resize((width,height),Image.Resampling.LANCZOS) for key,j in p["assets"].items()}
    painted=folder/"painted.mp4"
    # Stream overlays through stdin; no thousands of full-size frame files.
    import subprocess
    from .core import binary
    args=[binary("ffmpeg"),"-hide_banner","-loglevel","error","-y","-i",str(base),"-f","rawvideo","-pix_fmt","rgba","-s",f"{width}x{height}","-r","30","-i","pipe:0","-filter_complex_threads","1","-filter_complex","[0:v][1:v]overlay=shortest=1:format=auto,format=yuv420p[v]","-map","[v]","-an","-frames:v",str(p["frames"]),"-c:v","libx264","-preset","fast","-crf","18",str(painted)]
    with (folder/"graphics.log").open("wb")as log:
        proc=subprocess.Popen(args,stdin=subprocess.PIPE,stderr=log)
        try:
            for k in range(p["frames"]):
                plate=Image.new("RGBA",(width,height))
                for layer in p["layers"]:
                    if layer["start_frame"]<=k<layer["end_frame"]:
                        plate.alpha_composite(assets[layer["asset"]])
                for e in p.get("accents",[]):
                    start=round(e["start"]*FPS)
                    if start<=k<start+e["frames"]:
                        plate.alpha_composite(graphics.accent(e,k-start).resize((width,height),Image.Resampling.LANCZOS))
                for e in p.get("glints",[]):
                    start=round(e["start"]*FPS)
                    if start<=k<start+24:
                        plate.alpha_composite(graphics.accent(e,k-start,natural=True).resize((width,height),Image.Resampling.LANCZOS))
                proc.stdin.write(plate.tobytes())
        finally:
            proc.stdin.close()
            code=proc.wait()
        if code:
            raise RuntimeError(f"Graphics renderer failed; see {folder/'graphics.log'}")
    target=output/f"{p['no']}-{p['style']}-portable.mp4"
    # No -frames:v at the audio mux stage: it used to truncate the AAC tail.
    ffmpeg("-i",painted,"-i",folder/"mix.wav","-map","0:v:0","-map","1:a:0","-c:v","copy","-c:a","aac","-b:a","256k","-ar",SR,"-ac",2,"-t",f"{p['frames']/FPS:.9f}","-movflags","+faststart",target)
    cues=[dict(c,end=min(c["end"],p["frames"]/FPS))for c in p["subtitles"]if c["start"]<p["frames"]/FPS]
    target.with_suffix(".srt").write_text(srt(cues),encoding="utf-8")
    report=verify(target,p["frames"],width,height)
    report.update(beauty="not applied; Apple Vision is macOS-only",audio_peak=float(np.abs(mix).max()),recipe_no=p["no"],preview=seconds is not None)
    write(target.with_suffix(".verification.json"),report)
    print("Rendered:",target,flush=True)
    return target


def verify(path, expected_frames=None, width=None, height=None):
    info=probe(path,count=True)
    v=next(s for s in info["streams"]if s["codec_type"]=="video")
    a=next(s for s in info["streams"]if s["codec_type"]=="audio")
    frames=int(v["nb_read_frames"])
    if expected_frames is not None and frames!=expected_frames:
        raise ValueError(f"Frame mismatch: {frames} != {expected_frames}")
    if width and (v["width"],v["height"])!=(width,height):
        raise ValueError("Wrong output dimensions")
    video_duration=frames/FPS
    delta=abs(float(a["duration"])-video_duration)
    if delta>.04:
        raise ValueError(f"Audio/video durations differ by {delta:.6f}s")
    ffmpeg("-xerror","-i",path,"-f","null","-",capture=True)
    return dict(frames=frames,width=v["width"],height=v["height"],fps=v["avg_frame_rate"],duration=video_duration,audio_duration=float(a["duration"]),duration_delta=delta,full_decode="passed")
