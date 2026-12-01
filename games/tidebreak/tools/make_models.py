# Tidebreak: builds every model in Blender and exports models/models.glb
# Run:  blender -b --factory-startup --python tools/make_models.py -- models/models.glb
#
# Blender is Z-up and models face -Y; glTF export turns that into Y-up facing +Z.
# Most models are "baked": their parts are joined into one mesh with vertex colours, so the
# game can draw many of them cheaply. Parts that the game recolours or animates stay separate:
#   accent  - tower trim recoloured per upgrade branch
#   glow    - emissive bits (lamps, crystals, eyes)
#   *_turret, kraken_tentacle, dragon_wing - animated pieces
# Heroes keep separate limbs under pivots (Hips, Torso, Head, ArmL/R, LegL/R) for animation.
import bpy, bmesh, sys, math, random
random.seed(7)
out = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else '/tmp/models.glb'
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

COL = {}
MATS = {}
def mat(name, rgb, emit=0.0):
    if name in MATS: return MATS[name]
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*rgb, 1); b.inputs['Roughness'].default_value = 0.9
    if emit:
        b.inputs['Emission Color'].default_value = (*rgb, 1); b.inputs['Emission Strength'].default_value = emit
    MATS[name] = m; COL[name] = rgb
    return m

def srgb(h):
    h = h.lstrip('#'); c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple((x / 12.92) if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)
def M(hexcol): return mat('c' + hexcol.lstrip('#'), srgb(hexcol))

ACCENT = mat('accent', (0.8, 0.1, 0.1))
GLOW = mat('glow', (1.0, 0.85, 0.5), emit=4.0)

def link(o, parent):
    scene.collection.objects.link(o)
    if parent: o.parent = parent
    return o

def empty(name, loc, parent=None):
    o = bpy.data.objects.new(name, None); o.location = loc
    return link(o, parent)

def mesh_obj(name, bm, material, parent, loc, rot=(0, 0, 0), scale=(1, 1, 1)):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); o.data.materials.append(material)
    o.location = loc; o.rotation_euler = rot; o.scale = scale
    return link(o, parent)

def box(name, size, material, parent=None, loc=(0, 0, 0), taper=(1, 1), rot=(0, 0, 0), bevel=0.0):
    sx, sy, sz = (s / 2 for s in size); tx, ty = taper
    bm = bmesh.new()
    vs = [bm.verts.new(v) for v in [(-sx, -sy, -sz), (sx, -sy, -sz), (sx, sy, -sz), (-sx, sy, -sz),
                                    (-sx * tx, -sy * ty, sz), (sx * tx, -sy * ty, sz), (sx * tx, sy * ty, sz), (-sx * tx, sy * ty, sz)]]
    for f in [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]:
        bm.faces.new([vs[i] for i in f])
    if bevel: bmesh.ops.bevel(bm, geom=bm.edges[:] + bm.verts[:], offset=bevel, segments=1, affect='EDGES')
    return mesh_obj(name, bm, material, parent, loc, rot)

def cyl(name, r, depth, material, parent=None, loc=(0, 0, 0), sides=8, rot=(0, 0, 0), r2=None):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=sides, radius1=r, radius2=r if r2 is None else r2, depth=depth)
    return mesh_obj(name, bm, material, parent, loc, rot)

def ico(name, r, material, parent=None, loc=(0, 0, 0), sub=1, scale=(1, 1, 1)):
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
    return mesh_obj(name, bm, material, parent, loc, scale=scale)

def bake(name, parts):
    """Join parts into one mesh coloured per face from its material."""
    parts = [p for p in parts if p]
    bpy.context.view_layer.update()  # make sure matrix_world is current for new parts
    for p in parts:
        mw = p.matrix_world.copy()
        p.parent = None; p.matrix_world = mw
    bpy.ops.object.select_all(action='DESELECT')
    for p in parts: p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if len(parts) > 1: bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = name; o.data.name = name
    me = o.data
    ca = me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
    for poly in me.polygons:
        m = me.materials[poly.material_index]
        c = COL.get(m.name, (1, 1, 1))
        shade = 0.9 + 0.1 * random.random()
        for li in poly.loop_indices: ca.data[li].color = (c[0] * shade, c[1] * shade, c[2] * shade, 1)
    me.color_attributes.active_color = ca
    me.materials.clear(); me.materials.append(mat('vc', (1, 1, 1)))
    return o

def flat(parts, name):  # a baked model placed under nothing
    return bake(name, parts)

def separate(o, name, parent=None):
    o.name = name
    return o

# palette
WOOD, WOOD2, STONE, STONE2, ROOF = M('#8a5a33'), M('#6b4225'), M('#9a9a92'), M('#7d7d76'), M('#a33b2b')
STRAW, IRON, ROPE, WHITE, RED = M('#d6b45a'), M('#3b3d42'), M('#c9a66b'), M('#efece4'), M('#c0392b')
SAND, GRASS, LEAF, LEAF2, SNOW = M('#e3c98f'), M('#6bae4a'), M('#3f8f3a'), M('#2f7a34'), M('#f2f6fa')
SKIN = M('#e8b996')

# ======================= TOWERS =======================
def finish_tower(base_name, parts, accent_parts, extra=None):
    b = bake(base_name, parts)
    if accent_parts:
        a = bake(base_name + '_accent', accent_parts)
        a.data.materials.clear(); a.data.materials.append(ACCENT)
        a.data.color_attributes.remove(a.data.color_attributes[0])
    return b

