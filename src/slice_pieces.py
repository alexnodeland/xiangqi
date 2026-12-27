"""A piece as it is printed: its parts cut at the two print pauses into the three sections the printer makes, each cut
face as a cut through the print really looks (for the site's explode: render/export_glb.py --only sliced).

    uv run --script src/slice_pieces.py [--root CHECKOUT] [--out DIR] [--kinds chariot]

The pieces print top face down (print z = Z1 - z here), and pause twice (src/pieces.py PIECE_PAUSES): at 2.6 mm to drop
the steel disc into its pocket, at 8.6 mm to drop the magnet into its own. So the printer makes three sections: the top
face to 2.6 (section 1, the disc's pocket open in it), 2.6 to 8.6 (section 2, the magnet's pocket open in it), and the
0.4 mm cap (section 3, the underside's saying inlaid in it). Every part (the body and each color inlay) is cut by the
same planes and keeps its own name and color, so each section keeps its inlays fused inside it, as printed.

A cut face shows what a cut through the print shows (the pieces' 0.2 mm process, out/x2d/process-0.2.json): four wall
loops of 0.22 mm as a solid ring at every perimeter (the outside and each pocket's mouth), the 15 % grid infill inside
them at 45 degrees as lines standing proud of a floor RELIEF below them, and solid where the print is solid: the
layers that bridge over the disc after the first pause, and the shell under the bottom face, where the second pause
falls. A color inlay's cut is a flat cap.
"""
# /// script
# dependencies = ["numpy", "scipy", "trimesh==4.5.3", "shapely", "mapbox-earcut", "networkx", "rtree"]
# ///

import os
import sys

import numpy as np
import trimesh
from shapely import affinity
from shapely.geometry import LineString, Point
from shapely.ops import unary_union

argv = sys.argv[1:]


def arg(k, d=None):
    return argv[argv.index(k) + 1] if k in argv else d


ROOT = os.path.abspath(arg("--root", os.getcwd()))
VAR = os.path.join(ROOT, "out", "pieces", "variants")
OUT = arg("--out", os.path.join(os.getcwd(), "out", "pieces", "slices"))
KINDS = arg("--kinds", "chariot").split(",")
os.makedirs(OUT, exist_ok=True)

# src/pieces.py: the piece's own measures (z here: the top face at Z1, print z = Z1 - z)
Z0, Z1 = -4.5, 4.5
PAUSES = (2.6, 8.6)  # print z: PIECE_PAUSES, the steel discs then the magnets
CUTS = [Z1 - p for p in PAUSES]  # 1.9, -4.1
WDISC_D, MAG_R = 13.2, 2.1  # src/pieces.py WDISC_D and POCKET_R (the sealed magnet's pocket)
WALL = 4 * 0.22  # four wall loops of 0.22 mm
INFILL_W, INFILL_DENSITY, INFILL_ANGLE = 0.22, 0.15, 45.0
SPACING = 2 * INFILL_W / INFILL_DENSITY  # a grid lays lines both ways: each way at this pitch gives the density
RELIEF = 0.45  # how far the floor between infill lines lies below a cut face
EPS = 0.004


def grid(region):
    """The grid infill clipped to a region: lines at +-45 degrees, INFILL_W wide, SPACING apart."""
    if region.is_empty:
        return region
    x0, y0, x1, y1 = region.bounds
    c, r = ((x0 + x1) / 2, (y0 + y1) / 2), max(x1 - x0, y1 - y0)
    lines = []
    for ang in (INFILL_ANGLE, -INFILL_ANGLE):
        for k in np.arange(-r, r + SPACING, SPACING):
            ln = LineString([(c[0] - r, c[1] + k), (c[0] + r, c[1] + k)])
            lines.append(affinity.rotate(ln, ang, origin=c).buffer(INFILL_W / 2, cap_style=2))
    return unary_union(lines).intersection(region)


