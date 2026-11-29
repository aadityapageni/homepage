#!/usr/bin/env python3
"""Render hourly variants of the bundled seasonal paintings."""

import math
import random
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter


ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets"
OUTPUT = ASSETS / "hourly"
SIZE = (1024, 576)
SEASONS = ("spring", "summer", "autumn", "winter")

# This boundary follows the mountain skyline in newtab.html's scene-sky-clip.
SKYLINE = [
    (0, 178), (20, 177), (40, 181), (60, 184), (80, 171), (100, 160),
    (115, 148), (135, 137), (155, 122), (175, 114), (192, 108),
    (210, 119), (230, 142), (250, 154), (270, 164), (290, 174),
    (310, 182), (330, 187), (350, 179), (370, 184), (390, 191),
    (410, 203), (430, 206), (450, 198), (460, 199), (480, 216),
    (510, 226), (540, 229), (560, 237), (590, 243), (620, 249),
    (650, 256), (680, 264), (700, 255), (720, 260), (750, 253),
    (780, 241), (800, 235), (815, 233), (840, 245), (860, 249),
    (890, 247), (910, 234), (925, 246), (950, 252), (970, 261),
    (1000, 269), (1024, 270),
]

# hour, brightness, scene tint RGB/opacity, sky tint RGB/opacity, star opacity
LIGHT = (
    (0, .43, (21, 32, 63), .30, (18, 30, 66), .64, .85),
    (4, .45, (28, 36, 69), .27, (27, 38, 80), .60, .75),
    (5, .57, (87, 67, 93), .18, (91, 77, 117), .46, .35),
    (6, .78, (180, 103, 70), .13, (220, 133, 95), .34, .05),
    (8, .97, (255, 195, 126), .04, (124, 170, 197), .20, 0),
    (12, 1.02, (255, 230, 188), .01, (96, 162, 199), .30, 0),
    (15, .98, (255, 210, 155), .03, (109, 162, 195), .22, 0),
    (17, .85, (196, 123, 86), .11, (218, 145, 109), .27, 0),
    (18, .72, (169, 91, 75), .19, (190, 107, 103), .43, 0),
    (19, .56, (102, 69, 92), .24, (95, 74, 120), .51, .30),
    (20, .45, (27, 37, 69), .29, (24, 35, 75), .62, .75),
    (24, .43, (21, 32, 63), .30, (18, 30, 66), .64, .85),
)


def interpolate(hour):
    for left, right in zip(LIGHT, LIGHT[1:]):
        if left[0] <= hour <= right[0]:
            t = (hour - left[0]) / (right[0] - left[0])

            def mix(a, b):
                if isinstance(a, tuple):
                    return tuple(round(x + (y - x) * t) for x, y in zip(a, b))
                return a + (b - a) * t

            return tuple(mix(a, b) for a, b in zip(left[1:], right[1:]))
    raise ValueError(f"Hour outside 0-23: {hour}")


def sky_mask():
    mask = Image.new("L", SIZE, 0)
    ImageDraw.Draw(mask).polygon([(0, 0), (1024, 0), *reversed(SKYLINE)], fill=255)
    return mask


def celestial(hour, stars, mask, rainy):
    layer = Image.new("RGBA", SIZE)
    draw = ImageDraw.Draw(layer)
    rng = random.Random(1472)
    for _ in range(90):
        x, y = rng.randrange(1024), rng.randrange(235)
        radius = rng.choice((.45, .6, .8, 1.1))
        draw.ellipse((x-radius, y-radius, x+radius, y+radius),
                     fill=(225, 233, 255, round(stars * rng.randrange(90, 190))))

    if 6 <= hour <= 18 and not rainy:
        progress = (hour - 6) / 12
        x = round(940 - 100 * progress)
        y = round(210 - 135 * math.sin(math.pi * progress))
        radius = 10
        color = (255, 224, 166, 220)
        glow = (255, 197, 123, 100)
        moon = False
    elif hour >= 20 or hour <= 4:
        progress = ((hour - 20) % 24) / 8
        x = round(940 - 120 * progress)
        y = round(190 - 108 * math.sin(math.pi * progress))
        radius = 11
        color = (247, 241, 220, 225)
        glow = (206, 219, 255, 55)
        moon = True
    else:
        x = y = radius = 0
        moon = False

    if radius:
        haze_mask = Image.new("L", SIZE)
        ImageDraw.Draw(haze_mask).ellipse((x-25, y-25, x+25, y+25), fill=glow[3])
        haze = Image.new("RGBA", SIZE, glow[:3] + (0,))
        haze.putalpha(haze_mask.filter(ImageFilter.GaussianBlur(17)))
        layer = Image.alpha_composite(layer, haze)
        scale, padding = 4, 4
        side = 2 * (radius + padding)
        disc = Image.new("RGBA", (side * scale, side * scale))
        disc_draw = ImageDraw.Draw(disc)
        left, top = padding * scale, padding * scale
        right, bottom = (padding + radius * 2) * scale, (padding + radius * 2) * scale
        disc_draw.ellipse((left, top, right, bottom), fill=color)
        if moon:
            disc_draw.ellipse((left + 7 * scale, top - 5 * scale,
                               right + 7 * scale, bottom - 5 * scale),
                              fill=(0, 0, 0, 0))
        disc = disc.resize((side, side), Image.Resampling.LANCZOS)
        layer.alpha_composite(disc, (x - radius - padding, y - radius - padding))

    layer.putalpha(ImageChops.multiply(layer.getchannel("A"), mask))
    return layer


def render(base, hour, mask, rainy):
    brightness, tint, tint_amount, sky_tint, sky_amount, stars = interpolate(hour)
    scene = ImageEnhance.Brightness(base).enhance(brightness)
    scene = Image.blend(scene, Image.new("RGB", SIZE, tint), tint_amount)
    sky = Image.blend(scene, Image.new("RGB", SIZE, sky_tint), sky_amount)
    if rainy:
        scene = Image.blend(ImageEnhance.Color(scene).enhance(.8),
                            Image.new("RGB", SIZE, (112, 132, 145)), .18)
        sky = Image.blend(sky, Image.new("RGB", SIZE, (116, 135, 149)), .35)
    scene = Image.composite(sky, scene, mask.filter(ImageFilter.GaussianBlur(12))).convert("RGBA")
    return Image.alpha_composite(scene, celestial(hour, stars, mask, rainy)).convert("RGB")


def main():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    mask = sky_mask()
    for season in SEASONS:
        with Image.open(ASSETS / f"landscape-{season}.webp") as image:
            base = image.convert("RGB")
        if base.size != SIZE:
            raise ValueError(f"Unexpected {season} image size: {base.size}")
        for hour in range(24):
            output = OUTPUT / f"landscape-{season}-{hour:02}.webp"
            rainy = season == "summer" and 15 <= hour < 17
            render(base, hour, mask, rainy).save(output, "WEBP", quality=90, method=4)
        print(f"Rendered 24 {season} images")


if __name__ == "__main__":
    main()
