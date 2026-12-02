"""Synthetic integration tests: no user footage, account, or private media required."""
import copy
from http.server import ThreadingHTTPServer
import json
from pathlib import Path
import tempfile
import threading
import unittest
import urllib.error
import urllib.request

import numpy as np

from content_reels import audio, delivery, graphics, render
from content_reels.core import FPS, ROOT, SR, ffmpeg, load_recipe, read, sha256, wav_read, wav_write, write


class WorkflowTests(unittest.TestCase):
    def test_example_recipe_uses_synthetic_source_and_has_no_external_id(self):
        recipe = load_recipe()
        self.assertEqual([p["no"] for p in recipe["reels"]], ["demo"])
        self.assertEqual(recipe["reels"][0]["frames"], 60)
        self.assertNotIn("sha256", recipe["source"])

    def test_sfx_timing_and_levels(self):
        p=copy.deepcopy(load_recipe()["reels"][0]);p.update(frames=300,audio="speech")
        result=audio.mix(np.zeros((480000,2)),p)
        start=round(p["accents"][0]["audio_start"]*SR)
        self.assertEqual(float(np.abs(result[:start]).max()),0)
        self.assertGreater(float(np.abs(result[start:start+12000]).max()),.03)
        self.assertLess(float(np.abs(result).max()),.11)

    def test_missing_glyphs_fail_without_declared_fallback(self):
        item=dict(font="times-italic")
        with self.assertRaises(ValueError):graphics.runs("한글",item)
        self.assertEqual(graphics.runs("☆",dict(font="times-italic",fallback_font="serif-bold")),[("serif-bold","☆")])

    def test_render_hangul_paths_audio_cuts_and_delivery(self):
        with tempfile.TemporaryDirectory(prefix="content-")as tmp:
            root=Path(tmp)/"한글 경로 with spaces";root.mkdir()
            source=root/"원본 영상.mp4"
            rng=np.random.default_rng(42)
            voice=rng.normal(0,.06,(3*SR,2))
            wav_write(root/"source.wav",voice)
            ffmpeg("-f","lavfi","-i","testsrc2=size=1080x1920:rate=30:duration=3","-i",root/"source.wav","-c:v","libx264","-preset","ultrafast","-crf","28","-c:a","aac","-b:a","256k","-pix_fmt","yuv420p","-t","3",source)
            p=copy.deepcopy(load_recipe()["reels"][0])
            p.update(no="test",frames=60,accents=[],glints=[],layers=[dict(asset="caption",start_frame=0,end_frame=60)],assets={"caption":dict(texts=[dict(text="한글 자막 테스트",font="pen-bold",size=64,y=1490,color="#FFFFFF",outline_px=3)])},subtitles=[dict(start=0,end=2,text="한글 자막 테스트")],cuts=[dict(start_frame=0,end_frame=30,frames=30,target_start=0,crop=[78,278,924,1642]),dict(start_frame=60,end_frame=90,frames=30,target_start=1,crop=[78,278,924,1642])])
            target=render.render_one(p,source,root/"출력",width=180)
            result=render.verify(target,60,180,320)
            self.assertLess(result["duration_delta"],.024)
            ffmpeg("-i",target,"-vn","-ar",SR,"-ac",2,"-c:a","pcm_s16le",root/"decoded.wav")
            decoded=wav_read(root/"decoded.wav")
            ffmpeg("-i",source,"-vn","-ar",SR,"-ac",2,"-c:a","pcm_s16le",root/"original.wav")
            original=wav_read(root/"original.wav")
            # Correlate actual source waveform in the interior of both reordered cuts.
            for a,b in [(0,0),(SR,2*SR)]:
                reference=original[b+1000:b+21000,0]
                candidate=decoded[a+1000:a+21000,0]
                correlations=[np.corrcoef(reference[80:-80],candidate[80+lag:len(candidate)-80+lag])[0,1]for lag in range(-40,41)]
                lag=int(np.argmax(correlations))-40
                print(f"Audio source correlation: lag={lag} samples, r={max(correlations):.4f}")
                self.assertLessEqual(abs(lag),48)  # <= 1 ms, including AAC encoder differences
                self.assertGreater(max(correlations),.8)
            self.assertIn("한글",target.with_suffix(".srt").read_text(encoding="utf-8"))
            # Latest real-photo cover construction also runs on a fixture.
            p["no"]="test";p["cover"]["source_frame"]=30
            render.covers({"reels":[p]},source,root/"출력")
            server=ThreadingHTTPServer(("127.0.0.1",0),delivery.handler(root/"출력"))
            thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
            url=f"http://127.0.0.1:{server.server_port}"
            try:
                self.assertIn("video",urllib.request.urlopen(url).read().decode())
                req=urllib.request.Request(url+"/"+urllib.parse.quote(target.name),headers={"Range":"bytes=10-29"})
                with urllib.request.urlopen(req)as response:
                    self.assertEqual(response.status,206);self.assertEqual(response.read(),target.read_bytes()[10:30])
                with self.assertRaises(urllib.error.HTTPError):urllib.request.urlopen(url+"/../local.json")
            finally:
                server.shutdown();server.server_close();thread.join()
            dest=delivery.bundle(root/"출력",root/"transfer")
            manifest=read(dest/"manifest.json")
            self.assertEqual(manifest["reels"][0]["files"][0]["sha256"],sha256(target))
            self.assertTrue(dest.with_suffix(".zip").is_file())


if __name__=="__main__":unittest.main()
