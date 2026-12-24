#!/usr/bin/env python3
"""Generate high-quality icons & backgrounds via user-provided qwen-image-3.0-pro endpoint.

Key is read from local gitignored file game/tools/.qwen_key.
Outputs are staged to game/tools/.qwen_out/ for visual QA before copying into assets/.
"""
from __future__ import annotations

import base64
import json
import math
import os
import time
import urllib.request
from collections import deque
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

GAME = Path(__file__).resolve().parents[1]
TOOLS = GAME / "tools"
KEY = (TOOLS / ".qwen_key").read_text(encoding="utf-8").strip()
CACHE = TOOLS / ".qwen_cache"
STAGE = TOOLS / ".qwen_out"
CACHE.mkdir(parents=True, exist_ok=True)
STAGE.mkdir(parents=True, exist_ok=True)

BASE = "https://token-plan.maas.qianwenaiapi.com/compatible-mode/v1"
MODEL = "qwen-image-3.0-pro"


def call_qwen_image(name: str, prompt: str) -> Path:
    raw_path = CACHE / f"{name}.png"
    if raw_path.exists() and raw_path.stat().st_size > 20000:
        print(f"[cache hit] {name}", flush=True)
        return raw_path
    payload = {
        "model": MODEL,
        "messages": [{"role": "user", "content": [{"type": "text", "text": prompt}]}],
        "stream": False,
    }
    last_err = None
    for attempt in range(1, 4):
        try:
            req = urllib.request.Request(
                BASE + "/chat/completions",
                data=json.dumps(payload).encode("utf-8"),
                headers={"Authorization": "Bearer " + KEY, "Content-Type": "application/json"},
            )
            with urllib.request.urlopen(req, timeout=300) as r:
                data = json.loads(r.read().decode("utf-8"))
            choices = None
            if isinstance(data.get("output"), dict):
                choices = data["output"].get("choices")
            if not choices and "choices" in data:
                choices = data["choices"]
            if not choices:
                raise RuntimeError("no choices in response: " + str(data)[:300])
            content = choices[0]["message"]["content"]
            url = None
            b64 = None
            if isinstance(content, list):
                for part in content:
                    if isinstance(part, dict):
                        if isinstance(part.get("image"), str):
                            url = part["image"]
                            break
                        if isinstance(part.get("image_url"), dict):
                            u = part["image_url"].get("url")
                            if isinstance(u, str):
                                url = u
                                break
                        if isinstance(part.get("b64_json"), str):
                            b64 = part["b64_json"]
                            break
            elif isinstance(content, str) and content.startswith("http"):
                url = content
            if url:
                if url.startswith("data:image") and "," in url:
                    raw_bytes = base64.b64decode(url.split(",", 1)[1])
                else:
                    with urllib.request.urlopen(url, timeout=120) as ir:
                        raw_bytes = ir.read()
            elif b64:
                raw_bytes = base64.b64decode(b64)
            else:
                raise RuntimeError("no image in content: " + str(content)[:300])
            raw_path.write_bytes(raw_bytes)
            print(f"[generated] {name} ({len(raw_bytes)} bytes)", flush=True)
            return raw_path
        except Exception as e:
            last_err = e
            print(f"[retry {attempt}] {name}: {e}", flush=True)
            time.sleep(5 * attempt)
    raise RuntimeError(f"Failed to generate {name}: {last_err}")


