"""
Builds the three plush-vinyl "chibi" soccer characters (blue player, red enemy,
yellow goalkeeper) from ONE shared character model dressed in different kits.

Every dimension in this file was MEASURED from the three reference turnaround sheets
(front / side / back / 3-4 views): face width, chin / hairline / eye / mouth heights,
hair thickness, torso taper, sleeve shape, fist size, and the toe-out "loaf" shoes.

Run (Blender 4.2+ or the `bpy` pip module, e.g. 5.x):

    blender --background --python blender/scripts/build_chibi_characters.py
    python  blender/scripts/build_chibi_characters.py [-- enemy player goalkeeper]

Outputs:
    blender/scenes/chibi_<kit>.blend      (editable originals)
    public/models/<role>.glb              (player / enemy / goalkeeper)

Conventions: Blender Z-up with the character facing -Y (exports to glTF Y-up, +Z forward).
Shapes are authored in "game axes" (X right, Y up, Z forward) in units of FACE WIDTH (1.0),
multiplied by SCALE and converted to Blender axes by `B()`. y = 0 is the floor.
"""

import math
import os
import random
import sys

import bpy  # noqa: must be imported before bmesh when using the pip `bpy` module
import bmesh
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
SCENES_DIR = os.path.join(REPO_ROOT, "blender", "scenes")
MODELS_DIR = os.path.join(REPO_ROOT, "public", "models")
TEX_DIR = os.path.join(REPO_ROOT, "blender", "textures")

SCALE = 1.25            # metres per face width (total height ~2.1 face widths ~= 2.6 m)
CHIN = 1.08             # height of the chin above the floor (all kits)

# --------------------------------------------------------------------------------------
# Kits. Colours are sRGB hex (tuned so the in-game render matches the reference colours).
# `head` values are measured per reference sheet, in face widths, relative to the chin.
# --------------------------------------------------------------------------------------
SKIN = "#FCC4A1"

KITS = {
    "enemy": dict(
        shirt="#E22A2B", yoke="#9C1B27", sleeve="#D62427", shorts="#BB1A1D",
        shoe="#F43032", shoe_white="#F2EAEF",
        hand=SKIN, hand_r=(0.19, 0.205, 0.21),
        hair="#6A4332", eye="#3A2217",
        head=dict(ry_bot=0.42, ry_top=0.50, rz=0.52, hair_c=0.50, hair_r=(0.535, 0.535, 0.54),
                  phi0=55.0, eye_dx=0.082, eye_r=0.033, eye_e=0.369, mouth_m=0.190, mouth_r=0.017, ear_c=0.20),
        shoe_h=0.27, white_c=-0.40,
    ),
    "player": dict(
        shirt="#7FBBFA", yoke="#2F4A7C", sleeve="#74B2F2", shorts="#5A98E1",
        shoe="#3A5486", shoe_white="#F2EEF5",
        hand=SKIN, hand_r=(0.19, 0.205, 0.21),
        hair="#5A4033", eye="#3A2217", head_k=0.77,
        head=dict(ry_bot=0.52, ry_top=0.62, rz=0.55, hair_c=0.66, hair_r=(0.62, 0.64, 0.62),
                  phi0=54.0, eye_dx=0.082, eye_r=0.033, eye_e=0.467, mouth_m=0.226, mouth_r=0.017, ear_c=0.31),
        shoe_h=0.29, white_c=-0.15,
    ),
    "goalkeeper": dict(
        shirt="#FECB23", yoke="#2A2420", sleeve="#F5C21E", shorts="#2A2724",
        shoe="#FECA24", shoe_white="#F3EBEA",
        hand="#FAEADA", hand_r=(0.205, 0.215, 0.22),
        hair="#4D4440", eye="#5A2D1C",
        head=dict(ry_bot=0.42, ry_top=0.50, rz=0.52, hair_c=0.52, hair_r=(0.55, 0.54, 0.55),
                  phi0=57.0, eye_dx=0.082, eye_r=0.033, eye_e=0.353, mouth_m=0.166, mouth_r=0.017, ear_c=0.23),
        shoe_h=0.30, white_c=-0.08,
    ),
}

# The teammate ("みかた") wears the player's blue kit; black hair tells them apart.
KITS["ally"] = {**KITS["player"], "hair": "#2A2321"}


# --------------------------------------------------------------------------------------
# Helpers
# --------------------------------------------------------------------------------------
def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def linear_to_srgb(c):
    return c * 12.92 if c <= 0.0031308 else 1.055 * (max(c, 0.0) ** (1 / 2.4)) - 0.055


def hex_lin(h):
    h = h.lstrip("#")
    return tuple(srgb_to_linear(int(h[i:i + 2], 16) / 255.0) for i in (0, 2, 4))


def scale_col(c, k):
    return (c[0] * k, c[1] * k, c[2] * k)


def B(p):
    """game axes (x right, y up, z forward) in face widths -> Blender metres."""
    return Vector((p[0] * SCALE, -p[2] * SCALE, p[1] * SCALE))


def smoothstep(e0, e1, x):
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)


def lerp(a, b, t):
    return a + (b - a) * t


def sgnpow(v, e):
    return math.copysign(abs(v) ** e, v)


HEAD_K = 1.0            # uniform scale of everything on the Head bone about the neck (per kit)


