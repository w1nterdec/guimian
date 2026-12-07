#!/usr/bin/env python3
"""归眠图标 · 终版（方案 E 打磨版）+ Android / PWA 全套落盘

设计：
  近黑底 + 左上柔光；中央锥形金月牙（尖端收敛）；上下两条鼠尾草绿「睡眠窗口」线框住它。
  96px 下只剩三个元素：一弯、两线 —— 结构不塌。

输出：
  dist/icon-192.png, icon-512.png, icon-maskable-512.png
  android res/mipmap-*/ic_launcher.png, ic_launcher_round.png, ic_launcher_foreground.png
"""

import pathlib
import shutil

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

S = 2048
BG = (10, 12, 17)
GOLD = [(0.00, (243, 214, 160)), (0.40, (216, 166, 87)), (1.00, (168, 120, 56))]
SAGE = (168, 205, 188)
RES = pathlib.Path("/root/sleepsmith/android/app/src/main/res")
DIST = pathlib.Path("/root/sleepsmith/dist")
OUT = pathlib.Path("/root/.hermes/cache/scratch/icons")
OUT.mkdir(parents=True, exist_ok=True)


def radial_bg(size, inner=(32, 35, 43), outer=(15, 17, 23), center=(0.36, 0.24), radius=1.30):
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32) / (size - 1)
    d = np.sqrt((xx - center[0]) ** 2 + (yy - center[1]) ** 2) / radius
    t = np.clip(d, 0, 1)[..., None]
    return (np.array(inner, np.float32) * (1 - t) + np.array(outer, np.float32) * t).astype(np.uint8)


def linear_grad(size, stops, angle_deg=115):
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32) / (size - 1)
    a = np.deg2rad(angle_deg)
    t = xx * np.cos(a) + yy * np.sin(a)
    t = (t - t.min()) / (t.max() - t.min())
    out = np.zeros((size, size, 3), np.float32)
    for i in range(len(stops) - 1):
        p0, c0 = stops[i]
        p1, c1 = stops[i + 1]
        m = (t >= p0) & (t <= p1)
        k = ((t[m] - p0) / max(p1 - p0, 1e-6))[..., None]
        out[m] = np.array(c0, np.float32) * (1 - k) + np.array(c1, np.float32) * k
    return out.astype(np.uint8)


def crescent_mask(size, cx, cy, r_out, r_in, offset, span=(196, 344), steps=800):
    m = Image.new("L", (size, size), 0)
    d = ImageDraw.Draw(m)
    a0, a1 = np.deg2rad(span[0]), np.deg2rad(span[1])
    outer = [(cx + r_out * np.cos(a), cy + r_out * np.sin(a)) for a in np.linspace(a0, a1, steps)]
    inner = [(cx + offset + r_in * np.cos(a), cy + r_in * np.sin(a)) for a in np.linspace(a1, a0, steps)]
    d.polygon(outer + inner, fill=255)
    return np.array(m)


def bars_mask(size, pad=0.215, top=0.175, bottom=0.825, thick=0.026):
    m = Image.new("L", (size, size), 0)
    d = ImageDraw.Draw(m)
    h = size * thick
    x0, x1 = size * pad, size * (1 - pad)
    d.rounded_rectangle([x0, size * top, x1, size * top + h], radius=h / 2, fill=255)
    d.rounded_rectangle([x0, size * bottom - h, x1, size * bottom], radius=h / 2, fill=255)
    return np.array(m)


def paint(color_or_grad, mask):
    arr = color_or_grad if isinstance(color_or_grad, np.ndarray) and color_or_grad.ndim == 3 \
        else np.broadcast_to(np.asarray(color_or_grad, np.uint8), (*mask.shape, 3))
    return Image.fromarray(np.dstack([np.asarray(arr, np.uint8), mask.astype(np.uint8)]), "RGBA")


def glow(mask, color, radius, strength):
    g = Image.fromarray((mask * strength).astype(np.uint8), "L").filter(ImageFilter.GaussianBlur(radius))
    tint = np.zeros((mask.shape[0], mask.shape[1], 3), np.uint8)
    tint[...] = color
    return Image.fromarray(np.dstack([tint, np.array(g)]), "RGBA")


