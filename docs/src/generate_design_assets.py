#!/usr/bin/env python3
"""Generate the two concept SVGs (and PNGs) for the fruit match-3 design.

This is design tooling only. It does not contain any game logic.

Usage:
    python docs/src/generate_design_assets.py

PNG export uses a local Chrome/Edge in headless mode. If no browser is found,
the SVGs are still written and the PNG step is skipped with a warning.
"""

from __future__ import annotations

import html
import random
import shutil
import subprocess
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
DOCS = ROOT / "docs"

FONT = "'Microsoft YaHei', 'PingFang SC', 'Noto Sans SC', 'Heiti SC', sans-serif"
INK = "#4A3328"
MUTED = "#8E765E"
PAPER = "#FFFDF7"


# ---------------------------------------------------------------------------
# small svg helpers
# ---------------------------------------------------------------------------


def esc(value: object) -> str:
    return html.escape(str(value), quote=True)


def text(
    x: float,
    y: float,
    value: str,
    size: float = 14,
    weight: int = 400,
    fill: str = INK,
    anchor: str = "start",
    opacity: float | None = None,
    extra: str = "",
) -> str:
    op = f' opacity="{opacity}"' if opacity is not None else ""
    return (
        f'<text x="{x:.1f}" y="{y:.1f}" font-family="{FONT}" font-size="{size}" '
        f'font-weight="{weight}" fill="{fill}" text-anchor="{anchor}"{op} {extra}>'
        f"{esc(value)}</text>"
    )


def star_points(cx: float, cy: float, outer: float, inner: float, rotation: float = -90) -> str:
    import math

    pts: list[str] = []
    for i in range(10):
        radius = outer if i % 2 == 0 else inner
        angle = math.radians(rotation + i * 36)
        pts.append(f"{cx + radius * math.cos(angle):.2f},{cy + radius * math.sin(angle):.2f}")
    return " ".join(pts)


def tiny_star(cx: float, cy: float, size: float, fill: str, stroke: str = "none", sw: float = 0) -> str:
    return (
        f'<polygon points="{star_points(cx, cy, size, size * 0.46)}" fill="{fill}" '
        f'stroke="{stroke}" stroke-width="{sw}" stroke-linejoin="round"/>'
    )


def eyes_and_smile(
    lx: float,
    rx: float,
    y: float,
    cx: float | None = None,
    smile_y: float | None = None,
    smile_w: float = 11,
    eye_r: float = 4.2,
    pupil_r: float = 2.2,
    dark: str = "#3B2420",
) -> str:
    if cx is None:
        cx = (lx + rx) / 2
    if smile_y is None:
        smile_y = y + 9
    parts = [
        f'<circle cx="{lx:.1f}" cy="{y:.1f}" r="{eye_r}" fill="#FFFFFF"/>',
        f'<circle cx="{lx + 0.8:.1f}" cy="{y + 0.7:.1f}" r="{pupil_r}" fill="{dark}"/>',
        f'<circle cx="{rx:.1f}" cy="{y:.1f}" r="{eye_r}" fill="#FFFFFF"/>',
        f'<circle cx="{rx + 0.8:.1f}" cy="{y + 0.7:.1f}" r="{pupil_r}" fill="{dark}"/>',
        f'<path d="M {cx - smile_w / 2:.1f} {smile_y:.1f} Q {cx:.1f} {smile_y + 5:.1f} {cx + smile_w / 2:.1f} {smile_y:.1f}" '
        f'fill="none" stroke="{dark}" stroke-width="2.5" stroke-linecap="round"/>',
    ]
    return "".join(parts)


def blush_pair(lx: float, rx: float, y: float, color: str = "#FF7F93") -> str:
    return (
        f'<ellipse cx="{lx:.1f}" cy="{y:.1f}" rx="4.6" ry="2.8" fill="{color}" opacity=".65"/>'
        f'<ellipse cx="{rx:.1f}" cy="{y:.1f}" rx="4.6" ry="2.8" fill="{color}" opacity=".65"/>'
    )


def glow_ellipse(cx: float, cy: float, rx: float, ry: float, rot: float = -32, opacity: float = 0.38) -> str:
    return (
        f'<ellipse cx="{cx:.1f}" cy="{cy:.1f}" rx="{rx:.1f}" ry="{ry:.1f}" fill="#FFFFFF" '
        f'opacity="{opacity}" transform="rotate({rot} {cx:.1f} {cy:.1f})"/>'
    )


# ---------------------------------------------------------------------------
# original fruit characters (viewBox 0 0 100 100)
# ---------------------------------------------------------------------------


def _watermelon() -> str:
    return "".join(
        [
            '<ellipse cx="50" cy="93" rx="29" ry="5" fill="#6B442A" opacity=".16"/>',
            '<path d="M52 25 Q53 15 63 10" fill="none" stroke="#82552F" stroke-width="4.5" stroke-linecap="round"/>',
            '<path d="M55 20 Q65 7 80 15 Q72 27 57 24 Z" fill="#6CBF5A" stroke="#2D7D43" stroke-width="2.2" stroke-linejoin="round"/>',
            '<circle cx="50" cy="56" r="35" fill="#3FAE5A" stroke="#257A43" stroke-width="3.5"/>',
            '<path d="M23 43 Q16 57 24 72 M77 43 Q84 57 76 72 M34 28 Q28 35 25 42 M66 28 Q72 35 75 42" '
            'fill="none" stroke="#1E6B3A" stroke-width="4.8" stroke-linecap="round" opacity=".86"/>',
            '<circle cx="50" cy="57" r="26" fill="#FF5B6E" stroke="#E34258" stroke-width="2.2"/>',
            '<ellipse cx="34" cy="43" rx="2.1" ry="3.4" fill="#4B2C2A" transform="rotate(-30 34 43)"/>',
            '<ellipse cx="66" cy="43" rx="2.1" ry="3.4" fill="#4B2C2A" transform="rotate(30 66 43)"/>',
            '<ellipse cx="30" cy="67" rx="2.1" ry="3.4" fill="#4B2C2A" transform="rotate(24 30 67)"/>',
            '<ellipse cx="70" cy="67" rx="2.1" ry="3.4" fill="#4B2C2A" transform="rotate(-24 70 67)"/>',
            '<ellipse cx="33" cy="35" rx="7" ry="3.4" fill="#FFFFFF" opacity=".33" transform="rotate(-35 33 35)"/>',
            blush_pair(36, 64, 63),
            eyes_and_smile(42, 58, 56, 50, 64, 10),
        ]
    )


def _banana() -> str:
    return "".join(
        [
            '<ellipse cx="52" cy="93" rx="30" ry="5" fill="#6B442A" opacity=".14"/>',
            '<path d="M30 18 C8 38 9 70 34 85 C58 98 86 86 94 60 C82 72 67 74 54 68 '
            'C40 61 36 43 44 24 Z" fill="#FFD84D" stroke="#CFA128" stroke-width="3.5" stroke-linejoin="round"/>',
            '<ellipse cx="32" cy="19" rx="6" ry="4.5" fill="#8A5B2E" transform="rotate(-40 32 19)"/>',
            '<circle cx="93" cy="60" r="4" fill="#8A5B2E"/>',
            '<path d="M19 44 C14 58 20 72 33 80" fill="none" stroke="#FFF2A8" stroke-width="5" stroke-linecap="round" opacity=".85"/>',
            '<path d="M60 82 C72 81 82 75 88 67" fill="none" stroke="#E8AE2D" stroke-width="2.2" stroke-linecap="round" opacity=".7"/>',
            '<g transform="rotate(-12 40 60)">',
            eyes_and_smile(34, 45, 58, 39.5, 65, 8, 3.4, 1.9),
            blush_pair(30, 49, 64.2),
            "</g>",
        ]
    )


def _pineapple() -> str:
    return "".join(
        [
            '<ellipse cx="50" cy="93" rx="27" ry="5" fill="#6B442A" opacity=".16"/>',
            '<path d="M50 37 Q43 15 32 13 Q40 24 41 38 Z" fill="#6BC35F" stroke="#2D7D43" stroke-width="2.4" stroke-linejoin="round"/>',
            '<path d="M48 38 Q49 12 59 6 Q60 21 58 39 Z" fill="#7CCE6B" stroke="#2D7D43" stroke-width="2.4" stroke-linejoin="round"/>',
            '<path d="M56 38 Q66 16 79 15 Q69 26 63 40 Z" fill="#6BC35F" stroke="#2D7D43" stroke-width="2.4" stroke-linejoin="round"/>',
            '<path d="M46 38 Q32 21 19 24 Q31 31 38 41 Z" fill="#7CCE6B" stroke="#2D7D43" stroke-width="2.4" stroke-linejoin="round"/>',
            '<path d="M55 38 Q72 25 83 31 Q69 34 61 42 Z" fill="#58B65A" stroke="#2D7D43" stroke-width="2.4" stroke-linejoin="round"/>',
            '<rect x="24" y="35" width="52" height="51" rx="20" fill="#FFC247" stroke="#C88524" stroke-width="3.5"/>',
            '<ellipse cx="50" cy="57" rx="19" ry="19" fill="#FFD46B" opacity=".62"/>',
            '<path d="M33 47 L39 53 L33 59 M67 47 L61 53 L67 59 M35 72 L40 77 M65 72 L60 77" '
            'fill="none" stroke="#D99A2D" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" opacity=".85"/>',
            glow_ellipse(36, 44, 6, 3, -35, 0.45),
            blush_pair(37, 63, 66.5),
            eyes_and_smile(43, 57, 59, 50, 66.5, 10, 4.0, 2.1),
        ]
    )


def _starfruit() -> str:
    return "".join(
        [
            '<ellipse cx="50" cy="94" rx="27" ry="4.5" fill="#6B442A" opacity=".14"/>',
            '<polygon points="' + star_points(50, 54, 42, 20) + '" fill="#B9D94E" stroke="#789B2C" '
            'stroke-width="6" stroke-linejoin="round"/>',
            '<polygon points="' + star_points(50, 54, 39, 18.5) + '" fill="#B9D94E" stroke="none"/>',
            '<polygon points="' + star_points(50, 54, 30, 14.5) + '" fill="#E9F5A6" opacity=".48"/>',
            '<path d="M50 54 L50 15 M50 54 L86 42 M50 54 L72 85 M50 54 L28 85 M50 54 L14 42" '
            'fill="none" stroke="#8BA838" stroke-width="1.6" stroke-linecap="round" opacity=".6"/>',
            blush_pair(38, 62, 64.5),
            eyes_and_smile(43.5, 56.5, 56.5, 50, 65, 10, 4.1, 2.1),
            '<path d="M61 26 Q67 14 79 16" fill="none" stroke="#4F9B47" stroke-width="3.5" stroke-linecap="round"/>',
            '<path d="M67 21 Q78 12 86 20 Q77 28 68 25 Z" fill="#6CBF5A" stroke="#2D7D43" stroke-width="2" stroke-linejoin="round"/>',
        ]
    )


def _lemon() -> str:
    return "".join(
        [
            '<ellipse cx="51" cy="93" rx="29" ry="5" fill="#6B442A" opacity=".14"/>',
            '<path d="M51 30 Q48 19 55 12" fill="none" stroke="#5B9F48" stroke-width="4" stroke-linecap="round"/>',
            '<path d="M55 22 Q67 10 80 17 Q70 29 56 26 Z" fill="#6CBF5A" stroke="#2D7D43" stroke-width="2.2" stroke-linejoin="round"/>',
            '<g transform="rotate(-15 50 56)">',
            '<path d="M21 56 C21 39 36 29 52 30 C69 31 80 38 88 47 C82 52 82 58 88 63 '
            'C80 74 67 81 51 81 C35 80 21 71 21 56 Z" fill="#FFE347" stroke="#C9A52B" stroke-width="3.5" stroke-linejoin="round"/>',
            '<ellipse cx="41" cy="42" rx="11" ry="5" fill="#FFF6A3" opacity=".6" transform="rotate(-20 41 42)"/>',
            "</g>",
            glow_ellipse(35, 43, 6, 3, -35, 0.4),
            blush_pair(36, 64, 65),
            eyes_and_smile(43, 57, 57, 50, 65.5, 10, 4.0, 2.1),
        ]
    )


def _cherry() -> str:
    return "".join(
        [
            '<ellipse cx="51" cy="94" rx="31" ry="5" fill="#6B442A" opacity=".15"/>',
            '<path d="M37 52 Q39 28 58 14" fill="none" stroke="#6C9E46" stroke-width="4.5" stroke-linecap="round"/>',
            '<path d="M67 53 Q68 29 58 14" fill="none" stroke="#6C9E46" stroke-width="4.5" stroke-linecap="round"/>',
            '<path d="M57 19 Q67 6 82 12 Q74 27 58 24 Z" fill="#6CBF5A" stroke="#2D7D43" stroke-width="2.3" stroke-linejoin="round"/>',
            '<circle cx="35" cy="65" r="22" fill="#D9364F" stroke="#A7253D" stroke-width="3.5"/>',
            '<circle cx="66" cy="65" r="22" fill="#E0475F" stroke="#A7253D" stroke-width="3.5"/>',
            glow_ellipse(26, 52, 6, 3, -38, 0.38),
            glow_ellipse(57, 52, 6, 3, -38, 0.35),
            '<g>',
            eyes_and_smile(29, 41, 63, 35, 70, 8.5, 3.6, 1.9),
            eyes_and_smile(60, 72, 63, 66, 70, 8.5, 3.6, 1.9),
            blush_pair(26.5, 43.5, 71, "#FF8F9D"),
            blush_pair(57.5, 74.5, 71, "#FF8F9D"),
            "</g>",
        ]
    )


