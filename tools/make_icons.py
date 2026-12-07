#!/usr/bin/env python3
"""归眠图标生成器：三个候选 + Android 自适应图标 + PWA 图标。

设计语言与 App 一致：近黑底 #0a0c11、暖金 #d8a657、鼠尾草绿 #8fb9a8。
全部 4 倍超采样后降采样，保证小尺寸边缘干净。
"""

import pathlib

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

S = 2048          # 超采样画布
OUT = pathlib.Path("/root/.hermes/cache/scratch/icons")
OUT.mkdir(parents=True, exist_ok=True)

GOLD = [(0.00, (246, 221, 168)), (0.45, (216, 166, 87)), (1.00, (176, 128, 62))]
SAGE = (143, 185, 168)
BG_DARK = (10, 12, 17)


def hexc(c):
    return np.array(c, dtype=np.float32)


def radial_bg(size, inner=(22, 25, 32), outer=BG_DARK, center=(0.34, 0.22), radius=1.25):
    """中心偏左上的柔光，向外渐暗。"""
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32) / (size - 1)
    d = np.sqrt((xx - center[0]) ** 2 + (yy - center[1]) ** 2) / radius
    t = np.clip(d, 0, 1)[..., None]
    return (hexc(inner) * (1 - t) + hexc(outer) * t).astype(np.uint8)


def linear_grad(size, stops, angle_deg=140):
    """随角度变化的金色渐变。"""
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32) / (size - 1)
    a = np.deg2rad(angle_deg)
    t = xx * np.cos(a) + yy * np.sin(a)
    t = (t - t.min()) / (t.max() - t.min())
    out = np.zeros((size, size, 3), dtype=np.float32)
    for i in range(len(stops) - 1):
        p0, c0 = stops[i]
        p1, c1 = stops[i + 1]
        m = (t >= p0) & (t <= p1)
        k = ((t[m] - p0) / max(p1 - p0, 1e-6))[..., None]
        out[m] = hexc(c0) * (1 - k) + hexc(c1) * k
    out[(t > stops[-1][0])] = hexc(stops[-1][1])
    return out.astype(np.uint8)


def mask_from_draw(size, fn):
    """在 L 画布上画白形状，返回二维 alpha 数组。"""
    m = Image.new("L", (size, size), 0)
    fn(ImageDraw.Draw(m))
    return np.array(m)


def paint(grad_or_color, mask):
    """把颜色/渐变按 mask 贴到透明图层。"""
    if isinstance(grad_or_color, np.ndarray) and grad_or_color.ndim == 3:
        arr = grad_or_color
    else:
        arr = np.broadcast_to(np.asarray(grad_or_color, dtype=np.uint8), (*mask.shape, 3))
    rgba = np.dstack([np.asarray(arr, dtype=np.uint8), mask.astype(np.uint8)]).astype(np.uint8)
    return Image.fromarray(rgba, "RGBA")


def glow(mask, color, radius, strength=0.55):
    """由形状生成柔光层。"""
    g = Image.fromarray((mask * strength).astype(np.uint8), "L").filter(
        ImageFilter.GaussianBlur(radius))
    tint = np.zeros((mask.shape[0], mask.shape[1], 3), dtype=np.uint8)
    tint[..., 0], tint[..., 1], tint[..., 2] = color
    return Image.fromarray(np.dstack([tint, np.array(g)]).astype(np.uint8), "RGBA")


def grain(size, amount=10):
    rng = np.random.default_rng(7)
    n = rng.normal(0, amount, (size, size, 1)).repeat(3, axis=2)
    return n.astype(np.int16)


def compose(base, layers, grain_amt=9):
    """叠加图层 + 颗粒。"""
    img = base.convert("RGBA")
    for l in layers:
        img = Image.alpha_composite(img, l)
    arr = np.array(img).astype(np.int16)
    arr[..., :3] = np.clip(arr[..., :3] + grain(S, grain_amt), 0, 255)
    return Image.fromarray(arr.astype(np.uint8), "RGBA")


def squircle_mask(size, radius_ratio=0.225):
    r = int(size * radius_ratio)
    m = Image.new("L", (size, size), 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, size - 1, size - 1], radius=r, fill=255)
    return np.array(m)