def chroma_key_green(pil_img, bg_hint=None):
    """Remove solid chroma-key green background via border flood-fill + edge despill."""
    from PIL import Image, ImageFilter
    im = pil_img.convert("RGBA")
    w, h = im.size
    # Sample background color at corners (median-ish average of small patches).
    px = im.load()
    corners = [px[5, 5], px[w - 6, 5], px[5, h - 6], px[w - 6, h - 6]]
    br = sum(c[0] for c in corners) // 4
    bg_g = sum(c[1] for c in corners) // 4
    bb = sum(c[2] for c in corners) // 4
    if bg_hint is not None:
        br, bg_g, bb = bg_hint

    # Background pixel predicate: close to sampled green OR strong bright pure green with tolerance.
    def is_bg(c):
        r, g, b = c[0], c[1], c[2]
        dist2 = (r - br) ** 2 + (g - bg_g) ** 2 + (b - bb) ** 2
        return dist2 < 5200 or (g > 170 and r < 105 and b < 105 and g - r > 80 and g - b > 80)

    # BFS flood fill from border pixels.
    visited = bytearray(w * h)
    q = deque()
    for x in range(w):
        q.append((x, 0))
        q.append((x, h - 1))
    for y in range(h):
        q.append((0, y))
        q.append((w - 1, y))
    while q:
        x, y = q.popleft()
        idx = y * w + x
        if visited[idx]:
            continue
        if not is_bg(px[x, y]):
            continue
        visited[idx] = 1
        if x + 1 < w and not visited[idx + 1]:
            q.append((x + 1, y))
        if x - 1 >= 0 and not visited[idx - 1]:
            q.append((x - 1, y))
        if y + 1 < h and not visited[idx + w]:
            q.append((x, y + 1))
        if y - 1 >= 0 and not visited[idx - w]:
            q.append((x, y - 1))

    # Build alpha mask: 0 for visited background; soften 1px edge.
    alpha = Image.new("L", (w, h), 255)
    ap = alpha.load()
    out_px = im.load()
    for y in range(h):
        row_off = y * w
        for x in range(w):
            if visited[row_off + x]:
                ap[x, y] = 0
                r, g, b, _ = out_px[x, y]
                out_px[x, y] = (r, g, b, 0)
            else:
                # Despill green fringe on non-background edge pixels next to background
                r, g, b, a = out_px[x, y]
                near_bg = (
                    (x > 0 and visited[y * w + (x - 1)])
                    or (x < w - 1 and visited[y * w + (x + 1)])
                    or (y > 0 and visited[(y - 1) * w + x])
                    or (y < h - 1 and visited[(y + 1) * w + x])
                )
                if near_bg:
                    if g > max(r, b) + 25 and (r < 140 or b < 140):
                        # blend towards darker outline if greenish fringe
                        g_new = int(max(r, b) + 12)
                        out_px[x, y] = (r, g_new, b, 235)
                    else:
                        ap[x, y] = 230
    alpha = alpha.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(1.0))
    # Composite clean alpha onto despilled image (only apply softened alpha)
    im.putalpha(alpha)
    return im


