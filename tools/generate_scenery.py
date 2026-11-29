from pathlib import Path
import math
import random

from PIL import Image, ImageChops, ImageDraw, ImageFilter


WIDTH, HEIGHT = 1600, 900
OUTPUT = Path(__file__).resolve().parents[1] / "assets"
SEASONS = {
    "spring": {
        "grass": (83, 129, 59),
        "field": (120, 157, 59),
        "sunlit": (191, 207, 72),
        "tree": (175, 112, 55),
        "tree_light": (225, 160, 48),
        "flower": (225, 157, 150),
        "snow": (239, 238, 230),
    },
    "summer": {
        "grass": (66, 122, 49),
        "field": (103, 148, 48),
        "sunlit": (194, 205, 48),
        "tree": (75, 120, 55),
        "tree_light": (135, 165, 61),
        "flower": (239, 194, 124),
        "snow": (245, 244, 236),
    },
    "autumn": {
        "grass": (104, 92, 48),
        "field": (159, 126, 48),
        "sunlit": (208, 164, 54),
        "tree": (150, 74, 37),
        "tree_light": (204, 119, 43),
        "flower": (207, 129, 52),
        "snow": (233, 226, 218),
    },
    "winter": {
        "grass": (91, 112, 111),
        "field": (157, 173, 174),
        "sunlit": (205, 213, 210),
        "tree": (103, 111, 92),
        "tree_light": (155, 150, 117),
        "flower": (196, 197, 190),
        "snow": (246, 247, 241),
    },
}


def mix(first, second, amount):
    return tuple(round(a + (b - a) * amount) for a, b in zip(first, second))


def gradient(top, bottom):
    image = Image.new("RGB", (WIDTH, HEIGHT))
    draw = ImageDraw.Draw(image)
    for y in range(HEIGHT):
        draw.line((0, y, WIDTH, y), fill=mix(top, bottom, y / HEIGHT))
    return image


def bezier_points(start, segments, steps=18):
    points = [start]
    x0, y0 = start
    for x1, y1, x2, y2, x3, y3 in segments:
        for step in range(1, steps + 1):
            t = step / steps
            u = 1 - t
            points.append((
                round(u**3 * x0 + 3 * u**2 * t * x1 + 3 * u * t**2 * x2 + t**3 * x3),
                round(u**3 * y0 + 3 * u**2 * t * y1 + 3 * u * t**2 * y2 + t**3 * y3),
            ))
        x0, y0 = x3, y3
    return points


def path_mask(points, bottom=HEIGHT):
    mask = Image.new("L", (WIDTH, HEIGHT))
    ImageDraw.Draw(mask).polygon(points + [(WIDTH, bottom), (0, bottom)], fill=255)
    return mask


def paint_layer(canvas, points, top, bottom, edge=HEIGHT):
    mask = path_mask(points, edge)
    canvas.paste(gradient(top, bottom), (0, 0), mask)
    return mask


def stroke(canvas, start, segments, color, width, opacity=255):
    overlay = Image.new("RGBA", (WIDTH, HEIGHT))
    ImageDraw.Draw(overlay).line(
        bezier_points(start, segments),
        fill=(*color, opacity),
        width=width,
        joint="curve",
    )
    canvas.alpha_composite(overlay)


