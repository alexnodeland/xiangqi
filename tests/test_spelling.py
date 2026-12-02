"""American English (src/spelling.py): the converter rewrites the words a person reads and nothing a program reads, a
second run changes nothing, and English that is a translation's key changes with its page. `just spelling-check`, in
`just check`, holds the repo to it."""

import json
import re
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
import spelling as S  # noqa: E402

# Alex's list (2026-12-02), each British form with the American one
LIST = {
    "colour": "color", "colours": "colors", "colourway": "colorway", "coloured": "colored", "discolour": "discolor",
    "recoloured": "recolored", "centre": "center", "centred": "centered", "grey": "gray", "recognise": "recognize",
    "organise": "organize", "realise": "realize", "standardise": "standardize", "summarise": "summarize",
    "analyse": "analyze", "behaviour": "behavior", "favour": "favor", "favourite": "favorite", "honour": "honor",
    "neighbour": "neighbor", "harbour": "harbor", "labour": "labor", "armour": "armor", "rumour": "rumor",
    "flavour": "flavor", "catalogue": "catalog", "licence": "license", "licences": "licenses", "defence": "defense",
    "offence": "offense", "manoeuvre": "maneuver", "judgement": "judgment", "acknowledgement": "acknowledgment",
    "ageing": "aging", "modelling": "modeling", "modelled": "modeled", "labelling": "labeling", "labelled": "labeled",
    "travelling": "traveling", "travelled": "traveled", "cancelled": "canceled", "signalling": "signaling",
    "levelled": "leveled", "fuelled": "fueled", "jewellery": "jewelry", "fulfil": "fulfill", "skilful": "skillful",
    "enrol": "enroll", "instalment": "installment", "mould": "mold", "fibre": "fiber", "fibres": "fibers",
    "metre": "meter", "millimetre": "millimeter", "litre": "liter", "theatre": "theater", "lustre": "luster",
    "tyre": "tire", "plough": "plow", "practise": "practice", "practising": "practicing", "learnt": "learned",
    "spelt": "spelled", "amongst": "among", "whilst": "while", "towards": "toward", "draught": "draft",
    "programme": "program", "romanisation": "romanization", "colourise": "colorize",
}
# American spells these the same, or they mean something else
SAME = ["advise", "revise", "exercise", "compromise", "surprise", "expertise", "enterprise", "promise", "raise",
        "precise", "concise", "otherwise", "clockwise", "piecewise", "noise", "analyses", "dialogue", "cancellation",
        "backwards", "forwards", "draughts", "greyhound", "glamour", "acre", "genre", "massacre", "mediocre", "timbre"]


def test_every_word_on_the_list():
    for br, us in LIST.items():
        assert S.WORDS.get(br) == us, br


def test_words_american_shares_stay():
    for w in SAME:
        assert w not in S.WORDS, w


def test_prose_keeps_case_and_leaves_names():
    assert S.prose("Colour, the colours, a grey centre.") == "Color, the colors, a gray center."
    assert S.prose("colour-blind, mid-grey, single-colour") == "color-blind, mid-gray, single-color"
    kept = ("d.colours .colourway #colours --colour-x data-own-colours xq-colourway colours.json analyse() "
            "`colours` {colours, off} https://example.com/colour/ CATALOGUE key=colour")
    assert S.prose(kept) == kept


def test_a_heading_in_capitals_keeps_its_column():
    assert S.prose("   COLOUR  the board\n   TYPE    LXGW") == "   COLOR   the board\n   TYPE    LXGW"


JS = '''// the colour of the board
const colours = d.colours, key = "colours", label = t("Colours"), x = `<b class="colourway">${t("Any colour")}</b>`;
function analyse() { return { colours: grey, why: "the centre" }; }  /* analyse() and {colours: ...} */
localStorage.getItem("xq-colourway"); el.style.setProperty("--colour-x", "grey"); const r = /colour/;
'''
JS_US = '''// the color of the board
const colours = d.colours, key = "colours", label = t("Colors"), x = `<b class="colourway">${t("Any color")}</b>`;
function analyse() { return { colours: grey, why: "the center" }; }  /* analyse() and {colours: ...} */
localStorage.getItem("xq-colourway"); el.style.setProperty("--colour-x", "grey"); const r = /colour/;
'''

