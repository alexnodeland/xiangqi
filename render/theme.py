"""The studio's first theme as the render scripts' materials: what every board on the site shows to a reader without a
design of their own (docs/js/design.js), so the site's renders of the set show it too, in the same colours and
finishes the reader's own designs get (render/designs.json "default": a test holds it to design.js).

A part is known by its model's own name (a file, board-field-A.stl, or the object Blender makes of it, red-horse-text):
a filament slot and the inscription it carries, as data/studio.json's slots say. The table, the tile cream behind the
guide's piece views and the exploded piece's steel are not the studio's to colour, and keep the scripts' own.

    sys.path.insert(0, HERE); import theme
    ob.data.materials.append(theme.material(path) or M["white"])
"""

import json
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))
DESIGNS = json.load(open(os.path.join(HERE, "designs.json")))
# the design the scripts render in: the first theme, or another of designs.json's for a truth to measure against
# (XQ_DESIGN=strong blender -b -P render/anatomy.py); the site's originals are always the first theme's
DESIGN = os.environ.get("XQ_DESIGN", "default")
SLOTS = ["board1", "board2", "board3", "red1", "red2", "red3", "black1", "black2", "black3"]
BOARD_SLOT = {"body": 1, "field": 2, "lineage": 2, "guide": 2, "lines": 3, "numbers": 3, "talk": 3, "river": 3,
              "palace": 3}
PIECE_SLOT = {"body": 1, "disc": 2, "text": 2, "bottom": 2, "glyph": 3}
FEATURE_OF = {"text": "side", "bottom": "saying", "river": "river", "palace": "palace", "numbers": "numbers",
              "talk": "talk", "lineage": "lineage", "guide": "guide"}
BOARD_RE = re.compile(r"^board-(%s)(-[AB])?(\.\d+)?$" % "|".join(BOARD_SLOT))
PIECE_RE = re.compile(r"^(red|black)-[a-z]+-(%s)(\.\d+)?$" % "|".join(PIECE_SLOT))


def part_of(name):
    """(slot group, slot number, inscription or None) for a part the studio colours, by its model's name (a path or
    a file name is taken by its stem); None for anything else."""
    name = os.path.basename(name)
    if name.endswith(".stl"):
        name = name[:-4]
    m = BOARD_RE.match(name)
    if m:
        return "board", BOARD_SLOT[m.group(1)], FEATURE_OF.get(m.group(1))
    m = PIECE_RE.match(name)
    if m:
        return m.group(1), PIECE_SLOT[m.group(2)], FEATURE_OF.get(m.group(2))
    return None


def lin(h):
    """A hex colour in linear light, as Blender's base colour takes it."""
    c = [int(h[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


def finish(slot, design=None):
    """A slot's (linear colour, roughness, metalness) in a design (render/designs.json)."""
    hexa, rough, metal = DESIGNS[design or DESIGN][SLOTS.index(slot)]
    return lin(hexa), rough, metal


def material(name, design=None):
    """The material of a model part in the first theme (or another design), made once per scene and found again by
    its name (a script that starts a new scene, as animate.py does per loop, gets new ones); None for a part the
    studio doesn't colour."""
    import bpy

    p = part_of(name)
    if not p:
        return None
    design = design or DESIGN
    slot = "%s%d" % p[:2]
    key = "theme-%s-%s" % (design, slot)
    m = bpy.data.materials.get(key)
    if m is None:
        col, rough, metal = finish(slot, design)
        m = bpy.data.materials.new(key)
        m.use_nodes = True
        b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        b.inputs["Base Color"].default_value = (*col, 1)
        b.inputs["Roughness"].default_value = rough
        b.inputs["Metallic"].default_value = metal
    return m
