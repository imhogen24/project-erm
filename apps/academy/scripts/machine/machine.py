# Concept C1 of the sample project, "Modular Dual-Drum Abrasive Peeler + Perforated
# Grater". The form and its measures are those of components/website/machine/parts.ts, and
# the small parts come from the parts list of the same machine, samples/parts.ts.
import math

from kit import TAU, at, bolt, bolts_around, box, cylinder, lathe, part, rod, sheet

LENGTH, WIDTH, DECK, TUBE = 120, 80, 50, 4
PEELER, GRATER, MOTOR = (38, 73), (90, 66), (58, 25)
# The middle of the two belts, each on a plane of its own.
NEAR_BELT, FAR_BELT = 85.6, 82.2


def frame(m):
    part("frame")
    right, front = LENGTH - TUBE, WIDTH - TUBE

    for x in (0, right):
        for y in (0, front):
            box((x, y, 5), (TUBE, TUBE, DECK - 5), m["frame"], 0.45)
            centre = (x + TUBE / 2, y + TUBE / 2)
            lathe("z", (*centre, 0), [(0, 0), (3, 0), (3, 0.7), (1.6, 1.5), (0, 1.5)], m["rubber"], 0.15)
            cylinder("z", (*centre, 1), 0.8, 4.5, m["bright"], 0.05, 32)
            cylinder("z", (*centre, 3.4), 1.5, 0.9, m["bright"], 0.15, 6)

    for z in (10, DECK - TUBE):
        for y in (0, front):
            box((TUBE, y, z), (right - TUBE, TUBE, TUBE), m["frame"], 0.45)
        for x in (0, right):
            box((x, TUBE, z), (TUBE, front - TUBE, TUBE), m["frame"], 0.45)

    # The welds between a leg and its rails.
    for z in (10, 14, DECK - TUBE):
        for x in (TUBE, right):
            rod([(x, WIDTH + 0.02, z + 0.1), (x, front, z + 0.1)], 0.28, m["frame"])
        for y in (TUBE, front):
            rod([(LENGTH + 0.02, y, z + 0.1), (right, y, z + 0.1)], 0.28, m["frame"])
    for x in (TUBE, right):
        rod([(x, WIDTH + 0.05, 10), (x, WIDTH + 0.05, 14)], 0.3, m["frame"])
        rod([(x, WIDTH + 0.05, DECK - TUBE), (x, WIDTH + 0.05, DECK)], 0.3, m["frame"])
    for y in (TUBE, front):
        rod([(LENGTH + 0.05, y, 10), (LENGTH + 0.05, y, 14)], 0.3, m["frame"])
        rod([(LENGTH + 0.05, y, DECK - TUBE), (LENGTH + 0.05, y, DECK)], 0.3, m["frame"])


def deck(m):
    part("deck")
    box((0, 0, DECK), (LENGTH, WIDTH, 2.5), m["deck"], 0.5)

    for x in (2.6, 40, 80, LENGTH - 2.6):
        for y in (2.6, WIDTH - 2.6):
            bolt((x, y, DECK + 2.5), "z", m["bright"], 0.7)