class Part:
    """A bmesh being built in game axes, later converted to a Blender object."""

    def __init__(self, name, bone, mat="clay", ao=True):
        self.name = name
        self.bone = bone
        self.mat = mat
        self.ao = ao
        self.bm = bmesh.new()
        self.col = self.bm.verts.layers.color.new("Col")
        self.uv = self.bm.loops.layers.uv.new("UVMap")
        self.vuv = {}

    def vert(self, p, color=(1, 1, 1), uv=None):
        if self.bone == "Head" and HEAD_K != 1.0:
            p = (p[0] * HEAD_K, CHIN + (p[1] - CHIN) * HEAD_K, p[2] * HEAD_K)
        v = self.bm.verts.new(B(p))
        # The glTF exporter treats colour attributes as sRGB and linearises them, so store sRGB.
        v[self.col] = (linear_to_srgb(color[0]), linear_to_srgb(color[1]), linear_to_srgb(color[2]), 1.0)
        if uv is not None:
            self.vuv[v] = uv
        return v

    def grid(self, rows, wrap):
        for i in range(len(rows) - 1):
            r0, r1 = rows[i], rows[i + 1]
            n = len(r0)
            last = n if wrap else n - 1
            for j in range(last):
                jn = (j + 1) % n
                try:
                    self.bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
                except ValueError:
                    pass

    def finish(self, outward_ref, merge=True):
        bm = self.bm
        if merge:
            bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
            self.vuv = {v: uv for v, uv in self.vuv.items() if v.is_valid}
        bad = [f for f in bm.faces if f.calc_area() < 1e-10]
        if bad:
            bmesh.ops.delete(bm, geom=bad, context='FACES')
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        ref = B(outward_ref)
        score = sum(f.normal.dot(f.calc_center_median() - ref) * f.calc_area() for f in bm.faces)
        if score < 0:
            for f in bm.faces:
                f.normal_flip()
        for f in bm.faces:
            f.smooth = True
            for loop in f.loops:
                if loop.vert in self.vuv:
                    loop[self.uv].uv = self.vuv[loop.vert]
        mesh = bpy.data.meshes.new(self.name)
        bm.to_mesh(mesh)
        bm.free()
        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.collection.objects.link(obj)
        return obj


# --------------------------------------------------------------------------------------
# Generic shapes
# --------------------------------------------------------------------------------------
def unit_sphere_rows(segs, rings):
    rows = []
    for i in range(rings + 1):
        th = math.pi * i / rings
        row = []
        for j in range(segs):
            ph = 2 * math.pi * j / segs
            row.append((math.sin(th) * math.sin(ph), math.cos(th), math.sin(th) * math.cos(ph)))
        rows.append(row)
    return rows


def build_ellipsoid(part, shape_fn, color_fn, segs=48, rings=32):
    rows = []
    for urow in unit_sphere_rows(segs, rings):
        row = []
        for u in urow:
            p = shape_fn(u)
            row.append(part.vert(p, color_fn(p, u)))
        rows.append(row)
    part.grid(rows, wrap=True)


def build_lathe(part, profile, n_exp, color, segs=64, rings=44):
    """Superellipse lathe. profile: list of (y, rx, rz) sorted by y; linearly resampled."""
    ys = [p[0] for p in profile]
    rxs = [p[1] for p in profile]
    rzs = [p[2] for p in profile]
    rows = []
    for i in range(rings + 1):
        y = ys[0] + (ys[-1] - ys[0]) * i / rings
        rx = float(np.interp(y, ys, rxs))
        rz = float(np.interp(y, ys, rzs))
        row = []
        for j in range(segs):
            a = 2 * math.pi * j / segs
            p = (rx * sgnpow(math.sin(a), 2.0 / n_exp), y, rz * sgnpow(math.cos(a), 2.0 / n_exp))
            row.append(part.vert(p, color))
        rows.append(row)
    part.grid(rows, wrap=True)


def _frame(axis):
    """Orthonormal (u, w) spanning the plane perpendicular to `axis`; u is x-ish, w is z-ish."""
    axis = Vector(axis).normalized()
    ref = Vector((0, 0, 1))
    w = (ref - axis * ref.dot(axis)).normalized()
    u = axis.cross(w).normalized()
    if u.x < 0:
        u = -u
    return axis, u, w


def build_capsule(part, p0, p1, r0, r1, color, zscale=1.0, segs=32, rings=4, cap_rings=6, round0=True, round1=True):
    """Tube p0 -> p1 (game axes) with elliptical section (z stretched by zscale), optional round ends."""
    p0v, p1v = Vector(p0), Vector(p1)
    axis, u, w = _frame(p1v - p0v)

    def ring(center, r):
        out = []
        for j in range(segs):
            a = 2 * math.pi * j / segs
            q = center + u * (math.cos(a) * r) + w * (math.sin(a) * r * zscale)
            out.append(part.vert(tuple(q), color))
        return out

    rows = []
    if round0:
        for k in range(cap_rings):
            be = (math.pi / 2) * k / cap_rings
            rows.append(ring(p0v - axis * (r0 * math.cos(be)), r0 * math.sin(be)))
    else:
        rows.append(ring(p0v, 0.0))
    for i in range(rings + 1):
        t = i / rings
        rows.append(ring(p0v.lerp(p1v, t), r0 + (r1 - r0) * t))
    if round1:
        for k in range(cap_rings - 1, -1, -1):
            be = (math.pi / 2) * k / cap_rings
            rows.append(ring(p1v + axis * (r1 * math.cos(be)), r1 * math.sin(be)))
    else:
        rows.append(ring(p1v, 0.0))
    part.grid(rows, wrap=True)


def build_torus_along(part, center, axis_dir, r_major, r_minor, color, zscale=1.0, segs=40, tsegs=10):
    """Small lip ring around an axis (used for the sleeve end)."""
    axis, u, w = _frame(axis_dir)
    rows = []
    for j in range(segs):
        a = 2 * math.pi * j / segs
        radial = (u * math.cos(a) + w * (math.sin(a) * zscale)).normalized()
        c = Vector(center) + u * (math.cos(a) * r_major) + w * (math.sin(a) * r_major * zscale)
        row = []
        for k in range(tsegs):
            b = 2 * math.pi * k / tsegs
            q = c + radial * (r_minor * math.cos(b)) + axis * (r_minor * math.sin(b))
            row.append(part.vert(tuple(q), color))
        rows.append(row)
    part.grid(rows + [rows[0]], wrap=True)


