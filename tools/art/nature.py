"""Incheon Island Voyage • regenerate the four coastal nature assets.

Run python3 tools/art/nature.py from the game checkout (Python 3.10+, NumPy).
All lengths are game metres, Y up, original model space. Every web level has a
single mesh so that objects of the same species/level can share an instanced draw.
"""
import json
import struct
import zlib
from math import sin, cos, pi, sqrt
from pathlib import Path
from random import Random

import numpy as np

BASE = Path(__file__).resolve().parents[2]
TAU = 2 * pi
V = np.asarray
Y = V([0., 1., 0.])


def unit(a):
    return a / max(1e-10, np.linalg.norm(a))


def rgb(h):
    # Working colours are artist-friendly sRGB values, converted at export.
    return V([(h >> 16) & 255, (h >> 8) & 255, h & 255], float)


def blend(a, b, t):
    return a + (b - a) * t


class Geometry:
    def __init__(self, seed):
        rand = Random(seed)
        self.r = rand.uniform
        self.faces = []
        self.colour = []
        self.normal = []
        self.uv = []

    def face(self, a, b, c, smooth=.4, grain=1.):
        # A vertex consists of position, desired outward normal, and pigment.
        pos = V([a[0], b[0], c[0]])
        normals = V([a[1], b[1], c[1]])
        col = V([a[2], b[2], c[2]])
        normal = np.cross(pos[1] - pos[0], pos[2] - pos[0])
        n = np.linalg.norm(normal)
        if n < 1e-9:
            return
        normal /= n
        if np.dot(normal, normals.sum(axis=0)) < 0:
            normal = -normal
            pos, normals, col = pos[::-1], normals[::-1], col[::-1]
        normals = blend(normal, normals, smooth)
        normals /= np.maximum(1e-8, np.linalg.norm(normals, axis=1)[:, None])
        # Dominant plane projection for the tileable hi-frequency grain.
        uv = pos[:, ((2, 1), (0, 2), (0, 1))[np.argmax(abs(normal))]]
        self.faces.append(pos)
        self.normal.append(normals)
        self.colour.append(col * self.r(.973, 1.02))
        self.uv.append(uv * grain)

    def band(self, a, b, smooth=.5, grain=1.):
        for i in range(len(a)):
            self.face(a[i-1], a[i], b[i-1], smooth, grain)
            self.face(a[i], b[i], b[i-1], smooth, grain)

    def fan(self, ring, c, smooth=.5, grain=1.):
        for i in range(len(ring)):
            self.face(ring[i-1], ring[i], c, smooth, grain)

    def attributes(self):
        colours = np.clip(V(self.colour).reshape(-1, 3) / 255, 0, 1)
        linear = np.where(colours > .04045, ((colours + .055) / 1.055) ** 2.4, colours / 12.92)
        rgba = np.column_stack((linear, np.ones(len(linear))))
        return {
            'POSITION': V(self.faces, '<f4').reshape(-1, 3),
            'NORMAL': V(self.normal, '<f4').reshape(-1, 3),
            'COLOR_0': np.around(rgba * 255).astype('u1'),
            'TEXCOORD_0': V(self.uv, '<f4').reshape(-1, 2),
        }