def motor(m):
    part("motor")
    x, z = MOTOR
    r = 9

    for rail in (x - 11, x + 7):
        box((rail, TUBE, 10.4), (4, WIDTH - 2 * TUBE, 2.6), m["frame"], 0.3)

    box((x - 12, 20, 13), (24, 42, 1.4), m["dark"], 0.3)
    for y in (29, 52):
        for side in (-1, 1):
            box((x + side * 7.5 - 2, y - 2.2, 14.4), (4, 4.4, 5), m["motor"], 0.5)
            bolt((x + side * 10.4, y, 14.4), "z", m["bright"], 0.7)

    body = r - 1.5
    lathe("y", (x, 24, z), [(0, 0), (r - 1.4, 0), (r - 0.2, 1), (r - 0.2, 7), (r - 0.9, 7), (r - 0.9, 7.6), (body, 7.6), (body, 30), (r - 0.4, 30), (r - 0.4, 32.4), (r - 2.2, 34), (4, 35.6), (0, 35.6)], m["motor"], 0.25)

    # Cooling fins run along a motor, not around it.
    for i in range(40):
        a = (i + 0.5) * TAU / 40
        c, s = math.cos(a), math.sin(a)
        n = (-s * 0.17, c * 0.17)
        inner, outer = body - 0.3, r
        p = [(x + c * q + n[0] * w, y, z + s * q + n[1] * w) for y in (32, 53.6) for q, w in ((inner, 1), (outer, 0.7), (outer, -0.7), (inner, -1))]
        from kit import add, mesh_of

        add("fin", mesh_of("fin", [at(*v) for v in p], [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]), m["motor"], 0.05, 2)

    bolts_around("y", (x, 58, z), 6.6, 4, m["bright"], 0.55)
    box((x - 5, 36, z + 8), (10, 11, 5.6), m["motor"], 0.6)
    box((x - 5.3, 35.7, z + 13.2), (10.6, 11.6, 1), m["motor"], 0.35)
    for dx in (-4, 4):
        for y in (37, 46):
            bolt((x + dx, y, z + 14.2), "z", m["bright"], 0.4)
    # A plate without words.
    box((x + 7.6, 38, z + 2.5), (1.1, 8, 4), m["plate"], 0.15)
    cylinder("y", (x, 59, z), 1.25, 30, m["bright"], 0.15, 48)

    # From its box to the emergency stop.
    cylinder("x", (x - 8, 41, z + 11), 1.1, 3, m["rubber"], 0.2, 24)
    rod([(x - 7.6, 41, z + 11), (x - 14, 44, z + 11), (x - 24, 60, z + 16), (14, 70, z + 20), (6, 71.4, z + 22), (5.4, 71.4, DECK + 4)], 0.55, m["rubber"], is_soft=True)


def flange_bolts(m, corners, y_or_z, axis, size=0.6):
    for a, b in corners:
        bolt((a, y_or_z, b) if axis == "y" else (a, b, y_or_z), axis, m["bright"], size)


# A pillow block, UCP205, on a small bracket at the end plate.
def bearing(m, x, y, z):
    box((x - 7, y - 4, z - 5.6), (14, 8, 1.1), m["dark"], 0.25)
    for dx in (-6.3, 5.5):
        sheet([(x + dx, y - 4, z - 5.6), (x + dx, y + 3.4, z - 5.6), (x + dx, y - 4, z - 11)], [(0, 1, 2)], 0.8, m["dark"], 0.12)
    box((x - 6.4, y - 1.9, z - 4.5), (12.8, 3.8, 1.7), m["iron"], 0.5)
    lathe("y", (x, y - 1.9, z), [(1.4, 0), (3.5, 0), (3.5, 3.8), (1.4, 3.8)], m["iron"], 0.5)
    box((x - 3.5, y - 1.9, z - 3.2), (7, 3.8, 3.2), m["iron"], 0.4)
    lathe("y", (x, y - 2.3, z), [(1.4, 0), (2.4, 0), (2.4, 4.9), (1.4, 4.9)], m["bright"], 0.12)
    for dx in (-5, 5):
        bolt((x + dx, y, z - 2.8), "z", m["bright"], 0.62)
    cylinder("z", (x + 1.6, y, z + 3), 0.35, 1, m["bright"], 0.08, 16)


def end_plates(m, name, x, z, radius, count, back, front, thick):
    for y, sign, side in ((back, -1, "back"), (front, 1, "front")):
        part(f"{name}-{side}")
        lathe("y", (x, y, z), [(0, 0), (radius, 0), (radius, thick), (0, thick)], m["dark"], 0.45, 160)
        if sign == 1:
            face = y + thick
            lathe("y", (x, face, z), [(0, 0), (radius * 0.72, 0), (radius * 0.7, 0.5), (0, 0.5)], m["dark"], 0.15, 128)
            bolts_around("y", (x, face, z), radius - 2, count, m["bright"], 0.85)
            lathe("y", (x, face, z), [(0, 0.4), (4.6, 0.4), (4.3, 1.6), (0, 1.6)], m["iron"], 0.25)