FRUIT_ICONS: dict[str, str] = {
    "watermelon": _watermelon(),
    "banana": _banana(),
    "pineapple": _pineapple(),
    "starfruit": _starfruit(),
    "lemon": _lemon(),
    "cherry": _cherry(),
}


def fruit(key: str, x: float, y: float, size: float, rotation: float = 0, opacity: float = 1) -> str:
    scale = size / 100
    rot = f" rotate({rotation} 50 50)" if rotation else ""
    return (
        f'<g transform="translate({x:.2f} {y:.2f}) scale({scale:.4f}){rot}" opacity="{opacity}">'
        f"{FRUIT_ICONS[key]}</g>"
    )


# ---------------------------------------------------------------------------
# fruit power map
# ---------------------------------------------------------------------------


def coords_rect(r0: int, r1: int, c0: int, c1: int) -> set[tuple[int, int]]:
    return {(r, c) for r in range(r0, r1 + 1) for c in range(c0, c1 + 1)}


def coords_diag(kind: str, k: int) -> set[tuple[int, int]]:
    result: set[tuple[int, int]] = set()
    for r in range(8):
        c = k - r if kind == "/" else r + k
        if 0 <= c < 8:
            result.add((r, c))
    return result


def coords_ring(radius: int) -> set[tuple[int, int]]:
    return {
        (r, c)
        for r in range(8)
        for c in range(8)
        if max(abs(r - 3), abs(c - 3)) == radius
    }


def build_power_data() -> list[dict]:
    both_diags = coords_diag("/", 6) | coords_diag("\\", 0)
    cross = {(3, c) for c in range(8)} | {(r, 3) for r in range(8)}
    all_cells = [(r, c) for r in range(8) for c in range(8)]
    # Cherry is deliberately random: two different 30-cell samples illustrate
    # two independent triggers of "half of the currently clearable cells".
    cherry_sample_1 = set(random.Random(20261223).sample(all_cells, 30))
    cherry_sample_2 = set(random.Random(20261224).sample(all_cells, 30))
    return [
        {
            "key": "watermelon",
            "name": "西瓜",
            "badge": "初始解锁",
            "badge_kind": "free",
            "role": "范围爆破 · 破障主力",
            "core": [(3, 3)],
            "lv1": {"primary": coords_rect(2, 4, 2, 4), "extra": set(), "number": False},
            "lv2": {"primary": coords_rect(1, 5, 1, 5), "extra": set(), "number": False},
            "lv1_text": ["3 × 3 范围爆破", "障碍直接受 2 层伤害"],
            "lv2_text": ["5 × 5 大爆破", "障碍直接受 3 层伤害"],
        },
        {
            "key": "banana",
            "name": "香蕉",
            "badge": "初始解锁",
            "badge_kind": "free",
            "role": "斜线清场 · 穿透边角",
            "core": [(3, 3)],
            "lv1": {"primary": coords_diag("/", 6), "extra": set(), "number": False},
            "lv2": {"primary": coords_diag("/", 6), "extra": coords_diag("/", 7), "number": False},
            "lv1_text": ["沿一条斜线切开", "横向“/”，纵向“\\”"],
            "lv2_text": ["两条相邻平行斜线", "自动多切覆盖更多的一侧"],
        },
        {
            "key": "pineapple",
            "name": "菠萝",
            "badge": "初始解锁",
            "badge_kind": "free",
            "role": "正交直线 · 整排整列",
            "core": [(3, 3)],
            "lv1": {"primary": {(3, c) for c in range(8)}, "extra": set(), "number": False},
            "lv2": {"primary": {(3, c) for c in range(8)}, "extra": {(r, 3) for r in range(8) if r != 3}, "number": False},
            "lv1_text": ["清除一整行或一整列", "横向清行，纵向清列"],
            "lv2_text": ["十字旋切", "整行 + 整列同时清除"],
        },
        {
            "key": "starfruit",
            "name": "杨桃",
            "badge": "初始解锁",
            "badge_kind": "free",
            "role": "X 形星芒 · 斜向爆发",
            "core": [(3, 3)],
            "lv1": {"primary": both_diags, "extra": set(), "number": False},
            "lv2": {"primary": both_diags, "extra": cross - both_diags, "number": False},
            "lv1_text": ["两条对角线，X 形", "8×8 最多清除 14 格"],
            "lv2_text": ["X 形 + 整行 + 整列", "八向星芒，上限最高"],
        },
        {
            "key": "lemon",
            "name": "柠檬",
            "badge": "第 10 关解锁",
            "badge_kind": "unlock",
            "role": "环切外圈 · 位置策略",
            "core": [(3, 3)],
            "lv1": {"primary": coords_ring(2), "extra": set(), "number": False},
            "lv2": {"primary": coords_ring(3), "extra": set(), "number": False},
            "lv1_text": ["5 × 5 外圈，共 16 格", "中心 3 × 3 不额外清除"],
            "lv2_text": ["7 × 7 外圈，共 24 格", "中心 5 × 5 保留"],
        },
        {
            "key": "cherry",
            "name": "樱桃",
            "badge": "第 20 关解锁",
            "badge_kind": "unlock",
            "role": "随机半数 · 全盘乱炸",
            "core": [],
            "lv1": {"primary": cherry_sample_1, "extra": set(), "number": False},
            "lv2": {"primary": cherry_sample_2, "extra": set(), "number": False},
            "lv1_text": ["随机清除当前可清除格的一半", "匹配块先清；剩余格数下取整"],
            "lv2_text": ["仍随机取一半（上取整）", "选中障碍受 3 层伤害，落点每次不同"],
        },
    ]


FRUIT_STYLE: dict[str, dict[str, str]] = {
    "watermelon": {"main": "#FF5B6E", "light": "#FF9AA7", "dot": "#FF8D9A"},
    "banana": {"main": "#F0C22E", "light": "#FFE37C", "dot": "#FFE37C"},
    "pineapple": {"main": "#E9A62C", "light": "#FFD16B", "dot": "#FFD16B"},
    "starfruit": {"main": "#A9C83B", "light": "#D8EB79", "dot": "#D8EB79"},
    "lemon": {"main": "#EAC923", "light": "#FFE97F", "dot": "#FFE97F"},
    "cherry": {"main": "#D9364F", "light": "#FF8A9D", "dot": "#FF8A9D"},
}


def draw_mini_board(
    x: float,
    y: float,
    style: dict[str, str],
    layer: dict,
    cores: list[tuple[int, int]],
    path: list[tuple[int, int]] | None = None,
) -> str:
    cell = 16.0
    gap = 3.0
    step = cell + gap
    board_size = 8 * cell + 7 * gap  # 149
    parts: list[str] = []
    parts.append(
        f'<rect x="{x - 7:.1f}" y="{y - 7:.1f}" width="{board_size + 14:.1f}" height="{board_size + 14:.1f}" '
        f'rx="13" fill="#F6E5C5" stroke="#E4C89D" stroke-width="1.4"/>'
    )
    # base checkerboard (very soft so highlighted cells pop)
    for r in range(8):
        for c in range(8):
            cx = x + c * step
            cy = y + r * step
            shade = "#F4E4C8" if (r + c) % 2 == 0 else "#EEDCBD"
            parts.append(
                f'<rect x="{cx:.1f}" y="{cy:.1f}" width="{cell}" height="{cell}" rx="4.2" fill="{shade}"/>'
            )

    def cell_center(r: int, c: int) -> tuple[float, float]:
        return x + c * step + cell / 2, y + r * step + cell / 2

    if path:
        pts = " ".join(f"{cell_center(r, c)[0]:.1f},{cell_center(r, c)[1]:.1f}" for r, c in path)
        parts.append(
            f'<polyline points="{pts}" fill="none" stroke="#FFFFFF" stroke-width="5" stroke-linecap="round" '
            f'stroke-linejoin="round" opacity=".82"/>'
        )
        parts.append(
            f'<polyline points="{pts}" fill="none" stroke="{style["main"]}" stroke-width="2.5" stroke-linecap="round" '
            f'stroke-linejoin="round" stroke-dasharray="5 4"/>'
        )

    primary: set[tuple[int, int]] = layer["primary"]
    extra: set[tuple[int, int]] = layer.get("extra", set())
    for cells, color in ((primary, style["main"]), (extra, style["light"])):
        for r, c in sorted(cells):
            cx = x + c * step
            cy = y + r * step
            parts.append(
                f'<rect x="{cx:.1f}" y="{cy:.1f}" width="{cell}" height="{cell}" rx="4.2" fill="{color}" '
                f'stroke="#FFFFFF" stroke-opacity=".55" stroke-width=".8"/>'
            )

    if layer.get("number"):
        ordered = sorted(primary | extra, key=lambda rc: (path or []).index(rc) if path and rc in path else 999)
        # The path starts at the core (3,3). Number the non-core targets in path order.
        targets = ([rc for rc in path[1:] if rc in ordered] if path else [])
        for idx, (r, c) in enumerate(targets, start=1):
            cx, cy = cell_center(r, c)
            parts.append(
                text(cx, cy + 3.6, str(idx), 10, 700, "#FFFFFF", "middle", extra='pointer-events="none"')
            )

    for r, c in cores:
        cx, cy = cell_center(r, c)
        parts.append(
            f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="6.6" fill="#FF9A2E" stroke="#FFFFFF" stroke-width="1.5"/>'
        )
        parts.append(tiny_star(cx, cy + 0.2, 4.1, "#FFFFFF"))
    return "".join(parts)


def _pill(x: float, y: float, w: float, h: float, label: str, fill: str, color: str, size: float = 12.5, stroke: str = "none") -> str:
    return (
        f'<rect x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}" rx="{h / 2:.1f}" '
        f'fill="{fill}" stroke="{stroke}" stroke-width="1"/>'
        + text(x + w / 2, y + h * 0.69, label, size, 700, color, "middle")
    )


def build_power_map_svg() -> str:
    data = build_power_data()
    W, H = 1300, 1020
    card_w, card_h = 382, 404
    margin_x, gap_x = 53, 24
    top_y, gap_y = 118, 22

    out: list[str] = []
    out.append(
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" '
        f'font-family="{FONT}">'
    )
    out.append(
        """
<defs>
  <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#FFF7E8"/>
    <stop offset="0.55" stop-color="#FFF2DB"/>
    <stop offset="1" stop-color="#FFEBCB"/>
  </linearGradient>
  <filter id="cardShadow" x="-10%" y="-10%" width="120%" height="130%">
    <feDropShadow dx="0" dy="5" stdDeviation="7" flood-color="#7A4E2B" flood-opacity="0.13"/>
  </filter>
  <filter id="glow" x="-30%" y="-30%" width="160%" height="160%">
    <feDropShadow dx="0" dy="0" stdDeviation="5" flood-color="#FFB13C" flood-opacity="0.5"/>
  </filter>
  <radialGradient id="sun" cx="50%" cy="50%" r="50%">
    <stop offset="0" stop-color="#FFE4A0" stop-opacity=".6"/>
    <stop offset="1" stop-color="#FFE4A0" stop-opacity="0"/>
  </radialGradient>
</defs>
<rect width="1300" height="1020" fill="url(#bg)"/>
<circle cx="1170" cy="20" r="270" fill="url(#sun)"/>
<circle cx="70" cy="1010" r="230" fill="#CDEBC5" opacity=".32"/>
<circle cx="1245" cy="900" r="200" fill="#FFE0B6" opacity=".3"/>
"""
    )
    # soft decorative leaf sprigs
    for lx, ly, rot, scale, op in [(40, 30, -30, 0.95, 0.65), (1262, 40, 150, 0.85, 0.55), (25, 975, 25, 0.78, 0.38), (1272, 985, 200, 0.8, 0.4)]:
        out.append(
            f'<g transform="translate({lx} {ly}) rotate({rot}) scale({scale})" opacity="{op}">'
            '<path d="M0 0 Q18 -20 44 -18" fill="none" stroke="#83B86B" stroke-width="3.5" stroke-linecap="round"/>'
            '<path d="M10 -9 Q12 -30 31 -33 Q29 -14 10 -9 Z" fill="#A9D590"/>'
            '<path d="M25 -16 Q34 -34 53 -32 Q48 -14 25 -16 Z" fill="#8DC478"/>'
            '<path d="M6 -5 Q-9 -22 -24 -17 Q-16 -2 6 -5 Z" fill="#B8DE9F"/>'
            '</g>'
        )
    out.append(text(54, 64, "水果果力图鉴", 43, 700))
    out.append(text(56, 94, "4 消即爆发 ｜ 5 消及以上触发「超载果力」 ｜ 8 × 8 棋盘示意", 17, 400, "#846B55"))
    # legend right
    out.append(
        '<g transform="translate(746 26)">'
        '<rect x="0" y="0" width="504" height="66" rx="22" fill="#FFFBF2" stroke="#EAD1AA" stroke-width="1.5"/>'
    )
    out.append(tiny_star(34, 24, 11, "#FF9A2E"))
    out.append(text(52, 30, "果心", 15, 700))
    out.append('<rect x="112" y="15" width="20" height="20" rx="6" fill="#FF5B6E" stroke="#FFFFFF" stroke-width="1.5"/>')
    out.append(text(140, 30, "果力范围", 15, 700))
    out.append(text(250, 30, "4 消 = Lv1", 14, 400, MUTED))
    out.append(text(372, 30, "5 消+ = Lv2", 14, 400, MUTED))
    out.append(text(34, 52, "浅色格 = 超载追加范围 ｜ 樱桃无果心，两图是两次独立随机取半的示意", 12.5, 400, "#9A836D"))
    out.append("</g>")

    for idx, item in enumerate(data):
        col = idx % 3
        row = idx // 3
        cx = margin_x + col * (card_w + gap_x)
        cy = top_y + row * (card_h + gap_y)
        style = FRUIT_STYLE[item["key"]]
        out.append(
            f'<g transform="translate({cx} {cy})">'
            f'<rect x="0" y="0" width="{card_w}" height="{card_h}" rx="26" fill="{PAPER}" stroke="#F1D7B2" '
            f'stroke-width="1.6" filter="url(#cardShadow)"/>'
        )
        # top accent bar
        out.append(f'<rect x="24" y="18" width="5" height="58" rx="2.5" fill="{style["main"]}"/>')
        out.append(fruit(item["key"], 38, 16, 62))
        out.append(text(108, 54, item["name"], 27, 700))
        out.append(text(108, 77, item["role"], 13.2, 400, "#8D755D"))

        badge = item["badge"]
        bw = 82 if item["badge_kind"] == "free" else 98
        out.append(
            _pill(
                card_w - 22 - bw,
                22,
                bw,
                22,
                badge,
                "#E8F4DD" if item["badge_kind"] == "free" else "#FFF0D2",
                "#4A8240" if item["badge_kind"] == "free" else "#94601B",
                11.5,
                "#CFE4BF" if item["badge_kind"] == "free" else "#EED19B",
            )
        )

        out.append(text(24 + 163 / 2, 104, "4消 · 果力 Lv1", 12.2, 700, "#8A725A", "middle"))
        out.append(text(24 + 163 + 14 + 163 / 2, 104, "5消+ · 超载 Lv2", 12.2, 700, "#8A725A", "middle"))

        # mini boards
        out.append(draw_mini_board(24, 114, style, item["lv1"], item["core"]))
        out.append(draw_mini_board(24 + 163 + 14, 114, style, item["lv2"], item["core"]))

        # section 1
        out.append(_pill(24, 291, 43, 20, "4消", style["main"], "#FFFFFF", 12, "none"))
        out.append(text(24 + 43 + 9, 306, item["lv1_text"][0], 13.6, 700, "#4E3E32"))
        out.append(text(24 + 43 + 9, 325, item["lv1_text"][1], 12.8, 400, "#8C765F"))
        # section 2
        out.append(_pill(24, 344, 50, 20, "5消+", "#FF9A2E", "#FFFFFF", 11.6, "none"))
        out.append(text(24 + 50 + 9, 359, item["lv2_text"][0], 13.6, 700, "#4E3E32"))
        out.append(text(24 + 50 + 9, 378, item["lv2_text"][1], 12.8, 400, "#8C765F"))
        out.append("</g>")

    out.append(
        text(
            W / 2,
            H - 18,
            "边缘位置按棋盘边界裁切 ｜ 樱桃彩色格为随机取半的两次示例，不代表固定落点 ｜ 《果力全开》设计稿 v0.5",
            12.6,
            400,
            "#9A836D",
            "middle",
        )
    )
    out.append("</svg>")
    return "".join(out)


