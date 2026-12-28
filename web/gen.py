# Builds the persistent city: registry.json, plan.json and chunks.json (street furniture of every block).
# Run from the project folder after changing the layout: python3 gen.py && node roads.mjs
import json, random, math, os, glob, sys
random.seed(718)
S = 128                       # metres per chunk
W, H = 28, 29                 # size of the grid; the city fills an irregular part of it
ORIGIN = [4900, -1856]
OUT = 'site/city/' if os.path.isdir('site/city') else 'city/'
far = json.load(open('far.json' if os.path.exists('far.json') else 'bld/far.json'))
reg = {}
for n, f in far.items():
    reg[n] = {"url": "assets/" + f['file'], "size": f['size'], "hull": f['hull'], "far": f"assets/far/{n}.webp", "solid": 1}
    if f['node']: reg[n]['node'] = f['node']
    if f['high']: reg[n]['height'] = f['high']
reg['village']['gable'] = [-5.4, -5.8, 5.4, 3.9, 4.9, 10.6]
reg['abandoned']['walls'] = [[-15.2, -22.5, -14.4, 22.5], [14.4, -22.5, 15.2, 22.5], [-15.2, -22.6, -5.2, -21.8], [3.4, -22.6, 15.2, -21.8]]   # you can drive through it
reg["roundtower"] = {"type": "round", "map": "assets/brutalist.webp", "size": [42.6, 63.1, 42.6], "solid": 1, "round": 1}
reg["tank"] = {"type": "tank", "size": [10, 14, 10], "solid": 1, "round": 1}
reg["chimney"] = {"type": "chimney", "size": [6, 55, 6], "solid": 1, "round": 1}
reg["monument"] = {"type": "monument", "size": [14, 60, 14], "solid": 1}

TOWERS = ['sky1', 'sky2', 'sky3', 'sky5', 'sky6', 'sky7', 'f3', 'f5', 'f6', 'f7', 'f10', 'f11', 'f21', 'f25', 'f26', 'f29', 'tower']
SHOPS = ['f12', 'f16', 'f18', 'f24', 'f31', 'f32']
OFFICES = ['f1', 'f2', 'f4', 'f9', 'f19', 'f28', 'f30', 'f26', 'f11', 'f25']
FLATS = ['apartments', 'villa', 'block', 'apart', 'ktower']
# turn (degrees) that makes a model's front face its street
FRONT = {'f18': 270, 'f24': 180, 'f31': 180, 'f14': 90, 'apart': 270, 'f9': 90, 'f19': 270}
ANY = {'apartments', 'tower', 'roundtower', 'sky3', 'sky5', 'sky6', 'super', 'f3', 'f5', 'f21', 'f10', 'smoke', 'works'}   # good from every side
MOST = {'villa': 5, 'apartments': 4, 'block': 2, 'apart': 3, 'ktower': 1, 'depot': 2, 'hall': 2, 'works': 1, 'smoke': 1, 'village': 7}
HEAVY = {'ktower', 'block'}   # the most detailed models: only a few per block
TINT = {'downtown': ['#ffffff', '#eef3ff', '#fff6ec'], 'commercial': ['#ffffff', '#fff0e6', '#eef7f0', '#fff8e2'],
        'residential': ['#ffffff', '#ffeee4', '#e8eefa', '#ecf5e8', '#fbf2d8'], 'industrial': ['#ffffff', '#eae4de', '#e2e8ea'], 'park': ['#ffffff'],
        'country': ['#ffffff', '#ffd9c4', '#d3e2f7', '#dbeed2', '#f3e3e3', '#e6e6e6']}
# Your own buildings: put the .glb in site/city/assets (city/assets in the deploy folder), add a line, run this file.
# id: (file, width, height, depth in metres, TOWERS, SHOPS, OFFICES or FLATS)
EXTRA = {}
for n, (f, w, h, d, group) in EXTRA.items():
    reg[n] = {"url": "assets/" + f, "height": h, "size": [w, h, d], "solid": 1}
    group.append(n)
json.dump(reg, open(OUT + 'registry.json', 'w'), separators=(',', ':'))