def shaft(m, x, z, y0, y1):
    cylinder("y", (x, y0, z), 1.3, y1 - y0, m["bright"], 0.2, 48)


def peeler(m):
    x, z = PEELER
    part("peeler")
    # The drum itself, rough with carborundum, and the bars that tie its end plates.
    lathe("y", (x, 15.4, z), [(0, 0), (15.4, 0), (15.4, 47.2), (0, 47.2)], m["abrasive"], 0.3, 160)
    for a in (-28, 206, 250, 290):
        c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
        cylinder("y", (x + 16.6 * c, 14, z + 16.6 * s), 0.6, 50, m["bright"], 0.05, 24)
    part("peeler-hood")
    # The stainless hood over it, open where the peeled roots leave. Angles from the top.
    lathe("y", (x, 15, z), [(16.4, 0), (16.7, 0), (16.7, 48), (16.4, 48), (16.4, 0)], m["round"], 0.05, 120, math.radians(-128), math.radians(31))
    a = math.radians(31)
    lip = (x + 16.7 * math.sin(a), z + 16.7 * math.cos(a))
    rod([(lip[0], 15.2, lip[1]), (lip[0], 62.8, lip[1])], 0.45, m["round"])
    for y in (18.5, 59.5):
        for angle in (12, -75):
            q = math.radians(angle)
            o = bolt((x + 16.7 * math.sin(q), y, z + 16.7 * math.cos(q)), "z", m["bright"], 0.55)
            o.rotation_mode = "XYZ"
            o.rotation_euler = (0, q, 0)
    end_plates(m, "peeler", x, z, 18, 12, 12, 63, 3)
    part("peeler-front")
    bearing(m, x, 73.2, z)
    part("peeler-shaft")
    shaft(m, x, z, 9, 89)
    part("peeler-foot")
    for y in (12.5, 62.5):
        sheet([(20, y + 1.5, 52.5), (56, y + 1.5, 52.5), (51, y + 1.5, 63), (25, y + 1.5, 63)], [(0, 1, 2, 3)], 1.2, m["dark"], 0.2)
        box((18, y - 1.5, 52.5), (40, 5, 1), m["dark"], 0.2)
        for bx in (21, 55):
            bolt((bx, y + (2.6 if y > 40 else 0), 53.5), "z", m["bright"], 0.7)


