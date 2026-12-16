"""Draws the exercise pictures and writes the graphics catalog (grafiken/uebungsbilder.json).

Every picture uses the same kit so new ones match: a side view on a 300 x 180 canvas, equipment in
dark grey, the start position in light grey, the end position in orange, and a dashed arrow from the
start to the end of the moving point. Run:  python grafiken/zeichnen.py [contact-sheet.html]
"""
import json
import urllib.parse
import math
import sys
from pathlib import Path

W, H = 300, 180
BG = '#1c1f24'
GEAR = '#3d424a'
START = '#7a8088'
END = '#ff6a2b'
ARROW = '#eef0f2'
LIMB = 7      # stroke width of arms, legs and torso
HEAD = 11     # head radius


def f(n):
    return f'{n:g}'


def line(points, color, width=LIMB, opacity=1):
    pts = ' '.join(f'{f(x)},{f(y)}' for x, y in points)
    op = f' opacity="{opacity}"' if opacity != 1 else ''
    return f'<polyline points="{pts}" fill="none" stroke="{color}" stroke-width="{width}" stroke-linecap="round" stroke-linejoin="round"{op}/>'


def circle(c, r, color, opacity=1):
    op = f' opacity="{opacity}"' if opacity != 1 else ''
    return f'<circle cx="{f(c[0])}" cy="{f(c[1])}" r="{f(r)}" fill="{color}"{op}/>'


def rect(x, y, w, h, color=GEAR, rx=4, opacity=1):
    op = f' opacity="{opacity}"' if opacity != 1 else ''
    return f'<rect x="{f(x)}" y="{f(y)}" width="{f(w)}" height="{f(h)}" rx="{rx}" fill="{color}"{op}/>'


def gear_line(points, width=6):
    return line(points, GEAR, width)


def dumbbell(c, color, opacity=1):
    x, y = c
    return (line([(x - 9, y), (x + 9, y)], color, 3, opacity)
            + f'<rect x="{f(x - 13)}" y="{f(y - 6)}" width="5" height="12" rx="1.5" fill="{color}" opacity="{opacity}"/>'
            + f'<rect x="{f(x + 8)}" y="{f(y - 6)}" width="5" height="12" rx="1.5" fill="{color}" opacity="{opacity}"/>')


def handle(c, color, opacity=1):
    return circle(c, 5, color, opacity)


def pose(p, color, opacity=1):
    """p: {'head': (x, y), 'lines': [[points...], ...], 'extras': [fn(color, opacity) -> svg]}"""
    out = ''.join(line(seg, color, LIMB, opacity) for seg in p['lines'])
    out += circle(p['head'], HEAD, color, opacity)
    out += ''.join(e(color, opacity) for e in p.get('extras', []))
    return out


def arrow(a, b, bend=18):
    """Dashed curved arrow from a to b, bent to the left of the direction of travel."""
    (x1, y1), (x2, y2) = a, b
    dx, dy = x2 - x1, y2 - y1
    d = math.hypot(dx, dy) or 1
    ux, uy = dx / d, dy / d
    sx, sy = x1 + ux * 12, y1 + uy * 12          # keep clear of the hands
    ex, ey = x2 - ux * 12, y2 - uy * 12
    cx, cy = (sx + ex) / 2 + uy * bend, (sy + ey) / 2 - ux * bend
    tx, ty = ex - cx, ey - cy                    # tangent at the end
    t = math.hypot(tx, ty) or 1
    tx, ty = tx / t, ty / t
    head = [(ex - tx * 8 - ty * 5, ey - ty * 8 + tx * 5), (ex, ey), (ex - tx * 8 + ty * 5, ey - ty * 8 - tx * 5)]
    path = f'<path d="M{f(sx)} {f(sy)} Q{f(cx)} {f(cy)} {f(ex)} {f(ey)}" fill="none" stroke="{ARROW}" stroke-width="2.5" stroke-dasharray="4 5"/>'
    return path + line(head, ARROW, 2.5)


def picture(gear, start, end, move=None, bend=18):
    parts = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}">', rect(0, 0, W, H, BG, 12)]
    parts += gear
    if start:
        parts.append(pose(start, START, 0.75))
    parts.append(pose(end, END))
    if move:
        parts.append(arrow(move[0], move[1], bend))
    parts.append('</svg>')
    return ''.join(parts)


def rot(points, c, deg):
    """Rotates points around c; positive degrees lean a right-facing figure forward."""
    a = math.radians(deg)
    ca, sa = math.cos(a), math.sin(a)
    return [(round(c[0] + (x - c[0]) * ca - (y - c[1]) * sa, 1), round(c[1] + (x - c[0]) * sa + (y - c[1]) * ca, 1)) for x, y in points]


def seat(x1, x2, y, back_x=None, back_top=None):
    """Seat cushion, post and optional backrest."""
    g = [rect(x1, y, x2 - x1, 7), gear_line([((x1 + x2) / 2, y + 7), ((x1 + x2) / 2, 168)], 5), gear_line([(x1 - 6, 168), (x2 + 6, 168)], 5)]
    if back_x is not None:
        g.append(rect(back_x - 7, back_top, 7, y - back_top + 4))
    return g


HX_HIP = (150, 124)


def crunch(d, pts):
    """Crunch pose: d = 0 upright, d = 1 rolled in (lower back 18 degrees, upper back 30 more)."""
    if not d:
        return pts
    mid = rot([(136, 96)], (136, 124), 18)[0]
    return [rot([p], (136, 124), 18)[0] if p[1] >= 96 else rot(rot([p], (136, 124), 18), mid, 30)[0] for p in pts]


def joint(a, b, la, lb, side=1):
    """Knee or elbow: the point la from a and lb from b; side picks which of the two solutions."""
    dx, dy = b[0] - a[0], b[1] - a[1]
    d = math.hypot(dx, dy)
    ux, uy = dx / d, dy / d
    x = (la * la - lb * lb + d * d) / (2 * d)
    h = math.sqrt(max(la * la - x * x, 0))
    return (round(a[0] + ux * x - uy * h * side, 1), round(a[1] + uy * x + ux * h * side, 1))


def roll(pts, hip, split_y, a1, a2):
    """Rolls the upper body in: everything leans a1 around the hip, the part above split_y a2 more."""
    mid = rot([(hip[0], split_y)], hip, a1)[0]
    return [rot([q], hip, a1)[0] if q[1] >= split_y else rot(rot([q], hip, a1), mid, a2)[0] for q in pts]