# ---------------- A 闭眼 ----------------
def icon_closed_eye():
    w = int(S * 0.052)          # 线宽
    lid = mask_from_draw(S, lambda d: d.arc(
        [S * 0.13, S * 0.20, S * 0.87, S * 0.80], start=20, end=160, fill=255, width=w))

    def lashes(d):
        for cx, ang in ((0.32, -8), (0.50, 0), (0.68, 8)):
            x0, y0 = S * cx, S * 0.615
            d.line([x0, y0, x0 + S * 0.028 * np.sin(np.deg2rad(ang)), y0 + S * 0.075],
                   fill=255, width=int(w * 0.62))

    lash = mask_from_draw(S, lashes)
    gold = linear_grad(S, GOLD, 150)
    layers = [
        glow(np.maximum(lid, lash), (216, 166, 87), int(S * 0.05), 0.30),
        paint(gold, lid),
        paint(gold, lash),
    ]
    return compose(Image.fromarray(radial_bg(S), "RGB"), layers, 8)


# ---------------- B 月牙 ----------------
def icon_crescent():
    big = mask_from_draw(S, lambda d: d.ellipse([S * 0.16, S * 0.16, S * 0.84, S * 0.84], fill=255))
    cut = mask_from_draw(S, lambda d: d.ellipse([S * 0.34, S * 0.07, S * 1.02, S * 0.75], fill=255))
    moon = np.clip(big.astype(np.int16) - cut.astype(np.int16), 0, 255).astype(np.uint8)

    horizon = mask_from_draw(S, lambda d: d.rounded_rectangle(
        [S * 0.24, S * 0.735, S * 0.76, S * 0.735 + S * 0.012], radius=S * 0.006, fill=255))

    gold = linear_grad(S, GOLD, 125)
    layers = [
        glow(moon, (216, 166, 87), int(S * 0.07), 0.5),
        paint(gold, moon),
        glow(horizon, SAGE, int(S * 0.02), 0.85),
        paint(np.array(SAGE, dtype=np.uint8), horizon),
    ]
    return compose(Image.fromarray(radial_bg(S, inner=(26, 27, 34)), "RGB"), layers, 8)


# ---------------- C 眠 ----------------
def icon_glyph():
    font = ImageFont.truetype("/usr/share/fonts/opentype/noto/NotoSerifCJK-Bold.ttc",
                              int(S * 0.60), index=0)

    def draw_text(d):
        box = d.textbbox((0, 0), "眠", font=font)
        x = (S - (box[2] - box[0])) / 2 - box[0]
        y = (S - (box[3] - box[1])) / 2 - box[1] - S * 0.012
        d.text((x, y), "眠", font=font, fill=255)

    glyph = mask_from_draw(S, draw_text)
    dot = mask_from_draw(S, lambda d: d.ellipse(
        [S * 0.755, S * 0.215, S * 0.795, S * 0.255], fill=255))

    gold = linear_grad(S, GOLD, 155)
    layers = [
        glow(glyph, (216, 166, 87), int(S * 0.055), 0.40),
        paint(gold, glyph),
        glow(dot, SAGE, int(S * 0.018), 0.9),
        paint(np.array(SAGE, dtype=np.uint8), dot),
    ]
    return compose(Image.fromarray(radial_bg(S, inner=(24, 26, 33)), "RGB"), layers, 7)


# ---------------- D 锥形月牙 ----------------
def _crescent_mask(size, cx, cy, r_out, r_in, offset, span=(200, 340), steps=600):
    """两条圆弧拼成的锥形月牙（尖端自然收敛，不是两个圆的粗糙相减）。"""
    m = Image.new("L", (size, size), 0)
    d = ImageDraw.Draw(m)
    a0, a1 = np.deg2rad(span[0]), np.deg2rad(span[1])
    outer = [(cx + r_out * np.cos(a), cy + r_out * np.sin(a))
             for a in np.linspace(a0, a1, steps)]
    inner = [(cx + offset + r_in * np.cos(a), cy + r_in * np.sin(a))
             for a in np.linspace(a1, a0, steps)]
    d.polygon(outer + inner, fill=255)
    return np.array(m)