def grater(m):
    x, z = GRATER
    part("grater")
    r = 11.6
    lathe("y", (x, 16.8, z), [(0, 0), (r, 0), (r, 44.4), (0, 44.4)], m["grater"], 0.2, 160)
    # Each hole is punched from inside, so its edge stands up and grates.
    from kit import _shared, add, mesh_of
    from mathutils import Matrix, Vector

    ring = [(0.72, -0.05), (0.52, 0.36), (0.38, 0.36), (0.36, 0.02)]
    v, f, n = [], [], 14
    for i in range(n):
        a = TAU * i / n
        v += [(q * math.cos(a), q * math.sin(a), h) for q, h in ring]
    for i in range(n):
        j = (i + 1) % n
        f += [(i * 4 + k, j * 4 + k, j * 4 + k + 1, i * 4 + k + 1) for k in range(3)]
    f.append(tuple(i * 4 + 3 for i in range(n)))
    burr = mesh_of("burr", v, f)
    burr.materials.append(m["grater"])
    burr.materials.append(m["hole"])
    burr.polygons[-1].material_index = 1
    for p in list(burr.polygons)[2:-1:3]:
        p.material_index = 1
    rows = 34
    for i in range(rows):
        for k in range(21):
            a = (i + 0.5 * (k % 2)) * TAU / rows
            way = Vector((math.cos(a), 0, math.sin(a)))
            o = add("burr", burr, None)
            o.matrix_world = Matrix.Translation(at(x, 18.8 + k * 2.02, z) + way * r) @ way.to_track_quat("Z", "Y").to_matrix().to_4x4()
    part("grater-trough")
    # The trough under it, and the bars that keep a hand away from it.
    lathe("y", (x, 16.6, z), [(12.6, 0), (12.9, 0), (12.9, 44.8), (12.6, 44.8), (12.6, 0)], m["round"], 0.05, 96, math.radians(98), math.radians(262))
    for y in (22, 31, 40, 49, 58):
        rod([(x + 13.4 * math.sin(math.radians(a)), y, z + 13.4 * math.cos(math.radians(a))) for a in range(-28, 100, 4)], 0.3, m["bright"])
    for a in (-28, 38, 98):
        q = math.radians(a)
        rod([(x + 13.4 * math.sin(q), 16, z + 13.4 * math.cos(q)), (x + 13.4 * math.sin(q), 62, z + 13.4 * math.cos(q))], 0.36, m["bright"])
    end_plates(m, "grater", x, z, 13, 8, 14, 61.5, 2.5)
    part("grater-front")
    bearing(m, x, 71, z)
    part("grater-shaft")
    shaft(m, x, z, 11, 86)
    part("grater-foot")
    for y in (14.2, 61.4):
        sheet([(77, y + 1.3, 52.5), (103, y + 1.3, 52.5), (99, y + 1.3, 60), (81, y + 1.3, 60)], [(0, 1, 2, 3)], 1.2, m["dark"], 0.2)
        box((75, y - 1, 52.5), (30, 4.6, 1), m["dark"], 0.2)
        for bx in (77.6, 102.4):
            bolt((bx, y + (2 if y > 40 else 0.2), 53.5), "z", m["bright"], 0.62)


# An open channel of bent sheet. `floor` and `rim` run from its start to its end in x and z.
def channel(m, floor, rim, y0, y1):
    (x0, a0), (x1, a1) = floor
    (r0, b0), (r1, b1) = rim
    p = [(r0, y0, b0), (x0, y0, a0), (x0, y1, a0), (r0, y1, b0), (r1, y0, b1), (x1, y0, a1), (x1, y1, a1), (r1, y1, b1)]
    sheet(p, [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6)], 0.3, m["plate"], 0.5)
    for i, j in ((0, 4), (3, 7)):
        rod([p[i], p[j]], 0.42, m["bright"])


def chutes(m):
    part("chute")
    channel(m, ((54.5, 74.5), (80, 71.5)), ((52, 84.5), (81, 78.5)), 20, 57)
    for y in (24, 53):
        rod([(67, y, 52.5), (67, y, 72.6)], 0.8, m["bright"])
        cylinder("z", (67, y, 52.5), 2, 0.7, m["dark"], 0.15, 32)
    part("discharge")
    channel(m, ((100, 55.5), (123, 41)), ((103, 64), (124.5, 49.5)), 22, 54)


