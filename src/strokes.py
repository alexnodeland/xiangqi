"""A form's ink cut into the strokes a hand writes, for the site's writing (src/forms.py uses this; numpy, scipy,
scikit-image, shapely and pillow come with its uv metadata).

Each stroke is three things, all in sheet units (y down):
  median   its center line, from where it starts to where it ends, in the direction it is written;
  region   its own part of the form's ink (with a margin around the ink, never into another stroke's), as polygons;
  pens     its median in pieces, each with a width: a round-capped line that wide, run along the piece, covers every bit
           of the region's ink whose nearest point on the median lies in that piece.
The page writes a stroke by drawing those lines along the median, clipped to the region (the technique Hanzi Writer
uses): a stroke half written is the first half of that stroke, in its own shape, and nothing of any other.

How the ink is cut (partition()): each stroke's tube (the band along its median as wide as the ink is, measured across
it on each side, a junction's run taken out) claims the ink inside it, an earlier stroke before a later one, so a
crossing is drawn by the stroke written first. A stroke that begins or ends at the side of another that goes on past
it (a T) stops at that stroke's edge; where strokes only meet (a corner, a fork), the one written first has the
junction. The ink no tube claims (a brush's entry, a hook's tip, the fillet where two strokes meet) goes to the stroke
whose edge is nearest, and between two about as near to the later one, which lands its head there. Every piece of a
region lies on its own median.

Where the medians come from:
  centered()  lines placed on the ink by hand, moved onto its middle (the kaishu: its standard order, src/forms.py);
  guided()    the skeleton's path along a hand-placed guide (the hero's ancient forms, a reconstructed order);
  traced()    the skeleton's lines, carried straight through every junction where one goes on in the same direction, so
              a line a cutter or a scribe made in one movement is one stroke (the wells' forms, which have no guides),
              put in the usual order by in_order().
"""

import heapq
import math

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from shapely import affinity
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union
from shapely.prepared import prep
from skimage import measure, morphology, segmentation

STEPS = [(-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)]
TUBE = 1.0  # a tube's radius, as a share of the ink's half-width along the median
TUBE_PAD = 1.5  # px added to every tube's radius
BAND = 10  # px: a region reaches this far past the ink (the page's glyph may sit a few units off the raster's)
SMOOTH_R = 4.0  # px: a region's outline is smoothed by closing it this much (its notches filled)
GROW = 2.0  # px: each region overlaps its neighbors by this much, so two clips never leave a seam in the ink
REGION_TOL = 1.5  # px: a region's outline is simplified to within this
MEDIAN_TOL = 1.0  # px: a median is simplified to within this
TIE = 1.0  # unclaimed ink as near (within this share of a half-width) to two strokes' edges goes to the later
TURN = 40  # degrees: at a junction two lines that turn less than this are one stroke going on
MERGE = 0.9  # junctions closer than this many stroke widths are one junction (a crossing's skeleton is two)
SPUR = 0.8  # a skeleton branch with a free end shorter than this many stroke widths is a spur, not a stroke


# --- geometry --------------------------------------------------------------------------------------------------------
def arclen(pts):
    pts = np.asarray(pts, float)
    return np.concatenate([[0.0], np.cumsum(np.hypot(*np.diff(pts, axis=0).T))]) if len(pts) > 1 else np.zeros(1)


def resample(pts, step):
    """The polyline at points step apart (its ends kept)."""
    pts = np.asarray(pts, float)
    s = arclen(pts)
    if s[-1] < 1e-9:
        return pts[:1].copy()
    n = max(2, int(math.ceil(s[-1] / step)) + 1)
    t = np.linspace(0, s[-1], n)
    return np.column_stack([np.interp(t, s, pts[:, 0]), np.interp(t, s, pts[:, 1])])


def simplify(pts, tol):
    """Douglas-Peucker."""
    pts = np.asarray(pts, float)
    if len(pts) < 3:
        return pts
    keep = np.zeros(len(pts), bool)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        a, b = stack.pop()
        if b <= a + 1:
            continue
        d = seg_dist(pts[a + 1:b], pts[a], pts[b])
        i = int(np.argmax(d))
        if d[i] > tol:
            keep[a + 1 + i] = True
            stack += [(a, a + 1 + i), (a + 1 + i, b)]
    return pts[keep]


def seg_dist(p, a, b):
    """Distances of points p (n x 2) from the segment a-b."""
    ab = b - a
    L2 = float(ab @ ab) or 1e-12
    t = np.clip(((p - a) @ ab) / L2, 0, 1)
    return np.hypot(*(p - (a + t[:, None] * ab)).T)


def nearest_on(p, line):
    """For points p (n x 2): the distance to a polyline and the arc length of its nearest point."""
    line = np.asarray(line, float)
    s = arclen(line)
    best = np.full(len(p), np.inf)
    at = np.zeros(len(p))
    if len(line) == 1:
        return np.hypot(*(p - line[0]).T), at
    for i in range(len(line) - 1):
        a, b = line[i], line[i + 1]
        ab = b - a
        L2 = float(ab @ ab) or 1e-12
        t = np.clip(((p - a) @ ab) / L2, 0, 1)
        d = np.hypot(*(p - (a + t[:, None] * ab)).T)
        m = d < best
        best[m] = d[m]
        at[m] = s[i] + t[m] * math.sqrt(L2)
    return best, at