def section_polygon(mesh, z):
    """The mesh's cross-section at height z, as shapely polygons in x-y."""
    s = mesh.section(plane_origin=[0, 0, z], plane_normal=[0, 0, 1])
    if s is None:
        return None
    planar, T = s.to_planar(to_2D=np.eye(4))  # the plane is horizontal: x-y kept as they are
    polys = [p for p in planar.polygons_full if p.area > 1e-4]
    return unary_union(polys) if polys else None


def prism(poly, z_lo, z_hi):
    """A polygon extruded between two heights, as a trimesh."""
    if poly is None or poly.is_empty:
        return None
    parts = [poly] if poly.geom_type == "Polygon" else list(poly.geoms)
    meshes = [trimesh.creation.extrude_polygon(p, z_hi - z_lo) for p in parts if p.area > 1e-5]
    if not meshes:
        return None
    m = trimesh.util.concatenate(meshes)
    m.apply_translation([0, 0, z_lo])
    return m


def slab(mesh, lo, hi):
    """The part of a mesh between two heights, capped flat at each cut (a cut beyond the mesh is no cut)."""
    m = mesh
    zmin, zmax = mesh.bounds[:, 2]
    if lo is not None and lo > zmin + 1e-6:
        m = m.slice_plane([0, 0, lo], [0, 0, 1], cap=True)
    if m is not None and len(m.faces) and hi is not None and hi < zmax - 1e-6:
        m = m.slice_plane([0, 0, hi], [0, 0, -1], cap=True)
    return m if m is not None and len(m.faces) else None


def body_sections(body):
    """The body's three sections, each cut face with its walls and infill (relief) or its solid shell."""
    c1, c2 = CUTS  # 1.9 (the disc pause), -4.1 (the magnet pause)
    # the faces at the first pause, from each side: section 1's underside (the disc's pocket open in it) and
    # section 2's top (the magnet's pocket open; the first layers after the pause bridge solid over the disc)
    p1 = section_polygon(body, c1 + EPS)
    p2 = section_polygon(body, c1 - EPS)
    walls1, core1 = p1.difference(p1.buffer(-WALL)), p1.buffer(-WALL)
    walls2, core2 = p2.difference(p2.buffer(-WALL)), p2.buffer(-WALL)
    bridge = core2.intersection(Point(0, 0).buffer(WDISC_D / 2 + WALL, 128))
    face1 = unary_union([walls1, grid(core1)])
    face2 = unary_union([walls2, bridge, grid(core2.difference(bridge))])
    s1 = slab(body, c1 + RELIEF, None)
    s1 = trimesh.util.concatenate([s1, prism(face1, c1, c1 + RELIEF)])
    s2 = slab(body, c2 + EPS, c1 - RELIEF)
    s2 = trimesh.util.concatenate([s2, prism(face2, c1 - RELIEF, c1)])
    # the second pause falls in the shell under the bottom face: solid both sides, the magnet's pocket open above
    s3 = slab(body, None, c2 - EPS)
    return [s1, s2, s3]


def part_sections(mesh):
    c1, c2 = CUTS
    return [slab(mesh, c1, None), slab(mesh, c2 + EPS, c1), slab(mesh, None, c2 - EPS)]


for side in ("red", "black"):
    for kind in KINDS:
        name = "%s-%s" % (side, kind)
        for part in ("body", "text", "disc", "glyph", "bottom"):
            path = os.path.join(VAR, "%s-%s.stl" % (name, part))
            mesh = trimesh.load(path, force="mesh")
            secs = body_sections(mesh) if part == "body" else part_sections(mesh)
            for k, sm in enumerate(secs, 1):
                if sm is None or not len(sm.faces):
                    continue
                dst = os.path.join(OUT, "%s-%s-s%d.stl" % (name, part, k))
                sm.export(dst)
                zs = sm.bounds[:, 2]
                print("%-34s %6d faces  z %.2f..%.2f" % (os.path.basename(dst), len(sm.faces), zs[0], zs[1]))
print("pauses (print z):", PAUSES, "cuts (z):", CUTS, "infill pitch %.2f mm" % SPACING, "walls %.2f mm" % WALL)
