# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scikit-image", "pillow", "OpenEXR>=3.3"]
# ///
"""A shot's passes (render/passes.py) packed for the browser, and scored.

    uv run --script src/passes_pack.py SHOT DIR [--original IMAGE] [--q 92]

DIR is render/passes.py's folder for the shot, or src/story_posters.py's (the live renderer's passes,
src/live_passes.js). Writes docs/renders/<shot>/: the light passes as 8-bit WebP (x -> sqrt(x / (1 + x)), so the
bright end keeps its steps), the slot and inscription masks as lossless WebP (and the coverage, for a shot the site
lays on a flat colour or one that stands on the page with its alpha), the view transform as a LUT, and manifest.json;
then rebuilds the shot offline the way docs/js/renders.js does, in the script's own materials, the studio's first
theme and a strongly different design (with and without inscriptions left off), and scores each against the
renderer's own picture of it (CIEDE2000 mean and 95th percentile, SSIM), losslessly and from the shipped files; and
the script's materials against the site's own image of the shot (--original).
"""

import io
import json
import os
import sys

import numpy as np
import OpenEXR
from PIL import Image
from skimage.color import deltaE_ciede2000, rgb2lab
from skimage.metrics import structural_similarity

ROOT = os.getcwd()
SHOT, DIR = sys.argv[1], sys.argv[2]
ARGS = sys.argv[3:]
Q = int(ARGS[ARGS.index("--q") + 1]) if "--q" in ARGS else 92
ORIGINAL = ARGS[ARGS.index("--original") + 1] if "--original" in ARGS else None
OUT = os.path.join(ROOT, "docs", "renders", SHOT)
STUDIO = json.load(open(os.path.join(ROOT, "data", "studio.json")))
DESIGNS = json.load(open(os.path.join(ROOT, "render", "designs.json")))
SLOTS = ["board1", "board2", "board3", "red1", "red2", "red3", "black1", "black2", "black3"]
FEATURES = ["side", "saying", "river", "palace", "numbers", "talk", "lineage", "guide"]
ROUGH = (0.26, 0.5, 0.88)  # the glossy passes: the catalogue's extremes, and PLA Basic's own roughness
NAMES = {
    "Diffuse Direct": "DiffDir",
    "Diffuse Indirect": "DiffInd",
    "Diffuse Color": "DiffCol",
    "Glossy Direct": "GlossDir",
    "Glossy Indirect": "GlossInd",
    "Glossy Color": "GlossCol",
    "Environment": "Env",
    "Emission": "Emit",
    "Diffuse Light": "DiffDir",
    "Specular Light": "GlossDir",
    "Specular Color": "GlossCol",
}


def read_exr(path):
    out = {}
    with OpenEXR.File(path, separate_channels=True) as f:
        for part in f.parts:
            for name, ch in part.channels.items():
                bits = name.split(".")
                key = bits[-2] if len(bits) >= 2 else bits[0]
                out.setdefault(NAMES.get(key, key), {})[bits[-1]] = np.asarray(ch.pixels, dtype=np.float32)
    return {k: np.stack([c[x] for x in "RGBA" if x in c] or [c[x] for x in sorted(c)], -1) for k, c in out.items()}


def passes(path):
    p = read_exr(path)
    total = lambda *n: sum(p[k][..., :3] for k in n if k in p)  # noqa: E731
    c = p["Combined"]
    return {
        "alpha": c[..., 3:4] if c.shape[-1] == 4 else np.ones(c.shape[:2] + (1,), np.float32),
        "diff": total("DiffDir", "DiffInd"),
        "gloss": total("GlossDir", "GlossInd"),
        "gcol": p["GlossCol"][..., :3],
        "combined": p["Combined"][..., :3],
        "slots": np.concatenate([p["slots_" + g][..., :3] for g in ("board", "red", "black")], -1),
        "feat": np.concatenate([p["feat_" + g][..., :3] for g in "abc"], -1)[..., :8],
    }


class Lut:
    def __init__(self, png, meta):
        self.n, self.lo, self.hi = meta["n"], meta["lo"], meta["hi"]
        im = np.asarray(Image.open(png).convert("RGB")).astype(np.float64)[::-1] / 255.0
        self.t = im.reshape(self.n, self.n, self.n, 3)

    def __call__(self, lin):
        x = np.maximum(lin.astype(np.float64), 0)
        x1 = 2.0 ** (self.lo + (self.hi - self.lo) / (self.n - 1))
        s = (np.log2(np.maximum(x, x1)) - self.lo) / (self.hi - self.lo) * (self.n - 1)
        c = np.clip(np.where(x < x1, x / x1, s), 0, self.n - 1)
        i0 = np.minimum(np.floor(c).astype(int), self.n - 2)
        f = c - i0
        out = 0
        for db in (0, 1):
            for dg in (0, 1):
                for dr in (0, 1):
                    w = (
                        (f[..., 2:3] if db else 1 - f[..., 2:3])
                        * (f[..., 1:2] if dg else 1 - f[..., 1:2])
                        * (f[..., 0:1] if dr else 1 - f[..., 0:1])
                    )
                    out = out + w * self.t[i0[..., 2] + db, i0[..., 1] + dg, i0[..., 0] + dr]
        return np.clip(out, 0, 1)