def archer(lv):
    p, a = [], []
    h = [2.0, 2.6, 3.2][lv - 1]
    if lv == 1:
        for sx in (-0.55, 0.55):
            for sy in (-0.55, 0.55):
                p.append(box('leg', (0.18, 0.18, h), WOOD, loc=(sx, sy, h / 2), taper=(0.8, 0.8)))
        p.append(box('brace', (1.3, 0.1, 0.12), WOOD2, loc=(0, -0.56, h * 0.45), rot=(0, 0.6, 0)))
    else:
        p.append(box('base', (1.5, 1.5, h * 0.6), STONE, loc=(0, 0, h * 0.3), taper=(0.88, 0.88), bevel=0.05))
        p.append(box('band', (1.4, 1.4, 0.15), STONE2, loc=(0, 0, h * 0.6)))
        p.append(box('door', (0.4, 0.06, 0.6), WOOD2, loc=(0, -0.72, 0.3)))
        for sx in (-0.5, 0.5):
            for sy in (-0.5, 0.5):
                p.append(box('post', (0.16, 0.16, h * 0.42), WOOD, loc=(sx, sy, h * 0.6 + h * 0.21)))
    p.append(box('deck', (1.6, 1.6, 0.16), WOOD2, loc=(0, 0, h)))
    for i in range(4):
        ang = i * math.pi / 2
        p.append(box('rail', (1.6, 0.08, 0.35), WOOD, loc=(math.sin(ang) * 0.76, -math.cos(ang) * 0.76, h + 0.25), rot=(0, 0, ang)))
    if lv >= 2:
        p.append(box('roof', (1.9, 1.9, 0.9), STRAW if lv == 2 else ROOF, loc=(0, 0, h + 1.45), taper=(0.05, 0.05)))
        for sx in (-0.7, 0.7):
            for sy in (-0.7, 0.7):
                p.append(box('rp', (0.1, 0.1, 1.0), WOOD, loc=(sx, sy, h + 0.55)))
    # archer
    p.append(box('a_body', (0.32, 0.22, 0.55), M('#3f6b35'), loc=(0, 0, h + 0.4)))
    p.append(box('a_head', (0.22, 0.22, 0.22), SKIN, loc=(0, 0, h + 0.8)))
    p.append(box('a_hood', (0.26, 0.26, 0.16), M('#2f5a2a'), loc=(0, 0.02, h + 0.92), taper=(0.6, 0.6)))
    p.append(box('a_bow', (0.06, 0.06, 0.8), WOOD2, loc=(0.2, -0.2, h + 0.55), rot=(0.2, 0, 0)))
    # accent: flags and pennants
    a.append(cyl('pole', 0.03, 1.2, WOOD, loc=(0.75, 0.75, h + 0.9 + (0.9 if lv >= 2 else 0)), sides=5))
    a.append(box('flag', (0.02, 0.55, 0.35), ACCENT, loc=(0.75, 0.48, h + 1.3 + (0.9 if lv >= 2 else 0))))
    if lv >= 2: a.append(box('trim', (1.62, 1.62, 0.1), ACCENT, loc=(0, 0, h + 0.11)))
    if lv == 3:
        for sx in (-0.75, 0.75): a.append(box('banner', (0.04, 0.5, 0.9), ACCENT, loc=(sx * 1.0, -0.2, h * 0.45), rot=(0, 0, 0)))
    return finish_tower(f'archer_{lv}', p, a)

def mage(lv):
    p, a = [], []
    h = [2.6, 3.3, 4.0][lv - 1]
    p.append(cyl('base', 0.85, 0.5, STONE2, loc=(0, 0, 0.25), sides=6))
    p.append(cyl('spire', 0.65, h, M('#8f8aa8'), loc=(0, 0, h / 2 + 0.4), sides=6, r2=0.38))
    p.append(cyl('band1', 0.62, 0.14, STONE2, loc=(0, 0, h * 0.45), sides=6))
    p.append(box('window', (0.2, 0.08, 0.35), M('#1d1a2e'), loc=(0, -0.55, h * 0.6)))
    p.append(cyl('cap', 0.5, 0.25, M('#5a4f7a'), loc=(0, 0, h + 0.5), sides=6, r2=0.6))
    for i in range(6):
        ang = i * math.pi / 3
        p.append(box('fang', (0.12, 0.12, 0.35), M('#5a4f7a'), loc=(math.cos(ang) * 0.5, math.sin(ang) * 0.5, h + 0.75), taper=(0.2, 0.2)))
    a.append(ico('crystal', 0.28, ACCENT, loc=(0, 0, h + 1.25), sub=0, scale=(0.8, 0.8, 1.5)))
    a.append(cyl('ring', 0.55, 0.06, ACCENT, loc=(0, 0, h * 0.45), sides=6))
    if lv >= 2:
        for i in range(3):
            ang = i * 2 * math.pi / 3
            a.append(ico('rune', 0.14, ACCENT, loc=(math.cos(ang) * 0.95, math.sin(ang) * 0.95, h * 0.75), sub=0))
    if lv == 3:
        p.append(cyl('buttress', 0.95, 1.2, STONE, loc=(0, 0, 0.9), sides=6, r2=0.7))
    return finish_tower(f'mage_{lv}', p, a)

