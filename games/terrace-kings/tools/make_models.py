# Terrace Kings: builds the low-poly models in Blender and exports models/models.glb
# Run:  blender -b --factory-startup --python tools/make_models.py -- models/models.glb
#
# Blender is Z-up and the player faces -Y. The glTF exporter turns that into Y-up, facing +Z.
# Parts are separate objects under named pivots (Hips, Torso, Head, ArmL/R, LegL/R, ShinL/R)
# so the game can animate them, and materials are named (shirt, sleeve, shorts, sock, skin,
# boot, hair, beard, eye, number) so the game can recolour every player and kit.
import bpy, bmesh, sys, math
from mathutils import Vector

out = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else '/tmp/models.glb'

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

MATS = {}
def mat(name, rgb, emit=0.0):
    if name in MATS: return MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*rgb, 1)
    b.inputs['Roughness'].default_value = 0.85
    if emit:
        b.inputs['Emission Color'].default_value = (*rgb, 1)
        b.inputs['Emission Strength'].default_value = emit
    MATS[name] = m
    return m

def empty(name, loc, parent=None):
    o = bpy.data.objects.new(name, None)
    scene.collection.objects.link(o)
    o.location = loc
    if parent: o.parent = parent
    return o

def mesh_from(name, verts, faces, material, parent=None, loc=(0, 0, 0)):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.update()
    o = bpy.data.objects.new(name, me)
    scene.collection.objects.link(o)
    o.data.materials.append(material)
    o.location = loc
    if parent: o.parent = parent
    return o

def box(name, size, material, parent=None, loc=(0, 0, 0), taper=(1, 1), bevel=0.0):
    """Box centred on loc. taper scales the top face (x, y)."""
    sx, sy, sz = (s / 2 for s in size)
    tx, ty = taper
    v = [(-sx, -sy, -sz), (sx, -sy, -sz), (sx, sy, -sz), (-sx, sy, -sz),
         (-sx * tx, -sy * ty, sz), (sx * tx, -sy * ty, sz), (sx * tx, sy * ty, sz), (-sx * tx, sy * ty, sz)]
    f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    o = mesh_from(name, v, f, material, parent, loc)
    if bevel:
        bm = bmesh.new(); bm.from_mesh(o.data)
        bmesh.ops.bevel(bm, geom=bm.edges[:] + bm.verts[:], offset=bevel, segments=1, affect='EDGES')
        bm.to_mesh(o.data); bm.free()
    return o

def cyl(name, r, depth, material, parent=None, loc=(0, 0, 0), sides=8, rot=(0, 0, 0), r2=None):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=sides, radius1=r, radius2=r if r2 is None else r2, depth=depth)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); scene.collection.objects.link(o)
    o.data.materials.append(material); o.location = loc; o.rotation_euler = rot
    if parent: o.parent = parent
    return o

def ico(name, r, material, parent=None, loc=(0, 0, 0), sub=1, scale=(1, 1, 1)):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); scene.collection.objects.link(o)
    o.data.materials.append(material); o.location = loc; o.scale = scale
    if parent: o.parent = parent
    return o

def planar_uv(o, axis='y'):
    """Front/back projection so a kit texture spans the torso: u across x, v up z."""
    me = o.data
    xs = [v.co.x for v in me.vertices]; zs = [v.co.z for v in me.vertices]
    x0, x1, z0, z1 = min(xs), max(xs), min(zs), max(zs)
    uv = me.uv_layers.new(name='UVMap')
    for poly in me.polygons:
        for li in poly.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            u = (co.x - x0) / (x1 - x0)
            if poly.normal.y > 0.5: u = 1 - u  # back face reads the right way round
            uv.data[li].uv = (u, (co.z - z0) / (z1 - z0))

def unit_uv(o):
    me = o.data
    uv = me.uv_layers.new(name='UVMap')
    quad = [(0, 0), (1, 0), (1, 1), (0, 1)]
    for poly in me.polygons:
        for k, li in enumerate(poly.loop_indices):
            uv.data[li].uv = quad[k % 4]

# ---------------- materials ----------------
M = dict(
    shirt=mat('shirt', (0.8, 0.1, 0.1)), sleeve=mat('sleeve', (0.8, 0.1, 0.1)), shorts=mat('shorts', (1, 1, 1)),
    sock=mat('sock', (0.8, 0.1, 0.1)), skin=mat('skin', (0.85, 0.62, 0.45)), boot=mat('boot', (0.05, 0.05, 0.05)),
    hair=mat('hair', (0.1, 0.07, 0.05)), beard=mat('beard', (0.1, 0.07, 0.05)), eye=mat('eye', (0.05, 0.05, 0.06)),
    number=mat('number', (1, 1, 1)), glove=mat('glove', (0.95, 0.95, 0.95)),
    white=mat('white', (0.95, 0.95, 0.95)), dark=mat('ball_dark', (0.06, 0.06, 0.08)), ballw=mat('ball_white', (0.96, 0.96, 0.96)),
    steel=mat('steel', (0.45, 0.47, 0.5)), lamp=mat('lamp', (1, 0.97, 0.85), emit=6.0), flag=mat('flag', (1, 0.85, 0.1)),
)