def _fx_t1_stage(sx: float, sy: float) -> str:
    """T1 juice-fountain vignette inside a 380 x 128 stage."""
    parts = [
        f'<rect x="{sx}" y="{sy}" width="380" height="128" rx="18" fill="#FFF3D7" stroke="#F1D9B0" stroke-width="1.5"/>'
    ]
    for i, (fx, color) in enumerate(zip((sx + 54, sx + 118, sx + 182), ("#FF8A91", "#FFD15A", "#B5D85A"))):
        base = sy + 116
        top = sy + 31 + i * 7
        parts.append(
            f'<path d="M{fx} {base} C{fx - 22} {base - 30} {fx - 17} {top + 19} {fx} {top}" '
            f'fill="none" stroke="{color}" stroke-width="7" stroke-linecap="round" opacity=".62"/>'
        )
        for dx, dy, r in ((-13, 17, 3.2), (10, 10, 2.4), (-4, 5, 2.0), (16, 26, 2.2)):
            parts.append(f'<circle cx="{fx + dx}" cy="{top + dy}" r="{r}" fill="{color}" opacity=".85"/>')
    for x, y, r in ((sx + 30, sy + 34, 2.2), (sx + 142, sy + 26, 2.5), (sx + 236, sy + 38, 2.0), (sx + 274, sy + 99, 2.2)):
        parts.append(tiny_star(x, y, r * 2.2, "#FFC24B"))
    parts.append(fruit("watermelon", sx + 25, sy + 62, 48))
    parts.append(fruit("lemon", sx + 82, sy + 68, 44))
    parts.append(fruit("starfruit", sx + 142, sy + 62, 48))
    parts.append(fruit("cherry", sx + 202, sy + 68, 44))
    parts.append(
        f'<g filter="url(#fxGlow)"><rect x="{sx + 260}" y="{sy + 18}" width="104" height="30" rx="15" '
        f'fill="#FFE3A1" stroke="#EBC16D" stroke-width="1.5"/></g>'
    )
    parts.append(text(sx + 312, sy + 38, "+1,280 分", 13.5, 700, "#7A531A", "middle"))
    return "".join(parts)


def _fx_t2_stage(sx: float, sy: float) -> str:
    """T2 fruit-parade vignette inside a 380 x 128 stage."""
    parts = [
        f'<rect x="{sx}" y="{sy}" width="380" height="128" rx="18" fill="#FFF1E3" stroke="#F1D6B9" stroke-width="1.5"/>',
        f'<path d="M{sx + 12} {sy + 98} C{sx + 74} {sy + 34} {sx + 140} {sy + 116} {sx + 206} {sy + 68} '
        f'S{sx + 308} {sy + 32} {sx + 370} {sy + 74}" fill="none" stroke="#F0B27A" stroke-width="3" '
        f'stroke-dasharray="3 7" stroke-linecap="round"/>',
    ]
    rnd = random.Random(707)
    confetti_colors = ("#FF8D9C", "#FFD15A", "#B7DB62", "#F4A259", "#B49ADE")
    for _ in range(26):
        x = sx + rnd.randint(18, 362)
        y = sy + rnd.randint(10, 37)
        color = rnd.choice(confetti_colors)
        if rnd.random() < 0.45:
            parts.append(f'<rect x="{x}" y="{y}" width="4.5" height="7.5" rx="1.5" fill="{color}" transform="rotate({rnd.randint(-35, 35)} {x} {y})" opacity=".8"/>')
        else:
            parts.append(f'<circle cx="{x}" cy="{y}" r="2.4" fill="{color}" opacity=".8"/>')
    keys = ("watermelon", "banana", "pineapple", "starfruit", "lemon", "cherry")
    for i, key in enumerate(keys):
        x = sx + 20 + i * 59
        y = sy + (58 if i % 2 == 0 else 67)
        parts.append(fruit(key, x, y, 40))
    return "".join(parts)


def _fx_t3_stage(sx: float, sy: float) -> str:
    """T3 orchard-carnival vignette inside a 380 x 128 stage."""
    parts = [
        f'<rect x="{sx}" y="{sy}" width="380" height="128" rx="18" fill="url(#dusk)" stroke="#8B6A78" stroke-width="1.5"/>',
    ]
    # stars
    for x, y, r, op in ((sx + 22, sy + 18, 1.6, 0.85), (sx + 122, sy + 14, 1.8, 0.8), (sx + 232, sy + 22, 1.5, 0.8),
                        (sx + 276, sy + 12, 2.0, 0.85), (sx + 356, sy + 28, 1.4, 0.75), (sx + 44, sy + 42, 1.4, 0.65)):
        parts.append(f'<circle cx="{x}" cy="{y}" r="{r}" fill="#FFF5CC" opacity="{op}"/>')
    # lemon-ring firework (left)
    fx, fy = sx + 74, sy + 44
    parts.append(f'<circle cx="{fx}" cy="{fy}" r="23" fill="none" stroke="#FFE36B" stroke-width="3.5" opacity=".95"/>')
    parts.append(f'<circle cx="{fx}" cy="{fy}" r="11" fill="none" stroke="#FFF1A6" stroke-width="4.5" opacity=".95"/>')
    for angle in range(0, 360, 45):
        import math
        a = math.radians(angle)
        x1, y1 = fx + 26 * math.cos(a), fy + 26 * math.sin(a)
        x2, y2 = fx + 33 * math.cos(a), fy + 33 * math.sin(a)
        parts.append(f'<line x1="{x1:.1f}" y1="{y1:.1f}" x2="{x2:.1f}" y2="{y2:.1f}" stroke="#FFE36B" stroke-width="2.5" stroke-linecap="round"/>')
    # starfruit star-burst (center)
    parts.append(f'<polygon points="{star_points(sx + 192, sy + 38, 27, 11.5)}" fill="#CBE36A" stroke="#F1F8B8" stroke-width="2.5" stroke-linejoin="round"/>')
    parts.append(f'<polygon points="{star_points(sx + 192, sy + 38, 14, 6.5)}" fill="#FFF6B5" opacity=".85"/>')
    for dx, dy, r in ((-38, 2, 2.2), (36, -8, 2.4), (29, 20, 1.8), (-31, -20, 1.9)):
        parts.append(tiny_star(sx + 192 + dx, sy + 38 + dy, r * 2.2, "#FFF1A1"))
    # watermelon firework (right)
    fx, fy = sx + 314, sy + 47
    parts.append(f'<circle cx="{fx}" cy="{fy}" r="20" fill="#FF6577" stroke="#93D671" stroke-width="5"/>')
    for dx, dy in ((-8, -7), (7, -5), (-3, 4), (9, 7)):
        parts.append(f'<ellipse cx="{fx + dx}" cy="{fy + dy}" rx="1.8" ry="2.8" fill="#5D2631" transform="rotate({dx * 5} {fx + dx} {fy + dy})"/>')
    # little parade on the ground
    for i, key in enumerate(("watermelon", "lemon", "starfruit", "cherry")):
        parts.append(fruit(key, sx + 25 + i * 43, sy + 89, 31))
    parts.append(f'<rect x="{sx + 211}" y="{sy + 91}" width="148" height="27" rx="13.5" fill="#4A2C5A" opacity=".55"/>')
    parts.append(text(sx + 285, sy + 110, "超甜嘉年华", 19, 700, "#FFF8DF", "middle"))
    # a few foreground confetti pieces
    for x, y, color in ((sx + 28, sy + 78, "#FFD15A"), (sx + 150, sy + 82, "#FF9AA5"), (sx + 202, sy + 72, "#FFE36B"),
                        (sx + 350, sy + 76, "#B9E17A"), (sx + 114, sy + 72, "#FFF1A1")):
        parts.append(f'<circle cx="{x}" cy="{y}" r="2.2" fill="{color}" opacity=".85"/>')
    return "".join(parts)


