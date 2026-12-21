"""Create the four breakwater glTF assets for Incheon Island Voyage (harbor design doc, chapter 7).

Run: python tools/art/breakwater.py  (Python >= 3.10, numpy, scipy, Pillow)

  Add --shelter-only to update A002 and only its entries in art/manifest.json.

  breakwater_cap     3.0 x 0.35 x 3.0  crest slab, origin = middle of the top face
  breakwater_armor   2.4 x 3.6 x 3.0   tetrapod pile, origin = top of the inner edge, outside is +X
  harbor_light       6.0 plinth, 10.8 tall, origin = middle of the plinth top, door on +Z
  waiting_shelter    6.0 x 3.0 x 3.5   open front on +Z, origin = middle of the floor

Meshes are Y up in game metres, left side is +X, the long way runs along +Z (root to head).
Same file layout as tools/art/harbor.py: web files carry LOD0/LOD1/LOD2 (one mesh and one
material each), masters are one detailed mesh. Seeds are fixed, so the same code gives the same files.
harbor.py is only imported (Mesh, write_glb, rgb): it is not run and the twelve older files stay untouched.
No text, logos or murals are modelled.
"""
import hashlib
import io
import json
import math
import random
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

sys.path.insert(0, str(Path(__file__).resolve().parent))
from harbor import Mesh, ROOT, T, X, Y, Z, rgb, unit, v, write_glb  # noqa: E402

zero = v(0, 0, 0)
DEBUG = False