def grain_maps(stone, master):
    # Periodic octave noise, evaluated on a torus by wrapping the lattice.
    side = 256 if master else 64
    rng = np.random.default_rng(88 if stone else 41)
    yy, xx = np.mgrid[:side, :side] / side

    def noise(fx, fy):
        lattice = rng.uniform(-1, 1, (fy, fx))
        x, y = xx * fx, yy * fy
        i, j = x.astype(int), y.astype(int)
        k, l = (i + 1) % fx, (j + 1) % fy
        return blend(blend(lattice[j, i], lattice[j, k], x-i),
                     blend(lattice[l, i], lattice[l, k], x-i), y-j)

    n = noise(8, 15) + .55 * noise(17, 29) + .27 * noise(36, 36) + .1 * noise(56, 60)
    if master:
        n += .12 * noise(97, 97) + .06 * noise(192, 173)
    if stone:
        n += .21 * np.sin((yy * 6 + xx * 2 + .19 * n) * TAU)
    slope = (side / 95) * (.48 if stone else .3)
    normal = np.stack(((np.roll(n, 1, 1) - np.roll(n, -1, 1)) * slope,
                       (np.roll(n, -1, 0) - np.roll(n, 1, 0)) * slope, np.ones_like(n)), axis=2)
    normal /= np.linalg.norm(normal, axis=2)[:, :, None]
    rough = np.stack((np.ones_like(n), np.clip(.87 + .085 * n, .56, .99), np.zeros_like(n)), axis=2)

    def png(arr):
        def chunk(tag, data):
            return struct.pack('>I', len(data)) + tag + data + struct.pack('>I', zlib.crc32(tag + data))
        head = struct.pack('>IIBBBBB', side, side, 8, 2, 0, 0, 0)
        rows = b''.join(b'\x00' + row.tobytes() for row in np.rint(arr * 255).astype('u1'))
        return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', head) + chunk(b'IDAT', zlib.compress(rows, 9)) + chunk(b'IEND', b'')

    # Faint weathering, broken by lighter flecks. Colour stays consistent
    # over distance, even when several projected UV islands meet at a crease.
    chalk = np.clip(.938 + .056 * n + .051 * noise(41, 47), .77, 1.)
    patina = np.stack([chalk, chalk, np.clip(chalk + .022 * n, .81, 1.)], axis=2)
    return [png(normal * .5 + .5), png(rough), png(patina)]


def write(name, meshes, master=False):
    directory = BASE / ('art/masters' if master else 'public/models')
    directory.mkdir(parents=True, exist_ok=True)
    binary = bytearray()
    stone = name in ('shore_rock', 'pebble_patch')
    doc = {
        'asset': {'version': '2.0', 'generator': 'Incheon Island Voyage / nature.py'},
        'scene': 0, 'scenes': [{'name': name, 'nodes': list(range(len(meshes)))}],
        'nodes': [], 'meshes': [], 'accessors': [], 'bufferViews': [], 'images': [],
        'textures': [{'source': 0}, {'source': 1}, {'source': 2}],
        'materials': [{
            'name': 'Coastal shale' if stone else 'Maritime pine',
            'pbrMetallicRoughness': {'metallicFactor': 0., 'roughnessFactor': 1.,
                                    'metallicRoughnessTexture': {'index': 1}, 'baseColorTexture': {'index': 2}},
            'normalTexture': {'index': 0, 'scale': .46 if stone else .38},
        }],
    }

    def view(payload, target=None):
        spec = {'buffer': 0, 'byteOffset': len(binary), 'byteLength': len(payload)}
        if target:
            spec['target'] = target
        binary.extend(payload)
        binary.extend(bytes(-len(binary) % 4))
        doc['bufferViews'].append(spec)
        return len(doc['bufferViews']) - 1

    for data in grain_maps(stone, master):
        doc['images'].append({'mimeType': 'image/png', 'bufferView': view(data)})
    for i, mesh in enumerate(meshes):
        label = name if master else f'LOD{i}'
        attrs = {}
        for key, array in mesh.attributes().items():
            accessor = {'bufferView': view(array.tobytes(), 34962), 'count': len(array),
                        'type': 'VEC' + str(array.shape[1]), 'componentType': 5126}
            if key == 'COLOR_0':
                accessor.update(componentType=5121, normalized=True)
            if key == 'POSITION':
                accessor.update(min=array.min(axis=0).tolist(), max=array.max(axis=0).tolist())
            attrs[key] = len(doc['accessors'])
            doc['accessors'].append(accessor)
        doc['nodes'].append({'name': label, 'mesh': i})
        doc['meshes'].append({'name': label, 'primitives': [{'attributes': attrs, 'material': 0}]})
    doc['buffers'] = [{'byteLength': len(binary)}]
    data = json.dumps(doc, separators=(',', ':')).encode()
    data += b' ' * (-len(data) % 4)
    total = 28 + len(data) + len(binary)
    header = struct.pack('<4sIII4s', b'glTF', 2, total, len(data), b'JSON')
    (directory / f'{name}.glb').write_bytes(header + data + struct.pack('<I4s', len(binary), b'BIN\x00') + binary)
    print(name, [len(m.faces) for m in meshes], total, 'bytes', flush=True)


