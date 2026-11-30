"""
Builds the rigged 3D Blue Player ("じぶん") matching:
- player/01_player_turnaround.png (exact 2-head clay chibi silhouette, hair, face, navy yoke, chunky striped cleats)
- player/02_player_motion.png (Idle, Run alternating stride, Kick plant->strike->follow-through, Celebrate V-jump)
- player/03_player_game_camera.webp & 04_player_three_views_alpha.webp

Saves editable blender/scenes/player.blend and exports public/models/player.glb (+Y Up, +Z forward).
"""

import os
import sys
import math
import bpy
import bmesh
from mathutils import Vector, Euler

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


def project_ellipsoid_patch(name, rx, ry, rz, center_z, u_span, v_span, u_center, v_center, radial_offset, mat, u_segs=16, v_segs=12, oval=True):
    bm = bmesh.new()

    def eval_pt(u, v, extra_r=0.0):
        cv = math.cos(v)
        sv = math.sin(v)
        su = math.sin(u)
        cu = math.cos(u)
        nx = su * cv
        ny = -cu * cv
        nz = sv
        px = nx * rx
        py = ny * ry
        pz = center_z + nz * rz
        norm = Vector((px / (rx * rx), py / (ry * ry), (pz - center_z) / (rz * rz))).normalized()
        return Vector((px, py, pz)) + norm * (radial_offset + extra_r)

    if oval:
        c_vert = bm.verts.new(eval_pt(u_center, v_center, 0.002))
        ring = []
        for i in range(u_segs):
            ang = (i / u_segs) * math.pi * 2.0
            uu = u_center + math.cos(ang) * u_span
            vv = v_center + math.sin(ang) * v_span
            ring.append(bm.verts.new(eval_pt(uu, vv, 0.0)))
        for i in range(u_segs):
            ni = (i + 1) % u_segs
            bm.faces.new((c_vert, ring[i], ring[ni]))
    else:
        grid = []
        for iv in range(v_segs + 1):
            row = []
            tv = (iv / v_segs) * 2.0 - 1.0
            for iu in range(u_segs + 1):
                tu = (iu / u_segs) * 2.0 - 1.0
                uu = u_center + tu * u_span
                vv = v_center + tv * v_span
                row.append(bm.verts.new(eval_pt(uu, vv, 0.0)))
            grid.append(row)
        for iv in range(v_segs):
            for iu in range(u_segs):
                bm.faces.new((grid[iv][iu], grid[iv][iu + 1], grid[iv + 1][iu + 1], grid[iv + 1][iu]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    set_smooth(obj)
    assign_material(obj, mat)
    return obj


def create_curved_brow(name, side, rx, ry, rz, center_z, mat):
    bm = bmesh.new()
    segs = 10
    ring_verts = []
    thickness = 0.022

    for i in range(segs + 1):
        t = i / segs
        u = side * (0.11 + t * 0.28)
        v = 0.27 + math.sin(t * math.pi) * 0.095 - (1.0 - t) * 0.025
        cv = math.cos(v)
        sv = math.sin(v)
        px = math.sin(u) * cv * rx
        py = -math.cos(u) * cv * ry
        pz = center_z + sv * rz
        norm = Vector((px / (rx * rx), py / (ry * ry), (pz - center_z) / (rz * rz))).normalized()
        center = Vector((px, py, pz)) + norm * 0.012

        r = thickness * (0.65 + 0.35 * math.sin(t * math.pi))
        ring = []
        for k in range(6):
            a = (k / 6) * math.pi * 2.0
            off = Vector((0, math.cos(a) * r * 0.6, math.sin(a) * r)) + norm * (math.cos(a) * r * 0.5)
            ring.append(bm.verts.new(center + off))
        ring_verts.append(ring)

    for i in range(segs):
        for k in range(6):
            kn = (k + 1) % 6
            bm.faces.new((ring_verts[i][k], ring_verts[i][kn], ring_verts[i + 1][kn], ring_verts[i + 1][k]))
    bm.faces.new(list(reversed(ring_verts[0])))
    bm.faces.new(ring_verts[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    set_smooth(obj)
    assign_material(obj, mat)
    return obj


def build_player_head(mats):
    parts = []
    rx, ry, rz = 0.345, 0.305, 0.295
    cz = 1.345

    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=32, v_segments=22, radius=1.0)
    for v in bm.verts:
        x, y, z = v.co.x, v.co.y, v.co.z
        cheek_boost = 1.0 + 0.08 * math.exp(-((z + 0.25) / 0.45) ** 2)
        vx = x * rx * cheek_boost
        vy = y * ry * (1.02 if y < 0 else 1.0)
        vz = z * rz
        if vz < -0.22:
            vz = -0.22 + (vz + 0.22) * 0.65
        v.co = Vector((vx, vy, cz + vz))
    mesh = bpy.data.meshes.new("HeadBase")
    bm.to_mesh(mesh)
    bm.free()
    head_obj = bpy.data.objects.new("HeadBase", mesh)
    bpy.context.collection.objects.link(head_obj)
    set_smooth(head_obj)
    assign_material(head_obj, mats["skin"])
    parts.append(head_obj)

    for sgn, lbl in [(1, "L"), (-1, "R")]:
        ear = create_sphere(
            f"Ear_{lbl}", 0.084,
            loc=(sgn * 0.345, 0.015, cz - 0.05),
            scale=(0.64, 0.88, 1.06),
            mat=mats["skin"],
        )
        parts.append(ear)

    # Big bright cheerful anime eyes matching 01_player_turnaround.png
    for sgn, lbl in [(1, "L"), (-1, "R")]:
        u_eye = sgn * 0.285
        v_eye = -0.01
        parts.append(project_ellipsoid_patch(
            f"EyeRim_{lbl}", rx, ry, rz, cz, 0.175, 0.255, u_eye, v_eye, 0.004, mats["outline"]
        ))
        parts.append(project_ellipsoid_patch(
            f"EyeWhite_{lbl}", rx, ry, rz, cz, 0.152, 0.232, u_eye, v_eye, 0.008, mats["eye_white"]
        ))
        u_iris = u_eye - sgn * 0.042
        parts.append(project_ellipsoid_patch(
            f"EyeIris_{lbl}", rx, ry, rz, cz, 0.088, 0.158, u_iris, v_eye - 0.01, 0.012, mats["iris"]
        ))
        parts.append(project_ellipsoid_patch(
            f"EyePupil_{lbl}", rx, ry, rz, cz, 0.052, 0.095, u_iris, v_eye - 0.005, 0.015, mats["outline"]
        ))
        parts.append(project_ellipsoid_patch(
            f"EyeShine_{lbl}", rx, ry, rz, cz, 0.032, 0.045, u_iris - 0.025, v_eye + 0.068, 0.018, mats["eye_white"]
        ))
        parts.append(create_curved_brow(f"Brow_{lbl}", sgn, rx, ry, rz, cz, mats["hair_dark"]))

    # Cheerful wide open smile mouth
    parts.append(project_ellipsoid_patch(
        "MouthBg", rx, ry, rz, cz, 0.175, 0.125, 0.0, -0.36, 0.006, mats["mouth_dark"]
    ))
    parts.append(project_ellipsoid_patch(
        "MouthTongue", rx, ry, rz, cz, 0.132, 0.078, 0.0, -0.40, 0.010, mats["tongue"]
    ))

    # --- Sculpted 360-degree Layered Clay Hair (front bangs, crown spikes, dense back clusters!) ---
    bm_cap = bmesh.new()
    bmesh.ops.create_uvsphere(bm_cap, u_segments=26, v_segments=18, radius=1.0)
    for v in bm_cap.verts:
        x, y, z = v.co.x, v.co.y, v.co.z
        if y < -0.14 and z < 0.24:
            v.co = Vector((x * rx * 0.92, -0.14 * ry, cz + 0.24 * rz))
        else:
            v.co = Vector((x * (rx + 0.032), y * (ry + 0.038) + 0.02, cz + z * (rz + 0.035) + 0.04))
    mesh_cap = bpy.data.meshes.new("HairCap")
    bm_cap.to_mesh(mesh_cap)
    bm_cap.free()
    cap_obj = bpy.data.objects.new("HairCap", mesh_cap)
    bpy.context.collection.objects.link(cap_obj)
    set_smooth(cap_obj)
    assign_material(cap_obj, mats["hair"])
    parts.append(cap_obj)

    # (az0, el0, az1, el1, width, thick, base_lift, mid_lift, tip_lift)
    tuft_specs = [
        # Forehead dynamic bangs sweeping cleanly over brow
        (8,   74,  -12, 20, 0.125, 0.072, 0.02, 0.085, 0.065),
        (-10, 72,  -36, 18, 0.118, 0.068, 0.02, 0.082, 0.062),
        (24,  70,   14, 18, 0.115, 0.066, 0.02, 0.080, 0.060),
        (-32, 66,  -58, 12, 0.115, 0.065, 0.02, 0.078, 0.065),
        (42,  66,   54, 12, 0.115, 0.065, 0.02, 0.078, 0.065),
        # Side spikes framing cheeks & ears
        (68,  60,   88,  2, 0.118, 0.068, 0.02, 0.085, 0.085),
        (-68, 60,  -88,  2, 0.118, 0.068, 0.02, 0.085, 0.085),
        (84,  48,  106, -8, 0.112, 0.065, 0.02, 0.080, 0.082),
        (-84, 48, -106, -8, 0.112, 0.065, 0.02, 0.080, 0.082),
        # Crown dynamic spiky top layer + signature sleek cowlick!
        (-15, 84,   58, 56, 0.145, 0.085, 0.03, 0.105, 0.135),
        (15,  84,  -58, 58, 0.148, 0.086, 0.03, 0.110, 0.145),
        (0,   88,  -82, 66, 0.132, 0.078, 0.04, 0.115, 0.155),
        (20,  82,   96, 46, 0.135, 0.082, 0.03, 0.100, 0.130),
        (-22, 82,  -98, 44, 0.135, 0.082, 0.03, 0.100, 0.130),
        # Top curved ahoge/cowlick spike (sleek sweep, not straight up!)
        (12,  86,  -38, 78, 0.095, 0.062, 0.04, 0.125, 0.185),
        # Upper back layered clay leaves (unmistakable silhouette from back & game camera!)
        (180, 82,  180, 26, 0.150, 0.086, 0.03, 0.105, 0.115),
        (152, 80,  144, 22, 0.145, 0.084, 0.03, 0.102, 0.115),
        (-152, 80, -144, 22, 0.145, 0.084, 0.03, 0.102, 0.115),
        (122, 74,  118, 16, 0.138, 0.080, 0.03, 0.098, 0.110),
        (-122, 74, -118, 16, 0.138, 0.080, 0.03, 0.098, 0.110),
        # Lower back nape sculpted spikes
        (180, 44,  180, -24, 0.142, 0.080, 0.02, 0.092, 0.095),
        (152, 42,  156, -24, 0.135, 0.076, 0.02, 0.088, 0.090),
        (-152, 42, -156, -24, 0.135, 0.076, 0.02, 0.088, 0.090),
        (126, 38,  132, -20, 0.128, 0.072, 0.02, 0.084, 0.086),
        (-126, 38, -132, -20, 0.128, 0.072, 0.02, 0.084, 0.086),
    ]

    for idx, spec in enumerate(tuft_specs):
        az0, el0, az1, el1, w, th, bl, ml, tl = spec
        parts.append(create_surface_hair_tuft(
            f"PlayerHairTuft_{idx}", cz, rx, ry, rz,
            az0, el0, az1, el1,
            width=w, thickness=th, base_lift=bl, mid_lift=ml, tip_lift=tl,
            mat=mats["hair"],
        ))

    return join_objects(parts, "PlayerHead")


def build_player_torso(mats):
    """
    Sky-blue tapered jersey with crisp dark-navy upper chest & upper back yoke
    (z = 0.87..1.05) + dark-navy neck collar matching 01_player_turnaround.png!
    """
    parts = []

    # Lower sky-blue jersey body (z = 0.63..0.88)
    lower = create_tapered_cylinder(
        "TorsoLower", 0.255, 0.235, 0.26, loc=(0, 0, 0.755), segs=28, mat=mats["sky_blue"], cap_bevel=0.02
    )
    lower.scale = (1.04, 0.84, 1.0)
    bpy.context.view_layer.objects.active = lower
    lower.select_set(True)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    lower.select_set(False)
    parts.append(lower)

    # Upper dark-navy yoke (chest & upper back z = 0.87..1.03)
    upper = create_tapered_cylinder(
        "TorsoYoke", 0.238, 0.205, 0.17, loc=(0, 0, 0.95), segs=28, mat=mats["navy"], cap_bevel=0.028
    )
    upper.scale = (1.04, 0.84, 1.0)
    bpy.context.view_layer.objects.active = upper
    upper.select_set(True)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    upper.select_set(False)
    parts.append(upper)

    # Cute neck connecting torso to head
    neck = create_tapered_cylinder(
        "Neck", 0.095, 0.092, 0.09, loc=(0, 0, 1.05), segs=18, mat=mats["skin"]
    )
    parts.append(neck)

    return join_objects(parts, "PlayerTorso")


def build_player_hips(mats):
    """Sky-blue shorts pelvis waist band connecting legs smoothly."""
    waist = create_tapered_cylinder(
        "ShortsWaist", 0.245, 0.248, 0.14, loc=(0, 0, 0.59), segs=24, mat=mats["sky_blue"], cap_bevel=0.02
    )
    waist.scale = (1.04, 0.84, 1.0)
    bpy.context.view_layer.objects.active = waist
    waist.select_set(True)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    waist.select_set(False)
    return waist


def build_player_arm(side, mats):
    """
    Returns (upper_arm_obj, forearm_hand_obj) for left (side=+1) or right (side=-1).
    Sky-blue short sleeve with crisp dark-navy cuff band + chubby skin forearm + spherical hand!
    """
    # Sleeve angled ~40 deg downward outward
    ang_y = -side * math.radians(52)
    sleeve_loc = (side * 0.30, 0, 0.90)
    sleeve = create_tapered_cylinder(
        f"Sleeve_{side}", 0.088, 0.098, 0.16,
        loc=sleeve_loc, rot=(0, ang_y, 0), segs=18, mat=mats["sky_blue"], cap_bevel=0.012
    )
    # Dark-navy cuff band at sleeve end
    cuff_loc = (side * 0.365, 0, 0.845)
    cuff = create_tapered_cylinder(
        f"Cuff_{side}", 0.093, 0.093, 0.042,
        loc=cuff_loc, rot=(0, ang_y, 0), segs=18, mat=mats["navy"], cap_bevel=0.008
    )
    # Rounded shoulder cap seamlessly joining yoke
    shoulder = create_sphere(
        f"Shoulder_{side}", 0.096, loc=(side * 0.24, 0, 0.95), mat=mats["sky_blue"]
    )
    upper_obj = join_objects([shoulder, sleeve, cuff], f"PlayerUpperArm_{side}")

    # Forearm + big cute spherical mitten hand
    forearm = create_capsule(
        f"Forearm_{side}", 0.068, 0.14,
        loc=(side * 0.44, 0, 0.77), rot=(0, ang_y, 0), segs=16, mat=mats["skin"]
    )
    hand = create_sphere(
        f"Hand_{side}", 0.105, loc=(side * 0.525, 0, 0.695), mat=mats["skin"]
    )
    lower_obj = join_objects([forearm, hand], f"PlayerForearm_{side}")
    return upper_obj, lower_obj


def build_player_leg(side, mats):
    """
    Returns (thigh_shorts_obj, shin_sock_obj, foot_cleat_obj).
    Sky-blue flared shorts leg + dark-navy outer side stripe + skin knee + white sock + chunky striped cleat!
    """
    x = side * 0.145
    shorts_leg = create_tapered_cylinder(
        f"ShortsLeg_{side}", 0.128, 0.118, 0.21,
        loc=(x, 0, 0.48), segs=20, mat=mats["sky_blue"], cap_bevel=0.015
    )
    # Dark-navy side stripe on outer shorts seam
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(x + side * 0.118, 0, 0.49))
    stripe = bpy.context.active_object
    stripe.name = f"ShortsStripe_{side}"
    stripe.scale = (0.026, 0.052, 0.20)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    assign_material(stripe, mats["navy"])

    knee = create_tapered_cylinder(
        f"KneeSkin_{side}", 0.086, 0.092, 0.11,
        loc=(x, 0, 0.365), segs=18, mat=mats["skin"]
    )
    thigh_obj = join_objects([shorts_leg, stripe, knee], f"PlayerThigh_{side}")

    # Crisp white crew sock
    sock = create_tapered_cylinder(
        f"Sock_{side}", 0.092, 0.098, 0.16,
        loc=(x, 0, 0.255), segs=18, mat=mats["white"], cap_bevel=0.012
    )

    # Chunky dark charcoal cleat with twin white side stripes & studs touching z = 0
    foot_obj = create_chunky_cleat(
        f"PlayerFoot_{side}", side,
        boot_mat=mats["boot"], stripe_mat=mats["white"], sole_mat=mats["boot_sole"],
        loc=(x, 0, 0.0)
    )
    return thigh_obj, sock, foot_obj


def build_player_animations(arm_obj):
    # 1. Idle (loop 40f): relaxed athletic breath & slightly wide stance
    def anim_idle(_pb, set_rot, set_loc):
        for f, z_off, pitch, arm_z in [(1, 0.0, 2, -6), (20, -0.025, 5, -2), (40, 0.0, 2, -6)]:
            set_loc("Hips", (0, z_off, 0), f)
            set_rot("Spine", (pitch, 0, 0), f)
            set_rot("Head", (-pitch * 0.5, 0, 0), f)
            set_rot("UpperArm.L", (4, 0, arm_z), f)
            set_rot("UpperArm.R", (4, 0, -arm_z), f)
            set_rot("Thigh.L", (-4, 0, -6), f)
            set_rot("Thigh.R", (-4, 0, 6), f)
            set_rot("Shin.L", (8, 0, 0), f)
            set_rot("Shin.R", (8, 0, 0), f)

    add_nla_action(arm_obj, "Idle", 40, anim_idle)

    # 2. Run (loop 20f): energetic alternating left/right stride matching 02_player_motion.png!
    def anim_run(_pb, set_rot, set_loc):
        keys = [
            # (f, hip_y, spine_x, thigh_L, shin_L, thigh_R, shin_R, arm_L_x, arm_R_x)
            (1,  -0.02, 16, -54, 24,  48, 62, -46,  46),
            (6,   0.08, 13, -10, 14, -28, 72,   0,   0),
            (11, -0.02, 16,  48, 62, -54, 24,  46, -46),
            (16,  0.08, 13, -28, 72, -10, 14,   0,   0),
            (20, -0.02, 16, -54, 24,  48, 62, -46,  46),
        ]
        for f, hy, sx, tl, sl, tr, sr, alx, arx in keys:
            set_loc("Hips", (0, hy, 0), f)
            set_rot("Spine", (sx, 0, 0), f)
            set_rot("Head", (-sx * 0.55, 0, 0), f)
            set_rot("Thigh.L", (tl, 0, -3), f)
            set_rot("Shin.L", (sl, 0, 0), f)
            set_rot("Thigh.R", (tr, 0, 3), f)
            set_rot("Shin.R", (sr, 0, 0), f)
            set_rot("UpperArm.L", (alx, 0, -10), f)
            set_rot("UpperArm.R", (arx, 0, 10), f)
            set_rot("Forearm.L", (32, 0, 0), f)
            set_rot("Forearm.R", (32, 0, 0), f)

    add_nla_action(arm_obj, "Run", 20, anim_run)

    # 3. Kick (one-shot 22f): Plant left foot -> big right windup -> IMPACT at f9 -> high follow-through at f13 -> settle!
    def anim_kick(_pb, set_rot, set_loc):
        keys = [
            # (f, hip_y, spine_x, spine_y, thigh_L, shin_L, thigh_R, shin_R, arm_L_x, arm_L_z, arm_R_x, arm_R_z)
            (1,   0.00,  10,   0, -12, 16,  12, 20,   0,   0,   0,   0),
            (5,  -0.06,  18, -16, -16, 22,  74, 58,  34,  28, -42, -14),
            (9,  -0.02,   6,   6, -12, 14, -46, 16, -24,  38,  46, -16),
            (13,  0.04, -10,  16,  -8, 10, -84, 10, -40,  42,  62, -22),
            (22,  0.00,   2,   0,  -4,  8,  -4,  8,   0,  -4,   0,   4),
        ]
        for f, hy, sx, sy, tl, sl, tr, sr, alx, alz, arx, arz in keys:
            set_loc("Hips", (0, hy, 0), f)
            set_rot("Spine", (sx, sy, 0), f)
            set_rot("Head", (-sx * 0.45, -sy * 0.6, 0), f)
            set_rot("Thigh.L", (tl, 0, -8), f)
            set_rot("Shin.L", (sl, 0, 0), f)
            set_rot("Thigh.R", (tr, 0, 6), f)
            set_rot("Shin.R", (sr, 0, 0), f)
            set_rot("UpperArm.L", (alx, 0, alz), f)
            set_rot("UpperArm.R", (arx, 0, arz), f)
            set_rot("Forearm.L", (24, 0, 0), f)
            set_rot("Forearm.R", (28, 0, 0), f)

    add_nla_action(arm_obj, "Kick", 22, anim_kick)

    # 4. Celebrate (loop 26f): Joyful jump with BOTH arms flung high in a big V-shape & knees tucked!
    def anim_celebrate(_pb, set_rot, set_loc):
        keys = [
            (1,  -0.06,  8, -18, 28, -18, 28,  10, -10),
            (12,  0.34, -8, -44, 72, -44, 72,  86, -86),
            (16,  0.31, -6, -40, 66, -40, 66,  82, -82),
            (26, -0.06,  8, -18, 28, -18, 28,  10, -10),
        ]
        for f, hy, sx, tl, sl, tr, sr, arm_l_z, arm_r_z in keys:
            set_loc("Hips", (0, hy, 0), f)
            set_rot("Spine", (sx, 0, 0), f)
            set_rot("Head", (-6, 0, 0), f)
            set_rot("Thigh.L", (tl, 0, -10), f)
            set_rot("Shin.L", (sl, 0, 0), f)
            set_rot("Thigh.R", (tr, 0, 10), f)
            set_rot("Shin.R", (sr, 0, 0), f)
            set_rot("UpperArm.L", (10, 0, arm_l_z), f)
            set_rot("UpperArm.R", (10, 0, arm_r_z), f)
            set_rot("Forearm.L", (14, 0, 10), f)
            set_rot("Forearm.R", (14, 0, -10), f)

    add_nla_action(arm_obj, "Celebrate", 26, anim_celebrate)


def build_player():
    clear_scene()

    mats = {
        "skin": make_material("Player_Skin", "#f8c69b", roughness=0.58, specular=0.28),
        "hair": make_material("Player_Hair", "#5a3620", roughness=0.62, specular=0.25),
        "hair_dark": make_material("Player_HairDark", "#3a2112", roughness=0.65, specular=0.2),
        "sky_blue": make_material("Player_SkyBlue", "#58aaf8", roughness=0.52, specular=0.3),
        "navy": make_material("Player_Navy", "#1b2e5b", roughness=0.55, specular=0.28),
        "white": make_material("Player_White", "#f5f7fa", roughness=0.5, specular=0.3),
        "boot": make_material("Player_Boot", "#363c4b", roughness=0.45, specular=0.38),
        "boot_sole": make_material("Player_BootSole", "#222630", roughness=0.6, specular=0.25),
        "eye_white": make_material("Player_EyeWhite", "#ffffff", roughness=0.22, specular=0.6),
        "iris": make_material("Player_Iris", "#6d3b1b", roughness=0.25, specular=0.55),
        "outline": make_material("Player_Outline", "#1d1410", roughness=0.45, specular=0.2),
        "mouth_dark": make_material("Player_Mouth", "#8c2b35", roughness=0.55, specular=0.2),
        "tongue": make_material("Player_Tongue", "#f07c86", roughness=0.5, specular=0.25),
    }

    arm = create_chibi_armature(
        "PlayerArmature",
        hip_z=0.56, spine_top_z=1.04, head_top_z=1.78,
        shoulder_x=0.25, arm_len=0.30, hip_x=0.145, knee_z=0.33, foot_z=0.15
    )

    head = build_player_head(mats)
    torso = build_player_torso(mats)
    hips = build_player_hips(mats)
    uarm_l, farm_l = build_player_arm(1, mats)
    uarm_r, farm_r = build_player_arm(-1, mats)
    thigh_l, shin_l, foot_l = build_player_leg(1, mats)
    thigh_r, shin_r, foot_r = build_player_leg(-1, mats)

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
        "PlayerMesh",
    )

    build_player_animations(arm)

    blend_path = os.path.join(REPO_ROOT, "blender", "scenes", "player.blend")
    glb_path = os.path.join(REPO_ROOT, "public", "models", "player.glb")
    save_and_export(blend_path, glb_path, export_animations=True)

    preview_png = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/f15f22ee-6d1a-4427-bac3-5260979c01fa/scratch/blender_previews/player_preview.png"
    render_turntable_preview(preview_png, cam_dist=4.1, target_z=0.92, angles_deg=(0, 90, 180, -35))


if __name__ == "__main__":
    build_player()