# --------------------------------------------------------------------------------------
# Skull / face (rounded box: broad flat chin, high egg-shaped dome)
# --------------------------------------------------------------------------------------
class Skull:
    def __init__(self, h):
        self.cy = CHIN + h["ry_bot"]
        self.rx = 0.5
        self.rz = h["rz"]
        self.ry_top = h["ry_top"]
        self.ry_bot = h["ry_bot"]
        self.q_top, self.q_bot = 2.0, 2.4

    def ry(self, b):
        return lerp(self.ry_bot, self.ry_top, smoothstep(-0.12, 0.12, b))

    def q(self, b):
        return lerp(self.q_bot, self.q_top, smoothstep(-0.3, 0.3, b))

    def radial(self, d):
        q = self.q(d[1])
        return (abs(d[0]) ** q + abs(d[1]) ** q + abs(d[2]) ** q) ** (-1.0 / q)

    def flat(self, c):
        return 1.0 - 0.03 * smoothstep(0.0, 0.55, c)

    def shape(self, u):
        r = self.radial(u)
        return (self.rx * u[0] * r, self.cy + self.ry(u[1]) * u[1] * r, self.rz * self.flat(u[2]) * u[2] * r)

    def rel_radius(self, p):
        """How far a point is from the skull centre relative to the surface along its direction
        (1.0 == exactly on the surface, <1 inside)."""
        x, y, z = p[0], p[1] - self.cy, p[2]
        b = 0.0
        v = (x / self.rx, y / self.ry(b), z / self.rz)
        n = 1e-9
        for _ in range(4):                 # ry depends on the direction's vertical component
            v = (x / self.rx, y / self.ry(b), z / self.rz)
            n = math.sqrt(v[0] ** 2 + v[1] ** 2 + v[2] ** 2) or 1e-9
            b = v[1] / n
        d = (v[0] / n, v[1] / n, v[2] / n)
        return n / self.radial(d)

    def front_z(self, x, y):
        lo, hi = 0.0, 0.8
        for _ in range(40):
            mid = (lo + hi) / 2
            if self.rel_radius((x, y, mid)) < 1.0:
                lo = mid
            else:
                hi = mid
        return lo


# Buzz-cut hairline: a single smooth curve (no steps). Offsets are degrees of polar angle added to
# `phi0`, indexed by azimuth (0 = front, 90 = side, 180 = back). The nape stays high (ear level).
HAIRLINE_BASE = [(0, 0), (30, 6), (55, 19), (75, 33), (90, 41), (110, 52), (140, 63), (180, 68)]
SIDEBURN_DEG, SIDEBURN_AZ, SIDEBURN_SIGMA = 15.0, 82.0, 8.0     # tapered sideburn in front of the ear


def hairline_curve(phi0):
    """Polar angle (degrees from the crown) at which the hair ends, for azimuth 0..180 deg."""
    xs = np.arange(0, 181, 1.0)
    ys = np.interp(xs, [a for a, _ in HAIRLINE_BASE], [phi0 + b for _, b in HAIRLINE_BASE])
    ys = ys + SIDEBURN_DEG * np.exp(-0.5 * ((xs - SIDEBURN_AZ) / SIDEBURN_SIGMA) ** 2)
    k = np.exp(-0.5 * (np.arange(-9, 10) / 3.0) ** 2)
    k /= k.sum()
    padded = np.concatenate([ys[9:0:-1], ys, ys[-2:-11:-1]])
    return xs, np.convolve(padded, k, mode="valid")[: len(xs)]


def build_hair(part, skull, h, shell=0, N=72, R=28):
    """Hair cap: a sphere (centre/radii from the sheet) trimmed at the hairline, never closer than a
    minimum clearance to the skull. `shell` > 0 offsets the surface outward for fur shells."""
    cx, cy, cz = 0.0, CHIN + h["hair_c"], -0.04
    rx, ry, rz = h["hair_r"]
    xs, ph = hairline_curve(h["phi0"])
    off = 0.0068 * shell
    rows = []
    for i in range(R + 1 + 3):
        row = []
        for j in range(N + 1):
            alpha = -math.pi + 2 * math.pi * j / N
            pm = math.radians(float(np.interp(abs(math.degrees(alpha)), xs, ph)))
            if i <= R:
                phi, roll = pm * i / R, 1.0
            else:
                k = i - R
                if shell > 0:
                    row.append(row[-1] if row else part.vert((0, 0, 0)))
                    continue
                phi, roll = pm + math.radians(2.0) * k, (0.99, 0.96, 0.9)[k - 1]
            d = (math.sin(alpha) * math.sin(phi), math.cos(phi), math.cos(alpha) * math.sin(phi))
            tuck = 1.0 - 0.30 * smoothstep(math.radians(92), math.radians(140), phi)
            p = [cx + rx * tuck * d[0], cy + ry * d[1], cz + rz * tuck * d[2]]
            rel = skull.rel_radius(p)                       # push out so skin never pokes through
            clear = 1.07
            if rel < clear:
                s = clear / max(rel, 1e-6)
                p = [p[0] * s, skull.cy + (p[1] - skull.cy) * s, p[2] * s]
            nrm = Vector((d[0] / rx, d[1] / ry, d[2] / rz)).normalized()
            p = [p[0] + nrm.x * off, p[1] + nrm.y * off, p[2] + nrm.z * off]
            p = [cx + (p[0] - cx) * roll, cy + (p[1] - cy) * roll, cz + (p[2] - cz) * roll]
            uv = (j / N * 7.0, (phi / math.pi) * 3.6)
            row.append(part.vert(tuple(p), (1, 1, 1), uv))
        rows.append(row)
    part.grid(rows, wrap=False)


def build_ear(part, side, skin, h):
    """Thick rounded ear with a hollow on the outer face; sits slightly behind the head centre."""
    cy = CHIN + h["ear_c"]
    cx, cz = 0.5 * side, -0.10
    rx, ry, rz = 0.09, 0.155, 0.15

    def shape(u):
        a, b, c = u
        out = a * side                                          # +1 = facing away from the head
        dimple = 0.0
        if out > 0.15:
            d2 = (b / 0.72) ** 2 + (c / 0.72) ** 2
            dimple = 0.5 * max(0.0, 1 - d2) * rx
        x_off = 0.03 + rx * out - (dimple if out > 0 else 0.0)
        return (cx + side * x_off, cy + b * ry, cz + c * rz)

    build_ellipsoid(part, shape, lambda p, u: skin, segs=32, rings=22)