def first_reach(p, line, r):
    """For points p: the first arc length along the polyline at which a round pen of radius r reaches them (inf if it
    never does)."""
    line = np.asarray(line, float)
    s = arclen(line)
    out = np.full(len(p), np.inf)
    if len(line) == 1:
        out[np.hypot(*(p - line[0]).T) <= r] = 0
        return out
    for i in range(len(line) - 1):
        a, b = line[i], line[i + 1]
        ab = b - a
        L = math.hypot(*ab) or 1e-12
        u = ab / L
        ap = p - a
        along = ap @ u
        perp2 = (ap * ap).sum(1) - along * along
        h2 = r * r - perp2
        ok = h2 >= 0
        t0 = along - np.sqrt(np.where(ok, h2, 0))
        ok &= (t0 <= L) & (along + np.sqrt(np.where(ok, h2, 0)) >= 0)
        cand = s[i] + np.clip(t0, 0, L)
        m = ok & (cand < out)
        out[m] = cand[m]
    return out


def smooth(pts, sigma, step=2.0):
    """A pixel path made a smooth line: resampled, smoothed by a Gaussian sigma px wide (its ends held), simplified."""
    r = resample(pts, step)
    if len(r) < 5 or sigma <= 0:
        return simplify(r, MEDIAN_TOL)
    k = sigma / step
    pad = int(3 * k) + 1
    # reflect each end through itself, so smoothing neither pulls the end in nor bends it
    head = 2 * r[0] - r[1:pad + 1][::-1]
    tail = 2 * r[-1] - r[-pad - 1:-1][::-1]
    ext = np.vstack([head, r, tail])
    sm = np.column_stack([ndimage.gaussian_filter1d(ext[:, j], k, mode="nearest") for j in (0, 1)])
    sm = sm[len(head):-len(tail)]
    sm[0], sm[-1] = r[0], r[-1]
    return simplify(sm, MEDIAN_TOL)


# --- the skeleton ----------------------------------------------------------------------------------------------------
def skeleton(mask):
    return morphology.skeletonize(mask)


def neighbors(skel, y, x):
    h, w = skel.shape
    return [(y + dy, x + dx) for dy, dx in STEPS if 0 <= y + dy < h and 0 <= x + dx < w and skel[y + dy, x + dx]]


def route(skel, src, dst, a, b, sigma):
    """The skeleton's cheapest path from pixel src to dst, each step costing its length times (1 + (its distance from
    the segment a-b / sigma)^2). Pixels as (y, x); None where none joins them."""
    best = {src: 0.0}
    prev = {}
    heap = [(0.0, src)]
    while heap:
        c, n = heapq.heappop(heap)
        if n == dst:
            break
        if c > best.get(n, np.inf):
            continue
        for q in neighbors(skel, *n):
            d = float(seg_dist(np.array([[q[1], q[0]]], float), a, b)[0])
            step = math.hypot(q[0] - n[0], q[1] - n[1]) * (1 + (d / sigma) ** 2)
            if c + step < best.get(q, np.inf):
                best[q] = c + step
                prev[q] = n
                heapq.heappush(heap, (c + step, q))
    if dst not in best:
        return None
    path = [dst]
    while path[-1] != src:
        path.append(prev[path[-1]])
    return path[::-1]


def guided(skel, guide, sigma):
    """The skeleton's path along a guide (a polyline in px, x y, from where the stroke starts to where it ends, its
    points in order): from the skeleton point nearest each guide point to the one nearest the next, each leg the
    cheapest path near its own part of the guide, so a stroke that comes back near its start (a loop, a hook) goes all
    the way round. Returns the path as x y points (a loop the legs make where they meet taken out), or None."""
    ys, xs = np.nonzero(skel)
    P = np.column_stack([xs, ys]).astype(float)
    g = np.asarray(guide, float)
    near = [P[int(np.argmin(np.hypot(*(P - p).T)))] for p in g]
    path = []
    for i in range(len(g) - 1):
        a, b = near[i], near[i + 1]
        if np.array_equal(a, b):
            continue
        leg = route(skel, (int(a[1]), int(a[0])), (int(b[1]), int(b[0])), g[i], g[i + 1], sigma)
        if leg is None:
            return None
        path += leg if not path else leg[1:]
    if not path:
        return None
    seen, out = {}, []
    for q in path:  # where the path comes back to a pixel, cut the loop between
        if q in seen:
            out = out[:seen[q] + 1]
            seen = {r: k for k, r in enumerate(out)}
            continue
        seen[q] = len(out)
        out.append(q)
    return [(x, y) for y, x in out]