def build_long_game_svg() -> str:
    """Roadmap infographic: 100-chapter difficulty curve + score celebration tiers."""
    W, H = 1400, 960
    out: list[str] = []
    out.append(
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" '
        f'font-family="{FONT}">'
    )
    out.append(
        """
<defs>
  <linearGradient id="fxBg" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#FFF8EA"/>
    <stop offset="0.55" stop-color="#FFF2DC"/>
    <stop offset="1" stop-color="#FFEACB"/>
  </linearGradient>
  <linearGradient id="dusk" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#4F3A78"/>
    <stop offset="0.55" stop-color="#A45595"/>
    <stop offset="1" stop-color="#F1A35F"/>
  </linearGradient>
  <filter id="fxCard" x="-12%" y="-12%" width="124%" height="138%">
    <feDropShadow dx="0" dy="5" stdDeviation="7" flood-color="#7A4E2B" flood-opacity="0.14"/>
  </filter>
  <filter id="fxGlow" x="-30%" y="-30%" width="160%" height="160%">
    <feDropShadow dx="0" dy="2" stdDeviation="4" flood-color="#EBA93C" flood-opacity="0.35"/>
  </filter>
  <radialGradient id="fxSun" cx="50%" cy="50%" r="50%">
    <stop offset="0" stop-color="#FFE4A0" stop-opacity=".6"/>
    <stop offset="1" stop-color="#FFE4A0" stop-opacity="0"/>
  </radialGradient>
</defs>
<rect width="1400" height="960" fill="url(#fxBg)"/>
<circle cx="1290" cy="30" r="280" fill="url(#fxSun)"/>
<circle cx="60" cy="930" r="200" fill="#CDEBC5" opacity=".30"/>
<circle cx="1370" cy="880" r="180" fill="#FFE0B6" opacity=".26"/>
"""
    )
    # header
    out.append(text(50, 64, "长线关卡 × 高分动画", 42, 700))
    out.append(text(52, 94, "10,000+ 关的难度节奏 · 前 500 关超轻松 · 分数越高越有戏", 17, 400, "#846B55"))
    out.append(
        '<g filter="url(#fxCard)"><rect x="1020" y="28" width="332" height="56" rx="28" fill="#FFFBF2" '
        'stroke="#EAD1AA" stroke-width="1.5"/></g>'
    )
    out.append(text(1186, 62, "100 章 × 100 关 = 10,000+ 关", 17, 700, INK, "middle"))
    # section 1 header
    out.append('<rect x="48" y="116" width="6" height="25" rx="3" fill="#FFB347"/>')
    out.append(text(64, 136, "难度分段", 23, 700))
    out.append(text(182, 134, "首通率为普通玩家、不看攻略、不用道具的首次尝试目标，按试玩与数据校准；不保过", 13.2, 400, MUTED))

    phases = [
        ("1–500", "甜蜜爽感期", ["首通 95% → 75%", "不保过 · 无需道具", "四消高密度 · 可重试"], 1, "#EFB73B", True),
        ("501–1,500", "轻松进阶", ["首通目标 72–75%", "最多 2 种障碍组合", "常规难度 · 道具可选"], 2, "#F0AA4B", False),
        ("1,501–3,000", "标准", ["首通目标 68–72%", "3 种障碍混合", "步数 / 目标逐渐变紧"], 3, "#ED9558", False),
        ("3,001–6,000", "进阶", ["首通目标 62–68%", "5–6 种水果上阵", "高难关 × 回血关交替"], 4, "#E67B64", False),
        ("6,001–10,000", "大师", ["首通目标 55–62%", "路线 / 五消 / 连锁", "阶段决战与长线目标"], 5, "#D2616B", False),
        ("10,001+", "无尽果园", ["固定 seed 挑战", "模板轮换 · 持续扩章", "不卡主线、不卡付费"], None, "#8475C6", False),
    ]
    for i, (range_label, name, lines, diff, accent, highlight) in enumerate(phases):
        x = 48 + i * 219
        y = 152
        out.append(
            f'<g><rect x="{x}" y="{y}" width="205" height="214" rx="24" fill="{"#FFF7DF" if highlight else PAPER}" '
            f'stroke="{"#EEC355" if highlight else "#F0D9B9"}" stroke-width="{2.6 if highlight else 1.5}" filter="url(#fxCard)"/>'
            f'<rect x="{x + 18}" y="{y + 14}" width="42" height="5" rx="2.5" fill="{accent}"/>'
        )
        out.append(_pill(x + 18, y + 27, 108, 25, range_label, "#FFF1D7" if not highlight else "#FFE9AE", "#8D5A18", 12.5, "none"))
        out.append(text(x + 18, y + 82, name, 21.5, 700, INK))
        out.append(text(x + 18, y + 108, lines[0], 12.8, 700, "#58483C"))
        out.append(text(x + 18, y + 128, lines[1], 12.4, 400, "#806B56"))
        out.append(text(x + 18, y + 148, lines[2], 12.0, 400, "#9A836D"))
        if diff is None:
            out.append(text(x + 18, y + 184, "难度", 11.2, 500, "#91785F"))
            out.append(text(x + 56, y + 185, "∞ 无尽", 13.5, 700, accent))
        else:
            out.append(text(x + 18, y + 184, "难度", 11.2, 500, "#91785F"))
            for j in range(5):
                bx = x + 56 + j * 26
                out.append(f'<rect x="{bx}" y="{y + 175}" width="21" height="8" rx="4" fill="{accent if j < diff else "#EEDFC8"}"/>')
        out.append("</g>")

    # sweet-protection banner
    by = 380
    out.append(
        f'<g filter="url(#fxCard)"><rect x="48" y="{by}" width="1304" height="84" rx="26" fill="#FFF6DD" '
        f'stroke="#F0C861" stroke-width="2"/></g>'
    )
    out.append(
        f'<path d="M88 {by + 18} L110 {by + 26} L108 {by + 48} Q104 {by + 62} 88 {by + 68} Q72 {by + 62} 68 {by + 48} '
        f'L66 {by + 26} Z" fill="#8DCB6B" stroke="#5B9C48" stroke-width="2.2" stroke-linejoin="round"/>'
        f'<path d="M79 {by + 43} L86 {by + 50} L98 {by + 36}" fill="none" stroke="#FFFFFF" stroke-width="4" '
        f'stroke-linecap="round" stroke-linejoin="round"/>'
    )
    out.append(text(124, by + 30, "第 1–500 关 · 甜蜜爽感期", 20.5, 700, "#4D3729"))
    out.append(text(124, by + 51, "第 1–50 关 95%，之后每 20 关 −2%，最低 75%", 11.4, 400, "#8A725C"))
    out.append(text(124, by + 68, "231–250 关到 75% 后保持至 500 关；可失败，不保过", 11.4, 400, "#8A725C"))
    for i, label in enumerate(("首通 95% → 75%", "无需道具", "每关 ≥ 2 次四消", "步数 / 目标宽松")):
        cx = 448 + i * 204
        cy = by + 20
        out.append(f'<rect x="{cx}" y="{cy}" width="190" height="44" rx="22" fill="#FFFCF3" stroke="#EBD3AB" stroke-width="1.5"/>')
        out.append(f'<circle cx="{cx + 23}" cy="{cy + 22}" r="9" fill="#7DC66A"/>')
        out.append(f'<path d="M{cx + 18.5} {cy + 22} L{cx + 22} {cy + 25.5} L{cx + 28} {cy + 18.5}" fill="none" stroke="#FFFFFF" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>')
        out.append(text(cx + 41, cy + 27, label, 14.2, 700, "#4F3C2F"))

    # section 2 header
    out.append('<rect x="48" y="484" width="6" height="25" rx="3" fill="#FFB347"/>')
    out.append(text(64, 504, "高分庆祝动画", 23, 700))
    out.append(text(236, 502, "以本关三星线 S3 为基准；只是庆祝，不加分、不改通关", 13.2, 400, MUTED))

    tiers = [
        {
            "tag": "T1", "name": "果汁喷泉", "accent": "#EDAF3B", "tint": "#FFF7E4",
            "dur": "0.8–1.2 秒", "single": "≥ 0.25 × S3", "total": "≥ 1.5 × S3",
            "desc": ["四角果汁柱 + 角色举高应援，分数数字金色弹跳。", "自动淡出，不挡操作。"],
            "stage": _fx_t1_stage, "footer": "频率：每步最多 1 次",
        },
        {
            "tag": "T2", "name": "果力巡游", "accent": "#ED8A55", "tint": "#FFF4E9",
            "dur": "1.5–2.0 秒", "single": "≥ 0.50 × S3", "total": "≥ 2.0 × S3",
            "desc": ["六果花车沿屏幕上缘巡游，彩带和纸屑飘过；不打断连锁，", "点一下可加速。"],
            "stage": _fx_t2_stage, "footer": "频率：每 2 步最多 1 次 · 可点击加速",
        },
        {
            "tag": "T3", "name": "果园嘉年华", "accent": "#BE58AE", "tint": "#FBF1FA",
            "dur": "3–4 秒", "single": "≥ 0.80 × S3", "total": "≥ 3.0 × S3",
            "desc": ["全屏嘉年华：晚霞天空、水果切片烟花、花车绕场与彩纸；", "可跳过，每局最多一次。"],
            "stage": _fx_t3_stage, "footer": "频率：每局最多 1 次（单步 / 累计共享）· 可跳过",
        },
    ]
    for i, tier in enumerate(tiers):
        x = 48 + i * 440
        y = 516
        accent = tier["accent"]
        out.append(
            f'<rect x="{x}" y="{y}" width="424" height="344" rx="26" fill="{PAPER}" stroke="#EFD7B4" '
            f'stroke-width="1.6" filter="url(#fxCard)"/>'
            f'<rect x="{x + 22}" y="{y + 14}" width="380" height="5" rx="2.5" fill="{accent}"/>'
        )
        out.append(_pill(x + 22, y + 28, 50, 26, tier["tag"], accent, "#FFFFFF", 13, "none"))
        out.append(text(x + 84, y + 50, tier["name"], 26, 700, INK))
        out.append(_pill(x + 306, y + 28, 96, 26, tier["dur"], tier["tint"], "#8B6A4D", 12.5, "#EBD8BB"))
        # thresholds
        for j, (label, value) in enumerate((("单步", tier["single"]), ("累计", tier["total"]))):
            bx = x + 22 + j * 195
            out.append(f'<rect x="{bx}" y="{y + 68}" width="185" height="48" rx="16" fill="{tier["tint"]}" stroke="#EFDCBE" stroke-width="1.3"/>')
            out.append(text(bx + 13, y + 87, label, 11.5, 500, "#91785F"))
            out.append(text(bx + 13, y + 106, value, 16.5, 700, "#49362A"))
        out.append(text(x + 22, y + 144, tier["desc"][0], 13.2, 500, "#57463A"))
        out.append(text(x + 22, y + 166, tier["desc"][1], 13.2, 500, "#57463A"))
        out.append(tier["stage"](x + 22, y + 190))
        out.append(text(x + 24, y + 334, tier["footer"], 11.6, 400, "#8B745D"))

    out.append(
        text(
            700,
            900,
            "S3 = 本关三星分数线 ｜ 同一次结算只播最高档 ｜ 支持关闭 / 减弱动效 ｜ 详细规则见设计稿第 12 节",
            13.2,
            400,
            "#8A725C",
            "middle",
        )
    )
    out.append(text(700, 932, "《果力全开》设计稿 v0.5 ｜ 长线关卡与高分庆祝动画", 12.2, 400, "#9A836D", "middle"))
    out.append("</svg>")
    return "".join(out)


def rich_text(x: float, y: float, parts: list[tuple[str, int, str]], size: float = 12.5) -> str:
    spans = "".join(
        f'<tspan font-weight="{w}" fill="{c}">{esc(t)}</tspan>' for t, w, c in parts
    )
    return (
        f'<text x="{x:.1f}" y="{y:.1f}" font-family="{FONT}" font-size="{size}" '
        f'font-weight="400" fill="{INK}">{spans}</text>'
    )


def draw_puzzle_grid(
    x: float,
    y: float,
    holes: set[tuple[int, int]] | None = None,
    jam: set[tuple[int, int]] | None = None,
    crates: set[tuple[int, int]] | None = None,
    targets: set[tuple[int, int]] | None = None,
    highlight: set[tuple[int, int]] | None = None,
    hl_color: str = "#FF5B6E",
    hl_opacity: float = 0.45,
    cores: list[tuple[int, int]] | None = None,
    center_fruits: bool = False,
    sparkles: list[tuple[int, int]] | None = None,
) -> str:
    holes = holes or set()
    jam = jam or set()
    crates = crates or set()
    targets = targets or set()
    highlight = highlight or set()
    cores = cores or []
    sparkles = sparkles or []

    cell, gap = 14.5, 2.0
    step = cell + gap
    total = 8 * cell + 7 * gap
    parts = [
        f'<rect x="{x - 6:.1f}" y="{y - 6:.1f}" width="{total + 12:.1f}" height="{total + 12:.1f}" '
        f'rx="12" fill="#F7E7CA" stroke="#E6CB9E" stroke-width="1.4"/>'
    ]
    for r in range(8):
        for c in range(8):
            cx, cy = x + c * step, y + r * step
            rc = (r, c)
            if rc in holes:
                # ravine / missing terrain
                parts.append(
                    f'<rect x="{cx:.1f}" y="{cy:.1f}" width="{cell}" height="{cell}" rx="3.5" '
                    f'fill="#6E5442" opacity=".78"/>'
                )
                continue
            fill = "#FFF6E2" if (r + c) % 2 == 0 else "#F4E3C3"
            parts.append(
                f'<rect x="{cx:.1f}" y="{cy:.1f}" width="{cell}" height="{cell}" rx="3.5" fill="{fill}"/>'
            )
            if rc in jam:
                parts.append(
                    f'<rect x="{cx + 1.2:.1f}" y="{cy + 1.2:.1f}" width="{cell - 2.4:.1f}" height="{cell - 2.4:.1f}" '
                    f'rx="3.2" fill="#FF7F98" opacity=".58" stroke="#E05274" stroke-width="1"/>'
                )
            if rc in targets:
                parts.append(
                    f'<rect x="{cx + 1:.1f}" y="{cy + 1:.1f}" width="{cell - 2:.1f}" height="{cell - 2:.1f}" '
                    f'rx="3.5" fill="#FFE7A8" stroke="#E59A24" stroke-width="1.8"/>'
                )
            if rc in highlight:
                parts.append(
                    f'<rect x="{cx + 0.6:.1f}" y="{cy + 0.6:.1f}" width="{cell - 1.2:.1f}" height="{cell - 1.2:.1f}" '
                    f'rx="3.5" fill="{hl_color}" opacity="{hl_opacity}"/>'
                )
            if rc in crates:
                parts.append(crate_icon(cx + 1.2, cy + 1.2, cell - 2.4))

    if center_fruits:
        for r, c, key in ((2, 2, "watermelon"), (2, 4, "banana"), (4, 2, "cherry"), (4, 4, "pineapple")):
            cx = x + c * step - 0.5
            cy = y + r * step - 0.5
            parts.append(fruit(key, cx, cy, cell + 1.5))

    for r, c in sparkles:
        sx, sy = x + c * step + cell / 2, y + r * step + cell / 2
        parts.append(tiny_star(sx, sy, 4.4, "#FFFFFF", "#A7253D", 0.8))

    for r, c in cores:
        sx, sy = x + c * step + cell / 2, y + r * step + cell / 2
        parts.append(
            f'<circle cx="{sx:.1f}" cy="{sy:.1f}" r="5.6" fill="#FF9A2E" stroke="#FFFFFF" stroke-width="1.4"/>'
        )
        parts.append(tiny_star(sx, sy, 3.5, "#FFFFFF"))
    return "".join(parts)