# Control points are in local metres. The uncovered stretches between pads are
# intentional: the old windswept pine should read as one tree against open sky.
CROOKED = [
    (0, -.29, 0, .54), (.15, .47, .06, .44), (.03, 1.19, .18, .375),
    (-.54, 1.84, .16, .32), (-1.28, 2.35, .07, .30), (-1.53, 2.83, -.02, .29),
    (-1.23, 3.31, -.17, .23), (-1.62, 3.72, -.12, .20),
    (-2.49, 3.84, .02, .16), (-2.93, 4.21, .03, .11),
    (-2.59, 4.79, -.02, .09), (-2.76, 5.33, -.16, .055), (-3.28, 5.66, -.2, .03),
]
ROUNDED = [
    (0, -.23, 0, .505), (-.1, .55, .05, .39), (.22, 1.47, -.16, .30),
    (.15, 1.95, -.18, .26), (-.13, 2.53, .03, .23), (-.15, 2.96, .12, .225),
    (.29, 3.47, .19, .20), (.28, 3.88, .16, .165), (.11, 4.24, .01, .12),
    (.18, 4.69, -.24, .11), (.09, 5.12, -.14, .085), (-.21, 5.47, .04, .055),
    (-.31, 5.68, .07, .039),
]

# Each bough starts at a trunk station, with a fork and a lifted tip. Elliptic
# masses use individual spans rather than a radial stack of decreasing cones.
WIND_PADS = [
    (5, (.02, 2.77, .28), (1.65, 3.21, .49), (1.59, .85, 1.21)),
    (6, (-.46, 3.15, -.92), (.41, 3.71, -1.55), (1.52, .90, 1.31)),
    (7, (-2.77, 3.07, .65), (-4.45, 3.46, 1.06), (1.81, .85, 1.25)),
    (8, (-3.31, 3.86, -.8), (-4.86, 4.28, -1.47), (1.74, .87, 1.17)),
    (7, (-.54, 4.14, .44), (.34, 4.68, 1.48), (1.76, 1.02, 1.16)),
    (8, (-2.30, 3.98, 1.19), (-2.59, 4.53, 1.85), (1.53, 1.01, 1.10)),
    (10, (-3.89, 4.73, .14), (-5.40, 5.14, .04), (2.06, .98, 1.31)),
    (10, (-2.19, 4.76, -1.33), (-1.57, 5.14, -1.92), (1.80, 1.00, 1.32)),
    (11, (-2.13, 5.25, .14), (-1.13, 5.54, .05), (1.64, .95, 1.31)),
    (12, (-3.74, 5.67, .06), (-3.68, 5.72, .13), (1.69, 1.04, 1.32)),
]
ROUND_PADS = [
    (4, (-.99, 2.14, 1.10), (-1.79, 2.54, 1.67), (1.37, .95, 1.21)),
    (4, (1.28, 2.32, -.5), (2.14, 2.69, -.77), (1.41, .99, 1.31)),
    (5, (-1.29, 2.84, -.69), (-2.09, 3.11, -1.06), (1.45, 1.17, 1.39)),
    (6, (1.16, 3.27, 1.26), (1.61, 3.61, 1.97), (1.58, 1.14, 1.34)),
    (6, (.4, 3.22, -1.34), (.30, 3.76, -2.25), (1.70, 1.09, 1.27)),
    (7, (-1.21, 3.47, .34), (-2.04, 3.76, .53), (1.72, 1.35, 1.42)),
    (8, (.22, 3.99, 1.32), (-.5, 4.43, 1.81), (1.55, 1.22, 1.49)),
    (9, (1.31, 4.13, -.23), (1.75, 4.65, .08), (1.62, 1.26, 1.42)),
    (10, (-.80, 4.86, -.69), (-1.36, 5.17, -.72), (1.62, 1.18, 1.55)),
    (12, (-.11, 5.53, .07), (.05, 5.52, .19), (1.83, 1.35, 1.64)),
]


def limb(g, coords, n, grade, open_ends=False):
    points = V([row[:3] for row in coords], float)
    prev = None
    lateral = V([0., 0., 1.])
    pigment = rgb(0x6A4733)
    ridges = [g.r(.79, 1.18) for _ in range(n)]
    for j, (p, row) in enumerate(zip(points, coords)):
        t = unit(points[min(j + 1, len(points)-1)] - points[max(j-1, 0)])
        if abs(np.dot(lateral, t)) > .98:
            lateral = V([1., 0., 0.]) if abs(t[0]) < .9 else Y
        u = unit(np.cross(lateral, t))
        lateral = unit(np.cross(t, u))
        ring = []
        for i in range(n):
            a = i * TAU/n + .06 * j
            out = cos(a)*u + sin(a)*lateral
            p1 = p + row[3] * out * (g.r(.87, 1.12) if grade < 1 else 1)
            tint = pigment * ridges[i] * g.r(.88, 1.13)
            if p1[1] < .35:
                tint *= .76
            ring.append((p1, out, tint))
        if prev is not None:
            g.band(prev, ring, .68, .95)
        elif not open_ends:
            g.fan(ring, (p, -t, pigment), .25)
        prev = ring
    if not open_ends:
        g.fan(ring, (points[-1], t, pigment), .25)


