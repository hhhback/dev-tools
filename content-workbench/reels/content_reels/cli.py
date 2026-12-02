from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys

from . import analysis, delivery, graphics, render
from .core import ROOT, WORK, binary, load_recipe, read, run, write


def main():
    if hasattr(sys.stdout,"reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    ap=argparse.ArgumentParser(description="Content Workbench local reel workflow")
    ap.add_argument("--recipe",type=Path,help="Alternate schema-1 recipe JSON")
    sub=ap.add_subparsers(dest="command",required=True)
    init=sub.add_parser("init",help="Save the original broadcast path locally")
    init.add_argument("--source",type=Path,required=True)
    intake=sub.add_parser("intake",help="Prepare any new video for content review and template proposals")
    intake.add_argument("--source",type=Path,required=True)
    intake.add_argument("--output",type=Path)
    intake.add_argument("--interval",type=float,default=6)
    doctor=sub.add_parser("doctor")
    doctor.add_argument("--check-source",action="store_true")
    fonts=sub.add_parser("fonts")
    fonts.add_argument("--download",action="store_true")
    fonts.add_argument("--proof",action="store_true")
    for command in ["render","covers","analyze"]:
        p=sub.add_parser(command)
        p.add_argument("--source",type=Path)
        p.add_argument("--output",type=Path,default=WORK/command)
        if command in {"render","covers"}:p.add_argument("--only",nargs="+")
        if command=="render":
            p.add_argument("--width",type=int,default=1080)
            p.add_argument("--seconds",type=float,help="Short preview; omit for full output")
        if command=="analyze":p.add_argument("--interval",type=int,default=6)
    v=sub.add_parser("verify");v.add_argument("file",type=Path)
    b=sub.add_parser("bundle");b.add_argument("--from",dest="source",type=Path,required=True);b.add_argument("--to",dest="dest",type=Path,required=True)
    s=sub.add_parser("serve");s.add_argument("--folder",type=Path,default=WORK/"render");s.add_argument("--port",type=int,default=8767)
    args=ap.parse_args()
    try:
        if args.command=="intake":
            print(json.dumps(analysis.intake(args.source,args.output,args.interval),ensure_ascii=False,indent=2))
            return
        recipe=load_recipe(args.recipe)
        if args.command=="init":
            source=render.source_check(args.source,recipe,check_hash=True)
            conf=read(ROOT/"local.json")if(ROOT/"local.json").exists()else{}
            conf["source"]=str(source);write(ROOT/"local.json",conf)
            print(f"Local source configured: {source}")
        elif args.command=="doctor":
            print("Python:",sys.version.split()[0])
            for name in ["ffmpeg","ffprobe"]:
                text=run([binary(name),"-version"],capture=True).stdout.decode("utf-8",errors="replace").splitlines()[0]
                print(text)
            enc=run([binary("ffmpeg"),"-hide_banner","-encoders"],capture=True).stdout.decode()
            if "libx264"not in enc:raise RuntimeError("FFmpeg lacks libx264")
            results=graphics.proof(recipe,WORK/"font-proof")
            print("Actual font files:",len(results),"(see .work/font-proof)")
            print(f"Recipe: {len(recipe['reels'])} reel(s),",sum(p["frames"]for p in recipe["reels"]),"frames")
            if args.check_source:
                conf=read(ROOT/"local.json");render.source_check(conf["source"],recipe,check_hash=True);print("Source SHA-256: matched")
        elif args.command=="fonts":
            if args.download:graphics.fetch_fonts()
            if args.proof:print(json.dumps(graphics.proof(recipe,WORK/"font-proof"),ensure_ascii=False,indent=2))
        elif args.command in {"render","covers","analyze"}:
            configured=read(ROOT/"local.json").get("source")if(ROOT/"local.json").exists()else None
            source=args.source or configured
            if not source:raise ValueError("Run init --source <full-video.mp4> first, or pass --source")
            source=render.source_check(source,recipe)
            if args.command=="render":
                for p in recipe["reels"]:
                    if not args.only or p["no"]in args.only:render.render_one(p,source,args.output,width=args.width,seconds=args.seconds)
            elif args.command=="covers":render.covers(recipe,source,args.output,args.only)
            else:analysis.analyze(source,args.output,args.interval)
        elif args.command=="verify":print(json.dumps(render.verify(args.file),indent=2))
        elif args.command=="bundle":delivery.bundle(args.source,args.dest)
        elif args.command=="serve":delivery.serve(args.folder,args.port)
    except (ValueError,RuntimeError,FileNotFoundError,FileExistsError,KeyError)as error:
        ap.exit(1,f"Error: {error}\n")


if __name__=="__main__":main()
