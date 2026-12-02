"""Pillow typography, font proof sheets and small original vector accents."""
from __future__ import annotations

import math
import os
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageColor, ImageDraw, ImageFilter, ImageFont
from fontTools.ttLib import TTFont

from .core import ROOT, read, sha256, write


def fetch_fonts():
    raise RuntimeError("공개 소스 예제에서는 글꼴을 다운로드하지 않습니다.")


def font_path(role):
    config = read(ROOT / "local.json") if (ROOT / "local.json").exists() else {}
    if role in config.get("fonts", {}):
        path = Path(config["fonts"][role]).expanduser()
        if not path.is_absolute():
            path = ROOT / path
        if not path.is_file():
            raise FileNotFoundError(path)
        return path
    manifest = read(ROOT / "recipes" / "fonts.json")
    if role in manifest:
        path = ROOT / ".tools" / "fonts" / manifest[role]["filename"]
    else:
        win = Path(os.environ.get("WINDIR", "C:/Windows")) / "Fonts"
        names = {"latin": ("arial.ttf", "Arial.ttf"), "latin-italic": ("ariali.ttf", "Arial Italic.ttf"),
                 "times": ("times.ttf", "Times New Roman.ttf"), "times-italic": ("timesi.ttf", "Times New Roman Italic.ttf")}
        if role not in names:
            raise ValueError(f"Unknown font role: {role}")
        a, b = names[role]
        path = win / a if os.name == "nt" else Path("/System/Library/Fonts/Supplemental") / b
    if not path.is_file():
        raise FileNotFoundError(f"Font {role}: {path}. Run fonts --download or set local.json fonts overrides.")
    return path


def rgba(color, opacity=1):
    return (*ImageColor.getrgb(color), round(255 * opacity))


@lru_cache(maxsize=32)
def cmap(path):
    with TTFont(path)as f:
        return set(f.getBestCmap())


def runs(text, item):
    """Only use a missing-glyph fallback when it is explicitly in the recipe."""
    primary=item["font"]
    result=[]
    for ch in text:
        role=primary
        if not ch.isspace()and ord(ch)not in cmap(str(font_path(primary))):
            role=item.get("fallback_font")
            if not role or ord(ch)not in cmap(str(font_path(role))):
                raise ValueError(f"Font {primary} lacks U+{ord(ch):04X} {ch!r}; choose an explicit recipe fallback")
        if result and result[-1][0]==role:
            result[-1]=(role,result[-1][1]+ch)
        else:result.append((role,ch))
    return result


def text_plate(job):
    size = (job.get("width", 1080), job.get("height", 1920))
    canvas = Image.new("RGBA", size)
    draw = ImageDraw.Draw(canvas)
    for r in job.get("rectangles", []):
        draw.rectangle((r["x"], r["y"], r["x"] + r["width"] - 1, r["y"] + r["height"] - 1),
                       fill=rgba(r["color"], r.get("opacity", 1)))
    for t in job.get("texts", []):
        lines = t["text"].split("\n")
        for i, line in enumerate(lines):
            if not line:
                continue
            pieces=[];cursor=0;bounds=[]
            for role,part in runs(line,t):
                font=ImageFont.truetype(str(font_path(role)),round(t["size"]))
                b=font.getbbox(part,anchor="ls")
                bounds.append((cursor+b[0],b[1],cursor+b[2],b[3]))
                pieces.append((cursor,part,font));cursor+=font.getlength(part)
            box=(math.floor(min(b[0]for b in bounds)),min(b[1]for b in bounds),math.ceil(max(b[2]for b in bounds)),max(b[3]for b in bounds))
            pad = math.ceil(max(t.get("outline_outer_px", 0), t.get("outline_px", 0)) + t.get("shadow_blur", 0) * 3 + 8)
            w, h = box[2] - box[0], box[3] - box[1]
            shape = (w + 2 * pad, h + 2 * pad)
            ink = Image.new("RGBA", shape)
            d = ImageDraw.Draw(ink)
            pos = (pad - box[0], pad - box[1])
            for key, color in [("outline_outer_px", "outline_outer_color"), ("outline_px", "outline_color")]:
                if t.get(key, 0):
                    for x,part,font in pieces:
                        d.text((pos[0]+x,pos[1]), part, font=font, anchor="ls", fill=rgba(t.get(color, "#333333")), stroke_width=max(1, round(t[key])), stroke_fill=rgba(t.get(color, "#333333")))
            for x,part,font in pieces:
                d.text((pos[0]+x,pos[1]), part, font=font, anchor="ls", fill=rgba(t.get("color", "#FFFFFF")))
            if t.get("italic_shear"):
                shear = t["italic_shear"]
                extra = math.ceil(abs(shear) * shape[1])
                ink = ink.transform((shape[0] + extra, shape[1]), Image.Transform.AFFINE,
                                    (1, shear, -extra, 0, 1, 0), Image.Resampling.BICUBIC)
            if t.get("shadow_opacity", 0):
                shadow = Image.new("RGBA", ink.size, rgba(t.get("shadow_color", "#000000")))
                alpha = ink.getchannel("A").filter(ImageFilter.GaussianBlur(t.get("shadow_blur", 4)))
                shadow.putalpha(alpha.point(lambda x: round(x * t["shadow_opacity"])))
                offset = round(t.get("shadow_offset", 2))
                shadow.alpha_composite(ink, (0, -offset))
                ink = shadow
            scale = min(1, t.get("max_width", 980) / max(w, 1))
            if scale < 1:
                ink = ink.resize((round(ink.width * scale), round(ink.height * scale)), Image.Resampling.LANCZOS)
            y = t["y"] + (i - (len(lines) - 1) / 2) * t.get("line_height", t["size"] * 1.25)
            canvas.alpha_composite(ink, (round(t.get("x", size[0] / 2) - ink.width / 2), round(y - ink.height / 2)))
    return canvas


