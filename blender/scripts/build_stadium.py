"""
Build the complete half-court toy soccer stadium matching:
  - stadium/01_stadium_half_pitch.webp
  - stadium/02_stadium_goal_stands_props.webp
  - docs/BLENDER_ASSET_GUIDE.md & src/game/types.ts PITCH coordinates

Coordinate mapping (Blender Z-up -> glTF +Y-up via export_yup=True):
  Blender +X  -> Three.js +X  (touchlines X = -21.0 .. +21.0)
  Blender +Y  -> Three.js -Z  (goal line Y = +24.0, halfway line Y = -24.0)
  Blender +Z  -> Three.js +Y  (turf surface Z = 0.0, goal height Z = 3.4)

Exact collision-matched goal opening:
  X in [-6.2, +6.2], Z in [0.0, 3.4], front plane Y = +24.0, depth to Y = +27.0.

Corner flags & corner quarter-arcs ONLY at far goal-line corners:
  (-21.0, +24.0) and (+21.0, +24.0).

Exports:
  - blender/scenes/stadium.blend (editable, textures packed)
  - public/models/stadium.glb    (game-ready glTF 2.0 binary)
  - Cycles multi-angle preview PNG for visual QA
"""

import math
import os
import random
import sys

import bpy
import bmesh
from mathutils import Vector, Matrix, Euler
from PIL import Image, ImageDraw, ImageFont

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
SCENES_DIR = os.path.join(REPO_ROOT, "blender", "scenes")
MODELS_DIR = os.path.join(REPO_ROOT, "public", "models")
TEX_DIR = os.path.join(REPO_ROOT, "blender", "textures")
PREVIEW_DIR = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/f15f22ee-6d1a-4427-bac3-5260979c01fa/scratch/blender_previews"

os.makedirs(SCENES_DIR, exist_ok=True)
os.makedirs(MODELS_DIR, exist_ok=True)
os.makedirs(TEX_DIR, exist_ok=True)
os.makedirs(PREVIEW_DIR, exist_ok=True)

# Exact game constants from src/game/types.ts (in meters)
HALF_W = 21.0
HALF_L = 24.0
GOAL_Y = 24.0          # Three.js Z = -24.0
HALFWAY_Y = -24.0      # Three.js Z = +24.0
PEN_W = 25.0
PEN_D = 11.5
GA_W = 16.0
GA_D = 4.8
PEN_SPOT_Y = 16.5      # Three.js Z = -16.5
CENTER_R = 6.5
GOAL_W = 12.4
GOAL_HW = 6.2
GOAL_H = 3.4
GOAL_D = 3.0
POST_R = 0.16

TURF_X_MIN = -31.0
TURF_X_MAX = 31.0
TURF_Y_MIN = -32.0
TURF_Y_MAX = 34.0

FONT_PATH = "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc"


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def srgb_to_linear(c):
    if c <= 0.04045:
        return c / 12.92
    return ((c + 0.055) / 1.055) ** 2.4


def hex_to_rgba(hex_str, alpha=1.0):
    hex_str = hex_str.lstrip("#")
    r = srgb_to_linear(int(hex_str[0:2], 16) / 255.0)
    g = srgb_to_linear(int(hex_str[2:4], 16) / 255.0)
    b = srgb_to_linear(int(hex_str[4:6], 16) / 255.0)
    return (r, g, b, alpha)


def make_mat(name, hex_color, roughness=0.6, metallic=0.0, emission_strength=0.0, emission_hex=None):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = hex_to_rgba(hex_color)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if emission_strength > 0.0:
        ec = hex_to_rgba(emission_hex or hex_color)
        if "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = ec
            bsdf.inputs["Emission Strength"].default_value = emission_strength
        elif "Emission" in bsdf.inputs:
            bsdf.inputs["Emission"].default_value = ec
    return mat


def make_tex_mat(name, img_path, roughness=0.82, alpha_blend=False, double_sided=False):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = 0.0
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.2

    tex_node = nt.nodes.new("ShaderNodeTexImage")
    img = bpy.data.images.load(img_path, check_existing=False)
    img.pack()
    tex_node.image = img
    nt.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])
    if alpha_blend:
        nt.links.new(tex_node.outputs["Alpha"], bsdf.inputs["Alpha"])
        mat.blend_method = 'BLEND'
    if double_sided:
        mat.use_backface_culling = False
    return mat