def centered(guide, mask, hw, rounds=3, step=4.0):
    """A hand-placed line (px, x y) moved onto the middle of the ink it runs along: at each point the ink is measured
    across the line, both ways, and the point moved to the middle of it (where the ink across is no wider than a
    stroke: never at a crossing or a junction, which keep the line's own course), the moves smoothed along the line.
    Corners and ends stay where the hand put them, give or take the ink's middle."""
    m = resample(guide, step)
    lim = int(3 * hw) + 2
    offs = np.arange(-lim, lim + 1)
    h, w = mask.shape
    for _ in range(rounds):
        if len(m) < 3:
            break
        t = np.gradient(m, axis=0)
        t /= np.maximum(np.hypot(*t.T), 1e-9)[:, None]
        n = np.column_stack([-t[:, 1], t[:, 0]])
        q = m[:, None, :] + offs[None, :, None] * n[:, None, :]
        qx = np.clip(np.round(q[..., 0]).astype(int), 0, w - 1)
        qy = np.clip(np.round(q[..., 1]).astype(int), 0, h - 1)
        ink = mask[qy, qx]
        c = lim
        right = np.argmin(np.concatenate([ink[:, c:], np.zeros((len(m), 1), bool)], 1), axis=1)
        left = np.argmin(np.concatenate([ink[:, :c + 1][:, ::-1], np.zeros((len(m), 1), bool)], 1), axis=1)
        ok = ink[:, c] & (right < lim) & (left < lim) & (right + left <= 2.6 * hw)
        if not ok.any():
            break
        idx = np.arange(len(m))
        shift = np.interp(idx, idx[ok], ((right - left) / 2.0)[ok])
        shift = np.clip(ndimage.gaussian_filter1d(shift, 3, mode="nearest"), -0.6 * hw, 0.6 * hw)
        m = resample(m + shift[:, None] * n, step)
    return m