def finish_cutout(im, out_path: Path, size: int = 384, pad_frac: float = 0.05) -> None:
    bbox = im.getbbox()
    if bbox:
        l, t, r, b = bbox
        bw, bh = r - l, b - t
        pad = int(max(bw, bh) * pad_frac)
        w, h = im.size
        l = max(0, l - pad)
        t = max(0, t - pad)
        r = min(w, r + pad)
        b = min(h, b + pad)
        im = im.crop((l, t, r, b))
        side = max(im.size)
        canvas = im.__class__.new("RGBA", (side, side), (0, 0, 0, 0))
        canvas.alpha_composite(im, ((side - im.width) // 2, (side - im.height) // 2))
        im = canvas.resize((size, size), Image.Resampling.LANCZOS) if False else None
    # (avoid import confusion; use PIL below)
    from PIL import Image
    bbox2 = None
    # Redo cleanly with explicit PIL Image (im may still be RGBA Image or Image above)
    return im


def process_cutout(im, out_path: Path, size: int = 384) -> None:
    from PIL import Image
    keyed = chroma_key_green(im)
    bbox = keyed.getbbox()
    if bbox:
        l, t, r, b = bbox
        pad = int(max(r - l, b - t) * 0.05)
        w, h = keyed.size
        l, t = max(0, l - pad), max(0, t - pad)
        r, b = min(w, r + pad), min(h, b + pad)
        keyed = keyed.crop((l, t, r, b))
        side = max(keyed.size)
        canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
        canvas.paste(keyed, ((side - keyed.width) // 2, (side - keyed.height) // 2), keyed)
        keyed = canvas
    final = keyed.resize((size, size), Image.Resampling.LANCZOS)
    # Assert corners transparent
    assert final.getpixel((1, 1))[3] == 0 and final.getpixel((size - 2, size - 2))[3] == 0, f"{out_path.name} corners not transparent"
    final.save(out_path)
    print(f"[cutout ok] {out_path.name} {final.size}", flush=True)


FRUIT_STYLE = (
    "Masterpiece glossy 3D casual puzzle game icon, adorable chubby kawaii cartoon fruit character, "
    "big shiny dark glossy eyes with two white highlight dots, rosy pink blush cheeks, cute happy tiny smile, "
    "thick smooth dark brown outline, candy-like jelly glossy specular highlights and warm rim lighting, "
    "soft 3D volumetric shading, vivid saturated colors, top-tier mobile match-3 game icon style, "
    "ONE single whole centered character, isolated on a completely uniform flat solid pure bright chroma-key green background (#00FF00), "
    "background must be plain solid #00FF00 everywhere with zero gradient and zero vignette, no ground shadow, no text, no watermark. "
)

FRUIT_PROMPTS = {
    "watermelon": FRUIT_STYLE + "Fruit: a whole round plump green watermelon ball (not a slice), glossy dark-green rind stripes over bright green skin, cute red rosy cheeks and happy smile, tiny green leaf and brown stem on top.",
    "banana": FRUIT_STYLE + "Fruit: a cute curved chubby banana with smooth glossy bright yellow peel and tiny brown stem tips, standing plump banana shape.",
    "pineapple": FRUIT_STYLE + "Fruit: a cute chubby golden pineapple with diamond crosshatch golden skin and a lush crown of glossy green leaves on top.",
    "starfruit": FRUIT_STYLE + "Fruit: a cute plump five-pointed starfruit (carambola) with five chunky rounded yellow-green star ridges and glossy golden-green skin.",
    "lemon": FRUIT_STYLE + "Fruit: a cute plump oval lemon with slightly pointed ends, glossy lemon-yellow peel and a fresh green leaf on top.",
    "cherry": FRUIT_STYLE + "Fruit: a pair of cute plump glossy red cherries connected by a twin green stem with a single green leaf, two cheerful cherry faces.",
}

BG_PROMPT = (
    "Top-quality 2D hand-painted casual match-3 game home background illustration, full-bleed sunny orchard meadow scene. "
    "Fresh bright sky blue fading into warm golden sunlight near horizon, big soft glowing sun with gentle sunbeams in upper right, fluffy white clouds, "
    "rolling green hills with soft atmospheric depth blur, cute stylized fruit trees with glossy red and orange fruits along the left and right edges, "
    "rustic wooden fence in middle distance, lush green grass meadow in lower half with tiny wildflower patches mostly near corners, "
    "composition works beautifully when cropped to a vertical 9:16 portrait phone screen (important center area and top third kept clean and uncluttered for UI logo and buttons), "
    "rich painterly gradients, warm cheerful saturated colors, no text, no logo, no UI buttons, no characters."
)

LOGO_PROMPT = (
    "Ornate carved wooden game logo banner plaque, 3D casual mobile game UI emblem, warm polished honey-brown wood grain center board (wide rectangular plaque area left completely empty and blank for title text), "
    "thick glossy golden metal border with bevel highlights and rivets, decorative curved red-orange ribbon tails on left and right bottom corners, "
    "small green leaves and tiny golden stars decorating only the outer corners, symmetrical horizontal composition, "
    "isolated on a completely uniform flat solid pure bright chroma-key green background (#00FF00), plain solid green background everywhere, no text, no letters, no numbers, no watermark."
)


def main() -> int:
    from PIL import Image

    jobs = []
    for k, p in FRUIT_PROMPTS.items():
        jobs.append(("fruit_" + k, p, "fruit", k))
    jobs.append(("bg_home", BG_PROMPT, "bg", "bg_home"))
    jobs.append(("logo", LOGO_PROMPT, "logo", "logo"))

    results = {}
    with ThreadPoolExecutor(max_workers=4) as ex:
        futs = {ex.submit(call_qwen_image, name, prompt): (kind, out_key) for name, prompt, kind, out_key in jobs}
        for fut in as_completed(futs):
            kind, out_key = futs[fut]
            try:
                path = fut.result()
                results[(kind, out_key)] = path
            except Exception as e:
                print(f"[JOB FAILED] {kind}/{out_key}: {e}", flush=True)

    # Process staged outputs
    for (kind, out_key), path in results.items():
        im = Image.open(path)
        print("raw image size:", out_key, im.size, im.format, flush=True)
        if kind == "fruit":
            process_cutout(im, STAGE / f"{out_key}.png", size=384)
        elif kind == "logo":
            process_cutout(im, STAGE / "logo_cutout.png", size=512)
            # Also save wide logo crop preserving aspect in 1024x420 transparent box
            keyed = chroma_key_green(im)
            bbox = keyed.getbbox()
            if bbox:
                l, t, r, b = bbox
                pad = int(max(r - l, b - t) * 0.04)
                w, h = keyed.size
                keyed = keyed.crop((max(0, l - pad), max(0, t - pad), min(w, r + pad), min(h, b + pad)))
            canvas = Image.new("RGBA", (1024, 380), (0, 0, 0, 0))
            # Fit into 960x320 keeping aspect
            ratio = min(960 / keyed.width, 320 / keyed.height)
            nw, nh = int(keyed.width * ratio), int(keyed.height * ratio)
            resized = keyed.resize((nw, nh), Image.Resampling.LANCZOS)
            canvas.paste(resized, ((1024 - nw) // 2, (380 - nh) // 2), resized)
            canvas.save(STAGE / "logo_banner.png")
            print("[logo wide ok] logo_banner.png", flush=True)
        elif kind == "bg":
            # Center-crop square 2048 to 9:16 portrait (1152x2048), resize to 1080x1920 RGB
            w, h = im.size
            crop_w = int(h * 9 / 16)
            left = max(0, (w - crop_w) // 2)
            cropped = im.crop((left, 0, left + crop_w, h)).convert("RGB")
            resized = cropped.resize((1080, 1920), Image.Resampling.LANCZOS)
            resized.save(STAGE / "bg_home.jpg", quality=92)
            print("[bg ok] bg_home.jpg", resized.size, flush=True)

    # Build a QA contact sheet
    sheet = Image.new("RGBA", (1280, 960), (255, 246, 226, 255))
    from PIL import ImageDraw
    d = ImageDraw.Draw(sheet)
    keys = list(FRUIT_PROMPTS.keys())
    for i, k in enumerate(keys):
        p = STAGE / f"{k}.png"
        if p.exists():
            im = Image.open(p).resize((190, 190), Image.Resampling.LANCZOS)
            x = 30 + i * 200
            sheet.alpha_composite(im, (x, 20))
            d.text((x + 50, 215), k, fill=(70, 40, 20))
    if (STAGE / "logo_banner.png").exists():
        lg = Image.open(STAGE / "logo_banner.png").resize((620, 230), Image.Resampling.LANCZOS)
        sheet.alpha_composite(lg, (330, 255))
    if (STAGE / "bg_home.jpg").exists():
        bg = Image.open(STAGE / "bg_home.jpg").resize((250, 444), Image.Resampling.LANCZOS)
        sheet.paste(bg.convert("RGBA"), (20, 495))
    # Show remaining fruits large in bottom-right for detail check
    for i, k in enumerate(keys):
        p = STAGE / f"{k}.png"
        if p.exists():
            im = Image.open(p).resize((155, 155), Image.Resampling.LANCZOS)
            x = 300 + (i % 3) * 175
            y = 510 + (i // 3) * 180
            sheet.alpha_composite(im, (x, y))
    sheet.convert("RGB").save(STAGE / "_contact_sheet.jpg", quality=92)
    print("DONE: contact sheet at", STAGE / "_contact_sheet.jpg", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