def vdumbbell(c, color, opacity=1):
    """Dumbbell seen from the front: handle upright between the hands."""
    x, y = c
    return (line([(x, y - 8), (x, y + 8)], color, 3, opacity)
            + f'<rect x="{f(x - 6)}" y="{f(y - 12)}" width="12" height="5" rx="1.5" fill="{color}" opacity="{opacity}"/>'
            + f'<rect x="{f(x - 6)}" y="{f(y + 7)}" width="12" height="5" rx="1.5" fill="{color}" opacity="{opacity}"/>')


def floor(x1=90, x2=220):
    return gear_line([(x1, 168), (x2, 168)], 5)


D = {}

# Bankdrücken Gerät: seated chest press, handles from chest forward
D['bankdruecken-geraet'] = picture(
    seat(96, 150, 124, 96, 46),
    {'head': (110, 46), 'lines': [[(112, 120), (110, 62)], [(110, 64), (92, 82), (128, 70)], [(112, 120), (150, 121), (158, 160)]], 'extras': [lambda c, o: handle((132, 70), c, o)]},
    {'head': (110, 46), 'lines': [[(112, 120), (110, 62)], [(110, 64), (146, 68), (182, 68)], [(112, 120), (150, 121), (158, 160)]], 'extras': [lambda c, o: handle((186, 68), c, o)]},
    ((132, 70), (186, 68)), -14)

# Beinpresse: reclined seat, legs push the plate from about 90 degrees to almost straight
D['beinpresse'] = picture(
    [gear_line([(64, 64), (100, 132)], 8), rect(100, 128, 34, 7), gear_line([(116, 135), (116, 168)], 5), gear_line([(70, 168), (250, 168)], 5), gear_line([(178, 150), (262, 112)], 5)],
    {'head': (66, 52), 'lines': [[(110, 124), (76, 68)], [(82, 78), (98, 104), (114, 118)], [(110, 124), (140, 90), (170, 116)]], 'extras': [lambda c, o: line([(176, 96), (170, 136)], c, 5, o)]},
    {'head': (66, 52), 'lines': [[(110, 124), (76, 68)], [(82, 78), (98, 104), (114, 118)], [(110, 124), (164, 108), (214, 100)]], 'extras': [lambda c, o: line([(220, 80), (214, 120)], c, 5, o)]},
    ((176, 112), (218, 100)), 16)

# Latzug: bar from overhead to the upper chest, elbows pull down
D['latzug'] = picture(
    seat(110, 160, 128) + [rect(156, 112, 24, 7)],
    {'head': (132, 52), 'lines': [[(132, 124), (132, 68)], [(132, 70), (126, 42), (124, 16)], [(132, 124), (172, 125), (174, 162)]], 'extras': [lambda c, o: line([(104, 14), (146, 14)], c, 4, o)]},
    {'head': (132, 52), 'lines': [[(132, 124), (132, 68)], [(132, 70), (116, 94), (144, 74)], [(132, 124), (172, 125), (174, 162)]], 'extras': [lambda c, o: line([(124, 74), (166, 74)], c, 4, o), lambda c, o: line([(130, 6), (145, 72)], c, 1.5, o)]},
    ((112, 20), (112, 70)), 0)

# Beinbeugen sitzend: thigh fixed, lower leg swings from straight to bent
D['beinbeugen-sitzend'] = picture(
    seat(92, 166, 122, 92, 48) + [rect(136, 102, 34, 7)],
    {'head': (106, 46), 'lines': [[(110, 118), (108, 62)], [(108, 64), (118, 92), (132, 112)], [(110, 118), (166, 118), (220, 120)]], 'extras': [lambda c, o: circle((216, 129), 7, c, o)]},
    {'head': (106, 46), 'lines': [[(110, 118), (108, 62)], [(108, 64), (118, 92), (132, 112)], [(110, 118), (166, 118), (160, 168)]], 'extras': [lambda c, o: circle((170, 162), 7, c, o)]},
    ((214, 136), (176, 164)), -22)

# Seitheben Maschine: front view, arms lift from the sides to shoulder height
D['seitheben-maschine'] = picture(
    [rect(118, 120, 64, 7), gear_line([(150, 127), (150, 168)], 5), gear_line([(116, 168), (184, 168)], 5)],
    {'head': (150, 34), 'lines': [[(150, 50), (150, 118)], [(150, 56), (128, 58), (124, 86), (122, 112)], [(150, 56), (172, 58), (176, 86), (178, 112)], [(140, 120), (138, 164)], [(160, 120), (162, 164)]],
     'extras': [lambda c, o: circle((124, 86), 6, c, o), lambda c, o: circle((176, 86), 6, c, o)]},
    {'head': (150, 34), 'lines': [[(150, 50), (150, 118)], [(150, 56), (128, 58), (100, 58), (76, 58)], [(150, 56), (172, 58), (200, 58), (224, 58)], [(140, 120), (138, 164)], [(160, 120), (162, 164)]],
     'extras': [lambda c, o: circle((100, 58), 6, c, o), lambda c, o: circle((200, 58), 6, c, o)]},
    ((114, 108), (82, 66)), -18)

# Trizeps Maschine: upper arm rests on the pad, forearm extends, elbow stays put
D['trizeps-maschine'] = picture(
    seat(96, 150, 124, 96, 48) + [gear_line([(116, 77), (148, 99)], 7)],
    {'head': (112, 48), 'lines': [[(114, 120), (112, 64)], [(112, 66), (142, 88), (132, 62)], [(114, 120), (152, 121), (160, 160)]], 'extras': [lambda c, o: handle((130, 58), c, o)]},
    {'head': (112, 48), 'lines': [[(114, 120), (112, 64)], [(112, 66), (142, 88), (184, 100)], [(114, 120), (152, 121), (160, 160)]], 'extras': [lambda c, o: handle((188, 101), c, o)]},
    ((136, 54), (188, 92)), -24)

# Bizepscurls KH: standing, dumbbell from the thigh to the shoulder, elbow at the side
D['bizepscurls-kh'] = picture(
    [gear_line([(100, 168), (200, 168)], 5)],
    {'head': (150, 36), 'lines': [[(150, 104), (150, 52)], [(150, 56), (150, 82), (152, 110)], [(150, 104), (152, 136), (150, 164)]], 'extras': [lambda c, o: dumbbell((152, 114), c, o)]},
    {'head': (150, 36), 'lines': [[(150, 104), (150, 52)], [(150, 56), (150, 82), (170, 60)], [(150, 104), (152, 136), (150, 164)]], 'extras': [lambda c, o: dumbbell((172, 56), c, o)]},
    ((166, 112), (180, 66)), 18)