# ---------------- player ----------------
P = empty('Player', (0, 0, 0))
hips = empty('Hips', (0, 0, 0.92), P)
box('ShortsMesh', (0.36, 0.22, 0.24), M['shorts'], hips, (0, 0, -0.06), taper=(1.0, 1.0), bevel=0.02)

torso = empty('Torso', (0, 0, 0.0), hips)
t = box('TorsoMesh', (0.36, 0.2, 0.5), M['shirt'], torso, (0, 0, 0.27), taper=(1.22, 1.12), bevel=0.025)
planar_uv(t)
num = mesh_from('NumberPlate', [(-0.12, 0, -0.11), (0.12, 0, -0.11), (0.12, 0, 0.11), (-0.12, 0, 0.11)], [(1, 0, 3, 2)],
                M['number'], torso, (0, 0.124, 0.32))
unit_uv(num)
cyl('Neck', 0.055, 0.1, M['skin'], torso, (0, 0, 0.55), sides=6)

head = empty('Head', (0, 0, 0.6), torso)
box('HeadMesh', (0.22, 0.24, 0.26), M['skin'], head, (0, 0, 0.13), taper=(0.92, 0.92), bevel=0.03)
box('EyeL', (0.04, 0.012, 0.03), M['eye'], head, (-0.05, -0.122, 0.16))
box('EyeR', (0.04, 0.012, 0.03), M['eye'], head, (0.05, -0.122, 0.16))
box('Nose', (0.035, 0.04, 0.06), M['skin'], head, (0, -0.13, 0.11), taper=(0.6, 0.4))
box('EarL', (0.025, 0.05, 0.07), M['skin'], head, (-0.115, 0, 0.13))
box('EarR', (0.025, 0.05, 0.07), M['skin'], head, (0.115, 0, 0.13))

# hair styles (the game shows one): 0 Bald, 1 Short, 2 Buzz, 3 Long, 4 Afro, 5 Mohawk, 6 Bun, 7 Curtains
h = empty('hair_1', (0, 0, 0), head)
box('h1a', (0.24, 0.26, 0.07), M['hair'], h, (0, 0.005, 0.27), taper=(0.85, 0.85), bevel=0.015)
box('h1b', (0.235, 0.05, 0.16), M['hair'], h, (0, 0.115, 0.2))
h = empty('hair_2', (0, 0, 0), head)
box('h2a', (0.232, 0.252, 0.03), M['hair'], h, (0, 0.002, 0.255), taper=(0.9, 0.9))
h = empty('hair_3', (0, 0, 0), head)
box('h3a', (0.245, 0.27, 0.07), M['hair'], h, (0, 0.005, 0.27), taper=(0.85, 0.85), bevel=0.015)
box('h3b', (0.25, 0.07, 0.34), M['hair'], h, (0, 0.11, 0.1), taper=(1, 1), bevel=0.01)
box('h3c', (0.03, 0.18, 0.2), M['hair'], h, (-0.12, 0.03, 0.15))
box('h3d', (0.03, 0.18, 0.2), M['hair'], h, (0.12, 0.03, 0.15))
h = empty('hair_4', (0, 0, 0), head)
ico('h4a', 0.17, M['hair'], h, (0, 0.02, 0.25), sub=1, scale=(1, 1.05, 0.85))
h = empty('hair_5', (0, 0, 0), head)
box('h5a', (0.05, 0.27, 0.12), M['hair'], h, (0, 0.0, 0.3), taper=(0.6, 0.9))
box('h5b', (0.226, 0.25, 0.02), M['hair'], h, (0, 0.002, 0.25))
h = empty('hair_6', (0, 0, 0), head)
box('h6a', (0.24, 0.26, 0.06), M['hair'], h, (0, 0.005, 0.27), taper=(0.85, 0.85))
ico('h6b', 0.06, M['hair'], h, (0, 0.12, 0.29), sub=1)
box('h6c', (0.235, 0.05, 0.14), M['hair'], h, (0, 0.115, 0.2))
h = empty('hair_7', (0, 0, 0), head)
box('h7a', (0.245, 0.265, 0.08), M['hair'], h, (0, 0.01, 0.275), taper=(0.85, 0.85), bevel=0.015)
box('h7b', (0.09, 0.03, 0.08), M['hair'], h, (-0.06, -0.125, 0.24), taper=(0.6, 1))
box('h7c', (0.09, 0.03, 0.08), M['hair'], h, (0.06, -0.125, 0.24), taper=(0.6, 1))
box('h7d', (0.24, 0.06, 0.18), M['hair'], h, (0, 0.11, 0.19))

# beards: 1 Stubble, 2 Full, 3 Goatee
b = empty('beard_1', (0, 0, 0), head)
box('b1a', (0.2, 0.02, 0.08), M['beard'], b, (0, -0.122, 0.05))
b = empty('beard_2', (0, 0, 0), head)
box('b2a', (0.23, 0.1, 0.12), M['beard'], b, (0, -0.09, 0.04), taper=(0.9, 1), bevel=0.015)
box('b2b', (0.05, 0.02, 0.025), M['beard'], b, (0, -0.135, 0.085))
b = empty('beard_3', (0, 0, 0), head)
box('b3a', (0.07, 0.04, 0.08), M['beard'], b, (0, -0.122, 0.03), taper=(0.7, 1))

