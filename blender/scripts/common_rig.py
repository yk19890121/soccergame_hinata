"""
Shared Blender 4.0+ bpy utilities for building clean, matte clay/vinyl chibi
soccer characters with proper +Z-forward glTF 2.0 export, rigged Armature skinning,
and multiple named NLA AnimationClips.
"""

import math
import os
import bpy
import bmesh
from mathutils import Vector, Euler, Matrix


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = 30
    scene.unit_settings.system = 'METRIC'
    scene.unit_settings.scale_length = 1.0


def srgb_to_linear(c):
    if c <= 0.04045:
        return c / 12.92
    return ((c + 0.055) / 1.055) ** 2.4


def hex_to_rgba(hex_str, alpha=1.0):
    h = hex_str.lstrip('#')
    r = srgb_to_linear(int(h[0:2], 16) / 255.0)
    g = srgb_to_linear(int(h[2:4], 16) / 255.0)
    b = srgb_to_linear(int(h[4:6], 16) / 255.0)
    return (r, g, b, alpha)


def make_material(name, hex_color, roughness=0.55, metallic=0.0, specular=0.35, emission_hex=None, emission_strength=0.0, alpha=1.0):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = hex_to_rgba(hex_color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = specular
    if emission_hex and emission_strength > 0:
        if "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = hex_to_rgba(emission_hex, 1.0)
        if "Emission Strength" in bsdf.inputs:
            bsdf.inputs["Emission Strength"].default_value = emission_strength
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.blend_method = 'BLEND'
    return mat


def make_image_material(name, image_path, roughness=0.6, alpha_blend=False):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Roughness"].default_value = roughness
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.25
    tex_node = nt.nodes.new("ShaderNodeTexImage")
    img = bpy.data.images.load(image_path, check_existing=True)
    img.pack()
    tex_node.image = img
    nt.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])
    if alpha_blend:
        nt.links.new(tex_node.outputs["Alpha"], bsdf.inputs["Alpha"])
        mat.blend_method = 'BLEND'
    return mat


def set_smooth(obj):
    if obj.type != 'MESH':
        return
    mesh = obj.data
    mesh.polygons.foreach_set('use_smooth', [True] * len(mesh.polygons))
    mesh.update()


def add_subsurf(obj, levels=2):
    mod = obj.modifiers.new(name="Subsurf", type='SUBSURF')
    mod.levels = levels
    mod.render_levels = levels
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)
    set_smooth(obj)


def assign_material(obj, mat):
    if len(obj.data.materials) == 0:
        obj.data.materials.append(mat)
    else:
        obj.data.materials[0] = mat


def create_sphere(name, radius, loc=(0, 0, 0), scale=(1, 1, 1), rot=(0, 0, 0), segs=24, rings=16, mat=None):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=radius, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    obj.rotation_euler = rot
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    set_smooth(obj)
    if mat:
        assign_material(obj, mat)
    return obj


def create_capsule(name, radius, depth, loc=(0, 0, 0), rot=(0, 0, 0), segs=18, mat=None):
    """Creates a smooth vertical capsule centered at loc with total height = depth + 2*radius."""
    bm = bmesh.new()
    # Build via UV sphere stretched along Z
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=14, radius=radius)
    half_d = depth * 0.5
    for v in bm.verts:
        if v.co.z > 0.0001:
            v.co.z += half_d
        elif v.co.z < -0.0001:
            v.co.z -= half_d
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = loc
    obj.rotation_euler = rot
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    obj.select_set(False)
    set_smooth(obj)
    if mat:
        assign_material(obj, mat)
    return obj


def create_tapered_cylinder(name, r_bottom, r_top, height, loc=(0, 0, 0), rot=(0, 0, 0), segs=24, mat=None, cap_bevel=0.0):
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segs,
        radius1=r_bottom,
        radius2=r_top,
        depth=height,
    )
    if cap_bevel > 0:
        edges = [e for e in bm.edges if abs(abs(e.verts[0].co.z) - height * 0.5) < 1e-4 and abs(abs(e.verts[1].co.z) - height * 0.5) < 1e-4]
        if edges:
            bmesh.ops.bevel(bm, geom=edges, offset=cap_bevel, segments=3, affect='EDGES', clamp_overlap=True)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = loc
    obj.rotation_euler = rot
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    obj.select_set(False)
    set_smooth(obj)
    if mat:
        assign_material(obj, mat)
    return obj


