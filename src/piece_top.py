"""A piece's top as it prints: its glyph inlaid flush in its disc, the two filling the body's 1 mm recess.

One construction for the released pieces (src/pieces.py) and the studio's other sets of tops (src/top_sets.py), so
every top the site offers is made, checked and meshed the same way. FreeCAD only (Part, MeshPart).
"""

import math

import FreeCAD as App
import MeshPart
import Part

V = App.Vector


def top_parts(data, recess_r, recess_z, z1, check, tag):
    """The glyph (src/glyphs.py's polygons, mm, centered) extruded from the recess floor to the top face, and the disc:
    the recess's cylinder less the glyph. Checks that the two fill the recess exactly, that the glyph keeps 1 mm inside
    the disc's edge and that both are valid solids. Returns (glyph, disc)."""
    faces = []
    for poly in data["polygons"]:
        outer = Part.Face(Part.makePolygon([V(x, y, recess_z) for x, y in poly["coordinates"][0]]))
        for hole in poly["coordinates"][1:]:
            outer = outer.cut(Part.Face(Part.makePolygon([V(x, y, recess_z) for x, y in hole])))
        faces.extend(outer.Faces)
    glyph = Part.makeCompound([f.extrude(V(0, 0, z1 - recess_z)) for f in faces])
    glyph = glyph.Solids[0].fuse(glyph.Solids[1:]) if len(glyph.Solids) > 1 else glyph.Solids[0]
    disc = Part.makeCylinder(recess_r, z1 - recess_z, V(0, 0, recess_z)).cut(glyph)
    full = math.pi * recess_r ** 2 * (z1 - recess_z)
    check("top_fills_recess: " + tag, abs(disc.Volume + glyph.Volume - full) < 0.01,
          "glyph %.2f + disc %.2f vs %.2f mm3" % (glyph.Volume, disc.Volume, full))
    check("top_glyph_inside_disc: " + tag, glyph.BoundBox.DiagonalLength > 5 and all(
        math.hypot(v.X, v.Y) < recess_r - 1.0 for v in glyph.Vertexes), data["what"])
    check("top_valid: " + tag, glyph.isValid() and disc.isValid())
    return glyph, disc


def mesh_of(shape, fine=False):
    """The print's mesh of a part: 0.02 mm from the true surface (0.01 fine)."""
    return MeshPart.meshFromShape(Shape=shape, LinearDeflection=0.01 if fine else 0.02,
                                  AngularDeflection=0.2 if fine else 0.35, Relative=False)