def create_turf_texture(out_path):
    """Generate crisp 2048x2048 vertical-striped turf texture matching 01_stadium_half_pitch.webp."""
    W, H = 2048, 2048
    img = Image.new("RGB", (W, H), (88, 174, 22))
    draw = ImageDraw.Draw(img)

    turf_w = TURF_X_MAX - TURF_X_MIN
    turf_l = TURF_Y_MAX - TURF_Y_MIN

    def wx_to_px(wx):
        return (wx - TURF_X_MIN) / turf_w * W

    def wy_to_py(wy):
        # Top of image (py=0) -> TURF_Y_MAX (goal line side)
        # Bottom of image (py=H) -> TURF_Y_MIN (halfway line side)
        return (TURF_Y_MAX - wy) / turf_l * H

    sx = W / turf_w
    sy = H / turf_l

    # 12 vertical mowed emerald stripes across the 42m playing pitch (plus continuation onto apron)
    stripe_w = (HALF_W * 2.0) / 12.0  # 3.5m each
    light_grass = (113, 198, 28)   # vibrant sunlit lime-emerald
    dark_grass = (82, 166, 20)     # rich mowed emerald
    for i in range(-4, 16):
        x0 = -HALF_W + i * stripe_w
        x1 = x0 + stripe_w
        px0 = int(round(wx_to_px(x0)))
        px1 = int(round(wx_to_px(x1)))
        col = light_grass if (i % 2 == 0) else dark_grass
        draw.rectangle([px0, 0, px1, H], fill=col)

    # Subtle darkening outside the playable pitch boundary so pitch edges pop cleanly
    overlay = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    odraw = ImageDraw.Draw(overlay)
    lx = int(round(wx_to_px(-HALF_W)))
    rx = int(round(wx_to_px(HALF_W)))
    ty = int(round(wy_to_py(GOAL_Y)))
    by = int(round(wy_to_py(HALFWAY_Y)))
    apron_tint = (18, 68, 8, 36)
    odraw.rectangle([0, 0, W, ty], fill=apron_tint)
    odraw.rectangle([0, by, W, H], fill=apron_tint)
    odraw.rectangle([0, ty, lx, by], fill=apron_tint)
    odraw.rectangle([rx, ty, W, by], fill=apron_tint)

    # Painted-on-grass "BUDDY" field lettering centered in the lower-mid pitch (blue box region)
    # Drawn with translucent chalk-white turf paint + subtle mowed shadow so grass stripes & grain show through!
    buddy_font_path = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
    if not os.path.exists(buddy_font_path):
        buddy_font_path = FONT_PATH
    buddy_font = ImageFont.truetype(buddy_font_path, 152)
    buddy_text = "B U D D Y"
    bb = odraw.textbbox((0, 0), buddy_text, font=buddy_font)
    btw = bb[2] - bb[0]
    bth = bb[3] - bb[1]
    bx = wx_to_px(0.0) - btw / 2 - bb[0]
    by_txt = wy_to_py(-9.6) - bth / 2 - bb[1]
    # Soft mowed-grass recess tint just beneath the painted chalk
    odraw.text((bx + 4, by_txt + 5), buddy_text, font=buddy_font, fill=(22, 86, 12, 58), stroke_width=6, stroke_fill=(22, 86, 12, 42))
    # Translucent chalk-white field paint so mowed stripes naturally show through
    odraw.text((bx, by_txt), buddy_text, font=buddy_font, fill=(246, 255, 232, 138), stroke_width=4, stroke_fill=(255, 255, 245, 178))

    # Subtle tactile grass grain dots (applied OVER the turf paint so blades break up the chalk naturally!)
    rng = random.Random(42)
    for _ in range(18000):
        gx = rng.randint(0, W - 2)
        gy = rng.randint(0, H - 2)
        c = (255, 255, 210, 18) if rng.random() > 0.5 else (18, 68, 10, 26)
        odraw.rectangle([gx, gy, gx + 2, gy + 2], fill=c)

    img = Image.alpha_composite(img.convert("RGBA"), overlay).convert("RGB")
    draw = ImageDraw.Draw(img)

    # Crisp pure-white pitch lines
    lw = max(8, int(round(0.24 * sx)))
    white = (255, 255, 255)

    def stroke_rect(x0, y0, x1, y1):
        p0 = (wx_to_px(x0), wy_to_py(y1))
        p1 = (wx_to_px(x1), wy_to_py(y0))
        draw.rectangle([p0[0], p0[1], p1[0], p1[1]], outline=white, width=lw)

    # Outer half-court boundary
    stroke_rect(-HALF_W, HALFWAY_Y, HALF_W, GOAL_Y)
    # Penalty area
    stroke_rect(-PEN_W / 2, GOAL_Y - PEN_D, PEN_W / 2, GOAL_Y)
    # Goal area
    stroke_rect(-GA_W / 2, GOAL_Y - GA_D, GA_W / 2, GOAL_Y)

    # Penalty spot
    psx, psy = wx_to_px(0.0), wy_to_py(PEN_SPOT_Y)
    psr = 0.34 * sx
    draw.ellipse([psx - psr, psy - psr, psx + psr, psy + psr], fill=white)

    # Penalty arc (outside penalty box, toward center -> lower side in image, angle around +90 deg)
    arc_r_x = 5.5 * sx
    arc_r_y = 5.5 * sy
    dy_to_box = PEN_SPOT_Y - (GOAL_Y - PEN_D)  # 4.0m
    half_ang_deg = math.degrees(math.acos(min(1.0, dy_to_box / 5.5)))
    draw.arc(
        [psx - arc_r_x, psy - arc_r_y, psx + arc_r_x, psy + arc_r_y],
        start=90.0 - half_ang_deg,
        end=90.0 + half_ang_deg,
        fill=white,
        width=lw,
    )

    # Bottom halfway-line center semicircle (curving UP into the pitch -> angles 180..360 in PIL)
    cx, cy = wx_to_px(0.0), wy_to_py(HALFWAY_Y)
    crx = CENTER_R * sx
    cry = CENTER_R * sy
    draw.arc([cx - crx, cy - cry, cx + crx, cy + cry], start=180.0, end=360.0, fill=white, width=lw)
    csr = 0.48 * sx
    draw.ellipse([cx - csr, cy - csr, cx + csr, cy + csr], fill=white)

    # Corner quarter-arcs ONLY at far goal-line left & right corners
    cor_r_x = 1.5 * sx
    cor_r_y = 1.5 * sy
    # Top-left corner: curves down-right (0..90 deg in PIL)
    draw.arc([lx - cor_r_x, ty - cor_r_y, lx + cor_r_x, ty + cor_r_y], start=0.0, end=90.0, fill=white, width=lw)
    # Top-right corner: curves down-left (90..180 deg in PIL)
    draw.arc([rx - cor_r_x, ty - cor_r_y, rx + cor_r_x, ty + cor_r_y], start=90.0, end=180.0, fill=white, width=lw)

    img.save(out_path, optimize=True)
    return out_path


def create_kana_sign_texture(out_path, text, bg_rgb=(250, 206, 20), fg_rgb=(20, 74, 188)):
    """Generate crisp Japanese Hiragana/Katakana yellow perimeter board texture (がんばれ etc.)."""
    W, H = 1024, 256
    img = Image.new("RGB", (W, H), bg_rgb)
    draw = ImageDraw.Draw(img)

    # Subtle top & bottom bevel highlights matching 02_stadium_goal_stands_props.webp
    draw.rectangle([0, 0, W, 16], fill=(255, 232, 92))
    draw.rectangle([0, H - 16, W, H], fill=(214, 164, 12))

    # Crisp thick Japanese kana
    font = ImageFont.truetype(FONT_PATH, 146)
    bbox = draw.textbbox((0, 0), text, font=font)
    tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]
    tx = (W - tw) / 2 - bbox[0]
    ty = (H - th) / 2 - bbox[1] - 4
    # Slight stroke for plump toy-block legibility
    draw.text((tx, ty), text, font=font, fill=fg_rgb, stroke_width=4, stroke_fill=fg_rgb)

    img.save(out_path, optimize=True)
    return out_path


def create_striped_board_texture(out_path, base_rgb, stripe_rgb):
    """Generate blue or red padded perimeter board with twin diagonal stripes matching reference."""
    W, H = 1024, 256
    img = Image.new("RGB", (W, H), base_rgb)
    draw = ImageDraw.Draw(img)

    # Top subtle highlight & bottom shade
    hi = tuple(min(255, c + 30) for c in base_rgb)
    lo = tuple(max(0, c - 32) for c in base_rgb)
    draw.rectangle([0, 0, W, 16], fill=hi)
    draw.rectangle([0, H - 16, W, H], fill=lo)

    # Twin diagonal racing stripes leaning right
    for sx0, sw in [(460, 70), (575, 115)]:
        pts = [(sx0 + 130, 0), (sx0 + 130 + sw, 0), (sx0 + sw, H), (sx0, H)]
        draw.polygon(pts, fill=stripe_rgb)

    img.save(out_path, optimize=True)
    return out_path