PY = '''"""The board's colours, centred."""
GREY = "grey"  # a grey wash
x = d["colours"] + f"{n} colours"
js = """const { catalogue } = D.state;  // the catalogue
return colours;"""
'''
PY_US = '''"""The board's colors, centered."""
GREY = "grey"  # a gray wash
x = d["colours"] + f"{n} colors"
js = """const { catalogue } = D.state;  // the catalog
return colours;"""
'''

HTML = '''<!-- the colourway -->
<p class="colourway" data-tip="centre" title="Pick a colour">Colours of PLA: "weapon", then "soldier".</p>
<p>說文: "毛炙肉也", and "Stop!", here.</p><code>colours</code>
<script>/* the colour */ const c = "colours";</script><style>/* grey */ .grey{content:"Grey"}</style>
'''
HTML_US = '''<!-- the colorway -->
<p class="colourway" data-tip="centre" title="Pick a color">Colors of PLA: "weapon," then "soldier."</p>
<p>說文: "毛炙肉也", and "Stop!", here.</p><code>colours</code>
<script>/* the color */ const c = "colours";</script><style>/* gray */ .grey{content:"Gray"}</style>
'''

JSON_IN = '{\n "_about": "The colour table",\n "colours": [{"id": "centre", "name": "Grey"}]\n}\n'
JSON_US = '{\n "_about": "The color table",\n "colours": [{"id": "centre", "name": "Gray"}]\n}\n'

MD = 'The colour, `just colours` and `data-own-colours`, [its licence](docs/LICENSE).\n\n```\ncolour\n```\n'
MD_US = 'The color, `just colours` and `data-own-colours`, [its license](docs/LICENSE).\n\n```\ncolour\n```\n'

JUST = '# the Bambu PLA colour catalogue\ncolours:\n    uv run --script src/bambu_colours.py\n'
JUST_US = '# the Bambu PLA color catalog\ncolours:\n    uv run --script src/bambu_colours.py\n'

CASES = [("docs/js/x.js", JS, JS_US), ("src/x.py", PY, PY_US), ("docs/x.html", HTML, HTML_US),
         ("data/x.json", JSON_IN, JSON_US), ("CLAUDE.md", MD, MD_US), ("justfile", JUST, JUST_US)]


@pytest.mark.parametrize("path,text,us", CASES, ids=[c[0] for c in CASES])
def test_each_format_changes_words_and_never_code(path, text, us):
    assert S.convert(path, text) == us


@pytest.mark.parametrize("path,text,us", CASES, ids=[c[0] for c in CASES])
def test_a_second_run_changes_nothing(path, text, us):
    once = S.convert(path, text)
    assert S.convert(path, once) == once


def test_quotes_punctuation_only_in_the_copy():
    assert S.convert("README.md", 'It meant "weapon", then "soldier".\n') == 'It meant "weapon," then "soldier."\n'
    assert S.convert("CLAUDE.md", 'symbols ("!", none, "?!", "?").\n') == 'symbols ("!", none, "?!", "?").\n'
    assert S.convert("src/x.py", 'f("resize", fit)  # not "flat", which\n') == 'f("resize", fit)  # not "flat", which\n'


def test_translation_keys_follow_their_english():
    src = {"_about": "keyed by the English", "units": {"Colours": "顏色", "Pick a plan for the <b>centre</b>.": "中路"},
           "js": {"Colourway: {name}": "配色：{name}", "colours": "鍵"}}
    text = json.dumps(src, ensure_ascii=False, indent=1) + "\n"
    out = json.loads(S.translations("data/i18n/zh-Hant.json", text, None))
    assert out["units"] == {"Colors": "顏色", "Pick a plan for the <b>center</b>.": "中路"}
    assert out["js"] == {"Colorway: {name}": "配色：{name}", "colours": "鍵"}  # a one-word lowercase key is code