def pad(g, pos, spans, grade, tone, drift):
    center = V(pos)
    sizes = V(spans)
    r = g.r
    n = {-1:19, 0:8, 1:4, 2:4}[grade]
    offset = r(0, TAU)
    slope = r(-.11, .13)
    col = rgb(0x47723E) * tone
    under = rgb(0x1E4037) * tone
    glint = rgb(0xA6B850) * tone
    crest = center + sizes * [-.13*drift, .83, .13]
    bottom = center - Y * sizes[1] * .255
    prev = None
    contour = [r(.82, 1.14) for _ in range(n)]
    levels = {
        -1: [(.63, -.18, .12), (1., -.02, .28), (.94, .19, .49),
             (.68, .48, .64), (.27, .70, .86)],
        0: [(.93, .01, .31), (.56, .42, .59)],
        1: [(1.28, .08, .40), (.77, .54, .75)],
        2: [(1.23, .02, .41)],
    }[grade]
    for k, (radius, y, tint) in enumerate(levels):
        ring = []
        for i in range(n):
            a = (i + .26*k) * TAU/n + offset
            x = cos(a) * radius * contour[i]
            z = sin(a) * radius * contour[i]
            height = y + x*slope + r(-.085, .095)
            p = center + sizes * [x - drift*.19*y, height, z]
            normal = unit(V([x, (y-.07)*3, z]))
            colour = blend(under, col, min(tint * 1.9, 1)) if tint < .53 else blend(col, glint, (tint-.53)*1.8)
            colour *= r(.82, 1.14)
            ring.append((p, normal, colour))
        if prev is None:
            g.fan(ring, (bottom, -Y, under), .5)
        else:
            g.band(prev, ring, .52)
        prev = ring
    g.fan(prev, (crest, Y, glint), .62)
    if grade > 0:
        return
    # Needle fans built from low, arched shingle-shaped rows. Each sprays
    # from a darker base into an irregular, sun-catching fringe.
    if grade == 0:
        for j in range(11):
            a = offset + TAU*j/7 + r(-.23, .23)
            radius = r(.58, .73) if j < 7 else r(.17, .39)
            side = V([cos(a),0.,sin(a)])
            tangent = V([sin(a),0.,-cos(a)])
            height = .59 * (1.-radius**1.65) + slope * side[0] * radius
            root = center + sizes*(side*radius + Y*height)
            heel = root - side*.43 - .26*Y
            width = r(.31,.56)
            shade = r(.59, .81)
            ridge = root + r(.13,.27)*Y + side*.17 - V([.05*drift, 0., 0.])
            left = root - width*tangent - .10*Y
            right = root + width*tangent - .10*Y
            brim = root + r(.42,.62)*side - .21*Y
            row = [(heel, Y+side, col*.75), (left, .6*Y-tangent, col*.82),
                   (brim - .34*width*tangent + Y*.14, side-.25*tangent, col*1.15),
                   (brim + .55*width*tangent + Y*.08, side+.25*tangent, col*.94),
                   (right,.6*Y + tangent, col*.90)]
            g.fan(row,(ridge,Y,glint*shade + col*(1-shade)),.89)
            g.face((left,-Y,under), (right,-Y,under), (heel,-Y,under), .78)
            g.face((left,-Y,under), (right,-Y,under), (row[2][0], side, col*.86), .75)
            g.face((right,-Y,under), (row[3][0], side,col*.84), (row[2][0],side,col),.75)
        return
    # Secondary shoots grow from the top and the rim. A cluster is a closed
    # pyramid, with cooler recessed bases and brighter new growth at its tips.
    for j in range(122):
        a = offset + j * 2.39996
        distance = (r(.79, .96) if j < 31 else r(.12, .81))
        x, z = cos(a)*distance, sin(a)*distance
        h = .62 * (1-distance**1.8) + x*slope
        p = center + sizes * [x, h, z]
        scale = r(.06, .19)
        tip = p + sizes * [scale*(.65*x-.3*drift), scale * r(1.03, 1.76), .65*scale*z]
        ring = []
        for m in range(6):
            aq = a + m * TAU / 6
            side = V([cos(aq), r(-.22, .18), sin(aq)])
            q = p + scale * sizes * side
            ring.append((q, unit(side + .29*Y), col*r(.80, 1.12)))
        g.fan(ring, (tip, Y, glint*r(.78, 1.08)), .68)
        g.fan(ring, (p - .13*Y - .17*V([x,0,z]), -Y, under), .58)
        # Twelve pairs of angled blades per shoot. The apex of each blade
        # leans outward from the twig towards the sky.
        for s in range(12):
            a1 = a + s*2.39996
            t = r(.32, .96)
            base = blend(p, tip, t)
            side = V([cos(a1), .36, sin(a1)])
            wid = V([-sin(a1), .07, cos(a1)]) * r(.017, .049)
            q = base + side * r(.08, .22) + r(.06,.18)*Y
            dark = col * (.73 + t*.35)
            edge = glint * r(.77, 1.20)
            mid = base + .37*(q-base) + side*.032
            for sign in (-1, 1):
                norm = unit(side + wid*sign*19)
                g.face((base + sign*wid, norm, dark), (mid, side, col),
                       (q, side + Y, edge), .46)


