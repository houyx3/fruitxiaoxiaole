#!/usr/bin/env python3
"""Generate glossy UI icons, 9-slice skins, logo banner and illustrated orchard backgrounds.

All art is original vector SVG rendered through local Chrome with transparent alpha.
"""
from __future__ import annotations

import math
import shutil
import subprocess
import sys
from pathlib import Path

GAME_DIR = Path(__file__).resolve().parents[1]
ROOT = GAME_DIR.parent
sys.path.insert(0, str(ROOT / "docs" / "src"))
sys.path.insert(0, str(GAME_DIR / "tools"))
import generate_design_assets as gda  # noqa: E402
import generate_assets as ga  # noqa: E402

UI_OUT = GAME_DIR / "assets" / "resources" / "ui"
FRUIT_OUT = GAME_DIR / "assets" / "resources" / "textures" / "fruits"
BG_OUT = GAME_DIR / "assets" / "resources" / "ui"
TMP = GAME_DIR / "tools" / ".ui_art_tmp"


def render_wh(chrome: Path, svg: str, out_png: Path, w: int, h: int, stem: str) -> None:
    TMP.mkdir(parents=True, exist_ok=True)
    html_path = TMP / f"{stem}.html"
    html_path.write_text(
        '<!doctype html><html><head><meta charset="utf-8">'
        '<style>html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:transparent;}svg{display:block;}</style>'
        f'</head><body>{svg}</body></html>',
        encoding="utf-8",
    )
    prof = TMP / f"p_{stem}"
    cmd = [
        str(chrome), "--headless=new", "--disable-gpu", "--hide-scrollbars",
        "--no-first-run", "--no-default-browser-check", "--default-background-color=00000000",
        f"--user-data-dir={prof}", f"--window-size={w},{h}", f"--screenshot={out_png}",
        html_path.resolve().as_uri(),
    ]
    subprocess.run(cmd, capture_output=True, timeout=90, check=True)
    shutil.rmtree(prof, ignore_errors=True)


DEFS_COMMON = """
<defs>
  <filter id="ds" x="-30%" y="-30%" width="160%" height="170%">
    <feDropShadow dx="0" dy="3.2" stdDeviation="2.8" flood-color="#4A2A12" flood-opacity="0.32"/>
  </filter>
  <filter id="dsSoft" x="-30%" y="-30%" width="160%" height="170%">
    <feDropShadow dx="0" dy="2" stdDeviation="2.2" flood-color="#5A3416" flood-opacity="0.22"/>
  </filter>
  <radialGradient id="gStarGold" cx="38%" cy="30%" r="72%">
    <stop offset="0" stop-color="#FFF9A8"/>
    <stop offset="0.42" stop-color="#FFD63B"/>
    <stop offset="0.8" stop-color="#F5A016"/>
    <stop offset="1" stop-color="#E0860C"/>
  </radialGradient>
  <radialGradient id="gStarEmpty" cx="40%" cy="32%" r="70%">
    <stop offset="0" stop-color="#F5EEDF"/>
    <stop offset="0.65" stop-color="#E5D8BE"/>
    <stop offset="1" stop-color="#CEBEA0"/>
  </radialGradient>
  <linearGradient id="gGoldRim" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#FFF29B"/><stop offset="0.5" stop-color="#F4B026"/><stop offset="1" stop-color="#B96B12"/>
  </linearGradient>
  <linearGradient id="gLockBody" x1="0" y1="0" x2="0.2" y2="1">
    <stop offset="0" stop-color="#FFF08C"/><stop offset="0.35" stop-color="#FFD042"/><stop offset="1" stop-color="#E39217"/>
  </linearGradient>
  <linearGradient id="gMetal" x1="0" y1="0" x2="1" y2="0.2">
    <stop offset="0" stop-color="#F7FCFF"/><stop offset="0.45" stop-color="#C9DCE8"/><stop offset="1" stop-color="#8FA8BA"/>
  </linearGradient>
  <radialGradient id="gBtnGold" cx="35%" cy="25%" r="80%">
    <stop offset="0" stop-color="#FFE987"/><stop offset="0.55" stop-color="#FFC23D"/><stop offset="1" stop-color="#EC8D1A"/>
  </radialGradient>
  <radialGradient id="gBtnGreen" cx="35%" cy="25%" r="80%">
    <stop offset="0" stop-color="#C4F598"/><stop offset="0.55" stop-color="#7FD358"/><stop offset="1" stop-color="#4AA338"/>
  </radialGradient>
  <radialGradient id="gBtnBlue" cx="35%" cy="25%" r="80%">
    <stop offset="0" stop-color="#BFF4FF"/><stop offset="0.55" stop-color="#63C8E4"/><stop offset="1" stop-color="#3199BE"/>
  </radialGradient>
  <radialGradient id="gBtnRed" cx="35%" cy="25%" r="80%">
    <stop offset="0" stop-color="#FFB4A6"/><stop offset="0.55" stop-color="#FB6F68"/><stop offset="1" stop-color="#D94248"/>
  </radialGradient>
  <radialGradient id="gBtnCream" cx="35%" cy="25%" r="80%">
    <stop offset="0" stop-color="#FFFFFF"/><stop offset="0.6" stop-color="#FFF1D5"/><stop offset="1" stop-color="#EDD0A2"/>
  </radialGradient>
  <radialGradient id="gBtnPurple" cx="35%" cy="25%" r="80%">
    <stop offset="0" stop-color="#E6D1FF"/><stop offset="0.55" stop-color="#A77BE6"/><stop offset="1" stop-color="#7C52C4"/>
  </radialGradient>
  <radialGradient id="gGem" cx="35%" cy="25%" r="80%">
    <stop offset="0" stop-color="#E0FBFF"/><stop offset="0.4" stop-color="#6FE3FF"/><stop offset="1" stop-color="#2287D6"/>
  </radialGradient>
  <linearGradient id="gCrown" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#FFF29C"/><stop offset="0.55" stop-color="#FFC838"/><stop offset="1" stop-color="#E08C12"/>
  </linearGradient>
  <linearGradient id="gWood" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#E0A56A"/><stop offset="0.45" stop-color="#C98B50"/><stop offset="1" stop-color="#A86D39"/>
  </linearGradient>
</defs>
"""