# Hyperextensions (Hammer Strength, seated): upright with the roller behind the back, lean back from the hip
D['hyperextensions'] = picture(
    [rect(124, 128, 52, 7), gear_line([(150, 135), (150, 168)], 5), gear_line([(112, 168), (214, 168)], 5), rect(188, 158, 24, 7)],
    *[{'head': rot([(150, 48)], HX_HIP, d)[0],
       'lines': [rot([(150, 124), (150, 66)], HX_HIP, d), rot([(150, 70), (165, 84)], HX_HIP, d), [(150, 124), (190, 126), (198, 158)]],
       'extras': [lambda c, o, d=d: circle(rot([(135, 84)], HX_HIP, d)[0], 9, c, o)]}
      for d in (0, -40)],
    (rot([(150, 34)], HX_HIP, 0)[0], rot([(150, 34)], HX_HIP, -40)[0]), -16)

# Schrägbank KH: incline bench, dumbbells from the chest up over the chest
D['schraegbank-kh'] = picture(
    [gear_line([(92, 68), (152, 128)], 9), rect(148, 124, 40, 7), gear_line([(168, 131), (168, 168)], 5), gear_line([(120, 168), (210, 168)], 5)],
    {'head': (92, 60), 'lines': [[(150, 120), (104, 76)], [(106, 80), (108, 108), (128, 92)], [(150, 120), (190, 118), (204, 162)]], 'extras': [lambda c, o: dumbbell((130, 88), c, o)]},
    {'head': (92, 60), 'lines': [[(150, 120), (104, 76)], [(106, 80), (124, 60), (140, 40)], [(150, 120), (190, 118), (204, 162)]], 'extras': [lambda c, o: dumbbell((142, 36), c, o)]},
    ((136, 98), (152, 44)), -16)

# Rudern Seilzug eng: seated, handle from arms' length to the belly
D['rudern-seilzug-eng'] = picture(
    [rect(76, 140, 66, 7), gear_line([(70, 168), (250, 168)], 5), gear_line([(196, 112), (196, 152)], 6), gear_line([(244, 100), (244, 168)], 6), circle((244, 104), 6, GEAR)],
    {'head': (114, 66), 'lines': [[(110, 138), (113, 82)], [(113, 86), (146, 94), (176, 98)], [(110, 138), (152, 116), (192, 134)]], 'extras': [lambda c, o: handle((180, 98), c, o), lambda c, o: line([(184, 98), (240, 104)], c, 1.5, o)]},
    {'head': (110, 66), 'lines': [[(110, 138), (110, 82)], [(110, 86), (90, 106), (126, 110)], [(110, 138), (152, 116), (192, 134)]], 'extras': [lambda c, o: handle((130, 110), c, o), lambda c, o: line([(134, 110), (240, 104)], c, 1.5, o)]},
    ((176, 88), (134, 100)), 14)

# KH-Kniebeugen: dumbbells at the sides, down until the thighs are about level
D['kh-kniebeugen'] = picture(
    [gear_line([(90, 168), (220, 168)], 5)],
    {'head': (156, 34), 'lines': [[(156, 102), (156, 50)], [(156, 54), (156, 80), (156, 100)], [(156, 102), (158, 134), (160, 164)]], 'extras': [lambda c, o: dumbbell((156, 104), c, o)]},
    {'head': (175, 72), 'lines': [[(136, 130), (166, 87)], [(166, 91), (166, 110), (166, 124)], [(136, 130), (174, 138), (160, 164)]], 'extras': [lambda c, o: dumbbell((166, 127), c, o)]},
    ((126, 40), (124, 116)), 12)

# Schulterdrücken Maschine: seated, handles from shoulder height overhead
D['schulterdruecken-maschine'] = picture(
    seat(116, 166, 124, 116, 44),
    {'head': (130, 46), 'lines': [[(132, 120), (130, 62)], [(130, 64), (148, 86), (146, 58)], [(132, 120), (168, 121), (174, 160)]], 'extras': [lambda c, o: handle((146, 54), c, o)]},
    {'head': (130, 46), 'lines': [[(132, 120), (130, 62)], [(130, 64), (140, 38), (142, 12)], [(132, 120), (168, 121), (174, 160)]], 'extras': [lambda c, o: handle((142, 10), c, o)]},
    ((160, 52), (156, 14)), 10)

# Beinstrecken: pad at the lower shin, leg from bent to straight
D['beinstrecken'] = picture(
    seat(92, 166, 122, 92, 48),
    {'head': (106, 46), 'lines': [[(110, 118), (108, 62)], [(108, 64), (118, 92), (132, 112)], [(110, 118), (162, 118), (164, 162)]], 'extras': [lambda c, o: circle((174, 150), 7, c, o)]},
    {'head': (106, 46), 'lines': [[(110, 118), (108, 62)], [(108, 64), (118, 92), (132, 112)], [(110, 118), (162, 118), (216, 116)]], 'extras': [lambda c, o: circle((208, 106), 7, c, o)]},
    ((182, 156), (214, 128)), 18)

# Scott Curls: upper arm on the sloped pad, hand from almost straight to shoulder height
D['scott-curls'] = picture(
    seat(94, 144, 128) + [gear_line([(126, 80), (166, 108)], 8), gear_line([(166, 108), (166, 168)], 5)],
    {'head': (114, 52), 'lines': [[(112, 124), (114, 68)], [(114, 70), (156, 98), (184, 126)], [(112, 124), (150, 126), (154, 162)]], 'extras': [lambda c, o: handle((188, 130), c, o)]},
    {'head': (114, 52), 'lines': [[(112, 124), (114, 68)], [(114, 70), (156, 98), (150, 66)], [(112, 124), (150, 126), (154, 162)]], 'extras': [lambda c, o: handle((149, 61), c, o)]},
    ((196, 122), (160, 60)), 26)

