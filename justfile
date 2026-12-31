# Xiangqi learner's set: the whole pipeline from tracings to print files, renders and site models.

freecad := "/Applications/FreeCAD.app/Contents/Resources/bin/freecadcmd"
blender := "blender"

# list recipes
default:
    @just --list

# 2-D artwork: tops, icons and lineage (glyphs), the site's ancient forms, board face and margins, the lid's move guide
art:
    uv run --script src/glyphs.py
    uv run --script src/forms.py
    uv run --script src/boardface.py
    uv run --script src/guide.py

# the Chinese and Cantonese pages (docs/zh-hant/, docs/zh-hans/, docs/yue/) and the site's data, from the English pages and the translations;
# first the board face, the tops every 2D drawing uses and the ancient forms (docs/data/, from out/ when built) and the
# icons (docs/img/)
i18n:
    python3 -I src/face_web.py
    uv run --script src/icons.py
    uv run --script src/i18n.py

# the 14 piece variants and their plates (about 5 min)
pieces:
    PYTHONUNBUFFERED=1 {{freecad}} src/pieces.py

# the studio's other sets of tops as print meshes (docs/models/tops/), through the pieces' own top construction, after
# `just art` (about 2.5 min)
top-sets:
    PYTHONUNBUFFERED=1 {{freecad}} src/top_sets.py

# the folding board, its hinge coupon and every check incl. the fold sweep (about 15 min)
board:
    PYTHONUNBUFFERED=1 {{freecad}} src/board.py

# the board's face in each script the Design page offers, as print meshes (docs/models/script/, checked in), through the
# board's own inlay construction, after `just art` and with the release's base files in docs/print/ or out/fallback/ to
# hold Mixed to (about 17 min); then `just i18n`
board-scripts:
    PYTHONUNBUFFERED=1 {{freecad}} src/board_scripts.py

# copies of the 3MFs that carry a project-settings block (for Bambu's CLI, or if the GUI refuses the others)
fallbacks:
    python3 -I src/fallbacks.py

# preview renders into render/
render:
    {{blender}} -b --python-exit-code 1 -P render/render_pieces.py -- --samples 64
    {{blender}} -b --python-exit-code 1 -P render/render_board.py -- --samples 48

# glTF models and images for the website (docs/)
site:
    {{blender}} -b --python-exit-code 1 -P render/export_glb.py
    python3 -I src/site_assets.py
    python3 -I src/face_web.py
    uv run --script src/i18n.py

# the set's light models (docs/models/lite/): the story's set and Build's loops from fewer triangles, after `just site`
lite:
    {{blender}} -b --python-exit-code 1 -P src/lite_models.py

# the pauses chapter's drawing (docs/models/pauses.glb): the piece and a strip of each board half, cut as they lie on
# the bed, after `just pieces` or `just board`; tests/pauses.test.mjs holds the cut to the page's measures
pauses:
    uv run --script src/cut_pauses.py

# everything, in order
all: art pieces board fallbacks render animate site lite

# what CI runs: lint, American spelling, data rules, the 2-D art pipeline with its checks, build reports, site links;
# and, off CI, the table talk card printed and measured
check: lint spelling-check art i18n-check test card-check

# the table talk card printed in Chromium on US Letter and A4 from every language's page, and its PDF measured
# (src/card_check.py): the trim the board's, the crop marks and the 100 mm bar true, the back behind the front and
# 6 mm inside its trim, Move the back exact, the QR code read; CI has no browser, so it skips it ($CI set)
card-check:
    @if [ -n "${CI:-}" ]; then echo "card-check: skipped (\$CI is set: no browser here; run it locally)"; else uv run --script src/card_check.py; fi

# American English: rewrite every British spelling a reader or a contributor sees (src/spelling.py; `--report` counts,
# `--kept` lists what stays and why), then run `just art` and `just i18n` to remake what follows from the sources
spelling:
    python3 -I src/spelling.py

# fail on any British spelling left, naming each
spelling-check:
    python3 -I src/spelling.py --check

# what each Chinese page shows before a scroll, measured in a browser (src/first_screen.py: data/first-screen.json),
# then the fonts cut again with each page's first-screen faces; after `just i18n` names a head its faces lack
first-screen:
    uv run --script src/first_screen.py
    uv run --script src/fonts.py
    uv run --script src/i18n.py

# the site's fonts: each language's characters cut from the fonts' own files into docs/fonts/ (src/fonts.py; the pinned
# sources download once into out/fonts-src/), then the pages' sheets and links; after `just i18n` names a character
# its fonts weren't cut for
fonts:
    uv run --script src/fonts.py
    uv run --script src/i18n.py