def star_pts(cx, cy, ro, ri):
    pts = []
    for i in range(10):
        r = ro if i % 2 == 0 else ri
        a = math.radians(-90 + i * 36)
        pts.append(f"{cx + r * math.cos(a):.2f},{cy + r * math.sin(a):.2f}")
    return " ".join(pts)


def icon_star_gold() -> str:
    return f"""{DEFS_COMMON}<g filter="url(#ds)">
      <polygon points="{star_pts(50,53,44,20.5)}" fill="url(#gGoldRim)" stroke="#9E560C" stroke-width="4" stroke-linejoin="round"/>
      <polygon points="{star_pts(50,52,37.5,17)}" fill="url(#gStarGold)" stroke="#FFE680" stroke-width="1.8" stroke-linejoin="round"/>
      <polygon points="{star_pts(50,52,29,13)}" fill="#FFF59B" opacity=".22"/>
      <path d="M31 35 Q37 25 48 23" fill="none" stroke="#FFFFFF" stroke-width="5.5" stroke-linecap="round" opacity=".9"/>
      <circle cx="28" cy="45" r="2.8" fill="#FFFFFF" opacity=".85"/>
      <ellipse cx="36" cy="32" rx="5" ry="3" fill="#FFFFFF" opacity=".6" transform="rotate(-30 36 32)"/>
    </g>"""


def icon_star_empty() -> str:
    return f"""{DEFS_COMMON}<g filter="url(#dsSoft)">
      <polygon points="{star_pts(50,53,44,20.5)}" fill="#C3B08E" stroke="#A9906A" stroke-width="3.5" stroke-linejoin="round"/>
      <polygon points="{star_pts(50,52,38,17.5)}" fill="url(#gStarEmpty)" stroke="#F4EBDA" stroke-width="1.6" stroke-linejoin="round"/>
      <path d="M32 36 Q38 27 47 25" fill="none" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round" opacity=".5"/>
    </g>"""


def icon_lock() -> str:
    return f"""{DEFS_COMMON}<g filter="url(#ds)">
      <path d="M31 46 V32 C31 15 69 15 69 32 V46" fill="none" stroke="#5A6E7E" stroke-width="14" stroke-linecap="round"/>
      <path d="M31 46 V32 C31 15 69 15 69 32 V46" fill="none" stroke="url(#gMetal)" stroke-width="9.5" stroke-linecap="round"/>
      <rect x="19" y="42" width="62" height="46" rx="13" fill="url(#gLockBody)" stroke="#9E5C10" stroke-width="4"/>
      <rect x="23" y="46" width="54" height="16" rx="8" fill="#FFF6B5" opacity=".4"/>
      <circle cx="50" cy="63" r="7" fill="#6B3D10"/>
      <path d="M46.5 66 L45 78 H55 L53.5 66 Z" fill="#6B3D10"/>
      <ellipse cx="31" cy="52" rx="5" ry="3" fill="#FFFFFF" opacity=".6" transform="rotate(-20 31 52)"/>
    </g>"""


def round_btn(grad_id: str, rim_color: str, inner_svg: str) -> str:
    return f"""{DEFS_COMMON}<g filter="url(#ds)">
      <circle cx="50" cy="53" r="46" fill="{rim_color}" stroke="#5D3A1E" stroke-width="3.5"/>
      <circle cx="50" cy="50" r="43.5" fill="url(#{grad_id})" stroke="#FFFFFF" stroke-opacity=".45" stroke-width="2"/>
      <ellipse cx="50" cy="27" rx="30" ry="14" fill="#FFFFFF" opacity=".28"/>
      <g>{inner_svg}</g>
    </g>"""


def inner_pause() -> str:
    return '<rect x="34" y="29" width="12" height="42" rx="5" fill="#FFFFFF" stroke="#7A4D24" stroke-width="2.5"/><rect x="54" y="29" width="12" height="42" rx="5" fill="#FFFFFF" stroke="#7A4D24" stroke-width="2.5"/>'


def inner_bulb() -> str:
    return (
        '<g stroke="#8A5814" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round">'
        '<path d="M37 60 C37 52 29 48 29 37 C29 24 38 17 50 17 C62 17 71 24 71 37 C71 48 63 52 63 60 Z" fill="#FFF7B2"/>'
        '<rect x="39" y="60" width="22" height="8" rx="3" fill="#D7E3E8"/>'
        '<rect x="41" y="68" width="18" height="7" rx="3" fill="#B7C9D1"/>'
        '<path d="M44 45 L47 53 L53 53 L56 45" fill="none" stroke="#E39B1B" stroke-width="3"/>'
        '<path d="M50 6 V11 M20 20 L25 25 M80 20 L75 25 M15 40 H22 M78 40 H85" stroke="#FFF6B5" stroke-width="4"/>'
        '</g>'
    )


def inner_sound(on: bool) -> str:
    slash = '<path d="M64 35 L82 59 M82 35 L64 59" stroke="#FF5B5B" stroke-width="8" stroke-linecap="round"/>' if not on else (
        '<path d="M66 38 Q75 47 66 56 M73 30 Q87 47 73 64" fill="none" stroke="#FFFFFF" stroke-width="6" stroke-linecap="round"/>'
    )
    return (
        '<path d="M24 39 H36 L51 26 Q55 24 55 30 V68 Q55 74 51 72 L36 60 H24 Q20 60 20 55 V44 Q20 39 24 39 Z" '
        'fill="#FFFFFF" stroke="#2D5B32" stroke-width="3" stroke-linejoin="round"/>' + slash
    )