def ballista(lv):
    p, a = [], []
    h = [1.1, 1.5, 1.9][lv - 1]
    p.append(box('base', (1.6, 1.6, h), STONE, loc=(0, 0, h / 2), taper=(0.9, 0.9), bevel=0.05))
    for i in range(4):
        ang = i * math.pi / 2 + math.pi / 4
        p.append(box('merlon', (0.32, 0.32, 0.3), STONE2, loc=(math.cos(ang) * 0.68, math.sin(ang) * 0.68, h + 0.15)))
    a.append(box('trim', (1.64, 1.64, 0.12), ACCENT, loc=(0, 0, h - 0.1)))
    if lv >= 2: a.append(box('shield', (0.06, 0.45, 0.55), ACCENT, loc=(0.82, 0, h * 0.55)))
    b = finish_tower(f'ballista_{lv}', p, a)
    # turret (rotates); pivot at the origin, sits at height h in the game
    t = []
    s = [1.0, 1.15, 1.3][lv - 1]
    t.append(cyl('pivot', 0.25, 0.3, IRON, loc=(0, 0, 0.15), sides=8))
    t.append(box('stock', (0.22, 1.6 * s, 0.18), WOOD, loc=(0, -0.1, 0.42)))
    t.append(box('bowL', (1.1 * s, 0.12, 0.12), WOOD2, loc=(-0.5 * s, -0.75 * s, 0.45), rot=(0, 0, -0.35)))
    t.append(box('bowR', (1.1 * s, 0.12, 0.12), WOOD2, loc=(0.5 * s, -0.75 * s, 0.45), rot=(0, 0, 0.35)))
    t.append(box('string', (1.9 * s, 0.03, 0.03), ROPE, loc=(0, -0.45 * s, 0.45)))
    t.append(box('boltL', (0.06, 1.0 * s, 0.06), IRON, loc=(0, -0.7 * s, 0.53)))
    bake(f'ballista_{lv}_turret', t)
    return b

def cauldron(lv):
    p, a = [], []
    s = [1.0, 1.15, 1.3][lv - 1]
    p.append(cyl('hearth', 0.85, 0.35, STONE2, loc=(0, 0, 0.17), sides=8))
    for i in range(5):
        ang = i * 2 * math.pi / 5
        p.append(box('log', (0.5, 0.12, 0.12), WOOD2, loc=(math.cos(ang) * 0.25, math.sin(ang) * 0.25, 0.42), rot=(0, 0, ang)))
    p.append(cyl('pot', 0.62 * s, 0.75 * s, IRON, loc=(0, 0, 0.55 + 0.37 * s), sides=10, r2=0.48 * s))
    p.append(cyl('rim', 0.52 * s, 0.1, IRON, loc=(0, 0, 0.55 + 0.75 * s), sides=10))
    for sx in (-1, 1):
        p.append(box('post', (0.1, 0.1, 1.6 * s), WOOD, loc=(sx * 0.8 * s, 0, 0.8 * s + 0.3)))
    p.append(box('beam', (1.8 * s, 0.1, 0.1), WOOD, loc=(0, 0, 1.6 * s + 0.3)))
    if lv >= 2:
        p.append(cyl('flask', 0.18, 0.35, M('#9ad1d4'), loc=(0.75, -0.6, 0.55), sides=6, r2=0.06))
        p.append(box('table', (0.6, 0.5, 0.4), WOOD2, loc=(0.8, -0.6, 0.2)))
    if lv == 3:
        p.append(cyl('pipe', 0.06, 1.2, M('#b87333'), loc=(-0.45, 0.3, 1.6), sides=5, rot=(0.5, 0, 0)))
        p.append(cyl('still', 0.3, 0.6, M('#b87333'), loc=(-0.8, 0.6, 0.6), sides=8, r2=0.15))
    a.append(cyl('brew', 0.5 * s, 0.05, ACCENT, loc=(0, 0, 0.55 + 0.72 * s), sides=10))
    for i in range(3):
        a.append(ico('bubble', 0.09 + 0.03 * i, ACCENT, loc=(0.15 * i - 0.1, 0.1 * i - 0.1, 0.62 + 0.75 * s + 0.05 * i), sub=0))
    return finish_tower(f'cauldron_{lv}', p, a)

def beam(lv):
    p, a = [], []
    h = [2.6, 3.2, 3.8][lv - 1]
    p.append(cyl('base', 0.8, 0.4, STONE2, loc=(0, 0, 0.2), sides=8))
    segs = 4 + lv
    for i in range(segs):
        z0 = 0.4 + i * h / segs
        p.append(cyl('seg', 0.6 - i * 0.03, h / segs, WHITE if i % 2 == 0 else RED, loc=(0, 0, z0 + h / segs / 2), sides=8, r2=0.6 - (i + 1) * 0.03))
    p.append(cyl('gallery', 0.62, 0.1, IRON, loc=(0, 0, h + 0.45), sides=8))
    p.append(cyl('roof', 0.5, 0.45, IRON, loc=(0, 0, h + 1.15), sides=8, r2=0.05))
    for i in range(6):
        ang = i * math.pi / 3
        p.append(box('bar', (0.04, 0.04, 0.5), IRON, loc=(math.cos(ang) * 0.4, math.sin(ang) * 0.4, h + 0.72)))
    a.append(cyl('lamp', 0.32, 0.5, ACCENT, loc=(0, 0, h + 0.72), sides=8))
    return finish_tower(f'beam_{lv}', p, a)

for lv in (1, 2, 3):
    archer(lv); mage(lv); ballista(lv); cauldron(lv); beam(lv)

