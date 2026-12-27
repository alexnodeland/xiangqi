"""Write a single-plate 3MF that Bambu Studio opens with every part's filament already assigned.

Mirrors the structure Bambu Studio itself writes (see ref/unz from Josh-3D's project):
one object per piece, one mesh part per color region, extruder per part in
Metadata/model_settings.config. No project_settings.config: Bambu Studio keeps
whatever printer and filaments are selected (the X2D), so nothing is forced on it.
A file with hardware sealed in carries its print pauses (Metadata/custom_gcode_per_layer.xml), so they are in the file
and not left to the person's memory: a print whose pauses are missed seals its pockets empty.

Pure Python (zipfile + xml), so it runs inside freecadcmd or plain python3.
"""

import html
import re
import uuid
import zipfile
from xml.sax.saxutils import quoteattr

CORE = "http://schemas.microsoft.com/3dmanufacturing/core/2015/02"
PROD = "http://schemas.microsoft.com/3dmanufacturing/production/2015/06"
REL_MODEL = "http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"

IDENTITY = (1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0)
# 180 degrees about X: the piece's top face goes onto the bed, as in the original project
FLIP_X = (1, 0, 0, 0, -1, 0, 0, 0, -1, 0, 0, 0)

PAUSE_GCODE = "M400 U1"  # every Bambu printer's pause (machine_pause_gcode)
# At each pause the bed drops 50 mm, so there is room to reach in, and comes back to 0.4 mm above the layer about to
# print, where the slicer's own next moves take over (Alex, 2026-12-26). Both heights are written out, never relative:
# a relative return from a Z that moved during the pause would drive the bed into the nozzle. The two feed rates
# differ because the slicer deletes a feed rate that repeats the one before it.
PAUSE_DROP, PAUSE_BACK = 50.0, 0.4
PAUSE_FEEDS = (900, 600)  # mm/min: down at 15 mm/s, back up at 10 (the X2D's Z tops out at 20)
MIN_HEIGHT = 180.0  # the shortest Bambu printer's build height (A1 mini): every drop must stay under it


def pause_gcode(top_z):
    """The G-code run before the layer that tops out at top_z: drop the bed, pause, bring it back. The nozzle is at
    the last layer's top when it starts (top_z less one layer) and leaves it just above the layer about to print."""
    down, back = round(top_z + PAUSE_DROP, 4), round(top_z + PAUSE_BACK, 4)
    assert down < MIN_HEIGHT, "a pause at %g mm would drop the bed past %g mm" % (top_z, MIN_HEIGHT)
    return "\n".join(("; xiangqi pause: the bed drops %g mm, so there is room to reach in" % PAUSE_DROP,
                      "M400", "G1 Z%g F%d" % (down, PAUSE_FEEDS[0]), PAUSE_GCODE,
                      "G1 Z%g F%d" % (back, PAUSE_FEEDS[1]), "M400", "; xiangqi pause: done"))


def pauses_xml(heights, layer):
    """Bambu Studio's per-layer block with a pause at the first layer above each height: a pause runs before its
    layer prints, so each pocket is open and whole when the printer stops. Each is a custom G-code (type 4), which
    the slicer writes out as it stands; a plain pause (type 1) runs the printer's own pause G-code, with no room made.
    """
    def attr(text):
        return html.escape(text, quote=True).replace("\n", "&#10;")
    tops = [round(z + layer, 4) for z in sorted(heights)]
    rows = "".join('<layer top_z="%g" type="4" extruder="1" color="" extra="%s" gcode="%s"/>\n'
                   % (t, attr(pause_gcode(t)), attr(pause_gcode(t))) for t in tops)
    return ('<?xml version="1.0" encoding="utf-8"?>\n<custom_gcodes_per_layer>\n<plate>\n<plate_info id="1"/>\n'
            + rows + '<mode value="MultiAsSingle"/>\n</plate>\n</custom_gcodes_per_layer>\n')


def _u():
    return str(uuid.uuid4())


def _tf(t):
    return " ".join("%.9g" % v for v in t)


def _mesh_xml(oid, verts, tris):
    out = ['  <object id="%d" p:UUID="%s" type="model">\n   <mesh>\n    <vertices>\n' % (oid, _u())]
    out.extend('     <vertex x="%.5f" y="%.5f" z="%.5f"/>\n' % v for v in verts)
    out.append("    </vertices>\n    <triangles>\n")
    out.extend('     <triangle v1="%d" v2="%d" v3="%d"/>\n' % t for t in tris)
    out.append("    </triangles>\n   </mesh>\n  </object>\n")
    return "".join(out)


def pauses_in(path):
    """The pauses a 3MF carries: [(top_z, G-code)], in layer order; [] when it has none."""
    with zipfile.ZipFile(path) as z:
        if "Metadata/custom_gcode_per_layer.xml" not in z.namelist():
            return []
        xml = z.read("Metadata/custom_gcode_per_layer.xml").decode("utf-8")
    rows = re.findall(r'<layer top_z="([\d.]+)" type="4"[^>]* gcode="([^"]*)"', xml)
    return [(float(t), html.unescape(g)) for t, g in rows]