def build_difficulty_cadence_svg() -> str:
    W, H = 1600, 1344
    out: list[str] = []
    out.append(
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" '
        f'font-family="{FONT}">'
    )
    out.append(
        """
<defs>
  <linearGradient id="dcBg" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#FFF8EB"/>
    <stop offset="0.55" stop-color="#FFF2DE"/>
    <stop offset="1" stop-color="#FFEACE"/>
  </linearGradient>
  <linearGradient id="stepFill" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#FFC94D" stop-opacity=".34"/>
    <stop offset="1" stop-color="#FFC94D" stop-opacity=".06"/>
  </linearGradient>
  <filter id="dcCard" x="-10%" y="-12%" width="120%" height="134%">
    <feDropShadow dx="0" dy="4" stdDeviation="6" flood-color="#7A4E2B" flood-opacity="0.13"/>
  </filter>
  <radialGradient id="dcSun" cx="50%" cy="50%" r="50%">
    <stop offset="0" stop-color="#FFE4A0" stop-opacity=".55"/>
    <stop offset="1" stop-color="#FFE4A0" stop-opacity="0"/>
  </radialGradient>
</defs>
<rect width="1600" height="1344" fill="url(#dcBg)"/>
<circle cx="1480" cy="20" r="260" fill="url(#dcSun)"/>
<circle cx="40" cy="1290" r="210" fill="#CDEBC5" opacity=".28"/>
<circle cx="1560" cy="1240" r="170" fill="#FFE0B6" opacity=".26"/>
"""
    )

    # header
    out.append(text(50, 62, "难度节奏 × 水果特性难关", 42, 700))
    out.append(text(52, 93, "5 关微单元 · 10 关节点礼盒 · 20 关难度台阶 · 40–60 关一个新机制 ｜ 主线保首通率曲线，高难放进精英支线", 16.5, 400, "#846B55"))
    out.append(
        '<g filter="url(#dcCard)"><rect x="1178" y="28" width="374" height="54" rx="27" fill="#FFFBF2" '
        'stroke="#EAD1AA" stroke-width="1.5"/></g>'
    )
    out.append(text(1365, 62, "借鉴三消通用节奏 + 果力专属考题", 16, 700, INK, "middle"))

    # Section 1 title
    out.append('<rect x="48" y="114" width="6" height="24" rx="3" fill="#FFB347"/>')
    out.append(text(64, 133, "首通率台阶与段内波浪（全部可正常失败，不保过）", 22, 700))

    # Panel A: 1-500 curve
    out.append(
        '<rect x="48" y="146" width="940" height="358" rx="24" fill="#FFFDF7" stroke="#F0D8B5" stroke-width="1.6" filter="url(#dcCard)"/>'
    )
    out.append(text(74, 179, "前 500 关首通率设计目标（1–50：95% → 231 触底 75%）", 16.5, 700, INK))
    out.append(text(74, 199, "单关目标永不低于 75%，也不高于 95%；验收统计带为 ±2 个百分点", 12.2, 400, MUTED))

    x0, x1 = 108.0, 960.0
    y_top, y_bot = 214.0, 436.0

    def px(level: float) -> float:
        return x0 + (level - 1) / 499.0 * (x1 - x0)

    def py(pct: float) -> float:
        return y_bot - (pct - 70.0) / 28.0 * (y_bot - y_top)

    for tick in (70, 75, 80, 85, 90, 95):
        yy = py(tick)
        dash = ' stroke-dasharray="4 5"' if tick in (75, 95) else ""
        stroke = "#D9A647" if tick in (75, 95) else "#EFE2CB"
        out.append(
            f'<line x1="{x0}" y1="{yy:.1f}" x2="{x1}" y2="{yy:.1f}" stroke="{stroke}" stroke-width="1.2"{dash}/>'
        )
        out.append(text(x0 - 10, yy + 4, f"{tick}%", 11.5, 600 if tick in (75, 95) else 400, "#7D6650", "end"))

    segments = [
        (1, 50, 95),
        (51, 70, 93),
        (71, 90, 91),
        (91, 110, 89),
        (111, 130, 87),
        (131, 150, 85),
        (151, 170, 83),
        (171, 190, 81),
        (191, 210, 79),
        (211, 230, 77),
        (231, 500, 75),
    ]
    area_pts = [f"{px(1):.1f},{py(70):.1f}"]
    line_pts = []
    for a, b, pct in segments:
        area_pts.append(f"{px(a):.1f},{py(pct):.1f}")
        area_pts.append(f"{px(b):.1f},{py(pct):.1f}")
        line_pts.append((a, b, pct))
    area_pts.append(f"{px(500):.1f},{py(70):.1f}")
    out.append(f'<polygon points="{" ".join(area_pts)}" fill="url(#stepFill)"/>')
    path_d = ""
    for i, (a, b, pct) in enumerate(line_pts):
        if i == 0:
            path_d += f"M {px(a):.1f} {py(pct):.1f} L {px(b):.1f} {py(pct):.1f} "
        else:
            path_d += f"L {px(a):.1f} {py(pct):.1f} L {px(b):.1f} {py(pct):.1f} "
    out.append(f'<path d="{path_d}" fill="none" stroke="#E9A12B" stroke-width="3.4" stroke-linejoin="round"/>')

    for a, b, pct in line_pts:
        if b - a <= 19:
            mid = px((a + b) / 2)
            out.append(text(mid, py(pct) - 8, f"{pct}%", 11.5, 700, "#8A5A18", "middle"))
    out.append(text(px(370), py(75) - 10, "75%（231–500 保持最低值）", 13, 700, "#B56722", "middle"))
    # marker at 231
    out.append(f'<line x1="{px(231):.1f}" y1="{py(75):.1f}" x2="{px(231):.1f}" y2="{py(70):.1f}" stroke="#C98B2B" stroke-width="1.5" stroke-dasharray="3 3"/>')
    out.append(text(px(231), py(70) + 15, "231", 10.5, 700, "#B56722", "middle"))

    for lv in (1, 50, 100, 150, 200, 250, 300, 350, 400, 450, 500):
        xx = px(lv)
        out.append(f'<line x1="{xx:.1f}" y1="{py(70):.1f}" x2="{xx:.1f}" y2="{py(70) + 5:.1f}" stroke="#C9B393" stroke-width="1.2"/>')
        if lv != 250:
            out.append(text(xx, py(70) + 18, str(lv), 10.5, 500, "#8A745C", "middle"))

    out.append(
        f'<rect x="74" y="472" width="888" height="24" rx="12" fill="#FFF4DF"/>'
        + text(518, 489, "前 20 关已解锁：L4 果酱 · L8 藤蔓（1层）· L10 柠檬 · L12 木箱（1层）· L20 樱桃 ｜ 地形不算障碍种类", 12, 500, "#7E6447", "middle")
    )

    # Panel B: 20-level wave inside one band (example T=85)
    out.append(
        '<rect x="1008" y="146" width="544" height="358" rx="24" fill="#FFFDF7" stroke="#F0D8B5" stroke-width="1.6" filter="url(#dcCard)"/>'
    )
    out.append(text(1032, 179, "放大看：20 关台阶内部的「四段配平」", 16.5, 700, INK))
    out.append(text(1032, 199, "以 T = 85%（131–150 关）为例：有峰有谷，段均值恰好 = 85%", 12.2, 400, MUTED))

    bands = [
        ("展示段", "4 关", "87%", 4, 87, "#FFE4A3"),
        ("推进段", "9 关", "85%", 9, 85, "#EAF4D7"),
        ("小考段", "4 关", "82%", 4, 82, "#FFD6D6"),
        ("回血段", "3 关", "86.3%", 3, 86.33, "#D8F0F4"),
    ]
    chart_left = 1046.0
    chart_right = 1516.0
    cy_bot, cy_top = 402.0, 250.0
    slot = (chart_right - chart_left) / 20.0

    for pct in (75, 80, 85, 90):
        yy = cy_bot - (pct - 74) / 17.0 * (cy_bot - cy_top)
        out.append(f'<line x1="{chart_left}" y1="{yy:.1f}" x2="{chart_right}" y2="{yy:.1f}" stroke="#EFE2CB" stroke-width="1"/>')
        out.append(text(chart_left - 8, yy + 4, f"{pct}%", 10, 400, "#8A745C", "end"))

    cursor = 0
    for name, cnt_label, pct_label, count, val, tint in bands:
        bx = chart_left + cursor * slot
        bw = count * slot - 4
        out.append(f'<rect x="{bx:.1f}" y="{cy_top - 8}" width="{bw:.1f}" height="{cy_bot - cy_top + 10:.1f}" rx="8" fill="{tint}" opacity=".55"/>')
        out.append(text(bx + bw / 2, cy_top - 13, name, 12.5, 700, INK, "middle"))
        out.append(text(bx + bw / 2, cy_bot + 22, f"{cnt_label}", 11, 600, "#6E5842", "middle"))
        out.append(text(bx + bw / 2, cy_bot + 38, pct_label, 11.5, 700, "#8A5A18", "middle"))
        for j in range(count):
            xx = chart_left + (cursor + j) * slot + 3
            yy = cy_bot - (val - 74) / 17.0 * (cy_bot - cy_top)
            bar_color = {"展示段": "#F2B83B", "推进段": "#8CCB6D", "小考段": "#EE837B", "回血段": "#63B9C7"}[name]
            out.append(f'<rect x="{xx:.1f}" y="{yy:.1f}" width="{slot - 6:.1f}" height="{cy_bot - yy:.1f}" rx="3.5" fill="{bar_color}"/>')
        cursor += count

    yy_avg = cy_bot - (85 - 74) / 17.0 * (cy_bot - cy_top)
    out.append(
        f'<line x1="{chart_left}" y1="{yy_avg:.1f}" x2="{chart_right}" y2="{yy_avg:.1f}" stroke="#8C5A1D" stroke-width="2" stroke-dasharray="6 4"/>'
    )
    yy_floor = cy_bot - (75 - 74) / 17.0 * (cy_bot - cy_top)
    out.append(
        f'<line x1="{chart_left}" y1="{yy_floor:.1f}" x2="{chart_right}" y2="{yy_floor:.1f}" stroke="#D96B5B" stroke-width="1.6" stroke-dasharray="3 4"/>'
    )
    out.append(text(1278, 474, "小考段不跌破 75%（用 max(75, T−3)），回血段自动配平段均值", 11.8, 400, "#7E6447", "middle"))

    # cadence strip
    cadence_items = [
        ("每 5 关 · 微单元", "教学 1 + 练习 3 + 小练手 1", "#E8F4DD", "#4A8240"),
        ("每 10 关 · 小礼盒", "节点关做综合爽题，不设峰值", "#FFF0D2", "#94601B"),
        ("每 20 关 · 难度台阶", "前 250 关对齐 −2% 首通率", "#FFE8D6", "#B0582E"),
        ("每 25 关 · 精英支线", "25-A 可选挑战，不卡主线", "#F1E8FB", "#6B47A6"),
        ("每 40–60 关 · 新机制", "一次只重点推 1 个新机制", "#E3F2F5", "#2E6E7E"),
    ]
    for i, (t1, t2, bg, fg) in enumerate(cadence_items):
        cx = 48 + i * 303
        out.append(f'<rect x="{cx}" y="516" width="292" height="52" rx="16" fill="{bg}" stroke="#FFFFFF" stroke-width="1.5"/>')
        out.append(text(cx + 14, 537, t1, 13.2, 700, fg))
        out.append(text(cx + 14, 556, t2, 11.8, 400, "#5E4B3B"))

    # Section 2: mechanism timeline
    out.append('<rect x="48" y="586" width="6" height="24" rx="3" fill="#FFB347"/>')
    out.append(text(64, 605, "新机制投放时间表（教学 3 关 → 练习 4–7 关 → 隔 ≥10 关再组合）", 22, 700))

    row1 = [
        ("L51", "缺角棋盘", ["外圈缺 2–4 格地形", "首通仍按 93% 台阶"]),
        ("L101", "孤岛分路", ["深谷分成 2–3 区", "香蕉/杨桃跨谷打"]),
        ("L106–206", "果力考题入库", ["每 20 关进 1 类", "模板占比 ≤ 30%"]),
        ("L261", "多目标并行", ["双目标升、L381 三目标", "同步加步守住 75%"]),
        ("L351", "六果池比例↑", ["6 果关 20%→50%→80%", "爽感补位保四消"]),
        ("L451", "复杂障碍摆位", ["嵌心 / 梅花桩 / 环带", "仍 1 层、≤2 种障碍"]),
    ]
    row2 = [
        ("L501", "双层障碍回归", ["藤蔓 / 木箱升 2 层", "双层占比缓升到 50%"]),
        ("L601", "硬核果壳", ["免疫三消相邻伤害", "只吃果力与道具"]),
        ("L1201", "流心果酱", ["本回合不清就蔓延", "目标：清空全部果酱"]),
        ("L1801", "二段目标", ["完成①后解锁②", "共享步数、不重置"]),
        ("L2601", "指定果力任务", ["如杨桃清除 30 格", "匹配块本身不计入"]),
        ("L3001+", "综合组合期", ["少加新机制", "靠地形+障碍+果力组合"]),
    ]
    for row_idx, row in enumerate((row1, row2)):
        yy = 616 + row_idx * 100
        label = "前 500 关：只加地形 / 题型结构" if row_idx == 0 else "501 关后：解锁耐久与新机制"
        for i, (lv, title, lines) in enumerate(row):
            xx = 48 + i * 253
            tint = "#FFFDF7" if row_idx == 0 else "#FFFAF3"
            stroke = "#E8D4B3" if row_idx == 0 else "#EEC9A8"
            out.append(f'<rect x="{xx}" y="{yy}" width="239" height="88" rx="18" fill="{tint}" stroke="{stroke}" stroke-width="1.5" filter="url(#dcCard)"/>')
            bw = 66 if len(lv) <= 5 else 92
            out.append(_pill(xx + 12, yy + 10, bw, 22, lv, "#FFB347" if row_idx else "#8CCB6D", "#FFFFFF", 11.5))
            out.append(text(xx + 12 + bw + 8, yy + 27, title, 13.8, 700, INK))
            out.append(text(xx + 14, yy + 55, lines[0], 11.6, 500, "#5B493B"))
            out.append(text(xx + 14, yy + 74, lines[1], 11.4, 400, "#8C765F"))

    # Section 3: six fruit challenge templates
    out.append('<rect x="48" y="822" width="6" height="24" rx="3" fill="#FFB347"/>')
    out.append(text(64, 841, "六类水果特性专属难关（彩色光格 = 推荐果力覆盖，橙色星 = 果心）", 22, 700))
    out.append(text(1552, 840, "深棕格 = 深谷地形 ｜ 粉底 = 果酱 ｜ 金框 = 目标格", 12, 400, MUTED, "end"))

    diag_slash = {(r, c) for r in range(8) for c in range(8) if r + c == 6 and (r, c) not in {(0, 6), (6, 0)}}
    x_diag = {(r, c) for r in range(8) for c in range(8) if (r == c or r + c == 7)}
    ring5 = {(r, c) for r in range(8) for c in range(8) if max(abs(r - 3), abs(c - 3)) == 2}
    rnd_cherry = random.Random(918273)
    all_cells = [(r, c) for r in range(8) for c in range(8)]
    cherry_hl = set(rnd_cherry.sample(all_cells, 26))
    cherry_targets = [(0, 2), (1, 6), (2, 1), (3, 5), (4, 3), (5, 0), (6, 6), (7, 4), (1, 3), (5, 5), (6, 2), (2, 7)]

    cards = [
        {
            "title": "香蕉 · 斜谷栈道", "pill": "首用 L106", "accent": "#D6A326",
            "grid": dict(
                holes={(0, 0), (0, 1), (1, 0), (0, 6), (0, 7), (1, 7), (7, 0), (6, 0), (7, 1), (7, 6), (7, 7), (6, 7)},
                jam={(1, 5), (2, 4), (3, 3), (4, 2), (5, 1)},
                highlight=diag_slash | {(1, 5), (2, 4), (3, 3), (4, 2), (5, 1)},
                hl_color="#F0C22E", hl_opacity=0.42, cores=[(3, 3)],
            ),
            "lines": [
                [("难点  ", 700, "#C0532B"), ("深谷切断横竖，斜排目标难一串消", 400, "#4E3E32")],
                [("爽解  ", 700, "#C0532B"), ("香蕉四消沿斜线一刀切穿整条", 400, "#4E3E32")],
                [("技巧  ", 700, "#4A8240"), ("横 4 切「/」，纵 4 切「\\」", 700, "#4A8240")],
                [("主动控制切哪条斜线：想切哪条就怎么摆四消", 400, "#7C674F")],
            ],
        },
        {
            "title": "杨桃 · 四角星阵", "pill": "首用 L126", "accent": "#96B62C",
            "grid": dict(
                targets={(1, 1), (2, 2), (5, 5), (6, 6), (1, 6), (2, 5), (5, 2), (6, 1)},
                highlight=x_diag, hl_color="#A9C83B", hl_opacity=0.38, cores=[(3, 3)],
            ),
            "lines": [
                [("难点  ", 700, "#C0532B"), ("目标散在四角，直线一次只够一边", 400, "#4E3E32")],
                [("爽解  ", 700, "#C0532B"), ("杨桃 X 星芒从中心同时扫两条对角", 400, "#4E3E32")],
                [("进阶  ", 700, "#4A8240"), ("目标偏离正中心时，果心跟着偏 1 格", 400, "#4E3E32")],
                [("5 消「米」字连边中点目标一起收", 400, "#7C674F")],
            ],
        },
        {
            "title": "柠檬 · 环形果园", "pill": "首用 L146", "accent": "#D9B416",
            "grid": dict(
                jam=ring5, highlight=ring5, hl_color="#EAC923", hl_opacity=0.5,
                cores=[(3, 3)], center_fruits=True,
            ),
            "lines": [
                [("难点  ", 700, "#C0532B"), ("果酱围成外圈，炸中心会漏外圈", 400, "#4E3E32")],
                [("爽解  ", 700, "#C0532B"), ("柠檬环切只清 5×5 外圈 16 格", 400, "#4E3E32")],
                [("逆向  ", 700, "#4A8240"), ("目标在中心：靠匹配块本身砸中心", 400, "#4E3E32")],
                [("环切顺手清外圈流心果酱，分工合作", 400, "#7C674F")],
            ],
        },
        {
            "title": "菠萝 · 竖井横渠", "pill": "首用 L166", "accent": "#D49124",
            "grid": dict(
                crates={(3, 2), (3, 4), (3, 5), (3, 7)},
                jam={(3, 0), (3, 1), (3, 3), (3, 6)},
                highlight={(3, c) for c in range(8)}, hl_color="#E9A62C", hl_opacity=0.42,
                cores=[(3, 3)],
            ),
            "lines": [
                [("难点  ", 700, "#C0532B"), ("木箱横墙挡路，目标排在墙后", 400, "#4E3E32")],
                [("爽解  ", 700, "#C0532B"), ("菠萝整行清：木箱和目标一起扫", 400, "#4E3E32")],
                [("技巧  ", 700, "#4A8240"), ("果心对齐有目标的行，别打在空行", 400, "#4E3E32")],
                [("5 消十字旋切一次开一横一竖主干道", 400, "#7C674F")],
            ],
        },
        {
            "title": "西瓜 · 瓜田围栏", "pill": "首用 L186", "accent": "#E84B60",
            "grid": dict(
                jam={(r, c) for r in (2, 3, 4) for c in (2, 3, 4)},
                highlight={(r, c) for r in (2, 3, 4) for c in (2, 3, 4)},
                hl_color="#FF5B6E", hl_opacity=0.32, cores=[(3, 3)],
            ),
            "lines": [
                [("难点  ", 700, "#C0532B"), ("障碍密集成 3×3，单点三消拆得慢", 400, "#4E3E32")],
                [("爽解  ", 700, "#C0532B"), ("果心做在方阵正中，3×3 一口吃下", 400, "#4E3E32")],
                [("进阶  ", 700, "#4A8240"), ("贴边方阵把果心往内挪，避免裁切", 400, "#4E3E32")],
                [("5 消升 5×5 大爆破直接端掉整片方阵", 400, "#7C674F")],
            ],
        },
        {
            "title": "樱桃 · 混沌果盘", "pill": "首用 L206", "accent": "#C92D47",
            "grid": dict(
                jam=set(cherry_targets), highlight=cherry_hl,
                hl_color="#D9364F", hl_opacity=0.26,
                sparkles=[(0, 2), (3, 5), (5, 0), (6, 6), (1, 3), (4, 3)],
            ),
            "lines": [
                [("难点  ", 700, "#C0532B"), ("目标乱撒无队形，几何果力盖不全", 400, "#4E3E32")],
                [("爽解  ", 700, "#C0532B"), ("樱桃随机炸一半，把稠密盘洗薄", 400, "#4E3E32")],
                [("护栏  ", 700, "#B0455B"), ("只做总量目标，不赌最后一格", 700, "#B0455B")],
                [("步数按随机方差留足（图示为一次随机样例）", 400, "#7C674F")],
            ],
        },
    ]
    for idx, card in enumerate(cards):
        col, row = idx % 3, idx // 3
        cx = 48 + col * 509
        cy = 856 + row * 216
        w, h = 485, 204
        out.append(
            f'<g><rect x="{cx}" y="{cy}" width="{w}" height="{h}" rx="22" fill="{PAPER}" stroke="#F0D6B2" '
            f'stroke-width="1.6" filter="url(#dcCard)"/>'
            f'<rect x="{cx + 16}" y="{cy + 13}" width="4.5" height="22" rx="2.2" fill="{card["accent"]}"/>'
        )
        out.append(text(cx + 28, cy + 31, card["title"], 20, 700, INK))
        out.append(_pill(cx + w - 112, cy + 14, 96, 24, card["pill"], "#FFF0D2", "#94601B", 11.5))
        out.append(draw_puzzle_grid(cx + 15, cy + 49, **card["grid"]))
        tx = cx + 165
        for li, parts in enumerate(card["lines"]):
            out.append(rich_text(tx, cy + 66 + li * 33, parts, 12.6))
        out.append("</g>")

    out.append(
        text(
            800,
            1305,
            "L1,501+ 双果力互补题：柠檬扫外圈 + 西瓜炸中心 ｜ 香蕉切斜谷 + 杨桃清星阵 ｜ 菠萝开道 + 樱桃洗场",
            13,
            500,
            "#7A624C",
            "middle",
        )
    )
    out.append(text(800, 1331, "《果力全开》设计稿 v0.5 ｜ 难度节奏与水果特性难关 ｜ 详规见 11.5–11.7 节", 11.8, 400, "#9A836D", "middle"))
    out.append("</svg>")
    return "".join(out)