# Trizeps Seil: standing at the cable, rope from chest height down, elbows at the body
D['trizeps-seil'] = picture(
    [gear_line([(100, 168), (200, 168)], 5), gear_line([(196, 4), (196, 168)], 6), circle((190, 10), 6, GEAR)],
    {'head': (140, 34), 'lines': [[(140, 102), (140, 50)], [(140, 54), (144, 82), (164, 62)], [(140, 102), (142, 134), (140, 164)]], 'extras': [lambda c, o: line([(162, 58), (170, 66)], c, 4, o), lambda c, o: line([(166, 58), (188, 12)], c, 1.5, o)]},
    {'head': (140, 34), 'lines': [[(140, 102), (140, 50)], [(140, 54), (144, 82), (154, 112)], [(140, 102), (142, 134), (140, 164)]], 'extras': [lambda c, o: line([(150, 116), (160, 118)], c, 4, o), lambda c, o: line([(154, 112), (188, 12)], c, 1.5, o)]},
    ((176, 70), (166, 114)), -12)

# Crunch Gerät: seated, chest pad in front, roll the upper body in from the belly
D['crunch-geraet'] = picture(
    seat(124, 178, 128, 128, 52),
    *[{'head': crunch(d, [(136, 48)])[0],
       'lines': [crunch(d, [(136, 124), (136, 96), (136, 66)]), crunch(d, [(136, 70), (151, 77), (147, 57)]), [(136, 124), (176, 126), (180, 162)]],
       'extras': [lambda c, o, d=d: circle(crunch(d, [(148, 55)])[0], 5, c, o)]}
      for d in (0, 1)],
    (crunch(0, [(136, 34)])[0], crunch(1, [(136, 34)])[0]), -20)

# Laufband: one picture is enough; upright walk on the incline without holding on
D['laufband-steigung'] = picture(
    [gear_line([(60, 150), (242, 124)], 8), gear_line([(232, 126), (246, 60)], 5), rect(236, 50, 30, 12), gear_line([(70, 150), (70, 168)], 5), gear_line([(232, 126), (232, 168)], 5)],
    None,
    {'head': (154, 26), 'lines': [[(150, 92), (152, 42)], [(152, 46), (162, 66), (174, 80)], [(152, 46), (142, 66), (132, 80)], [(150, 92), (168, 114), (180, 132)], [(150, 92), (138, 118), (122, 140)]]},
    None)

# ---------- substitute exercises (descriptions from the Fitnesscoach, 7.12.2026) ----------

# KH-Bankdrücken flach: lying on a flat bench, dumbbells from the chest straight up
D['kh-bankdruecken-flach'] = picture(
    [rect(70, 118, 120, 7), gear_line([(96, 125), (96, 168)], 5), gear_line([(170, 125), (170, 168)], 5), floor(70, 230)],
    {'head': (82, 106), 'lines': [[(98, 112), (168, 112)], [(104, 112), (112, 132), (122, 104)], [(168, 112), (200, 106), (206, 164)]], 'extras': [lambda c, o: dumbbell((123, 100), c, o)]},
    {'head': (82, 106), 'lines': [[(98, 112), (168, 112)], [(104, 112), (107, 86), (110, 62)], [(168, 112), (200, 106), (206, 164)]], 'extras': [lambda c, o: dumbbell((110, 58), c, o)]},
    ((136, 100), (128, 58)), -16)

# Hackenschmidt-Kniebeuge: back on the sloped sled, feet forward on the platform, down until the thighs are level
HK_FOOT, HK_D, HK_N = (226, 152), (-0.574, -0.819), (-0.819, 0.574)


def hack(hip):
    at = lambda k: (round(hip[0] + k * HK_D[0], 1), round(hip[1] + k * HK_D[1], 1))
    sh, hd = at(52), at(70)
    kn = joint(hip, HK_FOOT, 32, 31, -1)
    pad = (round(sh[0] + 5, 1), round(sh[1] - 3, 1))
    return {'head': hd, 'lines': [[hip, sh], [hip, kn, HK_FOOT], [sh, (round(sh[0] + 16, 1), round(sh[1] + 12, 1)), (round(sh[0] + 8, 1), sh[1])]],
            'extras': [lambda c, o: circle(pad, 6, c, o)]}


HK_START, HK_END = (187.4, 102), (200, 120)
HK_RAIL = (HK_START[0] + 12 * HK_N[0], HK_START[1] + 12 * HK_N[1])
D['hackenschmidt-kniebeuge'] = picture(
    [gear_line([(HK_RAIL[0] - 50 * HK_D[0], HK_RAIL[1] - 50 * HK_D[1]), (HK_RAIL[0] + 115 * HK_D[0], HK_RAIL[1] + 115 * HK_D[1])], 8),
     gear_line([(208, 160), (246, 153)], 7), floor(110, 250)],
    hack(HK_START), hack(HK_END),
    ((172, 36), (186, 58)), -10)

# Latzug Maschine: separate handles on levers, from overhead down to the upper chest
D['latzug-maschine'] = picture(
    seat(110, 160, 128) + [rect(156, 112, 24, 7), gear_line([(88, 168), (88, 6), (112, 6)], 6)],
    {'head': (132, 52), 'lines': [[(132, 124), (132, 68)], [(132, 70), (130, 42), (128, 18)], [(132, 124), (172, 125), (174, 162)]],
     'extras': [lambda c, o: handle((128, 14), c, o), lambda c, o: line([(124, 14), (106, 8)], c, 4, o)]},
    {'head': (132, 52), 'lines': [[(132, 124), (132, 68)], [(132, 70), (118, 94), (142, 76)], [(132, 124), (172, 125), (174, 162)]],
     'extras': [lambda c, o: handle((146, 74), c, o), lambda c, o: line([(142, 72), (106, 8)], c, 4, o)]},
    ((160, 20), (160, 66)), 0)

# Beinbeugen liegend: face down, pad over the heels, heels towards the bottom
D['beinbeugen-liegend'] = picture(
    [rect(56, 112, 140, 7), gear_line([(80, 119), (80, 168)], 5), gear_line([(176, 119), (176, 168)], 5), floor(60, 250)],
    {'head': (70, 100), 'lines': [[(86, 106), (150, 108)], [(88, 108), (90, 132)], [(150, 108), (196, 108), (232, 108)]], 'extras': [lambda c, o: circle((230, 99), 7, c, o)]},
    {'head': (70, 100), 'lines': [[(86, 106), (150, 108)], [(88, 108), (90, 132)], [(150, 108), (196, 108), (186, 76)]], 'extras': [lambda c, o: circle((176, 80), 7, c, o)]},
    ((242, 92), (196, 64)), -22)