def create_crest_texture(out_path):
    """Generate central stadium roof crest emblem (blue & red arch with soccer ball)."""
    W, H = 512, 512
    img = Image.new("RGB", (W, H), (36, 94, 212))
    draw = ImageDraw.Draw(img)

    cx, cy, r = W // 2, H // 2, 220
    # Outer white ring + blue background
    draw.ellipse([cx - r - 18, cy - r - 18, cx + r + 18, cy + r + 18], fill=(255, 255, 255))
    draw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(250, 252, 255))

    # Stylized blue soccer ball pentagons
    blue = (34, 98, 224)
    def draw_pent(pcx, pcy, pr, rot_deg=0):
        pts = []
        for k in range(5):
            a = math.radians(rot_deg + k * 72 - 90)
            pts.append((pcx + math.cos(a) * pr, pcy + math.sin(a) * pr))
        draw.polygon(pts, fill=blue)

    draw_pent(cx, cy, 66, 0)
    for k in range(5):
        a = math.radians(k * 72 - 90)
        px = cx + math.cos(a) * 165
        py = cy + math.sin(a) * 165
        draw_pent(px, py, 56, 36 + k * 72)
        # Connecting seam line
        draw.line([(cx + math.cos(a) * 62, cy + math.sin(a) * 62),
                   (cx + math.cos(a) * 118, cy + math.sin(a) * 118)], fill=blue, width=10)
    # Outer crisp border
    draw.ellipse([cx - r, cy - r, cx + r, cy + r], outline=blue, width=14)

    img.save(out_path, optimize=True)
    return out_path


# ---------------------------------------------------------------------------
# Fast BMesh batch builders (keep draw calls & triangles lean and crisp!)
# ---------------------------------------------------------------------------
class MeshBatch:
    """Accumulates primitive geometry per material into clean combined Blender meshes."""

    def __init__(self):
        self.bms = {}

    def _get(self, mat_key):
        if mat_key not in self.bms:
            self.bms[mat_key] = bmesh.new()
        return self.bms[mat_key]

    def add_box(self, mat_key, center, size, rot_euler=(0, 0, 0)):
        bm = self._get(mat_key)
        mat = (
            Matrix.Translation(Vector(center))
            @ Euler(rot_euler, 'XYZ').to_matrix().to_4x4()
            @ Matrix.Diagonal((size[0], size[1], size[2], 1.0))
        )
        bmesh.ops.create_cube(bm, size=1.0, matrix=mat)

    def add_cyl(self, mat_key, p0, p1, r0, r1=None, segs=10, cap=True):
        if r1 is None:
            r1 = r0
        v0 = Vector(p0)
        v1 = Vector(p1)
        diff = v1 - v0
        length = diff.length
        if length < 1e-5:
            return
        mid = (v0 + v1) * 0.5
        quat = Vector((0, 0, 1)).rotation_difference(diff.normalized())
        mat = Matrix.Translation(mid) @ quat.to_matrix().to_4x4()
        bm = self._get(mat_key)
        bmesh.ops.create_cone(
            bm,
            cap_ends=cap,
            cap_tris=False,
            segments=segs,
            radius1=r0,
            radius2=r1,
            depth=length,
            matrix=mat,
        )

    def add_sphere(self, mat_key, center, radius, segs=10, rings=7, scale=(1, 1, 1)):
        bm = self._get(mat_key)
        mat = (
            Matrix.Translation(Vector(center))
            @ Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0))
        )
        bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=radius, matrix=mat)

    def add_tri(self, mat_key, p0, p1, p2, thickness=0.04):
        """Solid double-sided thin triangle prism (great for corner flags)."""
        bm = self._get(mat_key)
        v0, v1, v2 = Vector(p0), Vector(p1), Vector(p2)
        n = (v1 - v0).cross(v2 - v0)
        if n.length < 1e-6:
            return
        n = n.normalized() * (thickness * 0.5)
        fverts = [bm.verts.new(v + n) for v in (v0, v1, v2)]
        bverts = [bm.verts.new(v - n) for v in (v0, v1, v2)]
        bm.faces.new(fverts)
        bm.faces.new(list(reversed(bverts)))
        for i in range(3):
            j = (i + 1) % 3
            bm.faces.new([fverts[i], fverts[j], bverts[j], bverts[i]])

    def flush(self, prefix, mat_map, parent=None, smooth_keys=None):
        smooth_keys = smooth_keys or set()
        objs = []
        for mat_key, bm in self.bms.items():
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            mesh = bpy.data.meshes.new(f"{prefix}_{mat_key}")
            bm.to_mesh(mesh)
            bm.free()
            obj = bpy.data.objects.new(f"{prefix}_{mat_key}", mesh)
            bpy.context.collection.objects.link(obj)
            if mat_key in mat_map:
                obj.data.materials.append(mat_map[mat_key])
            if mat_key in smooth_keys:
                for p in mesh.polygons:
                    p.use_smooth = True
            if parent:
                obj.parent = parent
            objs.append(obj)
        return objs


def create_uv_quad(name, verts_xyz, uvs, mat, parent=None):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    vlist = [bm.verts.new(Vector(p)) for p in verts_xyz]
    face = bm.faces.new(vlist)
    uv_layer = bm.loops.layers.uv.new("UVMap")
    for loop, uv in zip(face.loops, uvs):
        loop[uv_layer].uv = uv
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    if parent:
        obj.parent = parent
    return obj


