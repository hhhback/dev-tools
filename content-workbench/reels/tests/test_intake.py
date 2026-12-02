"""New-source intake must prepare evidence, never infer approval or reuse a recipe."""
import contextlib
import io
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from content_reels import analysis, cli
from content_reels.core import ffmpeg, read, sha256


class IntakeTests(unittest.TestCase):
    def test_silent_short_landscape_clip_has_a_frame_and_no_false_selection(self):
        with tempfile.TemporaryDirectory(prefix="content-intake-") as tmp:
            root=Path(tmp);source=root/"새 원본 with spaces.mp4";output=root/"검토"
            ffmpeg("-f","lavfi","-i","color=c=blue:s=160x90:r=24:d=0.25",
                   "-c:v","libx264","-pix_fmt","yuv420p",source)
            result=analysis.intake(source,output,interval=6)
            self.assertEqual(result["frame_count"],1)
            manifest=read(output/"intake.json");proposal=read(output/"template-proposal.json")
            self.assertEqual(manifest["source"]["sha256"],sha256(source))
            self.assertEqual((manifest["source"]["width"],manifest["source"]["height"]),(160,90))
            self.assertEqual(manifest["review"]["audio_status"],"no_audio_stream")
            self.assertFalse((output/"speech.wav").exists())
            self.assertEqual(proposal["state"],"needs_content_review")
            self.assertEqual(proposal["recommendations"],[])
            self.assertIsNone(proposal["selected"])
            index=read(output/"frame-index.json")
            self.assertEqual(index[0]["approximate_source_time"],0)
            self.assertTrue((output/index[0]["file"]).is_file())
            self.assertTrue((output/"sheet-01.jpg").is_file())
            with self.assertRaises(FileExistsError):
                analysis.intake(source,output)

    def test_cli_prepares_audio_without_loading_the_existing_broadcast_recipe(self):
        with tempfile.TemporaryDirectory(prefix="content-intake-") as tmp:
            root=Path(tmp);source=root/"new.mp4";output=root/"review"
            ffmpeg("-f","lavfi","-i","testsrc2=s=160x90:r=25:d=2",
                   "-f","lavfi","-i","sine=frequency=440:duration=2",
                   "-c:v","libx264","-pix_fmt","yuv420p","-c:a","aac","-shortest",source)
            with patch("sys.argv",["content-reels","intake","--source",str(source),"--output",str(output),"--interval","1"]), \
                 patch.object(cli,"load_recipe",side_effect=AssertionError("Existing broadcast recipe must not be read")), \
                 contextlib.redirect_stdout(io.StringIO()):
                cli.main()
            manifest=read(output/"intake.json")
            self.assertEqual(manifest["review"]["visual_status"],"pending")
            self.assertEqual(manifest["review"]["audio_status"],"pending")
            self.assertTrue((output/"speech.wav").is_file())
            self.assertEqual(manifest["sampling"]["frame_count"],2)

    def test_invalid_sampling_interval_fails(self):
        for interval in [0,-1,float("nan"),float("inf")]:
            with self.subTest(interval=interval),self.assertRaises(ValueError):
                analysis.analyze("unused.mp4","unused-output",interval)


if __name__=="__main__":
    unittest.main()