# ---------- outline and districts ----------
CX, CZ = 13.2, 14.2
wave = lambda a: 1 + .13 * math.sin(2 * a + .6) + .12 * math.sin(3 * a + 2.1) + .08 * math.sin(5 * a + .4) + .05 * math.sin(9 * a + 1)
def rim(i, j, grow=0):
    x, z = i + .5 - CX, j + .5 - CZ
    return math.hypot(x / 12.2, z / 12.6) - wave(math.atan2(z, x)) * (1 + grow)
urban = {(i, j) for i in range(W) for j in range(H) if rim(i, j) < -.07}
# the edge frays into the country: fingers of thinly built blocks, never a straight line
fringe = {(i, j) for i in range(W) for j in range(H) if (i, j) not in urban and rim(i, j) < random.choice([-.03, .02, .06, .1])}
near4 = lambda c, s: sum((c[0] + a, c[1] + b) in s for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1)))
for _ in range(4):
    allc = urban | fringe
    fringe = {c for c in fringe if near4(c, allc) >= 1}
    # fill holes and one-block notches so every street leads somewhere
    for i in range(W):
        for j in range(H):
            if (i, j) not in allc and near4((i, j), allc) >= 3: fringe.add((i, j))
# keep only what is joined to the middle
seen, todo = {(13, 14)}, [(13, 14)]
while todo:
    c = todo.pop()
    for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        q = (c[0] + a, c[1] + b)
        if q in urban | fringe and q not in seen: seen.add(q); todo.append(q)
city = seen
dist = lambda i, j, x, z: math.hypot(i + .5 - x, j + .5 - z)
PARKS = {(10, 10), (10, 11), (17, 9), (15, 17), (15, 18), (6, 15), (7, 15), (21, 12), (12, 20), (9, 5), (5, 10), (18, 14), (11, 14)}
LANDMARK = (13, 14)
INDUSTRY = (20.0, 20.0)
ABANDONED = [(19, 19), (20, 20)]
def district(i, j):
    if (i, j) not in urban: return 'country'
    if (i, j) in PARKS and (i, j) != LANDMARK: return 'park'
    if dist(i, j, *INDUSTRY) < 4.6: return 'industrial'
    d = dist(i, j, CX, CZ) + .7 * math.sin(i * 1.7) * math.cos(j * 2.3)
    if d < 3.9: return 'downtown'
    if d < 5.7 or (dist(i, j, 7.5, 21) < 1.9) or (dist(i, j, 19, 6.5) < 2.2): return 'commercial'
    return 'residential'

LO, HI, GAP = 20, 122, 3          # buildings stand between these lines of the block, at least GAP apart
GREEN = ['#ffffff', '#e6ffd6', '#d4ecc0', '#fff6d0']
def crossing(i, j): return all((i - a, j - b) in city for a in (0, 1) for b in (0, 1)) and any(district(i - a, j - b) != 'country' for a in (0, 1) for b in (0, 1))
def street(n):
    n += 1; return f"{n}{'TH' if 10 < n % 100 < 14 else {1: 'ST', 2: 'ND', 3: 'RD'}.get(n % 10, 'TH')} AVE"
def cross(n): return ('ABCDEFGHIJKLMNOPQRSTUVWXYZ'[n] if n < 26 else 'A' + 'ABCD'[n - 26]) + ' ST'

