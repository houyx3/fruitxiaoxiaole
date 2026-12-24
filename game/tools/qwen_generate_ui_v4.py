#!/usr/bin/env python3
"""Generate high-end UI component art via qwen-image-3.0-pro (matching casual top-tier style)."""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

from PIL import Image

from qwen_generate_art import call_qwen_image, chroma_key_green

GAME = Path(__file__).resolve().parents[1]
STAGE = GAME / "tools" / ".qwen_out_ui4"
STAGE.mkdir(parents=True, exist_ok=True)

GREEN_BG = (
    " isolated on a completely uniform flat solid pure bright chroma-key green background (#00FF00), "
    "plain solid #00FF00 everywhere with zero gradient and zero vignette, no ground shadow, no text, no letters, no numbers, no watermark."
)
ICON_STYLE = (
    "Masterpiece glossy 3D casual puzzle game UI icon, thick smooth clean outline, candy-like glossy specular highlights, "
    "soft 3D volumetric shading, vivid saturated colors, single centered object, " + GREEN_BG
)

JOBS = [
    (
        "bg_level_autumn", "bg",
        "Full-bleed high-quality 2D casual puzzle game level background illustration, autumn sky theme. "
        "Sky gradient from clear bright azure blue at top through soft sky blue in the middle to warm peach-apricot and soft cream at bottom. "
        "Delicate orange-red and golden-yellow maple tree branches with autumn leaves framing ONLY the very top-left and top-right corners, "
        "a few tiny soft clouds near edges, bottom quarter filled with soft warm pastel peach-and-cream misty bokeh clouds, "
        "MIDDLE LARGE AREA (middle 60% of canvas) kept clean, smooth and uncluttered sky gradient with NO trees and NO objects so a game board sits on top. "
        "Top quality mobile match-3 game art, rich painterly gradients, cheerful cozy lighting, no text, no characters, no UI elements."
    ),
    (
        "bg_home_autumn", "bg",
        "Top-quality 2D hand-painted casual match-3 game home background illustration, sunny autumn orchard. "
        "Golden, orange and red autumn maple and oak trees with glossy fruit hanging, warm golden sunlight and blue sky with fluffy white clouds in upper third, "
        "soft rolling golden-green hills, open warm sunlit grass lawn in center and lower half (clean open space for UI logo and buttons), "
        "tiny maple leaves floating in air, rich painterly gradients, warm joyful saturated palette, full-bleed illustration, "
        "composition works when cropped to vertical 9:16 portrait phone screen, no text, no characters, no UI."
    ),
    (
        "step_plaque", "cutout_square",
        ICON_STYLE +
        "A premium chunky rounded-square hanging wooden score/moves plaque: rich dark chocolate-brown polished wood face (completely blank empty center), "
        "thick glossy golden-orange rounded outer bevel border with subtle metallic shine, a cute small golden shield badge pendant attached at bottom center outside the plaque, "
        "and a small golden ring loop at top center for a hanging string. Warm casual puzzle game UI style, symmetrical front view."
    ),
    (
        "goal_plaque", "cutout_square",
        ICON_STYLE +
        "A cute small square hanging wooden goal plaque: warm cream-ivory glossy inner panel (completely blank empty center), "
        "thick honey-gold and caramel rounded wooden outer frame with rounded corners and soft bevel highlight, "
        "a tiny rounded wooden loop tab at top center. Simple clean casual mobile game UI icon, front view, symmetrical."
    ),
    (
        "branch_bar", "cutout_fit",
        ICON_STYLE +
        "A single cute curved tree branch lying horizontally as a decorative progress bar track, warm caramel-brown glossy bark with soft lighter wood grain highlights, "
        "gently curving upward from left to right with an adorable little curly tendril tip at the right end, small tiny stub at base, "
        "long horizontal composition, no leaves, no stars, no fruit, clean smooth silhouette."
    ),
    (
        "maple_leaf", "cutout_square",
        ICON_STYLE +
        "A single cute five-pointed autumn maple leaf with rich orange-red to golden-yellow gradient color and a short little stem, glossy stylized game art."
    ),
    (
        "cloud_puff", "cutout_fit",
        ICON_STYLE +
        "A plump fluffy cartoon white cloud cushion, soft cotton-candy rounded lobes, creamy white body with gentle soft sky-blue and lavender shading underneath, glossy clean game asset."
    ),
    (
        "prop_shuffle", "cutout_square",
        ICON_STYLE + "A cute colorful toy cube (rainbow magic cube blocks) with a glossy green curved refresh recycle arrow wrapping around it, playful game booster icon."
    ),
    (
        "prop_clock", "cutout_square",
        ICON_STYLE + "A cute round golden-yellow alarm clock with two little bells on top, cream clock face with simple green hands, playful game booster icon."
    ),
    (
        "prop_hammer", "cutout_square",
        ICON_STYLE + "A cute chunky round wooden mallet hammer, warm golden-brown glossy wooden hammer head with a tiny star sticker and a sturdy sky-blue handle, tilted diagonally, playful game booster icon."
    ),
    (
        "prop_wand", "cutout_square",
        ICON_STYLE + "A cute glowing golden five-pointed star magic wand with a pink handle wrapped in a tiny ribbon and small sparkling stars around the star tip, tilted diagonally, playful game booster icon."
    ),
]


