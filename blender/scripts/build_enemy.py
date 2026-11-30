"""
Builds the rigged 3D Red Defender ("てき") matching:
- enemy/01_enemy_turnaround.webp (dot eyes & dot mouth, smooth plump head, red jersey with dark-red V yoke, white socks, chunky red cleats)
- enemy/02_enemy_motion.webp (Idle low crouch, Run pursuit stride, Kick blocking lunge)
- enemy/03_enemy_game_camera.webp & 04_enemy_three_views_alpha.webp

Saves editable blender/scenes/enemy.blend and exports public/models/enemy.glb (+Y Up, +Z forward).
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


def build_enemy_head(mats):
    parts = []
    rx, ry, rz = 0.365, 0.31, 0.285
    cz = 1.335

    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=32, v_segments=22, radius=1.0)
    for v in bm.verts:
        x, y, z = v.co.x, v.co.y, v.co.z
        squircle = 1.0 + 0.08 * (x * x * (1.0 - abs(z)))
        cheek = 1.0 + 0.09 * math.exp(-((z + 0.28) / 0.44) ** 2)
        vx = x * rx * squircle * cheek
        vy = y * ry
        vz = z * rz
        if vz < -0.22:
            vz = -0.22 + (vz + 0.22) * 0.58
        v.co = Vector((vx, vy, cz + vz))
    mesh = bpy.data.meshes.new("EnemyHeadBase")
    bm.to_mesh(mesh)
    bm.free()
    head_obj = bpy.data.objects.new("EnemyHeadBase", mesh)
    bpy.context.collection.objects.link(head_obj)
    set_smooth(head_obj)
    assign_material(head_obj, mats["skin"])
    parts.append(head_obj)

    for sgn, lbl in [(1, "L"), (-1, "R")]:
        eye = create_sphere(
            f"DotEye_{lbl}", 0.023,
            loc=(sgn * 0.068, -ry * 0.99, cz - 0.02),
            scale=(1.0, 0.65, 1.05),
            segs=14, rings=10, mat=mats["dot"]
        )
        parts.append(eye)

    mouth = create_sphere(
        "DotMouth", 0.020,
        loc=(0.0, -ry * 0.96, cz - 0.135),
        scale=(1.05, 0.6, 1.0),
        segs=14, rings=10, mat=mats["dot"]
    )
    parts.append(mouth)

    bm_cap = bmesh.new()
    bmesh.ops.create_uvsphere(bm_cap, u_segments=26, v_segments=18, radius=1.0)
    for v in bm_cap.verts:
        x, y, z = v.co.x, v.co.y, v.co.z
        if y < -0.14 and z < 0.24:
            v.co = Vector((x * rx * 0.94, -0.14 * ry, cz + 0.24 * rz))
        else:
            v.co = Vector((x * (rx + 0.032), y * (ry + 0.038) + 0.02, cz + z * (rz + 0.035) + 0.04))
    mesh_cap = bpy.data.meshes.new("EnemyHairCap")
    bm_cap.to_mesh(mesh_cap)
    bm_cap.free()
    cap_obj = bpy.data.objects.new("EnemyHairCap", mesh_cap)
    bpy.context.collection.objects.link(cap_obj)
    set_smooth(cap_obj)
    assign_material(cap_obj, mats["hair"])
    parts.append(cap_obj)

    tuft_specs = [
        # Sweeping front jagged bangs matching 01_enemy_turnaround.webp
        (6,   72,  -14, 18, 0.125, 0.070, 0.02, 0.082, 0.062),
        (-12, 70,  -38, 16, 0.118, 0.066, 0.02, 0.078, 0.060),
        (26,  68,   16, 18, 0.115, 0.065, 0.02, 0.078, 0.060),
        (-34, 64,  -60, 12, 0.112, 0.064, 0.02, 0.076, 0.062),
        (44,  64,   58, 12, 0.112, 0.064, 0.02, 0.076, 0.062),
        (72,  56,   92,  2, 0.115, 0.066, 0.02, 0.080, 0.078),
        (-72, 56,  -92,  2, 0.115, 0.066, 0.02, 0.080, 0.078),
        # Crown swept spikes
        (-10, 84,   58, 56, 0.145, 0.082, 0.03, 0.105, 0.130),
        (16,  84,  -56, 58, 0.148, 0.084, 0.03, 0.108, 0.138),
        (0,   88,  -84, 62, 0.132, 0.076, 0.03, 0.110, 0.145),
        (20,  82,   98, 44, 0.135, 0.080, 0.03, 0.098, 0.125),
        (-20, 82,  -98, 44, 0.135, 0.080, 0.03, 0.098, 0.125),
        # Layered back & nape clay leaves
        (180, 82,  180, 24, 0.152, 0.085, 0.03, 0.102, 0.110),
        (150, 78,  144, 20, 0.145, 0.082, 0.03, 0.100, 0.108),
        (-150, 78, -144, 20, 0.145, 0.082, 0.03, 0.100, 0.108),
        (120, 72,  118, 14, 0.136, 0.078, 0.03, 0.095, 0.104),
        (-120, 72, -118, 14, 0.136, 0.078, 0.03, 0.095, 0.104),
        (180, 42,  180, -22, 0.142, 0.078, 0.02, 0.090, 0.092),
        (152, 40,  156, -22, 0.135, 0.075, 0.02, 0.086, 0.088),
        (-152, 40, -156, -22, 0.135, 0.075, 0.02, 0.086, 0.088),
        (124, 36,  130, -18, 0.125, 0.070, 0.02, 0.082, 0.084),
        (-124, 36, -130, -18, 0.125, 0.070, 0.02, 0.082, 0.084),
    ]

    for idx, spec in enumerate(tuft_specs):
        az0, el0, az1, el1, w, th, bl, ml, tl = spec
        parts.append(create_surface_hair_tuft(
            f"EnemyHairTuft_{idx}", cz, rx, ry, rz,
            az0, el0, az1, el1,
            width=w, thickness=th, base_lift=bl, mid_lift=ml, tip_lift=tl,
            mat=mats["hair"],
        ))

    return join_objects(parts, "EnemyHead")


def build_enemy_torso(mats):
    """Bright crimson red jersey with darker maroon-red V-shaped upper chest & back yoke!"""
    parts = []

    body = create_tapered_cylinder(
        "EnemyTorsoBody", 0.255, 0.21, 0.41, loc=(0, 0, 0.83), segs=28, mat=mats["red"], cap_bevel=0.025
    )
    body.scale = (1.04, 0.84, 1.0)
    bpy.context.view_layer.objects.active = body
    body.select_set(True)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    body.select_set(False)
    parts.append(body)

    # Dark-red V-yoke mantle wrapping chest & upper back cleanly
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=28, radius1=0.238, radius2=0.206, depth=0.16)
    for v in bm.verts:
        x, y, z = v.co.x, v.co.y, v.co.z
        # Dip down into subtle V point at front & back center (x ~ 0)
        v_dip = 0.065 * max(0.0, 1.0 - abs(x) / 0.18) if z < 0 else 0.0
        v.co = Vector((x * 1.055, y * 0.858, 0.955 + z - v_dip))
    mesh_y = bpy.data.meshes.new("EnemyVYoke")
    bm.to_mesh(mesh_y)
    bm.free()
    yoke = bpy.data.objects.new("EnemyVYoke", mesh_y)
    bpy.context.collection.objects.link(yoke)
    set_smooth(yoke)
    assign_material(yoke, mats["dark_red"])
    parts.append(yoke)

    neck = create_tapered_cylinder(
        "EnemyNeck", 0.095, 0.092, 0.09, loc=(0, 0, 1.05), segs=18, mat=mats["skin"]
    )
    parts.append(neck)
    return join_objects(parts, "EnemyTorso")


def build_enemy_hips(mats):
    waist = create_tapered_cylinder(
        "EnemyShortsWaist", 0.245, 0.248, 0.14, loc=(0, 0, 0.59), segs=24, mat=mats["red"], cap_bevel=0.02
    )
    waist.scale = (1.04, 0.84, 1.0)
    bpy.context.view_layer.objects.active = waist
    waist.select_set(True)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    waist.select_set(False)
    return waist


def build_enemy_arm(side, mats):
    ang_y = -side * math.radians(52)
    shoulder = create_sphere(f"EnemySh_{side}", 0.095, loc=(side * 0.24, 0, 0.95), mat=mats["red"])
    sleeve = create_tapered_cylinder(
        f"EnemySlv_{side}", 0.088, 0.098, 0.16,
        loc=(side * 0.30, 0, 0.90), rot=(0, ang_y, 0), segs=18, mat=mats["red"], cap_bevel=0.012
    )
    upper = join_objects([shoulder, sleeve], f"EnemyUpperArm_{side}")

    forearm = create_capsule(
        f"EnemyForearm_{side}", 0.068, 0.14,
        loc=(side * 0.44, 0, 0.77), rot=(0, ang_y, 0), segs=16, mat=mats["skin"]
    )
    hand = create_sphere(f"EnemyHand_{side}", 0.105, loc=(side * 0.525, 0, 0.695), mat=mats["skin"])
    lower = join_objects([forearm, hand], f"EnemyForearm_{side}")
    return upper, lower


def build_enemy_leg(side, mats):
    x = side * 0.145
    shorts_leg = create_tapered_cylinder(
        f"EnemyShortsLeg_{side}", 0.128, 0.118, 0.21,
        loc=(x, 0, 0.48), segs=20, mat=mats["red"], cap_bevel=0.015
    )
    knee = create_tapered_cylinder(
        f"EnemyKnee_{side}", 0.086, 0.092, 0.11,
        loc=(x, 0, 0.365), segs=18, mat=mats["skin"]
    )
    thigh = join_objects([shorts_leg, knee], f"EnemyThigh_{side}")

    sock = create_tapered_cylinder(
        f"EnemySock_{side}", 0.092, 0.098, 0.16,
        loc=(x, 0, 0.255), segs=18, mat=mats["white"], cap_bevel=0.012
    )

    foot = create_chunky_cleat(
        f"EnemyFoot_{side}", side,
        boot_mat=mats["boot_red"], stripe_mat=None, sole_mat=mats["boot_sole"],
        loc=(x, 0, 0.0)
    )
    return thigh, sock, foot


def build_enemy_animations(arm_obj):
    # 1. Idle (loop 36f): Low wide defensive crouch ready stance (02_enemy_motion top-left!)
    def anim_idle(_pb, set_rot, set_loc):
        for f, hy, sp in [(1, -0.08, 16), (18, -0.11, 20), (36, -0.08, 16)]:
            set_loc("Hips", (0, hy, 0), f)
            set_rot("Spine", (sp, 0, 0), f)
            set_rot("Head", (-sp * 0.72, 0, 0), f)
            set_rot("Thigh.L", (-24, 0, -18), f)
            set_rot("Thigh.R", (-24, 0, 18), f)
            set_rot("Shin.L", (38, 0, 0), f)
            set_rot("Shin.R", (38, 0, 0), f)
            set_rot("UpperArm.L", (26, 0, 14), f)
            set_rot("UpperArm.R", (26, 0, -14), f)
            set_rot("Forearm.L", (28, 0, 0), f)
            set_rot("Forearm.R", (28, 0, 0), f)

    add_nla_action(arm_obj, "Idle", 36, anim_idle)

    # 2. Run (loop 20f): Energetic leaning defensive chase stride
    def anim_run(_pb, set_rot, set_loc):
        keys = [
            (1,  -0.03, 20, -52, 24,  48, 60, -48,  48),
            (6,   0.06, 17, -10, 14, -26, 68,   0,   0),
            (11, -0.03, 20,  48, 60, -52, 24,  48, -48),
            (16,  0.06, 17, -26, 68, -10, 14,   0,   0),
            (20, -0.03, 20, -52, 24,  48, 60, -48,  48),
        ]
        for f, hy, sx, tl, sl, tr, sr, alx, arx in keys:
            set_loc("Hips", (0, hy, 0), f)
            set_rot("Spine", (sx, 0, 0), f)
            set_rot("Head", (-sx * 0.65, 0, 0), f)
            set_rot("Thigh.L", (tl, 0, -4), f)
            set_rot("Shin.L", (sl, 0, 0), f)
            set_rot("Thigh.R", (tr, 0, 4), f)
            set_rot("Shin.R", (sr, 0, 0), f)
            set_rot("UpperArm.L", (alx, 0, -8), f)
            set_rot("UpperArm.R", (arx, 0, 8), f)
            set_rot("Forearm.L", (36, 0, 0), f)
            set_rot("Forearm.R", (36, 0, 0), f)

    add_nla_action(arm_obj, "Run", 20, anim_run)

    # 3. Kick (one-shot 20f): Wide blocking lunge / tackle extension (02_enemy_motion bottom-right!)
    def anim_kick(_pb, set_rot, set_loc):
        keys = [
            (1,  -0.06, 14, -18, 28, -18, 28,  14,  14),
            (8,  -0.14, 24, -18, 26, -74, 10, -28,  42),
            (13, -0.12, 20, -16, 22, -68, 12, -24,  36),
            (20, -0.08, 16, -24, 36, -24, 36,  20,  20),
        ]
        for f, hy, sx, tl, sl, tr, sr, alx, arx in keys:
            set_loc("Hips", (0, hy, 0), f)
            set_rot("Spine", (sx, 0, 0), f)
            set_rot("Head", (-sx * 0.6, 0, 0), f)
            set_rot("Thigh.L", (tl, 0, -14), f)
            set_rot("Shin.L", (sl, 0, 0), f)
            set_rot("Thigh.R", (tr, 0, 12), f)
            set_rot("Shin.R", (sr, 0, 0), f)
            set_rot("UpperArm.L", (alx, 0, 26), f)
            set_rot("UpperArm.R", (arx, 0, -26), f)

    add_nla_action(arm_obj, "Kick", 20, anim_kick)


def build_enemy():
    clear_scene()

    mats = {
        "skin": make_material("Enemy_Skin", "#f8c59a", roughness=0.58, specular=0.28),
        "hair": make_material("Enemy_Hair", "#573220", roughness=0.62, specular=0.24),
        "dot": make_material("Enemy_DotFace", "#2a160c", roughness=0.35, specular=0.4),
        "red": make_material("Enemy_Red", "#e22424", roughness=0.5, specular=0.3),
        "dark_red": make_material("Enemy_DarkRed", "#961418", roughness=0.54, specular=0.26),
        "white": make_material("Enemy_White", "#f5f7fa", roughness=0.5, specular=0.3),
        "boot_red": make_material("Enemy_BootRed", "#dc2224", roughness=0.42, specular=0.38),
        "boot_sole": make_material("Enemy_BootSole", "#a8181a", roughness=0.55, specular=0.28),
    }

    arm = create_chibi_armature(
        "EnemyArmature",
        hip_z=0.56, spine_top_z=1.04, head_top_z=1.76,
        shoulder_x=0.25, arm_len=0.30, hip_x=0.145, knee_z=0.33, foot_z=0.15
    )

    head = build_enemy_head(mats)
    torso = build_enemy_torso(mats)
    hips = build_enemy_hips(mats)
    uarm_l, farm_l = build_enemy_arm(1, mats)
    uarm_r, farm_r = build_enemy_arm(-1, mats)
    thigh_l, shin_l, foot_l = build_enemy_leg(1, mats)
    thigh_r, shin_r, foot_r = build_enemy_leg(-1, mats)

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
        "EnemyMesh",
    )

    build_enemy_animations(arm)

    blend_path = os.path.join(REPO_ROOT, "blender", "scenes", "enemy.blend")
    glb_path = os.path.join(REPO_ROOT, "public", "models", "enemy.glb")
    save_and_export(blend_path, glb_path, export_animations=True)

    preview_png = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/f15f22ee-6d1a-4427-bac3-5260979c01fa/scratch/blender_previews/enemy_preview.png"
    render_turntable_preview(preview_png, cam_dist=4.1, target_z=0.92, angles_deg=(0, 90, 180, -35))


if __name__ == "__main__":
    build_enemy()