def write(path, objects, plate_name="Plate 1", title="", designer="", pauses=(), layer=None):
    """objects: [{name, transform(12), parts: [{name, extruder, verts, tris}], settings: {key: value}}].

    transform is the 3MF row-major 3x4 placing the object on the bed (use FLIP_X + translation). pauses: the print
    heights a print stops at, each on the first layer above it at the file's layer height (pauses_xml()).
    """
    assert not pauses or layer, "a file's pauses need the layer height it prints at"
    next_id = 1
    model_files, comp_xml, build_xml, settings_xml, plate_xml, assemble_xml = [], [], [], [], [], []
    for k, ob in enumerate(objects, start=1):
        fname = "3D/Objects/object_%d.model" % k
        body, comps, parts_cfg = [], [], []
        for part in ob["parts"]:
            pid = next_id
            next_id += 1
            body.append(_mesh_xml(pid, part["verts"], part["tris"]))
            comps.append('    <component p:path="/%s" objectid="%d" p:UUID="%s" transform="%s"/>\n'
                         % (fname, pid, _u(), _tf(IDENTITY)))
            parts_cfg.append(
                '    <part id="%d" subtype="normal_part">\n'
                '      <metadata key="name" value=%s/>\n'
                '      <metadata key="matrix" value="1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1"/>\n'
                '      <metadata key="extruder" value="%d"/>\n'
                '    </part>\n' % (pid, quoteattr(part["name"]), part["extruder"]))
        oid = next_id
        next_id += 1
        model_files.append((fname, (
            '<?xml version="1.0" encoding="UTF-8"?>\n'
            '<model unit="millimeter" xml:lang="en-US" xmlns="%s" xmlns:p="%s" requiredextensions="p">\n'
            ' <metadata name="BambuStudio:3mfVersion">1</metadata>\n'
            ' <resources>\n%s </resources>\n <build/>\n</model>\n') % (CORE, PROD, "".join(body))))
        comp_xml.append('  <object id="%d" p:UUID="%s" type="model">\n   <components>\n%s   </components>\n'
                        '  </object>\n'
                        % (oid, _u(), "".join(comps)))
        tf = _tf(ob["transform"])
        build_xml.append('  <item objectid="%d" p:UUID="%s" transform="%s" printable="1"/>\n' % (oid, _u(), tf))
        extra = "".join('    <metadata key=%s value=%s/>\n' % (quoteattr(k), quoteattr(v))
                        for k, v in ob.get("settings", {}).items())  # per-object overrides, e.g. infill
        settings_xml.append('  <object id="%d">\n    <metadata key="name" value=%s/>\n'
                            '    <metadata key="extruder" value="%d"/>\n%s%s  </object>\n'
                            % (oid, quoteattr(ob["name"]), ob["parts"][0]["extruder"], extra, "".join(parts_cfg)))
        plate_xml.append('    <model_instance>\n      <metadata key="object_id" value="%d"/>\n'
                         '      <metadata key="instance_id" value="0"/>\n'
                         '      <metadata key="identify_id" value="%d"/>\n    </model_instance>\n' % (oid, 1000 + k))
        assemble_xml.append('   <assemble_item object_id="%d" instance_id="0" transform="%s" offset="0 0 0"/>\n'
                            % (oid, tf))

    meta = "".join(' <metadata name="%s">%s</metadata>\n' % kv for kv in [
        ("Application", "BambuStudio-01.10.01.50"), ("BambuStudio:3mfVersion", "1"),
        ("Title", title), ("Designer", designer)])
    main = ('<?xml version="1.0" encoding="UTF-8"?>\n'
            '<model unit="millimeter" xml:lang="en-US" xmlns="%s" xmlns:p="%s" '
            'xmlns:BambuStudio="http://schemas.bambulab.com/package/2021" requiredextensions="p">\n'
            '%s <resources>\n%s </resources>\n <build p:UUID="%s">\n%s </build>\n</model>\n'
            % (CORE, PROD, meta, "".join(comp_xml), _u(), "".join(build_xml)))
    rels = ('<?xml version="1.0" encoding="UTF-8"?>\n'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n%s</Relationships>\n'
            % "".join(' <Relationship Target="/%s" Id="rel-%d" Type="%s"/>\n' % (f, i, REL_MODEL)
                      for i, (f, _) in enumerate(model_files, start=1)))
    settings = ('<?xml version="1.0" encoding="UTF-8"?>\n<config>\n%s  <plate>\n'
                '    <metadata key="plater_id" value="1"/>\n    <metadata key="plater_name" value=%s/>\n'
                '    <metadata key="locked" value="false"/>\n%s  </plate>\n  <assemble>\n%s  </assemble>\n</config>\n'
                % ("".join(settings_xml), quoteattr(plate_name), "".join(plate_xml), "".join(assemble_xml)))
    ctypes = ('<?xml version="1.0" encoding="UTF-8"?>\n'
              '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">\n'
              ' <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>\n'
              ' <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>\n'
              ' <Default Extension="png" ContentType="image/png"/>\n</Types>\n')
    root_rels = ('<?xml version="1.0" encoding="UTF-8"?>\n'
                 '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n'
                 ' <Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="%s"/>\n</Relationships>\n' % REL_MODEL)
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", ctypes)
        z.writestr("_rels/.rels", root_rels)
        z.writestr("3D/3dmodel.model", main)
        z.writestr("3D/_rels/3dmodel.model.rels", rels)
        for fname, xml in model_files:
            z.writestr(fname, xml)
        z.writestr("Metadata/model_settings.config", settings)
        if pauses:
            z.writestr("Metadata/custom_gcode_per_layer.xml", pauses_xml(pauses, layer))