def traced(skel, dt, width, stub=0.0):
    """The skeleton's lines as strokes: junctions closer than MERGE widths made one, spurs dropped, and at every
    junction the two lines that go on most nearly straight (turning less than TURN) joined into one. Returns pixel
    paths (x y), not yet in order or direction."""
    h, w = skel.shape
    deg = np.zeros(skel.shape, int)
    for dy, dx in STEPS:
        sh = np.zeros_like(skel)
        sh[max(0, dy):h + min(0, dy), max(0, dx):w + min(0, dx)] = \
            skel[max(0, -dy):h - max(0, dy), max(0, -dx):w - max(0, dx)]
        deg += sh
    deg = np.where(skel, deg, 0)
    junction = skel & (deg >= 3)
    lab, nj = ndimage.label(junction, structure=np.ones((3, 3)))
    node_of = {}
    for y, x in zip(*np.nonzero(lab)):
        node_of[(y, x)] = int(lab[y, x])
    nid = nj
    for y, x in zip(*np.nonzero(skel & (deg <= 1))):
        nid += 1
        node_of[(y, x)] = nid
    # walk the chains between nodes
    seen = set()
    edges = []  # [a, b, pixels (y, x)]
    for n, a in list(node_of.items()):
        for q in neighbors(skel, *n):
            if node_of.get(q) == a or frozenset((n, q)) in seen:
                continue
            chain, prev, cur = [n, q], n, q
            seen.add(frozenset((n, q)))
            while cur not in node_of:
                nxt = [r for r in neighbors(skel, *cur) if r != prev and frozenset((cur, r)) not in seen]
                if not nxt:
                    break
                seen.add(frozenset((cur, nxt[0])))
                chain.append(nxt[0])
                prev, cur = cur, nxt[0]
            if cur in node_of:
                edges.append([a, node_of[cur], chain])
    for y, x in zip(*np.nonzero(skel)):  # closed loops with no node on them
        p = (y, x)
        if p in node_of or any(frozenset((p, q)) in seen for q in neighbors(skel, *p)):
            continue
        nbr = neighbors(skel, *p)
        if len(nbr) != 2:
            continue
        nid += 1
        node_of[p] = nid
        chain, prev, cur = [p, nbr[0]], p, nbr[0]
        seen.add(frozenset((p, nbr[0])))
        while cur != p:
            nxt = [r for r in neighbors(skel, *cur) if r != prev and frozenset((cur, r)) not in seen]
            if not nxt:
                break
            seen.add(frozenset((cur, nxt[0])))
            chain.append(nxt[0])
            prev, cur = cur, nxt[0]
        edges.append([nid, nid, chain])
    length = lambda c: float(arclen(np.array(c)[:, ::-1])[-1])  # noqa: E731
    # one junction where the skeleton made two close ones
    parent = {}

    def root(a):
        while parent.get(a, a) != a:
            a = parent.get(a, a)
        return a

    for e in sorted(edges, key=lambda e: length(e[2])):
        a, b = root(e[0]), root(e[1])
        if a != b and e[0] <= nj and e[1] <= nj and length(e[2]) < MERGE * width:
            parent[b] = a
            e.append("merged")
    edges = [[root(a), root(b), c] for a, b, c, *m in edges if not m]
    edges = [e for e in edges if not (e[0] == e[1] and length(e[2]) < 2 * width and e[0] <= nj)]
    # spurs: a short branch with a free end, from a junction (a dot on its own is a stroke)
    for _ in range(3):
        count = {}
        for a, b, _c in edges:
            count[a] = count.get(a, 0) + 1
            count[b] = count.get(b, 0) + 1
        keep = []
        for a, b, c in edges:
            free = (count[a] == 1) != (count[b] == 1)
            if free and length(c) < SPUR * width:
                continue
            keep.append([a, b, c])
        if len(keep) == len(edges):
            break
        edges = keep
    # at each node, pair the lines that go on straight
    def heading(c):
        """the direction a chain leaves its first point, over about a stroke's width (x y)"""
        pts = np.array(c, float)[:, ::-1]
        s = arclen(pts)
        far = min(s[-1], max(1.5 * width, 6.0))
        i = int(np.searchsorted(s, far))
        v = pts[min(i, len(pts) - 1)] - pts[0]
        n = math.hypot(*v)
        return v / n if n else v

    count = {}
    for a, b, _c in edges:
        count[a] = count.get(a, 0) + 1
        count[b] = count.get(b, 0) + 1
    ends = {}  # node -> [(edge index, which end)]
    for i, (a, b, _c) in enumerate(edges):
        ends.setdefault(a, []).append((i, 0))
        ends.setdefault(b, []).append((i, 1))
    pair = {}
    for es in ends.values():
        heads = [(i, k, heading(edges[i][2] if k == 0 else edges[i][2][::-1])) for i, k in es]
        cands = []
        for x in range(len(heads)):
            for y in range(x + 1, len(heads)):
                (i, k, u), (j, m, v) = heads[x], heads[y]
                if i == j and edges[i][0] == edges[i][1] and len(es) == 2:
                    continue
                turn = math.degrees(math.acos(max(-1.0, min(1.0, -float(u @ v)))))
                cands.append((turn, (i, k), (j, m)))
        cands.sort(key=lambda t: t[0])
        limit = 90 if len(es) == 2 else TURN
        for turn, p, q in cands:
            if turn < limit and p not in pair and q not in pair:
                pair[p], pair[q] = q, p
        # a stub (a short line with a free end: a curled tip, a splayed end) goes on from the line that ends where it
        # does, however sharply it turns: it is that line's end, not a stroke of its own
        for turn, p, q in cands:
            if turn < 150 and p not in pair and q not in pair:
                short = [x for x in (p, q) if length(edges[x[0]][2]) < stub and count[edges[x[0]][1 - x[1]]] == 1]
                if short:
                    pair[p], pair[q] = q, p
    # follow the pairings into strokes
    used = set()
    strokes = []

    def follow(i, k):
        """from edge i entered at its end k"""
        out = []
        while i not in used:
            used.add(i)
            c = edges[i][2] if k == 0 else edges[i][2][::-1]
            out += c if not out else c[1:]
            nxt = pair.get((i, 1 - k))
            if nxt is None:
                break
            i, k = nxt
        return out

    for i in range(len(edges)):
        for k in (0, 1):
            if i not in used and (i, k) not in pair:
                strokes.append(follow(i, k))
    for i in range(len(edges)):  # closed paths, every end paired
        if i not in used:
            strokes.append(follow(i, 0))
    return [[(x, y) for y, x in s] for s in strokes if len(s) > 1]


def orient(pts):
    """A traced line in the direction it is written: from its upper end (a flat one, its left), and a closed loop from
    its top left corner, round to the right first."""
    p = np.asarray(pts, float)
    if len(p) > 3 and math.hypot(*(p[0] - p[-1])) < 3:
        i = int(np.argmin(p[:, 1] + 0.35 * p[:, 0]))
        p = np.vstack([p[i:-1], p[:i + 1]])
        q = p[min(len(p) - 1, 8)] - p[0]
        if q[0] < 0:
            p = p[::-1]
        return p
    (ax, ay), (bx, by) = p[0], p[-1]
    flat = abs(by - ay) < 0.5 * abs(bx - ax)
    return p[::-1] if (flat and bx < ax) or (not flat and by < ay) else p


# --- the cut ---------------------------------------------------------------------------------------------------------
def normals(m):
    t = np.gradient(m, axis=0) if len(m) > 1 else np.array([[1.0, 0.0]])
    t = t / np.maximum(np.hypot(*t.T), 1e-9)[:, None]
    return np.column_stack([-t[:, 1], t[:, 0]])