# --------------------------------------------------------------------------------------
# Torso with V yoke, collar notch, sleeves, arms
# --------------------------------------------------------------------------------------
TORSO_PROFILE = [(0.49, 0.268, 0.300), (0.55, 0.266, 0.295), (0.75, 0.255, 0.272), (0.94, 0.245, 0.246),
                 (0.99, 0.230, 0.226), (1.013, 0.196, 0.182), (1.028, 0.145, 0.128), (1.034, 0.0, 0.0)]
TORSO_N = 2.5
YOKE_TIP, YOKE_SLOPE = 0.908, 0.43
NECK_HALF, NECK_DEPTH = 0.09, 0.05
YOKE_TOP = 1.026


def torso_radii(y):
    ys = [p[0] for p in TORSO_PROFILE]
    return float(np.interp(y, ys, [p[1] for p in TORSO_PROFILE])), float(np.interp(y, ys, [p[2] for p in TORSO_PROFILE]))


def yoke_boundary(x):
    return YOKE_TIP + YOKE_SLOPE * (math.sqrt(x * x + 0.02 ** 2) - 0.02)


def build_yoke(part, color, segs=140, rows_n=14):
    """Dark V-shaped yoke shell; its lower edge follows the exact V line. A small V-neck opening
    is left at the front for the skin patch."""
    cols = []
    rx_top, _ = torso_radii(YOKE_TOP)
    for j in range(segs):
        a = 2 * math.pi * j / segs
        sx, sz = sgnpow(math.sin(a), 2.0 / TORSO_N), sgnpow(math.cos(a), 2.0 / TORSO_N)
        yb = min(yoke_boundary(rx_top * sx), YOKE_TOP - 0.02)
        ytop = YOKE_TOP
        if sz > 0:
            nx = abs(rx_top * sx)
            if nx < NECK_HALF:
                ytop = YOKE_TOP - NECK_DEPTH * (1 - nx / NECK_HALF)
        col = []
        for i in range(rows_n + 1):
            t = i / rows_n
            y = yb + (ytop - yb) * t
            rx, rz = torso_radii(y)
            lift = 1.0 + 0.016 * min(1.0, t * 6.0)
            col.append(part.vert((rx * sx * lift, y, rz * sz * lift), color))
        cols.append(col)
    for j in range(segs):
        jn = (j + 1) % segs
        for i in range(rows_n):
            try:
                part.bm.faces.new((cols[j][i], cols[jn][i], cols[jn][i + 1], cols[j][i + 1]))
            except ValueError:
                pass


def build_neck_patch(part, skin, steps=8):
    """Skin-coloured V in the collar opening (the reference has no long neck, just this notch)."""
    rows = []
    for i in range(steps + 1):
        t = i / steps
        y = lerp(YOKE_TOP - NECK_DEPTH, YOKE_TOP + 0.004, t)
        half = NECK_HALF * t
        row = []
        for k in range(5):
            x = -half + 2 * half * k / 4
            rx, rz = torso_radii(y)
            zz = rz * math.sqrt(max(0.0, 1 - (x / max(rx, 1e-6)) ** 2)) * 1.016 + 0.004
            row.append(part.vert((x, y, zz), skin))
        rows.append(row)
    part.grid(rows, wrap=False)


# --------------------------------------------------------------------------------------
# Shoes: toe-out loaf, low red toe, high white heel, red rubber rim
# --------------------------------------------------------------------------------------
SHOE_CX = 0.41
SHOE_Z0 = 0.17
SHOE_A, SHOE_B = 0.50, 0.33
SHOE_YAW = math.radians(30)
SHOE_WHITE_C = -0.20 # default; kits override via `white_c`         # heel cap: white where the long-axis coordinate c < this
SHOE_RIM = 0.045


def shoe_shape_fn(side, height):  # noqa
    sy, cyaw = math.sin(SHOE_YAW) * side, math.cos(SHOE_YAW)

    def shape(u):
        a, b, c = u
        wf = 1.0 - 0.10 * smoothstep(0.0, 1.0, c) ** 1.5              # narrower toe
        x_l = SHOE_B * wf * a
        z_l = SHOE_A * c
        hf = 1.0 - 0.22 * smoothstep(-0.2, 1.0, c)                      # lower toe, higher heel
        y = height * hf * (b ** 0.62) if b > 0 else 0.012 * b
        x = x_l * cyaw + z_l * sy                                       # yaw: toe points outward-forward
        z = -x_l * sy + z_l * cyaw
        return (side * SHOE_CX + x, y, SHOE_Z0 + z)
    return shape


def build_shoe(part, side, kit):
    main = hex_lin(kit["shoe"])
    shape = shoe_shape_fn(side, kit["shoe_h"])
    build_ellipsoid(part, shape, lambda p, u: scale_col(main, 0.72) if p[1] < SHOE_RIM else main, segs=56, rings=34)


def build_shoe_patch(part, side, kit, lift=0.005, c_rows=26, psi_steps=26):
    """White heel cap as its own shell: a straight cut perpendicular to the shoe's long axis."""
    white = hex_lin(kit["shoe_white"])
    shape = shoe_shape_fn(side, kit["shoe_h"])
    b_min = 0.22
    rows = []
    for i in range(c_rows + 1):
        c = -1.0 + (kit.get('white_c', SHOE_WHITE_C) + 1.0) * i / c_rows
        rho = math.sqrt(max(0.0, 1 - c * c))
        if rho < 1e-4:
            continue
        psi0 = math.asin(min(1.0, b_min / rho)) if rho > b_min else math.pi / 2
        psi1 = math.pi - psi0
        row = []
        for k in range(psi_steps + 1):
            psi = psi0 + (psi1 - psi0) * k / psi_steps
            px, py, pz = shape((rho * math.cos(psi), rho * math.sin(psi), c))
            nv = Vector((px - side * SHOE_CX, py - 0.1, pz - SHOE_Z0)).normalized()
            row.append(part.vert((px + lift * nv.x, py + lift * nv.y, pz + lift * nv.z), white))
        rows.append(row)
    part.grid(rows, wrap=False)


