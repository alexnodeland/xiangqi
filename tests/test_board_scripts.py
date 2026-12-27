"""The board in each script the Design page offers (src/boardface.py `scripts`, src/board_scripts.py): its words come
from data/set.json, its print meshes are built by src/board.py's own construction, and each shipped file is the closed
prism of its top faces that docs/js/tops.js makes, part for part."""

import ast
import json
import re
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
DATA = json.loads((ROOT / "data" / "set.json").read_text(encoding="utf-8"))
SCRIPTS = ["hans", "hant", "yue"]
BOARD_SRC = (ROOT / "src" / "board.py").read_text(encoding="utf-8")
T, INLAY = (float(re.search(r"^%s = ([\d.]+)" % k, BOARD_SRC, re.M).group(1)) for k in ("T", "INLAY"))  # the face layer


def functions(path):
    tree = ast.parse((ROOT / path).read_text(encoding="utf-8"))
    return {n.name: ast.dump(n) for n in tree.body if isinstance(n, ast.FunctionDef)}


def test_the_construction_is_board_py_s():
    """board_scripts.py builds the inlays with board.py's own functions, copied: any change to them there must be made
    here too, or a script's field would no longer fit the released lines."""
    board, mine = functions("src/board.py"), functions("src/board_scripts.py")
    for name in ("blk", "fuse", "polys_to_prism", "edge_cutter", "mesh_data"):
        assert mine[name] == board[name], "%s differs from src/board.py's" % name
    src = (ROOT / "src" / "board_scripts.py").read_text(encoding="utf-8")
    # the same layer, the same field and the same parts, cut the same way
    for line in ('field = blk(-FX, FX, s * SEAM, s * FY, T - INLAY, T).cut(EDGE_CUT[which])',
                 'lines = polys_to_prism(FACE["lines_" + which.lower()], T - INLAY, T).common(field)',
                 "brown = field.cut(lines)", "CROP = blk(-40, 40, -COUPON_Y, COUPON_Y, -R_K - 1, T + 1)"):
        assert line in src, line
    board_src = (ROOT / "src" / "board.py").read_text(encoding="utf-8")
    # board.py cuts the board and its case test from one spec: for the board (bx = BX, by = BY) its face box is the
    # field above, FX and FY being inside BX and BY
    for line in ("box = blk(-min(FX, bx), min(FX, bx), s * SEAM, s * min(FY, by), T - INLAY, T)",
                 "field = box.cut(EDGE_CUT[which])", "crop = blk(-40, 40, -COUPON_Y, COUPON_Y, -R_K - 1, T + 1)"):
        assert line in board_src, line
    (bx, by), (fx, fy) = (map(float, re.search(r"^%s = ([\d.]+), ([\d.]+)" % k, board_src, re.M).groups())
                          for k in ("BX, BY", "FX, FY"))
    assert fx <= bx and fy <= by
    assert not re.search(r"^COUPON_Y\s*=", src, re.M), "board_scripts.py reads COUPON_Y from board.py, not its own"


def said(script, row):
    if script == "yue":
        return row["cantonese"]
    return [row["mandarin"][0] if script == "hans" else row["mandarin_hant"], row["mandarin"][1]]


def test_every_word_is_the_data_s():
    """Each script's river, palace and talk are set.json's words in that script, each with its one reading, and the
    Simplified and Traditional forms are OpenCC's pair (the site's own rule for the two scripts)."""
    import opencc
    t2s = opencc.OpenCC("t2s")
    for row in DATA["talk"]:
        assert t2s.convert(row["mandarin_hant"]) == row["mandarin"][0], row["en"]
    palace = next(g for g in DATA["glossary"] if g["id"] == "palace")
    assert t2s.convert(palace["trad"]) == palace["simp"]
    a, b = DATA["river"]["a"], DATA["river"]["b"]
    assert t2s.convert(a[0]) == a[0], "楚河 is one form in both scripts"
    assert t2s.convert(b[0]) == b[1]
    src = (ROOT / "src" / "boardface.py").read_text(encoding="utf-8")
    rows = ast.literal_eval(re.search(r"^TALK_ROWS = (\{.*?\})  #", src, re.M | re.S).group(1))
    printed = [en for ens in rows.values() for en in ens]
    assert sorted(printed) == sorted(t["en"] for t in DATA["talk"] if t["on_board"]), "the same rows as the release"
    # the released board's rows, in the same places
    talk = ast.literal_eval(re.search(r"^TALK = (\{.*?\})\n# Checkmate", src, re.M | re.S).group(1))
    for key, ens in rows.items():
        line_ens = [line[0][0] for line in talk[key] if line[0][1] == "en"]
        assert line_ens == ens, key