# Seitheben KH: front view, dumbbells from the thighs out to shoulder height
D['seitheben-kh'] = picture(
    [floor(100, 200)],
    {'head': (150, 34), 'lines': [[(150, 50), (150, 116)], [(150, 56), (130, 60), (126, 86), (124, 108)], [(150, 56), (170, 60), (174, 86), (176, 108)], [(150, 116), (138, 164)], [(150, 116), (162, 164)]],
     'extras': [lambda c, o: vdumbbell((124, 110), c, o), lambda c, o: vdumbbell((176, 110), c, o)]},
    {'head': (150, 34), 'lines': [[(150, 50), (150, 116)], [(150, 56), (128, 58), (104, 62), (82, 60)], [(150, 56), (172, 58), (196, 62), (218, 60)], [(150, 116), (138, 164)], [(150, 116), (162, 164)]],
     'extras': [lambda c, o: vdumbbell((80, 60), c, o), lambda c, o: vdumbbell((220, 60), c, o)]},
    ((114, 108), (84, 76)), -18)

# Trizeps Kabel Stange: bar from chest height down to the thighs, elbows at the body
D['trizeps-kabel-stange'] = picture(
    [floor(100, 200), gear_line([(196, 4), (196, 168)], 6), circle((190, 10), 6, GEAR)],
    {'head': (140, 34), 'lines': [[(140, 102), (140, 50)], [(140, 54), (144, 82), (164, 62)], [(140, 102), (142, 134), (140, 164)]], 'extras': [lambda c, o: handle((166, 60), c, o), lambda c, o: line([(166, 60), (188, 12)], c, 1.5, o)]},
    {'head': (140, 34), 'lines': [[(140, 102), (140, 50)], [(140, 54), (144, 82), (154, 112)], [(140, 102), (142, 134), (140, 164)]], 'extras': [lambda c, o: handle((156, 114), c, o), lambda c, o: line([(156, 114), (188, 12)], c, 1.5, o)]},
    ((178, 70), (168, 114)), -12)

# Bizepscurls Kabel: low pulley, bar from the thighs to the shoulders
D['bizepscurls-kabel'] = picture(
    [floor(100, 210), gear_line([(202, 96), (202, 168)], 6), circle((196, 160), 6, GEAR)],
    {'head': (150, 36), 'lines': [[(150, 104), (150, 52)], [(150, 56), (150, 82), (154, 110)], [(150, 104), (152, 136), (150, 164)]], 'extras': [lambda c, o: handle((156, 112), c, o), lambda c, o: line([(156, 112), (194, 160)], c, 1.5, o)]},
    {'head': (150, 36), 'lines': [[(150, 104), (150, 52)], [(150, 56), (150, 82), (170, 60)], [(150, 104), (152, 136), (150, 164)]], 'extras': [lambda c, o: handle((172, 58), c, o), lambda c, o: line([(172, 58), (194, 160)], c, 1.5, o)]},
    ((170, 110), (182, 66)), 16)

# Rumänisches Kreuzheben KH: hips back, straight back leans forward, dumbbells close to the legs
D['rumaenisches-kreuzheben-kh'] = picture(
    [floor(90, 230)],
    {'head': (150, 34), 'lines': [[(150, 102), (150, 50)], [(150, 54), (151, 80), (153, 104)], [(150, 102), (155, 134), (150, 164)]], 'extras': [lambda c, o: dumbbell((154, 108), c, o)]},
    {'head': (189, 78), 'lines': [[(126, 108), (173, 86)], [(173, 90), (170, 114), (166, 136)], [(126, 108), (143, 136), (150, 164)]], 'extras': [lambda c, o: dumbbell((166, 140), c, o)]},
    ((166, 30), (204, 70)), 20)

# Schrägbank Maschine: seated on the incline, handles from the upper chest up and forward
D['schraegbank-maschine'] = picture(
    [gear_line([(92, 68), (152, 128)], 9), rect(148, 124, 40, 7), gear_line([(168, 131), (168, 168)], 5), floor(70, 210), gear_line([(76, 168), (76, 30)], 6)],
    {'head': (92, 60), 'lines': [[(150, 120), (104, 76)], [(106, 80), (108, 108), (128, 90)], [(150, 120), (190, 118), (204, 162)]], 'extras': [lambda c, o: handle((132, 88), c, o)]},
    {'head': (92, 60), 'lines': [[(150, 120), (104, 76)], [(106, 80), (126, 62), (146, 44)], [(150, 120), (190, 118), (204, 162)]], 'extras': [lambda c, o: handle((150, 41), c, o)]},
    ((142, 96), (158, 50)), -16)

# Rudern Maschine brustgestützt: chest on the pad, handles from arms' length back beside the body
D['rudern-maschine-brustgestuetzt'] = picture(
    seat(98, 146, 128) + [rect(133, 62, 7, 50), gear_line([(136, 112), (136, 128)], 5), gear_line([(214, 168), (214, 56)], 6)],
    {'head': (129, 50), 'lines': [[(120, 124), (128, 66)], [(128, 70), (158, 74), (188, 78)], [(120, 124), (160, 128), (166, 162)]], 'extras': [lambda c, o: handle((192, 78), c, o)]},
    {'head': (129, 50), 'lines': [[(120, 124), (128, 66)], [(128, 70), (102, 86), (130, 92)], [(120, 124), (160, 128), (166, 162)]], 'extras': [lambda c, o: handle((134, 92), c, o)]},
    ((190, 66), (152, 86)), 14)

# KH-Schulterdrücken sitzend: steep backrest, dumbbells from shoulder height overhead
D['kh-schulterdruecken-sitzend'] = picture(
    seat(116, 166, 124, 116, 44),
    {'head': (130, 46), 'lines': [[(132, 120), (130, 62)], [(130, 64), (148, 86), (146, 58)], [(132, 120), (168, 121), (174, 160)]], 'extras': [lambda c, o: dumbbell((146, 54), c, o)]},
    {'head': (130, 46), 'lines': [[(132, 120), (130, 62)], [(130, 64), (140, 38), (142, 16)], [(132, 120), (168, 121), (174, 160)]], 'extras': [lambda c, o: dumbbell((142, 12), c, o)]},
    ((166, 52), (162, 16)), 10)