# --------------------------------------------------------------------------------------
# Textures & materials
# --------------------------------------------------------------------------------------
def make_hair_textures(kit_name, base_hex):
    """Tileable short curly-fur textures: opaque base, RGBA strand layer, and a normal map."""
    from PIL import Image, ImageDraw
    rnd = random.Random(11)
    n = 256
    base_lin = np.array(hex_lin(base_hex))

    def col(t):
        c = np.clip(base_lin * (0.72 + 0.75 * t), 0, 1)
        s = np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(c, 1 / 2.4) - 0.055)
        return tuple(int(v * 255) for v in s)

    def strokes(img, count, wmin, wmax):
        d = ImageDraw.Draw(img)
        for _ in range(count):
            x, y = rnd.uniform(0, n), rnd.uniform(0, n)
            ang = rnd.uniform(0, 2 * math.pi)
            length = rnd.uniform(6, 15)
            curl = rnd.uniform(-0.18, 0.18)
            fill = col(rnd.random()) + (255,)
            pts = [(x + math.cos(ang + curl * s) * length * s / 6.0, y + math.sin(ang + curl * s) * length * s / 6.0)
                   for s in range(7)]
            w = int(round(rnd.uniform(wmin, wmax)))
            for ox in (-n, 0, n):
                for oy in (-n, 0, n):
                    d.line([(px + ox, py + oy) for px, py in pts], fill=fill, width=w)

    os.makedirs(TEX_DIR, exist_ok=True)
    base = Image.new("RGBA", (n, n), col(0.15) + (255,))
    strokes(base, 2600, 1, 3)
    base_path = os.path.join(TEX_DIR, f"hair_{kit_name}_base.png")
    base.convert("RGB").save(base_path)

    strand = Image.new("RGBA", (n, n), (0, 0, 0, 0))
    strokes(strand, 2300, 1, 3)
    strand_path = os.path.join(TEX_DIR, f"hair_{kit_name}_strands.png")
    strand.save(strand_path)

    a = np.array(base.convert("L")).astype(np.float32) / 255.0
    gx = np.roll(a, -1, axis=1) - np.roll(a, 1, axis=1)
    gy = np.roll(a, -1, axis=0) - np.roll(a, 1, axis=0)
    nx, ny, nz = -gx * 3.0, -gy * 3.0, np.ones_like(gx)
    ln = np.sqrt(nx * nx + ny * ny + nz * nz)
    nrm = np.stack([nx / ln, ny / ln, nz / ln], axis=-1) * 0.5 + 0.5
    normal_path = os.path.join(TEX_DIR, f"hair_{kit_name}_normal.png")
    Image.fromarray((nrm * 255).astype(np.uint8)).save(normal_path)
    return {"base": base_path, "strands": strand_path, "normal": normal_path}


