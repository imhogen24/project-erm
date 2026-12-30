import math
import os

import bpy
from mathutils import Matrix, Vector, noise

import machine
import materials
from kit import TAU, add, at, box, lathe, mesh_of, part, parts, rod


def world(strength=0.0):
    w = bpy.data.worlds.new("world")
    bpy.context.scene.world = w
    w.use_nodes = True
    b = w.node_tree.nodes["Background"]
    b.inputs["Color"].default_value = (0.5, 0.5, 0.5, 1)
    b.inputs["Strength"].default_value = strength


# A soft box. Places are those of the machine.
def light(place, to, size, power, colour=(1, 1, 1), spread=180):
    l = bpy.data.lights.new("light", "AREA")
    l.shape, l.size, l.size_y, l.energy, l.color = "RECTANGLE", size[0], size[1], power * 10000, colour
    l.spread = math.radians(spread)
    o = bpy.data.objects.new("light", l)
    bpy.context.scene.collection.objects.link(o)
    o.location = at(*place)
    o.rotation_euler = (at(*to) - o.location).to_track_quat("-Z", "Y").to_euler()

    return o


# The camera of every picture: far away with a long lens, as a product is photographed.
# x runs down to the right and y down to the left, as on the drawings of the machine.
# `lower` moves what is seen down by a part of its width, and bends nothing.
def camera(target, wide, turn=50, rise=24, far=900, lower=0.0):
    c = bpy.data.cameras.new("camera")
    o = bpy.data.objects.new("camera", c)
    S = bpy.context.scene
    S.collection.objects.link(o)
    a, e = math.radians(turn), math.radians(rise)
    way = Vector((math.cos(a) * math.cos(e), -math.sin(a) * math.cos(e), math.sin(e)))
    o.location = at(*target) + way * far
    o.rotation_euler = (-way).to_track_quat("-Z", "Y").to_euler()
    c.sensor_width = 36
    c.lens = 36 * far / wide
    c.shift_y = -lower
    c.clip_end = 9000
    S.camera = o

    return o


ORANGE = (1, 0.36, 0.06)
MIDDLE = (60, 40, 55)


def opening_light():
    world(0.02)
    # From above, large and soft.
    light((40, 10, 320), MIDDLE, (200, 110), 75)
    # What the plates, the belts and the front of the frame mirror to the camera: a strip
    # low at the left. The one behind draws the upper edges and the deck.
    light((-260, 430, -90), (45, 60, 55), (90, 300), 42)
    light((-300, -330, 260), MIDDLE, (300, 60), 90)
    # From below, for the walls of the hopper and the motor, which lean that way.
    light((-110, 300, -230), (45, 60, 85), (60, 60), 26)
    # The glow of the page, low at the right.
    light((330, -190, -60), (90, 40, 50), (70, 160), 15, ORANGE)
    light((300, 160, 40), (100, 50, 50), (24, 160), 8, ORANGE)


def opening(S):
    m = materials.palette()
    machine.build(m)
    opening_light()
    camera((60, 40, 53), 172)

    return 0.96


# ---- The phases ----

# All seven stand on the same round plate, seen by the same camera under the same light.
FLOOR = {"centre": (60, 40), "radius": 84}


def stage(m, key=1.0, warm=1.0):
    part("stage")
    x, y = FLOOR["centre"]
    r = FLOOR["radius"]
    lathe("z", (x, y, -5), [(0, 0), (r - 1.5, 0), (r - 1.5, 3), (r, 3), (r, 5), (0, 5)], m["floor"], 0.35, 256)
    world(0.03)
    light((40, 10, 330), MIDDLE, (210, 130), 80 * key)
    light((-260, 430, -60), (45, 60, 55), (90, 300), 42 * key)
    light((-300, -330, 260), MIDDLE, (300, 60), 90 * key)
    light((330, -190, -60), (90, 40, 50), (70, 160), 15 * warm, ORANGE)
    light((320, 160, 60), (100, 50, 40), (24, 160), 9 * warm, ORANGE)
    # As near as leaves 1% of the picture free over the hopper of p5, which floats highest,
    # and under the front edge of the plate. The rim in app/showpiece.css follows from it.
    camera((60, 40, 60), 196, lower=0.0118)

    return 1