def test_every_translation_table_is_found_by_its_shape():
    # a fourth language beside zh-Hant.json (design/cantonese: data/i18n/yue.json), in its own layout
    yue = {"units": {"Pick a plan for the centre.": "揀個中路嘅計劃。"}, "js": {"Your own colours": "你自己嘅配色"}}
    text = json.dumps(yue, ensure_ascii=False, indent=2) + "\n"
    out = S.convert("data/i18n/yue.json", text)
    assert json.loads(out) == {"units": {"Pick a plan for the center.": "揀個中路嘅計劃。"},
                               "js": {"Your own colors": "你自己嘅配色"}}
    assert out == json.dumps(json.loads(out), ensure_ascii=False, indent=2) + "\n"  # its layout kept
    lock = json.dumps({"rules/palace/text": {"en": "0a1b2c", "zh": "3d4e5f"}}, indent=1) + "\n"
    assert S.table(lock) is None  # the lock is no table: its keys are paths, not English


def test_a_table_s_data_section_keeps_its_paths():
    # yue.json's "data" is keyed by data/set.json's paths (a glossary id may look British): never renamed
    yue = {"_about": "keyed by the English", "units": {"Colours": "顏色"}, "js": {},
           "data": {"glossary/centre/def": "九宮正中", "rules/colour/text": "=zh-Hant"}}
    out = json.loads(S.convert("data/i18n/yue.json", json.dumps(yue, ensure_ascii=False, indent=1) + "\n"))
    assert out["units"] == {"Colors": "顏色"} and out["data"] == yue["data"]


def test_language_pages_are_generated_so_out_of_scope():
    for page in ("docs/zh-hant/index.html", "docs/zh-hans/guide.html", "docs/yue/studio.html", "docs/ko/play.html"):
        assert any(re.search(rx, page) for rx, _ in S.EXCLUDE), page
    for page in ("docs/index.html", "docs/studio.html", "docs/js/bar.js", "data/i18n/yue.json"):
        assert not any(re.search(rx, page) for rx, _ in S.EXCLUDE), page


def test_two_keys_that_meet_with_different_chinese_stop_the_run():
    src = {"units": {"Colour": "顏色", "Color": "色"}, "js": {}}
    with pytest.raises(SystemExit):
        S.translations("data/i18n/zh-Hant.json", json.dumps(src, ensure_ascii=False, indent=1) + "\n", None)


def test_the_lock_follows_the_english_and_keeps_every_language():
    before = json.dumps({"rules": [{"id": "palace", "text": "The centre", "text_zh": "中心"}]})
    after = json.dumps({"rules": [{"id": "palace", "text": "The center", "text_zh": "中心"}]})
    lock = json.dumps({"rules/palace/text": {"en": S.fingerprint("The centre"), "yue": S.fingerprint("正中"),
                                             "zh": S.fingerprint("中心")}})
    new = json.loads(S.relock(before, after, lock))
    assert new["rules/palace/text"] == {"en": S.fingerprint("The center"), "yue": S.fingerprint("正中"),
                                        "zh": S.fingerprint("中心")}


def test_data_pairs_are_i18n_s():
    pytest.importorskip("bs4")
    import i18n
    data = json.loads((ROOT / "data" / "set.json").read_text(encoding="utf-8"))
    assert S.data_pairs(data) == i18n.data_pairs(data)


def test_a_planted_british_word_is_caught():
    page = (ROOT / "docs" / "guide.html").read_text(encoding="utf-8")
    assert S.convert("docs/guide.html", page) == page
    planted = page.replace("<p>", "<p>The colour of the board. ", 1)
    assert S.convert("docs/guide.html", planted) != planted