def make_materials(kit, tex):
    mats = {}

    def new_mat(name):
        m = bpy.data.materials.new(name)
        try:
            m.use_nodes = True
        except Exception:
            pass
        return m, m.node_tree.nodes["Principled BSDF"], m.node_tree

    def image_node(nt, path, noncolor=False):
        img = bpy.data.images.load(path, check_existing=True)
        if noncolor:
            img.colorspace_settings.name = "Non-Color"
        img.pack()
        node = nt.nodes.new("ShaderNodeTexImage")
        node.image = img
        return node

    m, bsdf, nt = new_mat("Clay")
    attr = nt.nodes.new("ShaderNodeVertexColor")
    attr.layer_name = "Col"
    nt.links.new(attr.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.6
    bsdf.inputs["Specular IOR Level"].default_value = 0.3
    # (no sheen: it washed the red cloth out with a milky glassy veil)
    mats["clay"] = m

    m, bsdf, nt = new_mat("Eye")
    bsdf.inputs["Base Color"].default_value = (*hex_lin(kit["eye"]), 1)
    bsdf.inputs["Roughness"].default_value = 0.3
    mats["eye"] = m

    m, bsdf, nt = new_mat("Hair")
    tc = image_node(nt, tex["base"])
    nt.links.new(tc.outputs["Color"], bsdf.inputs["Base Color"])
    tn = image_node(nt, tex["normal"], True)
    nm = nt.nodes.new("ShaderNodeNormalMap")
    nm.inputs["Strength"].default_value = 1.0
    nt.links.new(tn.outputs["Color"], nm.inputs["Color"])
    nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    bsdf.inputs["Roughness"].default_value = 0.9
    bsdf.inputs["Specular IOR Level"].default_value = 0.2
    mats["hair"] = m

    m, bsdf, nt = new_mat("HairFur")
    tc = image_node(nt, tex["strands"])
    nt.links.new(tc.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(tc.outputs["Alpha"], bsdf.inputs["Alpha"])
    bsdf.inputs["Roughness"].default_value = 0.9
    bsdf.inputs["Specular IOR Level"].default_value = 0.15
    for attr_name, val in (("blend_method", "CLIP"), ("surface_render_method", "DITHERED")):
        if hasattr(m, attr_name):
            try:
                setattr(m, attr_name, val)
            except Exception:
                pass
    if hasattr(m, "alpha_threshold"):
        m.alpha_threshold = 0.5
    mats["fur"] = m
    return mats


# --------------------------------------------------------------------------------------
# Character assembly
# --------------------------------------------------------------------------------------
BONES = {
    "Root": ((0, 0, 0), None),
    "Body": ((0, 0.40, 0), "Root"),
    "Head": ((0, 1.05, 0), "Body"),
    "Arm.L": ((0.30, 0.93, 0), "Body"),
    "Arm.R": ((-0.30, 0.93, 0), "Body"),
    "Foot.L": ((SHOE_CX, 0.12, SHOE_Z0), "Root"),
    "Foot.R": ((-SHOE_CX, 0.12, SHOE_Z0), "Root"),
}


def build_character(kit_name):
    global HEAD_K
    kit = KITS[kit_name]
    HEAD_K = kit.get("head_k", 1.0)
    h = kit["head"]
    skull = Skull(h)
    skin = hex_lin(SKIN)
    hand_col = hex_lin(kit["hand"])
    parts = []

    # ---- torso (flared trapezoid, flat hem) + V yoke + skin V at the collar ----
    torso = Part("Torso", "Body")
    build_lathe(torso, TORSO_PROFILE, TORSO_N, hex_lin(kit["shirt"]), segs=72, rings=48)
    parts.append((torso, (0, 0.76, 0)))
    yk = Part("Yoke", "Body")
    build_yoke(yk, hex_lin(kit["yoke"]))
    parts.append((yk, (0, 0.76, 0)))
    neck = Part("NeckV", "Body")
    build_neck_patch(neck, skin)
    parts.append((neck, (0, 0.76, 0)))

    neck_cyl = Part("Neck", "Body")
    build_capsule(neck_cyl, (0, 0.985, 0), (0, CHIN + 0.05, 0), 0.125, 0.125, skin, zscale=0.92, segs=28, rings=2,
                  round0=False, round1=False)
    parts.append((neck_cyl, (0, 1.03, 0)))

    shorts = Part("Shorts", "Body")
    sc = hex_lin(kit["shorts"])
    build_ellipsoid(shorts, lambda u: (0.262 * u[0], 0.465 + 0.17 * u[1], 0.262 * u[2]),
                    lambda p, u: sc, segs=44, rings=22)
    parts.append((shorts, (0, 0.47, 0)))

    # ---- head ----
    head = Part("Head", "Head")
    build_ellipsoid(head, skull.shape, lambda p, u: skin, segs=64, rings=48)
    parts.append((head, (0, skull.cy, 0)))
    for side in (1, -1):
        ear = Part(f"Ear_{'L' if side > 0 else 'R'}", "Head")
        build_ear(ear, side, skin, h)
        parts.append((ear, (0.5 * side, CHIN + h["ear_c"], -0.1)))

    white = (1, 1, 1)
    for side in (1, -1):                         # measured eye spacing / size / height per sheet
        ex, ey = h["eye_dx"] * side, CHIN + h["eye_e"]
        ez, er = skull.front_z(ex, ey) - 0.004, h["eye_r"]
        eye = Part(f"Eye_{side}", "Head", mat="eye")
        build_ellipsoid(eye, lambda u, ex=ex, ey=ey, ez=ez, er=er: (ex + er * u[0], ey + er * u[1], ez + er * 0.55 * u[2]),
                        lambda p, u: white, segs=20, rings=14)
        parts.append((eye, (ex, ey, ez)))
    mx, my, mr = 0.0, CHIN + h["mouth_m"], h["mouth_r"]
    mz = skull.front_z(mx, my) - 0.003
    mouth = Part("Mouth", "Head", mat="eye")
    build_ellipsoid(mouth, lambda u: (mx + mr * u[0], my + mr * u[1], mz + mr * 0.8 * u[2]),
                    lambda p, u: white, segs=18, rings=12)
    parts.append((mouth, (mx, my, mz)))

    # ---- hair: base shell + fur shells ----
    hair_ref = (0, CHIN + h["hair_c"], -0.04)
    hair = Part("Hair", "Head", mat="hair")
    build_hair(hair, skull, h, shell=0, N=80, R=32)
    parts.append((hair, hair_ref))
    for s in range(1, 4):
        fur = Part(f"Fur{s}", "Head", mat="fur", ao=False)
        build_hair(fur, skull, h, shell=s, N=56, R=22)
        for v in list(fur.vuv.keys()):                          # different UV offset per shell
            u0, v0 = fur.vuv[v]
            fur.vuv[v] = (u0 + 0.37 * s, v0 + 0.53 * s)
        parts.append((fur, hair_ref))

    # ---- arms: puffy near-vertical sleeve (with end lip), skin stub, big fist ----
    sleeve_col = hex_lin(kit["sleeve"])
    lip_col = scale_col(sleeve_col, 0.93)
    for side, bone in ((1, "Arm.L"), (-1, "Arm.R")):
        p0 = (0.285 * side, 0.918, 0.0)      # round cap tops out at ~1.0 (ref shoulder), not above it
        p1 = (0.30 * side, 0.852, 0.0)
        sl = Part(f"Sleeve_{bone}", bone)
        build_capsule(sl, p0, p1, 0.095, 0.100, sleeve_col, zscale=1.2, segs=32, rings=4, round0=True, round1=False)
        parts.append((sl, p1))
        lip = Part(f"SleeveLip_{bone}", bone)
        build_torus_along(lip, p1, (p1[0] - p0[0], p1[1] - p0[1], 0), 0.100, 0.012, lip_col, zscale=1.2)
        parts.append((lip, p1))
        fist_c = (0.435 * side, 0.584, 0.0)
        stub = Part(f"Stub_{bone}", bone)
        build_capsule(stub, (p1[0] + 0.005 * side, 0.885, 0.0), (fist_c[0] - 0.03 * side, fist_c[1] + 0.10, 0.0),
                      0.080, 0.092, skin, zscale=1.12, segs=28, rings=4, round0=False, round1=False)
        parts.append((stub, p1))
        fist = Part(f"Fist_{bone}", bone)
        fr = kit["hand_r"]
        build_ellipsoid(fist, lambda u, fr=fr, fc=fist_c: (fc[0] + fr[0] * u[0], fc[1] + fr[1] * u[1], fc[2] + fr[2] * u[2]),
                        lambda p, u: hand_col, segs=34, rings=24)
        parts.append((fist, fist_c))

    # ---- shoes ----
    for side, bone in ((1, "Foot.L"), (-1, "Foot.R")):
        sp = Part(f"Shoe_{bone}", bone)
        build_shoe(sp, side, kit)
        parts.append((sp, (side * SHOE_CX, 0.1, SHOE_Z0)))
        patch = Part(f"ShoePatch_{bone}", bone)
        build_shoe_patch(patch, side, kit)
        parts.append((patch, (side * SHOE_CX, 0.1, SHOE_Z0)))
    return parts


def to_objects(parts, mats):
    objs = []
    for part, ref in parts:
        obj = part.finish(ref, merge=part.mat not in ("hair", "fur"))   # keep the UV seam split
        obj.data.materials.append(mats[part.mat])
        obj["bone"] = part.bone
        obj["ao"] = part.ao
        vg = obj.vertex_groups.new(name=part.bone)
        vg.add([v.index for v in obj.data.vertices], 1.0, 'REPLACE')
        objs.append(obj)
    return objs


def bake_vertex_ao(objs, rays=22, max_dist=0.30, strength=0.62, seed=3):
    """Soft ambient occlusion baked into the vertex colours of every solid part (fur shells do not
    occlude). Gives the reference's soft contact shading under the hem, chin, fists, hairline..."""
    verts, polys = [], []
    for o in objs:
        if o.name.startswith("Fur"):
            continue
        base = len(verts)
        verts.extend([v.co.copy() for v in o.data.vertices])
        for p in o.data.polygons:
            polys.append([base + i for i in p.vertices])
    tree = BVHTree.FromPolygons(verts, polys)
    rng = random.Random(seed)
    dirs = []
    for _ in range(rays):                                   # fixed cosine-weighted hemisphere samples
        r1, r2 = rng.random(), rng.random()
        phi, ct, st = 2 * math.pi * r1, math.sqrt(1 - r2), math.sqrt(r2)
        dirs.append((st * math.cos(phi), st * math.sin(phi), ct))
    for o in objs:
        if not o["ao"] or o.name.startswith("Fur"):
            continue
        mesh = o.data
        col = mesh.color_attributes["Col"]
        for v in mesh.vertices:
            n = v.normal.normalized()
            t = n.cross(Vector((0, 0, 1)) if abs(n.z) < 0.9 else Vector((1, 0, 0))).normalized()
            b = n.cross(t)
            hit = 0.0
            for dx, dy, dz in dirs:
                loc, _nrm, _idx, dist = tree.ray_cast(v.co + n * 0.003, t * dx + b * dy + n * dz, max_dist)
                if loc is not None:
                    hit += 1.0 - 0.5 * dist / max_dist
            f = max(0.0, 1.0 - strength * hit / rays) ** (1 / 2.2)
            c = col.data[v.index].color
            col.data[v.index].color = (c[0] * f, c[1] * f, c[2] * f, 1.0)


def make_armature():
    arm_data = bpy.data.armatures.new("ChibiRig")
    arm = bpy.data.objects.new("ChibiRig", arm_data)
    bpy.context.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm_data.edit_bones
    for name, (head, parent) in BONES.items():
        b = eb.new(name)
        b.head = B(head)
        b.tail = B(head) + Vector((0, 0, 0.18))
        if parent:
            b.parent = eb[parent]
    bpy.ops.object.mode_set(mode='OBJECT')
    bpy.ops.object.mode_set(mode='POSE')
    for pb in arm.pose.bones:
        pb.rotation_mode = 'QUATERNION'
    bpy.ops.object.mode_set(mode='OBJECT')
    return arm


# --------------------------------------------------------------------------------------
# Animation
# --------------------------------------------------------------------------------------
G2B = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))           # game axes -> Blender axes (proper rotation)
RREST = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))         # bone rest basis (local X,Y,Z in world, as columns)