def build_stadium():
    clear_scene()

    root = bpy.data.objects.new("StadiumRoot", None)
    bpy.context.collection.objects.link(root)

    # --- Materials ---
    turf_png = create_turf_texture(os.path.join(TEX_DIR, "stadium_turf.png"))
    sign_ganbare_png = create_kana_sign_texture(os.path.join(TEX_DIR, "sign_ganbare.png"), "がんばれ")
    sign_shoot_png = create_kana_sign_texture(os.path.join(TEX_DIR, "sign_shoot.png"), "シュート！")
    sign_ike_png = create_kana_sign_texture(os.path.join(TEX_DIR, "sign_ike.png"), "ナイス！")
    board_blue_png = create_striped_board_texture(os.path.join(TEX_DIR, "board_blue.png"), (34, 98, 224), (250, 206, 20))
    board_red_png = create_striped_board_texture(os.path.join(TEX_DIR, "board_red.png"), (224, 46, 62), (250, 206, 20))
    crest_png = create_crest_texture(os.path.join(TEX_DIR, "stadium_crest.png"))

    mat_turf = make_tex_mat("Mat_Turf", turf_png, roughness=0.88)
    mat_sign_ganbare = make_tex_mat("Mat_Sign_Ganbare", sign_ganbare_png, roughness=0.45)
    mat_sign_shoot = make_tex_mat("Mat_Sign_Shoot", sign_shoot_png, roughness=0.45)
    mat_sign_ike = make_tex_mat("Mat_Sign_Ike", sign_ike_png, roughness=0.45)
    mat_board_blue = make_tex_mat("Mat_Board_Blue", board_blue_png, roughness=0.45)
    mat_board_red = make_tex_mat("Mat_Board_Red", board_red_png, roughness=0.45)
    mat_crest = make_tex_mat("Mat_Crest", crest_png, roughness=0.35)

    mats = {
        "surround": make_mat("Mat_SurroundGrass", "#4ea116", roughness=0.92),
        "goal_white": make_mat("Mat_GoalWhite", "#f7f9fc", roughness=0.28, metallic=0.06),
        "goal_joint": make_mat("Mat_GoalJoint", "#e8eef5", roughness=0.34, metallic=0.05),
        "net_white": make_mat("Mat_NetWhite", "#eef4fa", roughness=0.65),
        "flag_pole": make_mat("Mat_FlagPole", "#facc15", roughness=0.35),
        "flag_red": make_mat("Mat_FlagRed", "#ef3038", roughness=0.45),
        "blue": make_mat("Mat_ToyBlue", "#2262e0", roughness=0.42),
        "blue_dark": make_mat("Mat_ToyBlueDark", "#1846a8", roughness=0.48),
        "red": make_mat("Mat_ToyRed", "#e23244", roughness=0.42),
        "magenta": make_mat("Mat_ToyMagenta", "#ec367e", roughness=0.40),
        "yellow": make_mat("Mat_ToyYellow", "#facc15", roughness=0.40),
        "white": make_mat("Mat_ToyWhite", "#f4f7fb", roughness=0.45),
        "roof_under": make_mat("Mat_RoofUnder", "#93c5fd", roughness=0.55),
        "concrete": make_mat("Mat_Concrete", "#cbd5e1", roughness=0.78),
        "concrete_dark": make_mat("Mat_ConcreteDark", "#94a3b8", roughness=0.82),
        "lamp_glow": make_mat("Mat_LampGlow", "#fffbeb", roughness=0.18, emission_strength=1.4, emission_hex="#fff7d6"),
        "tree_light": make_mat("Mat_TreeLight", "#65c21f", roughness=0.78),
        "tree_mid": make_mat("Mat_TreeMid", "#429e1c", roughness=0.82),
        "tree_dark": make_mat("Mat_TreeDark", "#2d7c16", roughness=0.86),
        "trunk": make_mat("Mat_Trunk", "#784928", roughness=0.88),
        # Spectator palette
        "skin_a": make_mat("Mat_FanSkinA", "#ffcca3", roughness=0.62),
        "skin_b": make_mat("Mat_FanSkinB", "#f1b785", roughness=0.64),
        "fan_red": make_mat("Mat_FanRed", "#ef4444", roughness=0.55),
        "fan_blue": make_mat("Mat_FanBlue", "#2563eb", roughness=0.55),
        "fan_yellow": make_mat("Mat_FanYellow", "#facc15", roughness=0.55),
        "fan_orange": make_mat("Mat_FanOrange", "#f97316", roughness=0.55),
        "fan_pink": make_mat("Mat_FanPink", "#ec4899", roughness=0.55),
        "fan_purple": make_mat("Mat_FanPurple", "#7c3aed", roughness=0.55),
        "fan_cyan": make_mat("Mat_FanCyan", "#06b6d4", roughness=0.55),
        "fan_brown": make_mat("Mat_FanBrown", "#6b3e22", roughness=0.65),
        "fan_dark": make_mat("Mat_FanDark", "#1e293b", roughness=0.65),
    }

    # -----------------------------------------------------------------------
    # 1. Outer Surround Lawn + Main Textured Pitch Surface (Z = 0.0)
    # -----------------------------------------------------------------------
    create_uv_quad(
        "SurroundLawn",
        [(-160, -140, -0.05), (160, -140, -0.05), (160, 140, -0.05), (-160, 140, -0.05)],
        [(0, 0), (1, 0), (1, 1), (0, 1)],
        mats["surround"],
        parent=root,
    )

    # Main half-court turf at Z = 0.0 (exact UV: Y_min -> v=0, Y_max -> v=1)
    create_uv_quad(
        "PitchTurf",
        [
            (TURF_X_MIN, TURF_Y_MIN, 0.0),
            (TURF_X_MAX, TURF_Y_MIN, 0.0),
            (TURF_X_MAX, TURF_Y_MAX, 0.0),
            (TURF_X_MIN, TURF_Y_MAX, 0.0),
        ],
        [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)],
        mat_turf,
        parent=root,
    )

    # -----------------------------------------------------------------------
    # 2. Exact 12.4m x 3.4m x 3.0m Goal Frame + 3D Woven Net
    # -----------------------------------------------------------------------
    goal_batch = MeshBatch()
    # Front posts (X = +/-6.2, Y = 24.0, Z = 0..3.4)
    for sx in (-1, 1):
        gx = sx * GOAL_HW
        goal_batch.add_cyl("goal_white", (gx, GOAL_Y, 0.0), (gx, GOAL_Y, GOAL_H), POST_R, POST_R, segs=14)
        # Molded rounded corner collars (top & base)
        goal_batch.add_sphere("goal_joint", (gx, GOAL_Y, GOAL_H), POST_R * 1.24, segs=12, rings=8)
        goal_batch.add_cyl("goal_joint", (gx, GOAL_Y, 0.0), (gx, GOAL_Y, 0.22), POST_R * 1.22, POST_R * 1.22, segs=12)

    # Crossbar
    goal_batch.add_cyl("goal_white", (-GOAL_HW, GOAL_Y, GOAL_H), (GOAL_HW, GOAL_Y, GOAL_H), POST_R, POST_R, segs=14)

    # Rear support tubes (sloped back to Y = GOAL_Y + GOAL_D = 27.0 at ground, 26.25 at top)
    top_back_y = GOAL_Y + GOAL_D * 0.74
    bot_back_y = GOAL_Y + GOAL_D
    sr = POST_R * 0.62
    goal_batch.add_cyl("goal_white", (-GOAL_HW, bot_back_y, sr), (GOAL_HW, bot_back_y, sr), sr, sr, segs=10)
    goal_batch.add_cyl("goal_white", (-GOAL_HW, top_back_y, GOAL_H - 0.12), (GOAL_HW, top_back_y, GOAL_H - 0.12), sr, sr, segs=10)
    for sx in (-1, 1):
        gx = sx * GOAL_HW
        # Top side rail
        goal_batch.add_cyl("goal_white", (gx, GOAL_Y, GOAL_H), (gx, top_back_y, GOAL_H - 0.12), sr, sr, segs=10)
        # Ground side rail
        goal_batch.add_cyl("goal_white", (gx, GOAL_Y, sr), (gx, bot_back_y, sr), sr, sr, segs=10)
        # Rear sloped upright
        goal_batch.add_cyl("goal_white", (gx, bot_back_y, sr), (gx, top_back_y, GOAL_H - 0.12), sr, sr, segs=10)
        # Rear joints
        goal_batch.add_sphere("goal_joint", (gx, top_back_y, GOAL_H - 0.12), sr * 1.25, segs=8, rings=6)
        goal_batch.add_sphere("goal_joint", (gx, bot_back_y, sr), sr * 1.25, segs=8, rings=6)

    goal_batch.flush("GoalFrame", mats, parent=root, smooth_keys={"goal_white", "goal_joint"})

    # 3D Woven Goal Net (separate object "GoalNet" for clean hierarchy & crisp shadows)
    net_batch = MeshBatch()
    nr = 0.022
    # Back sloped net cords
    n_cols = 28
    n_rows = 10
    for i in range(n_cols + 1):
        t = i / n_cols
        nx = -GOAL_HW + t * GOAL_W
        net_batch.add_cyl("net_white", (nx, bot_back_y, sr), (nx, top_back_y, GOAL_H - 0.12), nr, nr, segs=4, cap=False)
    for j in range(1, n_rows):
        u = j / n_rows
        ny = bot_back_y + u * (top_back_y - bot_back_y)
        nz = sr + u * (GOAL_H - 0.12 - sr)
        net_batch.add_cyl("net_white", (-GOAL_HW, ny, nz), (GOAL_HW, ny, nz), nr, nr, segs=4, cap=False)

    # Top roof net cords
    n_roof_depth = 6
    for i in range(1, n_cols):
        t = i / n_cols
        nx = -GOAL_HW + t * GOAL_W
        net_batch.add_cyl("net_white", (nx, GOAL_Y, GOAL_H - 0.02), (nx, top_back_y, GOAL_H - 0.12), nr, nr, segs=4, cap=False)
    for k in range(1, n_roof_depth):
        u = k / n_roof_depth
        ny = GOAL_Y + u * (top_back_y - GOAL_Y)
        nz = (GOAL_H - 0.02) + u * (-0.10)
        net_batch.add_cyl("net_white", (-GOAL_HW, ny, nz), (GOAL_HW, ny, nz), nr, nr, segs=4, cap=False)

    # Left & right side net cords
    n_side_cols = 7
    for sx in (-1, 1):
        gx = sx * GOAL_HW
        for j in range(1, n_rows):
            u = j / n_rows
            ny_back = bot_back_y + u * (top_back_y - bot_back_y)
            nz = sr + u * (GOAL_H - 0.12 - sr)
            net_batch.add_cyl("net_white", (gx, GOAL_Y, nz), (gx, ny_back, nz), nr, nr, segs=4, cap=False)
        for k in range(1, n_side_cols):
            u = k / n_side_cols
            ny_bot = GOAL_Y + u * (bot_back_y - GOAL_Y)
            ny_top = GOAL_Y + u * (top_back_y - GOAL_Y)
            net_batch.add_cyl("net_white", (gx, ny_bot, sr), (gx, ny_top, GOAL_H - 0.06), nr, nr, segs=4, cap=False)

    net_batch.flush("GoalNet", mats, parent=root)

    # -----------------------------------------------------------------------
    # 3. Corner Flags ONLY at Far Goal-Line Corners (-21, +24) and (+21, +24)
    # -----------------------------------------------------------------------
    flag_batch = MeshBatch()
    for sx in (-1, 1):
        fx = sx * HALF_W
        fy = GOAL_Y
        flag_batch.add_cyl("flag_pole", (fx, fy, 0.0), (fx, fy, 0.08), 0.28, 0.20, segs=12)
        flag_batch.add_cyl("flag_pole", (fx, fy, 0.0), (fx, fy, 2.35), 0.072, 0.062, segs=10)
        flag_batch.add_sphere("flag_pole", (fx, fy, 2.40), 0.12, segs=10, rings=7)
        # Vibrant red triangular pennant fluttering cleanly outward & slightly toward pitch
        tip_x = fx + sx * 1.15
        flag_batch.add_tri(
            "flag_red",
            (fx, fy, 2.30),
            (fx, fy, 1.56),
            (tip_x, fy - 0.18, 1.92),
            thickness=0.06,
        )
    flag_batch.flush("CornerFlags", mats, parent=root, smooth_keys={"flag_pole"})

    # -----------------------------------------------------------------------
    # 4. Padded Perimeter Boards + Blue Mesh Fence + Hiragana Signs
    # -----------------------------------------------------------------------
    board_batch = MeshBatch()
    fence_batch = MeshBatch()

    def add_board_segment(p0, p1, tex_mat=None, body_color="blue", with_fence=False, height=1.38):
        v0 = Vector((p0[0], p0[1], 0.0))
        v1 = Vector((p1[0], p1[1], 0.0))
        diff = v1 - v0
        seg_len = diff.length
        if seg_len < 0.2:
            return
        mid = (v0 + v1) * 0.5
        ang = math.atan2(diff.y, diff.x)
        # Inward normal facing pitch center (assume ordered clockwise around perimeter -> right-hand normal)
        tangent = diff.normalized()
        inward = Vector((tangent.y, -tangent.x, 0.0))

        # Concrete foot blocks at ends
        for ep in (v0 + tangent * 0.35, v1 - tangent * 0.35):
            board_batch.add_box("concrete", (ep.x, ep.y, 0.10), (0.65, 0.72, 0.20), (0, 0, ang))

        # Main padded board body (slightly recessed back from textured front face)
        board_batch.add_box(body_color, (mid.x, mid.y, height * 0.5 + 0.08), (seg_len - 0.12, 0.44, height), (0, 0, ang))
        # Rounded top rail lip
        board_batch.add_cyl(
            body_color,
            (v0.x, v0.y, height + 0.08),
            (v1.x, v1.y, height + 0.08),
            0.16,
            0.16,
            segs=8,
        )

        # Crisp textured front face facing inward toward the pitch
        if tex_mat is not None:
            front_off = inward * 0.235
            z0 = 0.10
            z1 = height + 0.06
            q0 = v0 + tangent * 0.08 + front_off + Vector((0, 0, z0))
            q1 = v1 - tangent * 0.08 + front_off + Vector((0, 0, z0))
            q2 = v1 - tangent * 0.08 + front_off + Vector((0, 0, z1))
            q3 = v0 + tangent * 0.08 + front_off + Vector((0, 0, z1))
            create_uv_quad(
                f"BoardFace_{len(bpy.data.objects)}",
                [q0, q1, q2, q3],
                [(0, 0), (1, 0), (1, 1), (0, 1)],
                tex_mat,
                parent=root,
            )

        # Optional blue mesh safety fence with magenta collar rings (matching 02_stadium_goal_stands_props.webp!)
        if with_fence:
            fz0 = height + 0.14
            fz1 = height + 2.05
            # End posts with magenta collars & dome caps
            for ep in (v0, v1):
                fence_batch.add_cyl("blue", (ep.x, ep.y, 0.12), (ep.x, ep.y, fz1 + 0.12), 0.16, 0.16, segs=10)
                fence_batch.add_sphere("blue", (ep.x, ep.y, fz1 + 0.18), 0.18, segs=10, rings=7)
                for cz in (fz0 + 0.04, fz1 - 0.02):
                    fence_batch.add_cyl("magenta", (ep.x, ep.y, cz - 0.08), (ep.x, ep.y, cz + 0.08), 0.20, 0.20, segs=10)
            # Top & bottom blue fence rails
            fence_batch.add_cyl("blue", (v0.x, v0.y, fz0 + 0.04), (v1.x, v1.y, fz0 + 0.04), 0.08, 0.08, segs=6)
            fence_batch.add_cyl("blue", (v0.x, v0.y, fz1 - 0.02), (v1.x, v1.y, fz1 - 0.02), 0.08, 0.08, segs=6)
            # Wire grid bars (lean & crisp)
            n_vbars = max(3, int(seg_len / 0.55))
            for i in range(1, n_vbars):
                t = i / n_vbars
                bp = v0.lerp(v1, t)
                fence_batch.add_cyl("blue", (bp.x, bp.y, fz0 + 0.04), (bp.x, bp.y, fz1 - 0.02), 0.022, 0.022, segs=4, cap=False)
            for j in range(1, 5):
                fz = fz0 + 0.04 + (j / 5.0) * (fz1 - fz0 - 0.06)
                fence_batch.add_cyl("blue", (v0.x, v0.y, fz), (v1.x, v1.y, fz), 0.022, 0.022, segs=4, cap=False)

    # Back wall behind goal (Y = +28.4, clockwise from left X=-24 to right X=+24)
    back_y = GOAL_Y + 4.4
    back_segments = [
        ((-25.2, back_y - 1.6), (-20.4, back_y), mat_board_red, "red", True),
        ((-20.4, back_y), (-11.2, back_y), mat_sign_ganbare, "yellow", False),
        ((-11.2, back_y), (-5.2, back_y), mat_board_blue, "blue", False),
        ((-5.2, back_y), (5.2, back_y), mat_board_blue, "blue", False),
        ((5.2, back_y), (11.2, back_y), mat_board_blue, "blue", False),
        ((11.2, back_y), (20.4, back_y), mat_sign_ganbare, "yellow", False),
        ((20.4, back_y), (25.2, back_y - 1.6), mat_board_red, "red", True),
    ]
    for p0, p1, tmat, bcol, wf in back_segments:
        add_board_segment(p0, p1, tmat, bcol, with_fence=wf)

    # Left sideline boards & safety fence (ordered from near Y=-22 up to far corner Y=+26.8 so inward points +X!)
    left_x = -HALF_W - 4.2
    left_pts = [
        (left_x, -21.0),
        (left_x, -13.0),
        (left_x, -5.0),
        (left_x, 3.0),
        (left_x, 11.0),
        (left_x, 19.0),
        (-25.2, back_y - 1.6),
    ]
    left_styles = [
        (mat_board_blue, "blue", True),
        (mat_sign_ganbare, "yellow", True),
        (mat_board_red, "red", True),
        (mat_board_blue, "blue", False),
        (mat_sign_shoot, "yellow", False),
        (mat_board_red, "red", True),
    ]
    for i in range(len(left_pts) - 1):
        tmat, bcol, wf = left_styles[i]
        add_board_segment(left_pts[i], left_pts[i + 1], tmat, bcol, with_fence=wf)

    # Right sideline boards & safety fence (ordered from far corner down to near Y=-21 so inward points -X!)
    right_x = HALF_W + 4.2
    right_pts = [
        (25.2, back_y - 1.6),
        (right_x, 19.0),
        (right_x, 11.0),
        (right_x, 3.0),
        (right_x, -5.0),
        (right_x, -13.0),
        (right_x, -21.0),
    ]
    right_styles = [
        (mat_board_red, "red", True),
        (mat_sign_ike, "yellow", False),
        (mat_board_blue, "blue", False),
        (mat_board_red, "red", True),
        (mat_sign_ganbare, "yellow", True),
        (mat_board_blue, "blue", True),
    ]
    for i in range(len(right_pts) - 1):
        tmat, bcol, wf = right_styles[i]
        add_board_segment(right_pts[i], right_pts[i + 1], tmat, bcol, with_fence=wf)

    board_batch.flush("PerimeterBoards", mats, parent=root)
    fence_batch.flush("SafetyFence", mats, parent=root, smooth_keys={"blue", "magenta"})

    # -----------------------------------------------------------------------
    # 5. Multi-Section Covered Toy Grandstands + Spectators + Central Crest
    # -----------------------------------------------------------------------
    stand_batch = MeshBatch()
    fan_batch = MeshBatch()
    rng = random.Random(2026)

    shirt_keys = ["fan_red", "fan_blue", "fan_yellow", "fan_orange", "fan_pink", "fan_purple", "fan_cyan", "white"]
    cap_keys = ["fan_red", "fan_blue", "fan_yellow", "fan_orange", "fan_purple", "fan_brown", "fan_dark"]
    skin_keys = ["skin_a", "skin_b"]

    def build_stand_bay(cx, cy, width, rot_z, is_center=False, depth=6.2):
        """Build one curved-roof grandstand bay with stepped seating, rails, pillars, and chibi fans."""
        cos_a = math.cos(rot_z)
        sin_a = math.sin(rot_z)

        def to_world(lx, ly, lz):
            # Local +X = along stand width, Local +Y = deeper away from pitch, Local +Z = up
            wx = cx + lx * cos_a - ly * sin_a
            wy = cy + lx * sin_a + ly * cos_a
            return (wx, wy, lz)

        # Base front plinth (blue/red fascia)
        p_plinth = to_world(0, 0.5, 0.72)
        stand_batch.add_box("blue", p_plinth, (width, 1.0, 1.44), (0, 0, rot_z))
        # Red center accent band on plinth
        stand_batch.add_box("red", to_world(0, 0.45, 0.72), (width * 0.44, 1.04, 1.38), (0, 0, rot_z))

        # Back wall & sloped low side cheek walls (keeps crowd super visible from all angles)
        stand_batch.add_box("concrete", to_world(0, depth - 0.35, 3.1), (width, 0.65, 6.2), (0, 0, rot_z))
        for sx in (-1, 1):
            stand_batch.add_box("concrete", to_world(sx * (width * 0.5 - 0.22), depth * 0.62, 1.75), (0.42, depth * 0.72, 3.5), (0, 0, rot_z))
            stand_batch.add_box("concrete", to_world(sx * (width * 0.5 - 0.22), depth * 0.18, 0.85), (0.42, depth * 0.32, 1.7), (0, 0, rot_z))
            # Red angled trim on side cheek walls
            stand_batch.add_cyl(
                "red",
                to_world(sx * (width * 0.5 - 0.22), 0.3, 1.65),
                to_world(sx * (width * 0.5 - 0.22), depth - 0.2, 3.75),
                0.14, 0.14, segs=6,
            )

        # Front blue safety railing along front row
        stand_batch.add_cyl("blue", to_world(-width * 0.46, 0.35, 1.85), to_world(width * 0.46, 0.35, 1.85), 0.08, 0.08, segs=6)
        for rx_t in (-0.45, -0.15, 0.15, 0.45):
            stand_batch.add_cyl("blue", to_world(rx_t * width, 0.35, 1.35), to_world(rx_t * width, 0.35, 1.88), 0.07, 0.07, segs=6)

        # 3 stepped tiers + seats + chibi toy spectators!
        tier_h = 0.96
        tier_d = (depth - 1.3) / 3.0
        n_fans_per_row = max(4, int((width - 1.6) / 1.18))
        for row in range(3):
            ty = 1.0 + (row + 0.5) * tier_d
            tz = 1.45 + row * tier_h
            # Concrete step block
            stand_batch.add_box("concrete", to_world(0, ty, tz * 0.5), (width - 0.6, tier_d + 0.05, tz), (0, 0, rot_z))
            # Alternating red/blue bench seat bar
            seat_col = "red" if (row % 2 == 0) else "blue"
            stand_batch.add_box(seat_col, to_world(0, ty + 0.05, tz + 0.16), (width - 1.1, 0.62, 0.30), (0, 0, rot_z))

            # Chibi toy spectators seated along the row!
            for c in range(n_fans_per_row):
                u = (c + 0.5) / n_fans_per_row
                fx = -width * 0.43 + u * (width * 0.86) + rng.uniform(-0.08, 0.08)
                fy = ty - 0.02
                fz = tz + 0.30
                shirt = rng.choice(shirt_keys)
                cap = rng.choice(cap_keys)
                skin = rng.choice(skin_keys)
                # Plump torso
                fan_batch.add_cyl(shirt, to_world(fx, fy, fz), to_world(fx, fy, fz + 0.58), 0.25, 0.22, segs=8)
                # Cute round chibi head
                fan_batch.add_sphere(skin, to_world(fx, fy - 0.02, fz + 0.88), 0.31, segs=8, rings=6)
                # Colorful hair/cap dome on top-back of head
                fan_batch.add_sphere(cap, to_world(fx, fy + 0.05, fz + 1.00), 0.315, segs=8, rings=5, scale=(1.04, 1.02, 0.72))
                # Cap brim on half the fans (facing pitch -> local -Y)
                if rng.random() > 0.45:
                    fan_batch.add_box(cap, to_world(fx, fy - 0.26, fz + 0.99), (0.34, 0.22, 0.06), (0, 0, rot_z))

        # Roof pillars (chunky royal blue columns)
        roof_z = 6.75 if is_center else 6.15
        for sx in (-1, 1):
            px = sx * (width * 0.47)
            stand_batch.add_cyl("blue", to_world(px, 0.55, 1.35), to_world(px, 0.55, roof_z - 0.15), 0.36, 0.36, segs=10)
            stand_batch.add_cyl("blue_dark", to_world(px, depth - 0.5, 4.0), to_world(px, depth - 0.5, roof_z - 0.25), 0.34, 0.34, segs=8)

        # Curved white roof canopy with thick bright red fascia rim!
        n_arc = 5
        for i in range(n_arc):
            t0 = (i / n_arc) * 2 - 1
            t1 = ((i + 1) / n_arc) * 2 - 1
            tm = (t0 + t1) * 0.5
            seg_w = (width + 0.8) / n_arc + 0.15
            # Slight dome arch in Z across bay width
            arch_h = (1.0 - tm * tm) * (1.05 if is_center else 0.52)
            # Canopy slopes slightly back-to-front
            stand_batch.add_box("white", to_world(tm * width * 0.5, depth * 0.46, roof_z + arch_h + 0.22), (seg_w, depth + 0.6, 0.38), (0, 0, rot_z))
            stand_batch.add_box("roof_under", to_world(tm * width * 0.5, depth * 0.46, roof_z + arch_h - 0.02), (seg_w - 0.05, depth + 0.2, 0.14), (0, 0, rot_z))
            # Iconic bright red front roof fascia
            stand_batch.add_box("red", to_world(tm * width * 0.5, -0.15, roof_z + arch_h + 0.12), (seg_w, 0.48, 0.62), (0, 0, rot_z))

        # Center Grandstand Iconic Arched Soccer-Ball Crest Medallion (cleanly atop roof fascia!)
        if is_center:
            crest_y = -0.32
            crest_z = roof_z + 1.85
            # Semi-arched red/blue crest header sitting cleanly above the red fascia bar
            stand_batch.add_box("red", to_world(0, crest_y + 0.12, roof_z + 1.25), (7.6, 0.52, 1.35), (0, 0, rot_z))
            stand_batch.add_box("blue", to_world(0, crest_y + 0.05, roof_z + 1.25), (6.5, 0.52, 0.95), (0, 0, rot_z))
            stand_batch.add_cyl("red", to_world(0, crest_y + 0.30, crest_z), to_world(0, crest_y - 0.12, crest_z), 2.35, 2.35, segs=20)
            stand_batch.add_cyl("blue", to_world(0, crest_y + 0.20, crest_z), to_world(0, crest_y - 0.18, crest_z), 1.92, 1.92, segs=20)
            # Textured soccer-ball crest quad right in front facing pitch (-Y)
            r_cr = 1.24
            c0 = to_world(-r_cr, crest_y - 0.23, crest_z - r_cr)
            c1 = to_world(r_cr, crest_y - 0.23, crest_z - r_cr)
            c2 = to_world(r_cr, crest_y - 0.23, crest_z + r_cr)
            c3 = to_world(-r_cr, crest_y - 0.23, crest_z + r_cr)
            create_uv_quad("StadiumCrestBall", [c0, c1, c2, c3], [(0, 0), (1, 0), (1, 1), (0, 1)], mat_crest, parent=root)

    # Center bay directly behind the goal
    stand_y = GOAL_Y + 5.6
    build_stand_bay(0.0, stand_y, width=12.6, rot_z=0.0, is_center=True, depth=6.4)

    # Left & Right inner bays behind goal line (clean, natural alignment without awkward corner boxes!)
    build_stand_bay(-14.6, stand_y - 0.15, width=12.4, rot_z=0.0, is_center=False, depth=6.2)
    build_stand_bay(14.6, stand_y - 0.15, width=12.4, rot_z=0.0, is_center=False, depth=6.2)

    # Stepped concrete staircases between center and inner stands
    for sx in (-1, 1):
        stair_x = sx * 7.35
        for st in range(6):
            sy = stand_y + 0.4 + st * 0.9
            sz = 0.65 + st * 0.55
            stand_batch.add_box("concrete", (stair_x, sy, sz * 0.5), (1.9, 0.95, sz))

    # Side stands along touchlines (left & right, clean straight alignment!)
    build_stand_bay(-26.8, 12.2, width=13.4, rot_z=math.pi / 2, is_center=False, depth=5.6)
    build_stand_bay(-26.8, -2.2, width=13.0, rot_z=math.pi / 2, is_center=False, depth=5.6)
    build_stand_bay(26.8, 12.2, width=13.4, rot_z=-math.pi / 2, is_center=False, depth=5.6)
    build_stand_bay(26.8, -2.2, width=13.0, rot_z=-math.pi / 2, is_center=False, depth=5.6)

    stand_batch.flush("Grandstands", mats, parent=root, smooth_keys={"blue", "red"})
    fan_batch.flush("Spectators", mats, parent=root, smooth_keys=set(skin_keys) | set(shirt_keys) | set(cap_keys))

    # -----------------------------------------------------------------------
    # 6. Toy Stadium Floodlight Towers (2x4 = 8 glowing lamps each!)
    # -----------------------------------------------------------------------
    light_batch = MeshBatch()
    for sx in (-1, 1):
        lx = sx * 16.4
        ly = stand_y + 4.8
        # Concrete pedestal base
        light_batch.add_box("concrete", (lx, ly, 0.6), (2.2, 2.2, 1.2))
        # Chunky blue tubular tower mast
        light_batch.add_cyl("blue", (lx, ly, 1.1), (lx, ly, 9.6), 0.56, 0.48, segs=12)
        # Signature magenta collar band
        light_batch.add_cyl("magenta", (lx, ly, 5.4), (lx, ly, 6.2), 0.64, 0.64, segs=12)
        # Neck collar
        light_batch.add_box("blue_dark", (lx, ly, 9.65), (1.8, 0.9, 0.45))
        # Lamp housing box tilted slightly toward pitch center (-Y)
        yaw = sx * 0.22
        pitch_tilt = -0.18
        light_batch.add_box("blue", (lx, ly - 0.15, 11.15), (4.6, 1.05, 2.55), (pitch_tilt, 0, yaw))
        light_batch.add_box("blue_dark", (lx, ly - 0.58, 11.10), (4.15, 0.25, 2.10), (pitch_tilt, 0, yaw))
        # 2 rows x 4 columns = 8 glowing warm-white lamps
        ca, sa = math.cos(yaw), math.sin(yaw)
        for row in (-0.50, 0.50):
            for col in (-1.44, -0.48, 0.48, 1.44):
                wx = lx + col * ca + 0.68 * sa
                wy = ly - 0.68 * ca + col * sa
                wz = 11.10 + row
                light_batch.add_sphere("lamp_glow", (wx, wy, wz), 0.40, segs=10, rings=7, scale=(1.0, 0.55, 1.0))

    light_batch.flush("Floodlights", mats, parent=root, smooth_keys={"blue", "magenta", "lamp_glow"})

    # -----------------------------------------------------------------------
    # 7. Lush Rounded Toy Background Trees (framing the stadium & open corners cleanly!)
    # -----------------------------------------------------------------------
    tree_batch = MeshBatch()
    tree_spots = [
        # Open far corners framed naturally by lush green park trees
        (-28.5, 28.0, 1.38),
        (28.5, 28.0, 1.38),
        # Behind stands (visible peeking over roof just like 01_stadium_half_pitch.webp)
        (-33.5, 24.5, 1.25),
        (-27.0, 35.0, 1.42),
        (-21.0, 38.0, 1.25),
        (-10.5, 39.0, 1.35),
        (10.5, 39.0, 1.35),
        (21.0, 38.0, 1.25),
        (27.0, 35.0, 1.42),
        (33.5, 24.5, 1.25),
        # Outer flanks behind side stands
        (-35.5, 16.5, 1.30),
        (-36.5, 5.5, 1.25),
        (-35.5, -6.5, 1.20),
        (-34.0, -17.0, 1.15),
        (35.5, 16.5, 1.30),
        (36.5, 5.5, 1.25),
        (35.5, -6.5, 1.20),
        (34.0, -17.0, 1.15),
    ]
    foliage_cols = ["tree_light", "tree_mid", "tree_dark"]
    for idx, (tx, ty, sc) in enumerate(tree_spots):
        # Trunk
        tree_batch.add_cyl("trunk", (tx, ty, 0.0), (tx, ty, 4.4 * sc), 0.68 * sc, 0.48 * sc, segs=8)
        # Lush multi-blob cartoon foliage crown
        blobs = [
            (0.0, 0.0, 6.8, 3.1, 0),
            (-2.1, -0.8, 5.6, 2.3, 1),
            (2.1, -0.6, 5.7, 2.35, 0),
            (0.0, 1.6, 5.8, 2.4, 2),
            (-1.2, 0.8, 7.6, 2.1, 0),
            (1.3, 0.5, 7.4, 2.0, 1),
        ]
        for bx, by, bz, br, ci in blobs:
            col = foliage_cols[(ci + idx) % 3]
            tree_batch.add_sphere(col, (tx + bx * sc, ty + by * sc, bz * sc), br * sc, segs=10, rings=7)

    tree_batch.flush("BackgroundTrees", mats, parent=root, smooth_keys={"tree_light", "tree_mid", "tree_dark", "trunk"})

    # -----------------------------------------------------------------------
    # Save editable .blend & export game .glb
    # -----------------------------------------------------------------------
    blend_path = os.path.join(SCENES_DIR, "stadium.blend")
    glb_path = os.path.join(MODELS_DIR, "stadium.glb")

    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)

    # Select all stadium objects for glTF export
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(
        filepath=glb_path,
        export_format='GLB',
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_materials='EXPORT',
        export_texcoords=True,
        export_normals=True,
        export_animations=False,
    )
    print(f"[EXPORTED] {blend_path} & {glb_path}")

    # -----------------------------------------------------------------------
    # Render 2-view Cycles QA Preview (Full Half-Court Overview + Goal Close-up)
    # -----------------------------------------------------------------------
    render_preview(os.path.join(PREVIEW_DIR, "stadium_preview.png"))


