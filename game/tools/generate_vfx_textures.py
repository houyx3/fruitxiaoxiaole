#!/usr/bin/env python3
"""Render soft-alpha VFX textures (no hard edges!) for fruit power effects.

All textures are pure-white alpha masks where tinting is used, or pre-colored glossy sprites (crescent blade).
"""
from __future__ import annotations

import math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

GAME = Path(__file__).resolve().parents[1]
OUT = GAME / "assets" / "resources" / "ui"
OUT.mkdir(parents=True, exist_ok=True)


def make_beam_glow() -> None:
    # 512 x 128 horizontal laser beam profile: pure white RGB, smooth multi-Gaussian alpha, feathered tips.
    w, h = 512, 128
    im = Image.new("RGBA", (w, h))
    px = im.load()
    for y in range(h):
        ny = (y - (h - 1) / 2) / (h / 2)  # -1..1
        # Outer soft glow + medium band + white core alpha profile
        a_outer = 0.34 * math.exp(-((ny / 0.78) ** 2))
        a_mid = 0.46 * math.exp(-((ny / 0.36) ** 2))
        a_core = 1.0 * math.exp(-((ny / 0.12) ** 2))
        alpha = min(1.0, a_outer + a_mid + a_core)
        for x in range(w):
            u = x / (w - 1)
            # Smooth feathered tips (about 9% taper on each end)
            tip = min(1.0, u / 0.085, (1.0 - u) / 0.085)
            tip = max(0.0, tip)
            a = int(255 * alpha * (tip ** 0.75))
            px[x, y] = (255, 255, 255, a)
    im.save(OUT / "beam_glow.png")


def make_shock_ring() -> None:
    size = 256
    im = Image.new("RGBA", (size, size))
    px = im.load()
    cx = cy = size / 2
    for y in range(size):
        for x in range(size):
            d = math.hypot(x + 0.5 - cx, y + 0.5 - cy) / (size / 2)  # 0..1
            r0 = 0.80
            alpha = 0.95 * math.exp(-(((d - r0) / 0.065) ** 2)) + 0.22 * math.exp(-(((d - r0) / 0.18) ** 2))
            if d > 0.99:
                alpha = 0.0
            px[x, y] = (255, 255, 255, int(255 * min(1.0, alpha)))
    im.save(OUT / "shock_ring.png")


def make_burst_glow() -> None:
    size = 256
    im = Image.new("RGBA", (size, size))
    px = im.load()
    cx = cy = size / 2
    for y in range(size):
        for x in range(size):
            d = math.hypot(x + 0.5 - cx, y + 0.5 - cy) / (size / 2)
            alpha = math.exp(-((d / 0.38) ** 2)) * 0.95 + 0.25 * math.exp(-((d / 0.72) ** 2))
            px[x, y] = (255, 255, 255, int(255 * min(1.0, alpha)))
    im.save(OUT / "burst_glow.png")


def make_crescent_blade() -> None:
    S = 1024  # 4x supersample
    mask = Image.new("L", (S, S), 0)
    md = ImageDraw.Draw(mask)
    # Outer circle & inner cutout offset -> sharp-pointed crescent moon blade opening to right.
    cx, cy, R = 460, 512, 430
    md.ellipse((cx - R, cy - R, cx + R, cy + R), fill=255)
    cut = Image.new("L", (S, S), 0)
    cd = ImageDraw.Draw(cut)
    cx2, cy2, R2 = 665, 415, 425
    cd.ellipse((cx2 - R2, cy2 - R2, cx2 + R2, cy2 + R2), fill=255)
    # Subtract cut from mask
    from PIL import ImageChops
    mask = ImageChops.subtract(mask, cut)

    # Golden gradient body + brighter inner rim
    body = Image.new("RGBA", (S, S))
    bp = body.load()
    for y in range(S):
        for x in range(S):
            if mask.getpixel((x, y)) == 0:
                bp[x, y] = (0, 0, 0, 0)
                continue
            # Radial highlight towards inner cutting edge (upper right region)
            t = max(0.0, min(1.0, (y - 120) / 780.0))
            # Blend bright cream -> vivid gold -> deep amber
            r = int(255 - 18 * t)
            g = int(246 - 72 * t)
            b = int(168 - 105 * t)
            bp[x, y] = (r, g, b, 255)

    # Spine darker outline & inner cutting-edge highlight via edge erosion difference
    inner = mask.filter(ImageFilter.MinFilter(21))
    rim = ImageChops.subtract(mask, inner)
    rim_inner = inner.filter(ImageFilter.MinFilter(17))
    inner_band = ImageChops.subtract(inner, rim_inner)

    rim_layer = Image.new("RGBA", (S, S), (166, 92, 12, 255))
    rim_layer.putalpha(rim)
    body.alpha_composite(rim_layer)

    hi_layer = Image.new("RGBA", (S, S), (255, 255, 235, 240))
    hi_layer.putalpha(inner_band)
    body.alpha_composite(hi_layer)

    # Outer soft glow halo
    glow = mask.filter(ImageFilter.GaussianBlur(46)).point(lambda a: int(a * 0.62))
    halo = Image.new("RGBA", (S, S), (255, 214, 80, 255))
    halo.putalpha(glow)
    canvas = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    canvas.alpha_composite(halo)
    canvas.alpha_composite(body)

    final = canvas.resize((256, 256), Image.Resampling.LANCZOS)
    final.save(OUT / "crescent_blade.png")


