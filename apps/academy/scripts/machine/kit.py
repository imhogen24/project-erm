# Small tools to build parts with. Lengths are centimetres. A place is given as in
# components/website/machine/parts.ts (x down to the right, y down to the left, z up).
# That is a left-handed system and Blender's is right-handed, so `at` turns the sign of y.
# Everything goes through it, or the machine would come out mirrored.
import math

import bmesh
import bpy
from mathutils import Matrix, Vector

TAU = math.tau


def at(x, y, z):
    return Vector((x, -y, z))


# Every object belongs to a named part, so that a scene can move it, hide it or give it
# another material.
current = {"part": "none"}


def part(name):
    current["part"] = name


def parts(*names):
    return [o for o in bpy.data.objects if o.get("part") in names]


def add(name, data, material, bevel=0.0, segments=3):
    o = bpy.data.objects.new(name, data)
    o["part"] = current["part"]
    bpy.context.scene.collection.objects.link(o)

    if material is not None and not data.materials:
        data.materials.append(material)

    if bevel:
        b = o.modifiers.new("bevel", "BEVEL")
        b.width, b.segments, b.limit_method = bevel, segments, "ANGLE"
        b.angle_limit = math.radians(35)
        b.harden_normals = False
        n = o.modifiers.new("normals", "WEIGHTED_NORMAL")
        n.keep_sharp = True

    return o


def smooth(mesh):
    for p in mesh.polygons:
        p.use_smooth = True

    return mesh


def mesh_of(name, vertices, faces, is_smooth=True):
    m = bpy.data.meshes.new(name)
    m.from_pydata([tuple(v) for v in vertices], [], faces)
    bm = bmesh.new()
    bm.from_mesh(m)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(m)
    bm.free()

    return smooth(m) if is_smooth else m


def box(corner, size, material, bevel=0.25):
    x, y, z = corner
    dx, dy, dz = size
    v = [at(x + i * dx, y + j * dy, z + k * dz) for k in (0, 1) for j in (0, 1) for i in (0, 1)]
    f = [(0, 1, 3, 2), (4, 5, 7, 6), (0, 1, 5, 4), (2, 3, 7, 6), (0, 2, 6, 4), (1, 3, 7, 5)]

    return add("box", mesh_of("box", v, f), material, bevel)


AXES = {"x": (1, 0, 0), "y": (0, 1, 0), "z": (0, 0, 1)}


# Turned on a lathe: a profile of (radius, distance along the axis) around an axis.
def lathe(axis, centre, profile, material, bevel=0.12, steps=96, start=0.0, end=TAU):
    along = at(*AXES[axis])
    side = at(0, 0, 1) if axis == "y" else at(0, 1, 0) if axis == "x" else at(1, 0, 0)
    other = side.cross(along)
    origin = at(*centre)
    is_round = abs(end - start - TAU) < 1e-6
    count = steps if is_round else steps + 1
    vertices, faces = [], []

    for i in range(count):
        a = start + (end - start) * i / steps
        way = side * math.cos(a) + other * math.sin(a)
        vertices += [origin + way * r + along * d for r, d in profile]

    n = len(profile)

    for i in range(steps):
        j = (i + 1) % count
        faces += [(i * n + k, j * n + k, j * n + k + 1, i * n + k + 1) for k in range(n - 1)]

    m = mesh_of("lathe", vertices, faces)
    bm = bmesh.new()
    bm.from_mesh(m)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(m)
    bm.free()

    return add("lathe", smooth(m), material, bevel)


def cylinder(axis, centre, radius, length, material, bevel=0.2, steps=96):
    return lathe(axis, centre, [(0, 0), (radius, 0), (radius, length), (0, length)], material, bevel, steps)


# A thin sheet, bent along its edges.
def sheet(points, faces, thickness, material, bevel=0.0, offset=0):
    o = add("sheet", mesh_of("sheet", [at(*p) for p in points], faces, False), material)
    s = o.modifiers.new("thickness", "SOLIDIFY")
    s.thickness, s.offset, s.use_even_offset = thickness, offset, True

    if bevel:
        b = o.modifiers.new("bevel", "BEVEL")
        b.width, b.segments, b.limit_method = bevel, 4, "ANGLE"
        b.angle_limit = math.radians(20)

    smooth(o.data)
    n = o.modifiers.new("normals", "WEIGHTED_NORMAL")
    n.keep_sharp = True

    return o


# A round rod, cable or weld along points.
def rod(points, radius, material, closed=False, is_soft=False, steps=6):
    c = bpy.data.curves.new("rod", "CURVE")
    c.dimensions, c.bevel_depth, c.bevel_resolution, c.use_fill_caps = "3D", radius, steps, True

    if is_soft:
        s = c.splines.new("BEZIER")
        s.bezier_points.add(len(points) - 1)

        for b, p in zip(s.bezier_points, points):
            b.co, b.handle_left_type, b.handle_right_type = at(*p), "AUTO", "AUTO"
    else:
        s = c.splines.new("POLY")
        s.points.add(len(points) - 1)

        for b, p in zip(s.points, points):
            b.co = (*at(*p), 1)

    s.use_cyclic_u, s.use_smooth = closed, True
    c.materials.append(material)

    return add("rod", c, None)


_shared = {}


# A hexagon bolt with its washer. All of one size share one mesh.
def bolt(place, axis, material, size=0.8, sign=1):
    key = (size, material.name)

    if key not in _shared:
        v, f = [], []

        for r, z0, z1, n, turn in ((size * 1.25, 0, 0.18, 32, 0), (size, 0.18, 0.18 + size * 0.75, 6, 0.3)):
            base = len(v)
            v += [(r * math.cos(turn + TAU * i / n), r * math.sin(turn + TAU * i / n), z) for z in (z0, z1) for i in range(n)]
            f += [(base + i, base + (i + 1) % n, base + n + (i + 1) % n, base + n + i) for i in range(n)]
            f += [tuple(base + n + i for i in range(n)), tuple(base + n - 1 - i for i in range(n))]

        _shared[key] = mesh_of("bolt", v, f)
        _shared[key].materials.append(material)

    o = add("bolt", _shared[key], material, 0.09, 2)
    o.matrix_world = Matrix.Translation(at(*place)) @ (at(*AXES[axis]) * sign).to_track_quat("Z", "Y").to_matrix().to_4x4()

    return o


def bolts_around(axis, centre, radius, count, material, size=0.8, turn=0.5):
    x, y, z = centre

    for i in range(count):
        a = (i + turn) * TAU / count
        c, s = radius * math.cos(a), radius * math.sin(a)
        place = (x + c, y, z + s) if axis == "y" else (x + c, y + s, z)
        bolt(place, axis, material, size)