def render_preview(out_path):
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 12
    scene.cycles.use_denoising = False
    scene.render.resolution_x = 960
    scene.render.resolution_y = 540
    scene.render.image_settings.file_format = 'PNG'
    scene.view_settings.view_transform = 'Standard'

    # Bright cheerful daytime sky world
    world = bpy.data.worlds.new("SkyWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = hex_to_rgba("#6ec6ff")
    bg.inputs["Strength"].default_value = 0.95

    # Warm sunny directional sun light
    sun_data = bpy.data.lights.new("PreviewSun", type='SUN')
    sun_data.energy = 3.2
    sun_data.color = (1.0, 0.98, 0.92)
    sun = bpy.data.objects.new("PreviewSun", sun_data)
    bpy.context.collection.objects.link(sun)
    sun.rotation_euler = Euler((math.radians(42), math.radians(15), math.radians(-28)), 'XYZ')

    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_data.lens = 28
    cam_data.clip_end = 500.0
    cam = bpy.data.objects.new("PreviewCam", cam_data)
    bpy.context.collection.objects.link(cam)
    scene.camera = cam

    def aim_cam(loc, target, lens=28):
        cam.location = Vector(loc)
        cam_data.lens = lens
        direction = Vector(target) - cam.location
        cam.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()

    tmp_dir = "/tmp/stadium_preview"
    os.makedirs(tmp_dir, exist_ok=True)

    # View 1: Game overview from behind halfway line looking north (+Y) toward goal!
    aim_cam((0.0, -56.0, 34.0), (0.0, 3.0, 0.0), lens=27)
    p1 = os.path.join(tmp_dir, "overview.png")
    scene.render.filepath = p1
    bpy.ops.render.render(write_still=True)

    # View 2: Near-goal close-up showing goal net, flags, boards, stands, crest, floodlights
    aim_cam((-12.0, 4.0, 8.5), (2.0, 25.5, 2.2), lens=32)
    p2 = os.path.join(tmp_dir, "closeup.png")
    scene.render.filepath = p2
    bpy.ops.render.render(write_still=True)

    # Stack both views vertically into one QA preview PNG
    im1 = Image.open(p1)
    im2 = Image.open(p2)
    combo = Image.new("RGB", (im1.width, im1.height + im2.height))
    combo.paste(im1, (0, 0))
    combo.paste(im2, (0, im1.height))
    combo.save(out_path)
    print(f"[PREVIEW] Saved {out_path}")


if __name__ == "__main__":
    build_stadium()