def across(m, mask, lim):
    """How far the ink reaches from each point of a line, across it, on each side (px; lim where it reaches further or
    the point isn't in the ink)."""
    h, w = mask.shape
    n = normals(m)
    offs = np.arange(0, lim + 1)
    out = []
    for sgn in (1, -1):
        q = m[:, None, :] + sgn * offs[None, :, None] * n[:, None, :]
        qx = np.clip(np.round(q[..., 0]).astype(int), 0, w - 1)
        qy = np.clip(np.round(q[..., 1]).astype(int), 0, h - 1)
        ink = mask[qy, qx]
        ink = np.concatenate([ink, np.zeros((len(m), 1), bool)], 1)
        out.append(np.argmin(ink, axis=1).astype(float))
    return out[0], out[1]


def sides(m, mask, dt):
    """The ink's width either side of a median (px), measured straight across it. Where a measure runs much further
    than the ink's half-width there (another stroke joins or crosses on that side), it is taken from the same side's
    measures before and after: a stroke's own edge goes on straight past a junction. Too narrow is safe (the ink a
    tube leaves goes to the nearest stroke); too wide would take another stroke's head."""
    h, w = dt.shape
    xs = np.clip(np.round(m[:, 0]).astype(int), 0, w - 1)
    ys = np.clip(np.round(m[:, 1]).astype(int), 0, h - 1)
    d = dt[ys, xs]
    base = float(np.median(d[d > 0])) if (d > 0).any() else 1.0
    lim = int(4 * base) + 2
    win = max(3, int(3 * base) | 1)  # samples 2 px apart: three stroke widths
    ref = np.minimum(d, ndimage.median_filter(d, size=win, mode="mirror"))
    out = []
    for raw in across(m, mask, lim):
        ok = (raw < lim) & (raw <= 1.08 * ref + 2)
        if not ok.any():
            out.append(np.maximum(ref, 1.0))
            continue
        idx = np.arange(len(raw))
        out.append(np.maximum(np.interp(idx, idx[ok], raw[ok]), 1.0))
    return out[0], out[1]


def body(shape, m, left, right, pad=TUBE_PAD):
    """A raster of the band along a median, left and right px either side (each quad between two points, and a disc
    at each point as wide as its narrower side, so joins and ends are round)."""
    im = Image.new("L", (shape[1], shape[0]), 0)
    dr = ImageDraw.Draw(im)
    n = normals(m)
    L = m + (left + pad)[:, None] * n
    R = m - (right + pad)[:, None] * n
    for i in range(len(m) - 1):
        dr.polygon([tuple(L[i]), tuple(L[i + 1]), tuple(R[i + 1]), tuple(R[i])], fill=255)
    for (x, y), r in zip(m, np.minimum(left, right) + pad):
        dr.ellipse([x - r, y - r, x + r, y + r], fill=255)
    return np.asarray(im) > 0


def discs(shape, med, radii):
    """A raster of discs along a median (and the band between them)."""
    im = Image.new("L", (shape[1], shape[0]), 0)
    dr = ImageDraw.Draw(im)
    for (x, y), r in zip(med, radii):
        dr.ellipse([x - r, y - r, x + r, y + r], fill=255)
    for (a, ra), (b, rb) in zip(zip(med, radii), zip(med[1:], radii[1:])):
        dr.line([tuple(a), tuple(b)], fill=255, width=max(1, int(2 * min(ra, rb))))
    return np.asarray(im) > 0