# The catch tray. Only the machine at work has one before it.
def tray(m, x0, y0, x1, y1, tall):
    part("tray")
    p = [(x0, y0, tall), (x1, y0, tall), (x1, y1, tall), (x0, y1, tall), (x0 + 2, y0 + 2, 0.3), (x1 - 2, y0 + 2, 0.3), (x1 - 2, y1 - 2, 0.3), (x0 + 2, y1 - 2, 0.3)]
    sheet(p, [(4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], 0.3, m["plate"], 0.8)
    rod(p[:4], 0.5, m["bright"], True)


def pulley(m, x, z, y, radius, spokes):
    w = 1.7
    rim = [(radius - 2.4, -w), (radius, -w), (radius, -1.15), (radius - 1.25, -0.5), (radius - 1.25, 0.5), (radius, 1.15), (radius, w), (radius - 2.4, w), (radius - 2.4, -w)]
    lathe("y", (x, y, z), rim, m["iron"], 0.12, 128)
    hub = max(2.6, radius * 0.27)
    lathe("y", (x, y, z), [(1.2, -w), (hub, -w), (hub, w + 0.6), (1.2, w + 0.6)], m["iron"], 0.25, 64)
    if spokes:
        for i in range(spokes):
            a = (i + 0.35) * TAU / spokes
            c, s = math.cos(a), math.sin(a)
            q = [(x + c * d - s * h, y + t, z + s * d + c * h) for t in (-0.6, 0.6) for d, h in ((hub - 0.4, -1.3), (radius - 2.2, -0.95), (radius - 2.2, 0.95), (hub - 0.4, 1.3))]
            from kit import add, mesh_of

            add("spoke", mesh_of("spoke", [at(*v) for v in q], [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]), m["iron"], 0.28)
    else:
        lathe("y", (x, y, z), [(hub - 0.4, -0.7), (radius - 2.2, -0.7), (radius - 2.2, 0.7), (hub - 0.4, 0.7)], m["iron"], 0.1, 64)
    box((x - 0.35, y + w - 0.4, z + 1.05), (0.7, 1.2, 0.65), m["bright"], 0.08)
    bolt((x, y + w + 1.7, z), "y", m["bright"], 0.75)


# A V-belt around two wheels: straight on both sides, round where it lies in a groove.
def belt(m, a, ra, b, rb, y):
    (ax, az), (bx, bz) = a, b
    ra, rb = ra - 0.35, rb - 0.35
    dx, dz = bx - ax, bz - az
    turn, lean = math.atan2(dz, dx), math.acos((ra - rb) / math.hypot(dx, dz))
    path = [(ax + ra * math.cos(q), az + ra * math.sin(q), q) for q in [turn + lean + (TAU - 2 * lean) * i / 48 for i in range(49)]]
    path += [(bx + rb * math.cos(q), bz + rb * math.sin(q), q) for q in [turn - lean + 2 * lean * i / 48 for i in range(49)]]
    side = [(-0.62, -0.42), (-0.92, 0.42), (0.92, 0.42), (0.62, -0.42)]
    from kit import add, mesh_of

    v = [at(px + math.cos(q) * h, y + w, pz + math.sin(q) * h) for px, pz, q in path for w, h in side]
    n = len(path)
    f = [(i * 4 + k, ((i + 1) % n) * 4 + k, ((i + 1) % n) * 4 + (k + 1) % 4, i * 4 + (k + 1) % 4) for i in range(n) for k in range(4)]
    add("belt", mesh_of("belt", v, f), m["rubber"], 0.12, 2)


def drive(m):
    part("drive")
    pulley(m, *PEELER, NEAR_BELT, 11, 5)
    pulley(m, *GRATER, FAR_BELT, 7.5, 0)
    pulley(m, *MOTOR, NEAR_BELT, 5, 0)
    pulley(m, *MOTOR, FAR_BELT, 5, 0)
    belt(m, MOTOR, 5, PEELER, 11, NEAR_BELT)
    belt(m, MOTOR, 5, GRATER, 7.5, FAR_BELT)


# The clear guard before the belts, on three posts, so that no hand gets in and the drive
# can still be seen.
def guard(m):
    part("guard")
    wheels = [(*PEELER, 14), (*MOTOR, 8), (*GRATER, 10.5)]
    # The hull of three circles: the points of each that no other circle covers.
    points = []
    for i in range(240):
        a = TAU * i / 240
        c, s = math.cos(a), math.sin(a)
        x, z, r = max(wheels, key=lambda w: w[0] * c + w[1] * s + w[2])
        points.append((x + r * c, z + r * s))
    n = len(points)
    from kit import add, mesh_of

    v = [at(x, y, z) for y in (89.4, 89.9) for x, z in points]
    f = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    add("guard", mesh_of("guard", v, f, False), m["clear"])
    rod([(x, 89.65, z) for x, z in points], 0.42, m["bright"], True)
    for x, z, y in ((29, 83, 66), (99.6, 69, 64), (63, 19.4, 58)):
        cylinder("y", (x, y, z), 0.6, 89.4 - y, m["dark"], 0.05, 24)
        bolt((x, 90, z), "y", m["bright"], 0.6)


def stop(m):
    part("stop")
    box((4, 70, 52.5), (2.6, 2.6, 26), m["frame"], 0.3)
    box((1.8, 67.8, 52.5), (7, 7, 0.8), m["frame"], 0.2)
    for x in (2.9, 7.7):
        for y in (68.9, 73.7):
            bolt((x, y, 53.3), "z", m["bright"], 0.45)
    box((1, 67, 78), (9, 8, 13), m["dark"], 0.7)
    box((1.5, 74.6, 78.5), (8, 0.8, 12), m["dark"], 0.35)
    for x in (2.5, 8.5):
        for z in (79.6, 89.4):
            bolt((x, 75.3, z), "y", m["bright"], 0.32)
    lathe("y", (5.5, 75.3, 85.4), [(0, 0), (2.7, 0), (2.7, 0.6), (0, 0.6)], m["bright"], 0.12, 64)
    lathe("y", (5.5, 75.6, 85.4), [(0, 0), (1.4, 0), (1.4, 1.2), (2.2, 1.6), (2.3, 2.4), (1.9, 3), (0, 3.2)], m["orange"], 0.18, 64)


def hopper(m):
    part("hopper")
    fx0, fy0, fx1, fy1 = 25, 26, 51, 54
    hx0, hy0, hx1, hy1 = 15, 15, 61, 65
    rings = [((fx0, fy0, fx1, fy1), 84), ((fx0, fy0, fx1, fy1), 94), ((hx0, hy0, hx1, hy1), 112), ((hx0, hy0, hx1, hy1), 114.4)]
    p = [(x, y, z) for (x0, y0, x1, y1), z in rings for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))]
    f = [(r * 4 + i, r * 4 + (i + 1) % 4, r * 4 + 4 + (i + 1) % 4, r * 4 + 4 + i) for r in range(3) for i in range(4)]
    sheet(p, f, 0.35, m["plate"], 0.55)
    # Its edge is rolled around a wire, so nobody is cut.
    r = 1.4
    corners = [((hx0, hy0), (1, 1), 180), ((hx1, hy0), (-1, 1), 270), ((hx1, hy1), (-1, -1), 0), ((hx0, hy1), (1, -1), 90)]
    path = [(x + sx * r + r * math.cos(math.radians(a + d)), y + sy * r + r * math.sin(math.radians(a + d)), 114.7) for (x, y), (sx, sy), a in corners for d in range(0, 91, 15)]
    rod(path, 0.62, m["bright"], True)
    for i in range(4):
        rod([p[4 + i], p[8 + i]], 0.2, m["weld"])
    # The flange it lifts off from.
    for z in (90.2, 91.5):
        for x0, y0, dx, dy in ((22.4, 23.4, 31.2, 2.6), (22.4, 54, 31.2, 2.6), (22.4, 26, 2.6, 28), (51, 26, 2.6, 28)):
            box((x0, y0, z), (dx, dy, 1), m["plate"], 0.12)
    for x in (23.7, 38, 52.3):
        for y in (24.7, 55.3):
            bolt((x, y, 92.5), "z", m["bright"], 0.6)
    bolt((52.3, 40, 92.5), "z", m["bright"], 0.6)
    # The neck under the flange stands on the hood.
    part("saddle")
    box((24.4, 25.4, 82), (27.2, 29.2, 8.2), m["plate"], 0.3)


def build(m):
    for make in (frame, deck, motor, peeler, grater, chutes, drive, guard, stop, hopper):
        make(m)
