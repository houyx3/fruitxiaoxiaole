#!/usr/bin/env python3
"""Export original fruit characters & tutorial hand PNGs and synthesize WAV SFX."""

from __future__ import annotations

import math
import random
import shutil
import struct
import subprocess
import sys
import wave
from pathlib import Path

GAME_DIR = Path(__file__).resolve().parents[1]
ROOT = GAME_DIR.parent
sys.path.insert(0, str(ROOT / "docs" / "src"))
import generate_design_assets as gda  # noqa: E402

FRUIT_DIR = GAME_DIR / "assets" / "resources" / "textures" / "fruits"
UI_DIR = GAME_DIR / "assets" / "resources" / "textures"
AUDIO_DIR = GAME_DIR / "assets" / "resources" / "audio"
TMP_DIR = GAME_DIR / "tools" / ".tmp_render"


def find_chrome() -> Path:
    for p in (
        Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe"),
        Path(r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe"),
        Path(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"),
    ):
        if p.exists():
            return p
    raise RuntimeError("Chrome / Edge not found")


def render_svg_png(chrome: Path, svg_text: str, out_png: Path, size: int, stem: str) -> None:
    TMP_DIR.mkdir(parents=True, exist_ok=True)
    html_path = TMP_DIR / f"{stem}.html"
    html = (
        '<!doctype html><html><head><meta charset="utf-8">'
        '<style>html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:transparent;}svg{display:block;}</style>'
        f'</head><body>{svg_text}</body></html>'
    )
    html_path.write_text(html, encoding="utf-8")
    profile = TMP_DIR / f"prof_{stem}"
    cmd = [
        str(chrome),
        "--headless=new",
        "--disable-gpu",
        "--hide-scrollbars",
        "--no-first-run",
        "--no-default-browser-check",
        "--default-background-color=00000000",
        f"--user-data-dir={profile}",
        f"--window-size={size},{size}",
        f"--screenshot={out_png}",
        html_path.resolve().as_uri(),
    ]
    subprocess.run(cmd, capture_output=True, timeout=90, check=True)
    shutil.rmtree(profile, ignore_errors=True)


def ensure_alpha_and_crop(png: Path, pad: int = 6) -> None:
    from PIL import Image

    im = Image.open(png).convert("RGBA")
    w, h = im.size
    px = im.load()
    # Check whether corners are already transparent.
    corners = [px[0, 0][3], px[w - 1, 0][3], px[0, h - 1][3], px[w - 1, h - 1][3]]
    if min(corners) > 10:
        # Remove border-connected near-white background via flood fill.
        from collections import deque

        visited = [[False] * w for _ in range(h)]
        q = deque()
        for x in range(w):
            q.append((x, 0))
            q.append((x, h - 1))
        for y in range(h):
            q.append((0, y))
            q.append((w - 1, y))
        while q:
            x, y = q.popleft()
            if visited[y][x]:
                continue
            r, g, b, a = px[x, y]
            if min(r, g, b) < 225 or (max(r, g, b) - min(r, g, b)) > 22:
                continue
            visited[y][x] = True
            px[x, y] = (r, g, b, 0)
            for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                if 0 <= nx < w and 0 <= ny < h and not visited[ny][nx]:
                    q.append((nx, ny))

    # Soft edge despill & tight crop with padding.
    bbox = im.getbbox()
    if bbox:
        l = max(0, bbox[0] - pad)
        t = max(0, bbox[1] - pad)
        r = min(w, bbox[2] + pad)
        b = min(h, bbox[3] + pad)
        im = im.crop((l, t, r, b))
        # Keep square canvas so aspect ratio is always 1:1 for predictable scaling.
        side = max(im.size)
        canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
        canvas.paste(im, ((side - im.width) // 2, (side - im.height) // 2), im)
        im = canvas.resize((256, 256), Image.Resampling.LANCZOS)
    im.save(png)
    assert im.getpixel((2, 2))[3] == 0, f"{png} corner not transparent: {im.getpixel((2,2))}"


def hand_svg() -> str:
    # Fingertip at (128, 128), pointing down-right via rotate(140).
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">'
        "<defs><filter id='s' x='-40%' y='-40%' width='180%' height='180%'>"
        "<feDropShadow dx='0' dy='5' stdDeviation='5' flood-color='#4A2C18' flood-opacity='0.28'/></filter></defs>"
        '<g transform="translate(128 128) rotate(140)" filter="url(#s)">'
        # cuff
        '<rect x="-34" y="92" width="68" height="28" rx="10" fill="#FFB347" stroke="#8A5326" stroke-width="6"/>'
        # palm
        '<rect x="-31" y="40" width="62" height="56" rx="22" fill="#FFFFFF" stroke="#8A5326" stroke-width="6"/>'
        # index finger
        '<rect x="-12" y="0" width="24" height="52" rx="12" fill="#FFFFFF" stroke="#8A5326" stroke-width="6"/>'
        # cover inner seam between finger and palm
        '<rect x="-8" y="42" width="16" height="14" fill="#FFFFFF"/>'
        # thumb on left
        '<path d="M-28 62 C-44 56 -52 38 -42 30 C-33 23 -22 32 -20 46 Z" fill="#FFFFFF" stroke="#8A5326" stroke-width="6" stroke-linejoin="round"/>'
        # curled fingers lines on right
        '<path d="M14 50 Q29 52 27 63 M13 64 Q28 66 25 77 M12 78 Q25 80 22 88" fill="none" stroke="#8A5326" stroke-width="5" stroke-linecap="round"/>'
        # highlight on finger
        '<path d="M-4 10 L-4 32" fill="none" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round"/>'
        "</g></svg>"
    )


def generate_pngs() -> None:
    FRUIT_DIR.mkdir(parents=True, exist_ok=True)
    UI_DIR.mkdir(parents=True, exist_ok=True)
    chrome = find_chrome()
    for key, inner in gda.FRUIT_ICONS.items():
        svg = (
            '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="-3 -3 106 106">'
            f"{inner}</svg>"
        )
        out = FRUIT_DIR / f"{key}.png"
        render_svg_png(chrome, svg, out, 256, key)
        ensure_alpha_and_crop(out, pad=4)
        print("fruit png:", out.name)

    hand_out = UI_DIR / "hand_pointer.png"
    render_svg_png(chrome, hand_svg(), hand_out, 256, "hand")
    # Keep exact canvas (fingertip at exact center 128,128).
    from PIL import Image

    im = Image.open(hand_out).convert("RGBA")
    im.save(hand_out)
    print("hand png:", hand_out.name, "center alpha=", im.getpixel((128, 128))[3])
    shutil.rmtree(TMP_DIR, ignore_errors=True)


# ---------------------------------------------------------------------------
# WAV synthesis
# ---------------------------------------------------------------------------

SR = 22050


def write_wav(name: str, samples: list[float]) -> None:
    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    path = AUDIO_DIR / f"{name}.wav"
    peak = max(0.001, max(abs(s) for s in samples))
    gain = min(1.0, 0.86 / peak)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        buf = bytearray()
        for s in samples:
            v = int(max(-1.0, min(1.0, s * gain)) * 32767)
            buf += struct.pack("<h", v)
        wf.writeframes(bytes(buf))
    print("wav:", path.name, len(samples))


def tone(freq: float, dur: float, kind: str = "sine", vol: float = 1.0, decay: float = 8.0) -> list[float]:
    n = int(SR * dur)
    out = []
    for i in range(n):
        t = i / SR
        env = math.exp(-decay * t) * min(1.0, t / 0.005)
        ph = 2 * math.pi * freq * t
        if kind == "sine":
            v = math.sin(ph)
        elif kind == "tri":
            v = 2 / math.pi * math.asin(math.sin(ph))
        elif kind == "bell":
            v = math.sin(ph) + 0.35 * math.sin(2.0 * ph) * math.exp(-10 * t) + 0.15 * math.sin(3.01 * ph)
        else:
            v = math.sin(ph)
        out.append(v * env * vol)
    return out


def mix_into(base: list[float], part: list[float], start_sec: float, vol: float = 1.0) -> None:
    off = int(start_sec * SR)
    for i, v in enumerate(part):
        idx = off + i
        if 0 <= idx < len(base):
            base[idx] += v * vol


def generate_audio() -> None:
    # click
    write_wav("click", tone(660, 0.07, "tri", 1, 35) + tone(880, 0.06, "sine", 0.7, 40)[: int(SR * 0.06)])
    # swap slide
    n = int(SR * 0.12)
    sw = []
    ph = 0.0
    for i in range(n):
        t = i / SR
        f = 380 + 420 * (t / 0.12)
        ph += 2 * math.pi * f / SR
        sw.append(math.sin(ph) * math.sin(math.pi * t / 0.12) * 0.8)
    write_wav("swap", sw)
    # pop
    write_wav("pop", tone(520, 0.1, "sine", 1, 22) )
    # match3 marimba chord
    m = [0.0] * int(SR * 0.32)
    for k, f in enumerate((523.25, 659.25, 783.99)):
        mix_into(m, tone(f, 0.26, "bell", 0.75, 12), k * 0.045)
    write_wav("match3", m)
    # watermelon boom
    rng = random.Random(42)
    n = int(SR * 0.5)
    boom = []
    ph = 0.0
    lp = 0.0
    for i in range(n):
        t = i / SR
        f = 150 * math.exp(-7 * t) + 38
        ph += 2 * math.pi * f / SR
        noise = rng.uniform(-1, 1)
        lp += 0.18 * (noise - lp)
        boom.append((math.sin(ph) * math.exp(-6 * t) * 1.2 + lp * math.exp(-9 * t) * 1.6) * min(1.0, t / 0.004))
    write_wav("boom", boom)
    # banana slash: noise sweep + bright chime
    n = int(SR * 0.36)
    sl = []
    lp = 0.0
    for i in range(n):
        t = i / SR
        a = 0.04 + 0.35 * (t / 0.36)
        lp += a * (rng.uniform(-1, 1) - lp)
        env = math.sin(math.pi * t / 0.36) ** 1.5
        sl.append(lp * env * 2.4)
    mix_into(sl, tone(1174.7, 0.25, "bell", 0.6, 14), 0.12)
    mix_into(sl, tone(1568, 0.2, "sine", 0.5, 16), 0.17)
    write_wav("slash", sl)
    # pineapple chop-chop
    pi = [0.0] * int(SR * 0.3)
    for k, f in enumerate((880, 1175)):
        mix_into(pi, tone(f, 0.09, "tri", 1.0, 45), k * 0.11)
        mix_into(pi, tone(f * 0.5, 0.08, "sine", 0.8, 50), k * 0.11)
    write_wav("pine", pi)
    # starfruit sparkle arpeggio
    st = [0.0] * int(SR * 0.55)
    notes = (523.25, 587.33, 659.25, 783.99, 987.77, 1046.5)
    for k, f in enumerate(notes):
        mix_into(st, tone(f, 0.3, "bell", 0.6, 11), k * 0.055)
    write_wav("star", st)
    # win fanfare
    wn = [0.0] * int(SR * 1.05)
    seq = [(523.25, 0.0), (659.25, 0.11), (783.99, 0.22), (1046.5, 0.34)]
    for f, st_ in seq:
        mix_into(wn, tone(f, 0.38, "bell", 0.8, 7), st_)
    for f in (523.25, 659.25, 783.99, 1046.5):
        mix_into(wn, tone(f, 0.6, "tri", 0.35, 4.5), 0.48)
    write_wav("win", wn)
    # fail gentle
    fl = [0.0] * int(SR * 0.55)
    mix_into(fl, tone(392, 0.22, "tri", 0.8, 8), 0.0)
    mix_into(fl, tone(329.63, 0.34, "tri", 0.8, 6), 0.18)
    write_wav("fail", fl)


if __name__ == "__main__":
    generate_pngs()
    generate_audio()
