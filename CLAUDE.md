# Xiangqi learner's set: agent context

A 3D-printable Chinese chess set (remix of Josh-3D's MakerWorld model, CC BY-NC-SA) generated entirely from
source. Read `README.md` for what it is and `PRINTING.md` for the print and technical detail.

## Pipeline (all through `just`)

| Step | Tool | In → out |
|---|---|---|
| `just art` | uv scripts | `ref/glyphs/*.svg` (public-domain tracings) → `out/glyphs/` (tops, icons, lineage); `data/set.json` + glyphs → `out/board/face.json` (grid, river, numbers, table talk) and `guide.json` (lid move guide) |
| `just pieces` | FreeCAD (`freecadcmd`) | 14 piece variants + plates → `out/pieces/` (3MF with per-part filament, STEP/STL) |
| `just board` | FreeCAD | the folding board + hinge coupon → `out/board/`; ~15 min (fold sweep, booleans) |
| `just render` / `animate` / `site` | Blender + ffmpeg | renders, loops (MP4/GIF) and glTF models → `render/`, `docs/` |
| `just check` | ruff + pytest | what CI runs; also gates on `out/*/report.json` when present |
| `just release vX.Y.Z` | gh | `src/package_release.py` refuses on any failed build check |

## Rules

- **Words come only from `data/set.json`.** Every printed or published word (readings, sayings, table talk) lives
  there. `tests/test_data.py` checks it against the builds. Verify a new reading or saying against two
  dictionaries (Wiktionary, Taiwan MOE, CUHK 粵語審音配詞字庫, words.hk, CantoDict) before adding it, and note
  sources in `ref/sayings-and-talk.md`.
- **Glyph tops are traced, attested forms only.** Nothing is drawn from memory. Disputed etymologies are said to be
  disputed (`ref/etymology-research.md`).
- **Every build writes checks into its report, and a failed check fails the build.** When you fix a bug, add the
  check that would have caught it.
- **Printability rules are by nozzle.** Pieces follow the 0.2 mm rules (stroke ≥ 0.28 mm, gap ≥ 0.18 mm); the board
  follows 0.4 mm (0.5 / 0.3). These are `RULES` in `src/glyphs.py`.
- **Don't commit Josh-3D's original files** (`ref/unz`, `ref/parts`, his 3MF). They are gitignored; link to
  MakerWorld instead.
- **FreeCAD traps:**
  - `makeOffset2D` segfaults on glyph outlines, so use raster checks.
  - ShapeString `Size` is the cap height.
  - Run with `PYTHONUNBUFFERED=1`; a segfault prints nothing.
