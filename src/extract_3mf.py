"""Extract each part of the original 3MF's objects to binary STL, in the object's frame.

Usage: python3 -I src/extract_3mf.py ref/unz ref/parts
Reads 3D/3dmodel.model (components + transforms) and Metadata/model_settings.config (part names, extruders).
Writes <out>/<ObjectName>__<PartName>__e<extruder>.stl and <out>/index.json.
"""
import json
import os
import re
import struct
import sys
import xml.etree.ElementTree as ET

NS = {"m": "http://schemas.microsoft.com/3dmanufacturing/core/2015/02",
      "p": "http://schemas.microsoft.com/3dmanufacturing/production/2015/06"}
P = "{%s}" % NS["p"]

src, out = sys.argv[1], sys.argv[2]
WANT = {"147", "148", "149", "150", "154", "155", "156", "77", "146"}

def tf(s):
    v = [float(x) for x in s.split()]
    # 3MF: m00 m01 m02 m10 m11 m12 m20 m21 m22 m30 m31 m32 (row vectors)
    return v

def apply(t, x, y, z):
    return (x*t[0] + y*t[3] + z*t[6] + t[9], x*t[1] + y*t[4] + z*t[7] + t[10], x*t[2] + y*t[5] + z*t[8] + t[11])

settings = ET.parse(os.path.join(src, "Metadata/model_settings.config")).getroot()
names, parts = {}, {}
for o in settings.findall("object"):
    meta = {m.get("key"): m.get("value") for m in o.findall("metadata")}
    names[o.get("id")] = meta.get("name")
    for p in o.findall("part"):
        pm = {m.get("key"): m.get("value") for m in p.findall("metadata")}
        parts[(o.get("id"), p.get("id"))] = (pm.get("name"), pm.get("extruder") or meta.get("extruder"))

root = ET.parse(os.path.join(src, "3D/3dmodel.model")).getroot()
cache = {}
def mesh(path, oid):
    if path not in cache:
        r = ET.parse(os.path.join(src, path.lstrip("/"))).getroot()
        d = {}
        for ob in r.iter("{%s}object" % NS["m"]):
            m = ob.find("m:mesh", NS)
            if m is None: continue
            vs = [(float(v.get("x")), float(v.get("y")), float(v.get("z"))) for v in m.find("m:vertices", NS)]
            ts = [(int(t.get("v1")), int(t.get("v2")), int(t.get("v3"))) for t in m.find("m:triangles", NS)]
            d[ob.get("id")] = (vs, ts)
        cache[path] = d
    return cache[path][oid]

def write_stl(fn, vs, ts):
    with open(fn, "wb") as f:
        f.write(b"\0" * 80 + struct.pack("<I", len(ts)))
        for a, b, c in ts:
            f.write(struct.pack("<3f", 0, 0, 0))
            for i in (a, b, c): f.write(struct.pack("<3f", *vs[i]))
            f.write(b"\0\0")

index = []
for ob in root.find("m:resources", NS).findall("m:object", NS):
    oid = ob.get("id")
    if oid not in WANT: continue
    for c in ob.find("m:components", NS).findall("m:component", NS):
        cid, path = c.get("objectid"), c.get(P + "path")
        t = tf(c.get("transform", "1 0 0 0 1 0 0 0 1 0 0 0"))
        vs, ts = mesh(path, cid)
        vs = [apply(t, *v) for v in vs]
        pname, ext = parts.get((oid, cid), ("part" + cid, "?"))
        safe = re.sub(r"[^A-Za-z0-9_]+", "_", pname).strip("_")
        fn = "%s__%s__e%s.stl" % (names[oid], safe, ext)
        write_stl(os.path.join(out, fn), vs, ts)
        xs, ys, zs = zip(*vs)
        index.append({"object": names[oid], "oid": oid, "part": pname, "extruder": ext, "file": fn, "tris": len(ts),
                      "min": [min(xs), min(ys), min(zs)], "max": [max(xs), max(ys), max(zs)]})
json.dump(index, open(os.path.join(out, "index.json"), "w"), indent=1)
for e in index:
    print("%-10s %-22s e%s %6d tris  min %s max %s" % (e["object"], e["part"], e["extruder"], e["tris"],
          [round(v, 2) for v in e["min"]], [round(v, 2) for v in e["max"]]))