def inner_home() -> str:
    return (
        '<path d="M18 50 L50 23 L82 50" fill="none" stroke="#234F68" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/>'
        '<path d="M18 50 L50 23 L82 50" fill="none" stroke="#FFFFFF" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"/>'
        '<rect x="29" y="47" width="42" height="31" rx="5" fill="#FFFFFF" stroke="#234F68" stroke-width="3"/>'
        '<rect x="44" y="57" width="12" height="21" rx="3" fill="#63C8E4"/>'
    )


def inner_close() -> str:
    return '<path d="M32 32 L68 68 M68 32 L32 68" stroke="#7A1E25" stroke-width="16" stroke-linecap="round"/><path d="M32 32 L68 68 M68 32 L32 68" stroke="#FFFFFF" stroke-width="10" stroke-linecap="round"/>'


def inner_help() -> str:
    return (
        '<path d="M36 35 C36 21 64 20 64 34 C64 45 50 46 50 56" fill="none" stroke="#4B2C78" stroke-width="14" stroke-linecap="round"/>'
        '<path d="M36 35 C36 21 64 20 64 34 C64 45 50 46 50 56" fill="none" stroke="#FFFFFF" stroke-width="8" stroke-linecap="round"/>'
        '<circle cx="50" cy="70" r="6.5" fill="#FFFFFF" stroke="#4B2C78" stroke-width="2.5"/>'
    )


def inner_gear() -> str:
    parts = ['<g fill="#DCE8EE" stroke="#4E6470" stroke-width="3">']
    for i in range(8):
        a = i * 45
        parts.append(f'<rect x="44" y="14" width="12" height="22" rx="4" transform="rotate({a} 50 50)"/>')
    parts.append('<circle cx="50" cy="50" r="23"/></g><circle cx="50" cy="50" r="11" fill="#6E8794"/>')
    return "".join(parts)


def trophy_icon() -> str:
    return f"""{DEFS_COMMON}<g filter="url(#ds)">
      <path d="M28 26 H14 Q12 48 31 52 M72 26 H86 Q88 48 69 52" fill="none" stroke="#C98216" stroke-width="9" stroke-linecap="round"/>
      <path d="M28 26 H14 Q12 48 31 52 M72 26 H86 Q88 48 69 52" fill="none" stroke="#FFD24A" stroke-width="5" stroke-linecap="round"/>
      <path d="M26 20 H74 V44 C74 62 62 68 50 68 C38 68 26 62 26 44 Z" fill="url(#gCrown)" stroke="#9E5D10" stroke-width="3.5"/>
      <rect x="45" y="65" width="10" height="14" fill="#D98B16"/>
      <rect x="32" y="76" width="36" height="12" rx="5" fill="url(#gCrown)" stroke="#9E5D10" stroke-width="3"/>
      <polygon points="{star_pts(50, 41, 13, 6)}" fill="#FFF7B8"/>
      <ellipse cx="37" cy="31" rx="5" ry="9" fill="#FFFFFF" opacity=".45" transform="rotate(14 37 31)"/>
    </g>"""


def gift_icon() -> str:
    return f"""{DEFS_COMMON}<g filter="url(#ds)">
      <rect x="20" y="42" width="60" height="46" rx="9" fill="#FF5E6E" stroke="#A62639" stroke-width="3.5"/>
      <rect x="20" y="42" width="60" height="14" fill="#E8465A"/>
      <rect x="14" y="30" width="72" height="16" rx="6" fill="#FF7484" stroke="#A62639" stroke-width="3.5"/>
      <rect x="44" y="30" width="12" height="58" fill="url(#gCrown)"/>
      <path d="M50 30 C32 30 28 14 40 14 C48 14 50 24 50 30 C50 24 52 14 60 14 C72 14 68 30 50 30 Z" fill="#FFD84D" stroke="#B87A12" stroke-width="3"/>
      <ellipse cx="29" cy="35" rx="8" ry="2.5" fill="#FFFFFF" opacity=".4"/>
    </g>"""


def crown_icon() -> str:
    return f"""{DEFS_COMMON}<g filter="url(#ds)">
      <path d="M16 68 L12 30 L33 46 L50 20 L67 46 L88 30 L84 68 Z" fill="url(#gCrown)" stroke="#A36110" stroke-width="3.5" stroke-linejoin="round"/>
      <rect x="16" y="68" width="68" height="13" rx="5" fill="#E89C1B" stroke="#A36110" stroke-width="3"/>
      <circle cx="12" cy="28" r="6" fill="#FFE87A" stroke="#A36110" stroke-width="2.5"/>
      <circle cx="50" cy="18" r="6.5" fill="#FFE87A" stroke="#A36110" stroke-width="2.5"/>
      <circle cx="88" cy="28" r="6" fill="#FFE87A" stroke="#A36110" stroke-width="2.5"/>
      <circle cx="34" cy="56" r="5" fill="#FF5B6E"/><circle cx="50" cy="54" r="5.5" fill="#5BC8FF"/><circle cx="66" cy="56" r="5" fill="#6CD65A"/>
    </g>"""


def gem_icon() -> str:
    return f"""{DEFS_COMMON}<g filter="url(#ds)">
      <polygon points="30,18 70,18 90,40 50,86 10,40" fill="url(#gGem)" stroke="#1B68A8" stroke-width="3.5" stroke-linejoin="round"/>
      <polygon points="30,18 40,40 10,40" fill="#A8F0FF" opacity=".55"/>
      <polygon points="30,18 50,18 40,40" fill="#E8FDFF" opacity=".7"/>
      <polygon points="50,18 60,40 40,40" fill="#C4F6FF" opacity=".7"/>
      <polygon points="40,40 60,40 50,86" fill="#7FE4FF" opacity=".45"/>
      <path d="M20 34 L32 23 H56" fill="none" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round" opacity=".8"/>
    </g>"""