def partition(mask, medians):
    """The ink cut into the strokes (medians in order, px, x y, each resampled): a label raster (0 none, k + 1 stroke
    k) over the ink and BAND px round it, and each median trimmed where it runs inside a stroke the junction belongs
    to (see the module's docstring)."""
    dt = ndimage.distance_transform_edt(mask)
    meds = [resample(m, 2.0) for m in medians]
    sds = [sides(m, mask, dt) for m in meds]
    hws = [(lf + rt) / 2 for lf, rt in sds]
    tubes = [body(mask.shape, m, TUBE * lf, TUBE * rt) for m, (lf, rt) in zip(meds, sds)]
    h, w = mask.shape

    def inside(tube, pt):
        x, y = int(round(pt[0])), int(round(pt[1]))
        return 0 <= y < h and 0 <= x < w and tube[y, x]

    lens = [float(arclen(m)[-1]) for m in meds]

    def passes(j, pt):
        """stroke j goes on past pt (it neither begins nor ends there)"""
        _, at = nearest_on(np.array([pt]), meds[j])
        margin = 1.5 * float(np.median(hws[j]))
        return margin < at[0] < lens[j] - margin

    cores, trimmed = [], []
    for k, m in enumerate(meds):
        # a stroke stops at the edge of one that goes on past its end (a T); where two only meet (a corner, a fork)
        # the one written first has the junction
        a, b = 0, len(m)
        by_start, by_end = set(), set()
        while a < b - 1:
            js = {j for j in range(k) if inside(tubes[j], m[a]) and passes(j, m[a])}
            if not js:
                break
            by_start |= js
            a += 1
        while b - 1 > a:
            js = {j for j in range(len(meds)) if j != k and inside(tubes[j], m[b - 1]) and passes(j, m[b - 1])}
            if not js:
                break
            by_end |= js
            b -= 1
        trimmed.append((a, b))
        lf, rt = sds[k]
        r = TUBE * np.maximum(lf[a:b], rt[a:b]) + TUBE_PAD
        core = body(mask.shape, m[a:b], TUBE * lf[a:b], TUBE * rt[a:b]) & mask
        # a trimmed end stops flat at the stroke it meets, never a round bite into it
        for js, end in ((by_start, m[a]), (by_end, m[b - 1])):
            if js:
                near = discs(mask.shape, end[None, :], np.array([3 * float(r.max())]))
                for j in js:
                    core &= ~(tubes[j] & near)
        cores.append(core)
    lab = np.zeros(mask.shape, np.int32)
    for k, c in enumerate(cores):
        lab[c & (lab == 0)] = k + 1
    # the ink no tube claims (a brush's entry, a hook's tip, the fillet where two strokes meet) goes to the stroke whose
    # edge is nearest it, and between two about as near, to the later: a stroke that begins at another's side lands
    # its head there, so the fillet is its, not the other's
    ys, xs = np.nonzero(mask & (lab == 0))
    if len(ys):
        P = np.column_stack([xs, ys]).astype(float)
        gap = np.empty((len(meds), len(P)))
        for k, m in enumerate(meds):
            d, at = nearest_on(P, m)
            gap[k] = d - hws[k][np.clip(np.searchsorted(arclen(m), at), 0, len(m) - 1)]
        tie = TIE * float(np.median(np.concatenate(hws)))
        near = gap <= gap.min(0) + tie
        who = len(meds) - np.argmax(near[::-1], axis=0)
        lab[ys, xs] = who
        # two strokes about as near trade pixels: each such pixel takes the stroke most of its neighbors have, so a
        # boundary through a junction is a line, never a ragged seam
        free = np.zeros(mask.shape, bool)
        free[ys, xs] = True
        for _ in range(2):
            counts = np.stack([ndimage.uniform_filter((lab == k + 1).astype(np.float32), 9) for k in range(len(meds))])
            lab[free] = 1 + np.argmax(counts[:, free], axis=0)
    # every piece of a region lies on its own line (a crossing stroke's region is cut in two by the stroke written
    # before it, and each half keeps its part of the line): a piece off its line goes to the region round it
    for _ in range(3):
        moved = False
        for k in range(len(meds)):
            comp, n = ndimage.label(lab == k + 1, structure=np.ones((3, 3)))
            if n <= 1:
                continue
            a, b = trimmed[k]
            on = meds[k][a:b] if b > a else meds[k]
            xs_ = np.clip(np.round(on[:, 0]).astype(int), 0, w - 1)
            ys_ = np.clip(np.round(on[:, 1]).astype(int), 0, h - 1)
            keep = set(int(c) for c in comp[ys_, xs_]) - {0}
            if not keep:
                sizes = ndimage.sum(np.ones_like(comp), comp, index=range(1, n + 1))
                keep = {1 + int(np.argmax(sizes))}
            off = (comp > 0) & ~np.isin(comp, list(keep))
            if off.any():
                lab[off] = 0
                moved = True
        if not moved:
            break
        lab = segmentation.watershed(ndimage.distance_transform_edt(lab == 0), markers=lab.copy(), mask=mask)
    # past the ink: the nearest region's, BAND px out
    d, (iy, ix) = ndimage.distance_transform_edt(lab == 0, return_indices=True)
    out = np.where((lab == 0) & (d <= BAND), lab[iy, ix], lab)
    return out, lab, meds, hws, trimmed


def region_polys(lab, k):
    """Stroke k's region (label k + 1) as polygons in px (x y), grown GROW px and simplified."""
    m = np.pad(lab == k + 1, 2)
    rings = []
    for c in measure.find_contours(m.astype(float), 0.5):
        xy = np.column_stack([c[:, 1] - 2, c[:, 0] - 2])
        if len(xy) >= 4:
            p = Polygon(xy)
            if not p.is_valid:
                p = p.buffer(0)
            rings.append(p)
    rings.sort(key=lambda p: -p.area)
    geom = None
    for p in rings:
        if geom is None:
            geom = p
        elif geom.contains(p.representative_point()):
            geom = geom.difference(p)
        else:
            geom = geom.union(p)
    if geom is None:
        return []
    # its notches filled (a step of a few pixels where the raster's labels change across a junction would show as a
    # notch in a written stroke's edge until the next stroke fills it), then grown into its neighbors a little
    geom = unary_union(geom).buffer(SMOOTH_R).buffer(-SMOOTH_R)
    geom = geom.buffer(GROW, join_style=2).simplify(REGION_TOL)
    return list(geom.geoms) if geom.geom_type == "MultiPolygon" else [geom]


BIN = 16  # px: the pen's width is measured along the median in bins this long
RATIO = 1.3  # a pen piece runs on while the width it needs stays within this ratio
PIECE_MIN = 40  # px: no pen piece is shorter than this (unless the stroke is)


