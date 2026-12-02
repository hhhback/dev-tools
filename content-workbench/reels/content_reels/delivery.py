"""Portable local delivery bundles and a loopback-only player with byte ranges."""
from __future__ import annotations

import html
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import mimetypes
from pathlib import Path
import re
import shutil
from urllib.parse import unquote, urlparse
import zipfile

from .core import sha256, write


def bundle(source, dest):
    source, dest = Path(source).resolve(), Path(dest).resolve()
    if dest.exists():
        raise FileExistsError(f"Bundle destination already exists: {dest}")
    videos = sorted(source.glob("*.mp4"))
    if not videos:
        raise ValueError("No MP4 exports found")
    dest.mkdir(parents=True)
    entries=[]
    for video in videos:
        files=[]
        for ext in [".mp4",".png",".jpg",".srt"]:
            f=video.with_suffix(ext)
            if f.exists():
                shutil.copy2(f,dest/f.name)
                files.append(dict(file=f.name,bytes=f.stat().st_size,sha256=sha256(f)))
        entries.append(dict(no=video.name[:2],video=video.name,poster=video.with_suffix(".jpg").name if video.with_suffix(".jpg").exists() else None,files=files))
    write(dest/"manifest.json",dict(schema=1,reels=entries))
    (dest/"README.txt").write_text("Content Workbench local delivery\n\nKeep this folder together.\nFrom the cloned repo run:\n  .\\reels\\run.ps1 serve --folder <this-folder>\nOpen http://127.0.0.1:8767\n\nMP4 contains baked captions and effects. SRT is supplied for editing.\nDo not import both the baked MP4 and the SRT as visible captions, or they will duplicate.\nNo account credentials or original full broadcast are included.\n",encoding="utf-8")
    archive=dest.with_suffix(".zip")
    if archive.exists():
        raise FileExistsError(archive)
    with zipfile.ZipFile(archive,"w",zipfile.ZIP_STORED,allowZip64=True)as z:
        for f in dest.iterdir():
            z.write(f,arcname=dest.name+"/"+f.name)
    print(f"Transfer folder: {dest}\nTransfer ZIP: {archive}")
    return dest


def handler(folder):
    folder=Path(folder).resolve()
    videos=sorted(folder.glob("*.mp4"))
    allowed={f.name:f for v in videos for f in [v,v.with_suffix(".jpg"),v.with_suffix(".png"),v.with_suffix(".srt")]if f.is_file()}
    class Handler(BaseHTTPRequestHandler):
        def do_HEAD(self):
            self.respond(head=True)
        def do_GET(self):
            self.respond()
        def respond(self,head=False):
            path=unquote(urlparse(self.path).path).lstrip("/")
            if path=="":
                cards=[]
                for i,v in enumerate(videos):
                    poster=v.with_suffix(".jpg").name if v.with_suffix(".jpg").exists()else""
                    name=html.escape(v.name,quote=True)
                    cards.append(f'<article><h2>{name}</h2><video controls playsinline preload="metadata" poster="/{html.escape(poster,quote=True)}" src="/{name}"></video></article>')
                body=('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>콘텐츠 워크벤치 · 릴스</title><style>body{background:#171719;color:#fff;font:16px system-ui;margin:24px}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:24px}video{width:100%;max-height:80vh;border-radius:18px;background:#000}h2{font-size:16px;overflow-wrap:anywhere}</style><h1>콘텐츠 워크벤치 · 릴스</h1><main>'+''.join(cards)+'</main>').encode()
                self.send_response(200);self.send_header("Content-Type","text/html; charset=utf-8");self.send_header("Content-Length",str(len(body)));self.send_header("Cache-Control","no-store");self.end_headers()
                if not head:self.wfile.write(body)
                return
            f=allowed.get(path)
            if f is None:
                self.send_error(404);return
            size=f.stat().st_size;start=0;end=size-1;status=200
            requested=self.headers.get("Range")
            if requested:
                m=re.fullmatch(r"bytes=(\d*)-(\d*)",requested)
                if not m or not any(m.groups()):
                    self.send_error(416);return
                a,b=m.groups()
                if a:
                    start=int(a);end=min(int(b)if b else size-1,size-1)
                else:
                    start=max(0,size-int(b))
                if start>=size or start>end:
                    self.send_response(416);self.send_header("Content-Range",f"bytes */{size}");self.end_headers();return
                status=206
            self.send_response(status)
            self.send_header("Content-Type",mimetypes.guess_type(f.name)[0]or"application/octet-stream")
            self.send_header("Accept-Ranges","bytes")
            self.send_header("Content-Length",str(end-start+1))
            self.send_header("Cache-Control","no-store")
            if status==206:self.send_header("Content-Range",f"bytes {start}-{end}/{size}")
            self.end_headers()
            if not head:
                try:
                    with f.open("rb")as src:
                        src.seek(start);remaining=end-start+1
                        while remaining:
                            chunk=src.read(min(1024*1024,remaining))
                            if not chunk:break
                            self.wfile.write(chunk);remaining-=len(chunk)
                except (BrokenPipeError,ConnectionResetError):pass
        def log_message(self,*args):
            pass
    return Handler


def serve(folder,port):
    if not list(Path(folder).glob("*.mp4")):
        raise ValueError("No MP4 files in the player folder")
    server=ThreadingHTTPServer(("127.0.0.1",port),handler(folder))
    print(f"Open http://127.0.0.1:{port} (Ctrl+C stops the player)",flush=True)
    try:server.serve_forever()
    except KeyboardInterrupt:pass
    finally:server.server_close()