def paint_brushwork(canvas, mask, bounds, count, colors, length_range, width_range, angle_range):
    overlay = Image.new("RGBA", (WIDTH, HEIGHT))
    draw = ImageDraw.Draw(overlay)
    left, top, right, bottom = bounds
    for _ in range(count):
        x = random.randint(left, right - 1)
        y = random.randint(top, bottom - 1)
        if mask.getpixel((x, y)) < 180:
            continue
        angle = random.uniform(*angle_range)
        length = random.randint(*length_range)
        bend = random.randint(-5, 5)
        mid_x = x + math.cos(angle) * length * .5 + math.cos(angle + math.pi / 2) * bend
        mid_y = y + math.sin(angle) * length * .5 + math.sin(angle + math.pi / 2) * bend
        end_x = x + math.cos(angle) * length
        end_y = y + math.sin(angle) * length
        surface = canvas.getpixel((x, y))[:3]
        color = mix(surface, random.choice(colors), random.uniform(.4, .72))
        opacity = random.randint(68, 142)
        width = random.randint(*width_range)
        draw.line((x, y, mid_x, mid_y, end_x, end_y), fill=(*color, opacity), width=width, joint="curve")
    overlay.putalpha(ImageChops.multiply(overlay.getchannel("A"), mask))
    canvas.alpha_composite(overlay)


