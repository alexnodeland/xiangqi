"""Text is laid out the same on every machine: every font the build opens with Pillow names its layout engine.

Linux wheels lay text out with raqm where libfribidi is installed (CI has it), the Mac's have none, and the two place
glyphs differently (combining tone marks, a CJK character's advance), so a font opened without `layout_engine=` builds
different outlines in CI from the ones committed (src/textpoly.py, 2026-12-02). Every call is read from the source, so a
new one can't slip past: ImageFont.truetype() or FreeTypeFont(), however it is imported.
"""

import ast
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
SOURCES = sorted([*(ROOT / "src").glob("*.py"), *(ROOT / "render").glob("*.py")])
OPENERS = {"truetype", "FreeTypeFont"}


def font_calls(path):
    """(line, has layout_engine=) for every call that opens a font in a file."""
    for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
        if isinstance(node, ast.Call):
            f = node.func
            name = f.attr if isinstance(f, ast.Attribute) else f.id if isinstance(f, ast.Name) else None
            if name in OPENERS:
                yield node.lineno, any(k.arg == "layout_engine" for k in node.keywords)


def test_the_scan_finds_the_known_fonts():
    """The scan sees the calls it guards (a renamed import would otherwise pass everything)."""
    found = {p.name for p in SOURCES for _ in font_calls(p)}
    assert {"textpoly.py", "glyphs.py", "forms.py"} <= found, sorted(found)


@pytest.mark.parametrize("path", SOURCES, ids=lambda p: p.name)
def test_every_font_names_its_layout_engine(path):
    bare = [line for line, ok in font_calls(path) if not ok]
    assert not bare, "%s: ImageFont opened without layout_engine=ImageFont.Layout.BASIC at line(s) %s" % (
        path.relative_to(ROOT), bare)