districts, skyline = {}, []
chunks = {}
for i, j in sorted(city):
        d = district(i, j); items = []; placed = []
        def add(name, x, z, r=0, s=1, tint=None):
            items.append([name, round(x, 1), round(z, 1), r, round(s, 2)] + ([tint] if tint else []))
        def build(name, x, z, r=None, s=None):
            add(name, x, z, random.choice([0, 90, 180, 270]) if r is None else r,
                s or random.uniform(.96, 1.04), random.choice(TINT[d]))
        def clear(x, z, m):
            return all(x < a - m or x > c + m or z < b - m or z > e + m for a, b, c, e in placed)
        def fits(x0, z0, x1, z1):
            return x0 >= LO - .01 and z0 >= LO - .01 and x1 <= HI + .01 and z1 <= HI + .01 and all(
                x0 >= c + GAP or x1 <= a - GAP or z0 >= e + GAP or z1 <= b - GAP for a, b, c, e in placed)
        def put(names, side, t, most=2):
            """Try to stand one of `names` against a side of the block, starting `t` metres along it."""
            used = [it[0] for it in items]
            for n in random.sample(names, len(names)):
                if used.count(n) >= MOST.get(n, most): continue
                if n in HEAVY and sum(u in HEAVY for u in used) >= 2: continue
                front = ([180, 90, 0, 270][side] + FRONT.get(n, 0)) % 360
                for r in random.sample([0, 90, 180, 270], 4) if n in ANY else [front]:
                    s = random.uniform(.96, 1.03); w, _, dp = reg[n]['size']
                    if r % 180: w, dp = dp, w
                    w, dp = w * s, dp * s
                    if side == 0: x0, z0 = t, LO
                    elif side == 1: x0, z0 = HI - w, t
                    elif side == 2: x0, z0 = HI - t - w, HI - dp
                    else: x0, z0 = LO, HI - t - dp
                    if fits(x0, z0, x0 + w, z0 + dp):
                        placed.append((x0, z0, x0 + w, z0 + dp)); build(n, x0 + w / 2, z0 + dp / 2, r, s); return True
            return False
        def perimeter(corners, sides, most=2):
            for side in range(4): put(corners, side, LO, most)      # one on every corner first
            for side in range(4):                                   # then fill the gaps along each street
                for t in range(LO, HI - 9, 2): put(sides, side, t, most)
        def bush(x, z, s=None, m=.9):
            if clear(x, z, m): add('bush', x, z, random.randrange(360), s or random.uniform(.8, 1.3), random.choice(GREEN))
        def greenery(trees, bushes, lo=24, hi=118):
            for kind, count in (('tree', trees), ('bush', bushes)):
                done = 0
                for _ in range(count * 12):
                    if done == count: break
                    x, z = random.uniform(lo, hi), random.uniform(lo, hi)
                    if clear(x, z, 4 if kind == 'tree' else 1.2):
                        if kind == 'tree': add('tree', x, z, random.randrange(360), random.uniform(.6, .95))
                        else: bush(x, z)
                        done += 1

        if (i, j) == LANDMARK:
            add('super', 71, 71, 0, 1.1, '#ffffff'); placed.append((55, 54, 87, 88))
            for side in range(4): put(['f25', 'f7', 'f12', 'f31', 'f16'], side, LO, 1)
            greenery(10, 24, 30, 112)
        elif d == 'downtown':
            if random.random() < .12: put(['sky4'], random.randrange(4), LO)
            perimeter(TOWERS, TOWERS + SHOPS + ['f2', 'f30'], 1)
            greenery(5, 14, 40, 102)
        elif d == 'commercial':
            if random.random() < .25: put(['f23'], random.randrange(4), LO)
            if random.random() < .35: put(['f14'], random.randrange(4), LO)
            perimeter(OFFICES + SHOPS, SHOPS + OFFICES + ['f24', 'f12'], 2)
            greenery(5, 14, 36, 106)
        elif d == 'residential':
            v = random.random()
            if v > .9: put(['roundtower'], random.randrange(4), LO)
            elif v > .72: put(['ktower'], random.randrange(4), LO)
            elif v > .55: put(['tower'], random.randrange(4), LO, 1)
            outer = dist(i, j, CX, CZ) > 8.5
            if outer and random.random() < .45: perimeter(['village', 'villa'], ['village', 'village', 'villa'], 9)
            else: perimeter(['apartments', 'block', 'apart'], ['villa', 'apartments', 'block', 'apart', 'villa', 'f32'], 2)
            greenery(10, 18, 30, 112)
        elif d == 'industrial':
            if (i, j) in ABANDONED:
                for x, z, r in ((38, 45, 0), (100, 98, 180)) if (i, j) == ABANDONED[1] else ((38, 45, 0),):
                    add('abandoned', x, z, r, 1, '#e8ded4'); placed.append((x - 16, z - 24, x + 16, z + 34) if not r else (x - 16, z - 34, x + 16, z + 24))
                put(['smoke', 'depot'], 1, 40, 1)
                perimeter(['depot', 'hall', 'works'], ['tank_', 'depot', 'hall'][1:], 1)
                greenery(4, 34)                                     # overgrown
            else:
                if (i + j) % 3 == 0: put(['smoke'], random.randrange(4), LO)
                perimeter(['depot', 'hall', 'works', 'smoke'], ['hall', 'depot', 'works', 'f19'], 1)
                n = 0
                for _ in range(40):
                    x, z = random.uniform(30, 112), random.uniform(30, 112)
                    if n < 5 and clear(x, z, 8): add('tank', x, z, 0, random.uniform(.8, 1.1), random.choice(TINT[d])); placed.append((x - 6, z - 6, x + 6, z + 6)); n += 1
                if (i + j) % 4 == 0 and clear(71, 71, 5): add('chimney', 71, 71, 0, 1); placed.append((67, 67, 75, 75))
                greenery(2, 10)
        elif d == 'country':
            for side in random.sample(range(4), random.choice([1, 2, 2, 3])):
                for t in random.sample(range(26, 100, 24), random.choice([1, 2])): put(['village'] * 5 + ['villa'], side, t, 5)
            greenery(26, 44, 22, 120)
        else:
            if (i, j) == (11, 14): add('monument', 71, 71, 0, 1); placed.append((64, 64, 78, 78))
            placed += [(66, 20, 76, 122), (20, 66, 122, 76)]                      # keep the paths open
            if (i, j) != (11, 14): placed.append((29, 85, 59, 107))                 # pond
            greenery(30, 40, 22, 120)
            for z in (30, 48, 92, 110):
                add('bench', 66, z, 90); add('lamp', 76, z, 0)
            for v in range(26, 62, 7):                                           # hedges beside the paths
                for x, z in ((66.5, v), (75.5, 142 - v), (v, 75.5), (142 - v, 66.5)):
                    add('bush', x, z, random.randrange(360), .8, '#d4ecc0')

        # street furniture along all four sidewalks
        for v in (30, 59, 88, 117) if d != 'country' else (59,):
            add('lamp', 15.2, v, 0); add('lamp', 126.8, v, 180); add('lamp', v, 15.2, 270); add('lamp', v, 126.8, 90)
        # one signal per corner, only where four blocks meet (the edge of town has none)
        for x, z, r, axis, di, dj in ((15.4, 15.4, 270, 0, 0, 0), (126.6, 15.4, 180, 1, 1, 0),
                                      (15.4, 126.6, 0, 1, 0, 1), (126.6, 126.6, 90, 0, 1, 1)):
            if crossing(i + di, j + dj): add(f'signal{axis}', x, z, r)
        add(f'sign:{street(i)} / {cross(j)}', 21, 16.8, 0)
        if d not in ('park', 'country'):
            for v in (45, 103):
                add('bench', v, 16.8, 0); add('bin', v + 3, 16.8)
            add('hydrant', 16.6, 74); add('hydrant', 125.4, 44)
        if d in ('downtown', 'commercial'):
            add('busstop', 72, 16.6, 0)
            for v in (36, 58, 84, 108):
                add('tree', 18.6, v, v, .48); add('tree', 123.4, v, v, .48)
            for v in (26, 47, 71, 96, 116):                       # planters
                for x, z in ((18.7, v), (123.3, v), (v, 123.3)): add('bush', x, z, random.randrange(360), .62, random.choice(GREEN))
        elif d == 'residential':
            for v in range(24, 122, 11):                          # front hedges
                for x, z in ((18.6, v), (123.4, v), (v, 123.4)): add('bush', x, z, random.randrange(360), .7, random.choice(GREEN))

        districts[f'{i}_{j}'] = d
        for it in items:
            if reg.get(it[0], {}).get('solid'): skyline.append([i, j] + it)
        items = [it for it in items if not reg.get(it[0], {}).get('solid')]
        chunks[f'{i}_{j}'] = {"district": d, "items": items}

json.dump(chunks, open(OUT + 'chunks.json', 'w'), separators=(',', ':'))
json.dump({"origin": ORIGIN, "y": 40, "chunk": S, "w": W, "h": H, "loadRadius": 340, "unloadRadius": 460,
           "districts": districts, "skyline": skyline}, open('plan.json', 'w'), separators=(',', ':'))
from collections import Counter
print(len(city), 'blocks', Counter(districts.values()), len(skyline), 'buildings,', round(len(skyline) / len(city), 1), 'per block')
print(Counter(s[2] for s in skyline))
for j in range(H): print(''.join({'downtown': 'D', 'commercial': 'c', 'residential': 'r', 'industrial': 'I', 'park': 'p', 'country': '.'}.get(districts.get(f'{i}_{j}'), ' ') for i in range(W)))