# fail if a translation is missing or stale, or the Chinese pages weren't rebuilt
i18n-check:
    uv run --script src/i18n.py --check

# ruff over the code
lint:
    uv tool run ruff check src render tests

# pytest: data rules, build reports (where built), site links; node: the studio's 3MF maker
test:
    uv run --with pytest --with opencc-python-reimplemented==0.1.7 --with beautifulsoup4==4.12.3 --with segno==1.6.6 pytest -q
    node --test "tests/*.test.mjs"

# Play's stage on a phone, measured in a browser (src/play_gaps.py): no band between its rows, one screen, nothing
# sideways, no errors; needs Playwright's Chromium, so not part of `check` (tests/play-stage.test.mjs holds the rules)
play-gaps *args:
    uv run --script src/play_gaps.py {{args}}

# the reader's design on every surface, in a browser (src/design_check.py): a design that changes every setting saved,
# each page's pieces, boards, 3D scenes and stills checked to carry it, then another tab changing it and the open pages
# following; tests/design-surfaces.json registers the surfaces. Needs Playwright's browsers, so not in `check`
design-check *args:
    uv run --script src/design_check.py {{args}}

# the site's performance budgets in a browser (src/perf_budget.py): nothing from elsewhere before a first paint, Build's
# objects on one WebGL context, the head's cycle without a layout a frame; needs Playwright's browsers, so not in `check`
perf-budget *args:
    uv run --script src/perf_budget.py {{args}}

# Play offline, in a browser (src/offline_check.py): each language's Play loaded once, then from its worker alone with
# the line cut (a game against the engine, the menu, 3D where seen, the offline page for a page not kept), then a deploy
# (the new build loaded before a game, never mid-game; its worker taking over, the old cache gone); needs Playwright's
# browsers, so not in `check` (tests/offline.test.mjs and tests/test_offline.py hold the worker and its list)
offline-check *args:
    uv run --script src/offline_check.py {{args}}

# the X2D slicer presets, flattened from the installed Bambu Studio's profiles, into out/x2d/
presets:
    python3 -I src/x2d_presets.py

# the studio's 3MFs, sliced: every feature left out must slice, with less of its slot's filament; and Build's piece test
# remade in designs of three to six filaments, each slot used, its colors in the G-code (needs Bambu Studio)
studio-proof: presets
    node src/studio_proof.mjs

# the Bambu PLA color catalog (data/bambu-pla.json), read from the installed Bambu Studio
colours:
    uv run --script src/bambu_colours.py

# the cards' Cantonese recordings (data/audio.json): fetched from Wikimedia Commons, checked, cut and encoded into
# docs/audio/ and docs/data/audio.json (needs the network and ffmpeg; the outputs are checked in)
audio:
    python3 -I src/audio.py

# Hear it on a phone: WebKit with touch, 20 taps on each Hear button of a character card and two dictionary cards,
# with iOS's focus loss, late voiceschanged and the audio's events between; the card must stay open and every sound
# start inside its tap (needs Playwright's WebKit; not part of check)
hear-check:
    uv run --script src/hear_check.py

# what Hear it's device voice is given for each card line, so it says the line's reading (homophones from Unihan for
# a character whose reading isn't its default): docs/data/say.json and data/unihan-readings.json; after just i18n
# (needs the network once, for Unihan.zip; the outputs are checked in)
sayas:
    python3 -I src/sayas.py

# a character's readings from Unihan and CUHK, before it goes into data/set.json (needs the network)
readings +chars:
    python3 -I src/readings.py {{chars}}

# install the pre-commit hooks
hooks:
    uv tool run pre-commit install --hook-type pre-commit --hook-type pre-push

# GIF and MP4 loops: exploded piece, board fold, flyover (Blender + ffmpeg)
animate:
    {{blender}} -b --python-exit-code 1 -P render/animate.py
    python3 -I src/encode_animations.py

# assemble the release assets into out/release/ (refuses on any failed build check)
package:
    python3 -I src/package_release.py

# the tag must be pyproject.toml's version, which the site's and README's download links carry (tests/test_site.py)
# tag and publish a release with the print files: just release v0.3.0 --prerelease
release version *flags: package
    test "{{version}}" = "v$(sed -n 's/^version = "\(.*\)"/\1/p' pyproject.toml)" || { echo "tag {{version}} is not pyproject.toml's version"; exit 1; }
    gh release create {{version}} out/release/* --title "Xiangqi learner's set {{version}}" --notes-file RELEASE_NOTES.md {{flags}}

# serve the website locally
serve:
    python3 -m http.server 8765 --directory docs