def to8(x):
    return (np.clip(x, 0, 1) * 255 + 0.5).astype(np.uint8)


def enc(x):
    x = np.maximum(x, 0)
    return to8(np.sqrt(x / (1 + x)))


def dec(y):
    v = (y.astype(np.float32) / 255.0) ** 2
    return v / np.maximum(1 - v, 1e-4)


def lin(h):
    c = np.array([int(h[i : i + 2], 16) for i in (1, 3, 5)]) / 255.0
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


ORIG = {
    "cream": ((0.62, 0.47, 0.39), 0.6, 0.0),
    "brown": ((0.10, 0.055, 0.02), 0.5, 0.0),
    "white": ((0.74, 0.72, 0.67), 0.6, 0.0),
    "bronze": ((0.235, 0.175, 0.075), 0.45, 0.35),
    "black": ((0.018, 0.018, 0.02), 0.5, 0.0),
}


SCRIPT = json.load(open(os.path.join(DIR, "slots.json")))  # the script's own material for each slot it uses
FLAT = SCRIPT.get("flat")
# a still that stands on the page with its alpha (render/objects.py's): the browser keeps its coverage; it is scored
# laid on a ground like the page's light one
ALPHA = bool(SCRIPT.get("alpha"))
ON = FLAT or ("#d6c4b2" if ALPHA else None)


def slots_of(name):
    if name == "orig":
        first = [ORIG[n] for n in ("cream", "brown", "white", "bronze", "white", "black", "bronze", "black", "white")]
        return [tuple(SCRIPT["slots"][s]) if s in SCRIPT["slots"] else first[i] for i, s in enumerate(SLOTS)]
    return [(lin(h), r, m) for h, r, m in DESIGNS[name]]


OFF_SLOT = {f["id"]: f["off"] for f in STUDIO["features"]}


def masks_with(slots, feat, off):
    """The slot masks after the inscriptions left off move into the slot around them (docs/js/renders.js does the
    same): a board inscription from its slot to its off slot; a piece's (side, saying) from slot 2 to slot 1 of
    whichever side owns the pixel."""
    m = slots.copy()
    for i, f in enumerate(FEATURES):
        if f not in off:
            continue
        cov = feat[..., i]
        if f in ("side", "saying"):
            r2, k2 = m[..., 4], m[..., 7]
            wr = r2 / np.maximum(r2 + k2, 1e-6)
            m[..., 4] -= cov * wr
            m[..., 3] += cov * wr
            m[..., 7] -= cov * (1 - wr)
            m[..., 6] += cov * (1 - wr)
        else:
            s = {"river": 2, "palace": 2, "numbers": 2, "talk": 2, "lineage": 1, "guide": 1}[f]
            m[..., s] -= cov
            m[..., OFF_SLOT[f] - 1] += cov
    return np.clip(m, 0, 1)


def gloss_at(gl, rough):
    """The glossy light and colour at a roughness: piecewise linear between the passes at ROUGH (clamped at the ends,
    which are the catalogue's own extremes)."""
    r = float(np.clip(rough, ROUGH[0], ROUGH[-1]))
    k = 0 if r <= ROUGH[1] else 1
    t = (r - ROUGH[k]) / (ROUGH[k + 1] - ROUGH[k])
    return (1 - t) * gl[k]["gloss"] + t * gl[k + 1]["gloss"], (1 - t) * gl[k]["gcol"] + t * gl[k + 1]["gcol"]


def composite(base, gl, slots, off=()):
    """base: the diffuse light, the combined (for the table), the masks; gl: the glossy passes at ROUGH."""
    diff = base["diff"]
    m = masks_with(base["slots"], base["feat"], set(off))
    owned = np.clip(base["slots"].sum(-1, keepdims=True), 0, 1)
    out = (1 - owned) * base["combined"]
    for i, (alb, rough, metal) in enumerate(slots):
        w = m[..., i : i + 1]
        g, gc = gloss_at(gl, rough)
        a = np.asarray(alb, dtype=np.float32)
        out = out + w * (a * diff * (1 - metal) + g * ((1 - metal) * gc + metal * a))
    return out