def cut(line, a, b):
    """The part of a polyline between arc lengths a and b."""
    line = np.asarray(line, float)
    s = arclen(line)
    inner = [p for p, t in zip(line, s) if a < t < b]
    at = lambda t: np.array([np.interp(t, s, line[:, 0]), np.interp(t, s, line[:, 1])])  # noqa: E731
    return np.vstack([at(a)] + inner + [at(b)])


def pens(mine, med):
    """The pen along a median, in pieces: each as wide as the stroke's ink needs there (the widest ink whose nearest
    point on the median falls in it), so a broad corner or a brush's swelling never widens the pen everywhere, and
    the stroke's thin parts aren't drawn by a pen that reaches round a bend. Returns [{line, w, from}] in order."""
    s = arclen(med)
    total = float(s[-1])
    if not len(mine) or total < 1e-6:
        return [{"line": med, "w": 2.0, "from": 0.0}]
    d, at = nearest_on(mine, med)
    nb = max(1, int(math.ceil(total / BIN)))
    edges = np.linspace(0, total, nb + 1)
    idx = np.clip(np.searchsorted(edges, at, side="right") - 1, 0, nb - 1)
    need = np.zeros(nb)
    np.maximum.at(need, idx, d)
    for i in range(nb):  # a bin no ink falls in takes its neighbors' need
        if need[i] == 0:
            need[i] = max(need[max(0, i - 1)], need[min(nb - 1, i + 1)])
    runs = []
    i = 0
    while i < nb:
        j, lo, hi = i, need[i], need[i]
        while j + 1 < nb and max(hi, need[j + 1]) <= RATIO * max(1.0, min(lo, need[j + 1])):
            j += 1
            lo, hi = min(lo, need[j]), max(hi, need[j])
        runs.append([edges[i], edges[j + 1], hi])
        i = j + 1
    merged = True
    while merged and len(runs) > 1:  # a piece too short joins a neighbor about as wide (never widening it much)
        merged = False
        for n, (a, b, r) in enumerate(runs):
            if b - a >= PIECE_MIN:
                continue
            nb_ = [m for m in (n - 1, n + 1) if 0 <= m < len(runs)
                   and max(r, runs[m][2]) <= 1.6 * max(1.0, min(r, runs[m][2]))]
            if not nb_:
                continue
            m = min(nb_, key=lambda m: abs(runs[m][2] - r))
            lo, hi = sorted((n, m))
            runs[lo] = [runs[lo][0], runs[hi][1], max(runs[lo][2], runs[hi][2])]
            del runs[hi]
            merged = True
            break
    return [{"line": simplify(cut(med, a, b), MEDIAN_TOL), "w": 2 * (r + 1.0), "from": float(a)} for a, b, r in runs]


def in_region(lab, k, pt):
    h, w = lab.shape
    x, y = int(round(pt[0])), int(round(pt[1]))
    return 0 <= y < h and 0 <= x < w and lab[y, x] == k + 1


def stroke_set(mask, medians):
    """Everything the page needs to write a form, in px (x y): for each median (in order), the median from where it
    enters its own region to where it leaves it, reaching to the region's ends, its pens and its region; and the
    checks' measures (lead: how far ahead of its own place along the stroke a pixel is first written, at most)."""
    lab_band, lab_ink, meds, hws, trimmed = partition(mask, medians)
    out = []
    ys, xs = np.nonzero(lab_ink)
    P = np.column_stack([xs, ys]).astype(float)
    L = lab_ink[ys, xs]
    for k, (m, hw, (a, b)) in enumerate(zip(meds, hws, trimmed)):
        med = m[a:b]
        polys = region_polys(lab_band, k)
        clip = prep(unary_union(polys).buffer(-1.5)) if polys else None
        def own(pt, k=k, clip=clip):
            return clip is not None and in_region(lab_ink, k, pt) and clip.contains(Point(pt))

        # from where it enters its own region (as the page clips it) to where it leaves it
        while len(med) > 2 and not own(med[0]):
            med = med[1:]
        while len(med) > 2 and not own(med[-1]):
            med = med[:-1]
        # reach to the region's own ends: on along the line's own direction while still in its region
        for end in (0, 1):
            seq = med if end == 1 else med[::-1]
            tip = seq[-1]
            back = seq[max(0, len(seq) - 4)]
            v = tip - back
            n = math.hypot(*v)
            if n:
                v = v / n
                q = tip.copy()
                for _ in range(200):
                    nq = q + 1.0 * v
                    if not own(nq):
                        break
                    q = nq
                if math.hypot(*(q - tip)) > 0.5:
                    seq = np.vstack([seq, q])
            med = seq if end == 1 else seq[::-1]
        mine = P[L == k + 1]
        med = simplify(med, MEDIAN_TOL)
        if len(med) == 1:
            med = np.vstack([med, med + [0.5, 0]])
        pieces = pens(mine, med)
        reach = np.full(len(mine), np.inf)
        for p in pieces:
            r = first_reach(mine, p["line"], p["w"] / 2) + p["from"]
            reach = np.minimum(reach, r)
        _, at = nearest_on(mine, med) if len(mine) else (None, np.zeros(1))
        lead = (at - reach) if len(mine) else np.zeros(1)
        out.append({"median": med, "pens": pieces, "hw": float(np.median(hw)), "length": float(arclen(med)[-1]),
                    "lead": float(lead.max()), "covered": bool(np.isfinite(reach).all()), "ink": int(len(mine)),
                    "start_in": own(med[0]), "end_in": own(med[-1]), "polys": polys})
    unclaimed = int((mask & (lab_ink == 0)).sum())
    pieces = [int(ndimage.label(lab_ink == k + 1, structure=np.ones((3, 3)))[1]) for k in range(len(meds))]
    return out, {"unclaimed": unclaimed, "ink": int(mask.sum()), "pieces": pieces, "labels": lab_ink}