# ======================= BARRICADES & PROPS =======================
parts = []
for i in range(5):
    x = -0.75 + i * 0.37
    parts.append(cyl('stake', 0.13, 1.1 + 0.2 * (i % 2), WOOD, loc=(x, 0, 0.55), sides=6, rot=(0.25 * (1 if i % 2 else -1), 0, 0)))
    parts.append(cyl('tip', 0.13, 0.25, WOOD2, loc=(x, -0.13 * (1 if i % 2 else -1), 1.2 + 0.1 * (i % 2)), sides=6, r2=0.01, rot=(0.25 * (1 if i % 2 else -1), 0, 0)))
parts.append(cyl('log', 0.15, 1.9, WOOD2, loc=(0, 0.1, 0.35), sides=6, rot=(0, math.pi / 2, 0)))
parts.append(box('rope', (1.8, 0.32, 0.06), ROPE, loc=(0, 0, 0.75)))
bake('wall_wood', parts)

parts = []
for row in range(3):
    for i in range(4 - (row % 2)):
        x = -0.72 + i * 0.48 + (0.24 if row % 2 else 0)
        parts.append(box('stone', (0.46, 0.7, 0.38), STONE if (i + row) % 2 else STONE2, loc=(x, random.uniform(-0.04, 0.04), 0.2 + row * 0.38), bevel=0.05))
bake('wall_stone', parts)

# lighthouse (the thing you defend)
parts = []
parts.append(cyl('rock', 1.9, 0.6, STONE2, loc=(0, 0, 0.3), sides=9, r2=1.7))
parts.append(box('house', (1.6, 1.4, 1.2), WHITE, loc=(1.2, 0.6, 1.2), bevel=0.04))
parts.append(box('hroof', (1.8, 1.6, 0.6), ROOF, loc=(1.2, 0.6, 2.1), taper=(1.0, 0.1)))
parts.append(box('hdoor', (0.4, 0.06, 0.7), WOOD2, loc=(1.2, -0.12, 0.95)))
for i in range(7):
    z0 = 0.6 + i * 0.9
    parts.append(cyl('seg', 1.05 - i * 0.06, 0.9, WHITE if i % 2 == 0 else RED, loc=(0, 0, z0 + 0.45), sides=10, r2=1.05 - (i + 1) * 0.06))
parts.append(cyl('gallery', 1.0, 0.14, IRON, loc=(0, 0, 6.95), sides=10))
for i in range(10):
    ang = i * math.pi / 5
    parts.append(box('rail', (0.05, 0.05, 0.4), IRON, loc=(math.cos(ang) * 0.95, math.sin(ang) * 0.95, 7.2)))
parts.append(cyl('roof', 0.75, 0.8, IRON, loc=(0, 0, 8.25), sides=10, r2=0.06))
for i in range(8):
    ang = i * math.pi / 4
    parts.append(box('mullion', (0.05, 0.05, 0.8), IRON, loc=(math.cos(ang) * 0.6, math.sin(ang) * 0.6, 7.45)))
bake('lighthouse', parts)
lamp = cyl('lh_lamp', 0.5, 0.75, GLOW, loc=(0, 0, 7.45), sides=10)

# trees, rocks
parts = []
for i in range(6):
    parts.append(cyl('trunk', 0.16 - i * 0.012, 0.6, M('#9b7b55'), loc=(0.05 * i, 0, 0.3 + i * 0.58), sides=6, rot=(0, 0.06, 0)))
for i in range(6):
    ang = i * math.pi / 3
    parts.append(box('frond', (1.5, 0.35, 0.06), LEAF if i % 2 else LEAF2, loc=(0.3 + math.cos(ang) * 0.6, math.sin(ang) * 0.6, 3.55), rot=(math.sin(ang) * 0.4, -math.cos(ang) * 0.4 + 0.0, ang)))
parts.append(ico('nut', 0.14, WOOD2, loc=(0.35, 0.1, 3.4), sub=0))
bake('palm', parts)

parts = [cyl('trunk', 0.15, 0.7, WOOD2, loc=(0, 0, 0.35), sides=6)]
for i in range(3):
    parts.append(cyl('tier', 1.0 - i * 0.25, 1.0, M('#2f5f45'), loc=(0, 0, 0.9 + i * 0.75), sides=7, r2=0.1))
    parts.append(cyl('snowcap', 0.75 - i * 0.22, 0.25, SNOW, loc=(0, 0, 1.3 + i * 0.75), sides=7, r2=0.08))
bake('pine', parts)

for k, (sx, sy, sz) in enumerate([(1.0, 0.9, 0.7), (0.8, 1.1, 0.9), (1.2, 0.8, 0.55)]):
    r = ico('rock', 0.9, STONE, sub=1, scale=(sx, sy, sz), loc=(0, 0, 0.35))
    bm = bmesh.new(); bm.from_mesh(r.data)
    for v in bm.verts: v.co *= random.uniform(0.85, 1.15)
    bm.to_mesh(r.data); bm.free()
    bake(f'rock_{k}', [r])

parts = [box('crate', (0.7, 0.7, 0.7), WOOD, loc=(0, 0, 0.35), bevel=0.04), box('slat', (0.72, 0.72, 0.1), WOOD2, loc=(0, 0, 0.35))]
bake('crate', parts)
parts = [cyl('barrel', 0.33, 0.8, WOOD, loc=(0, 0, 0.4), sides=8, r2=0.3)] + [cyl('hoop', 0.35, 0.06, IRON, loc=(0, 0, z), sides=8) for z in (0.15, 0.65)]
bake('barrel', parts)
parts = [box('hull', (0.9, 3.0, 0.8), WOOD2, loc=(0, 0, 0.3), rot=(0.25, 0, 0.3), taper=(1.2, 1.0))]
for i in range(4): parts.append(box('rib', (1.1, 0.12, 1.0), WOOD, loc=(0, -1.0 + i * 0.6, 0.5), rot=(0.2, 0, 0.3)))
parts.append(cyl('mast', 0.08, 2.2, WOOD, loc=(0.2, 0.3, 1.2), sides=5, rot=(0.5, 0.2, 0)))
bake('wreck', parts)