def score(a, b):
    de = deltaE_ciede2000(rgb2lab(a / 255.0), rgb2lab(b / 255.0))
    return {
        "dE_mean": round(float(de.mean()), 2),
        "dE_p95": round(float(np.percentile(de, 95)), 2),
        "ssim": round(float(structural_similarity(a, b, channel_axis=2, data_range=255)), 4),
    }


def webp(arr, lossless=False):
    b = io.BytesIO()
    Image.fromarray(arr).save(b, "WEBP", lossless=lossless, quality=Q, method=6, exact=lossless)
    return b.getvalue()


def load8(path, size=None):
    im = Image.open(path)
    if im.mode == "RGBA" and ON:  # laid on the flat colour as src/site_assets.py lays it (or, scored, on a ground)
        bg = Image.new("RGBA", im.size, ON)
        im = Image.alpha_composite(bg, im)
    im = im.convert("RGB")
    return np.asarray(im.resize(size, Image.LANCZOS) if size and im.size != size else im)


def view(lin, alpha):
    """Blender's view transform; for a shot laid on a flat colour, the coverage unpremultiplied and laid on it, in
    display values as src/site_assets.py does."""
    if not ON:
        return to8(lut(lin))
    a = np.clip(alpha, 0, 1)
    c = lut(lin / np.maximum(a, 1e-4))
    return to8(c * a + np.array([int(ON[i : i + 2], 16) for i in (1, 3, 5)]) / 255.0 * (1 - a))


def despeck(a, r=4):
    """Coverage only near the object (src/objects_web.py's): the denoiser's specks of alpha across the frame go."""
    m = a > 0.5
    for axis in (0, 1):
        n = m.copy()
        for d in range(1, r + 1):
            n |= np.roll(m, d, axis) | np.roll(m, -d, axis)
        m = n
    return a * m


# the passes at each glossy roughness; the diffuse light is their mean (it hardly moves with the gloss)
def live_passes():
    """The live renderer's passes (src/live_passes.js, by src/story_posters.py): PNGs already in the shipped 8 bits."""
    u8 = lambda n: np.asarray(Image.open(os.path.join(DIR, n)).convert("RGB"))  # noqa: E731
    def cat(names, k):
        return np.concatenate([u8(n) for n in names], -1)[..., :k].astype(np.float32) / 255

    common = {
        "alpha": u8("L-alpha.png")[..., :1].astype(np.float32) / 255,
        "diff": dec(u8("L-diff.png")),
        "combined": dec(u8("L-bg.png")),
        "slots": cat(["L-slots-%s.png" % g for g in ("board", "red", "black")], 9),
        "feat": cat(["L-feat-%s.png" % g for g in "abc"], 8),
    }
    return [dict(common, gloss=dec(u8("L-gloss-%.2f.png" % r)), gcol=dec(u8("L-gcol-%.2f.png" % r))) for r in ROUGH]


LIVE = os.path.exists(os.path.join(DIR, "L-bg.png"))
gl = live_passes() if LIVE else [passes(os.path.join(DIR, "%s-passes-r%.2f.exr" % (SHOT, r))) for r in ROUGH]
base = dict(gl[0])
base["diff"] = sum(g["diff"] for g in gl) / len(gl)
meta = json.load(open(os.path.join(DIR, "lut.json")))
lut = Lut(os.path.join(DIR, "lut.png"), meta)
h, w = base["diff"].shape[:2]
TAGS = ["lo", "mid", "hi"]

# --- the files ---------------------------------------------------------------------------------------------------
os.makedirs(OUT, exist_ok=True)
files = {"diff.webp": webp(enc(base["diff"])), "bg.webp": webp(enc(base["combined"]))}
if ALPHA:
    base["alpha"] = despeck(base["alpha"][..., 0])[..., None]
if FLAT or ALPHA:
    files["alpha.webp"] = webp(to8(np.repeat(base["alpha"], 3, -1)), lossless=True)
for tag, g in zip(TAGS, gl):
    files["gloss-%s.webp" % tag] = webp(enc(g["gloss"]))
    files["gcol-%s.webp" % tag] = webp(enc(g["gcol"]))
sl, ft = to8(base["slots"]), to8(np.concatenate([base["feat"], np.zeros((h, w, 1), np.float32)], -1))
for j, g in enumerate(("board", "red", "black")):
    files["slots-%s.webp" % g] = webp(sl[..., 3 * j : 3 * j + 3], lossless=True)
