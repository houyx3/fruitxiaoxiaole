#!/usr/bin/env python3
"""批量压缩 resources 下 PNG 贴图（保留 .png 扩展名、Alpha 通道与全部 Cocos .meta UUID）。

- 对水果、障碍、UI 图标/牌匾等卡通贴图：FASTOCTREE 256 色 RGBA 量化 + optimize=True
- 对平滑半透明渐变特效图：仅做无损 optimize=True，避免色彩断层
- 压缩前自动备份原图到 game/tools/.asset_archive/png_orig_20261225/
"""
import shutil
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1] / "assets" / "resources"
BACKUP = Path(__file__).resolve().parent / ".asset_archive" / "png_orig_20261225"

SKIP_QUANTIZE = (
    "glow",
    "beam",
    "ring",
    "burst",
    "slash",
    "star_ray",
    "star_lance",
    "star_spark",
    "cloud_puff",
    "moon_blade",
    "crescent_blade",
)


def main() -> None:
    BACKUP.mkdir(parents=True, exist_ok=True)
    total_before = 0
    total_after = 0
    quant_count = 0
    opt_count = 0

    for p in sorted(ROOT.rglob("*.png")):
        orig_size = p.stat().st_size
        total_before += orig_size
        rel = p.relative_to(ROOT)
        rel_s = str(rel).lower().replace("\\", "/")

        if orig_size < 8192:
            total_after += orig_size
            continue

        dst_bak = BACKUP / rel
        dst_bak.parent.mkdir(parents=True, exist_ok=True)
        if not dst_bak.exists():
            shutil.copy2(p, dst_bak)

        im = Image.open(p)
        if im.mode not in ("RGB", "RGBA"):
            im = im.convert("RGBA")

        use_lossless = any(k in rel_s for k in SKIP_QUANTIZE)
        if use_lossless:
            im.save(p, "PNG", optimize=True)
            opt_count += 1
        else:
            q = im.convert("RGBA").quantize(
                colors=256,
                method=Image.Quantize.FASTOCTREE,
                dither=Image.Dither.NONE,
            )
            q.save(p, "PNG", optimize=True)
            quant_count += 1
        im.close()

        new_size = p.stat().st_size
        if new_size >= orig_size:
            shutil.copy2(dst_bak, p)
            new_size = orig_size
        total_after += new_size

    saved_pct = (1 - total_after / total_before) * 100 if total_before else 0.0
    print(f"Quantized: {quant_count}, Lossless opt: {opt_count}")
    print(
        f"Total PNG: {total_before / 1024 / 1024:.2f} MB -> {total_after / 1024 / 1024:.2f} MB "
        f"(saved {saved_pct:.1f}%)"
    )


if __name__ == "__main__":
    main()