# ======================= HEROES (articulated) =======================
def hero(name, tunic, legs, skin, hair, extras):
    P = empty(name, (0, 0, 0))
    hips = empty('Hips', (0, 0, 0.82), P)
    box('pelvis', (0.34, 0.22, 0.2), M(legs), hips, (0, 0, -0.02))
    torso = empty('Torso', (0, 0, 0), hips)
    box('chest', (0.38, 0.24, 0.5), M(tunic), torso, (0, 0, 0.27), taper=(1.15, 1.1), bevel=0.02)
    box('belt', (0.4, 0.26, 0.07), M('#3b2a1a'), torso, (0, 0, 0.05))
    head = empty('Head', (0, 0, 0.56), torso)
    box('face', (0.25, 0.25, 0.27), M(skin), head, (0, 0, 0.14), bevel=0.02)
    box('eyeL', (0.04, 0.01, 0.035), M('#141418'), head, (-0.055, -0.127, 0.16))
    box('eyeR', (0.04, 0.01, 0.035), M('#141418'), head, (0.055, -0.127, 0.16))
    arms = {}
    for side, sx in (('L', 1), ('R', -1)):
        arm = empty('Arm' + side, (0.24 * sx, 0, 0.47), torso)
        box('upper' + side, (0.12, 0.13, 0.28), M(tunic), arm, (0.02 * sx, 0, -0.12))
        box('fore' + side, (0.1, 0.11, 0.28), M(skin), arm, (0.02 * sx, 0, -0.38))
        arms[side] = arm
        leg = empty('Leg' + side, (0.1 * sx, 0, 0.8), P)
        box('thigh' + side, (0.14, 0.16, 0.45), M(legs), leg, (0, 0, -0.24))
        box('boot' + side, (0.15, 0.24, 0.32), M('#3b2a1a'), leg, (0, -0.03, -0.62))
    extras(head, torso, arms, hips)
    return P

def knight_extras(head, torso, arms, hips):
    box('helm', (0.29, 0.29, 0.3), M('#b8bcc4'), head, (0, 0, 0.17), bevel=0.02)
    box('visor', (0.2, 0.02, 0.04), M('#141418'), head, (0, -0.15, 0.17))
    box('plume', (0.05, 0.3, 0.2), RED, head, (0, 0.05, 0.38))
    box('plate', (0.42, 0.27, 0.32), M('#b8bcc4'), torso, (0, 0, 0.36), taper=(1.1, 1.05))
    box('pauldronL', (0.18, 0.2, 0.1), M('#b8bcc4'), torso, (0.25, 0, 0.5))
    box('pauldronR', (0.18, 0.2, 0.1), M('#b8bcc4'), torso, (-0.25, 0, 0.5))
    sword = empty('Weapon', (0, -0.02, -0.5), arms['R'])
    box('blade', (0.05, 0.02, 0.85), M('#dfe3e8'), sword, (0, 0, 0.5))
    box('guard', (0.25, 0.05, 0.05), M('#c9a227'), sword, (0, 0, 0.08))
    box('grip', (0.04, 0.04, 0.16), WOOD2, sword, (0, 0, -0.02))
    shield = empty('Shield', (0.05, -0.12, -0.35), arms['L'])
    box('shield', (0.08, 0.5, 0.6), M('#1f4e9c'), shield, (0, 0, 0), bevel=0.02)
    box('boss', (0.1, 0.2, 0.2), M('#c9a227'), shield, (0.02, 0, 0))

def ranger_extras(head, torso, arms, hips):
    box('hood', (0.3, 0.3, 0.22), M('#2f5a2a'), head, (0, 0.02, 0.24), taper=(0.7, 0.75))
    box('cloak', (0.4, 0.05, 0.7), M('#2f5a2a'), torso, (0, 0.14, 0.2))
    box('quiver', (0.12, 0.1, 0.5), WOOD2, torso, (0.1, 0.15, 0.35), rot=(0, 0.4, 0))
    bow = empty('Weapon', (0.02, -0.03, -0.45), arms['L'])
    box('bow', (0.04, 0.04, 1.2), WOOD2, bow, (0, -0.05, 0.1))
    box('string', (0.01, 0.01, 1.1), ROPE, bow, (0, 0.05, 0.1))

def cleric_extras(head, torso, arms, hips):
    box('hair', (0.27, 0.27, 0.1), M('#d9b26a'), head, (0, 0.01, 0.29))
    box('robe', (0.42, 0.3, 0.75), WHITE, hips, (0, 0, -0.32), taper=(0.75, 0.8))
    box('sash', (0.06, 0.27, 0.5), M('#c9a227'), torso, (0, 0, 0.27))
    staff = empty('Weapon', (0.02, -0.02, -0.5), arms['R'])
    box('staff', (0.05, 0.05, 1.5), WOOD, staff, (0, 0, 0.35))
    ico('staffgem', 0.1, GLOW, staff, (0, 0, 1.15), sub=0)