def save_cutout_square(im: Image.Image, out_path: Path, size: int) -> None:
    keyed = chroma_key_green(im)
    bbox = keyed.getbbox()
    if bbox:
        l, t, r, b = bbox
        pad = int(max(r - l, b - t) * 0.04)
        w, h = keyed.size
        keyed = keyed.crop((max(0, l - pad), max(0, t - pad), min(w, r + pad), min(h, b + pad)))
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    inner = int(size * 0.94)
    ratio = min(inner / keyed.width, inner / keyed.height)
    nw, nh = int(keyed.width * ratio), int(keyed.height * ratio)
    resized = keyed.resize((nw, nh), Image.Resampling.LANCZOS)
    canvas.paste(resized, ((size - nw) // 2, (size - nh) // 2), resized)
    canvas.save(out_path)


def save_cutout_fit(im: Image.Image, out_path: Path, box_w: int, box_h: int, fill: float = 0.96) -> None:
    keyed = chroma_key_green(im)
    bbox = keyed.getbbox()
    if bbox:
        l, t, r, b = bbox
        pad = int(max(r - l, b - t) * 0.03)
        w, h = keyed.size
        keyed = keyed.crop((max(0, l - pad), max(0, t - pad), min(w, r + pad), min(h, b + pad)))
    canvas = Image.new("RGBA", (box_w, box_h), (0, 0, 0, 0))
    ratio = min(box_w * fill / keyed.width, box_h * fill / keyed.height)
    nw, nh = int(keyed.width * ratio), int(keyed.height * ratio)
    resized = keyed.resize((nw, nh), Image.Resampling.LANCZOS)
    canvas.paste(resized, ((box_w - nw) // 2, (box_h - nh) // 2), resized)
    canvas.save(out_path)


def main() -> int:
    paths = {}
    with ThreadPoolExecutor(max_workers=4) as ex:
        futs = {ex.submit(call_qwen_image, name, prompt): (kind, name) for name, kind, prompt in JOBS}
        for fut in as_completed(futs):
            kind, name = futs[fut]
            try:
                paths[name] = (kind, fut.result())
            except Exception as e:
                print(f"[FAILED] {name}: {e}", flush=True)

    for name, (kind, p) in paths.items():
        im = Image.open(p)
        print("loaded raw", name, im.size, im.format, flush=True)
        if kind == "bg":
            w, h = im.size
            crop_w = int(h * 9 / 16)
            left = max(0, (w - crop_w) // 2)
            cropped = im.crop((left, 0, left + crop_w, h)).convert("RGB")
            out_name = "bg_level_autumn.png" if name == "bg_level_autumn" else "bg_home_autumn.png"
            out_p = STAGE / out_name
            cropped.resize((1080, 1920), Image.Resampling.LANCZOS).save(out_p, optimize=True)
            print("saved bg", out_p.name, flush=True)
        elif name == "step_plaque":
            save_cutout_square(im, STAGE / f"{name}.png", 512)
        elif name == "goal_plaque":
            save_cutout_square(im, STAGE / f"{name}.png", 384)
        elif name in ("branch_bar",):
            save_cutout_fit(im, STAGE / f"{name}.png", 600, 260)
        elif name in ("cloud_puff",):
            save_cutout_fit(im, STAGE / f"{name}.png", 512, 340)
        else:
            save_cutout_square(im, STAGE / f"{name}.png", 256)

    # Contact sheet on blue sky-ish backdrop so white clouds/plaques are visible
    sheet = Image.new("RGBA", (1400, 1050), (110, 190, 240, 255))
    y_top = 10
    if "bg_level_autumn" in paths:
        bg = Image.open(STAGE / "bg_level_autumn.png").resize((270, 480), Image.Resampling.LANCZOS).convert("RGBA")
        sheet.alpha_composite(bg, (10, y_top))
    if "bg_home_autumn" in paths:
        bg2 = Image.open(STAGE / "bg_home_autumn.png").resize((270, 480), Image.Resampling.LANCZOS).convert("RGBA")
        sheet.alpha_composite(bg2, (295, y_top))

    small = ["step_plaque", "goal_plaque", "branch_bar", "maple_leaf", "cloud_puff", "prop_shuffle", "prop_clock", "prop_hammer", "prop_wand"]
    for i, name in enumerate(small):
        p = STAGE / f"{name}.png"
        if p.exists():
            im = Image.open(p)
            im.thumbnail((260, 220), Image.Resampling.LANCZOS)
            x = 600 + (i % 3) * 270
            y = 20 + (i // 3) * 235
            sheet.alpha_composite(im, (x, y))
    sheet.convert("RGB").save(STAGE / "_ui4_sheet.jpg", quality=92)
    print("DONE UI4 generation. Sheet:", STAGE / "_ui4_sheet.jpg", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