def euler_game_to_quat(rx, ry, rz):
    def about(axis, deg):
        return Matrix.Rotation(math.radians(deg), 3, axis)
    Rg = about('Z', rz) @ about('Y', ry) @ about('X', rx)
    Rb = G2B @ Rg @ G2B.inverted()
    return (RREST.inverted() @ Rb @ RREST).to_quaternion()


def loc_game_to_local(x, y, z):
    return RREST.inverted() @ Vector((x * SCALE, -z * SCALE, y * SCALE))


class ClipBuilder:
    def __init__(self, arm):
        self.arm = arm
        if not arm.animation_data:
            arm.animation_data_create()

    def clip(self, name, frames, fn, loop_keys=False):
        arm = self.arm
        action = bpy.data.actions.new(name)
        arm.animation_data.action = action
        total = frames + (1 if loop_keys else 0)
        for k in range(total):
            f = k + 1
            pose = fn(k, k / frames)
            for bone_name in BONES:
                loc, rot = pose.get(bone_name, ((0, 0, 0), (0, 0, 0)))
                pb = arm.pose.bones[bone_name]
                pb.location = loc_game_to_local(*loc)
                pb.rotation_quaternion = euler_game_to_quat(*rot)
                pb.keyframe_insert("location", frame=f)
                pb.keyframe_insert("rotation_quaternion", frame=f)
        track = arm.animation_data.nla_tracks.new()
        track.name = name
        track.strips.new(name, 1, action)
        arm.animation_data.action = None


def ease(t):
    return t * t * (3 - 2 * t)


