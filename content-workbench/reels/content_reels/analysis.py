"""Index the full broadcast at regular intervals; transcripts remain local."""
import math
from pathlib import Path
from PIL import Image, ImageDraw
from .core import WORK, ffmpeg, probe, sha256, write


def analyze(source, output, interval=6):
    if not math.isfinite(interval) or interval<1:
        raise ValueError("interval must be >= 1 second")
    output=Path(output);frames=output/"frames";frames.mkdir(parents=True,exist_ok=True)
    if list(frames.glob("*.jpg")):
        raise FileExistsError("Use a fresh analysis folder to avoid stale frame indexes")
    info=probe(source)
    video=next((s for s in info.get("streams",[]) if s.get("codec_type")=="video"),None)
    if video is None:
        raise ValueError("Source has no video stream")
    has_audio=any(s.get("codec_type")=="audio" for s in info["streams"])
    write(output/"media-info.json",info)
    try:
        duration=float(info.get("format",{}).get("duration") or video.get("duration") or 0)
    except (TypeError,ValueError):
        duration=0
    short=0<duration<interval
    if not short:
        ffmpeg("-i",source,"-vf",f"fps=1/{interval},scale=240:-2","-pix_fmt","yuvj420p","-q:v","3",frames/"%05d.jpg")
    indexes=[]
    paths=sorted(frames.glob("*.jpg"))
    # A clip shorter than one sampling interval may yield no fps-filter frames.
    fallback=not paths
    if fallback:
        ffmpeg("-i",source,"-frames:v","1","-vf","scale=240:-2","-pix_fmt","yuvj420p","-q:v","3",frames/"00001.jpg")
        paths=sorted(frames.glob("*.jpg"))
    if not paths:
        raise ValueError("No decodable video frame was found")
    for i,p in enumerate(paths):
        # The fps filter chooses a frame near the interval midpoint.
        indexes.append(dict(file="frames/"+p.name,approximate_source_time=0 if fallback else (i+.5)*interval))
    for page in range(math.ceil(len(paths)/30)):
        sheet=Image.new("RGB",(1200,6*456),"#202124");d=ImageDraw.Draw(sheet)
        for j,p in enumerate(paths[page*30:(page+1)*30]):
            im=Image.open(p).convert("RGB");im.thumbnail((240,426))
            x=(j%5)*240;y=(j//5)*456;sheet.paste(im,(x,y))
            sec=indexes[page*30+j]["approximate_source_time"]
            d.text((x+5,y+428),f"~{int(sec)//3600:02}:{int(sec)//60%60:02}:{sec%60:05.2f}",fill="white")
        sheet.save(output/f"sheet-{page+1:02}.jpg",quality=90)
    write(output/"frame-index.json",indexes)
    if has_audio:
        ffmpeg("-i",source,"-vn","-ar","16000","-ac","1","-c:a","pcm_s16le",output/"speech.wav")
    print(f"Analysis assets: {output}; {len(paths)} frames. Content review and template recommendation are still pending.")
    return dict(media=info,video=video,has_audio=has_audio,frame_count=len(paths))


def intake(source, output=None, interval=6):
    """Prepare an arbitrary new video for Codex review, without selecting a style."""
    source=Path(source).resolve()
    if not source.is_file():
        raise FileNotFoundError(source)
    before=source.stat()
    fingerprint=sha256(source)
    output=Path(output) if output is not None else WORK/"intake"/f"{source.stem[:60]}-{fingerprint[:12]}"
    if output.exists() and (not output.is_dir() or any(output.iterdir())):
        raise FileExistsError("Use a fresh intake folder; do not reuse another source's analysis or selection")
    result=analyze(source,output,interval)
    after=source.stat()
    if (before.st_size,before.st_mtime_ns)!=(after.st_size,after.st_mtime_ns):
        raise RuntimeError("Source changed during intake. Prepare a fresh intake from the stable file")
    manifest=dict(
        schema=1,
        source=dict(path=str(source),sha256=fingerprint,bytes=after.st_size,
                    duration=result["media"].get("format",{}).get("duration",result["video"].get("duration")),
                    width=result["video"]["width"],height=result["video"]["height"],
                    frame_rate=result["video"].get("avg_frame_rate")),
        sampling=dict(interval_seconds=interval,frame_count=result["frame_count"],
                      frame_index="frame-index.json",timing="approximate interval midpoints; short-clip fallback is 0 seconds"),
        review=dict(visual_status="pending",audio_status="pending" if result["has_audio"] else "no_audio_stream",
                    audio_file="speech.wav" if result["has_audio"] else None),
        proposal_file="template-proposal.json",
        next_action="Codex: inspect frames and audio, recommend 1–2 evidence-based styles with Instagram references, then obtain a choice before editing."
    )
    write(output/"intake.json",manifest)
    write(output/"template-proposal.json",dict(
        schema=1,source_sha256=fingerprint,state="needs_content_review",
        observations=[],recommendations=[],selected=None))
    return dict(output=str(output.resolve()),state="needs_content_review",source_sha256=fingerprint,
                frame_count=result["frame_count"],has_audio=result["has_audio"])