def check_icon() -> str:
    return f"""{DEFS_COMMON}<g filter="url(#ds)">
      <circle cx="50" cy="50" r="40" fill="url(#gBtnGreen)" stroke="#3D8B31" stroke-width="4"/>
      <path d="M30 51 L45 66 L71 36" fill="none" stroke="#2D6E24" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M30 51 L45 66 L71 36" fill="none" stroke="#FFFFFF" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
    </g>"""


def scissors_icon() -> str:
    return f"""{DEFS_COMMON}<g filter="url(#ds)">
      <circle cx="27" cy="75" r="14" fill="#FFE8B5" stroke="#8A5328" stroke-width="5"/>
      <circle cx="73" cy="75" r="14" fill="#FFE8B5" stroke="#8A5328" stroke-width="5"/>
      <circle cx="27" cy="75" r="6.5" fill="#FF8A4C"/><circle cx="73" cy="75" r="6.5" fill="#FF8A4C"/>
      <path d="M33 62 L74 15 Q83 8 88 17 Q84 26 76 32 L39 68 Z" fill="url(#gMetal)" stroke="#4E6470" stroke-width="3.5" stroke-linejoin="round"/>
      <path d="M67 62 L26 15 Q17 8 12 17 Q16 26 24 32 L61 68 Z" fill="#F5FAFC" stroke="#4E6470" stroke-width="3.5" stroke-linejoin="round"/>
      <circle cx="50" cy="53" r="5.5" fill="#FFB53F" stroke="#7A4A1E" stroke-width="2.5"/>
    </g>"""


def basket_icon() -> str:
    return f"""{DEFS_COMMON}<g filter="url(#ds)">
      <path d="M22 42 Q22 10 50 10 Q78 10 78 42" fill="none" stroke="#9A5F30" stroke-width="9" stroke-linecap="round"/>
      <g transform="translate(14 26) scale(0.34)">{gda.FRUIT_ICONS['watermelon']}</g>
      <g transform="translate(34 18) scale(0.38)">{gda.FRUIT_ICONS['banana']}</g>
      <g transform="translate(54 27) scale(0.34)">{gda.FRUIT_ICONS['starfruit']}</g>
      <path d="M12 44 H88 L82 84 Q80 90 72 90 H28 Q20 90 18 84 Z" fill="url(#gWood)" stroke="#7D4C26" stroke-width="3.5" stroke-linejoin="round"/>
      <path d="M20 54 L24 82 M34 54 L36 85 M50 54 V86 M66 54 L64 85 M80 54 L76 82" stroke="#8A542C" stroke-width="3.5" stroke-linecap="round" opacity=".65"/>
      <path d="M16 58 Q50 66 84 58 M18 72 Q50 80 82 72" fill="none" stroke="#F0BE82" stroke-width="3.5" stroke-linecap="round" opacity=".8"/>
      <rect x="10" y="40" width="80" height="10" rx="5" fill="#E3AD6E" stroke="#7D4C26" stroke-width="3"/>
    </g>"""


def juice_icon() -> str:
    return f"""{DEFS_COMMON}<g filter="url(#ds)">
      <path d="M56 36 L72 10 H84" fill="none" stroke="#FF5B6E" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M56 36 L72 10" fill="none" stroke="#FFFFFF" stroke-width="3" stroke-dasharray="4 5"/>
      <path d="M28 32 H76 L70 88 Q69 93 63 93 H41 Q35 93 34 88 Z" fill="#FFD84D" stroke="#A87A1A" stroke-width="3.5"/>
      <path d="M31 42 H73 L68 85 Q67 89 63 89 H41 Q37 89 36 85 Z" fill="#FFA92B"/>
      <ellipse cx="52" cy="42" rx="20" ry="5" fill="#FFD84D"/>
      <circle cx="73" cy="31" r="15" fill="#FF9A2E" stroke="#B86414" stroke-width="3"/>
      <circle cx="73" cy="31" r="10" fill="#FFD84D"/>
      <path d="M73 21 V41 M63 31 H83 M66 24 L80 38 M80 24 L66 38" stroke="#FF9A2E" stroke-width="2"/>
      <path d="M38 44 L40 80" stroke="#FFF6B8" stroke-width="4" stroke-linecap="round" opacity=".75"/>
    </g>"""


# ---------------------------------------------------------------------------
# 9-slice skins & logo banner
# ---------------------------------------------------------------------------

def button_skin(top: str, mid: str, bot: str, border: str, gloss: str) -> str:
    return f"""
<defs>
  <linearGradient id="bs" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="{top}"/><stop offset="0.48" stop-color="{mid}"/><stop offset="1" stop-color="{bot}"/>
  </linearGradient>
  <filter id="sh" x="-15%" y="-15%" width="130%" height="140%">
    <feDropShadow dx="0" dy="2.2" stdDeviation="1.8" flood-color="#3E220C" flood-opacity=".22"/>
  </filter>
</defs>
<g filter="url(#sh)">
  <rect x="5" y="6" width="90" height="87" rx="20" fill="{bot}" stroke="{border}" stroke-width="2.6"/>
  <rect x="5" y="5" width="90" height="84" rx="20" fill="url(#bs)" stroke="{border}" stroke-width="2.2"/>
  <path d="M22 11 H78 Q86 11 87 19 V25 Q50 19 13 25 V19 Q14 11 22 11 Z" fill="{gloss}" opacity=".5"/>
</g>
"""