def add_animations(arm, kit_name):
    cb = ClipBuilder(arm)
    TAU = 2 * math.pi

    def idle(k, t):
        s = math.sin(t * TAU)
        if kit_name == "goalkeeper":
            return {
                "Body": ((0, 0.02 * s - 0.01, 0), (6 + 1.0 * s, 0, 0)),
                "Head": ((0, 0, 0), (-3, 0, 0)),
                "Arm.L": ((0, 0, 0), (-28 + 3 * s, 0, 18)),
                "Arm.R": ((0, 0, 0), (-28 + 3 * s, 0, -18)),
            }
        return {
            "Body": ((0, 0.02 * s, 0), (0.8 * s, 0, 0)),
            "Head": ((0, 0, 0), (-1.5 * s, 0, 0)),
            "Arm.L": ((0, 0, 0), (4 * s, 0, 3)),
            "Arm.R": ((0, 0, 0), (-4 * s, 0, -3)),
        }
    cb.clip("Idle", 60, idle, loop_keys=True)

    def run(k, t):
        ph = t * TAU
        s, c = math.sin(ph), math.cos(ph)
        return {
            "Body": ((0, 0.055 * abs(math.sin(ph)), 0), (9, 0, 3.5 * s)),
            "Head": ((0, 0, 0), (-5, 0, -2.5 * s)),
            "Arm.L": ((0, 0, 0), (45 * s, 0, 14)),
            "Arm.R": ((0, 0, 0), (-45 * s, 0, -14)),
            "Foot.L": ((0, 0.20 * max(0.0, c), 0.30 * s), (-10 * c if c < 0 else 0, 0, 0)),
            "Foot.R": ((0, 0.20 * max(0.0, -c), -0.30 * s), (10 * c if c > 0 else 0, 0, 0)),
        }
    cb.clip("Run", 24, run, loop_keys=True)

    def kick(k, t):
        f = k + 1
        keys = {1: (0.0, 0.0, 0.0, 0.0), 4: (-0.50, 0.14, -7.0, 30.0), 7: (0.75, 0.14, 13.0, -48.0),
                9: (1.05, 0.30, 15.0, -40.0), 14: (0.35, 0.10, 6.0, -10.0), 21: (0.0, 0.0, 0.0, 0.0)}
        ks = sorted(keys)
        z, y, lean, sw = (float(np.interp(f, ks, [keys[i][n] for i in ks])) for n in range(4))
        return {
            "Body": ((0, 0, 0), (lean, 0, 0)),
            "Head": ((0, 0, 0), (-lean * 0.4, 0, 0)),
            "Arm.L": ((0, 0, 0), (sw, 0, 12)),
            "Arm.R": ((0, 0, 0), (-sw * 0.8, 0, -12)),
            "Foot.R": ((0, y, z), (-z * 22, 0, 0)),
            "Foot.L": ((0, 0, -0.04 * z), (0, 0, 0)),
        }
    cb.clip("Kick", 21, kick)

    def celebrate(k, t):
        ph = t * TAU * 2
        hop = abs(math.sin(ph / 2))
        wob = math.sin(ph * 2)
        return {
            "Body": ((0, 0.42 * hop, 0), (-6, 0, 3 * wob)),
            "Head": ((0, 0, 0), (-8, 0, -4 * wob)),
            "Arm.L": ((0, 0, 0), (-165, 0, 22 + 10 * wob)),
            "Arm.R": ((0, 0, 0), (-165, 0, -22 + 10 * wob)),
            "Foot.L": ((0, 0.42 * hop * 0.78, 0), (0, 0, 0)),
            "Foot.R": ((0, 0.42 * hop * 0.78, 0), (0, 0, 0)),
        }
    cb.clip("Celebrate", 30, celebrate, loop_keys=True)

    def sad(k, t):
        s = math.sin(t * TAU)
        return {
            "Body": ((0, -0.03 + 0.012 * s, 0), (15 + 1.2 * s, 0, 0)),
            "Head": ((0, 0, 0), (26, 0, 0)),
            "Arm.L": ((0, 0, 0), (10, 0, 4)),
            "Arm.R": ((0, 0, 0), (10, 0, -4)),
        }
    cb.clip("Sad", 60, sad, loop_keys=True)

    def make_dive(direction):
        def dive(k, t):
            u = ease(min(1.0, max(0.0, (k + 1 - 4) / 10.0)))
            return {
                "Root": ((-direction * 1.55 * u, 0.55 * math.sin(u * math.pi * 0.5) * u, 0), (0, 0, direction * 78 * u)),
                "Head": ((0, 0, 0), (-10 * u, 0, 0)),
                "Arm.L": ((0, 0, 0), (-165 * u, 0, 10 * u)),
                "Arm.R": ((0, 0, 0), (-165 * u, 0, -10 * u)),
                "Foot.L": ((0, 0.10 * u, 0), (0, 0, 0)),
                "Foot.R": ((0, 0.10 * u, 0), (0, 0, 0)),
            }
        return dive
    cb.clip("DiveLeft", 30, make_dive(+1))      # Left = toward model -X (the engine's screen-left)
    cb.clip("DiveRight", 30, make_dive(-1))
    cb.clip("Dive", 30, make_dive(+1))


# --------------------------------------------------------------------------------------
# Main
# --------------------------------------------------------------------------------------
def build_one(kit_name, export=True):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = 30
    scene.frame_start, scene.frame_end = 1, 61

    tex = make_hair_textures(kit_name, KITS[kit_name]["hair"])
    mats = make_materials(KITS[kit_name], tex)
    objs = to_objects(build_character(kit_name), mats)
    bake_vertex_ao(objs)

    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    mesh_obj = bpy.context.active_object
    mesh_obj.name = f"Chibi_{kit_name}"

    arm = make_armature()
    mesh_obj.parent = arm
    mod = mesh_obj.modifiers.new("Armature", 'ARMATURE')
    mod.object = arm
    add_animations(arm, kit_name)

    os.makedirs(SCENES_DIR, exist_ok=True)
    os.makedirs(MODELS_DIR, exist_ok=True)
    blend_path = os.path.join(SCENES_DIR, f"chibi_{kit_name}.blend")
    glb_path = os.path.join(MODELS_DIR, f"{kit_name}.glb")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    if export:
        bpy.ops.export_scene.gltf(
            filepath=glb_path,
            export_format='GLB',
            export_yup=True,
            export_apply=False,
            export_animations=True,
            export_animation_mode='NLA_TRACKS',
            export_skins=True,
            export_materials='EXPORT',
            export_vertex_color='MATERIAL',
            export_texcoords=True,
            export_normals=True,
            export_image_format='AUTO',
            export_optimize_animation_size=True,
        )
        print(f"[EXPORTED] {glb_path} ({os.path.getsize(glb_path) // 1024} KB)")


if __name__ == "__main__":
    argv = sys.argv
    kits = list(KITS)
    if "--" in argv:
        kits = [a for a in argv[argv.index("--") + 1:] if a in KITS] or kits
    for k in kits:
        build_one(k)