# Bulgarische Split-Kniebeuge: rear foot on the bench, front knee to about 90 degrees
BS_FOOT = (104, 116)
D['bulgarische-split-kniebeuge'] = picture(
    [rect(62, 120, 54, 7), gear_line([(89, 127), (89, 168)], 5), floor(60, 220)],
    {'head': (158, 34), 'lines': [[(158, 102), (158, 50)], [(158, 54), (159, 78), (160, 100)], [(158, 102), (168, 133), (172, 164)], [(158, 102), joint((158, 102), BS_FOOT, 32, 32, -1), BS_FOOT]],
     'extras': [lambda c, o: dumbbell((160, 104), c, o)]},
    {'head': (146, 64), 'lines': [[(144, 132), (146, 80)], [(146, 84), (148, 106), (150, 126)], [(144, 132), (176, 132), (172, 164)], [(144, 132), joint((144, 132), BS_FOOT, 32, 32, -1), BS_FOOT]],
     'extras': [lambda c, o: dumbbell((150, 128), c, o)]},
    ((190, 36), (186, 74)), 12)

# Scott Curls KH einarmig: one dumbbell, upper arm on the sloped pad
D['scott-curls-kh-einarmig'] = picture(
    seat(94, 144, 128) + [gear_line([(126, 80), (166, 108)], 8), gear_line([(166, 108), (166, 168)], 5)],
    {'head': (114, 52), 'lines': [[(112, 124), (114, 68)], [(114, 70), (156, 98), (184, 126)], [(112, 124), (150, 126), (154, 162)]], 'extras': [lambda c, o: dumbbell((188, 130), c, o)]},
    {'head': (114, 52), 'lines': [[(112, 124), (114, 68)], [(114, 70), (156, 98), (150, 66)], [(112, 124), (150, 126), (154, 162)]], 'extras': [lambda c, o: dumbbell((149, 61), c, o)]},
    ((198, 120), (162, 58)), 26)

# Kabel-Crunch kniend: rope behind the head, hips still, roll the upper body down towards the knees
KC_HIP = (146, 130)


def kc(a1, a2):
    r = lambda pts: roll(pts, KC_HIP, 104, a1, a2)
    hand = r([(152, 58)])[0]
    return {'head': r([(146, 62)])[0], 'lines': [r([(146, 130), (146, 104), (146, 78)]), r([(146, 82), (160, 70), (152, 58)]), [KC_HIP, (146, 162), (112, 164)]],
            'extras': [lambda c, o: line([hand, (226, 12)], c, 1.5, o)]}


D['kabel-crunch-kniend'] = picture(
    [floor(90, 240), gear_line([(232, 6), (232, 168)], 6), circle((226, 12), 6, GEAR)],
    kc(0, 0), kc(28, 62),
    (roll([(146, 48)], KC_HIP, 104, 0, 0)[0], roll([(146, 48)], KC_HIP, 104, 28, 62)[0]), -18)

# Crosstrainer: one picture; upright on the pedals, hands on the moving handles
D['crosstrainer'] = picture(
    [gear_line([(70, 160), (222, 160)], 7), gear_line([(214, 160), (214, 58)], 6), rect(204, 46, 30, 12),
     gear_line([(190, 62), (212, 150)], 5), gear_line([(168, 76), (212, 150)], 5),
     gear_line([(132, 150), (212, 156)], 4), gear_line([(184, 143), (212, 156)], 4)],
    None,
    {'head': (152, 26), 'lines': [[(152, 90), (152, 42)], [(152, 46), (170, 62), (188, 66)], [(152, 46), (152, 70), (168, 78)],
                                  [(152, 90), (144, 118), (130, 146)], [(152, 90), (172, 112), (184, 140)]],
     'extras': [lambda c, o: rect(120, 147, 22, 5, c, 2), lambda c, o: rect(174, 140, 22, 5, c, 2)]},
    None)

# Rudergerät Concept2: from the catch (knees up, arms long) to the finish (legs long, slight lean back, handle at the lower ribs)
RW_FOOT = (192, 140)


def row(hip, sh, hd, arm, handle):
    kn = joint(hip, RW_FOOT, 32, 31, -1)
    return {'head': hd, 'lines': [[hip, sh], [hip, kn, RW_FOOT], arm],
            'extras': [lambda c, o: rect(hip[0] - 13, 133, 26, 6, c, 2, o), lambda c, o: line([handle, (226, 113)], c, 1.5, o),
                       lambda c, o: handle_bar(handle, c, o)]}


def handle_bar(c, color, opacity=1):
    return circle(c, 4, color, opacity)


D['rudergeraet'] = picture(
    [gear_line([(48, 142), (232, 142)], 7), gear_line([(56, 142), (56, 166)], 5), gear_line([(226, 142), (232, 166)], 5),
     circle((240, 114), 20, GEAR), gear_line([(182, 148), (198, 130)], 6)],
    row((166, 128), (188, 81), (195.6, 64.6), [(188, 84), (205, 95), (220, 104)], (224, 104)),
    row((131, 128), (113, 79), (107, 63), [(113, 82), (104, 104), (126, 100)], (130, 100)),
    ((196, 50), (110, 50)), -16)

# ---------- training without machines (descriptions from the Fitnesscoach, 16.12.2026) ----------


def band(a, b):
    """Resistance band between two points, in the colour of the pose."""
    return lambda c, o: line([a, b], c, 2.5, o)


# Split-Kniebeuge ohne Gewicht: rear foot on a chair, down until the front thigh is level and the rear knee is near the floor
SK_FOOT = (108, 132)
D['split-kniebeuge-kg'] = picture(
    [rect(64, 136, 50, 7), gear_line([(67, 138), (60, 88)], 6), gear_line([(69, 143), (69, 168)], 5), gear_line([(109, 143), (109, 168)], 5), floor(50, 220)],
    {'head': (158, 34), 'lines': [[(158, 102), (158, 50)], [(158, 54), (143, 76), (157, 97)], [(158, 102), (168, 133), (172, 164)], [(158, 102), joint((158, 102), SK_FOOT, 32, 32, -1), SK_FOOT]]},
    {'head': (146, 64), 'lines': [[(144, 132), (146, 80)], [(146, 84), (130, 105), (143, 127)], [(144, 132), (176, 132), (172, 164)], [(144, 132), joint((144, 132), SK_FOOT, 32, 32, -1), SK_FOOT]]},
    ((194, 28), (190, 88)), 12)