def panel_skin(fill_top: str, fill_bot: str, border: str, inner: str) -> str:
    return f"""
<defs>
  <linearGradient id="ps" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="{fill_top}"/><stop offset="1" stop-color="{fill_bot}"/>
  </linearGradient>
  <filter id="shp" x="-15%" y="-15%" width="130%" height="140%">
    <feDropShadow dx="0" dy="2.5" stdDeviation="2.2" flood-color="#3E220C" flood-opacity=".2"/>
  </filter>
</defs>
<g filter="url(#shp)">
  <rect x="5" y="5" width="90" height="88" rx="18" fill="url(#ps)" stroke="{border}" stroke-width="2.6"/>
  <rect x="9" y="9" width="82" height="80" rx="14" fill="none" stroke="{inner}" stroke-width="2"/>
</g>
"""


def logo_banner_svg() -> str:
    # Wide viewBox 0 0 240 80, rendered 960x320.
    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="960" height="320" viewBox="0 0 240 80">
      {DEFS_COMMON}
      <defs>
        <linearGradient id="woodG" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#B86932"/><stop offset="0.5" stop-color="#944B1D"/><stop offset="1" stop-color="#6E3412"/>
        </linearGradient>
        <linearGradient id="rimG" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#FFF099"/><stop offset="0.5" stop-color="#F7B42B"/><stop offset="1" stop-color="#D78614"/>
        </linearGradient>
      </defs>
      <!-- Ribbon tails -->
      <path d="M24 46 L4 36 L12 54 L4 72 L32 64 Z" fill="#D9682E" stroke="#7E3512" stroke-width="3" stroke-linejoin="round"/>
      <path d="M216 46 L236 36 L228 54 L236 72 L208 64 Z" fill="#D9682E" stroke="#7E3512" stroke-width="3" stroke-linejoin="round"/>
      <!-- Main carved wooden plaque -->
      <g filter="url(#ds)">
        <rect x="18" y="10" width="204" height="58" rx="24" fill="url(#rimG)" stroke="#8C460D" stroke-width="3"/>
        <rect x="23" y="15" width="194" height="48" rx="20" fill="url(#woodG)" stroke="#5C280B" stroke-width="2.5"/>
        <ellipse cx="120" cy="34" rx="82" ry="12" fill="#E6A86B" opacity=".16"/>
        <path d="M42 58 Q120 64 198 58" fill="none" stroke="#5C280B" stroke-width="1.5" opacity=".4"/>
      </g>
      <!-- Leaves & decorations -->
      <path d="M24 24 Q8 10 14 2 Q30 4 34 20 Z" fill="#8CD46E" stroke="#3F8B33" stroke-width="2.2"/>
      <path d="M28 22 Q34 4 46 5 Q44 20 32 26 Z" fill="#6CBF5A" stroke="#3F8B33" stroke-width="2.2"/>
      <path d="M216 24 Q232 10 226 2 Q210 4 206 20 Z" fill="#8CD46E" stroke="#3F8B33" stroke-width="2.2"/>
      <path d="M212 22 Q206 4 194 5 Q196 20 208 26 Z" fill="#6CBF5A" stroke="#3F8B33" stroke-width="2.2"/>
      <polygon points="{star_pts(28, 36, 11, 5)}" fill="#FFD84D" stroke="#8C460D" stroke-width="2"/>
      <polygon points="{star_pts(212, 36, 11, 5)}" fill="#FFD84D" stroke="#8C460D" stroke-width="2"/>
    </svg>"""


# ---------------------------------------------------------------------------
# Glossy fruit upgrade (volume gradients + soft shadow + sheen)
# ---------------------------------------------------------------------------

FRUIT_GRAD_DEFS = """
<defs>
  <filter id="frShadow" x="-20%" y="-20%" width="140%" height="145%">
    <feDropShadow dx="0" dy="3.5" stdDeviation="3" flood-color="#4A2712" flood-opacity="0.24"/>
  </filter>
  <radialGradient id="wmRind" cx="35%" cy="28%" r="78%">
    <stop offset="0" stop-color="#7BE589"/><stop offset="0.55" stop-color="#3FB95C"/><stop offset="1" stop-color="#258A42"/>
  </radialGradient>
  <radialGradient id="wmFlesh" cx="40%" cy="35%" r="75%">
    <stop offset="0" stop-color="#FF8594"/><stop offset="0.55" stop-color="#FF566B"/><stop offset="1" stop-color="#E63650"/>
  </radialGradient>
  <linearGradient id="banG" x1="0.15" y1="0.05" x2="0.85" y2="0.95">
    <stop offset="0" stop-color="#FFF08A"/><stop offset="0.5" stop-color="#FFD84D"/><stop offset="1" stop-color="#F0B022"/>
  </linearGradient>
  <radialGradient id="pineG" cx="38%" cy="30%" r="80%">
    <stop offset="0" stop-color="#FFE081"/><stop offset="0.55" stop-color="#FFC247"/><stop offset="1" stop-color="#EB9A24"/>
  </radialGradient>
  <radialGradient id="starG" cx="38%" cy="32%" r="78%">
    <stop offset="0" stop-color="#E5F78A"/><stop offset="0.55" stop-color="#BCD950"/><stop offset="1" stop-color="#94BA2C"/>
  </radialGradient>
  <radialGradient id="lemG" cx="36%" cy="28%" r="78%">
    <stop offset="0" stop-color="#FFF68A"/><stop offset="0.55" stop-color="#FFE347"/><stop offset="1" stop-color="#F2C81E"/>
  </radialGradient>
  <radialGradient id="ch1G" cx="35%" cy="28%" r="78%">
    <stop offset="0" stop-color="#FF7789"/><stop offset="0.5" stop-color="#E43E58"/><stop offset="1" stop-color="#B8243D"/>
  </radialGradient>
  <radialGradient id="ch2G" cx="35%" cy="28%" r="78%">
    <stop offset="0" stop-color="#FF8D9E"/><stop offset="0.5" stop-color="#EA4E66"/><stop offset="1" stop-color="#C62B46"/>
  </radialGradient>