def icon_tapered(size_out=1):
    moon = _crescent_mask(S, cx=S * 0.50, cy=S * 0.53, r_out=S * 0.315,
                          r_in=S * 0.285, offset=S * 0.135)
    dot = mask_from_draw(S, lambda d: d.ellipse(
        [S * 0.685, S * 0.315, S * 0.685 + S * 0.072, S * 0.315 + S * 0.072], fill=255))
    gold = linear_grad(S, GOLD, 120)
    layers = [
        glow(moon, (216, 166, 87), int(S * 0.065), 0.45),
        paint(gold, moon),
        glow(dot, SAGE, int(S * 0.020), 0.95),
        paint(np.array(SAGE, dtype=np.uint8), dot),
    ]
    return compose(Image.fromarray(radial_bg(S, inner=(25, 27, 34)), "RGB"), layers, 8)


# ---------------- E 月牙 + 睡眠窗口带 ----------------
def icon_window_band():
    moon = _crescent_mask(S, cx=S * 0.50, cy=S * 0.50, r_out=S * 0.255,
                          r_in=S * 0.230, offset=S * 0.110)

    def bars(d):
        y1, y2 = S * 0.185, S * 0.815
        x0, x1 = S * 0.215, S * 0.785
        h = S * 0.015
        d.rounded_rectangle([x0, y1, x1, y1 + h], radius=h / 2, fill=255)
        d.rounded_rectangle([x0, y2 - h, x1, y2], radius=h / 2, fill=255)

    band = mask_from_draw(S, bars)
    gold = linear_grad(S, GOLD, 120)
    sage = np.array(SAGE, dtype=np.uint8)
    layers = [
        glow(moon, (216, 166, 87), int(S * 0.06), 0.40),
        paint(gold, moon),
        glow(band, (216, 166, 87), int(S * 0.02), 0.35),
        paint(sage, band),
    ]
    return compose(Image.fromarray(radial_bg(S, inner=(24, 26, 33)), "RGB"), layers, 8)


# ---------------- F 眠 · 精修 ----------------
def icon_glyph2():
    font = ImageFont.truetype("/usr/share/fonts/opentype/noto/NotoSerifCJK-Bold.ttc",
                              int(S * 0.64), index=0)

    def draw_text(d):
        box = d.textbbox((0, 0), "眠", font=font)
        x = (S - (box[2] - box[0])) / 2 - box[0]
        # 视觉居中：汉字重心偏下，上移一点点
        y = (S - (box[3] - box[1])) / 2 - box[1] - S * 0.030
        d.text((x, y), "眠", font=font, fill=255)

    glyph = mask_from_draw(S, draw_text)
    gold = linear_grad(S, GOLD, 160)
    layers = [
        glow(glyph, (216, 166, 87), int(S * 0.035), 0.22),   # 光晕收窄，保清晰
        paint(gold, glyph),
    ]
    return compose(Image.fromarray(radial_bg(S, inner=(26, 28, 35)), "RGB"), layers, 6)


def save_variants(img, name):
    """方形版（PWA / 商店）+ 圆角版（预览用）+ 小尺寸。"""
    mask = squircle_mask(S)
    rounded = img.copy()
    rounded.putalpha(Image.fromarray(mask))

    for size in (512, 192, 96):
        img.resize((size, size), Image.LANCZOS).convert("RGB").save(OUT / f"{name}-{size}.png")
    rounded.resize((512, 512), Image.LANCZOS).save(OUT / f"{name}-rounded.png")
    print("  ", name, "→", ", ".join(f"{s}px" for s in (512, 192, 96)))


if __name__ == "__main__":
    print("生成候选：")
    save_variants(icon_closed_eye(), "A-closed-eye")
    save_variants(icon_crescent(), "B-crescent")
    save_variants(icon_glyph(), "C-glyph")
    save_variants(icon_tapered(), "D-tapered")
    save_variants(icon_window_band(), "E-window")
    save_variants(icon_glyph2(), "F-glyph2")

    # 对比图：上排 512 圆角，下排 96 实际显示大小
    sheet = Image.new("RGB", (1720, 760), (7, 8, 11))
    for i, name in enumerate(("D-tapered", "E-window", "F-glyph2")):
        big = Image.open(OUT / f"{name}-rounded.png")
        small = Image.open(OUT / f"{name}-96.png")
        x = 60 + i * 540
        sheet.paste(big, (x, 60), big)
        sheet.paste(small, (x + 208, 620))
    sheet.save(OUT / "compare.png")
    print("对比图 →", OUT / "compare.png")