for j in range(3):
    files["feat-%s.webp" % "abc"[j]] = webp(ft[..., 3 * j : 3 * j + 3], lossless=True)
files["lut.png"] = open(os.path.join(DIR, "lut.png"), "rb").read()
for name, data in files.items():
    open(os.path.join(OUT, name), "wb").write(data)
manifest = {
    "shot": SHOT,
    "w": w,
    "h": h,
    "rough": list(ROUGH),
    "encoding": "sqrt(x / (1 + x)), 8 bits",
    "lut": {k: meta[k] for k in ("n", "lo", "hi")},
    "slots": SLOTS,
    "features": FEATURES,
    "flat": FLAT,
    "key": SCRIPT.get("key"),
    "alpha": ALPHA,
    "bytes": {k: len(v) for k, v in files.items()},
}
manifest["bytes"]["total"] = sum(len(v) for v in files.values())
if ALPHA:  # a pixel the object covers wholly, nearest the middle: renders.js checks the composite drew it
    ys, xs = np.nonzero(base["alpha"][..., 0] >= 0.999)
    i = int(np.argmin((ys - h / 2) ** 2 + (xs - w / 2) ** 2))
    manifest["probe"] = [int(xs[i]), int(ys[i])]
json.dump(manifest, open(os.path.join(OUT, "manifest.json"), "w"), indent=1)
open(os.path.join(OUT, "manifest.json"), "a").write("\n")

# --- the scores ----------------------------------------------------------------------------------------------------
back = {k: np.asarray(Image.open(io.BytesIO(v)).convert("RGB")) for k, v in files.items() if k.endswith(".webp")}
base2 = {
    "diff": dec(back["diff.webp"]),
    "combined": dec(back["bg.webp"]),
    "slots": np.concatenate([back["slots-%s.webp" % g] for g in ("board", "red", "black")], -1).astype(np.float32)
    / 255,
    "feat": np.concatenate([back["feat-%s.webp" % g] for g in "abc"], -1)[..., :8].astype(np.float32) / 255,
    "alpha": back["alpha.webp"][..., :1].astype(np.float32) / 255 if FLAT or ALPHA else base["alpha"],
}
gl2 = [{"gloss": dec(back["gloss-%s.webp" % t]), "gcol": dec(back["gcol-%s.webp" % t])} for t in TAGS]
res = {"shot": SHOT, "size": [w, h], "bytes": manifest["bytes"]}
truth = {
    d: load8(os.path.join(DIR, "%s-orig%s.png" % (SHOT, "" if d == "orig" else "-" + d)))
    for d in ("orig", "default", "strong")
}
A, A2 = base["alpha"], base2["alpha"]
res["closure (script's materials vs its render)"] = score(view(composite(base, gl, slots_of("orig")), A), truth["orig"])
# a roughness between the passes, against a pass rendered at it (if there is one: --rough 0.36 etc.)
for r in (0.36, 0.7):
    p = os.path.join(DIR, "%s-passes-r%.2f.exr" % (SHOT, r))
    if os.path.exists(p):
        held = passes(p)
        flat = [(a, r, 0.0) for a, _, _ in slots_of("orig")]
        res["roughness %.2f from the blend vs its own pass" % r] = score(
            view(composite(base, gl, flat), A), view(composite(base, [held, held, held], flat), A)
        )
for d in ("orig", "default", "strong"):
    lossless = view(composite(base, gl, slots_of(d)), A)
    shipped = view(composite(base2, gl2, slots_of(d)), A2)
    Image.fromarray(shipped).save(os.path.join(DIR, "a-%s.png" % d))
    res["%s vs Cycles, lossless" % d] = score(lossless, truth[d])
    res["%s vs Cycles, shipped" % d] = score(shipped, truth[d])
if ORIGINAL:  # the site's own image of the shot (the script's materials)
    res["script's materials, shipped, vs the site's original"] = score(
        view(composite(base2, gl2, slots_of("orig")), A2), load8(ORIGINAL, (w, h))
    )
# inscriptions left off: the strong design with all of them off, against Blender's render of exactly that
off = view(composite(base2, gl2, slots_of("strong"), off=FEATURES), A2)
Image.fromarray(off).save(os.path.join(DIR, "a-strong-off.png"))
if os.path.exists(os.path.join(DIR, "%s-orig-strong-off.png" % SHOT)):
    res["strong, every inscription off, shipped, vs Cycles"] = score(
        off, load8(os.path.join(DIR, "%s-orig-strong-off.png" % SHOT))
    )
json.dump(res, open(os.path.join(DIR, "scores.json"), "w"), indent=1)
print(json.dumps(res, indent=1))