def looks():
    m = materials.palette()
    m["floor"] = materials.flat("floor", (0.014, 0.014, 0.0145), 0.42)

    return m


AMBER = (1, 0.33, 0.03)


# Only the space the machine may take, as light, with the brief lying in it.
def brief(S):
    m = looks()
    height = stage(m, 0.32, 0.4)
    glow = materials.light_of("edge", (1, 0.3, 0.02), 2.6)
    part("space")
    x1, y1, z1 = machine.LENGTH, machine.WIDTH, 115
    corners = [(x, y, z) for z in (0.4, z1) for x, y in ((0, 0), (x1, 0), (x1, y1), (0, y1))]
    for i in range(4):
        j = (i + 1) % 4
        rod([corners[i], corners[j]], 0.34, glow)
        rod([corners[4 + i], corners[4 + j]], 0.26, glow)
        rod([corners[i], corners[4 + i]], 0.26, glow)
    pane = materials.pane("pane", AMBER, 0.2, z1)
    for i in range(4):
        j = (i + 1) % 4
        add("pane", mesh_of("pane", [at(*corners[k]) for k in (i, j, 4 + j, 4 + i)], [(0, 1, 2, 3)], False), pane)
    light((60, 40, 113), (60, 40, 0), (100, 60), 5, (1, 0.62, 0.32))

    paper = materials.paint("paper", (0.8, 0.78, 0.74), 0.7, 0, 0.02)
    ink = materials.paint("ink", (0.03, 0.03, 0.03), 0.8, 0, 0)
    mark = materials.paint("mark", (0.95, 0.2, 0.01), 0.6, 0, 0)
    part("brief")

    def page(turn, z, dx=0, dy=0, is_top=False):
        a = math.radians(turn)

        def on(u, v, h=0):
            return (60 + dx + u * math.cos(a) - v * math.sin(a), 40 + dy + u * math.sin(a) + v * math.cos(a), z + h)

        def slab(u0, v0, u1, v1, h0, h1, what, bevel=0.0):
            v = [at(*on(u, w, h)) for h in (h0, h1) for u, w in ((u0, v0), (u1, v0), (u1, v1), (u0, v1))]
            add("slab", mesh_of("slab", v, [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], False), what, bevel)

        slab(-36, -25.5, 36, 25.5, 0, 0.35, paper, 0.08)
        if is_top:
            slab(-31, -20.5, 2, -16.5, 0.35, 0.4, ink)
            slab(-31, -13.5, -13, -12, 0.35, 0.4, ink)
            for i in range(6):
                v = -5 + i * 4.4
                slab(-31, v, -26, v + 1.2, 0.35, 0.4, ink)
                slab(-23, v, (6, 13, 2, 10, 15, -2)[i], v + 1.2, 0.35, 0.4, ink)
                slab(22, v, (30, 28, 31, 27, 30, 29)[i], v + 1.2, 0.35, 0.4, mark if i == 2 else ink)

    page(-7, 0.1, -2, 1)
    page(4, 0.5, 2, -1)
    page(-1.5, 0.9, 0, 0, True)

    return height


def drop(*names):
    for o in list(bpy.data.objects):
        if o.name.split(".")[0] in names:
            bpy.data.objects.remove(o)


def dress(material, skip=()):
    for o in bpy.data.objects:
        if o.type in ("MESH", "CURVE") and o.get("part") not in (*skip, "stage"):
            o.data.materials.clear()
            o.data.materials.append(material)


# The chosen concept, as a model of clay.
def concepts(S):
    m = looks()
    machine.build(m)
    drop("bolt", "burr", "guard", "fin")
    for o in parts("guard"):
        bpy.data.objects.remove(o)
    height = stage(m, 1, 0.3)
    clay = materials.paint("clay", (0.66, 0.62, 0.57), 0.85, 0, 0.12)
    dress(clay)

    return height