def tree(round_tree, grade):
    trunk, pads = (ROUNDED, ROUND_PADS) if round_tree else (CROOKED, WIND_PADS)
    g = Geometry((101 if round_tree else 22) + grade)
    if grade == 2:
        # At the horizon a low sided trunk and four masses carry the shape.
        path = [[0,-.28,0,.53], [0 if round_tree else -1.45, 2.36,0,.39],
                [0 if round_tree else -2.83,5.41,0,.15]]
        # Use only the large trunk gesture and four masses at the horizon.
        limb(g, path, 3, grade)
        for pos, size in ([
            ((0,2.29,0),(2.77,1.5,2.32)), ((1.17,3.35,.85),(2.16,2.05,1.91)),
            ((-1.38,3.68,-.45),(1.86,2.21,2.28)), ((-.09,4.46,0),(2.28,2.4,2.06)),
        ] if round_tree else [
            ((-.23,2.95,0),(2.71,1.51,1.96)), ((-3.84,3.49,.19),(2.38,1.33,1.86)),
            ((-4.69,4.79,0),(2.34,1.85,1.69)), ((-1.67,4.52,0),(2.82,2.08,2.1)),
        ]):
            pad(g, pos, size, 2, 1., not round_tree)
        return g
    if grade == 1:
        limb(g, [trunk[i] for i in (0, 2, 4, 6, 8, 10, 12)], 3, grade)
    else:
        limb(g, trunk, 7 if grade == 0 else 15, grade)
        for i in range(5 if grade == 0 else 8):
            a = i*2.39996
            u = V([cos(a), 0., sin(a)])
            limb(g, [(*(.13*u + Y*.48), .21), (*(.58*u + .03*Y), .14),
                     (*(u*g.r(.9, 1.52) - .16*Y), .04)], 4 if grade == 0 else 8, grade)
    if grade == -1:
        # Old bark rises above the trunk in short, irregular tapered flakes.
        for q in range(116):
            at = int(g.r(0, 8.99))
            start, end = V(trunk[at][:3]), V(trunk[at+1][:3])
            ax = unit(end-start)
            side = unit(np.cross(ax, V([.11,0.,1.])))
            out = unit(np.cross(side, ax))
            a = q*2.39996
            spoke = sin(a)*side + cos(a)*out
            origin = blend(start,end,g.r(.16,.85))
            radius = .51*(trunk[at][3] + trunk[at+1][3])
            c = origin + spoke*radius*.92
            left = np.cross(ax, spoke)*radius*g.r(.06,.19)
            h = ax*g.r(.045, .17)
            cap = c + spoke*radius*.12
            hue = rgb(0x925E3F)*g.r(.71,1.16)
            for sign in (-1,1):
                mid = (c+sign*left - spoke*radius*.08, spoke, hue*.8)
                g.face((c+h, spoke, hue),mid,(cap,spoke,hue*1.14),.44)
                g.face((c-h, spoke,hue*.66),mid,(cap,spoke,hue*1.14),.44)
    for i, (station, elbow, pos, size) in enumerate(pads):
        start = V(trunk[station][:3])
        tip, mid = V(pos), V(elbow)
        thick = min(trunk[station][3] * .74, .16)
        if grade < 1:
            angle = g.r(-.22, .22)
            bend = blend(start, mid, .70) + V([.07, -.12, angle])
            lifted = blend(mid, tip, .58) + V([-.06, .08, -angle])
            limb(g, [(*start, thick), (*bend, thick*.82), (*mid, thick*.68),
                     (*lifted, thick*.45), (*tip, .019)], 4 if grade == 0 else 9, grade, True)
            count = 1 if grade == 0 else 6
            for j in range(count):
                a = j*2.39996 + i
                end = tip + V(size) * [.65*cos(a), .13, .65*sin(a)]
                m = blend(mid, end, .67) - .1*Y
                limb(g, [(*mid, .045), (*m, .036), (*end, .011)], 3 if grade == 0 else 6, grade, True)
        elif i < 9:
            # Match the control points retained by the coarser trunk.
            station -= station % 2
            start = V(trunk[station][:3])
            limb(g, [(*start, thick*1.11), (*tip, .055)], 3, grade, True)
        pad(g, pos, size, grade, (.83 + .29*i/9.) * g.r(.95, 1.05), not round_tree)
    return g