</defs>
"""


def upgrade_fruit_svg(key: str, inner: str) -> str:
    body = inner
    if key == "watermelon":
        body = body.replace('fill="#3FAE5A"', 'fill="url(#wmRind)"').replace('fill="#FF5B6E"', 'fill="url(#wmFlesh)"')
        sheen = '<ellipse cx="33" cy="40" rx="9" ry="4.5" fill="#FFFFFF" opacity=".32" transform="rotate(-35 33 40)"/>'
    elif key == "banana":
        body = body.replace('fill="#FFD84D"', 'fill="url(#banG)"')
        sheen = '<path d="M21 42 C18 52 22 62 28 67" fill="none" stroke="#FFFFFF" stroke-width="3.5" stroke-linecap="round" opacity=".45"/>'
    elif key == "pineapple":
        body = body.replace('fill="#FFC247"', 'fill="url(#pineG)"')
        sheen = '<ellipse cx="35" cy="47" rx="6" ry="3.2" fill="#FFFFFF" opacity=".35" transform="rotate(-30 35 47)"/>'
    elif key == "starfruit":
        body = body.replace('fill="#B9D94E"', 'fill="url(#starG)"')
        sheen = '<ellipse cx="37" cy="37" rx="7" ry="3.5" fill="#FFFFFF" opacity=".32" transform="rotate(-30 37 37)"/>'
    elif key == "lemon":
        body = body.replace('fill="#FFE347"', 'fill="url(#lemG)"')
        sheen = '<ellipse cx="34" cy="44" rx="8" ry="4" fill="#FFFFFF" opacity=".35" transform="rotate(-30 34 44)"/>'
    elif key == "cherry":
        body = body.replace('fill="#D9364F"', 'fill="url(#ch1G)"').replace('fill="#E0475F"', 'fill="url(#ch2G)"')
        sheen = ""
    else:
        sheen = ""
    # Keep subtle drop shadow only on outer wrapper (shadow already inside fruit ellipse too, looks rich)
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="-3 -3 106 106">'
        f'{FRUIT_GRAD_DEFS}<g filter="url(#frShadow)">{body}</g>{sheen}</svg>'
    )


# ---------------------------------------------------------------------------
# Painted orchard background SVG (1080 x 1920) with depth blur & sunbeams
# ---------------------------------------------------------------------------

def tree_cluster(x: float, y: float, s: float, c1: str, c2: str, fruit: str) -> str:
    parts = [f'<g transform="translate({x} {y}) scale({s})">']
    parts.append(f'<rect x="-22" y="40" width="44" height="180" rx="18" fill="#8F5B35"/>')
    parts.append(f'<rect x="-12" y="50" width="12" height="160" rx="6" fill="#B07848" opacity=".7"/>')
    parts.append(f'<circle cx="-95" cy="20" r="115" fill="{c2}"/>')
    parts.append(f'<circle cx="95" cy="20" r="115" fill="{c2}"/>')
    parts.append(f'<circle cx="0" cy="-60" r="135" fill="{c1}"/>')
    parts.append(f'<circle cx="-30" cy="-90" r="80" fill="#C9EFA8" opacity=".32"/>')
    parts.append(f'<ellipse cx="0" cy="72" rx="155" ry="46" fill="#4F963E" opacity=".22"/>')
    for fx, fy in [(-85, 10), (70, 25), (-20, -40), (40, -95), (-60, -85), (100, -45), (0, 45)]:
        parts.append(f'<circle cx="{fx}" cy="{fy}" r="18" fill="{fruit}" stroke="#FFFFFF" stroke-opacity=".35" stroke-width="2"/>')
        parts.append(f'<ellipse cx="{fx - 5}" cy="{fy - 6}" rx="6" ry="3.5" fill="#FFFFFF" opacity=".45" transform="rotate(-30 {fx-5} {fy-6})"/>')
    parts.append("</g>")
    return "".join(parts)


def orchard_bg_svg(game_mode: bool = False) -> str:
    blur_far = "9"
    blur_mid = "3.5" if game_mode else "1.8"
    out = [
        '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920">',
        """
<defs>
  <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#6ECDF2"/><stop offset="0.3" stop-color="#B3E8FA"/><stop offset="0.56" stop-color="#FFF1C8"/><stop offset="1" stop-color="#FFE6AE"/>
  </linearGradient>
  <radialGradient id="sunHalo" cx="50%" cy="50%" r="50%">
    <stop offset="0" stop-color="#FFF8CF" stop-opacity=".95"/><stop offset="0.35" stop-color="#FFE999" stop-opacity=".5"/><stop offset="1" stop-color="#FFE999" stop-opacity="0"/>
  </radialGradient>
  <linearGradient id="hillFar" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#B5E2AE"/><stop offset="1" stop-color="#8BCA88"/>
  </linearGradient>
  <linearGradient id="hillMid" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#98D888"/><stop offset="1" stop-color="#72BE65"/>
  </linearGradient>
  <linearGradient id="grass" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#8FD46E"/><stop offset="0.45" stop-color="#7BC45D"/><stop offset="1" stop-color="#64AD49"/>
  </linearGradient>
  <linearGradient id="woodPost" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="#D8A36C"/><stop offset="0.5" stop-color="#B87E4B"/><stop offset="1" stop-color="#935D32"/>
  </linearGradient>
  <filter id="blurFar" x="-15%" y="-15%" width="130%" height="130%"><feGaussianBlur stdDeviation="9"/></filter>
  <filter id="blurMid" x="-15%" y="-15%" width="130%" height="130%"><feGaussianBlur stdDeviation="2.4"/></filter>
  <filter id="blurBeam" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="18"/></filter>
  <radialGradient id="vignette" cx="50%" cy="45%" r="70%">
    <stop offset="0.6" stop-color="#FFF6DA" stop-opacity="0"/><stop offset="1" stop-color="#D89E52" stop-opacity=".18"/>
  </radialGradient>
