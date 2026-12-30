# The materials, each made of numbers alone: no picture is read from anywhere.
import bpy


def _new(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    tree = m.node_tree

    return m, tree, next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")


def _noise(tree, scale, detail=4.0, stretch=(1, 1, 1)):
    where = tree.nodes.new("ShaderNodeNewGeometry")
    turn = tree.nodes.new("ShaderNodeMapping")
    turn.inputs["Scale"].default_value = stretch
    noise = tree.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = scale
    noise.inputs["Detail"].default_value = detail
    tree.links.new(where.outputs["Position"], turn.inputs["Vector"])
    tree.links.new(turn.outputs["Vector"], noise.inputs["Vector"])

    return noise.outputs["Fac"]


def _range(tree, value, low, high):
    r = tree.nodes.new("ShaderNodeMapRange")
    r.inputs["From Min"].default_value, r.inputs["From Max"].default_value = 0.3, 0.7
    r.inputs["To Min"].default_value, r.inputs["To Max"].default_value = low, high
    tree.links.new(value, r.inputs["Value"])

    return r.outputs["Result"]


def _bump(tree, shader, value, strength, distance=0.1):
    b = tree.nodes.new("ShaderNodeBump")
    b.inputs["Strength"].default_value, b.inputs["Distance"].default_value = strength, distance
    tree.links.new(value, b.inputs["Height"])
    tree.links.new(b.outputs["Normal"], shader.inputs["Normal"])


# Stainless steel, brushed across `grain`: the scratches run fast along that axis.
def steel(name, grain=(0.03, 9, 0.03), colour=0.6, rough=(0.2, 0.34), bump=0.03):
    m, tree, s = _new(name)
    s.inputs["Base Color"].default_value = (colour, colour * 0.99, colour * 0.97, 1)
    s.inputs["Metallic"].default_value = 1
    lines = _noise(tree, 2.2, 6, grain)
    tree.links.new(_range(tree, lines, *rough), s.inputs["Roughness"])
    _bump(tree, s, lines, bump, 0.05)

    return m


def paint(name, colour, rough=0.42, metallic=0.0, grain=0.06, coat=0.0):
    m, tree, s = _new(name)
    s.inputs["Base Color"].default_value = (*colour, 1)
    s.inputs["Metallic"].default_value = metallic
    s.inputs["Coat Weight"].default_value = coat
    s.inputs["Coat Roughness"].default_value = 0.2
    dust = _noise(tree, 0.09, 5)
    tree.links.new(_range(tree, dust, rough - 0.06, rough + 0.08), s.inputs["Roughness"])

    if grain:
        _bump(tree, s, _noise(tree, 5, 2), grain, 0.05)

    return m


# Carborundum: a dark ground full of small hard grains.
def abrasive(name):
    m, tree, s = _new(name)
    grains = tree.nodes.new("ShaderNodeTexVoronoi")
    grains.inputs["Scale"].default_value = 1.9
    where = tree.nodes.new("ShaderNodeNewGeometry")
    tree.links.new(where.outputs["Position"], grains.inputs["Vector"])
    ramp = tree.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = (0.012, 0.011, 0.01, 1)
    ramp.color_ramp.elements[1].color = (0.13, 0.115, 0.1, 1)
    tree.links.new(grains.outputs["Color"], ramp.inputs["Fac"])
    tree.links.new(ramp.outputs["Color"], s.inputs["Base Color"])
    s.inputs["Metallic"].default_value = 0.35
    s.inputs["Roughness"].default_value = 0.42
    _bump(tree, s, grains.outputs["Distance"], 1.0, 0.45)

    return m


# Clear sheet: seen through, with a shine where it is looked at from the side.
def clear(name, shine=0.5, rough=0.05, body=0.0, gleam=0.9):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n, links = m.node_tree.nodes, m.node_tree.links
    n.clear()
    through, gloss = n.new("ShaderNodeBsdfTransparent"), n.new("ShaderNodeBsdfGlossy")
    gloss.inputs["Color"].default_value = (gleam, gleam, gleam, 1)
    gloss.inputs["Roughness"].default_value = rough
    edge, by, mix = n.new("ShaderNodeLayerWeight"), n.new("ShaderNodeMath"), n.new("ShaderNodeMixShader")
    edge.inputs["Blend"].default_value = shine
    by.operation, by.use_clamp = "ADD", True
    by.inputs[1].default_value = body
    links.new(edge.outputs["Fresnel"], by.inputs[0])
    links.new(by.outputs[0], mix.inputs["Fac"])
    links.new(through.outputs[0], mix.inputs[1])
    links.new(gloss.outputs[0], mix.inputs[2])
    links.new(mix.outputs[0], n.new("ShaderNodeOutputMaterial").inputs["Surface"])

    return m


def light_of(name, colour, strength):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n = m.node_tree.nodes
    n.clear()
    e, o = n.new("ShaderNodeEmission"), n.new("ShaderNodeOutputMaterial")
    e.inputs["Color"].default_value, e.inputs["Strength"].default_value = (*colour, 1), strength
    m.node_tree.links.new(e.outputs[0], o.inputs["Surface"])

    return m


def flat(name, colour, rough):
    m, _, s = _new(name)
    s.inputs["Base Color"].default_value, s.inputs["Roughness"].default_value = (*colour, 1), rough

    return m


# A body seen through: only where it turns away does it show, as thin glass does.
def ghost(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n, links = m.node_tree.nodes, m.node_tree.links
    n.clear()
    through, body, gloss = n.new("ShaderNodeBsdfTransparent"), n.new("ShaderNodeEmission"), n.new("ShaderNodeBsdfGlossy")
    body.inputs["Color"].default_value, body.inputs["Strength"].default_value = (0.5, 0.49, 0.48, 1), 0.9
    gloss.inputs["Roughness"].default_value = 0.25
    edge, curve = n.new("ShaderNodeLayerWeight"), n.new("ShaderNodeMapRange")
    edge.inputs["Blend"].default_value = 0.5
    curve.interpolation_type = "SMOOTHSTEP"
    curve.inputs["From Min"].default_value, curve.inputs["From Max"].default_value = 0.42, 1
    curve.inputs["To Min"].default_value, curve.inputs["To Max"].default_value = 0.035, 0.75
    links.new(edge.outputs["Facing"], curve.inputs["Value"])
    first, last = n.new("ShaderNodeMixShader"), n.new("ShaderNodeMixShader")
    links.new(curve.outputs[0], first.inputs["Fac"])
    links.new(through.outputs[0], first.inputs[1])
    links.new(body.outputs[0], first.inputs[2])
    last.inputs["Fac"].default_value = 0.045
    links.new(first.outputs[0], last.inputs[1])
    links.new(gloss.outputs[0], last.inputs[2])
    links.new(last.outputs[0], n.new("ShaderNodeOutputMaterial").inputs["Surface"])

    return m


# Metal under load: dark where little happens, orange where the force goes. The colour
# comes in steps, as a simulation draws it. Each place is (x, y, z, reach, strength) in the
# measures of the machine.
def heat(name, places):
    m, tree, s = _new(name)
    n, links = tree.nodes, tree.links
    where = n.new("ShaderNodeNewGeometry").outputs["Position"]
    total = None

    for x, y, z, reach, strength in places:
        far = n.new("ShaderNodeVectorMath")
        far.operation = "DISTANCE"
        far.inputs[1].default_value = (x, -y, z)
        links.new(where, far.inputs[0])
        fall = n.new("ShaderNodeMath")
        fall.operation = "MULTIPLY"
        fall.inputs[1].default_value = -1 / reach
        links.new(far.outputs["Value"], fall.inputs[0])
        grow = n.new("ShaderNodeMath")
        grow.operation = "EXPONENT"
        links.new(fall.outputs[0], grow.inputs[0])
        by = n.new("ShaderNodeMath")
        by.operation = "MULTIPLY_ADD"
        by.inputs[1].default_value = strength * 0.74
        links.new(grow.outputs[0], by.inputs[0])
        if total is None:
            by.inputs[2].default_value = 0
        else:
            links.new(total, by.inputs[2])
        total = by.outputs[0]

    ramp = n.new("ShaderNodeValToRGB")
    ramp.color_ramp.interpolation = "CONSTANT"
    steps = [(0.02, 0.014, 0.012), (0.05, 0.02, 0.01), (0.11, 0.028, 0.006), (0.22, 0.045, 0.004), (0.4, 0.085, 0.004), (0.62, 0.15, 0.006), (0.85, 0.27, 0.015), (1, 0.45, 0.05), (1, 0.68, 0.2)]
    e = ramp.color_ramp.elements
    while len(e) < len(steps):
        e.new(0.5)
    for i, colour in enumerate(steps):
        e[i].position, e[i].color = i / len(steps), (*colour, 1)
    links.new(total, ramp.inputs["Fac"])
    links.new(ramp.outputs["Color"], s.inputs["Base Color"])
    links.new(ramp.outputs["Color"], s.inputs["Emission Color"])
    glow = n.new("ShaderNodeMapRange")
    glow.inputs["From Min"].default_value, glow.inputs["From Max"].default_value = 0.2, 1
    glow.inputs["To Min"].default_value, glow.inputs["To Max"].default_value = 0, 1.5
    links.new(total, glow.inputs["Value"])
    links.new(glow.outputs[0], s.inputs["Emission Strength"])
    s.inputs["Roughness"].default_value = 0.45

    return m


# A pane of coloured light, brightest at the floor.
def pane(name, colour, most, top):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n, links = m.node_tree.nodes, m.node_tree.links
    n.clear()
    through, glow, mix = n.new("ShaderNodeBsdfTransparent"), n.new("ShaderNodeEmission"), n.new("ShaderNodeMixShader")
    glow.inputs["Color"].default_value = (*colour, 1)
    where, cut, r = n.new("ShaderNodeNewGeometry"), n.new("ShaderNodeSeparateXYZ"), n.new("ShaderNodeMapRange")
    r.interpolation_type = "SMOOTHERSTEP"
    r.inputs["From Min"].default_value, r.inputs["From Max"].default_value = 0, top
    r.inputs["To Min"].default_value, r.inputs["To Max"].default_value = most, most * 0.12
    links.new(where.outputs["Position"], cut.inputs[0])
    links.new(cut.outputs["Z"], r.inputs["Value"])
    links.new(r.outputs[0], mix.inputs["Fac"])
    links.new(through.outputs[0], mix.inputs[1])
    links.new(glow.outputs[0], mix.inputs[2])
    links.new(mix.outputs[0], n.new("ShaderNodeOutputMaterial").inputs["Surface"])

    return m


def palette():
    return {
        "round": steel("steel round the drum"),
        "plate": steel("steel plate", (0.03, 0.03, 9), 0.6, (0.2, 0.32)),
        "bright": steel("bright steel", (3, 3, 3), 0.7, (0.12, 0.2), 0.0),
        "grater": steel("grater steel", (0.03, 6, 0.03), 0.68, (0.22, 0.34)),
        "frame": paint("frame", (0.022, 0.022, 0.024), 0.4, coat=0.25),
        "deck": paint("deck", (0.03, 0.03, 0.032), 0.38, coat=0.2),
        "dark": paint("dark", (0.04, 0.04, 0.043), 0.36, 0.6, 0.04),
        "iron": paint("cast iron", (0.075, 0.073, 0.072), 0.46, 0.85, 0.3),
        "motor": paint("motor", (0.05, 0.051, 0.054), 0.42, 0.3, 0.1),
        "rubber": paint("rubber", (0.008, 0.008, 0.008), 0.55, 0, 0.05),
        "hole": paint("hole", (0.001, 0.001, 0.001), 0.9, 0, 0),
        "abrasive": abrasive("abrasive"),
        "orange": paint("orange", (1, 0.22, 0.006), 0.3, 0, 0, 0.6),
        "clear": clear("clear", 0.05, 0.08, 0.0, 0.3),
        "weld": steel("weld", (2, 2, 2), 0.35, (0.3, 0.5), 0.4),
    }