# ---------------------------------------------------------------------------
# level mockup helpers
# ---------------------------------------------------------------------------


def line_match_cells(board: list[list[str]]) -> set[tuple[int, int]]:
    cells: set[tuple[int, int]] = set()
    for r in range(8):
        c = 0
        while c < 8:
            c2 = c + 1
            while c2 < 8 and board[r][c2] == board[r][c]:
                c2 += 1
            if c2 - c >= 3:
                cells.update((r, cc) for cc in range(c, c2))
            c = c2
    for c in range(8):
        r = 0
        while r < 8:
            r2 = r + 1
            while r2 < 8 and board[r2][c] == board[r][c]:
                r2 += 1
            if r2 - r >= 3:
                cells.update((rr, c) for rr in range(r, r2))
            r = r2
    return cells


def has_line_match(board: list[list[str]]) -> bool:
    return bool(line_match_cells(board))


def valid_swaps(board: list[list[str]]) -> list[tuple[tuple[int, int], tuple[int, int]]]:
    result: list[tuple[tuple[int, int], tuple[int, int]]] = []
    for r in range(8):
        for c in range(8):
            for dr, dc in ((1, 0), (0, 1)):
                r2, c2 = r + dr, c + dc
                if r2 >= 8 or c2 >= 8:
                    continue
                board[r][c], board[r2][c2] = board[r2][c2], board[r][c]
                if not has_line_match(board):
                    board[r][c], board[r2][c2] = board[r2][c2], board[r][c]
                    continue
                board[r][c], board[r2][c2] = board[r2][c2], board[r][c]
                result.append(((r, c), (r2, c2)))
    return result


def match_groups(board: list[list[str]], matched: set[tuple[int, int]]) -> list[set[tuple[int, int]]]:
    unseen = set(matched)
    groups: list[set[tuple[int, int]]] = []
    while unseen:
        seed = next(iter(unseen))
        stack = [seed]
        unseen.remove(seed)
        group = {seed}
        fruit_kind = board[seed[0]][seed[1]]
        while stack:
            r, c = stack.pop()
            for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nb = (r + dr, c + dc)
                if nb in unseen and board[nb[0]][nb[1]] == fruit_kind:
                    unseen.remove(nb)
                    group.add(nb)
                    stack.append(nb)
        groups.append(group)
    return groups


def find_four_swap(
    board: list[list[str]], target: str | None = None
) -> tuple[tuple[tuple[int, int], tuple[int, int]], set[tuple[int, int]], str] | None:
    """Find a swap that creates exactly one 4-cell match (optionally of `target`)."""
    for a, b in valid_swaps(board):
        board[a[0]][a[1]], board[b[0]][b[1]] = board[b[0]][b[1]], board[a[0]][a[1]]
        matched = line_match_cells(board)
        groups = match_groups(board, matched)
        found = None
        found_kind = ""
        for g in groups:
            if len(g) != 4:
                continue
            kind = board[next(iter(g))[0]][next(iter(g))[1]]
            if target is not None and kind != target:
                continue
            found = set(g)
            found_kind = kind
            break
        board[a[0]][a[1]], board[b[0]][b[1]] = board[b[0]][b[1]], board[a[0]][a[1]]
        if found is not None:
            return (a, b), found, found_kind
    return None


def generate_mockup_board(
    active: list[str], seed: int = 20261223, target: str | None = "lemon"
) -> tuple[
    list[list[str]],
    tuple[tuple[int, int], tuple[int, int]],
    set[tuple[int, int]],
    str,
]:
    rnd = random.Random(seed)
    for attempt in range(100000):
        board = [[rnd.choice(active) for _ in range(8)] for _ in range(8)]
        if has_line_match(board):
            continue
        wanted = target if attempt < 30000 else None
        found = find_four_swap(board, wanted)
        if found:
            swap, group, kind = found
            print(f"[ui] board attempt={attempt} swap={swap} group={sorted(group)} fruit={kind}")
            return board, swap, group, kind
    raise RuntimeError("Could not generate a board with a 4-match opportunity")