# Glass, with what turns inside it, and the sizes it must keep to.
def layout(S):
    m = looks()
    machine.build(m)
    drop("bolt")
    for o in parts("guard"):
        bpy.data.objects.remove(o)
    height = stage(m, 0.8, 0.8)
    glass = materials.ghost("glass")
    dress(glass, ("peeler", "peeler-shaft", "grater", "grater-shaft", "drive", "motor"))

    part("sizes")
    line = materials.light_of("size", (1, 0.27, 0.015), 2.4)
    size((0, 91, 0.6), (120, 91, 0.6), "x", "1200 mm", line)
    size((131, 0, 0.6), (131, 80, 0.6), "y", "800 mm", line)

    return height


FONT = "node_modules/next/dist/next-devtools/server/font/geist-latin.woff2"


# Words that lie flat or stand on a thing, in the font of the page where it is there.
def words(text, tall, material, place, along, up, align="CENTER"):
    c = bpy.data.curves.new("words", "FONT")
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../../..", FONT)
    if os.path.exists(path):
        c.font = bpy.data.fonts.load(os.path.abspath(path))
    c.body, c.size, c.align_x, c.extrude, c.offset = text, tall, align, 0.05, tall * 0.004
    c.space_line = 1.1
    c.materials.append(material)
    o = add("words", c, None)
    u = (at(*along) - at(0, 0, 0)).normalized()
    v = (at(*up) - at(0, 0, 0)).normalized()
    w = u.cross(v)
    o.matrix_world = Matrix((u, v, w)).transposed().to_4x4()
    o.matrix_world.translation = at(*place)

    return o


# A size, as an engineer draws it on the floor beside the machine.
def size(a, b, axis, text, material):
    rod([a, b], 0.26, material)
    d = (0, 1, 0) if axis == "x" else (1, 0, 0)
    for p in (a, b):
        rod([tuple(q - 3.4 * e for q, e in zip(p, d)), tuple(q + 3.4 * e for q, e in zip(p, d))], 0.26, material)
    middle = [(p + q) / 2 for p, q in zip(a, b)]
    if axis == "x":
        words(text, 8.5, material, (middle[0], middle[1] + 9.5, 0.6), (1, 0, 0), (0, -1, 0))
    else:
        words(text, 8.5, material, (middle[0] + 9.5, middle[1], 0.6), (0, -1, 0), (-1, 0, 0))


def simulation(S):
    m = looks()
    machine.build(m)
    drop("bolt", "burr")
    for o in parts("guard"):
        bpy.data.objects.remove(o)
    height = stage(m, 0.75, 0.0)
    (px, pz), (gx, gz), (mx, mz) = machine.PEELER, machine.GRATER, machine.MOTOR
    places = [
        # The seats of the shafts, where the belts pull.
        (px, 73, pz - 3, 8, 1.1), (px, 60, pz - 6, 16, 0.55), (px, 12, pz - 4, 12, 0.7),
        (gx, 71, gz - 3, 7, 1.0), (gx, 58, gz - 4, 13, 0.5), (gx, 14, gz - 3, 9, 0.55),
        # What the drums and the filled hopper weigh, and where the legs take it.
        (px, 64, 53, 15, 0.42), (px, 14, 53, 15, 0.35), (gx, 63, 53, 11, 0.35), (51, 54, 88, 13, 0.6), (25, 54, 88, 13, 0.45), (51, 26, 88, 12, 0.4),
        (2, 78, 48, 12, 0.55), (118, 78, 48, 12, 0.6), (118, 2, 48, 12, 0.45), (2, 2, 48, 10, 0.4), (60, 80, 50, 24, 0.4), (120, 40, 50, 18, 0.25),
        (mx, 64, mz, 8, 0.75), (mx, 40, 14, 12, 0.35), (2, 78, 0, 24, 0.22), (118, 78, 0, 24, 0.24), (118, 2, 0, 24, 0.2),
    ]
    dress(materials.heat("heat", places))

    return height