def mark(m, label):
    if DEBUG:
        print('   ', label, len(m.indices) // 3)


# ---------------------------------------------------------------- materials

def texture_tiles(res):
    """Material atlas: weathered concrete, white paint, dark iron, weathered timber.
    Tile order matches Mesh.idx (tile % 2 = column, tile // 2 = row). Roughness/metal in G/B.
    """
    rng = np.random.default_rng(2611)
    n = res // 2
    y, x = np.mgrid[:n, :n] / n

    def noise(sx, sy):
        a = gaussian_filter(rng.standard_normal((n, n)), (n * sy, n * sx), mode='wrap')
        return (a - a.mean()) / max(a.std(), 1e-8)

    def sat(a):
        return np.clip(a, 0, 1)

    def build(kind):
        field = noise(.080, .07)
        fine = noise(.009, .009)
        mid = noise(.030, .030)
        wear = sat(.72 * (field * .44 + noise(.022, .024) * .54 + fine * .45 - .65))
        if kind == 0:
            # Poured concrete: dark aggregate flecks, air pits, board marks and long rain streaks.
            speck = sat((noise(.004, .004) - 1.15) * 1.2)
            pale = sat((noise(.006, .006) - 1.30) * 1.3)
            pits = sat((noise(.003, .003) - 1.55) * 2.0)
            board = sat((np.sin(2 * T * (y * 6 + .04 * field)) - .55) * 1.6)
            streak = sat((noise(.012, .20) - .70) * .8)
            value = .935 + .045 * field + .03 * fine - .12 * speck + .05 * pale - .16 * pits - .10 * streak - .035 * board
            pigment = np.stack([value, value - .006 + .01 * streak, value - .016 + .018 * streak], axis=-1)
            height = .004 * fine + .002 * field - .012 * pits - .004 * speck - .003 * board
            roughness = .86 + fine * .035
            metal = 0 * field
        elif kind == 1:
            # White marine paint, chipped through to primer and streaked with rust runs.
            chips = sat(3.0 * (noise(.005, .002) * .68 + field * .36 + fine * .22 - 1.28))
            salt = sat((fine + .5 * field - 1.05) * .5)
            run = sat((noise(.006, .22) - 1.05) * 1.2)
            grey = .975 - .11 * wear + .03 * fine + .02 * salt - .30 * chips
            pigment = np.stack([grey + .02 * run + .07 * chips, grey - .03 * run - .02 * chips, grey - .07 * run - .08 * chips], axis=-1)
            height = .004 * fine - .014 * wear - .006 * chips
            roughness = .42 + .42 * wear + salt * .16
            metal = .02 + wear * .16
        elif kind == 2:
            # Dark wrought iron with rust bloom.
            rust = sat((mid - .15) * .5 + wear * .6)
            grey = .93 + .04 * field - .16 * wear + .05 * fine
            pigment = np.stack([grey + .05 * rust, grey - .05 * rust, grey - .18 * rust], axis=-1)
            height = .005 * fine - .02 * wear - .006 * field
            roughness = .50 + .30 * rust + .10 * wear
            metal = .55 - .33 * rust
        else:
            # Raised grain follows the long axis of the timber.
            f = y + .017 * np.sin(2 * T * x + y * 5) + .021 * np.sin(T * x + y * 7)
            line = sat((np.cos(T * f * 18 + 1.1 * field) - .55) * 2.6)
            fiber = noise(.023, .0026)
            splits = sat((noise(.085, .003) - 1.2) * 1.5)
            value = .955 + .05 * field + .05 * fiber - .26 * splits - .09 * line
            pigment = np.stack([value, value - .015 * splits, value + .025 * wear], axis=-1)
            height = .004 * fiber + .003 * field - .014 * splits - .011 * line
            roughness = .8 + fiber * .07
            metal = 0 * field
        dx, dy = np.gradient(height)
        norm = np.stack([-dy * n * .18, dx * n * .18, np.ones_like(dx)], axis=-1)
        norm /= np.linalg.norm(norm, axis=-1, keepdims=True)
        channels = (pigment, norm * .5 + .5, np.stack([np.ones_like(field), roughness, metal], axis=-1))
        return [np.round(255 * sat(data)).astype(np.uint8) for data in channels]

    tiles = [build(i) for i in range(4)]
    result = []
    for i in range(3):
        plane = np.vstack([np.hstack([tiles[0][i], tiles[1][i]]), np.hstack([tiles[2][i], tiles[3][i]])])
        out = io.BytesIO()
        Image.fromarray(plane).save(out, 'JPEG', quality=92 if res > 400 else 80, subsampling=0, optimize=True)
        result.append(out.getvalue())
    return result


CONCRETE, PAINT, IRON, WOOD = 0, 1, 2, 3
conc, conc_dark, conc_pale = map(rgb, ['b3b0a6', '8d8b83', 'c6c3b9'])
white, cream, glass = map(rgb, ['f4f1e8', 'e4dfd0', 'b8d6d9'])
iron, rust, roof_iron = map(rgb, ['4a463f', '6b4a38', '3d4540'])
plank, plank_dark, beam_wood = map(rgb, ['b08a62', '8a6a48', '7c5d40'])


# ---------------------------------------------------------------- helpers

def rotation(axis, angle):
    """Rodrigues rotation matrix."""
    a = unit(np.asarray(axis, float))
    c, s = math.cos(angle), math.sin(angle)
    k = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
    return np.eye(3) * c + (1 - c) * np.outer(a, a) + s * k


def facing(m, pts, hint, col, tile=0, uvs=None):
    """Flat face whose winding is flipped, if needed, so that the normal agrees with hint."""
    pts = [np.asarray(p, float) for p in pts]
    n = np.cross(pts[1] - pts[0], pts[2] - pts[0])
    if n @ np.asarray(hint, float) < 0:
        pts = pts[::-1]
        if uvs is not None:
            uvs = uvs[::-1]
    m.face(pts, col, tile, uvs)


def bar(m, a, b, ra, rb, col, tile=CONCRETE, edges=6, cap_a=False, cap_b=True, roll=0.0):
    """Tapered round bar from a to b (smooth sides, optional flat ends)."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    axis = unit(b - a)
    right = unit(np.cross(axis, Y if abs(axis[1]) < .9 else X))
    up = np.cross(axis, right)
    tilt = (ra - rb) / max(np.linalg.norm(b - a), 1e-6)
    rings = []
    for k, (c, r) in enumerate(((a, ra), (b, rb))):
        row = []
        for j in range(edges + 1):
            q = T * j / edges + roll
            d = right * math.cos(q) + up * math.sin(q)
            row.append(m.idx(c + d * r, unit(d + axis * tilt), col, tile, k, j / edges))
        rings.append(row)
    for j in range(edges):
        a0, a1, b0, b1 = rings[0][j], rings[0][j + 1], rings[1][j], rings[1][j + 1]
        m.indices.extend([a0, a1, b1, a0, b1, b0])
    for c, r, sign, on in ((a, ra, -1, cap_a), (b, rb, 1, cap_b)):
        if not on:
            continue
        ids = []
        for j in range(edges):
            q = T * j / edges + roll
            d = right * math.cos(q) + up * math.sin(q)
            ids.append(m.idx(c + d * r, axis * sign, col * .93, tile, .5 + .45 * math.cos(q), .5 + .45 * math.sin(q)))
        if sign < 0:
            ids.reverse()
        for j in range(1, edges - 1):
            m.indices.extend([ids[0], ids[j], ids[j + 1]])


def octahedron(m, c, r, col, tile=CONCRETE):
    """Eight flat faces that close the hub of a tetrapod."""
    c = np.asarray(c, float)
    for sx in (-1, 1):
        for sy in (-1, 1):
            for sz in (-1, 1):
                facing(m, [c + v(sx * r, 0, 0), c + v(0, sy * r, 0), c + v(0, 0, sz * r)], v(sx, sy, sz), col, tile)


def tetrapod(m, center, rot, scale, col):
    """Four conical legs that point to the corners of a tetrahedron (one leg is up when rot is identity)."""
    leg, hub, tip = .85 * scale, .31 * scale, .20 * scale
    s = math.sqrt(8) / 3
    dirs = [v(0, 1, 0)] + [v(s * math.cos(a), -1 / 3, s * math.sin(a)) for a in (0, T / 3, 2 * T / 3)]
    edges = m.detail(12, 6, 3, 0)
    for d in dirs:
        d = rot @ d
        if edges:
            bar(m, center - d * .12 * scale, center + d * leg, hub, tip, col, CONCRETE, edges)
    if m.lod <= 0:
        octahedron(m, center, hub * .98, col * .97)
    return


# ---------------------------------------------------------------- breakwater_cap

def cap(m):
    """3.0 x 0.35 x 3.0 crest slab: chamfered edges, joint, drain grooves and stains."""
    m.rng = random.Random(4101)
    L, W, TH = 3.0, 3.0, .35
    if m.lod == 2:
        m.box(v(0, -TH / 2, 0), (W, TH, L), conc, CONCRETE)
        return
    m.box(v(0, -TH / 2, 0), (W, TH, L), conc, CONCRETE, m.detail(.055, .045, .03, 0))
    up = Y
    top = .003
    # Expansion joint across the middle and the two end seams.
    for z, hw in ((0, .012), (-L / 2 + .035, .02), (L / 2 - .035, .02)):
        facing(m, [v(-W / 2 + .06, top, z - hw), v(-W / 2 + .06, top, z + hw), v(W / 2 - .06, top, z + hw), v(W / 2 - .06, top, z - hw)], up, conc_dark * .55, CONCRETE)
    if m.lod == 1:
        return
    # Water-shedding grooves in the lower side edges (dark recesses).
    for side in (-1, 1):
        for z in (-.9, 0, .9):
            x = side * (W / 2 + .004)
            facing(m, [v(x, -.31, z - .16), v(x, -.31, z + .16), v(x, -.22, z + .16), v(x, -.22, z - .16)], v(side, 0, 0), conc_dark * .45, CONCRETE)
    # Stains, patches and hairline cracks.
    patches = [(-.8, -.9, .5, .3, .92), (.9, .6, .45, .4, .9), (.1, .9, .35, .25, .94), (-.6, .4, .3, .45, .9),
               (.7, -.7, .4, .22, .93), (-1.0, 1.1, .22, .3, .91), (.2, -.2, .3, .3, .95), (1.1, -1.1, .25, .25, .9)]
    for px, pz, hx, hz, k in patches[:m.detail(8, 8, 0, 0)]:
        tint = conc * v(k * .96, k, k * .93) if (px + pz) > 0 else conc * k
        facing(m, [v(px - hx, top + .001, pz - hz), v(px - hx, top + .001, pz + hz), v(px + hx, top + .001, pz + hz), v(px + hx, top + .001, pz - hz)], up, tint, CONCRETE)
    for k in range(m.detail(10, 4, 0, 0)):
        x0, z0 = m.rng.uniform(-1.3, 1.3), m.rng.uniform(-1.3, 1.3)
        a = m.rng.uniform(0, T)
        d = v(math.cos(a), 0, math.sin(a))
        n = v(-d[2], 0, d[0])
        l = m.rng.uniform(.25, .6)
        p = v(x0, top + .002, z0)
        facing(m, [p, p + d * l * .5 + n * .006, p + d * l], up, conc_dark * .5, CONCRETE)
    if m.master:
        # Lifting sockets and aggregate that shows through the weathered surface.
        for sx in (-.85, .85):
            m.lathe(v(sx, 0, 0), [(.0, .075, iron), (-.03, .05, iron * .8)], 14, IRON, False)
        for _ in range(60):
            p = v(m.rng.uniform(-1.4, 1.4), top + .002, m.rng.uniform(-1.4, 1.4))
            r = m.rng.uniform(.012, .03)
            octahedron(m, p, r, conc_pale * m.rng.uniform(.85, 1.0))


# ---------------------------------------------------------------- breakwater_armor

ARMOR_H = 3.6
ARMOR_X = 2.4
ARMOR_Z = 3.0
SLOPE = 1.5


def armor(m):
    """Tetrapod pile on a 1.5 : 1 slope. Two layers of six tetrapods, a dark rubble core under them."""
    m.rng = random.Random(4102)
    rng = random.Random(4103)
    # (x, z, depth below the slope line, scale)
    hubs = [(.45, -.80, .30, 1.0), (.50, .82, .30, .96), (1.45, -.02, .30, 1.02),
            (.95, -.78, .95, .94), (1.00, .80, .95, 1.0), (1.85, .00, .45, .96)]
    core_top = -.55
    z0 = 1.45
    xe = (ARMOR_H + core_top) / SLOPE
    p = [v(0, core_top, -z0), v(0, core_top, z0), v(xe, -ARMOR_H, z0), v(xe, -ARMOR_H, -z0)]
    dark = conc_dark * .72
    facing(m, p, v(SLOPE, 1, 0), dark, CONCRETE)
    if m.lod == 2:
        facing(m, [v(0, -ARMOR_H, -z0), v(0, -ARMOR_H, z0), v(xe, -ARMOR_H, z0), v(xe, -ARMOR_H, -z0)], -Y, dark * .8, CONCRETE)
        facing(m, [v(0, core_top, -z0), v(0, core_top, z0), v(0, -ARMOR_H, z0), v(0, -ARMOR_H, -z0)], -X, dark * .8, CONCRETE)
        facing(m, [v(0, core_top, -z0), v(xe, -ARMOR_H, -z0), v(0, -ARMOR_H, -z0)], -Z, dark * .8, CONCRETE)
        facing(m, [v(0, core_top, z0), v(xe, -ARMOR_H, z0), v(0, -ARMOR_H, z0)], Z, dark * .8, CONCRETE)
        # Six little tetrahedra stand for the units.
        for hx, hz, d, s in hubs:
            c = v(hx, -SLOPE * hx - d + .35, hz)
            r = .5 * s
            pts = [c + v(r, -r * .6, r), c + v(-r, -r * .6, r), c + v(0, -r * .6, -r * 1.2), c + v(0, r * 1.1, 0)]
            for tri in ((0, 1, 3), (1, 2, 3), (2, 0, 3), (0, 2, 1)):
                ctr = sum(pts) / 4
                a, b, c2 = (pts[i] for i in tri)
                facing(m, [a, b, c2], (a + b + c2) / 3 - ctr, conc, CONCRETE)
        return
    facing(m, [v(0, -ARMOR_H, -z0), v(0, -ARMOR_H, z0), v(xe, -ARMOR_H, z0), v(xe, -ARMOR_H, -z0)], -Y, dark * .8, CONCRETE)
    facing(m, [v(0, core_top, -z0), v(0, core_top, z0), v(0, -ARMOR_H, z0), v(0, -ARMOR_H, -z0)], -X, dark * .8, CONCRETE)
    facing(m, [v(0, core_top, -z0), v(xe, -ARMOR_H, -z0), v(0, -ARMOR_H, -z0)], -Z, dark * .8, CONCRETE)
    facing(m, [v(0, core_top, z0), v(xe, -ARMOR_H, z0), v(0, -ARMOR_H, z0)], Z, dark * .8, CONCRETE)
    for k, (hx, hz, d, s) in enumerate(hubs):
        c = v(hx, -SLOPE * hx - d, hz)
        # Resting pose: one leg roughly up, then a random turn and a lean so no two units look alike.
        rot = rotation(Y, rng.uniform(0, T)) @ rotation(v(math.cos(k * 2.1), 0, math.sin(k * 2.1)), rng.uniform(.05, .5))
        shade = rng.uniform(.9, 1.06)
        tetrapod(m, c, rot, s, conc * shade * (.96 if k >= 3 else 1.0))


# ---------------------------------------------------------------- harbor_light

def light(m):
    """10.8 m breakwater lighthouse: plinth with a railing that is open toward +Z, white tower, door,
    gallery, glass lantern and roof. The door is on +Z, the side that faces the root."""
    m.rng = random.Random(4103)
    # edges for: plinth, shaft, gallery, lantern/roof (master, LOD0, LOD1, LOD2)
    e_plinth, e_shaft, e_gallery, e_lamp = m.detail(64, 24, 12, 6), m.detail(48, 16, 10, 6), m.detail(48, 16, 10, 6), m.detail(48, 16, 10, 6)
    # Round plinth, top at y = 0 (top edge slightly rounded), and a stone course around the tower foot.
    if m.lod == 2:
        m.lathe(zero, [(-.40, 3.0, conc), (0, 3.0, conc_pale)], e_plinth, CONCRETE, True)
    else:
        m.lathe(zero, [(-.40, 2.88, conc * .85), (-.07, 3.0, conc), (0, 2.96, conc_pale)], e_plinth, CONCRETE, True)
    if m.lod < 1:
        m.lathe(zero, [(0, 1.72, conc), (.2, 1.72, conc * 1.04), (.28, 1.46, conc)], m.detail(48, 16, 0, 0), CONCRETE, False)
    mark(m, 'plinth+course')
    # Tower shaft with raised bands.
    if m.lod == 2:
        shaft = [(0, 1.25, white), (8.2, 1.25, white)]
    elif m.lod == 1:
        shaft = [(.28, 1.25, white), (8.2, 1.25, white)]
    else:
        bands = [4.4, 6.6] if m.master else [4.4]
        shaft = [(.28, 1.25, white)]
        for y in bands:
            shaft += [(y, 1.25, white), (y + .06, 1.31, cream), (y + .22, 1.31, cream), (y + .28, 1.25, white)]
        shaft += [(8.0, 1.25, white), (8.2, 1.25, white)]
    m.lathe(zero, shaft, e_shaft, PAINT, False)
    mark(m, 'shaft')
    # Gallery: a corbelled slab, top at 8.5.
    if m.lod == 2:
        m.lathe(zero, [(8.0, 1.5, white), (8.5, 1.95, cream)], e_gallery, PAINT, False)
    else:
        m.lathe(zero, [(8.0, 1.3, white), (8.22, 1.95, cream), (8.5, 1.95, cream)], e_gallery, PAINT, True)
    mark(m, 'gallery')
    # Lantern: glass drum with iron base and head rings, then the roof.
    if m.lod == 2:
        m.lathe(zero, [(8.5, .98, glass), (9.82, .98, glass)], e_lamp, PAINT, False)
        m.lathe(zero, [(9.82, 1.18, roof_iron), (10.66, .13, roof_iron)], e_lamp, IRON, True)
        mark(m, 'lantern+roof')
        return
    m.lathe(zero, [(8.5, .98, iron), (8.62, .98, iron)], e_lamp, IRON, False)
    m.lathe(zero, [(8.62, .94, glass), (9.7, .94, glass)], e_lamp, PAINT, False)
    m.lathe(zero, [(9.7, 1.0, iron), (9.82, 1.0, iron)], e_lamp, IRON, False)
    roof = [(9.82, 1.18, roof_iron), (9.9, 1.2, roof_iron * 1.15), (10.0, 1.02, roof_iron), (10.25, .76, roof_iron), (10.5, .4, roof_iron), (10.66, .13, roof_iron)]
    if m.lod == 0:
        roof = [roof[0], roof[2], roof[3], roof[4], roof[5]]
    if m.lod == 1:
        roof = [roof[0], roof[3], roof[5]]
    m.lathe(zero, roof, e_lamp, IRON, True)
    mark(m, 'lantern+roof')
    if m.lod < 1:
        bar(m, v(0, 10.62, 0), v(0, 10.8, 0), .06, .035, iron, IRON, m.detail(12, 4, 0, 0))
    mark(m, 'finial')
    # Mullions between the glass panes.
    if m.lod < 1:
        for j in range(m.detail(16, 8, 0, 0)):
            a = T * j / m.detail(16, 8, 1, 1)
            d = v(math.cos(a), 0, math.sin(a))
            bar(m, d * .955 + Y * 8.6, d * .955 + Y * 9.72, .035, .035, iron, IRON, 4, False, False)
    mark(m, 'mullions')
    # Railing: posts and rails around the gallery edge, with a gap toward +Z.
    gap = math.radians(34)

    def in_gap(a):
        return abs(((a - T / 4 + math.pi) % T) - math.pi) < gap

    n = m.detail(24, 12, 6, 0)
    for j in range(n):
        a = T * j / n
        if in_gap(a):
            continue
        d = v(math.cos(a), 0, math.sin(a))
        bar(m, d * 1.85 + Y * 8.5, d * 1.85 + Y * 9.45, .04, .04, iron, IRON, m.detail(6, 3, 3, 0), False, True)
    for hh in ((9.0, 9.42) if m.lod < 1 else (9.42,)):
        seg = m.detail(36, 14, 9, 0)
        pts = []
        for j in range(seg + 1):
            a = T * j / seg
            if in_gap(a):
                for i in range(len(pts) - 1):
                    bar(m, pts[i], pts[i + 1], .035, .035, iron, IRON, m.detail(4, 3, 3, 0), False, False)
                pts = []
                continue
            pts.append(v(math.cos(a) * 1.85, hh, math.sin(a) * 1.85))
        for i in range(len(pts) - 1):
            bar(m, pts[i], pts[i + 1], .035, .035, iron, IRON, m.detail(4, 3, 3, 0), False, False)
    mark(m, 'railing')
    # Door on +Z with a frame, step and lintel; small dark window slits.
    door_z = 1.25
    m.box(v(0, 1.05, door_z + .02), (1.15, 2.1, .16), conc, CONCRETE, m.detail(.02, .015, 0, 0))
    m.box(v(0, .98, door_z + .11), (.84, 1.86, .06), iron * .8, IRON)
    if m.lod < 1:
        m.box(v(0, .12, door_z + .45), (1.6, .24, .7), conc_pale, CONCRETE)
        m.box(v(0, 2.2, door_z + .02), (1.4, .16, .24), conc, CONCRETE)
        for ang in (90, 270):
            a = math.radians(ang)
            d = v(math.cos(a), 0, math.sin(a))
            for y in (3.6, 6.6):
                m.box(d * 1.22 + Y * y, (.26, .9, .26), iron * .7, IRON)
    mark(m, 'door+slits')
    if m.master:
        for j in range(32):
            a = T * j / 32
            d = v(math.cos(a), 0, math.sin(a))
            m.box(d * 2.95 + Y * -.02, (.12, .05, .12), conc_dark, CONCRETE)


# ---------------------------------------------------------------- waiting_shelter

def shelter_maps(res):
    """Four neutral PBR finishes for the vertex-tinted A002 shelter, padded by Mesh.idx."""
    r = np.random.default_rng(24002)
    n = res // 2
    y, x = np.mgrid[:n, :n] / n
    def grain(sx, sy):
        a = gaussian_filter(r.standard_normal((n, n)), (n*sy, n*sx), mode='wrap')
        return (a-a.mean()) / max(a.std(), 1e-8)
    def tile(kind):
        coarse = grain(.08, .08)
        dust = grain(.006, .006)
        if kind == CONCRETE:
            # Limestone floor. Mineral inclusions, fine gravel and shallow pores.
            pin = np.clip((dust-1.32)*.8, 0, 1)
            val = .958 + .022*coarse + .014*dust - .13*pin
            relief = .0008*dust - .0025*pin
            finish = .82 + .018*dust
            metal = 0
        elif kind == PAINT:
            salt = np.clip((grain(.012, .04)+coarse*.36+dust*.34-1.55)*1.35, 0, 1)
            val = .988 + .013*coarse + .006*dust - .13*salt
            relief = .0004*dust - .0016*salt
            finish = .44 + .045*coarse + .13*salt
            metal = 0
        elif kind == IRON:
            wear = np.clip((dust + coarse*.35 - .9)*.54, 0, 1)
            val = .959 + coarse*.025 - .125*wear
            relief = .0008*dust - .0021*wear
            finish = .39 + .15*wear
            metal = .66 - .17*wear
        else:
            # Flowing grain along the plank, curved annual rings around two knots.
            f = y + .015*np.sin(T*x + 7*y) + .008*np.sin(T*(2*x+y)) + .007*coarse
            knot = 0
            for cx,cy in [(.31,.67),(.805,.18)]:
                d = 10*(x-cx)**2 + 2*(y-cy)**2
                f += .056*np.tanh(38*(y-cy))*np.exp(-32*d)
                knot += np.exp(-405*d)
            line = np.clip((np.cos(T*f*14) - .47)*2.1, 0, 1)
            fine = grain(.085,.0035)
            streak = np.clip((grain(.16,.004) - 1.52)*1.4, 0, 1)
            val = .966 + .034*fine + .026*coarse - .085*line - .16*streak - .25*knot
            relief = .0016*fine - .0017*line - .003*streak - .0013*knot
            finish = .72 - .035*fine + .035*line
            metal = 0
        dv, du = np.gradient(relief)
        normal = np.stack([-du*n*.19, dv*n*.19, np.ones_like(x)], axis=-1)
        normal /= np.linalg.norm(normal, axis=-1, keepdims=True)
        base = np.stack([val, val, val],axis=-1)
        orm = np.stack([np.ones_like(x), finish, np.zeros_like(x)+metal], axis=-1)
        return [np.round(np.clip(a,0,1)*255).astype(np.uint8) for a in (base, normal*.5+.5, orm)]
    tiles = [tile(k) for k in range(4)]
    out = []
    for k in range(3):
        layer = np.vstack([np.hstack([tiles[0][k], tiles[1][k]]), np.hstack([tiles[2][k], tiles[3][k]])])
        buf = io.BytesIO()
        Image.fromarray(layer).save(buf, 'JPEG', quality=(94 if res == 1024 else 83), optimize=True, subsampling=0)
        out.append(buf.getvalue())
    return out


def shelter(m):
    """A002: open-front timber waiting shelter. Origin = floor center, +Z = front.
    Awning, terrain plinth and live lettering are separate scene elements.
    """
    m.rng = random.Random(4104)
    near, far = m.lod <= 0, m.lod == 2
    teal, ridge, edge, fascia = map(rgb, ['317f87', '449394', '25696f', 'fff2d6'])
    cedar, honey, dark, seating = map(rgb, ['c2864c', 'cd904f', '90582c', 'dda262'])
    shoe, bolt, border, enamel = map(rgb, ['41484a', 'aba699', '60462f', 'fff0d1'])
    pebble = rgb('e1d4c1')
    top = lambda z: 2.75 - .4*z/3.5
    sl = math.atan2(.4,3.5)
    underside = lambda z: top(z)-.12/math.cos(sl)
    normal = unit(v(0,1,.4/3.5))
    center = v(0,top(0),0)-normal*.06
    half = v(0,-.20,1.75)
    # Keep the slope, overhang and footprint invariant through all levels.
    m.box(v(0,.03,0), (6.0,.06,3.5), pebble, CONCRETE, m.detail(.014,.01,0,0))
    m.beam(center-half, center+half, 6,.12,teal,PAINT, m.detail(.018,.009,0,0), up=normal, shade=.98)
    if not far:
        bars = m.detail(11,11,5,0)
        for x in np.linspace(-2.90,2.90,bars):
            a,b = v(x,top(-1.71)+.013,-1.71),v(x,top(1.71)+.013,1.71)
            m.beam(a,b,.048,.035,ridge, PAINT, m.detail(.007,0,0,0), up=normal, shade=.95)
    for sign in (-1,1):
        if near:
            x = sign*2.977
            m.beam(v(x,top(-1.74)-.045,-1.74),v(x,top(1.74)-.045,1.74),
                   .053,.104,edge,PAINT,m.detail(.005,0,0,0),up=normal,shade=.99)
    # Thin enamel return along the leading roof edge. Far version has a single light strip.
    if far:
        facing(m,[v(-2.99,2.35,1.744),v(2.99,2.35,1.744),v(2.99,2.432,1.744),v(-2.99,2.432,1.744)],Z,fascia,PAINT)
    else:
        m.box(v(0,2.498,1.75),(5.998,.104,.046),edge,PAINT,m.detail(.008,.005,0,0))
        m.box(v(0,2.397,1.739),(5.97,.096,.057),fascia,PAINT,m.detail(.006,0,0,0))
        m.box(v(0,2.319,1.626),(5.80,.16,.148),dark,WOOD,m.detail(.010,.005,0,0))
    # Rear siding uses full-depth reveals and its joins stay on the vertical grain.
    n = m.detail(20,15,5,1)
    back_top = underside(-1.65)+.001
    for k in range(n):
        dx = 5.8/n
        x = -2.90 + (k+.5)*dx
        col = cedar*m.rng.uniform(.88,1.1) if not far else cedar
        if far:
            for z,view in [(-1.75,-Z),(-1.65,Z)]:
                facing(m,[v(-2.90,.06,z),v(-2.90,back_top,z),v(2.90,back_top,z),v(2.90,.06,z)],view,col,WOOD)
        else:
            m.beam(v(x,.06,-1.70),v(x,back_top,-1.70), dx,.100,col,WOOD,m.detail(.008,0,0,0),caps=False)
    if near:
        for k in range(1,n):
            x=-2.9+k*5.8/n
            for z,hint in [(-1.751,-Z),(-1.649,Z)]:
                facing(m,[v(x-.004,.065,z),v(x-.004,back_top-.006,z),v(x+.004,back_top-.006,z),v(x+.004,.065,z)],hint,dark*.7,WOOD)
    # End panels follow the roof directly and have closed front and rear ends.
    n=m.detail(12,9,3,1)
    for s in [-1,1]:
        lo,hi=2.90*s,3.0*s
        for j in range(n):
            z0,z1 = -1.75+j*3.5/n,-1.75+(j+1)*3.5/n
            y0,y1 = underside(z0)+.001, underside(z1)+.001
            col = cedar*m.rng.uniform(.84,1.08) if not far else cedar
            for x,hint in ((lo,-X*s),(hi,X*s)):
                side=[v(x,.06,z0),v(x,y0,z0),v(x,y1,z1),v(x,.06,z1)]
                u=.25*m.rng.random()
                facing(m,side,hint,col,WOOD,[(u,0),(1,0),(1,1),(u,1)])
                if near and j:
                    a=x + hint[0]*.0015
                    facing(m,[v(a,.06,z0-.004),v(a,y0-.014,z0-.004),v(a,y0-.014,z0+.004),v(a,.06,z0+.004)],hint,dark*.68,WOOD)
        for z,hint in [(-1.75,-Z),(1.75,Z)]:
            yy = underside(z)+.001
            facing(m,[v(lo,.06,z),v(lo,yy,z),v(hi,yy,z),v(hi,.06,z)],hint,dark,WOOD)
        if not far:
            # Flat base protection extends to the corner, behind both front posts.
            m.box(v(s*2.946,.089,0),(.112,.097,3.494),shoe,IRON)
        x = s*2.78
        m.beam(v(x,.06,1.62),v(x,2.355,1.62),.16,.16,honey,WOOD,m.detail(.013,.01,0,0),caps=False)
        if not far:
            m.box(v(x,.202,1.62),(.185,.284,.187),shoe,IRON,m.detail(.013,.007,0,0))
        if near:
            for a in (-1,1):
                for y in (.12,.287):
                    p = v(x+a*.053,y,1.713)
                    bar(m,p,p+Z*.014,.018,.016,bolt,IRON,m.detail(10,5,0,0))
            if m.master:
                for side in (-1,1):
                    for y in (.12,.287):
                        p = v(x+side*.092,y,1.62)
                        bar(m,p,p+X*side*.013,.018,.016,bolt,IRON,10)
    if far:
        # Bench silhouette in the wall recess even in LOD2.
        m.box(v(0,.456,-1.43),(4.9,.076,.425),seating,WOOD)
        return
    # Sign occupies the strip directly under the lintel; identical envelope with or without A003.
    m.box(v(0,2.08,1.582),(2.30,.29,.036),border,IRON,m.detail(.014,.01,0,0))
    m.box(v(0,2.08,1.61),(2.225,.232,.027),enamel,PAINT,m.detail(.012,.008,0,0))
    for s in (-1,1):
        m.box(v(.951*s,2.232,1.58),(.039,.091,.046),shoe,IRON)
    # Notice board faces the interior from the right wall. All text stays dynamic in the app.
    m.box(v(2.864,1.50,.1),(.065,1.0,1.30),border,WOOD,m.detail(.009,0,0,0))
    m.box(v(2.819,1.50,.1),(.032,.878,1.178),enamel,PAINT,m.detail(.009,0,0,0))
    if near:
        for s in (-1,1):
            for t in (-1,1):
                p = v(s*1.069,2.08+t*.069,1.624)
                bar(m,p,p+Z*.008,.013,.012,bolt,IRON,m.detail(8,4,0,0))
                p = v(2.803,1.5+s*.384,.1+t*.531)
                bar(m,p,p-X*.008,.014,.012,bolt,IRON,m.detail(8,4,0,0))
    # 4.9m long built-in waiting bench. Independent of the separate village bench asset.
    for z in ([-1.555,-1.345] if near else [-1.45]):
        m.box(v(0,.46,z),(4.9,.062,.204 if near else .42),seating,WOOD,m.detail(.012,.008,0,0))
    m.box(v(0,.769,-1.597),(4.9,.283,.06),honey,WOOD,m.detail(.011,.008,0,0))
    for x in (-2.2,0,2.2):
        m.box(v(x,.244,-1.45),(.092,.369,.347),shoe,IRON,m.detail(.012,0,0,0))
        if near:
            m.box(v(x,.082,-1.45),(.173,.046,.394),shoe,IRON,m.detail(.009,0,0,0))
            m.box(v(x,.533,-1.622),(.07,.471,.048),shoe,IRON)
        if m.master:
            for y in (.696,.842):
                p=v(x,y,-1.565)
                bar(m,p,p+.009*Z,.015,.014,bolt,IRON,10)
    if near:
        m.box(v(0,.134,-1.615),(5.79,.15,.06),dark,WOOD)
        m.box(v(0,1.451,-1.619),(5.8,.064,.062),honey*.8,WOOD,m.detail(.006,0,0,0))
    if m.master:
        for x in np.linspace(-2.7,2.7,10):
            for y in (1.048,1.972):
                p=v(x,y,-1.65)
                bar(m,p,p+.005*Z,.01,.008,shoe,IRON,8)
        for x in (-1.8,-.9,0,.9,1.8):
            a=v(x,underside(-1.62)-.031,-1.62)
            b=v(x,underside(1.55)-.031,1.55)
            m.beam(a,b,.091,.069,honey,WOOD,.008,up=normal)


ASSETS = {'breakwater_cap': cap, 'breakwater_armor': armor, 'harbor_light': light, 'waiting_shelter': shelter}
LABELS = {'breakwater_cap': '방파제 윗길 판', 'breakwater_armor': '테트라포드 더미', 'harbor_light': '방파제 등대', 'waiting_shelter': '간이 대합실'}
BUDGET = {'breakwater_cap': ([300, 120, 20], 110), 'breakwater_armor': ([480, 200, 40], 130),
          'harbor_light': ([1200, 350, 80], 150), 'waiting_shelter': ([1500, 450, 80], 170)}


def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def update_manifest(rows):
    path = ROOT / 'art/manifest.json'
    manifest = json.loads(path.read_text(encoding='utf8'))
    by_id = {e['id']: e for e in manifest}
    for name, entry in rows.items():
        if name in by_id:
            by_id[name].clear()
            by_id[name].update(entry)
        else:
            manifest.append(entry)
    path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + '\n', encoding='utf8')


def main():
    rows = {}
    for master in [False, True]:
        dest = ROOT / ('art/masters' if master else 'public/models')
        size_px = 1024 if master else 336
        only_shelter = '--shelter-only' in sys.argv
        textures = None if only_shelter else texture_tiles(size_px)
        total = 0
        for name, make in ASSETS.items():
            if only_shelter and name != 'waiting_shelter':
                continue
            models = []
            for level in ([-1] if master else [0, 1, 2]):
                m = Mesh(level)
                make(m)
                models.append(m)
            path = dest / (name + '.glb')
            maps = shelter_maps(size_px) if name == 'waiting_shelter' else textures
            size = write_glb(name, models, maps, path)
            tris = [len(m.indices) // 3 for m in models]
            print(('master ' if master else 'web    ') + name, tris, size)
            total += size
            key = 'master' if master else 'web'
            rows.setdefault(name, {'id': name, 'label': LABELS[name]})[key] = {
                'path': str(path.relative_to(ROOT)).replace('\\', '/'), 'bytes': size, 'sha256': sha256(path),
                'images': 3, 'animations': [], 'triangles': tris[0] if master else tris}
        print(dest, total)
    update_manifest(rows)


if __name__ == '__main__':
    main()
