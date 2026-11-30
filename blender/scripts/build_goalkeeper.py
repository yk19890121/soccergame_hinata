"""
Builds the rigged 3D Yellow Goalkeeper ("キーパー") matching:
- goalkeeper/01_goalkeeper_turnaround.webp (black layered hair, fierce rectangular white eyes & V-brows,
  golden-yellow long-sleeve jersey, charcoal shorts & boots, oversized sculpted white goalkeeper gloves!)
- goalkeeper/02_goalkeeper_motion.webp & 03_goalkeeper_game_camera.webp
  (Idle wide crouch with gloves clear of torso, Run lateral shuffle, Dive / DiveLeft / DiveRight outstretched reach!)

Saves editable blender/scenes/goalkeeper.blend and exports public/models/goalkeeper.glb (+Y Up, +Z forward).
"""

import os
import sys
import math
import bpy
import bmesh
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from common_rig import (
    clear_scene,
    make_material,
    set_smooth,
    assign_material,
    create_sphere,
    create_capsule,
    create_tapered_cylinder,
    create_surface_hair_tuft,
    create_chunky_cleat,
    join_objects,
    create_chibi_armature,
    bind_parts_to_armature,
    add_nla_action,
    save_and_export,
    render_turntable_preview,
)

REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))


def project_rect_eye(name, rx, ry, rz, cz, u_center, v_center, u_half, v_half, offset, mat):
    bm = bmesh.new()
    segs = 20

    def eval_pt(u, v, extra=0.0):
        cv = math.cos(v)
        sv = math.sin(v)
        px = math.sin(u) * cv * rx
        py = -math.cos(u) * cv * ry
        pz = cz + sv * rz
        norm = Vector((px / (rx * rx), py / (ry * ry), (pz - cz) / (rz * rz))).normalized()
        return Vector((px, py, pz)) + norm * (offset + extra)

    vc = bm.verts.new(eval_pt(u_center, v_center, 0.002))
    ring = []
    for i in range(segs):
        a = (i / segs) * math.pi * 2.0
        ca = math.cos(a)
        sa = math.sin(a)
        sx = math.copysign(abs(ca) ** 0.55, ca)
        sy = math.copysign(abs(sa) ** 0.55, sa)
        ring.append(bm.verts.new(eval_pt(u_center + sx * u_half, v_center + sy * v_half)))
    for i in range(segs):
        bm.faces.new((vc, ring[i], ring[(i + 1) % segs]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    set_smooth(obj)
    assign_material(obj, mat)
    return obj


def create_gk_brow(name, side, rx, ry, rz, cz, mat):
    bm = bmesh.new()
    segs = 8
    rings = []
    for i in range(segs + 1):
        t = i / segs
        u = side * (0.06 + t * 0.36)
        v = 0.09 + t * 0.16
        cv = math.cos(v)
        sv = math.sin(v)
        px = math.sin(u) * cv * rx
        py = -math.cos(u) * cv * ry
        pz = cz + sv * rz
        norm = Vector((px / (rx * rx), py / (ry * ry), (pz - cz) / (rz * rz))).normalized()
        center = Vector((px, py, pz)) + norm * 0.015
        r = 0.019
        ring = []
        for k in range(6):
            a = (k / 6) * math.pi * 2.0
            off = Vector((0, math.cos(a) * r * 0.6, math.sin(a) * r)) + norm * (math.cos(a) * r * 0.5)
            ring.append(bm.verts.new(center + off))
        rings.append(ring)
    for i in range(segs):
        for k in range(6):
            kn = (k + 1) % 6
            bm.faces.new((rings[i][k], rings[i][kn], rings[i + 1][kn], rings[i + 1][k]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    set_smooth(obj)
    assign_material(obj, mat)
    return obj


def build_gk_head(mats):
    parts = []
    rx, ry, rz = 0.365, 0.31, 0.29
    cz = 1.355

    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=32, v_segments=22, radius=1.0)
    for v in bm.verts:
        x, y, z = v.co.x, v.co.y, v.co.z
        squircle = 1.0 + 0.09 * (x * x * (1.0 - abs(z)))
        cheek = 1.0 + 0.08 * math.exp(-((z + 0.28) / 0.44) ** 2)
        vx = x * rx * squircle * cheek
        vy = y * ry
        vz = z * rz
        if vz < -0.22:
            vz = -0.22 + (vz + 0.22) * 0.55
        v.co = Vector((vx, vy, cz + vz))
    mesh = bpy.data.meshes.new("GKHeadBase")
    bm.to_mesh(mesh)
    bm.free()
    head_obj = bpy.data.objects.new("GKHeadBase", mesh)
    bpy.context.collection.objects.link(head_obj)
    set_smooth(head_obj)
    assign_material(head_obj, mats["skin"])
    parts.append(head_obj)

    for sgn, lbl in [(1, "L"), (-1, "R")]:
        parts.append(project_rect_eye(f"GKEyeWhite_{lbl}", rx, ry, rz, cz, sgn * 0.24, -0.05, 0.19, 0.26, 0.006, mats["eye_white"]))
        parts.append(project_rect_eye(f"GKPupil_{lbl}", rx, ry, rz, cz, sgn * 0.135, -0.03, 0.044, 0.11, 0.012, mats["black"]))
        parts.append(create_gk_brow(f"GKBrow_{lbl}", sgn, rx, ry, rz, cz, mats["black"]))

    parts.append(create_sphere(
        "GKMouth", 0.015, loc=(0.0, -ry * 0.96, cz - 0.165), scale=(1.0, 0.6, 1.0), segs=12, rings=8, mat=mats["black"]
    ))

    bm_cap = bmesh.new()
    bmesh.ops.create_uvsphere(bm_cap, u_segments=26, v_segments=18, radius=1.0)
    for v in bm_cap.verts:
        x, y, z = v.co.x, v.co.y, v.co.z
        if y < -0.12 and z < 0.24:
            v.co = Vector((x * rx * 0.94, -0.12 * ry, cz + 0.24 * rz))
        else:
            v.co = Vector((x * (rx + 0.038), y * (ry + 0.042) + 0.02, cz + z * (rz + 0.042) + 0.045))
    mesh_cap = bpy.data.meshes.new("GKHairCap")
    bm_cap.to_mesh(mesh_cap)
    bm_cap.free()
    cap_obj = bpy.data.objects.new("GKHairCap", mesh_cap)
    bpy.context.collection.objects.link(cap_obj)
    set_smooth(cap_obj)
    assign_material(cap_obj, mats["hair"])
    parts.append(cap_obj)

    # Rounded plush swept black hair layers matching 01_goalkeeper_turnaround.webp
    tuft_specs = [
        (0,   74,   -4, 20, 0.135, 0.075, 0.02, 0.078, 0.052),
        (-20, 72,  -34, 18, 0.125, 0.072, 0.02, 0.076, 0.052),
        (20,  72,   34, 18, 0.125, 0.072, 0.02, 0.076, 0.052),
        (-44, 66,  -64, 10, 0.122, 0.070, 0.02, 0.074, 0.054),
        (44,  66,   64, 10, 0.122, 0.070, 0.02, 0.074, 0.054),
        (72,  58,   92,  0, 0.120, 0.068, 0.02, 0.074, 0.062),
        (-72, 58,  -92,  0, 0.120, 0.068, 0.02, 0.074, 0.062),
        # Smooth sweeping rounded crown waves
        (-25, 86,   68, 56, 0.165, 0.095, 0.03, 0.098, 0.088),
        (25,  84,  -64, 58, 0.160, 0.092, 0.03, 0.096, 0.088),
        # Smooth layered back hair lobes
        (180, 82,  180, 22, 0.165, 0.092, 0.03, 0.096, 0.082),
        (146, 78,  140, 18, 0.155, 0.088, 0.03, 0.092, 0.082),
        (-146, 78, -140, 18, 0.155, 0.088, 0.03, 0.092, 0.082),
        (114, 72,  114, 12, 0.145, 0.082, 0.02, 0.088, 0.078),
        (-114, 72, -114, 12, 0.145, 0.082, 0.02, 0.088, 0.078),
        (180, 38,  180, -24, 0.155, 0.084, 0.02, 0.082, 0.072),
        (148, 36,  152, -22, 0.145, 0.080, 0.02, 0.078, 0.068),
        (-148, 36, -152, -22, 0.145, 0.080, 0.02, 0.078, 0.068),
    ]
    for idx, spec in enumerate(tuft_specs):
        az0, el0, az1, el1, w, th, bl, ml, tl = spec
        parts.append(create_surface_hair_tuft(
            f"GKHairTuft_{idx}", cz, rx, ry, rz,
            az0, el0, az1, el1,
            width=w, thickness=th, base_lift=bl, mid_lift=ml, tip_lift=tl,
            mat=mats["hair"],
        ))

    return join_objects(parts, "GKHead")


def build_gk_torso(mats):
    parts = []
    body = create_tapered_cylinder(
        "GKTorsoBody", 0.258, 0.215, 0.42, loc=(0, 0, 0.84), segs=28, mat=mats["yellow"], cap_bevel=0.025
    )
    body.scale = (1.04, 0.84, 1.0)
    bpy.context.view_layer.objects.active = body
    body.select_set(True)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    body.select_set(False)
    parts.append(body)

    collar = create_tapered_cylinder(
        "GKCollar", 0.145, 0.125, 0.055, loc=(0, 0, 1.035), segs=22, mat=mats["charcoal"], cap_bevel=0.01
    )
    parts.append(collar)

    neck = create_tapered_cylinder("GKNeck", 0.095, 0.092, 0.08, loc=(0, 0, 1.07), segs=18, mat=mats["skin"])
    parts.append(neck)
    return join_objects(parts, "GKTorso")


def build_gk_hips(mats):
    waist = create_tapered_cylinder(
        "GKShortsWaist", 0.248, 0.252, 0.14, loc=(0, 0, 0.59), segs=24, mat=mats["charcoal"], cap_bevel=0.02
    )
    waist.scale = (1.04, 0.84, 1.0)
    bpy.context.view_layer.objects.active = waist
    waist.select_set(True)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    waist.select_set(False)
    return waist


def build_gk_arm(side, mats):
    ang_y = -side * math.radians(54)
    shoulder = create_sphere(f"GKSh_{side}", 0.098, loc=(side * 0.25, 0, 0.96), mat=mats["yellow"])
    upper_slv = create_capsule(
        f"GKUpperSlv_{side}", 0.082, 0.16,
        loc=(side * 0.34, 0, 0.89), rot=(0, ang_y, 0), segs=18, mat=mats["yellow"]
    )
    upper = join_objects([shoulder, upper_slv], f"GKUpperArm_{side}")

    lower_parts = []
    lower_slv = create_capsule(
        f"GKLowerSlv_{side}", 0.075, 0.11,
        loc=(side * 0.44, 0, 0.80), rot=(0, ang_y, 0), segs=16, mat=mats["yellow"]
    )
    lower_parts.append(lower_slv)

    wrist_cuff = create_tapered_cylinder(
        f"GKWrist_{side}", 0.088, 0.086, 0.055,
        loc=(side * 0.495, 0, 0.75), rot=(0, ang_y, 0), segs=18, mat=mats["charcoal"], cap_bevel=0.01
    )
    lower_parts.append(wrist_cuff)

    gx, gy, gz = side * 0.585, -0.01, 0.675
    palm = create_sphere(
        f"GKPalm_{side}", 0.128,
        loc=(gx, gy, gz),
        scale=(1.12, 0.84, 1.02),
        rot=(0, ang_y, 0),
        segs=20, rings=14, mat=mats["glove"]
    )
    lower_parts.append(palm)

    # 4 thick molded glove fingers neatly aligned along hand axis
    for fi, y_off in enumerate([-0.068, -0.023, 0.023, 0.068]):
        f_len = 0.088 if fi in (1, 2) else 0.072
        finger = create_capsule(
            f"GKFinger_{side}_{fi}", 0.036, f_len,
            loc=(gx + side * 0.088, gy + y_off, gz - 0.062),
            rot=(0, ang_y, 0), segs=12, mat=mats["glove"]
        )
        lower_parts.append(finger)

    # Chunky tucked inner thumb matching 01_goalkeeper_turnaround.webp
    thumb = create_capsule(
        f"GKThumb_{side}", 0.042, 0.068,
        loc=(gx + side * 0.025, gy - 0.095, gz - 0.03),
        rot=(math.radians(24), -side * math.radians(32), 0), segs=12, mat=mats["glove"]
    )
    lower_parts.append(thumb)

    lower = join_objects(lower_parts, f"GKForearmGlove_{side}")
    return upper, lower


def build_gk_leg(side, mats):
    x = side * 0.148
    shorts_leg = create_tapered_cylinder(
        f"GKShortsLeg_{side}", 0.13, 0.12, 0.21,
        loc=(x, 0, 0.48), segs=20, mat=mats["charcoal"], cap_bevel=0.015
    )
    knee = create_tapered_cylinder(
        f"GKKnee_{side}", 0.088, 0.094, 0.11,
        loc=(x, 0, 0.365), segs=18, mat=mats["skin"]
    )
    thigh = join_objects([shorts_leg, knee], f"GKThigh_{side}")

    sock = create_tapered_cylinder(
        f"GKSock_{side}", 0.094, 0.10, 0.16,
        loc=(x, 0, 0.255), segs=18, mat=mats["yellow"], cap_bevel=0.012
    )

    foot = create_chunky_cleat(
        f"GKFoot_{side}", side,
        boot_mat=mats["boot"], stripe_mat=None, sole_mat=mats["boot_sole"],
        loc=(x, 0, 0.0)
    )
    return thigh, sock, foot


def build_gk_animations(arm_obj):
    # 1. Idle (loop 36f): Wide poised goalkeeper ready stance, big white gloves forward & wide apart!
    def anim_idle(_pb, set_rot, set_loc):
        for f, hy, sp in [(1, -0.10, 16), (18, -0.13, 20), (36, -0.10, 16)]:
            set_loc("Hips", (0, hy, 0), f)
            set_rot("Spine", (sp, 0, 0), f)
            set_rot("Head", (-sp * 0.78, 0, 0), f)
            # Negative Z spreads Thigh.L outward (+X), Positive Z spreads Thigh.R outward (-X)!
            set_rot("Thigh.L", (-24, 0, -24), f)
            set_rot("Thigh.R", (-24, 0, 24), f)
            set_rot("Shin.L", (38, 0, 0), f)
            set_rot("Shin.R", (38, 0, 0), f)
            # Hold both big white gloves cleanly forward & separated from torso (01_goalkeeper_turnaround!)
            set_rot("UpperArm.L", (30, 0, 12), f)
            set_rot("UpperArm.R", (30, 0, -12), f)
            set_rot("Forearm.L", (24, 0, 0), f)
            set_rot("Forearm.R", (24, 0, 0), f)

    add_nla_action(arm_obj, "Idle", 36, anim_idle)

    # 2. Run (loop 18f): Quick lateral side-shuffle footwork with gloves poised wide
    def anim_run(_pb, set_rot, set_loc):
        keys = [
            (1,  -0.08, 16, -24, 34, -22, 34, -28,  18),
            (6,   0.01, 14, -36, 44, -14, 24, -18,  28),
            (10, -0.08, 16, -22, 34, -24, 34, -28,  18),
            (15,  0.01, 14, -14, 24, -36, 44, -32,  18),
            (18, -0.08, 16, -24, 34, -22, 34, -28,  18),
        ]
        for f, hy, sp, tl, sl, tr, sr, abz_l, abz_r in keys:
            set_loc("Hips", (0, hy, 0), f)
            set_rot("Spine", (sp, 0, 0), f)
            set_rot("Head", (-sp * 0.75, 0, 0), f)
            set_rot("Thigh.L", (tl, 0, abz_l), f)
            set_rot("Shin.L", (sl, 0, 0), f)
            set_rot("Thigh.R", (tr, 0, abz_r), f)
            set_rot("Shin.R", (sr, 0, 0), f)
            set_rot("UpperArm.L", (32, 0, 14), f)
            set_rot("UpperArm.R", (32, 0, -14), f)
            set_rot("Forearm.L", (22, 0, 0), f)
            set_rot("Forearm.R", (22, 0, 0), f)

    add_nla_action(arm_obj, "Run", 18, anim_run)

    # 3. Dive helper: full horizontal outstretched save dive matching 03_goalkeeper_game_camera.webp!
    # side_sgn = +1 -> screen-LEFT (-X, roll_z = +84), side_sgn = -1 -> screen-RIGHT (+X, roll_z = -84)
    def make_dive_fn(side_sgn):
        def anim_dive(_pb, set_rot, set_loc):
            # f1: crouch spring load
            # f6: explosive launch sideways
            # f13: peak horizontal mid-air full stretch with BOTH big white gloves reaching past head toward ball!
            # f24: cushioned landing hold
            keys = [
                # (f, hip_x, hip_y, roll_z, spine_x, thigh_L, thigh_R, arm_L_z, arm_R_z)
                (1,   0.0,            -0.12, 0,               18, -28, -28,   16,  -16),
                (6,  -side_sgn*0.20,   0.18, side_sgn * 56,    8,  14,  18,   82,  -82),
                (13, -side_sgn*0.42,   0.26, side_sgn * 84,    4,   8,  14,  112, -112),
                (24, -side_sgn*0.46,  -0.18, side_sgn * 88,    6,  -6, -12,  104, -104),
            ]
            for f, hx, hy, roll_z, sp, tl, tr, alz, arz in keys:
                set_loc("Hips", (hx, hy, 0), f)
                set_rot("Hips", (0, 0, roll_z), f)
                set_rot("Spine", (sp, 0, 0), f)
                set_rot("Head", (-8, 0, -roll_z * 0.22), f)
                set_rot("Thigh.L", (tl, 0, -6), f)
                set_rot("Thigh.R", (tr, 0, 6), f)
                set_rot("Shin.L", (16, 0, 0), f)
                set_rot("Shin.R", (18, 0, 0), f)
                # Stretch BOTH big white gloves straight overhead past head toward the dive direction!
                set_rot("UpperArm.L", (16, 0, alz), f)
                set_rot("UpperArm.R", (16, 0, arz), f)
                set_rot("Forearm.L", (10, 0, 12), f)
                set_rot("Forearm.R", (10, 0, -12), f)
        return anim_dive

    # Export standard Dive plus directional DiveLeft (screen-left -X) & DiveRight (screen-right +X)
    add_nla_action(arm_obj, "Dive", 24, make_dive_fn(1))
    add_nla_action(arm_obj, "DiveLeft", 24, make_dive_fn(1))
    add_nla_action(arm_obj, "DiveRight", 24, make_dive_fn(-1))


def build_goalkeeper():
    clear_scene()

    mats = {
        "skin": make_material("GK_Skin", "#f8c59a", roughness=0.58, specular=0.28),
        "hair": make_material("GK_Hair", "#2d2e33", roughness=0.58, specular=0.28),
        "black": make_material("GK_Black", "#16171a", roughness=0.35, specular=0.35),
        "eye_white": make_material("GK_EyeWhite", "#ffffff", roughness=0.2, specular=0.6),
        "yellow": make_material("GK_Yellow", "#f6bd2c", roughness=0.5, specular=0.32),
        "charcoal": make_material("GK_Charcoal", "#2b2c32", roughness=0.55, specular=0.26),
        "glove": make_material("GK_Glove", "#f4f0e4", roughness=0.45, specular=0.35),
        "boot": make_material("GK_Boot", "#32343b", roughness=0.44, specular=0.36),
        "boot_sole": make_material("GK_BootSole", "#1d1e22", roughness=0.6, specular=0.24),
    }

    arm = create_chibi_armature(
        "GKArmature",
        hip_z=0.56, spine_top_z=1.05, head_top_z=1.80,
        shoulder_x=0.26, arm_len=0.35, hip_x=0.148, knee_z=0.33, foot_z=0.15
    )

    head = build_gk_head(mats)
    torso = build_gk_torso(mats)
    hips = build_gk_hips(mats)
    uarm_l, farm_l = build_gk_arm(1, mats)
    uarm_r, farm_r = build_gk_arm(-1, mats)
    thigh_l, shin_l, foot_l = build_gk_leg(1, mats)
    thigh_r, shin_r, foot_r = build_gk_leg(-1, mats)

    bind_parts_to_armature(
        arm,
        [
            (head, "Head"),
            (torso, "Spine"),
            (hips, "Hips"),
            (uarm_l, "UpperArm.L"),
            (farm_l, "Forearm.L"),
            (uarm_r, "UpperArm.R"),
            (farm_r, "Forearm.R"),
            (thigh_l, "Thigh.L"),
            (shin_l, "Shin.L"),
            (foot_l, "Foot.L"),
            (thigh_r, "Thigh.R"),
            (shin_r, "Shin.R"),
            (foot_r, "Foot.R"),
        ],
        "GKMesh",
    )

    build_gk_animations(arm)

    blend_path = os.path.join(REPO_ROOT, "blender", "scenes", "goalkeeper.blend")
    glb_path = os.path.join(REPO_ROOT, "public", "models", "goalkeeper.glb")
    save_and_export(blend_path, glb_path, export_animations=True)

    preview_png = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/f15f22ee-6d1a-4427-bac3-5260979c01fa/scratch/blender_previews/goalkeeper_preview.png"
    render_turntable_preview(preview_png, cam_dist=4.2, target_z=0.92, angles_deg=(0, 90, 180, -35))


if __name__ == "__main__":
    build_goalkeeper()