# Liegestütze: body straight like a board, chest down to just above the floor
D['liegestuetze'] = picture(
    [floor(56, 244)],
    {'head': (202, 105), 'lines': [[(84, 164), (78, 154), (186, 112)], [(186, 112), (185, 138), (184, 163)]]},
    {'head': (209, 149), 'lines': [[(84, 164), (78, 154), (192, 151)], [(192, 151), (167, 134), (184, 163)]]},
    ((234, 88), (234, 158)), 0)

# Rudern mit Band: sitting on the floor, band around the feet, hands back to the hips
D['rudern-band'] = picture(
    [floor(80, 226)],
    {'head': (126, 86), 'lines': [[(122, 157), (124, 104)], [(122, 157), (154, 153), (186, 158), (191, 142)], [(124, 108), (149, 116), (174, 122)]],
     'extras': [band((174, 122), (190, 146)), lambda c, o: handle((174, 122), c, o)]},
    {'head': (126, 86), 'lines': [[(122, 157), (124, 104)], [(122, 157), (154, 153), (186, 158), (191, 142)], [(124, 108), (104, 126), (128, 138)]],
     'extras': [band((128, 138), (190, 146)), lambda c, o: handle((128, 138), c, o)]},
    ((198, 106), (142, 94)), -8)

# Tischrudern: on the back under a table, hands on its edge, chest up to the edge, heels stay on the floor
D['tischrudern'] = picture(
    [rect(34, 78, 128, 8), gear_line([(46, 86), (46, 168)], 6), gear_line([(146, 86), (146, 168)], 6), floor(34, 236)],
    {'head': (196, 125), 'lines': [[(64, 151), (70, 163), (180, 130)], [(180, 130), (171, 106), (161, 82)]]},
    {'head': (180, 92), 'lines': [[(64, 151), (70, 163), (166, 102)], [(166, 102), (150, 121), (161, 82)]]},
    ((222, 136), (212, 70)), 12)

# Glute Bridge einbeinig: one foot on the floor, the other leg straight; hips up until shoulder, hip and knee form a line
D['glute-bridge-einbeinig'] = picture(
    [floor(56, 226)],
    {'head': (79, 154), 'lines': [[(96, 158), (148, 159)], [(148, 159), joint((148, 159), (176, 164), 32, 31, -1), (176, 164)], [(148, 159), (194, 116)]]},
    {'head': (79, 154), 'lines': [[(96, 158), (146, 143)], [(96, 160), (144, 164)], [(146, 143), (176, 133), (176, 164)], [(146, 143), (206, 124)]]},
    ((136, 138), (136, 82)), 0)

# Bizepscurls mit Band: standing on the band, hands from the thighs to the shoulders
D['bizepscurls-band'] = picture(
    [floor(100, 200)],
    {'head': (150, 36), 'lines': [[(150, 104), (150, 52)], [(150, 56), (150, 82), (156, 108)], [(150, 104), (152, 136), (150, 164)]],
     'extras': [band((156, 110), (154, 164)), lambda c, o: handle((156, 110), c, o)]},
    {'head': (150, 36), 'lines': [[(150, 104), (150, 52)], [(150, 56), (150, 82), (170, 60)], [(150, 104), (152, 136), (150, 164), (162, 164)]],
     'extras': [band((172, 58), (157, 164)), lambda c, o: handle((172, 58), c, o)]},
    ((184, 122), (192, 54)), 14)

# Unterarmstütz: one picture, nothing moves; elbows under the shoulders, body straight
D['unterarmstuetz'] = picture(
    [floor(56, 244)],
    None,
    {'head': (210, 133), 'lines': [[(86, 164), (80, 154), (193, 137)], [(193, 137), (193, 163), (220, 163)]]},
    None)

NAMES = {
    'bankdruecken-geraet': ('Bankdrücken Gerät', 'total'),
    'beinpresse': ('Beinpresse', 'total'),
    'latzug': ('Latzug', 'total'),
    'beinbeugen-sitzend': ('Beinbeugen sitzend', 'total'),
    'seitheben-maschine': ('Seitheben Maschine', 'total'),
    'trizeps-maschine': ('Trizeps Maschine', 'total'),
    'bizepscurls-kh': ('Bizepscurls KH', 'perHand'),
    'hyperextensions': ('Hyperextensions', 'total'),
    'schraegbank-kh': ('Schrägbank KH', 'perHand'),
    'rudern-seilzug-eng': ('Rudern Seilzug eng', 'total'),
    'kh-kniebeugen': ('KH-Kniebeugen', 'perHand'),
    'schulterdruecken-maschine': ('Schulterdrücken Maschine', 'total'),
    'beinstrecken': ('Beinstrecken', 'total'),
    'scott-curls': ('Scott Curls', 'total'),
    'trizeps-seil': ('Trizeps Seil', 'total'),
    'crunch-geraet': ('Crunch Gerät', 'total'),
    'laufband-steigung': ('Laufband Steigung', 'cardio'),
    'kh-bankdruecken-flach': ('KH-Bankdrücken flach', 'perHand'),
    'hackenschmidt-kniebeuge': ('Hackenschmidt-Kniebeuge', 'total'),
    'latzug-maschine': ('Latzug Maschine', 'total'),
    'beinbeugen-liegend': ('Beinbeugen liegend', 'total'),
    'seitheben-kh': ('Seitheben KH', 'perHand'),
    'trizeps-kabel-stange': ('Trizeps Kabel Stange', 'total'),
    'bizepscurls-kabel': ('Bizepscurls Kabel', 'total'),
    'rumaenisches-kreuzheben-kh': ('Rumänisches Kreuzheben KH', 'perHand'),
    'schraegbank-maschine': ('Schrägbank Maschine', 'total'),
    'rudern-maschine-brustgestuetzt': ('Rudern Maschine brustgestützt', 'total'),
    'kh-schulterdruecken-sitzend': ('KH-Schulterdrücken sitzend', 'perHand'),
    'bulgarische-split-kniebeuge': ('Bulgarische Split-Kniebeuge', 'perHand'),
    'scott-curls-kh-einarmig': ('Scott Curls KH einarmig', 'perHand'),
    'kabel-crunch-kniend': ('Kabel-Crunch kniend', 'total'),
    'crosstrainer': ('Crosstrainer', 'cardio'),
    'rudergeraet': ('Rudergerät Concept2', 'cardio'),
    'split-kniebeuge-kg': ('Split-Kniebeuge ohne Gewicht', 'bodyweight'),
    'liegestuetze': ('Liegestütze', 'bodyweight'),
    'rudern-band': ('Rudern mit Band', 'band'),
    'tischrudern': ('Tischrudern', 'bodyweight'),
    'glute-bridge-einbeinig': ('Glute Bridge einbeinig', 'bodyweight'),
    'bizepscurls-band': ('Bizepscurls mit Band', 'band'),
    'unterarmstuetz': ('Unterarmstütz', 'bodyweight'),
}

