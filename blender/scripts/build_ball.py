"""
Builds the standalone 3D Soccer Ball (.blend & .glb) matching ball/01_ball_panel_reference.webp:
- Exact truncated icosahedron (12 black pentagons + 20 crisp off-white hexagons)
- Smoothly pillowed panels with subtle beveled seams & satin leather reflection
- Radius = 0.56m (matching GAME_CONSTANTS.BALL_RADIUS), origin at (0, 0, 0)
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

from common_rig import clear_scene, make_material, save_and_export, render_turntable_preview

REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
BALL_RADIUS = 0.56


def build_soccer_ball():
    clear_scene()

    mat_white = make_material("Ball_White", "#f4f5f7", roughness=0.34, specular=0.45)
    mat_black = make_material("Ball_Black", "#1c1f24", roughness=0.38, specular=0.42)
    mat_seam = make_material("Ball_Seam", "#2c2f36", roughness=0.65, specular=0.15)

    # 1. Generate exact truncated icosahedron using icosphere (subdiv=1) + vertex bevel 33.333%
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1.0)
    bmesh.ops.bevel(
        bm,
        geom=list(bm.verts),
        offset=33.333,
        offset_type='PERCENT',
        segments=1,
        affect='VERTICES',
        clamp_overlap=True,
    )
    bm.faces.ensure_lookup_table()

    # Tag original 12 pentagons (len==5 -> black) vs 20 hexagons (len==6 -> white)
    panel_faces = list(bm.faces)
    panel_data = []
    for f in panel_faces:
        is_pent = len(f.verts) == 5
        verts_co = [v.co.normalized() for v in f.verts]
        center = sum(verts_co, Vector()).normalized()
        panel_data.append((is_pent, verts_co, center))
    bm.free()

    # 2. Build individually pillowed beveled panels for crisp shallow seams just like reference!
    bm_out = bmesh.new()

    def sphere_pt(v, r):
        return v.normalized() * r

    for is_pent, verts_co, center in panel_data:
        mat_idx = 1 if is_pent else 0
        n = len(verts_co)

        # Rings from center outward: center -> mid (pillowed) -> bevel shoulder -> seam edge
        r_center = BALL_RADIUS * 1.012
        r_mid = BALL_RADIUS * 1.006
        r_shoulder = BALL_RADIUS * 0.996
        r_seam = BALL_RADIUS * 0.974

        v_c = bm_out.verts.new(sphere_pt(center, r_center))

        ring_mid = []
        ring_sh = []
        ring_seam = []

        for i in range(n):
            v0 = verts_co[i]
            v1 = verts_co[(i + 1) % n]
            # Split each polygon edge into 2 segments so curved spherical edges stay silky round!
            for sub in (0.0, 0.5):
                edge_dir = (v0 * (1.0 - sub) + v1 * sub).normalized()
                p_mid = (center * 0.48 + edge_dir * 0.52).normalized()
                p_sh = (center * 0.08 + edge_dir * 0.92).normalized()
                p_sm = (center * 0.02 + edge_dir * 0.98).normalized()

                ring_mid.append(bm_out.verts.new(sphere_pt(p_mid, r_mid)))
                ring_sh.append(bm_out.verts.new(sphere_pt(p_sh, r_shoulder)))
                ring_seam.append(bm_out.verts.new(sphere_pt(p_sm, r_seam)))

        m = len(ring_mid)
        for i in range(m):
            ni = (i + 1) % m
            f1 = bm_out.faces.new((v_c, ring_mid[i], ring_mid[ni]))
            f1.material_index = mat_idx
            f1.smooth = True

            f2 = bm_out.faces.new((ring_mid[i], ring_sh[i], ring_sh[ni], ring_mid[ni]))
            f2.material_index = mat_idx
            f2.smooth = True

            f3 = bm_out.faces.new((ring_sh[i], ring_seam[i], ring_seam[ni], ring_sh[ni]))
            f3.material_index = 2  # subtle dark seam groove
            f3.smooth = True

    bmesh.ops.recalc_face_normals(bm_out, faces=bm_out.faces)

    # Inner core sphere slightly inside seam radius so zero light leaks through seams
    bmesh.ops.create_uvsphere(bm_out, u_segments=20, v_segments=12, radius=BALL_RADIUS * 0.97)
    for f in bm_out.faces:
        if len(f.verts) == 4 and f.calc_center_median().length < BALL_RADIUS * 0.972:
            f.material_index = 2
            f.smooth = True

    mesh = bpy.data.meshes.new("SoccerBallMesh")
    bm_out.to_mesh(mesh)
    bm_out.free()

    ball_obj = bpy.data.objects.new("SoccerBall", mesh)
    bpy.context.collection.objects.link(ball_obj)
    ball_obj.data.materials.append(mat_white)
    ball_obj.data.materials.append(mat_black)
    ball_obj.data.materials.append(mat_seam)

    blend_path = os.path.join(REPO_ROOT, "blender", "scenes", "ball.blend")
    glb_path = os.path.join(REPO_ROOT, "public", "models", "ball.glb")
    save_and_export(blend_path, glb_path, export_animations=False)

    preview_png = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/f15f22ee-6d1a-4427-bac3-5260979c01fa/scratch/blender_previews/ball_preview.png"
    render_turntable_preview(preview_png, cam_dist=2.3, target_z=0.0, angles_deg=(0, 60))


if __name__ == "__main__":
    build_soccer_ball()
