# render-3d render.py <scene> <file.png> <width> <samples>
import math
import os
import sys
import time

import bpy
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import scenes  # noqa: E402

name, out, width, samples = sys.argv[-4], sys.argv[-3], int(sys.argv[-2]), int(sys.argv[-1])

bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene
S.render.engine = "CYCLES"
S.cycles.samples, S.cycles.use_denoising = samples, True
S.cycles.max_bounces, S.cycles.transparent_max_bounces = 8, 32
S.cycles.sample_clamp_indirect = 6
S.render.film_transparent = True
S.view_settings.view_transform = "AgX"
S.view_settings.look = "AgX - Medium High Contrast"
S.render.image_settings.file_format, S.render.image_settings.color_mode = "PNG", "RGBA"

height = scenes.make(name, S)
S.render.resolution_x, S.render.resolution_y = width, round(width * height)
S.render.filepath = os.path.abspath(out)
start = time.time()
bpy.ops.render.render(write_still=True)
print("RENDERED %s in %.0f s" % (name, time.time() - start))