</defs>
""",
        '<rect width="1080" height="1920" fill="url(#sky)"/>',
        # Sun & rays
        '<circle cx="880" cy="240" r="430" fill="url(#sunHalo)"/>',
        '<circle cx="880" cy="240" r="86" fill="#FFF4B8"/>',
        '<g filter="url(#blurBeam)" opacity=".32" fill="#FFF9D8">',
        '<polygon points="820,260 880,240 -120,1280 -120,980"/>',
        '<polygon points="880,240 930,250 180,1280 -30,1280"/>',
        '<polygon points="900,250 960,270 520,1280 330,1280"/>',
        "</g>",
        # Clouds
        '<g fill="#FFFFFF" opacity=".88">',
        '<ellipse cx="190" cy="210" rx="150" ry="48"/><ellipse cx="150" cy="180" rx="85" ry="52"/><ellipse cx="240" cy="172" rx="95" ry="58"/>',
        '<ellipse cx="620" cy="320" rx="125" ry="38"/><ellipse cx="600" cy="295" rx="72" ry="44"/><ellipse cx="670" cy="292" rx="68" ry="40"/>',
        '<ellipse cx="90" cy="430" rx="95" ry="30"/><ellipse cx="110" cy="410" rx="60" ry="34"/>',
        "</g>",
        # Far blurred hills
        '<g filter="url(#blurFar)">',
        '<ellipse cx="220" cy="1040" rx="620" ry="420" fill="url(#hillFar)"/>',
        '<ellipse cx="880" cy="1020" rx="640" ry="430" fill="url(#hillFar)"/>',
        "</g>",
        # Distant blurred tree silhouettes
        '<g filter="url(#blurMid)" opacity=".75">',
        tree_cluster(120, 860, 0.85, "#9AD68E", "#83C67B", "#FFA552"),
        tree_cluster(960, 850, 0.9, "#9AD68E", "#83C67B", "#FF8866"),
        tree_cluster(540, 890, 0.7, "#A4DC96", "#8DCB81", "#FFCB47"),
        "</g>",
        # Mid hills & grass
        '<path d="M0 1140 Q270 1010 560 1110 T1080 1090 L1080 1920 L0 1920 Z" fill="url(#hillMid)"/>',
        '<path d="M0 1260 Q320 1150 700 1240 T1080 1210 L1080 1920 L0 1920 Z" fill="url(#grass)"/>',
        # Wooden fence across hills
        '<g opacity=".92">',
    ]
    for fx in range(-20, 1120, 95):
        out.append(f'<rect x="{fx}" y="1172" width="24" height="125" rx="6" fill="url(#woodPost)" stroke="#8B552E" stroke-width="2"/>')
        out.append(f'<polygon points="{fx},{1172} {fx+12},{1158} {fx+24},{1172}" fill="#E3B582" stroke="#8B552E" stroke-width="2"/>')
    out.append('<rect x="0" y="1194" width="1080" height="16" rx="4" fill="#C9925B" stroke="#8B552E" stroke-width="2"/>')
    out.append('<rect x="0" y="1244" width="1080" height="16" rx="4" fill="#C9925B" stroke="#8B552E" stroke-width="2"/>')
    out.append("</g>")

    # Foreground trees on sides (framing screen, central area open for UI)
    out.append(f'<g filter="url(#blurMid)">{tree_cluster(-20, 1130, 1.15, "#8BD06A", "#73BE56", "#FF6B6E")}</g>')
    out.append(f'<g filter="url(#blurMid)">{tree_cluster(1105, 1120, 1.18, "#8BD06A", "#73BE56", "#FFB13C")}</g>')

    # Grass highlights, natural clustered wildflowers on lower grass
    out.append('<ellipse cx="540" cy="1560" rx="520" ry="190" fill="#9BDF7B" opacity=".26"/>')
    import random as _random
    rnd_f = _random.Random(20261224)
    out.append('<g opacity=".95">')
    # Small organic clusters near left/right edges so center UI text stays clean.
    patches = [(70, 1360), (180, 1470), (60, 1650), (900, 1340), (980, 1510), (860, 1690), (140, 1800), (960, 1810), (320, 1840), (760, 1850)]
    for px, py in patches:
        col = ["#FFFFFF", "#FFE06B", "#FFB3C8"][rnd_f.randint(0, 2)]
        for _ in range(rnd_f.randint(4, 7)):
            fx = px + rnd_f.uniform(-38, 38)
            fy = py + rnd_f.uniform(-22, 22)
            sc = rnd_f.uniform(0.8, 1.25)
            out.append(f'<g transform="translate({fx:.1f} {fy:.1f}) scale({sc:.2f})">'
                       f'<circle cx="0" cy="-5.5" r="6" fill="{col}"/><circle cx="5.5" cy="0" r="6" fill="{col}"/>'
                       f'<circle cx="0" cy="5.5" r="6" fill="{col}"/><circle cx="-5.5" cy="0" r="6" fill="{col}"/>'
                       f'<circle cx="0" cy="0" r="4" fill="#FFA92B"/></g>')
    out.append("</g>")
    # Soft bokeh light circles
    for bx, by, br in [(160, 520, 34), (920, 620, 42), (300, 760, 24), (780, 840, 28), (90, 980, 36), (990, 1010, 30)]:
        out.append(f'<circle cx="{bx}" cy="{by}" r="{br}" fill="#FFF8D0" opacity=".28"/>')
    out.append('<rect width="1080" height="1920" fill="url(#vignette)"/>')

    if game_mode:
        # Soft warm veil + stronger cream readability layer for gameplay so HUD & board pop.
        out.append('<rect width="1080" height="1920" fill="#FFF3D8" opacity=".42"/>')
        out.append('<radialGradient id="softCenter" cx="50%" cy="48%" r="62%">'
                   '<stop offset="0" stop-color="#FFF8E8" stop-opacity=".55"/>'
                   '<stop offset="1" stop-color="#FFF3D8" stop-opacity="0"/></radialGradient>'
                   '<rect width="1080" height="1920" fill="url(#softCenter)"/>')
    out.append("</svg>")
    return "".join(out)


def main() -> int:
    UI_OUT.mkdir(parents=True, exist_ok=True)
    BG_OUT.mkdir(parents=True, exist_ok=True)
    chrome = ga.find_chrome()

    # Backup existing fruit icons once for comparison/fallback.
    backup_dir = GAME_DIR / "tools" / ".backup_fruits"
    if not backup_dir.exists():
        shutil.copytree(FRUIT_OUT, backup_dir)

    def save_svg(name: str, inner: str, view_box: str = "0 0 100 100", w: int = 256, h: int = 256, folder: Path = UI_OUT):
        svg = f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="{view_box}">{inner}</svg>'
        out = folder / f"{name}.png"
        render_wh(chrome, svg, out, w, h, name)
        print("saved", name)

    # 1) Glossy fruit icons (upgrade in place after backup)
    for key, inner in gda.FRUIT_ICONS.items():
        svg = upgrade_fruit_svg(key, inner)
        out = FRUIT_OUT / f"{key}.png"
        render_wh(chrome, svg, out, 256, 256, f"fruit_{key}")
    print("fruits upgraded (backup in tools/.backup_fruits)")

    # 2) UI icons
    save_svg("star_gold", icon_star_gold())
    save_svg("star_empty", icon_star_empty())
    save_svg("lock_gold", icon_lock())
    save_svg("btn_pause", round_btn("gBtnGold", "#B56916", inner_pause()))
    save_svg("btn_hint", round_btn("gBtnGold", "#B56916", inner_bulb()))
    save_svg("btn_sound_on", round_btn("gBtnGreen", "#3C8B30", inner_sound(True)))
    save_svg("btn_sound_off", round_btn("gBtnCream", "#9E825E", inner_sound(False)))
    save_svg("btn_home", round_btn("gBtnBlue", "#267A99", inner_home()))
    save_svg("btn_close", round_btn("gBtnRed", "#AD2F38", inner_close()))
    save_svg("btn_help", round_btn("gBtnPurple", "#5E3AA3", inner_help()))
    save_svg("btn_gear", round_btn("gBtnCream", "#8E6B45", inner_gear()))
    save_svg("trophy", trophy_icon())
    save_svg("gift", gift_icon())
    save_svg("crown", crown_icon())
    save_svg("gem", gem_icon())
    save_svg("check_green", check_icon())
    save_svg("scissors", scissors_icon())
    save_svg("basket", basket_icon())
    save_svg("juice", juice_icon())

    # 3) 9-slice skins (200x200)
    skins = {
        "skin_gold": button_skin("#FFE573", "#FFB940", "#F29622", "#B56916", "#FFF9C4"),
        "skin_green": button_skin("#C5F598", "#82D65B", "#56B53E", "#3B8A2D", "#EBFFD6"),
        "skin_cream": button_skin("#FFFFFF", "#FFF4DE", "#FBE7C3", "#CFA673", "#FFFFFF"),
        "skin_blue": button_skin("#BFF4FF", "#68CCE6", "#3BAEC8", "#287E96", "#E6FCFF"),
        "skin_red": button_skin("#FFB2A5", "#FA7370", "#E74D58", "#B2343D", "#FFDCD4"),
        "skin_grey": button_skin("#F4EFE5", "#E4DACA", "#D1C3AC", "#A99477", "#FFFFFF"),
        "panel_cream": panel_skin("#FFFDF7", "#FFF6E3", "#DDB37E", "#FFFFFF"),
        "panel_wood": f"""
