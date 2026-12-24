#!/usr/bin/env python3
"""一键瘦身脚本（来自 Gemini「商用优化方案」的 media_compress.py）。

做两件事（只生成新文件，不自动删除旧文件，安全可控）：
  1. `game/assets/resources/ui/bg_*.png` -> .webp（质量 82；优先 cwebp，没装则用 Pillow）
  2. `game/assets/resources/audio/*.wav` -> .mp3（单声道 44.1kHz 96kbps；需要 ffmpeg）

用法（在项目根目录）：
    python game/tools/media_compress.py            # 转换全部
    python game/tools/media_compress.py --force    # 覆盖已生成的 .webp/.mp3
    python game/tools/media_compress.py --dry-run  # 只列出待转换文件

提醒：生成后需在 Cocos Creator 中确认新资源导入正常，再把资源加载路径/旧 PNG、WAV
切换到新格式并清理旧文件；本脚本故意不自动删源文件，避免破坏现有 meta 引用。
"""
from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "assets" / "resources"


def convert_backgrounds(force: bool, dry_run: bool, quality: int) -> tuple[int, int]:
    ui_dir = ROOT / "ui"
    pngs = sorted(ui_dir.glob("bg_*.png"))
    changed = skipped = 0
    cwebp = shutil.which("cwebp")
    pillow = None
    if not cwebp:
        try:
            from PIL import Image  # type: ignore
            pillow = Image
        except Exception:
            pillow = None

    if not pngs:
        print("[bg] 未找到 bg_*.png")
        return 0, 0
    if not cwebp and not pillow:
        print("[bg] 找不到 cwebp，且未安装 Pillow，跳过背景图转换")
        return 0, len(pngs)

    for png in pngs:
        out = png.with_suffix(".webp")
        if out.exists() and not force:
            if out.stat().st_mtime >= png.stat().st_mtime:
                skipped += 1
                continue
        if dry_run:
            print(f"[dry] {png.name} -> {out.name}")
            changed += 1
            continue
        if cwebp:
            subprocess.run([cwebp, "-q", str(quality), str(png), "-o", str(out)], check=True)
        else:
            im = pillow.open(png)
            if im.mode not in ("RGB", "RGBA"):
                im = im.convert("RGBA")
            if out.exists():
                out.unlink()
            im.save(out, "WEBP", quality=quality, method=6)
            im.close()
        print(f"[bg] {png.name} -> {out.name} ({out.stat().st_size // 1024} KB)")
        changed += 1
    return changed, skipped


def convert_audio(force: bool, dry_run: bool) -> tuple[int, int]:
    audio_dir = ROOT / "audio"
    wavs = sorted(audio_dir.glob("*.wav"))
    if not wavs:
        print("[audio] 未找到 *.wav")
        return 0, 0
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        print("[audio] 未找到 ffmpeg，跳过 WAV -> MP3（可在命令行安装 ffmpeg 后重试）")
        return 0, len(wavs)

    changed = skipped = 0
    for wav in wavs:
        out = wav.with_suffix(".mp3")
        if out.exists() and not force:
            if out.stat().st_mtime >= wav.stat().st_mtime:
                skipped += 1
                continue
        if dry_run:
            print(f"[dry] {wav.name} -> {out.name}")
            changed += 1
            continue
        subprocess.run(
            [ffmpeg, "-y", "-loglevel", "error", "-i", str(wav),
             "-ac", "1", "-ar", "44100", "-b:a", "96k", str(out)],
            check=True,
        )
        print(f"[audio] {wav.name} -> {out.name} ({out.stat().st_size // 1024} KB)")
        changed += 1
    return changed, skipped


def main() -> int:
    parser = argparse.ArgumentParser(description="压缩背景 PNG -> WebP / WAV -> MP3")
    parser.add_argument("--force", action="store_true", help="覆盖已存在的输出文件")
    parser.add_argument("--dry-run", action="store_true", help="只列出将转换的文件")
    parser.add_argument("--quality", type=int, default=82, help="WebP 质量（默认 82）")
    args = parser.parse_args()

    print(f"资源目录: {ROOT}")
    bg_changed, bg_skipped = convert_backgrounds(args.force, args.dry_run, args.quality)
    au_changed, au_skipped = convert_audio(args.force, args.dry_run)
    print(f"完成：图片转换 {bg_changed}（跳过 {bg_skipped}），音频转换 {au_changed}（跳过 {au_skipped}）")
    if not args.dry_run and (bg_changed or au_changed):
        print("下一步：用 Cocos Creator 打开工程确认新资源导入成功；替换加载路径后删除旧 PNG/WAV 并重建。")
    return 0


if __name__ == "__main__":
    sys.exit(main())