def mountain_scene(season, palette):
    random.seed(917)
    canvas = gradient((133, 145, 184), (245, 204, 174)).convert("RGBA")

    cloud_layer = Image.new("RGBA", (WIDTH, HEIGHT))
    cloud_draw = ImageDraw.Draw(cloud_layer)
    for x, y, length, shade in [(-70, 287, 540, (234, 213, 203, 54)), (1080, 258, 510, (239, 218, 204, 48))]:
        points = bezier_points((x, y), [
            (x + length * .22, y - 22, x + length * .39, y - 16, x + length * .51, y - 5),
            (x + length * .71, y - 12, x + length * .86, y - 8, x + length, y + 2),
        ])
        cloud_draw.line(points, fill=shade, width=12, joint="curve")
        cloud_draw.line([(px, py + 13) for px, py in points], fill=(255, 239, 223, 30), width=4, joint="curve")
    canvas = Image.alpha_composite(canvas, cloud_layer.filter(ImageFilter.GaussianBlur(10)))

    far_ridge = [
        (-60, 512), (40, 481), (128, 451), (213, 435), (278, 417), (354, 397),
        (418, 372), (464, 335), (500, 286), (530, 227), (561, 170), (596, 119),
        (627, 73), (654, 45), (681, 40), (703, 67), (722, 104), (747, 142),
        (773, 175), (798, 198), (819, 193), (844, 158), (867, 111), (892, 85),
        (913, 67), (937, 76), (960, 108), (984, 146), (1010, 182), (1032, 220),
        (1054, 256), (1086, 287), (1121, 317), (1171, 344), (1226, 366), (1298, 395),
        (1380, 429), (1470, 467), (1570, 513), (1660, 546),
    ]
    far_mask = paint_layer(canvas, far_ridge, (162, 190, 207), (83, 120, 143), 590)
    right_ridge = bezier_points((580, 548), [
        (691, 481, 744, 392, 792, 316),
        (846, 230, 866, 111, 912, 74),
        (949, 43, 985, 112, 1026, 181),
        (1080, 272, 1118, 320, 1191, 359),
        (1300, 416, 1439, 461, 1660, 552),
    ])
    right_mask = paint_layer(canvas, right_ridge, (160, 188, 204), (77, 111, 132), 590)

    rock = Image.new("RGBA", (WIDTH, HEIGHT))
    rock_draw = ImageDraw.Draw(rock)
    rock_draw.polygon([(690, 90), (743, 158), (800, 247), (753, 229), (707, 188), (669, 231), (629, 268)], fill=(77, 119, 148, 104))
    rock_draw.polygon([(939, 93), (1000, 185), (1061, 274), (1016, 258), (976, 224), (939, 253), (907, 286)], fill=(78, 118, 144, 116))
    rock_draw.polygon([(553, 301), (616, 234), (650, 214), (616, 284), (591, 325)], fill=(213, 167, 162, 105))
    rock_draw.polygon([(1055, 283), (1103, 321), (1171, 367), (1117, 348)], fill=(201, 169, 170, 87))
    canvas = Image.alpha_composite(canvas, rock)

    snow = Image.new("RGBA", (WIDTH, HEIGHT))
    snow_draw = ImageDraw.Draw(snow)
    snow_mask = Image.new("L", (WIDTH, HEIGHT))
    snow_mask_draw = ImageDraw.Draw(snow_mask)
    left_snow = [
        (536, 253), (568, 208), (581, 189), (603, 149), (622, 111), (642, 87),
        (658, 56), (672, 44), (684, 54), (700, 80), (710, 101), (726, 116),
        (744, 144), (762, 164), (793, 197), (770, 186), (753, 188), (738, 176),
        (721, 159), (705, 151), (688, 130), (674, 119), (655, 146), (640, 165),
        (628, 193), (611, 207), (594, 218), (581, 241), (562, 264),
    ]
    right_snow = [
        (803, 218), (825, 182), (844, 154), (861, 129), (878, 98), (895, 83),
        (910, 68), (925, 59), (937, 72), (950, 93), (966, 114), (978, 138),
        (994, 159), (1011, 187), (1028, 211), (1064, 267), (1044, 256), (1029, 250),
        (1011, 246), (995, 229), (980, 211), (965, 196), (948, 176), (932, 164),
        (915, 188), (900, 207), (886, 227), (871, 248), (851, 258), (837, 269),
        (825, 251),
    ]
    snow_draw.polygon(left_snow, fill=(*palette["snow"], 246))
    snow_draw.polygon(right_snow, fill=(*palette["snow"], 238))
    snow_mask_draw.polygon(left_snow, fill=255)
    snow_mask_draw.polygon(right_snow, fill=255)
    snow_draw.polygon([(617, 210), (658, 145), (679, 118), (702, 142), (670, 174), (645, 226)], fill=(203, 205, 218, 180))
    snow_draw.polygon([(880, 205), (910, 153), (931, 131), (954, 154), (923, 184), (899, 228)], fill=(196, 204, 218, 166))
    canvas = Image.alpha_composite(canvas, snow.filter(ImageFilter.GaussianBlur(1.2)))
    for bounds, count, angles in [
        ((535, 50, 680, 275), 650, (1.9, 2.8)),
        ((670, 50, 800, 275), 580, (.35, 1.1)),
        ((800, 55, 920, 275), 620, (1.9, 2.8)),
        ((910, 55, 1065, 280), 700, (.35, 1.1)),
    ]:
        paint_brushwork(
            canvas, snow_mask, bounds, count,
            [(255, 248, 236), (211, 221, 231), (234, 205, 198), (185, 207, 223)],
            (22, 76), (5, 15), angles,
        )

    snow_brush = Image.new("RGBA", (WIDTH, HEIGHT))
    snow_draw = ImageDraw.Draw(snow_brush)
    for start, segments, color, width in [
        ((563, 252), [(590, 252, 611, 208, 643, 163)], (255, 247, 228), 13),
        ((592, 225), [(622, 188, 641, 151, 663, 120)], (241, 220, 211), 9),
        ((625, 196), [(647, 164, 664, 131, 678, 108)], (255, 250, 238), 8),
        ((839, 246), [(864, 207, 882, 167, 908, 129)], (250, 241, 225), 12),
        ((878, 213), [(899, 176, 914, 144, 931, 118)], (222, 216, 224), 9),
        ((938, 174), [(956, 147, 968, 127, 980, 108)], (255, 249, 235), 8),
    ]:
        snow_draw.line(bezier_points(start, segments), fill=(*color, 174), width=width, joint="curve")
    canvas = Image.alpha_composite(canvas, snow_brush.filter(ImageFilter.GaussianBlur(.7)))

    ridge = bezier_points((-50, 628), [
        (75, 564, 169, 500, 273, 488),
        (385, 476, 442, 536, 530, 560),
        (642, 590, 718, 509, 789, 420),
        (853, 339, 901, 310, 947, 331),
        (1007, 359, 1027, 447, 1077, 476),
        (1141, 515, 1220, 478, 1291, 481),
        (1400, 484, 1485, 520, 1660, 596),
    ])
    ridge_mask = paint_layer(canvas, ridge, (77, 122, 132), (35, 83, 86), 730)

    ridge_light = Image.new("RGBA", (WIDTH, HEIGHT))
    ridge_draw = ImageDraw.Draw(ridge_light)
    ridge_draw.polygon([(754, 480), (813, 398), (861, 350), (908, 326), (944, 335), (905, 354), (868, 395), (833, 446)], fill=(132, 157, 135, 140))
    ridge_draw.polygon([(0, 580), (160, 506), (262, 492), (346, 508), (256, 516), (169, 548), (63, 603)], fill=(69, 116, 113, 132))
    canvas = Image.alpha_composite(canvas, ridge_light)
    mountain_mask = ImageChops.lighter(far_mask, right_mask)
    mountain_mask = ImageChops.subtract(mountain_mask, snow_mask)
    mountain_mask = ImageChops.subtract(mountain_mask, ridge_mask)
    mountain_colors = [(107, 145, 164), (132, 160, 174), (189, 190, 185), (207, 173, 166), (82, 119, 144)]
    for bounds, count, angles in [
        ((240, 55, 740, 590), 2800, (2.05, 2.7)),
        ((645, 65, 1030, 590), 2300, (.4, 1.0)),
        ((860, 75, 1380, 590), 2800, (.4, 1.0)),
    ]:
        paint_brushwork(
            canvas, mountain_mask, bounds, count, mountain_colors,
            (30, 104), (4, 14), angles,
        )
    paint_brushwork(
        canvas, ridge_mask, (0, 300, 1600, 730), 2500,
        [(35, 83, 86), (55, 102, 105), (86, 124, 117), (135, 142, 102), (48, 77, 87)],
        (28, 94), (4, 13), (-.2, .2),
    )

    lower = bezier_points((-40, 702), [
        (98, 638, 221, 600, 348, 610),
        (481, 622, 547, 676, 679, 679),
        (809, 682, 898, 626, 1001, 600),
        (1140, 565, 1272, 591, 1380, 633),
        (1474, 667, 1544, 696, 1660, 696),
    ])
    paint_layer(canvas, lower, (76, 110, 67), (47, 91, 47), 900)

    field_ridge = bezier_points((-45, 751), [
        (101, 685, 229, 649, 365, 670),
        (494, 691, 588, 741, 719, 744),
        (842, 748, 932, 702, 1031, 669),
        (1160, 625, 1285, 624, 1411, 664),
        (1500, 693, 1570, 726, 1660, 729),
    ])
    field_mask = paint_layer(canvas, field_ridge, palette["field"], palette["grass"], 900)

    village = Image.new("RGBA", (WIDTH, HEIGHT))
    village_draw = ImageDraw.Draw(village)
    village_draw.polygon([(140, 591), (198, 574), (324, 585), (327, 669), (139, 673)], fill=(190, 92, 42, 255))
    village_draw.polygon([(124, 598), (218, 526), (244, 517), (358, 591), (345, 604), (235, 548), (145, 612)], fill=(96, 65, 49, 255))
    village_draw.polygon([(160, 603), (205, 590), (250, 593), (249, 609), (204, 606), (160, 619)], fill=(222, 143, 59, 255))
    village_draw.rectangle((166, 628, 213, 661), fill=(53, 65, 59, 255))
    village_draw.rectangle((266, 618, 290, 670), fill=(73, 71, 58, 255))
    village_draw.polygon([(347, 629), (405, 614), (506, 622), (506, 688), (346, 691)], fill=(181, 87, 43, 255))
    village_draw.polygon([(331, 635), (408, 574), (430, 568), (534, 634), (521, 643), (422, 600), (351, 650)], fill=(89, 64, 51, 255))
    village_draw.rectangle((367, 650, 408, 679), fill=(53, 68, 64, 255))
    village_draw.rectangle((455, 645, 477, 688), fill=(70, 71, 60, 255))
    for x, y, length in [(140, 584, 193), (158, 575, 167), (350, 628, 177), (371, 615, 146)]:
        village_draw.line((x, y, x + length, y + 52), fill=(199, 157, 104, 185), width=3)
    village_draw.line((213, 646, 213, 682), fill=(66, 46, 37, 255), width=9)
    village_draw.line((421, 668, 421, 702), fill=(66, 46, 37, 255), width=8)
    trees = Image.new("RGBA", (WIDTH, HEIGHT))
    tree_draw = ImageDraw.Draw(trees)
    for x, y, scale in [(83, 576, 1.08), (352, 581, .86), (557, 561, 1.08), (1300, 580, .8)]:
        trunk_bottom = y + int(111 * scale)
        tree_draw.line((x, trunk_bottom, x + 3, y + 24), fill=(71, 54, 41, 245), width=max(5, int(9 * scale)))
        for dx, dy in [(-23, 45), (24, 40), (-39, 71), (38, 72), (0, 19)]:
            tree_draw.line((x + 2, y + 63 * scale, x + dx * scale, y + dy * scale), fill=(75, 58, 42, 220), width=max(3, int(6 * scale)))
        for i in range(48):
            angle = random.random() * 6.283
            radius = (random.random() ** .55) * 55 * scale
            cx = x + math.cos(angle) * radius
            cy = y + 49 * scale + math.sin(angle) * radius * .72
            width = random.randint(8, 22) * scale
            height = random.randint(10, 23) * scale
            base_color = palette["tree"] if random.random() > .34 else palette["tree_light"]
            shade = random.randint(-18, 19)
            color = tuple(max(0, min(255, c + shade)) for c in base_color)
            tree_draw.ellipse((cx - width, cy - height, cx + width, cy + height), fill=(*color, random.randint(170, 235)))
    canvas = Image.alpha_composite(canvas, trees.filter(ImageFilter.GaussianBlur(.65)))
    canvas = Image.alpha_composite(canvas, village)

    field_texture = Image.new("RGBA", (WIDTH, HEIGHT))
    field_draw = ImageDraw.Draw(field_texture)
    for start, segments, color, width in [
        ((-45, 767), [(94, 712, 214, 716, 332, 751), (452, 777, 554, 835, 680, 835), (820, 832, 929, 780, 1040, 755), (1165, 728, 1330, 747, 1595, 804)], palette["sunlit"], 10),
        ((-40, 817), [(100, 774, 225, 775, 353, 805), (475, 834, 573, 872, 700, 869), (833, 864, 945, 823, 1057, 799), (1189, 771, 1355, 791, 1595, 844)], palette["field"], 8),
        ((-35, 868), [(117, 825, 244, 830, 373, 858), (493, 883, 599, 905, 722, 899), (855, 890, 964, 850, 1075, 833), (1211, 810, 1370, 830, 1595, 881)], palette["sunlit"], 6),
    ]:
        field_draw.line(bezier_points(start, segments), fill=(*color, 178), width=width, joint="curve")
    alpha = ImageChops.multiply(field_texture.getchannel("A"), field_mask)
    field_texture.putalpha(alpha)
    canvas = Image.alpha_composite(canvas, field_texture)
    grain = Image.effect_noise((WIDTH, HEIGHT), 36).convert("L")
    dark_grain = Image.new("RGBA", (WIDTH, HEIGHT), (61, 52, 45, 0))
    dark_grain.putalpha(grain.point(lambda value: max(0, min(23, (value - 105) // 5))))
    canvas = Image.alpha_composite(canvas, dark_grain)
    return canvas.convert("RGB")


def main():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    for season, palette in SEASONS.items():
        image = mountain_scene(season, palette)
        image.save(OUTPUT / f"landscape-{season}.webp", "WEBP", quality=91, method=6)
        print(f"Generated landscape-{season}.webp")


if __name__ == "__main__":
    main()