# An outcrop cut by two sets of inclined joints. All drystone blocks share a
# bedding direction but break independently, creating deep interlocking seams.
BLOCKS = [
    (-.43, -.09, 1.20, 1.08, 2.21, .18, 0x8C7D6B),
    (.67, -.42, 1.14, .82, 1.65, -.24, 0x8B8076),
    (.29, .80, .95, .58, 1.17, .22, 0x786F66),
    (-1.34, .33, .67, .73, 1.15, -.47, 0xA78F72),
    (1.31, .37, .67, .72, .87, .46, 0x877D72),
    (-.86, 1.12, .69, .41, .55, .45, 0x746A61),
    (.63, -1.07, .81, .57, .73, -.36, 0x938276),
    (-1.24, -.84, .66, .49, .58, -.4, 0xA08D73),
    (.98, 1.03, .45, .37, .44, .5, 0xA2998A),
]


def stone_block(g, block, grade, j):
    x, z, sx, sz, h, angle, paint = block
    colour = rgb(paint)
    rng = Random(199+j)
    r = rng.uniform
    profile = {
        -1: [(-.18, .84, .52), (.13, 1.01, .66), (.24, .96, .76),
             (.29, .89, .64), (.31, .91, .65), (.325, .99, .76),
             (.51, .95, .83), (.61, .92, .79), (.619, .91, .65),
             (.644, .90, .62), (.662, .94, 1.02), (.75, .93, .94),
             (.84, .90, .98), (.97, .73, 1.07), (1., .6, 1.13)],
        0: [(-.23, .88, .55), (.34, .99, .74), (.58, .93, .79),
            (.605, .86, .56), (.645, .96, .95), (.85, .90, .99), (1., .64, 1.11)],
        1: [(-.24, .92, .61), (.62, .97, .83), (1., .68, 1.12)],
        2: [(-.28, 1., .68), (1., .71, 1.05)]
    }[grade]
    if grade == 0 and j > 2:
        profile = [profile[i] for i in (0,1,5,6)]
    sides = {-1:21, 0:7 if j < 3 else 5, 1:4, 2:4}[grade]
    # Rounded rectangular fracture outline. Use corners in a cyclic order.
    rim = []
    for i in range(sides):
        a = TAU*(i+.36+r(-.15,.15))/sides
        squash = lambda v: np.sign(v) * abs(v)**.66
        u, v = squash(cos(a))*r(.87, 1.05), squash(sin(a))*r(.82, 1.05)
        dx, dz = u*sx*cos(angle) - v*sz*sin(angle), v*sz*cos(angle) + u*sx*sin(angle)
        rim.append((dx, dz, r(.90, 1.11), r(-.07, .07)))
    old = None
    for k, (t, radius, light) in enumerate(profile):
        ring = []
        for i, (dx, dz, tint, rough) in enumerate(rim):
            fac = radius*r(.965, 1.033)
            px = x + dx*fac + .17*(t-.2)*h
            pz = z + dz*fac + .03*(t-.2)*h
            py = h*t + (dx*.22 - dz*.09)*min(h, 1.1) + rough*h*.63
            if k == 0:
                py = -.21 - .08*abs(rough)*h
            direction = unit(V([dx / sx**2, (.18 if t < .87 else .68), dz / sz**2]))
            pigment = colour * tint * light * r(.95, 1.05)
            pigment = blend(pigment, rgb(0x414153), max(0., .41-.47*t))
            if grade == -1 and .24 < t < .84 and r(0, 1) < .1:
                pigment = blend(pigment, rgb(0x979657), .28)
            ring.append((V([px, py, pz]), direction, pigment))
        if old is None:
            g.fan(ring, (V([x, -.28*h, z]), -Y, colour*.56), .12, .59)
        else:
            g.band(old, ring, .24 if grade == -1 else .17, .59)
        old = ring
    cap = (V([x + .15*h, 1.035*h, z]), unit(Y - V([.30, 0, -.14])), colour * 1.13)
    g.fan(old, cap, .17, .59)