<defs><linearGradient id="wg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#D99E63"/><stop offset="1" stop-color="#B57942"/></linearGradient></defs>
<rect x="4" y="5" width="92" height="88" rx="14" fill="url(#wg)" stroke="#8F5A30" stroke-width="3"/>
<rect x="11" y="12" width="78" height="74" rx="10" fill="#C98F5A" stroke="#F0C38A" stroke-width="1.5"/>
<path d="M16 28 H84 M16 50 H84 M16 72 H84" stroke="#A86E3C" stroke-width="1.6" opacity=".45"/>
<circle cx="12" cy="13" r="2.5" fill="#FFE1AE"/><circle cx="88" cy="13" r="2.5" fill="#FFE1AE"/>
<circle cx="12" cy="85" r="2.5" fill="#FFE1AE"/><circle cx="88" cy="85" r="2.5" fill="#FFE1AE"/>
""",
    }
    for name, inner in skins.items():
        save_svg(name, inner, "0 0 100 100", 200, 200)

    # Progress bar glossy fill (stretched horizontally via simple sprite scale or fill type)
    save_svg("bar_gold", """
<defs><linearGradient id="bg1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFE978"/><stop offset="1" stop-color="#FFA928"/></linearGradient></defs>
<rect x="2" y="18" width="96" height="64" rx="32" fill="url(#bg1)"/>
<rect x="8" y="25" width="84" height="18" rx="9" fill="#FFFFFF" opacity=".38"/>
""", "0 0 100 100", 100, 100)

    # 4) Logo banner
    render_wh(chrome, logo_banner_svg(), UI_OUT / "logo_banner.png", 960, 320, "logo_banner")

    # 5) Illustrated backgrounds (opaque, saved directly)
    bg_home = orchard_bg_svg(False)
    bg_game = orchard_bg_svg(True)
    render_wh(chrome, bg_home, BG_OUT / "bg_home.png", 1080, 1920, "bg_home")
    render_wh(chrome, bg_game, BG_OUT / "bg_game.png", 1080, 1920, "bg_game")
    print("backgrounds saved")

    shutil.rmtree(TMP, ignore_errors=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