def vine_overlay(cx: float, cy: float, variant: int = 0) -> str:
    rot = -8 if variant % 2 == 0 else 10
    return (
        f'<g transform="rotate({rot} {cx} {cy})">'
        f'<path d="M{cx - 43} {cy + 14} Q{cx - 21} {cy - 9} {cx - 1} {cy + 5} T{cx + 43} {cy - 7}" '
        f'fill="none" stroke="#3F9138" stroke-width="6.5" stroke-linecap="round"/>'
        f'<path d="M{cx - 40} {cy - 19} Q{cx - 16} {cy - 37} {cx + 5} {cy - 18} T{cx + 42} {cy + 24}" '
        f'fill="none" stroke="#64B955" stroke-width="5.5" stroke-linecap="round"/>'
        f'<path d="M{cx - 34} {cy + 3} Q{cx - 50} {cy - 5} {cx - 47} {cy - 20} Q{cx - 34} {cy - 13} {cx - 34} {cy + 3} Z" '
        f'fill="#7CCE6B" stroke="#2D7D43" stroke-width="2"/>'
        f'<path d="M{cx + 17} {cy - 25} Q{cx + 26} {cy - 41} {cx + 42} {cy - 38} Q{cx + 36} {cy - 23} {cx + 17} {cy - 25} Z" '
        f'fill="#6CBF5A" stroke="#2D7D43" stroke-width="2"/>'
        f'<circle cx="{cx + 32}" cy="{cy + 16}" r="5.5" fill="#8AD36F" stroke="#2D7D43" stroke-width="2"/>'
        f'<circle cx="{cx - 30}" cy="{cy - 23}" r="4.5" fill="#8AD36F" stroke="#2D7D43" stroke-width="2"/>'
        f"</g>"
    )


def crate_icon(x: float, y: float, size: float) -> str:
    s = size / 100
    return (
        f'<g transform="translate({x} {y}) scale({s})">'
        '<rect x="8" y="14" width="84" height="72" rx="16" fill="#C98D55" stroke="#845A34" stroke-width="5"/>'
        '<rect x="18" y="24" width="64" height="52" rx="9" fill="#E3B27A" stroke="#A77448" stroke-width="3"/>'
        '<path d="M20 26 L80 74 M80 26 L20 74" stroke="#A77448" stroke-width="6" stroke-linecap="round"/>'
        '<path d="M12 34 L88 34 M12 68 L88 68" stroke="#845A34" stroke-width="4" opacity=".5"/>'
        '<circle cx="22" cy="30" r="4" fill="#FFD99A"/><circle cx="78" cy="30" r="4" fill="#FFD99A"/>'
        '<circle cx="22" cy="72" r="4" fill="#FFD99A"/><circle cx="78" cy="72" r="4" fill="#FFD99A"/>'
        "</g>"
    )


def small_scissors_icon(cx: float, cy: float, size: float = 70) -> str:
    s = size / 100
    return (
        f'<g transform="translate({cx - 34} {cy - 34}) scale({s})">'
        '<circle cx="27" cy="76" r="13" fill="#FFE8B5" stroke="#9A6C44" stroke-width="5"/>'
        '<circle cx="73" cy="76" r="13" fill="#FFE8B5" stroke="#9A6C44" stroke-width="5"/>'
        '<path d="M31 63 L74 17 Q81 10 86 18 Q83 26 75 32 L38 68 Z" fill="#D9E3E5" stroke="#60757E" stroke-width="4" stroke-linejoin="round"/>'
        '<path d="M69 63 L26 17 Q19 10 14 18 Q17 26 25 32 L62 68 Z" fill="#F7FBFA" stroke="#60757E" stroke-width="4" stroke-linejoin="round"/>'
        '<circle cx="50" cy="55" r="5" fill="#FFB347" stroke="#9A6C44" stroke-width="2"/>'
        "</g>"
    )


def small_basket_icon(cx: float, cy: float, size: float = 70) -> str:
    s = size / 100
    return (
        f'<g transform="translate({cx - 34} {cy - 34}) scale({s})">'
        '<path d="M23 34 Q23 8 50 8 Q77 8 77 34" fill="none" stroke="#A36A3D" stroke-width="7" stroke-linecap="round"/>'
        + fruit("watermelon", 12, 22, 34)
        + fruit("banana", 32, 15, 38)
        + fruit("lemon", 53, 22, 34)
        + '<path d="M11 42 Q13 86 50 88 Q87 86 89 42 Z" fill="#E3AD6C" stroke="#96603A" stroke-width="4.5" stroke-linejoin="round"/>'
        '<path d="M20 50 L24 80 M36 49 L38 84 M50 48 L50 86 M64 49 L62 84 M80 50 L76 80" stroke="#B67B47" stroke-width="3.5" stroke-linecap="round" opacity=".8"/>'
        '<path d="M15 48 Q50 62 85 48" fill="none" stroke="#96603A" stroke-width="4" opacity=".7"/>'
        "</g>"
    )


def light_bulb_icon(cx: float, cy: float, scale: float = 1.0) -> str:
    return (
        f'<g transform="translate({cx - 26 * scale:.1f} {cy - 28 * scale:.1f}) scale({scale})">'
        '<path d="M26 43 C26 35 16 32 16 20 C16 8 26 1 37 1 C48 1 58 8 58 20 C58 32 48 35 48 43 Z" '
        'fill="#FFF7D6" stroke="#835A37" stroke-width="4.5" stroke-linejoin="round" transform="translate(-11 0)"/>'
        '<path d="M25 43 Q30 36 37 36 Q44 36 49 43" fill="none" stroke="#835A37" stroke-width="4" stroke-linecap="round" transform="translate(-11 0)"/>'
        '<rect x="24" y="44" width="26" height="9" rx="4" fill="#C4CED1" stroke="#61757D" stroke-width="3.5" transform="translate(-11 0)"/>'
        '<rect x="27" y="53" width="20" height="6" rx="3" fill="#A5B4B8" stroke="#61757D" stroke-width="3" transform="translate(-11 0)"/>'
        '<path d="M19 20 Q21 10 31 7" fill="none" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round" opacity=".9" transform="translate(-11 0)"/>'
        "</g>"
    )


def vine_icon(cx: float, cy: float, size: float = 42) -> str:
    s = size / 100
    return (
        f'<g transform="translate({cx - 38} {cy - 38}) scale({s})">'
        '<path d="M10 66 C20 28 38 12 52 17 C68 22 78 38 88 26" fill="none" stroke="#4A9B42" stroke-width="10" stroke-linecap="round"/>'
        '<path d="M22 58 Q10 38 27 29 Q42 42 32 60 Z" fill="#77C666" stroke="#2D7D43" stroke-width="4"/>'
        '<path d="M51 31 Q56 10 78 12 Q75 33 51 31 Z" fill="#8BD576" stroke="#2D7D43" stroke-width="4"/>'
        '<circle cx="62" cy="62" r="11" fill="#6CBF5A" stroke="#2D7D43" stroke-width="4"/>'
        '<circle cx="62" cy="62" r="4" fill="#FFC247"/>'
        "</g>"
    )


def goal_chip(x: float, y: float, w: float, h: float, label: str, icon_svg: str) -> str:
    return (
        f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="22" fill="#FFF0D2" stroke="#E9D0A5" stroke-width="2"/>'
        + icon_svg
        + text(x + w - 16, y + h / 2 + 8, label, 21, 700, "#4D3A2D", "end")
    )


