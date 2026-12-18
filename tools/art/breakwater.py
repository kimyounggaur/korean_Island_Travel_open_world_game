"""Create the four breakwater glTF assets for Incheon Island Voyage (harbor design doc, chapter 7).

Run: python tools/art/breakwater.py  (Python >= 3.10, numpy, scipy, Pillow)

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

def shelter(m):
    """6.0 x 3.0 x 3.5 waiting shelter: three plank walls, one-sided roof, long bench, blank notice board,
    blank hanging sign and two front posts. The open side is +Z; the origin is the middle of the floor."""
    m.rng = random.Random(4104)
    HW, HD = 3.0, 1.75
    wall_t = .1
    floor = .06
    ch = m.detail(.012, 0, 0, 0)  # planks are flush; the shade of each board shows the seams
    # Roof: one slope, high at the back (z = -1.75, top y = 3.0), lower at the front (y = 2.55).
    slope = math.atan2(.4, 3.5)
    normal = unit(v(0, math.cos(slope), math.sin(slope)))
    roof_len = math.hypot(3.5, .4)
    kz = .4 / 3.5
    top_y = lambda z: 2.75 - kz * z                # roof top surface
    under = lambda z: top_y(z) - .12 / math.cos(slope)  # roof underside

    # Floor slab (its underside sits on the base the game places).
    m.box(v(0, .03, 0), (5.9, floor, 3.4), conc, CONCRETE, m.detail(.012, .01, 0, 0))
    center = v(0, top_y(0), 0) - normal * .06
    m.beam(center - X * 3.0, center + X * 3.0, roof_len, .12, white, PAINT, m.detail(.03, .02, .015, 0), up=normal, caps=m.lod < 2)
    back_top = under(-HD + wall_t) + .03
    if m.lod == 2:
        m.beam(v(0, floor, -HD + wall_t / 2), v(0, back_top, -HD + wall_t / 2), 5.98, wall_t, plank, WOOD, 0, up=Z, caps=False)
        for s in (-1, 1):
            m.beam(v(s * (HW - wall_t / 2), floor, 0), v(s * (HW - wall_t / 2), back_top - .08, 0), wall_t, 3.5, plank_dark, WOOD, 0, caps=False)
            m.beam(v(s * 2.78, floor, 1.62), v(s * 2.78, under(1.62) + .03, 1.62), .16, .16, iron, IRON, 0, caps=False)
        return
    # Back wall and side walls: upright planks that meet the roof underside.
    pw = 5.9 / 10
    if m.lod == 1:
        m.beam(v(0, floor, -HD + wall_t / 2), v(0, back_top, -HD + wall_t / 2), 5.9, wall_t, plank, WOOD, 0, up=Z)
        for s in (-1, 1):
            m.beam(v(s * (HW - wall_t / 2), floor, 0), v(s * (HW - wall_t / 2), back_top - .08, 0), wall_t, 3.5, plank_dark, WOOD, 0)
    else:
        for k in range(10):
            c = plank * m.rng.uniform(.9, 1.06)
            x = -2.95 + pw * (k + .5)
            m.beam(v(x, floor, -HD + wall_t / 2), v(x, back_top, -HD + wall_t / 2), pw - .004, wall_t, c, WOOD, ch)
        for s in (-1, 1):
            for k in range(6):
                c = plank_dark * m.rng.uniform(.9, 1.06)
                z = -HD + 3.5 / 6 * (k + .5)
                m.beam(v(s * (HW - wall_t / 2), floor, z), v(s * (HW - wall_t / 2), under(z) + .03, z), wall_t, 3.5 / 6 - .004, c, WOOD, ch)
    # Low battens across the back wall.
    if m.lod < 1:
        for y in (.9, 1.7):
            m.box(v(0, y, -HD + wall_t + .02), (5.8, .07, .04), beam_wood, WOOD)
    # Roof ribs along the slope.
    for k in range(m.detail(11, 11, 4, 0)):
        x = -2.9 + 5.8 * k / (m.detail(11, 11, 4, 1) - 1)
        a = v(x, top_y(-HD + .04) + .02, -HD + .04)
        b = v(x, top_y(HD - .04) + .02, HD - .04)
        m.beam(a, b, .07, .05, white * .96, PAINT, 0, up=normal)
    # Front posts and header.
    for s in (-1, 1):
        m.beam(v(s * 2.78, floor, 1.62), v(s * 2.78, under(1.62) + .03, 1.62), .16, .16, iron, IRON, m.detail(.015, .01, 0, 0))
        if m.lod < 1:
            m.box(v(s * 2.78, floor + .03, 1.62), (.3, .06, .3), conc_dark, CONCRETE)
    m.box(v(0, under(1.68) - .06, 1.68), (6.0, .16, .1), beam_wood, WOOD, m.detail(.015, 0, 0, 0))
    # Blank hanging sign (no lettering).
    sign_y = under(1.62) - .55
    m.box(v(0, sign_y, 1.585), (2.3, .5, .02), iron, IRON)
    m.box(v(0, sign_y, 1.62), (2.14, .38, .05), cream, PAINT)
    for s in (-1, 1):
        m.beam(v(s * .95, sign_y + .24, 1.6), v(s * .95, under(1.6) + .02, 1.6), .03, .03, iron, IRON, 0, caps=False)
    # Long bench along the back wall.
    m.box(v(0, .46, -1.45), (4.9, .06, .42), plank, WOOD)
    m.box(v(0, .78, -1.62), (4.9, .3, .04), plank * .95, WOOD)
    for x in (-2.2, 0, 2.2):
        if m.lod < 1 or x != 0:
            m.box(v(x, .22, -1.45), (.07, .43, .36), iron, IRON)
    # Blank notice board on the right wall (no lettering).
    bx = HW - wall_t - .04
    m.box(v(bx, 1.5, .1), (.05, 1.0, 1.3), iron, IRON)
    m.box(v(bx - .03, 1.5, .1), (.03, .86, 1.16), cream, PAINT)
    if m.master:
        for k in range(10):
            for y in (.4, 1.4, 2.3):
                p = v(-2.95 + pw * (k + .5), y, -HD + wall_t + .002)
                m.face([p + v(-.02, -.02, 0), p + v(.02, -.02, 0), p + v(.02, .02, 0), p + v(-.02, .02, 0)], iron * .7, IRON)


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
        textures = texture_tiles(1024 if master else 336)
        total = 0
        for name, make in ASSETS.items():
            models = []
            for level in ([-1] if master else [0, 1, 2]):
                m = Mesh(level)
                make(m)
                models.append(m)
            path = dest / (name + '.glb')
            size = write_glb(name, models, textures, path)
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