def rock(grade):
    g = Geometry(23)
    for j, block in enumerate(BLOCKS[:{-1:9, 0:9, 1:5, 2:2}[grade]]):
        stone_block(g, block, grade, j)
    return g


def shingle(g, offset, spans, tone, grade, i):
    r = Random(497+i).uniform
    c = V(offset)
    u = V(spans)
    n = {-1:12, 0:5 if i < 7 else 4, 1:4, 2:3}[grade]
    profile = {-1:[(.46,-.61), (.79,-.38), (1.,.1), (.84,.6), (.56,.88)],
               0:[(.94,-.19),(.76,.53)] if i < 7 else [(1.,.21)],
               1:[(1.04,.18)],
               2:[(1.09,.16)]}[grade]
    off = r(0,TAU)
    tilt = r(-.39,.36)
    prev = None
    for ix, (f, y) in enumerate(profile):
        ring = []
        for k in range(n):
            a = TAU*(k+.24*ix)/n + off
            norm = V([cos(a)*f, y+tilt*cos(a)*f, sin(a)*f])
            p = c + u*norm*r(.91,1.11)
            ring.append((p, unit(norm), tone * r(.91,1.06) * (.87+.24*y)))
        if prev:
            g.band(prev, ring, .78, 2.1)
        else:
            g.fan(ring, (c - Y*u[1]*.85, -Y, tone*.53), .67, 2.1)
        prev = ring
    g.fan(prev, (c + Y*u[1], Y, tone*1.15), .72, 2.1)


def pebbles(grade):
    g = Geometry(714)
    palette = [0xb6a187,0x888074,0x58575c,0x927d65,0xc1afa0,0x71685d,0x63676b,0xb3a88c]
    pos = [(-.26, -.13, .207), (.135, .12, .167), (.57, -.12, .131),
           (-.6,.24,.112), (.03,-.39,.103), (.48,.31,.097)]
    r = Random(315).uniform
    for j in range(800):
        size = .10*r(.66, 1.16) if j < 26 else .082*r(.21,1)
        a, l = r(0, TAU), sqrt(r(0, 1))
        x = .86*l*cos(a)
        z = .61*l*sin(a)
        if all((x-cx)**2 + (z-cz)**2 > (.97*(size+cs))**2 for cx, cz, cs in pos):
            pos.append((x,z,size))
        if len(pos) >= 115:
            break
    size_rng = Random(331).uniform
    for i, (x, z, size) in enumerate(pos[:{-1:115, 0:48, 1:13, 2:6}[grade]]):
        scale = size*(1.13 if grade > 0 else 1)
        shingle(g, (x, .08*scale, z), (scale, scale * size_rng(.39,.85), scale*size_rng(.57,.98)),
                rgb(palette[i%len(palette)]), grade, i)
    return g


if __name__ == '__main__':
    for label, create in [('pine_windswept', lambda lod: tree(False, lod)),
                          ('pine_round', lambda lod: tree(True, lod)),
                          ('shore_rock', rock), ('pebble_patch', pebbles)]:
        write(label, [create(lod) for lod in (0,1,2)])
        write(label, [create(-1)], master=True)