def dwarf_extras(head, torso, arms, hips):
    box('beard', (0.28, 0.12, 0.3), M('#b8432a'), head, (0, -0.12, 0.0), taper=(0.6, 1))
    box('helm', (0.29, 0.29, 0.14), M('#8a8f99'), head, (0, 0, 0.3))
    box('hornL', (0.06, 0.06, 0.22), M('#efe6c8'), head, (0.17, 0, 0.38), rot=(0, -0.6, 0), taper=(0.2, 0.2))
    box('hornR', (0.06, 0.06, 0.22), M('#efe6c8'), head, (-0.17, 0, 0.38), rot=(0, 0.6, 0), taper=(0.2, 0.2))
    hammer = empty('Weapon', (0.02, -0.02, -0.48), arms['R'])
    box('haft', (0.05, 0.05, 0.8), WOOD, hammer, (0, 0, 0.25))
    box('headH', (0.3, 0.16, 0.16), IRON, hammer, (0, 0, 0.62), bevel=0.02)

hero('hero_knight', '#9aa0a8', '#3d4452', '#e8b996', '#3b2617', knight_extras)
hero('hero_ranger', '#4a7a3f', '#5a4632', '#d29a6f', '#3b2617', ranger_extras)
hero('hero_cleric', '#efe9d8', '#efe9d8', '#f5d0b5', '#d9b26a', cleric_extras)
d = hero('hero_dwarf', '#7a4b2a', '#4a3b2a', '#e8b996', '#b8432a', dwarf_extras)
d.scale = (1.15, 1.15, 0.78)

# ======================= ENEMIES (baked) =======================
def humanoid(parts, h, w, body, legs, skin, loc=(0, 0, 0)):
    x, y, z = loc
    parts.append(box('legL', (0.14 * w, 0.15, 0.42 * h), M(legs), loc=(x + 0.1 * w, y, z + 0.21 * h)))
    parts.append(box('legR', (0.14 * w, 0.15, 0.42 * h), M(legs), loc=(x - 0.1 * w, y, z + 0.21 * h)))
    parts.append(box('torso', (0.38 * w, 0.24, 0.48 * h), M(body), loc=(x, y, z + 0.66 * h), taper=(1.1, 1.05)))
    parts.append(box('head', (0.26 * w, 0.25, 0.26 * h), M(skin), loc=(x, y, z + 1.04 * h)))
    parts.append(box('armL', (0.11, 0.12, 0.46 * h), M(skin), loc=(x + 0.25 * w, y - 0.05, z + 0.66 * h), rot=(-0.3, 0, -0.1)))
    parts.append(box('armR', (0.11, 0.12, 0.46 * h), M(skin), loc=(x - 0.25 * w, y - 0.05, z + 0.66 * h), rot=(-0.3, 0, 0.1)))

p = []
humanoid(p, 0.7, 1.0, '#7a4a2a', '#4a3020', '#6aa84f')
p.append(box('earL', (0.18, 0.04, 0.08), M('#6aa84f'), loc=(0.2, 0, 0.76), rot=(0, 0.4, 0), taper=(0.2, 1)))
p.append(box('earR', (0.18, 0.04, 0.08), M('#6aa84f'), loc=(-0.2, 0, 0.76), rot=(0, -0.4, 0), taper=(0.2, 1)))
p.append(box('bandana', (0.28, 0.27, 0.07), RED, loc=(0, 0, 0.85)))
p.append(box('eyes', (0.18, 0.02, 0.04), M('#ffe14d'), loc=(0, -0.13, 0.75)))
p.append(box('cutlass', (0.05, 0.5, 0.06), M('#dfe3e8'), loc=(-0.2, -0.3, 0.45), rot=(0.6, 0, 0)))
bake('goblin', p)

p = []
humanoid(p, 1.0, 1.0, '#4d5f58', '#3d4a45', '#8fa89a')
p.append(box('rags', (0.42, 0.26, 0.25), M('#5f5a48'), loc=(0, 0, 0.45), taper=(1.2, 1.1)))
p.append(box('weed1', (0.06, 0.04, 0.5), M('#2f6b3a'), loc=(0.12, -0.13, 0.75)))
p.append(box('weed2', (0.06, 0.04, 0.35), M('#2f6b3a'), loc=(-0.1, 0.13, 1.0)))
p.append(box('eyes', (0.18, 0.02, 0.04), M('#7ff5d0'), loc=(0, -0.13, 1.06)))
p.append(box('jaw', (0.2, 0.06, 0.06), M('#e8e2d0'), loc=(0, -0.12, 0.95)))
bake('drowned', p)

p = []
p.append(ico('shell', 0.6, M('#c0392b'), loc=(0, 0, 0.55), sub=1, scale=(1.2, 1.0, 0.6)))
p.append(box('helm', (0.5, 0.45, 0.25), M('#8a8f99'), loc=(0, -0.1, 0.9), bevel=0.03))
p.append(box('spike', (0.08, 0.08, 0.3), M('#8a8f99'), loc=(0, -0.1, 1.15), taper=(0.1, 0.1)))
for side in (-1, 1):
    for i in range(3):
        p.append(box('leg', (0.5, 0.08, 0.08), M('#a83224'), loc=(side * 0.7, -0.25 + i * 0.25, 0.25), rot=(0, side * 0.5, 0)))
    p.append(box('arm', (0.1, 0.4, 0.1), M('#a83224'), loc=(side * 0.55, -0.55, 0.5)))
    p.append(box('claw', (0.3, 0.3, 0.2), M('#c0392b'), loc=(side * 0.55, -0.85, 0.55), taper=(0.5, 1)))
    p.append(cyl('eyestalk', 0.03, 0.2, M('#141418'), loc=(side * 0.15, -0.5, 0.95), sides=4))