def accent(e, k, *, natural=False):
    """Small shapes are antialiased; no sampled reference graphics."""
    scale = 3
    out = Image.new("RGBA", (1080 * scale, 1920 * scale))
    d = ImageDraw.Draw(out)
    u = k / (e.get("frames", 24) - 1)
    opacity = .44 * math.sin(math.pi * u) ** 2 if natural else min(1, u / .16, max(0, (1 - u) / .25)) * .9
    c = rgba(e.get("color", "#FFFFFF"), opacity)
    x, y, w = e["x"], e["y"], e.get("width", 19)
    kind = "glint" if natural else e["kind"]
    def line(points, width=4.5):
        d.line([(round(a * scale), round(b * scale)) for a, b in points], fill=c, width=round(width * scale), joint="curve")
    def dot(a, b, r):
        d.ellipse(((a-r)*scale, (b-r)*scale, (a+r)*scale, (b+r)*scale), fill=c)
    if kind == "underline":
        length = w * (1 - (1 - min(1, u / .36)) ** 3)
        line([(x-w/2, y), (x-w/2+length*.55, y+2.5), (x-w/2+length, y-1)], 5.5)
        dot(x-w/2+length+9, y-1, 2.3)
    elif kind == "glint":
        s = w if natural else w * (.7 + .3 * math.sin(math.pi * u))
        d.polygon([(x*scale,(y-s)*scale),((x+2)*scale,(y-2)*scale),((x+s)*scale,y*scale),((x+2)*scale,(y+2)*scale),(x*scale,(y+s)*scale),((x-2)*scale,(y+2)*scale),((x-s)*scale,y*scale),((x-2)*scale,(y-2)*scale)], fill=c)
    elif kind == "heart":
        # Parametric thin heart, bounded to approximately 2w x 2w.
        dy = 9 * (1 - (1-u)**3)
        points = [(x + w * math.sin(t)**3, y - dy - w*(13*math.cos(t)-5*math.cos(2*t)-2*math.cos(3*t)-math.cos(4*t))/16)
                  for t in [i*2*math.pi/120 for i in range(121)]]
        line(points)
    elif kind == "accent":
        for a,b,cx,cy in [(0,-.55,.45,-1.05),(.13,.13,.83,.09),(.08,.6,.56,1)]:
            line([(x+a*w,y+b*w),(x+cx*w,y+cy*w)])
    elif kind == "notice":
        line([(x,y-w),(x,y+w*.25)],5)
        dot(x,y+w*.7,3.5)
    elif kind == "check":
        line([(x-w*.6,y),(x-w*.15,y+w*.45),(x+w*.8,y-w*.6)],5)
    else:
        raise ValueError(kind)
    return out.resize((1080,1920),Image.Resampling.LANCZOS)


def proof(recipe, output):
    roles = sorted({t["font"] for p in recipe["reels"] for j in [*p["assets"].values(), p["cover"]["type"]] for t in j.get("texts", [])})
    result = []
    image = Image.new("RGB", (1080, len(roles) * 150), "#242329")
    d = ImageDraw.Draw(image)
    for i, role in enumerate(roles):
        p = font_path(role)
        d.text((35, i*150+12), role, font=ImageFont.truetype(str(font_path("latin")),22), fill="#F1C7DC")
        text = "같은 옷, 가방 하나로 다른 분위기" if role not in {"latin","latin-italic","times","times-italic"} else "Live commerce diary 012345"
        d.text((35, i*150+50), text, font=ImageFont.truetype(str(p),48), fill="white")
        result.append({"role":role,"path":str(p),"sha256":sha256(p)})
    Path(output).mkdir(parents=True, exist_ok=True)
    coverage=[]
    for p in recipe["reels"]:
        for name,j in [*p["assets"].items(),("cover",p["cover"]["type"])]:
            for t in j.get("texts",[]):
                # Raises on any missing Korean character or unapproved fallback.
                parts=runs(t["text"].replace("\n"," "),t)
                coverage.append(dict(no=p["no"],asset=name,text=t["text"],font=t["font"],fallback_runs=[dict(font=r,text=s)for r,s in parts if r!=t["font"]]))
    image.save(Path(output)/"font-proof.jpg",quality=94)
    write(Path(output)/"font-proof.json",result)
    write(Path(output)/"glyph-coverage.json",coverage)
    return result