def build_ui_mockup_svg() -> str:
    W, H = 900, 1600
    active = ["watermelon", "banana", "pineapple", "starfruit", "lemon"]
    board, swap, group, group_fruit = generate_mockup_board(active, target="lemon")
    tip_copy = {
        "watermelon": ("交换金色描边的两格，4 消触发「西瓜爆破」", "3 × 3 范围爆破，范围内的障碍受 2 层伤害"),
        "banana": ("交换金色描边的两格，4 消触发「香蕉斜切」", "清除一条斜线，方向由连线判断；横向切“/”，纵向切“\\”"),
        "pineapple": ("交换金色描边的两格，4 消触发「菠萝直切」", "清除一整行或一整列，方向由连线判断"),
        "starfruit": ("交换金色描边的两格，4 消触发「杨桃星芒」", "两条对角线形成 X 形，8×8 棋盘最多清除 14 格"),
        "lemon": ("交换金色描边的两格，4 消触发「柠檬环切」", "清除 5 × 5 外圈，共 16 格；中心 3 × 3 不额外清除"),
    }
    tip_title, tip_line = tip_copy[group_fruit]
    # pick vines away from the swap pair and the would-be 4-group
    rnd = random.Random(8801)
    forbidden = set(group) | set(swap)
    candidates = [(0, 7), (7, 0), (1, 3), (6, 2), (2, 6), (5, 7), (0, 2), (7, 4)]
    rnd.shuffle(candidates)
    vine_cells = []
    for rc in candidates:
        if rc not in forbidden and len(vine_cells) < 4:
            vine_cells.append(rc)

    BOARD_X, BOARD_Y = 56.0, 266.0
    CELL, GAP = 88.0, 6.0
    STEP = CELL + GAP

    def cell_center(r: int, c: int) -> tuple[float, float]:
        return BOARD_X + c * STEP + CELL / 2, BOARD_Y + r * STEP + CELL / 2

    out: list[str] = []
    out.append(
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" '
        f'font-family="{FONT}">'
    )
    out.append(
        """
<defs>
  <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#FFE9B8"/>
    <stop offset="0.48" stop-color="#F8F0CD"/>
    <stop offset="1" stop-color="#FFF8E8"/>
  </linearGradient>
  <linearGradient id="wood" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#DDA56C"/>
    <stop offset="0.5" stop-color="#C98F5A"/>
    <stop offset="1" stop-color="#B77A48"/>
  </linearGradient>
  <linearGradient id="groove" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#FFEFD2"/>
    <stop offset="1" stop-color="#FFE4BC"/>
  </linearGradient>
  <linearGradient id="goldButton" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#FFD76A"/>
    <stop offset="1" stop-color="#F6B43E"/>
  </linearGradient>
  <filter id="shadow" x="-12%" y="-12%" width="124%" height="136%">
    <feDropShadow dx="0" dy="6" stdDeviation="7" flood-color="#654224" flood-opacity="0.2"/>
  </filter>
  <filter id="shadowSmall" x="-15%" y="-15%" width="130%" height="140%">
    <feDropShadow dx="0" dy="3" stdDeviation="4" flood-color="#654224" flood-opacity="0.18"/>
  </filter>
  <filter id="goldGlow" x="-30%" y="-30%" width="160%" height="160%">
    <feDropShadow dx="0" dy="0" stdDeviation="5" flood-color="#FFB532" flood-opacity="0.8"/>
  </filter>
  <radialGradient id="sunGlow" cx="50%" cy="50%" r="50%">
    <stop offset="0" stop-color="#FFE199" stop-opacity=".8"/>
    <stop offset="1" stop-color="#FFE199" stop-opacity="0"/>
  </radialGradient>
</defs>
<rect width="900" height="1600" fill="url(#sky)"/>
<circle cx="778" cy="84" r="230" fill="url(#sunGlow)"/>
<circle cx="774" cy="82" r="68" fill="#FFE6A2" opacity=".9"/>
<g opacity=".55" fill="#FFFFFF">
  <ellipse cx="148" cy="150" rx="82" ry="24"/><ellipse cx="201" cy="130" rx="56" ry="25"/><ellipse cx="91" cy="139" rx="47" ry="19"/>
  <ellipse cx="686" cy="186" rx="60" ry="16"/><ellipse cx="725" cy="173" rx="39" ry="17"/>
</g>
<path d="M0 270 Q110 186 250 238 T540 246 T900 220 L900 1600 L0 1600 Z" fill="#CBE7AD" opacity=".82"/>
<path d="M0 408 Q160 332 328 390 T620 392 T900 356 L900 1600 L0 1600 Z" fill="#B9DC9B" opacity=".66"/>
<g opacity=".68">
  <rect x="38" y="250" width="22" height="132" rx="9" fill="#A5754D"/>
  <circle cx="18" cy="214" r="52" fill="#92C97A"/><circle cx="57" cy="186" r="48" fill="#A4D589"/><circle cx="92" cy="232" r="44" fill="#86C070"/>
  <circle cx="30" cy="246" r="9" fill="#FFB14A"/><circle cx="81" cy="182" r="8" fill="#FFB14A"/><circle cx="108" cy="248" r="7" fill="#FF8C66"/>
  <rect x="844" y="292" width="22" height="132" rx="9" fill="#A5754D"/>
  <circle cx="878" cy="255" r="52" fill="#92C97A"/><circle cx="837" cy="235" r="44" fill="#A4D589"/><circle cx="885" cy="200" r="38" fill="#86C070"/>
  <circle cx="856" cy="274" r="8" fill="#FFB14A"/><circle cx="885" cy="215" r="7" fill="#FF8C66"/>
</g>
"""
    )

    # top title + pause
    out.append(
        '<g filter="url(#shadowSmall)">'
        '<rect x="204" y="22" width="492" height="58" rx="29" fill="#FFF9EC" stroke="#D8B482" stroke-width="3"/>'
        "</g>"
    )
    out.append(text(450, 61, "第 10 关 · 柠檬轮切", 28, 700, INK, "middle"))
    out.append(
        '<g filter="url(#shadowSmall)">'
        '<rect x="40" y="24" width="64" height="56" rx="20" fill="#FFF9EC" stroke="#D8B482" stroke-width="3"/>'
        '<rect x="58" y="40" width="9" height="24" rx="4.5" fill="#9B724E"/><rect x="77" y="40" width="9" height="24" rx="4.5" fill="#9B724E"/>'
        "</g>"
    )
    # tiny leaves on the title plaque
    out.append(
        '<g opacity=".85">'
        '<path d="M218 48 Q202 28 184 36 Q194 53 218 48 Z" fill="#84C46E"/>'
        '<path d="M682 54 Q697 34 716 42 Q705 59 682 54 Z" fill="#84C46E"/>'
        "</g>"
    )

    # HUD ---------------------------------------------------------------
    # moves card
    out.append(
        '<g filter="url(#shadowSmall)">'
        '<rect x="40" y="98" width="176" height="126" rx="28" fill="#FFF9EC" stroke="#DFC091" stroke-width="2.5"/>'
        "</g>"
    )
    out.append(text(128, 126, "剩余步数", 14.5, 500, "#91775E", "middle"))
    out.append(text(128, 198, "24", 54, 700, "#4A3328", "middle"))

    # goals card
    out.append(
        '<g filter="url(#shadowSmall)">'
        '<rect x="232" y="98" width="436" height="126" rx="28" fill="#FFF9EC" stroke="#DFC091" stroke-width="2.5"/>'
        "</g>"
    )
    out.append(text(254, 126, "过关目标", 14.5, 500, "#91775E"))
    lemon_icon = fruit("lemon", 250, 140, 58)
    out.append(goal_chip(248, 136, 198, 72, "柠檬 × 18", lemon_icon))
    # goal 2: use fruit + tiny vine icon
    out.append(
        '<rect x="460" y="136" width="194" height="72" rx="22" fill="#FFF0D2" stroke="#E9D0A5" stroke-width="2"/>'
    )
    out.append(vine_icon(492, 173, 52))
    out.append(text(644, 180, "藤蔓 × 14", 21, 700, "#4D3A2D", "end"))

    # score card
    out.append(
        '<g filter="url(#shadowSmall)">'
        '<rect x="684" y="98" width="176" height="126" rx="28" fill="#FFF9EC" stroke="#DFC091" stroke-width="2.5"/>'
        "</g>"
    )
    out.append(text(772, 126, "得分", 14.5, 500, "#91775E", "middle"))
    out.append(text(772, 163, "15,920", 26, 700, "#4A3328", "middle"))
    # star progress: 2.2 stars
    out.append('<rect x="710" y="184" width="124" height="12" rx="6" fill="#F0DDBC"/>')
    out.append('<rect x="710" y="184" width="88" height="12" rx="6" fill="#FFB53F"/>')
    for i, sx in enumerate((722, 772, 822)):
        filled = i < 2
        out.append(tiny_star(sx, 206, 13, "#FFB53F" if filled else "#EFD9B5", "#FFFFFF", 2))

    # board tray ---------------------------------------------------------
    out.append(
        '<g filter="url(#shadow)">'
        '<rect x="30" y="246" width="840" height="800" rx="42" fill="url(#wood)" stroke="#93623B" stroke-width="4.5"/>'
        "</g>"
    )
    # wood grain on the tray
    out.append(
        '<g fill="none" stroke="#A46F45" stroke-width="3" stroke-linecap="round" opacity=".42">'
        '<path d="M68 258 Q300 248 500 257 T836 254"/>'
        '<path d="M62 1034 Q250 1042 476 1032 T838 1036"/>'
        '<path d="M38 320 Q45 540 36 760 M862 340 Q856 560 865 780"/>'
        "</g>"
    )
    out.append(
        '<rect x="48" y="262" width="804" height="768" rx="30" fill="url(#groove)" stroke="#E1BE8F" stroke-width="3"/>'
    )
    # decorative corner leaves on tray
    for lx, ly, rot in ((52, 266, 0), (848, 266, 90), (52, 1024, -90), (848, 1024, 180)):
        out.append(
            f'<g transform="translate({lx} {ly}) rotate({rot})" opacity=".9">'
            '<path d="M0 0 Q26 2 40 22 Q18 26 0 12 Z" fill="#8BCB73"/>'
            '<path d="M0 0 Q22 -5 32 8 Q14 16 0 6 Z" fill="#A8DB94"/>'
            "</g>"
        )
    out.append(
        '<rect x="42" y="256" width="816" height="780" rx="34" fill="none" stroke="#F6D9AD" stroke-width="2" opacity=".55"/>'
    )

    # cells and fruit
    for r in range(8):
        for c in range(8):
            x = BOARD_X + c * STEP
            y = BOARD_Y + r * STEP
            fill = "#FFF4DC" if (r + c) % 2 == 0 else "#F6E1BB"
            out.append(
                f'<rect x="{x:.1f}" y="{y:.1f}" width="{CELL:.1f}" height="{CELL:.1f}" rx="19" fill="{fill}" '
                f'stroke="#E3C596" stroke-width="1.7"/>'
            )
            out.append(
                f'<rect x="{x + 7:.1f}" y="{y + 5:.1f}" width="{CELL - 14:.1f}" height="14" rx="7" fill="#FFFFFF" opacity=".22"/>'
            )
            out.append(fruit(board[r][c], x + 9, y + 10, 70))

    for i, (r, c) in enumerate(vine_cells):
        cx, cy = cell_center(r, c)
        out.append(vine_overlay(cx, cy, i))

    # soft darkening around two vine cells? no — keep readable.
    # highlight the swap pair
    for r, c in swap:
        x = BOARD_X + c * STEP
        y = BOARD_Y + r * STEP
        out.append(
            f'<rect x="{x - 4:.1f}" y="{y - 4:.1f}" width="{CELL + 8:.1f}" height="{CELL + 8:.1f}" rx="22" '
            f'fill="none" stroke="#FFB52F" stroke-width="7" filter="url(#goldGlow)"/>'
        )
        out.append(
            f'<rect x="{x - 4:.1f}" y="{y - 4:.1f}" width="{CELL + 8:.1f}" height="{CELL + 8:.1f}" rx="22" '
            f'fill="none" stroke="#FFFFFF" stroke-width="2.5"/>'
        )
    # mini badge above the highlighted pair
    avg_x = sum(cell_center(*rc)[0] for rc in swap) / 2
    avg_y = sum(cell_center(*rc)[1] for rc in swap) / 2
    out.append(
        f'<g filter="url(#shadowSmall)">'
        f'<path d="M{avg_x - 42:.1f} {avg_y - 62:.1f} L{avg_x + 42:.1f} {avg_y - 62:.1f} Q{avg_x + 50:.1f} {avg_y - 62:.1f} '
        f'{avg_x + 50:.1f} {avg_y - 54:.1f} L{avg_x + 50:.1f} {avg_y - 36:.1f} Q{avg_x + 50:.1f} {avg_y - 28:.1f} '
        f'{avg_x + 42:.1f} {avg_y - 28:.1f} L{avg_x + 12:.1f} {avg_y - 28:.1f} L{avg_x + 2:.1f} {avg_y - 14:.1f} '
        f'L{avg_x - 2:.1f} {avg_y - 28:.1f} L{avg_x - 42:.1f} {avg_y - 28:.1f} Q{avg_x - 50:.1f} {avg_y - 28:.1f} '
        f'{avg_x - 50:.1f} {avg_y - 36:.1f} L{avg_x - 50:.1f} {avg_y - 54:.1f} Q{avg_x - 50:.1f} {avg_y - 62:.1f} '
        f'{avg_x - 42:.1f} {avg_y - 62:.1f} Z" fill="#FFB53F" stroke="#FFFFFF" stroke-width="2.5"/>'
        f"</g>"
    )
    out.append(text(avg_x, avg_y - 38, "4消开启", 17, 700, "#FFFFFF", "middle"))

    # tip card -----------------------------------------------------------
    out.append(
        '<g filter="url(#shadowSmall)">'
        '<rect x="48" y="1060" width="804" height="126" rx="30" fill="#FFF9EC" stroke="#DFC091" stroke-width="2.5"/>'
        "</g>"
    )
    out.append(_pill(72, 1076, 72, 26, "小贴士", "#FFB347", "#FFFFFF", 13.5))
    out.append(text(72, 1132, tip_title, 22, 700, "#4B372B"))
    out.append(text(72, 1163, tip_line, 14.5, 400, "#8A725C"))
    out.append(fruit(group_fruit, 746, 1084, 74, rotation=-8))

    # prop bar -----------------------------------------------------------
    # scissor button
    out.append(
        '<g filter="url(#shadowSmall)">'
        '<rect x="48" y="1208" width="304" height="136" rx="30" fill="#FFF9EC" stroke="#DDBD8B" stroke-width="2.5"/>'
        "</g>"
    )
    out.append(small_scissors_icon(100, 1276, 76))
    out.append(text(158, 1272, "小果剪", 23, 700, "#4B372B"))
    out.append(text(158, 1302, "剩余 × 1", 15.5, 500, "#90765D"))
    out.append(_pill(158, 1314, 72, 22, "不耗步", "#FBE8C3", "#9B733E", 11.5))
    # hint button
    out.append(
        '<g filter="url(#shadowSmall)">'
        '<circle cx="450" cy="1276" r="52" fill="url(#goldButton)" stroke="#D19327" stroke-width="3.5"/>'
        "</g>"
    )
    out.append(light_bulb_icon(450, 1262, 0.85))
    out.append(text(450, 1311, "提示", 15, 700, "#6B4828", "middle"))
    # basket button
    out.append(
        '<g filter="url(#shadowSmall)">'
        '<rect x="548" y="1208" width="304" height="136" rx="30" fill="#FFF9EC" stroke="#DDBD8B" stroke-width="2.5"/>'
        "</g>"
    )
    out.append(small_basket_icon(600, 1276, 76))
    out.append(text(658, 1272, "摇果篮", 23, 700, "#4B372B"))
    out.append(text(658, 1302, "剩余 × 1", 15.5, 500, "#90765D"))
    out.append(_pill(658, 1314, 100, 22, "保底四消步", "#FBE8C3", "#9B733E", 11.5))

    # footer -------------------------------------------------------------
    out.append(text(450, 1404, "交换相邻水果  ·  连成 4 个触发水果专属果力", 17, 500, "#8C7258", "middle"))
    out.append(
        '<g opacity=".75">'
        '<path d="M300 1424 Q380 1432 450 1426 T600 1424" fill="none" stroke="#AFCC98" stroke-width="2" stroke-dasharray="2 8" stroke-linecap="round"/>'
        "</g>"
    )
    out.append(text(450, 1572, "《果力全开》关卡界面概念稿  ·  静态示意图，非可交互原型", 13.5, 400, "#9A846D", "middle"))
    out.append('<rect x="338" y="1542" width="224" height="7" rx="3.5" fill="#D9C3A1" opacity=".55"/>')
    out.append("</svg>")
    return "".join(out)


# ---------------------------------------------------------------------------
# export
# ---------------------------------------------------------------------------


def find_browser() -> Path | None:
    candidates = [
        Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe"),
        Path(r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe"),
        Path(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"),
        Path(r"C:\Program Files\Microsoft\Edge\Application\msedge.exe"),
    ]
    for p in candidates:
        if p.exists():
            return p
    for name in ("google-chrome", "chromium", "chromium-browser", "chrome", "msedge", "microsoft-edge"):
        found = shutil.which(name)
        if found:
            return Path(found)
    return None


def export_png(browser: Path, svg_path: Path, png_path: Path, width: int, height: int, scale: int = 1) -> bool:
    user_data = DOCS / ".chrome-profile"
    user_data.mkdir(parents=True, exist_ok=True)
    cmd = [
        str(browser),
        "--headless=new",
        "--disable-gpu",
        "--hide-scrollbars",
        "--no-first-run",
        "--no-default-browser-check",
        f"--user-data-dir={user_data}",
        f"--force-device-scale-factor={scale}",
        f"--window-size={width},{height}",
        f"--screenshot={png_path}",
        svg_path.resolve().as_uri(),
    ]
    result = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
    if result.returncode != 0:
        print(result.stdout[-2000:])
        print(result.stderr[-2000:], file=sys.stderr)
        return False
    if not png_path.exists():
        print("PNG was not created:", png_path, file=sys.stderr)
        return False
    print(f"exported {png_path.name}: {png_path.stat().st_size} bytes")
    return True


def main() -> int:
    DOCS.mkdir(parents=True, exist_ok=True)
    power_svg = DOCS / "fruit-power-map.svg"
    mockup_svg = DOCS / "ui-mockup.svg"
    roadmap_svg = DOCS / "long-game-and-score-fx.svg"
    difficulty_svg = DOCS / "difficulty-cadence-and-puzzles.svg"
    power_svg.write_text(build_power_map_svg(), encoding="utf-8")
    mockup_svg.write_text(build_ui_mockup_svg(), encoding="utf-8")
    roadmap_svg.write_text(build_long_game_svg(), encoding="utf-8")
    difficulty_svg.write_text(build_difficulty_cadence_svg(), encoding="utf-8")
    print("wrote", power_svg.name, ",", mockup_svg.name, ",", roadmap_svg.name, "and", difficulty_svg.name)

    browser = find_browser()
    if browser is None:
        print("No Chrome/Edge found; skipped PNG export.", file=sys.stderr)
        return 0

    ok = True
    ok &= export_png(browser, power_svg, DOCS / "fruit-power-map.png", 1300, 1020, 1)
    ok &= export_png(browser, mockup_svg, DOCS / "ui-mockup.png", 900, 1600, 2)
    ok &= export_png(browser, roadmap_svg, DOCS / "long-game-and-score-fx.png", 1400, 960, 1)
    ok &= export_png(browser, difficulty_svg, DOCS / "difficulty-cadence-and-puzzles.png", 1600, 1344, 1)
    # The Chrome profile is disposable; keep the docs folder clean.
    shutil.rmtree(DOCS / ".chrome-profile", ignore_errors=True)
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