def make_star_ray() -> None:
    S = 1024
    im = Image.new("RGBA", (S, S))
    d = ImageDraw.Draw(im)
    # Soft glow behind
    glow = Image.new("L", (S, S), 0)
    gd = ImageDraw.Draw(glow)
    cx = cy = S // 2
    # 4-point star ray (long points on X and Y)
    pts = [
        (cx, cy - 450), (cx + 78, cy - 78), (cx + 450, cy), (cx + 78, cy + 78),
        (cx, cy + 450), (cx - 78, cy + 78), (cx - 450, cy), (cx - 78, cy - 78),
    ]
    gd.polygon(pts, fill=255)
    blur = glow.filter(ImageFilter.GaussianBlur(55))
    halo = Image.new("RGBA", (S, S), (220, 255, 130, 255))
    halo.putalpha(blur.point(lambda a: int(a * 0.75)))
    im.alpha_composite(halo)
    # Star body gradient-ish (outer bright lime-gold to white center)
    d.polygon(pts, fill=(212, 246, 92, 255))
    inner_pts = [
        (cx, cy - 360), (cx + 56, cy - 56), (cx + 360, cy), (cx + 56, cy + 56),
        (cx, cy + 360), (cx - 56, cy + 56), (cx - 360, cy), (cx - 56, cy - 56),
    ]
    d.polygon(inner_pts, fill=(255, 250, 200, 255))
    d.ellipse((cx - 95, cy - 95, cx + 95, cy + 95), fill=(255, 255, 255, 255))
    im.resize((256, 256), Image.Resampling.LANCZOS).save(OUT / "star_ray.png")


def make_juice_splat() -> None:
    S = 1024
    im = Image.new("RGBA", (S, S))
    d = ImageDraw.Draw(im)
    import random
    rnd = random.Random(9182)
    cx = cy = S // 2
    # Organic overlapping lobes for liquid splat
    d.ellipse((cx - 240, cy - 235, cx + 240, cy + 235), fill=255)
    for i in range(14):
        ang = (i / 14.0) * math.tau + rnd.uniform(-0.12, 0.12)
        dist = rnd.uniform(190, 275)
        r = rnd.uniform(75, 135)
        x = cx + math.cos(ang) * dist
        y = cy + math.sin(ang) * dist
        d.ellipse((x - r, y - r, x + r, y + r), fill=255)
    # Detached small droplets around perimeter
    for i in range(16):
        ang = rnd.uniform(0, math.tau)
        dist = rnd.uniform(320, 440)
        r = rnd.uniform(22, 48)
        x = cx + math.cos(ang) * dist
        y = cy + math.sin(ang) * dist
        d.ellipse((x - r, y - r, x + r, y + r), fill=255)
    # Fill RGB white with alpha from mask (shape as alpha map)
    alpha = im.getchannel("A").filter(ImageFilter.GaussianBlur(2))
    out = Image.new("RGBA", (S, S), (255, 255, 255, 0))
    out.putalpha(alpha)
    out.resize((256, 256), Image.Resampling.LANCZOS).save(OUT / "juice_splat.png")


def main() -> int:
    make_beam_glow()
    make_shock_ring()
    make_burst_glow()
    make_crescent_blade()
    make_star_ray()
    make_juice_splat()

    # QA preview sheet (over dark & cream half to check glow vs light background)
    sheet = Image.new("RGBA", (1200, 640), (255, 246, 226, 255))
    sd = ImageDraw.Draw(sheet)
    sd.rectangle((600, 0, 1200, 640), fill=(60, 40, 28, 255))
    for half, ox in enumerate([0, 600]):
        bg_col = (255, 248, 230) if half == 0 else (60, 40, 28)
        bg_im = Image.new("RGBA", (600, 640), bg_col + (255,))
        # beam tinted gold with white core
        outer = Image.open(OUT / "beam_glow.png").resize((470, 95)).copy()
        outer = outer.copy()
        # tint by multiplying color on white
        tint = Image.new("RGBA", outer.size, (255, 200, 60, 255))
        tint.putalpha(outer.getchannel("A"))
        bg_im.alpha_composite(tint, (65, 30))
        core = Image.open(OUT / "beam_glow.png").resize((450, 24)).copy()
        bg_im.alpha_composite(core, (75, 65))

        # rotated beam at +45 and -45
        rb1 = Image.open(OUT / "beam_glow.png").resize((500, 78))
        rb2 = Image.new("RGBA", (500, 78), (130, 225, 60, 0))
        rb2.putalpha(rb1.getchannel("A"))
        rb_rot = rb2.rotate(-45, expand=True, resample=Image.Resampling.BICUBIC)
        bg_im.alpha_composite(rb_rot, (50, 130))

        blade = Image.open(OUT / "crescent_blade.png").resize((170, 170))
        bg_im.alpha_composite(blade, (60, 330))

        ring = Image.open(OUT / "shock_ring.png").resize((180, 180))
        rt = Image.new("RGBA", ring.size, (255, 95, 110, 255))
        rt.putalpha(ring.getchannel("A"))
        bg_im.alpha_composite(rt, (240, 330))

        star = Image.open(OUT / "star_ray.png").resize((150, 150))
        bg_im.alpha_composite(star, (435, 340))

        spl = Image.open(OUT / "juice_splat.png").resize((160, 160))
        st = Image.new("RGBA", spl.size, (255, 80, 95, 255))
        st.putalpha(spl.getchannel("A"))
        bg_im.alpha_composite(st, (250, 150))
        sheet.alpha_composite(bg_im, (ox, 0))
    sheet.convert("RGB").save("game/tools/.vfx_preview.jpg", quality=90)
    print("VFX textures generated into", OUT)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