# one leg after the other, and timed exercises: the app counts them differently
PER_SIDE = {'split-kniebeuge-kg', 'glute-bridge-einbeinig'}
TIMED = {'unterarmstuetz'}

# technique sentence per exercise, from the Fitnesscoach (7. and 16.12.2026); used as note where none exists
TIPS = {
    'bankdruecken-geraet': 'Schulterblätter hinten zusammen, nicht abheben.',
    'beinpresse': 'Knie nie durchdrücken, unterer Rücken bleibt am Polster.',
    'latzug': 'Brust raus, mit den Ellbogen ziehen, nicht nach hinten schwingen.',
    'beinbeugen-sitzend': 'Oberschenkel fixiert, langsam zurück.',
    'seitheben-maschine': 'Schultern unten lassen, nicht hochziehen.',
    'trizeps-maschine': 'Ellbogen bleiben an Ort und Stelle.',
    'bizepscurls-kh': 'Ellbogen am Körper, kein Schwung aus dem Rücken.',
    'hyperextensions': 'Aus der Hüfte bewegen, nicht ins Hohlkreuz überstrecken.',
    'schraegbank-kh': 'Ellbogen etwa 45° zum Körper.',
    'rudern-seilzug-eng': 'Schulterblätter zusammen, Oberkörper nicht pendeln.',
    'kh-kniebeugen': 'Fersen am Boden, Knie Richtung Fußspitzen.',
    'schulterdruecken-maschine': 'Rücken am Polster, nicht ins Hohlkreuz.',
    'beinstrecken': 'Oben kurz halten, langsam ablassen.',
    'scott-curls': 'Unten nicht ganz durchstrecken, kein Schwung.',
    'trizeps-seil': 'Ellbogen eng am Körper.',
    'crunch-geraet': 'Aus dem Bauch einrollen, nicht mit den Armen ziehen.',
    'laufband-steigung': 'Nicht festhalten, normale Schrittlänge.',
    'kh-bankdruecken-flach': 'Schulterblätter zusammen, Ellbogen etwa 45° zum Körper.',
    'hackenschmidt-kniebeuge': 'Fersen bleiben auf der Plattform, Knie Richtung Fußspitzen.',
    'latzug-maschine': 'Brust raus, mit den Ellbogen nach unten ziehen, nicht nach hinten lehnen.',
    'beinbeugen-liegend': 'Hüfte bleibt auf dem Polster, langsam zurück.',
    'seitheben-kh': 'Schultern unten lassen, nicht höher als Schulterhöhe.',
    'trizeps-kabel-stange': 'Ellbogen bleiben eng am Körper und bewegen sich nicht.',
    'bizepscurls-kabel': 'Ellbogen am Körper, kein Schwung aus dem Rücken.',
    'rumaenisches-kreuzheben-kh': 'Rücken bleibt gerade, Hanteln nah an den Beinen.',
    'schraegbank-maschine': 'Schulterblätter zusammen, Schultern nicht abheben.',
    'rudern-maschine-brustgestuetzt': 'Brust bleibt am Polster, Schulterblätter zusammenziehen.',
    'kh-schulterdruecken-sitzend': 'Rücken an der Lehne, nicht ins Hohlkreuz.',
    'bulgarische-split-kniebeuge': 'Oberkörper aufrecht, vorderes Knie über dem Fuß.',
    'scott-curls-kh-einarmig': 'Unten nicht ganz durchstrecken, kein Schwung.',
    'kabel-crunch-kniend': 'Aus dem Bauch einrollen, Hüfte bleibt ruhig, nicht mit den Armen ziehen.',
    'crosstrainer': 'Aufrecht bleiben, nicht nach vorn auf die Griffe lehnen.',
    'rudergeraet': 'Reihenfolge Beine – Oberkörper – Arme, zurück umgekehrt.',
    'split-kniebeuge-kg': 'Vorderes Knie über dem Fuß, Oberkörper aufrecht.',
    'liegestuetze': 'Ellbogen etwa 45° zum Körper, nicht durchhängen.',
    'rudern-band': 'Schulterblätter zusammen, Oberkörper aufrecht.',
    'tischrudern': 'Körper gerade, Fersen am Boden. Nur an einem stabilen Tisch.',
    'glute-bridge-einbeinig': 'Aus der Ferse drücken, oben kurz halten.',
    'bizepscurls-band': 'Ellbogen am Körper, kein Schwung.',
    'unterarmstuetz': 'Ellbogen unter den Schultern, Bauch fest, kein Hohlkreuz.',
}


def catalog():
    exercises = []
    for ex_id, svg in D.items():
        name, load = NAMES[ex_id]
        e = {'id': ex_id, 'name': name}
        if load == 'cardio':
            e['kind'] = 'cardio'
        else:
            e['load'] = load
        if ex_id in PER_SIDE:
            e['perSide'] = True
        if ex_id in TIMED:
            e['timed'] = True
        e['aliases'] = []
        e['note'] = TIPS[ex_id]
        e['image'] = svg
        exercises.append(e)
    return {'format': 'trainingsapp', 'version': 1, 'exportedAt': '2026-12-16T12:00:00+01:00', 'source': 'grafikkatalog', 'exercises': exercises}


if __name__ == '__main__':
    here = Path(__file__).parent
    data = catalog()
    (here / 'uebungsbilder.json').write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    if len(sys.argv) > 1:
        cards = ''.join(f'<figure><img src="data:image/svg+xml;charset=utf-8,{urllib.parse.quote(svg)}"><figcaption>{NAMES[k][0]}</figcaption></figure>' for k, svg in D.items())
        Path(sys.argv[1]).write_text(f'<!DOCTYPE html><meta charset="utf-8"><style>body{{background:#111316;color:#eef0f2;font:14px system-ui;display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:12px;padding:12px}}figure{{margin:0}}img{{width:100%}}</style>{cards}', encoding='utf-8')
    print(f'{len(D)} Bilder, {max(len(s) for s in D.values())} Zeichen max.')