bake('crab', p)

p = []
p.append(cyl('tail', 0.22, 0.9, M('#2bb3a8'), loc=(0, 0.1, 0.55), sides=6, r2=0.08, rot=(0.4, 0, 0)))
p.append(box('fin', (0.5, 0.05, 0.25), M('#7ae0d6'), loc=(0, 0.35, 0.15), taper=(1.5, 1)))
p.append(box('body', (0.32, 0.22, 0.45), M('#f5d0b5'), loc=(0, 0, 1.2), taper=(1.1, 1.0)))
p.append(box('top', (0.34, 0.24, 0.14), M('#7b3fa0'), loc=(0, 0, 1.3)))
p.append(box('head', (0.24, 0.24, 0.26), M('#f5d0b5'), loc=(0, 0, 1.58)))
p.append(box('hair', (0.3, 0.3, 0.55), M('#7b3fa0'), loc=(0, 0.06, 1.5)))
p.append(box('eyes', (0.16, 0.02, 0.035), M('#ff6ec7'), loc=(0, -0.125, 1.6)))
p.append(box('armL', (0.08, 0.1, 0.4), M('#f5d0b5'), loc=(0.22, -0.05, 1.25), rot=(-0.6, 0, -0.3)))
p.append(box('armR', (0.08, 0.1, 0.4), M('#f5d0b5'), loc=(-0.22, -0.05, 1.25), rot=(-0.6, 0, 0.3)))
bake('siren', p)

p = []
humanoid(p, 1.55, 1.7, '#6b7a5a', '#4a5a40', '#8a9a72')
p.append(box('belly', (0.6, 0.35, 0.5), M('#9aaa82'), loc=(0, -0.05, 0.85)))
p.append(box('brow', (0.4, 0.1, 0.08), M('#6b7a5a'), loc=(0, -0.18, 1.7)))
p.append(box('tusks', (0.25, 0.04, 0.1), M('#efe6c8'), loc=(0, -0.2, 1.52)))
p.append(box('eyes', (0.25, 0.02, 0.04), M('#ff7b00'), loc=(0, -0.2, 1.64)))
p.append(cyl('club', 0.14, 1.3, WOOD2, loc=(-0.55, -0.4, 0.9), sides=6, r2=0.24, rot=(0.6, 0, 0)))
p.append(ico('moss', 0.2, M('#4f7a3a'), loc=(0.2, 0.1, 1.45), sub=0))
bake('troll', p)

p = []
p.append(ico('wisp', 0.42, M('#bff3ff'), loc=(0, 0, 1.1), sub=1, scale=(1, 1, 1.2)))
p.append(cyl('tail', 0.32, 0.8, M('#8fd8ef'), loc=(0, 0.1, 0.55), sides=6, r2=0.02, rot=(0.3, 0, 0)))
p.append(box('eyes', (0.24, 0.02, 0.06), M('#1d3557'), loc=(0, -0.38, 1.2)))
bake('wisp', p)

# ======================= SHIPS & BOSSES =======================
def ship(name, scale, sail, flag, extra=None):
    s = scale; p = []
    p.append(box('hull', (1.6 * s, 4.6 * s, 1.1 * s), M('#3d2f2a'), loc=(0, 0, 0.3 * s), taper=(1.25, 1.0)))
    p.append(box('bow', (1.2 * s, 1.0 * s, 1.0 * s), M('#3d2f2a'), loc=(0, -2.6 * s, 0.4 * s), taper=(0.2, 0.6)))
    p.append(box('deck', (1.8 * s, 4.4 * s, 0.1), M('#5a463a'), loc=(0, 0, 0.88 * s)))
    p.append(box('stern', (1.9 * s, 1.0 * s, 0.8 * s), M('#4a3a32'), loc=(0, 2.0 * s, 1.3 * s)))
    for i, y in enumerate((-0.9, 0.6)):
        p.append(cyl('mast', 0.08 * s, 3.6 * s, WOOD2, loc=(0, y * s, 2.6 * s), sides=6))
        p.append(box('sail', (1.9 * s, 0.06, 1.6 * s), M(sail), loc=(0, y * s, 2.9 * s), taper=(0.85, 1)))
        p.append(box('tear', (0.5 * s, 0.08, 0.4 * s), M('#2a2420'), loc=(0.4 * s, y * s, 2.5 * s)))
    p.append(box('flag', (0.03, 0.6 * s, 0.4 * s), M(flag), loc=(0, -0.6 * s, 4.6 * s)))
    for i in range(3):
        p.append(cyl('gun', 0.1 * s, 0.4 * s, IRON, loc=(0.9 * s, -1.0 * s + i * 1.0 * s, 0.65 * s), sides=6, rot=(0, math.pi / 2, 0)))
        p.append(cyl('gun', 0.1 * s, 0.4 * s, IRON, loc=(-0.9 * s, -1.0 * s + i * 1.0 * s, 0.65 * s), sides=6, rot=(0, math.pi / 2, 0)))
    if extra: extra(p, s)
    bake(name, p)