for side, sx in (('L', -1), ('R', 1)):
    arm = empty('Arm' + side, (0.215 * sx, 0, 0.46), torso)
    box('Sleeve' + side, (0.12, 0.13, 0.2), M['sleeve'], arm, (0.02 * sx, 0, -0.08), bevel=0.015)
    box('Forearm' + side, (0.085, 0.09, 0.32), M['skin'], arm, (0.025 * sx, 0, -0.33), taper=(1.1, 1.1))
    box('Hand' + side, (0.08, 0.06, 0.08), M['skin'], arm, (0.025 * sx, 0, -0.52), bevel=0.01)
    box('Glove' + side, (0.1, 0.08, 0.11), M['glove'], arm, (0.025 * sx, 0, -0.53), bevel=0.01)  # keepers only

    leg = empty('Leg' + side, (0.1 * sx, 0, 0.88), P)
    box('Thigh' + side, (0.14, 0.15, 0.4), M['skin'], leg, (0, 0, -0.2), taper=(1.1, 1.1))
    box('ShortLeg' + side, (0.16, 0.17, 0.16), M['shorts'], leg, (0, 0, -0.06))
    shin = empty('Shin' + side, (0, 0, -0.42), leg)
    box('KneeSkin' + side, (0.11, 0.12, 0.08), M['skin'], shin, (0, 0, -0.02))
    box('Sock' + side, (0.12, 0.13, 0.33), M['sock'], shin, (0, 0, -0.2), taper=(1.1, 1.1))
    box('Boot' + side, (0.11, 0.24, 0.08), M['boot'], shin, (0, -0.05, -0.41), taper=(0.95, 0.85), bevel=0.015)

# ---------------- ball ----------------
bm = bmesh.new()
bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.16)
ref = bmesh.new(); bmesh.ops.create_icosphere(ref, subdivisions=0, radius=1.0)
corners = [v.co.normalized() for v in ref.verts]; ref.free()
me = bpy.data.meshes.new('BallMesh'); bm.to_mesh(me); bm.free()
ball = bpy.data.objects.new('Ball', me); scene.collection.objects.link(ball)
me.materials.append(M['ballw']); me.materials.append(M['dark'])
for poly in me.polygons:
    c = poly.center.normalized()
    poly.material_index = 1 if max(c.dot(k) for k in corners) > 0.955 else 0

# ---------------- goal (mouth faces -X, goal line at x=0) ----------------
# A box goal: every bar joins another, so nothing looks like it floats.
G = empty('Goal', (0, 0, 0))
W, H, D = 7.32, 2.44, 2.0
R1, R2 = 0.06, 0.03            # main frame, back frame
cyl('PostL', R1, H + R1, M['white'], G, (0, -W / 2, (H + R1) / 2))
cyl('PostR', R1, H + R1, M['white'], G, (0, W / 2, (H + R1) / 2))
cyl('Bar', R1, W + 2 * R1, M['white'], G, (0, 0, H), rot=(math.pi / 2, 0, 0))
for sy in (-1, 1):
    cyl('TopSide', R2, D, M['steel'], G, (D / 2, sy * W / 2, H), rot=(0, math.pi / 2, 0))
    cyl('BackPost', R2, H, M['steel'], G, (D, sy * W / 2, H / 2))
    cyl('GroundSide', R2, D, M['steel'], G, (D / 2, sy * W / 2, R2), rot=(0, math.pi / 2, 0))
cyl('BackTop', R2, W, M['steel'], G, (D, 0, H), rot=(math.pi / 2, 0, 0))
cyl('BackGround', R2, W, M['steel'], G, (D, 0, R2), rot=(math.pi / 2, 0, 0))

# ---------------- floodlight ----------------
F = empty('Floodlight', (0, 0, 0))
cyl('Mast', 0.55, 30, M['steel'], F, (0, 0, 15), sides=6, r2=0.3)
box('Frame', (5.2, 0.5, 3.4), M['steel'], F, (0, 0, 31.2))
for i in range(4):
    for j in range(3):
        box('Lamp', (1.05, 0.12, 0.9), M['lamp'], F, (-1.85 + i * 1.23, -0.3, 30.1 + j * 1.05))
for k in range(9):
    box('Rung', (0.9, 0.06, 0.06), M['steel'], F, (0, 0.55, 2 + k * 3.1))

# ---------------- corner flag ----------------
C = empty('CornerFlag', (0, 0, 0))
cyl('FlagPole', 0.02, 1.6, M['white'], C, (0, 0, 0.8), sides=6)
mesh_from('FlagCloth', [(0, 0, 1.6), (0.36, 0, 1.47), (0, 0, 1.32)], [(0, 1, 2)], M['flag'], C)

# everything at origin; the game positions copies
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_yup=True, export_apply=True,
                          export_materials='EXPORT', export_normals=True, export_texcoords=True,
                          export_animations=False, export_extras=False)
print('EXPORTED', out)