FACE = ROOT / "out" / "board" / "face.json"


@pytest.fixture(scope="module")
def face():
    if not FACE.exists():
        pytest.skip("out/board/face.json not built")
    f = json.loads(FACE.read_text(encoding="utf-8"))
    if "scripts" not in f:
        pytest.skip("out/board/face.json predates the scripts: run `just art`")
    return f


def test_face_has_every_script(face):
    assert sorted(face["scripts"]) == SCRIPTS
    for s in SCRIPTS:
        assert sorted(face["scripts"][s]) == sorted("%s_%s" % (f, h) for f in ("river", "palace", "talk") for h in "ab")
    failed = [c for c in face["checks"] if not c["ok"]]
    assert not failed, failed
    for s in SCRIPTS:  # each script ran every check the released face runs, and its own
        names = " ".join(c["check"] for c in face["checks"] if (" %s " % s) in " %s " % c["check"].replace(":", " "))
        for k in ("palace_label_fits", "river_text_in_band", "table_talk_in_margins", "table_talk_clear_of_grid",
                  "palace_label_on_palace", "palace_label_clear_of_lines", "palace_label_printable", "parts_apart"):
            assert k in names, (s, k)


STUDIO = json.loads((ROOT / "data" / "studio.json").read_text(encoding="utf-8"))


@pytest.mark.parametrize("script", SCRIPTS)
def test_shipped_meshes(script):
    """Each script's files: the parts a script changes, each top face a valid face of the board's layer whose closed
    prism (tops.js's rule) has its recorded volume; the files the site fetches are named in data/studio.json."""
    for kind, names in (("board", ["%s %s" % (f, h) for h in "AB" for f in ("field", "river", "palace", "talk")]),
                        ("hinge", ["%s %s" % (f, h) for h in "AB" for f in ("field", "river")])):
        path = ROOT / "docs" / "models" / "script" / ("%s-%s.json" % (script, kind))
        data = json.loads(path.read_text(encoding="utf-8"))
        assert data["script"] == script and data["what"] == kind and data["z_mm"] == [round(T - INLAY, 3), T]
        assert sorted(data["parts"]) == sorted(names)
        for name, part in data["parts"].items():
            p = list(part["p"])
            for i in range(2, len(p)):
                p[i] += p[i - 2]
            t = list(part["t"])
            for i in range(1, len(t)):
                t[i] += t[i - 1]
            n = len(p) // 2
            assert len(t) % 3 == 0 and min(t) == 0 and max(t) == n - 1, name
            xs, ys = p[0::2], p[1::2]
            assert -105000 <= min(xs) and max(xs) <= 105000, name
            assert (max(ys) <= -200 or min(ys) >= 200) and max(abs(y) for y in ys) <= 115500, name
            # the face's area (each triangle counter-clockwise, up) times the face layer is the part's volume
            area = sum(((xs[b] - xs[a]) * (ys[c] - ys[a]) - (ys[b] - ys[a]) * (xs[c] - xs[a])) / 2
                       for a, b, c in zip(t[0::3], t[1::3], t[2::3])) / 1e6
            assert area * INLAY == pytest.approx(part["volume_mm3"], rel=0.002, abs=0.02), name
    assert set(STUDIO["scripts"]["ids"]) == {"mixed", *SCRIPTS}