ship('ghostship', 1.0, '#cfe8d6', '#1d1d1d')
def lich(p, s):
    p.append(box('robe', (0.6, 0.5, 1.4), M('#2b2340'), loc=(0, 1.9 * s, 2.4 * s), taper=(0.6, 0.7)))
    p.append(box('skull', (0.4, 0.4, 0.42), M('#e8e2d0'), loc=(0, 1.9 * s, 3.35 * s)))
    p.append(box('crown', (0.44, 0.44, 0.16), M('#c9a227'), loc=(0, 1.9 * s, 3.62 * s)))
    p.append(box('eyes', (0.26, 0.02, 0.06), M('#7ff5d0'), loc=(0, 1.69 * s, 3.38 * s)))
ship('galleon', 1.6, '#3a3550', '#7ff5d0', lich)

p = []
p.append(ico('mantle', 1.4, M('#7b2d5a'), loc=(0, 0, 1.4), sub=1, scale=(1, 1.1, 1.5)))
p.append(ico('eyeL', 0.32, M('#ffe14d'), loc=(0.5, -1.1, 1.3), sub=0))
p.append(ico('eyeR', 0.32, M('#ffe14d'), loc=(-0.5, -1.1, 1.3), sub=0))
p.append(box('pupils', (1.2, 0.05, 0.25), M('#141418'), loc=(0, -1.38, 1.3)))
for i in range(5):
    p.append(ico('spot', 0.2, M('#9b3f74'), loc=(math.cos(i) * 0.7, math.sin(i) * 0.7, 2.6 + 0.2 * (i % 2)), sub=0))
bake('kraken_body', p)
p = []
for i in range(6):
    r = 0.32 - i * 0.045
    p.append(cyl('seg', r, 0.75, M('#7b2d5a') if i % 2 else M('#8e3668'), loc=(0, 0, 0.375 + i * 0.7), sides=6, r2=r - 0.04))
    p.append(ico('sucker', 0.07, M('#e8b4c8'), loc=(0, -r, 0.4 + i * 0.7), sub=0))
bake('kraken_tentacle', p)

p = []
p.append(box('body', (1.2, 3.0, 1.1), M('#2f6b5e'), loc=(0, 0, 1.6), taper=(0.9, 0.9), bevel=0.08))
p.append(box('belly', (0.9, 2.6, 0.3), M('#c9b27a'), loc=(0, 0, 1.05)))
p.append(box('neck', (0.6, 1.4, 0.6), M('#2f6b5e'), loc=(0, -1.9, 2.3), rot=(-0.5, 0, 0)))
p.append(box('head', (0.8, 1.1, 0.6), M('#2f6b5e'), loc=(0, -2.8, 2.7), taper=(0.8, 0.7), bevel=0.05))
p.append(box('jaw', (0.6, 0.9, 0.2), M('#c9b27a'), loc=(0, -2.9, 2.35)))
p.append(box('eyes', (0.7, 0.05, 0.1), M('#ffb000'), loc=(0, -3.15, 2.85)))
for side in (-1, 1):
    p.append(box('horn', (0.1, 0.5, 0.1), M('#efe6c8'), loc=(side * 0.25, -2.4, 3.15), rot=(0.6, 0, 0), taper=(0.2, 0.2)))
    for y in (-0.9, 0.9):
        p.append(box('leg', (0.3, 0.35, 1.1), M('#25574c'), loc=(side * 0.6, y, 0.6)))
for i in range(5):
    p.append(box('tail', (0.6 - i * 0.1, 0.8, 0.5 - i * 0.07), M('#2f6b5e'), loc=(0, 1.8 + i * 0.75, 1.5 - i * 0.12)))
    p.append(box('spine', (0.08, 0.3, 0.3), M('#c9a227'), loc=(0, 1.8 + i * 0.75 - 2.4 * (i == 0), 1.85 - i * 0.1), taper=(0.2, 0.2)))
bake('dragon_body', p)
p = []
p.append(box('arm', (2.6, 0.18, 0.18), M('#25574c'), loc=(1.3, 0, 0)))
for i in range(4):
    p.append(box('finger', (0.08, 0.08, 1.8 - i * 0.3), M('#25574c'), loc=(0.8 + i * 0.6, 0, -0.85 + i * 0.15), rot=(0, 0.2 + i * 0.12, 0)))
p.append(box('membrane', (2.4, 0.04, 1.6), M('#7a3b2a'), loc=(1.4, 0, -0.75), taper=(0.6, 1)))
bake('dragon_wing', p)

# ======================= PROJECTILES =======================
bake('arrow', [box('shaft', (0.03, 0.7, 0.03), WOOD, loc=(0, 0, 0)), box('head', (0.07, 0.12, 0.07), IRON, loc=(0, -0.38, 0), taper=(0.1, 0.1)),
               box('fletch', (0.12, 0.15, 0.02), WHITE, loc=(0, 0.3, 0))])
bake('bolt', [box('shaft', (0.07, 1.3, 0.07), WOOD2, loc=(0, 0, 0)), box('head', (0.16, 0.25, 0.16), IRON, loc=(0, -0.72, 0), taper=(0.1, 0.1)),
              box('fin', (0.25, 0.25, 0.02), RED, loc=(0, 0.55, 0))])
bake('flask', [ico('glass', 0.16, M('#7bd389'), loc=(0, 0, 0), sub=0), cyl('neck', 0.05, 0.12, M('#7bd389'), loc=(0, 0, 0.18), sides=5),
               cyl('cork', 0.05, 0.06, WOOD, loc=(0, 0, 0.26), sides=5)])

bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_yup=True, export_apply=True, export_materials='EXPORT',
                          export_normals=True, export_texcoords=False, export_colors=True, export_animations=False, export_extras=False)
print('EXPORTED', out)