# Taken apart: every part floats before the place it belongs to.
AWAY = {
    "hopper": (0, 0, 27),
    "saddle": (0, 0, 15),
    "peeler-hood": (0, 0, 17),
    "peeler-front": (0, 24, 0),
    "peeler-shaft": (0, 0, 0),
    "peeler-back": (0, -22, 0),
    "peeler-foot": (0, 0, 0),
    "chute": (6, -10, 26),
    "grater": (12, 0, 12),
    "grater-shaft": (12, 0, 12),
    "grater-front": (12, 22, 12),
    "grater-back": (12, -18, 12),
    "grater-trough": (12, 0, 4),
    "discharge": (24, 0, 0),
    "drive": (0, 40, 0),
    "stop": (-14, 0, 8),
    "motor": (0, 16, -4),
}


def pieces(S):
    m = looks()
    machine.build(m)
    for o in parts("guard"):
        bpy.data.objects.remove(o)
    height = stage(m, 1.05, 0.9)
    for name, way in AWAY.items():
        for o in parts(name):
            o.matrix_world.translation += at(*way)

    return height


# A pile of mash: a low hill, rough all over.
def heap(place, reach, tall, material, slope=0.0):
    n, v, f = 56, [], []
    for i in range(n + 1):
        for j in range(n + 1):
            x, y = 2 * i / n - 1, 2 * j / n - 1
            far = min(1, math.hypot(x, y))
            q = Vector((x * 3.1 + place[0], y * 3.1, 0))
            up = (1 - far**2) ** 0.8 * (1 + 0.5 * noise.fractal(q, 1, 2, 4)) + 0.1 * noise.noise(q * 6) * (far < 1)
            v.append(at(place[0] + x * reach[0], place[1] + y * reach[1], place[2] + tall * up + slope * x * reach[0]))
    f = [(i * (n + 1) + j, i * (n + 1) + j + 1, (i + 1) * (n + 1) + j + 1, (i + 1) * (n + 1) + j) for i in range(n) for j in range(n)]
    f = [q for q in f if all(math.hypot(2 * (k // (n + 1)) / n - 1, 2 * (k % (n + 1)) / n - 1) <= 1.02 for k in q)]
    add("heap", mesh_of("heap", v, f), material)


def cassava(place, turn, long, thick, material, peel=0.0):
    v, f, n, k = [], [], 28, 18
    a, b = (math.radians(q) for q in turn)
    way = Vector((math.cos(a) * math.cos(b), math.sin(a) * math.cos(b), math.sin(b)))
    side = way.cross(Vector((0, 0, 1))).normalized()
    up = side.cross(way)
    origin = at(*place)
    for i in range(k + 1):
        t = i / k
        r = thick * (math.sin(math.pi * min(1, t * 1.02 + 0.03)) ** 0.55) * (1 - 0.35 * t) * (1 + 0.05 * math.sin(9 * t + place[0]))
        bend = 1.6 * math.sin(3 * t + place[1])
        for j in range(n):
            q = TAU * j / n
            v.append(origin + way * ((t - 0.5) * long) + side * (math.cos(q) * r + bend) + up * math.sin(q) * r)
    f = [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(k) for j in range(n)]
    f += [tuple(range(n)), tuple(k * n + j for j in range(n))]
    add("root", mesh_of("root", v, f), material)


# Finished, in steel, with roots in the hopper.
def prototype(S):
    m = looks()
    machine.build(m)
    height = stage(m, 1.05, 0.9)
    part("food")
    bark = materials.paint("bark", (0.36, 0.19, 0.1), 0.75, 0, 0.5)
    flesh = materials.paint("flesh", (0.82, 0.77, 0.66), 0.6, 0, 0.2)
    for place, turn, long, thick in (
        ((35, 33, 107), (12, 6), 23, 3.7), ((44, 38, 107), (78, -4), 22, 3.5), ((37, 47, 107.5), (-24, 6), 24, 3.8),
        ((31, 42, 108), (64, 5), 21, 3.4), ((45, 46, 109), (112, 6), 21, 3.5), ((38, 38, 112), (-8, 6), 24, 3.8), ((36, 46, 113.5), (36, 16), 22, 3.5),
    ):
        cassava(place, turn, long, thick, bark)
    for place, turn, long, thick in (((63, 31, 78), (-50, 0), 21, 3.1), ((71, 45, 76.6), (-70, 2), 20, 2.9)):
        cassava(place, turn, long, thick, flesh)

    # What comes out: mash on the lower chute and in the tray before it.
    heap((110, 38, 49.6), (6, 12), 4, flesh, -0.63)
    machine.tray(m, 122, 20, 145, 56, 16)
    heap((133.5, 38, 6), (10, 16), 11, flesh)
    light((210, 60, 130), (130, 38, 20), (60, 60), 3)

    return height


# The machine alone, in the light of the opening: the picture on the thesis.
def cover(S):
    m = materials.palette()
    machine.build(m)
    opening_light()
    camera((60, 40, 52), 160)

    return 1


# The bound thesis, with the machine on its cover. The sample has none yet, so it names
# neither a person nor a project.
def thesis(S):
    m = looks()
    height = stage(m, 1, 1)
    part("book")
    cloth = materials.paint("cloth", (0.03, 0.03, 0.032), 0.62, 0, 0.35)
    leaves = materials.paint("leaves", (0.8, 0.77, 0.7), 0.8, 0, 0.0)
    foil = materials.steel("foil", (2, 2, 2), 0.8, (0.2, 0.3), 0)
    x0, x1, y0, y1, z1 = 11, 109, 30, 52, 128
    box((x0 + 2, y0 + 1.6, 2), (x1 - x0 - 4.5, y1 - y0 - 3.2, z1 - 4), leaves, 0.3)
    for i in range(13):
        y = y0 + 2.6 + i * 1.4
        box((x1 - 2.45, y, 2.2), (0.12, 0.35, z1 - 4.4), leaves, 0)
    box((x0, y1 - 1.6, 0), (x1 - x0, 1.6, z1), cloth, 0.6)
    box((x0, y0, 0), (x1 - x0, 1.6, z1), cloth, 0.6)
    box((x0 - 0.8, y0, 0), (2.4, y1 - y0, z1), cloth, 1.1)

    printed = bpy.data.materials.new("printed")
    printed.use_nodes = True
    n, links = printed.node_tree.nodes, printed.node_tree.links
    s = next(q for q in n if q.type == "BSDF_PRINCIPLED")
    picture = n.new("ShaderNodeTexImage")
    picture.image = bpy.data.images.load(os.environ["COVER"])
    picture.extension = "CLIP"
    links.new(picture.outputs["Color"], s.inputs["Base Color"])
    links.new(picture.outputs["Color"], s.inputs["Emission Color"])
    links.new(picture.outputs["Alpha"], s.inputs["Alpha"])
    s.inputs["Emission Strength"].default_value, s.inputs["Roughness"].default_value = 1.1, 0.5
    q = y1 + 0.12
    a, b, d, e = 21, 101, 3, 83
    face = mesh_of("printed", [at(a, q, d), at(b, q, d), at(b, q, e), at(a, q, e)], [(0, 1, 2, 3)], False)
    uv = face.uv_layers.new()
    for loop in face.loops:
        place = face.vertices[loop.vertex_index].co
        uv.data[loop.index].uv = ((place.x - a) / (b - a), (place.z - d) / (e - d))
    add("printed", face, printed)
    words("Thesis", 17, foil, (18, q, 107), (1, 0, 0), (0, 0, 1), "LEFT")

    return height


SCENES = {
    "opening": opening,
    "cover": cover,
    "p1": brief,
    "p2": concepts,
    "p3": layout,
    "p4": simulation,
    "p5": pieces,
    "p6": prototype,
    "p7": thesis,
}


def make(name, S):
    return SCENES[name](S)