def build(scale=1.0, with_bg=True, bg_inner=(26, 28, 35), small=False):
    """small=True 用于 48/72px：线加粗、月牙略大，抵住抗锯齿的侵蚀。"""
    """scale<1 用于 Android 自适应图标的 66% 安全区。"""
    size = S
    c = size / 2
    f = scale
    bar_thick = 0.055 if small else 0.038
    moon_r = 0.248 if small else 0.240
    # 月牙 = 大圆 − 偏移小圆（形状干净，尖端无接缝）
    big = Image.new("L", (size, size), 0)
    ImageDraw.Draw(big).ellipse([c - size * moon_r * f, c - size * moon_r * f,
                                 c + size * moon_r * f, c + size * moon_r * f], fill=255)
    cut = Image.new("L", (size, size), 0)
    cx2, cy2 = c + size * 0.098 * f, c - size * 0.052 * f
    ImageDraw.Draw(cut).ellipse([cx2 - size * 0.222 * f, cy2 - size * 0.222 * f,
                                 cx2 + size * 0.222 * f, cy2 + size * 0.222 * f], fill=255)
    moon = np.clip(np.array(big).astype(np.int16) - np.array(cut).astype(np.int16), 0, 255).astype(np.uint8)

    bars = bars_mask(size, pad=0.5 - 0.315 * f, top=0.5 - 0.300 * f,
                     bottom=0.5 + 0.300 * f, thick=bar_thick * f)
    gold = linear_grad(size, GOLD, 118)

    if with_bg:
        base = Image.fromarray(radial_bg(size, inner=bg_inner), "RGB").convert("RGBA")
    else:
        base = Image.new("RGBA", (size, size), (0, 0, 0, 0))

    # 不加外发光：小尺寸下发光会糊成一团，形状本身承担识别
    layers = [
        paint(gold, moon),
        paint(np.array(SAGE, np.uint8), bars),
    ]
    img = base
    for l in layers:
        img = Image.alpha_composite(img, l)

    if with_bg:
        # 顶部内高光：让图标在纯黑桌面上有"玻璃板"的边界感
        hl = np.linspace(0.085, 0.0, size, dtype=np.float32)[:, None, None]
        arr0 = np.array(img).astype(np.float32)
        arr0[..., :3] = np.clip(arr0[..., :3] * (1 + hl), 0, 255)
        img = Image.fromarray(arr0.astype(np.uint8), "RGBA")

        rng = np.random.default_rng(3)
        arr = np.array(img).astype(np.int16)
        noise = rng.normal(0, 6, (size, size, 1)).repeat(3, axis=2)
        arr[..., :3] = np.clip(arr[..., :3] + noise, 0, 255)
        img = Image.fromarray(arr.astype(np.uint8), "RGBA")
    return img


def save_square(img, path, px):
    img.resize((px, px), Image.LANCZOS).convert("RGB").save(path, optimize=True)


def rgba(img, px, rounded=False):
    im = img.resize((px, px), Image.LANCZOS)
    if rounded:
        m = Image.new("L", (px, px), 0)
        ImageDraw.Draw(m).rounded_rectangle([0, 0, px - 1, px - 1], radius=int(px * 0.225), fill=255)
        im.putalpha(m)
    return im


if __name__ == "__main__":
    full = build()
    # 预览
    rgba(full, 512, rounded=True).save(OUT / "final-rounded-512.png")
    save_square(full, OUT / "final-512.png", 512)
    save_square(full, OUT / "final-96.png", 96)
    print("预览 →", OUT / "final-rounded-512.png")

    # ---- PWA ----
    save_square(full, DIST / "icon-512.png", 512)
    save_square(full, DIST / "icon-192.png", 192)
    # maskable：内容缩到 80%，四周留安全区
    maskable = build(scale=0.78)
    maskable.resize((512, 512), Image.LANCZOS).convert("RGB").save(DIST / "icon-maskable-512.png", optimize=True)
    print("PWA 图标 → dist/icon-512.png, icon-192.png, icon-maskable-512.png")

    # ---- Android 传统图标（方形 + 圆形）----
    legacy = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}
    small_icon = build(small=True)
    for dens, px in legacy.items():
        d = RES / f"mipmap-{dens}"
        d.mkdir(parents=True, exist_ok=True)
        src = small_icon if px <= 72 else full
        save_square(src, d / "ic_launcher.png", px)
        circle = src.resize((px, px), Image.LANCZOS)
        m = Image.new("L", (px, px), 0)
        ImageDraw.Draw(m).ellipse([0, 0, px - 1, px - 1], fill=255)
        circle.putalpha(m)
        circle.save(d / "ic_launcher_round.png", optimize=True)

    # ---- Android 自适应前景（108dp，内容在 66dp 安全区内）----
    fg_scale = 0.66
    fg = build(scale=fg_scale, with_bg=False)
    adaptive = {"mdpi": 108, "hdpi": 162, "xhdpi": 216, "xxhdpi": 324, "xxxhdpi": 432}
    for dens, px in adaptive.items():
        d = RES / f"mipmap-{dens}"
        d.mkdir(parents=True, exist_ok=True)
        fg.resize((px, px), Image.LANCZOS).save(d / "ic_launcher_foreground.png", optimize=True)
    print("Android 图标 → 5 档 mipmap 已写入")

    # 背景色（自适应底图）
    colors = RES / "values" / "ic_launcher_background.xml"
    colors.write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n'
        '    <color name="ic_launcher_background">#0A0C11</color>\n</resources>\n',
        encoding="utf-8")
    print("背景色 →", colors)