def create_hair_strand(name, length, width, thickness, bend_x=0.0, bend_z=0.18, loc=(0, 0, 0), rot=(0, 0, 0), mat=None):
    """
    Creates a smooth sculpted clay hair tuft (curved teardrop leaf) matching the
    plush spiky chibi hair in the turnaround references.
    Local +Y is along strand length from root (0) to tip (length).
    """
    bm = bmesh.new()
    rings = 7
    segs = 10
    ring_verts = []

    for i in range(rings + 1):
        t = i / rings
        # Smooth teardrop profile: fat near 0.28, tapers sharply to rounded tip at 1.0
        profile = math.sin(t * math.pi) ** 0.72 if i < rings else 0.04
        if i == 0:
            profile = 0.45
        w = width * profile
        th = thickness * profile
        y = t * length
        # Gentle organic arch & side curl
        z_curve = math.sin(t * math.pi * 0.85) * bend_z - (t ** 2) * bend_z * 0.55
        x_curve = (t ** 1.6) * bend_x

        verts = []
        for s in range(segs):
            ang = (s / segs) * math.pi * 2.0
            vx = x_curve + math.cos(ang) * w
            vz = z_curve + math.sin(ang) * th
            verts.append(bm.verts.new((vx, y, vz)))
        ring_verts.append(verts)

    for i in range(rings):
        r0 = ring_verts[i]
        r1 = ring_verts[i + 1]
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))

    # Cap root & tip
    bm.faces.new(list(reversed(ring_verts[0])))
    bm.faces.new(ring_verts[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = loc
    obj.rotation_euler = rot
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    obj.select_set(False)
    set_smooth(obj)
    if mat:
        assign_material(obj, mat)
    return obj


def create_surface_hair_tuft(
    name,
    cz,
    rx,
    ry,
    rz,
    az0_deg,
    el0_deg,
    az1_deg,
    el1_deg,
    width=0.11,
    thickness=0.068,
    base_lift=0.015,
    mid_lift=0.072,
    tip_lift=0.088,
    mat=None,
):
    """
    Creates a lush sculpted clay hair tuft sweeping cleanly across the head ellipsoid
    from (az0, el0) to pointed tip (az1, el1).
    az = 0 is front (-Y), +90 is left (+X), -90 is right (-X), 180 is back (+Y).
    el = 0 is equator (cz), +90 is crown top (+Z), -30 is nape/cheek.
    """
    bm = bmesh.new()
    steps = 8
    segs = 10

    def sph_pt(az_d, el_d, lift):
        az = math.radians(az_d)
        el = math.radians(el_d)
        ce = math.cos(el)
        se = math.sin(el)
        nx = math.sin(az) * ce
        ny = -math.cos(az) * ce
        nz = se
        p = Vector((nx * rx, ny * ry, cz + nz * rz))
        normal = Vector((nx / rx, ny / ry, nz / rz)).normalized()
        return p + normal * lift, normal

    d_az = ((az1_deg - az0_deg + 180.0) % 360.0) - 180.0
    centers = []
    normals = []
    for i in range(steps + 1):
        t = i / steps
        az = az0_deg + d_az * t
        el = el0_deg + (el1_deg - el0_deg) * t
        lift = base_lift * (1 - t) ** 2 + mid_lift * 2 * t * (1 - t) + tip_lift * (t ** 2)
        pt, nrm = sph_pt(az, el, lift)
        centers.append(pt)
        normals.append(nrm)

    rings = []
    for i in range(steps + 1):
        t = i / steps
        if i == steps:
            prof = 0.035
        elif i == 0:
            prof = 0.52
        else:
            prof = math.sin(t * math.pi) ** 0.62
        w = width * prof
        th = thickness * prof

        if i == 0:
            tang = (centers[1] - centers[0]).normalized()
        elif i == steps:
            tang = (centers[-1] - centers[-2]).normalized()
        else:
            tang = (centers[i + 1] - centers[i - 1]).normalized()

        nrm = normals[i]
        binorm = tang.cross(nrm)
        if binorm.length < 1e-5:
            binorm = Vector((1, 0, 0))
        else:
            binorm.normalize()
        nrm = binorm.cross(tang).normalized()

        ring = []
        for s in range(segs):
            a = (s / segs) * math.pi * 2.0
            off = binorm * (math.cos(a) * w) + nrm * (math.sin(a) * th)
            ring.append(bm.verts.new(centers[i] + off))
        rings.append(ring)

    for i in range(steps):
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((rings[i][s], rings[i][sn], rings[i + 1][sn], rings[i + 1][s]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    set_smooth(obj)
    if mat:
        assign_material(obj, mat)
    return obj


def create_chunky_cleat(name, side, boot_mat, stripe_mat=None, sole_mat=None, loc=(0, 0, 0)):
    """
    Builds a chunky toy soccer boot facing Blender -Y (glTF +Z) with rounded toe cap,
    optional twin diagonal side stripes, heel counter, and molded round studs on the sole!
    """
    parts = []
    # Main rounded boot upper
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=14, radius=1.0)
    for v in bm.verts:
        # Flatten bottom cleanly at z = 0.025 (above studs)
        x = v.co.x * 0.145
        y = v.co.y * 0.215 - 0.035  # push toe forward along -Y
        z = v.co.z * 0.115 + 0.115
        if z < 0.032:
            z = 0.032
        # Slightly bulbous cute front toe
        if y < -0.05:
            x *= 1.08
        v.co = Vector((x, y, z))
    mesh = bpy.data.meshes.new(f"{name}_upper")
    bm.to_mesh(mesh)
    bm.free()
    upper = bpy.data.objects.new(f"{name}_upper", mesh)
    bpy.context.collection.objects.link(upper)
    upper.location = loc
    set_smooth(upper)
    assign_material(upper, boot_mat)
    parts.append(upper)

    # Thick sole rim
    sole_m = sole_mat or boot_mat
    sole = create_tapered_cylinder(
        f"{name}_sole", 0.145, 0.148, 0.036,
        loc=(loc[0], loc[1] - 0.035, loc[2] + 0.032), segs=20, mat=sole_m, cap_bevel=0.008
    )
    sole.scale = (1.0, 1.44, 1.0)
    bpy.context.view_layer.objects.active = sole
    sole.select_set(True)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    sole.select_set(False)
    parts.append(sole)

    # Molded cleat studs underneath (6 studs touching z = 0)
    stud_offsets = [
        (-0.07, -0.15), (0.07, -0.15),
        (-0.085, -0.03), (0.085, -0.03),
        (-0.065, 0.09), (0.065, 0.09),
    ]
    for idx, (sx, sy) in enumerate(stud_offsets):
        stud = create_tapered_cylinder(
            f"{name}_stud_{idx}", 0.018, 0.024, 0.024,
            loc=(loc[0] + sx, loc[1] + sy, loc[2] + 0.012), segs=8, mat=sole_m
        )
        parts.append(stud)

    # Twin diagonal side stripes (for blue player's dark cleats)
    if stripe_mat is not None:
        for s_idx, y_off in enumerate([-0.035, 0.03]):
            bpy.ops.mesh.primitive_cube_add(size=1.0, location=(loc[0] + side * 0.132, loc[1] + y_off, loc[2] + 0.105))
            st = bpy.context.active_object
            st.name = f"{name}_stripe_{s_idx}"
            st.scale = (0.032, 0.028, 0.105)
            st.rotation_euler = (math.radians(-24), 0, 0)
            bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
            assign_material(st, stripe_mat)
            parts.append(st)

    return join_objects(parts, name)


def join_objects(objs, new_name):
    if not objs:
        return None
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    res = bpy.context.active_object
    res.name = new_name
    set_smooth(res)
    return res


def bind_parts_to_armature(arm_obj, part_bone_pairs, merged_name):
    """
    Assigns each mesh part 100% weight to its logical bone, joins all parts into a single
    clean Skinned Mesh, parents to the Armature, and adds the Armature modifier.
    Rigid chibi limb parenting keeps toy shapes crisp with zero ugly collapsing creases!
    """
    meshes = []
    for obj, bone_name in part_bone_pairs:
        if obj is None:
            continue
        vg = obj.vertex_groups.new(name=bone_name)
        all_indices = [v.index for v in obj.data.vertices]
        vg.add(all_indices, 1.0, 'REPLACE')
        meshes.append(obj)

    merged = join_objects(meshes, merged_name)
    merged.parent = arm_obj
    mod = merged.modifiers.new(name="Armature", type='ARMATURE')
    mod.object = arm_obj
    return merged


def create_chibi_armature(name, hip_z=0.58, spine_top_z=1.02, head_top_z=1.78, shoulder_x=0.28, arm_len=0.38, hip_x=0.145, knee_z=0.33, foot_z=0.14):
    """
    Creates a clean symmetric chibi character Armature facing Blender -Y (glTF +Z).
    """
    arm_data = bpy.data.armatures.new(name)
    arm_obj = bpy.data.objects.new(name, arm_data)
    bpy.context.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode='EDIT')

    eb = arm_data.edit_bones

    def add_bone(bname, head, tail, parent=None, roll=0.0):
        b = eb.new(bname)
        b.head = Vector(head)
        b.tail = Vector(tail)
        b.roll = roll
        if parent:
            b.parent = parent
        return b

    root = add_bone("Root", (0, 0, 0), (0, 0, 0.25))
    hips = add_bone("Hips", (0, 0, hip_z), (0, 0, hip_z + 0.16), root)
    spine = add_bone("Spine", (0, 0, hip_z + 0.16), (0, 0, spine_top_z), hips)
    add_bone("Head", (0, 0, spine_top_z), (0, 0, head_top_z), spine)

    # Arms (pointing cleanly outward & slightly downward like turnaround pose)
    for side, sgn in [("L", 1), ("R", -1)]:
        sh = (sgn * shoulder_x, 0, spine_top_z - 0.08)
        el = (sgn * (shoulder_x + arm_len * 0.5), 0, spine_top_z - 0.22)
        ha = (sgn * (shoulder_x + arm_len), 0, spine_top_z - 0.36)
        ua = add_bone(f"UpperArm.{side}", sh, el, spine)
        ua.align_roll(Vector((0, -1, 0)))
        fa = add_bone(f"Forearm.{side}", el, ha, ua)
        fa.align_roll(Vector((0, -1, 0)))

    # Legs
    for side, sgn in [("L", 1), ("R", -1)]:
        hp = (sgn * hip_x, 0, hip_z)
        kn = (sgn * hip_x, 0, knee_z)
        ft = (sgn * hip_x, 0, foot_z)
        toe = (sgn * hip_x, -0.22, 0.06)
        th = add_bone(f"Thigh.{side}", hp, kn, hips)
        sh_b = add_bone(f"Shin.{side}", kn, ft, th)
        add_bone(f"Foot.{side}", ft, toe, sh_b)

    bpy.ops.object.mode_set(mode='OBJECT')

    # Use XYZ Euler rotation on all pose bones for clean, predictable animation curves
    bpy.ops.object.mode_set(mode='POSE')
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = 'XYZ'
    bpy.ops.object.mode_set(mode='OBJECT')

    return arm_obj


def add_nla_action(arm_obj, action_name, frame_end, keyframe_fn):
    """
    Creates an Action on arm_obj, populates keyframes via keyframe_fn(pose_bones, set_rot, set_loc),
    and pushes it cleanly onto an NLA track so glTF 2.0 exports all named AnimationClips.
    """
    action = bpy.data.actions.new(name=action_name)
    if not arm_obj.animation_data:
        arm_obj.animation_data_create()
    arm_obj.animation_data.action = action

    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode='POSE')

    # Reset all pose transforms first
    for pb in arm_obj.pose.bones:
        pb.location = (0, 0, 0)
        pb.rotation_euler = (0, 0, 0)
        pb.scale = (1, 1, 1)

    def set_rot(bone_name, deg_xyz, frame):
        pb = arm_obj.pose.bones[bone_name]
        pb.rotation_euler = Euler((math.radians(deg_xyz[0]), math.radians(deg_xyz[1]), math.radians(deg_xyz[2])), 'XYZ')
        pb.keyframe_insert(data_path="rotation_euler", frame=frame)

    def set_loc(bone_name, loc_xyz, frame):
        pb = arm_obj.pose.bones[bone_name]
        pb.location = Vector(loc_xyz)
        pb.keyframe_insert(data_path="location", frame=frame)

    keyframe_fn(arm_obj.pose.bones, set_rot, set_loc)

    # Smooth bezier interpolation
    for fc in action.fcurves:
        for kp in fc.keyframe_points:
            kp.interpolation = 'BEZIER'
            kp.handle_left_type = 'AUTO_CLAMPED'
            kp.handle_right_type = 'AUTO_CLAMPED'

    bpy.ops.object.mode_set(mode='OBJECT')

    # Push to dedicated NLA track (named identically to clip!)
    track = arm_obj.animation_data.nla_tracks.new()
    track.name = action_name
    strip = track.strips.new(action_name, 1, action)
    strip.frame_end = frame_end
    arm_obj.animation_data.action = None
    return action


def save_and_export(blend_path, glb_path, export_animations=True):
    os.makedirs(os.path.dirname(blend_path), exist_ok=True)
    os.makedirs(os.path.dirname(glb_path), exist_ok=True)

    bpy.ops.wm.save_as_mainfile(filepath=blend_path)

    bpy.ops.export_scene.gltf(
        filepath=glb_path,
        export_format='GLB',
        export_yup=True,
        export_apply=False,
        export_animations=export_animations,
        export_nla_strips=export_animations,
        export_def_bones=False,
        export_skins=export_animations,
        export_materials='EXPORT',
        export_texcoords=True,
        export_normals=True,
    )
    print(f"[EXPORTED] {blend_path} & {glb_path}")


def render_turntable_preview(output_png, cam_dist=4.0, target_z=0.95, angles_deg=(-25, 0, 90, 180)):
    """
    Renders a crisp multi-angle studio preview using Cycles CPU (fast 24 samples)
    so we can visually verify silhouettes & materials against the turnaround sheets!
    """
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 16
    scene.cycles.use_denoising = False
    scene.render.resolution_x = 512
    scene.render.resolution_y = 512
    scene.render.film_transparent = False

    # Soft studio world background
    world = bpy.data.worlds.new("PreviewWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (0.85, 0.85, 0.87, 1.0)
    bg.inputs["Strength"].default_value = 0.7

    # Key + Fill lights
    key_data = bpy.data.lights.new("KeyLight", type='SUN')
    key_data.energy = 2.6
    key_obj = bpy.data.objects.new("KeyLight", key_data)
    bpy.context.collection.objects.link(key_obj)
    key_obj.rotation_euler = (math.radians(52), math.radians(15), math.radians(-35))

    fill_data = bpy.data.lights.new("FillLight", type='AREA')
    fill_data.energy = 80
    fill_data.size = 4.0
    fill_obj = bpy.data.objects.new("FillLight", fill_data)
    bpy.context.collection.objects.link(fill_obj)
    fill_obj.location = (-3.0, -3.5, 2.5)

    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_data.lens = 55
    cam_obj = bpy.data.objects.new("PreviewCam", cam_data)
    bpy.context.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    from PIL import Image
    frames = []
    tmp_dir = "/tmp/blender_preview"
    os.makedirs(tmp_dir, exist_ok=True)

    for idx, deg in enumerate(angles_deg):
        # Front is Blender -Y, so deg=0 places camera at (0, -cam_dist, target_z)
        rad = math.radians(deg)
        cx = math.sin(rad) * cam_dist
        cy = -math.cos(rad) * cam_dist
        cam_obj.location = (cx, cy, target_z + 0.25)
        direction = Vector((0, 0, target_z)) - cam_obj.location
        cam_obj.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()

        frame_path = os.path.join(tmp_dir, f"angle_{idx}.png")
        scene.render.filepath = frame_path
        bpy.ops.render.render(write_still=True)
        frames.append(Image.open(frame_path).convert("RGB"))

    sheet = Image.new("RGB", (512 * len(frames), 512))
    for idx, im in enumerate(frames):
        sheet.paste(im, (idx * 512, 0))
    os.makedirs(os.path.dirname(output_png), exist_ok=True)
    sheet.save(output_png)

    # Clean up preview lights/camera so they don't pollute exported assets
    bpy.data.objects.remove(key_obj, do_unlink=True)
    bpy.data.objects.remove(fill_obj, do_unlink=True)
    bpy.data.objects.remove(cam_obj, do_unlink=True)
    print(f"[PREVIEW] Saved {output_png}")