# --- a form, whole ---------------------------------------------------------------------------------------------------
STUB = 0.12  # a traced line shorter than this share of the form's longer side, with a free end, is the end of the
#             line it meets (a stub), not a stroke


def in_order(lines, width):
    """Traced lines in the order a hand writes them: top before bottom (by where each line's ink begins, in bands a
    little over half a stroke deep), then left before right; and where a level line and an upright one cross (each
    goes on past the other), the level one first (十: 一 before 丨), so an upright that runs through others comes
    after them all (車's axle, 馬's spine)."""
    first = sorted(lines, key=lambda ln: (round(float(ln[:, 1].min()) / (0.6 * width)), float(ln[0][0])))
    n = len(first)
    geo = [LineString(ln) if len(ln) > 1 else None for ln in first]
    span = [np.ptp(ln, axis=0) if len(ln) > 1 else np.zeros(2) for ln in first]
    level = [s[0] > s[1] for s in span]
    after = {i: set() for i in range(n)}  # i must come after these

    def passes(i, pt):
        """pt lies on line i away from both its ends"""
        s = arclen(first[i])
        _, at = nearest_on(np.array([pt]), first[i])
        return 1.0 * width < at[0] < s[-1] - 1.0 * width

    for i in range(n):
        for j in range(n):
            if i == j or not level[i] or level[j] or geo[i] is None or geo[j] is None:
                continue
            x = geo[i].intersection(geo[j])
            pts = [p for p in getattr(x, "geoms", [x]) if p.geom_type == "Point"]
            if any(passes(i, (p.x, p.y)) and passes(j, (p.x, p.y)) for p in pts):
                after[j].add(i)
    out, done = [], set()
    while len(out) < n:
        nxt = next((i for i in range(n) if i not in done and after[i] <= done), None)
        if nxt is None:  # a cycle: fall back to the plain order
            nxt = next(i for i in range(n) if i not in done)
        out.append(first[nxt])
        done.add(nxt)
    return out


def form_strokes(mask, x0, y0, how, guides=None):
    """A form's strokes in sheet units (y down; the mask's top left pixel at x0, y0, one pixel a unit). how: "centered"
    (guides placed on the ink by hand, moved onto its middle: the kaishu), "guided" (the skeleton's path along each
    guide: the hero's ancient forms) or "traced" (the skeleton's own lines: the wells' forms). Returns the strokes
    ({median, pens: [(w, line)], polys, length, ...}) and what the checks need."""
    pad = BAND + 4
    lost = []
    m = np.pad(mask, pad)
    dt = ndimage.distance_transform_edt(m)
    skel = skeleton(m)
    width = float(np.median(2 * dt[skel])) if skel.any() else 2.0
    at = lambda pts: np.asarray(pts, float) - [x0 - pad, y0 - pad]  # noqa: E731
    if how == "centered":
        meds = [smooth(centered(at(g), m, width / 2), 6) for g in guides]
    elif how == "guided":
        meds = []
        for k, g in enumerate(guides):
            p = guided(skel, at(g), 0.4 * width)
            if not p:
                lost.append(k + 1)
            meds.append(smooth(p if p else at(g), 0.25 * width))
    else:
        meds = in_order([smooth(orient(p), 0.25 * width) for p in traced(skel, dt, width, STUB * max(mask.shape))],
                        width)
    res, info = stroke_set(m, meds)
    back = lambda p: np.round(np.asarray(p, float) + [x0 - pad, y0 - pad], 1)  # noqa: E731
    size = max(mask.shape)
    out = []
    for r in res:
        out.append({"median": back(r["median"]), "pens": [(round(p["w"], 1), back(p["line"])) for p in r["pens"]],
                    "polys": [shift_poly(p, x0 - pad, y0 - pad) for p in r["polys"]], "length": r["length"],
                    "hw": r["hw"], "lead": r["lead"], "covered": r["covered"], "start_in": r["start_in"],
                    "end_in": r["end_in"], "ink": r["ink"]})
    info.update(width=width, size=size, lost=lost, labels=info["labels"][pad:-pad, pad:-pad])
    return out, info


def shift_poly(p, dx, dy):
    return affinity.translate(p, dx, dy)
