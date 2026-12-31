<div align="center">

<img src="docs/media/assemble.gif" alt="All 32 pieces settling onto the board" width="720">

# 象棋 Xiangqi

### A Chinese chess set that teaches you to read it

Oracle-bone tops · simplified & traditional · Mandarin & Cantonese · sayings underneath · a board that is its own case

🧪 **Status: designed and checked in CAD, not printed yet.** Print the two coupons first, and open an issue with what you find.

[![ci](https://github.com/alexnodeland/xiangqi/actions/workflows/ci.yml/badge.svg)](https://github.com/alexnodeland/xiangqi/actions/workflows/ci.yml)
[![pages](https://github.com/alexnodeland/xiangqi/actions/workflows/pages.yml/badge.svg)](https://xiangqi.alexnodeland.com/)
[![models: CC BY-NC-SA 4.0](https://img.shields.io/badge/models-CC%20BY--NC--SA%204.0-8a6f3a)](LICENSE-MODELS.md)
[![code: MIT](https://img.shields.io/badge/code-MIT-5a3818)](LICENSE)

**[🌐 Website](https://xiangqi.alexnodeland.com/) ([简体中文](https://xiangqi.alexnodeland.com/zh-hans/) · [繁體中文](https://xiangqi.alexnodeland.com/zh-hant/)) · [📖 Companion guide](https://xiangqi.alexnodeland.com/guide.html) · [⬇️ Download the prints](https://github.com/alexnodeland/xiangqi/releases/tag/v0.4.0)**

</div>

---

## ✨ Every piece tells you four things

<img src="docs/img/pieces-tops.jpg" alt="The fourteen tops in ancient script" width="100%">

| | | |
|:-:|---|---|
| 🏺 | **Top** | The oldest attested form of the character: oracle bone, bronze or seal script, from public-domain tracings of real inscriptions. Where two old forms survive, red and black wear different ones. |
| 🔤 | **Side** | Simplified + Mandarin pinyin, traditional + Cantonese Jyutping, evenly spaced around the rim: **车 jū · 車 geoi1** |
| 🪙 | **Underside** | A well-known saying with the piece's own character, set like a Chinese cash coin around the magnet: **過河卒子**, a soldier across the river can't go back |
| 🧲 | **Inside** | A sealed 4 × 6 mm magnet on a 1/2-inch steel disc: about 3.5 g in the hand, and the disc backs the magnet so it grips the board harder |

<table><tr>
<td width="50%"><img src="docs/media/explode.gif" alt="A piece coming apart into its layers"></td>
<td width="50%"><img src="docs/img/pieces-undersides.jpg" alt="The coin-style sayings on the undersides"></td>
</tr><tr>
<td><img src="docs/img/pieces-turn-black-general.jpg" alt="将 jiàng · 將 zoeng3 around the black general"></td>
<td><img src="docs/img/pieces-coupon.jpg" alt="Four pieces with their side text"></td>
</tr></table>

## 🪵 The board is the case

<div align="center"><img src="docs/media/fold.gif" alt="The lid folding shut over the pieces" width="640"></div>

The board folds at the river on a hinge that turns on a 3 mm steel rod. Flip it over and the halves are trays that close rim to
rim into a **16 mm** case:

- 🕳️ **32 wells**, one per piece, each with its character's lineage on the floor: oracle bone → bronze → seal → modern
- 🗺️ **A picture guide to every move** inside the lid, with the pieces' own tops as icons
- 🔢 **File numbers 一…九** behind each back rank, and 💬 **table talk** in the margins (check, capture, draw) in
  Mandarin and Cantonese: fine enough to need a 0.2 mm nozzle, so on a 0.4 switch it off on the Design page
- 🧲 **Hidden magnets and steel**, sealed in at two print pauses, and catch magnets to hold it shut
- 🪶 **Rubber feet and chamfered edges**: it sits quietly on the table and closes softly

<table><tr>
<td><img src="docs/img/board-tray-lineage.jpg" alt="The lineage on the well floors"></td>
<td><img src="docs/img/board-lid-guide.jpg" alt="The move guide inside the lid"></td>
</tr><tr>
<td><img src="docs/img/board-open.jpg" alt="Open, pieces in their wells"></td>
<td><img src="docs/img/board-closed.jpg" alt="Closed"></td>
</tr></table>

<div align="center"><img src="docs/media/flyover.gif" alt="A flyover of the board set up for a game" width="640"></div>

## 🖨️ Print it

Everything is on **[release v0.4.0](https://github.com/alexnodeland/xiangqi/releases/tag/v0.4.0)**, a pre-release until the first prints are in: Bambu Studio 3MFs
with every part's filament pre-assigned, plus STL and STEP. The details are in **[PRINTING.md](PRINTING.md)**.

| | File | What | Nozzle |
|:-:|---|---|:-:|
| 1️⃣ | `xiangqi-coupon.3mf` | **Print first.** Four real pieces with every tone mark and both text colors, ~2.5 h | 0.2 |
| 2️⃣ | `xiangqi-hinge-coupon.3mf` | **Print first.** The middle of the hinge, three magnet pockets a side: the fold on the rod, pauses, grip | 0.4 |
| ♟️ | `xiangqi-pieces-red.3mf` / `-black.3mf` | Sixteen weighted pieces per plate, ~9 h each, two pauses | 0.2 |
| 🪵 | `xiangqi-board.3mf` | Both halves and the hinge in one print, face down, ~8.5 h, two pauses | 0.4 |
| 📦 | `xiangqi-stl.zip` · `xiangqi-step.zip` | Every part for other slicers, and CAD for remixing | |

**🧰 You'll need**

- 83 magnets, 4 × 6 mm: 32 in the pieces, 45 sealed in the board, 6 catches
- 45 thin magnets, 4 × 1.6 mm, sealed 0.6 mm under the lid's points
- 32 steel discs, 1/2 inch × 1 mm (up to 1.2 mm fits), sold as magnet strike plates, for the pieces:
  [one 250 pack on Amazon](https://www.amazon.com/totalElement-Steel-Discs-Strike-Plates/dp/B091J97J2B). Not 304 stainless, which is barely magnetic.
- 1 stainless rod, 3 × 200 mm: the hinge pin
- 4 round rubber bumpers, 8 mm across and 2–2.5 mm thick (e.g. 3M Bumpon SJ5302), for the feet
- PLA in bronze, off-white and black for the pieces; cream, brown and white for the board

**🎨 Filament slots on a Bambu X2D** (AMS on the left nozzle, one spool on the right)

- Slot 1 is the bulk color (bronze or cream) and goes on the **right** nozzle.
- Slots 2 and 3 come from the AMS.
- The pieces' side-text bands then switch nozzles instead of swapping filament.

**⏸️ Two pauses per print**

- **Pieces:** at **2.6 mm** drop a steel disc into each piece, then at **8.6 mm** a magnet, which snaps onto the disc.
- **Board:** at **2.4 mm** press the thin magnets into the lid, then at **7.6 mm** drop the magnets into the storage
  half and the catch magnets into both far rims.
- Every file carries its own pauses. At each one the bed drops 50 mm, so there is room to reach in, and comes back up
  when you resume. Check that the preview's layer slider shows both before you print.
- 🧭 **One polarity rule for every magnet under a point:** touch the end that goes in first to a finished piece's
  underside. If it pulls, drop it in that way. (For the piece coupon's first four, before any piece exists, take them
  off one stacked column without turning them over.) The catches go in opposite ways in the two halves: turn the stack
  over between them, so each pair pulls the board shut.

## 📚 Learn as you play

**[Learn](https://xiangqi.alexnodeland.com/guide.html)**, the site's guide, is five chapters, each a page. It starts with **[how to play](https://xiangqi.alexnodeland.com/guide.html)**: the goal and the rules in a minute. Then **[the pieces](https://xiangqi.alexnodeland.com/learn-pieces.html)**, one at a time on one board:

- how it moves: the lid's diagram, the rule, the saying players use where there is one (馬走日, 象走田),
  and a board to try it on
- how its character grew from a picture, and why red and black differ
- its readings in Mandarin and Cantonese
- the saying on its underside

After the pieces: **[how to read a move](https://xiangqi.alexnodeland.com/learn-reading.html)** (炮二平五!), **[first strategy](https://xiangqi.alexnodeland.com/learn-strategy.html)** for opening, attack and defense, and **[the table talk](https://xiangqi.alexnodeland.com/learn-talk.html)**.

| | Mandarin | Cantonese |
|---|---|---|
| check | 将军 jiāngjūn | 將軍 zoeng1 gwan1 |
| capture | 吃 chī | 食 sik6 |
| draw | 和棋 héqí | 打和 daa2 wo4 |
| play chess | 下棋 xiàqí | 捉棋 zuk1 kei2 |

**How the history was handled:**

- Every glyph is a traced, attested form. Nothing is drawn from memory.
- Disputed etymologies are flagged as disputed.
- Every reading and saying is checked against at least two dictionaries: Wiktionary, Taiwan MOE, CUHK, words.hk
  and CantoDict.

The notes are in [`ref/etymology-research.md`](ref/etymology-research.md) and
[`ref/sayings-and-talk.md`](ref/sayings-and-talk.md).

## 🛠️ Build it yourself

Everything is generated from source: **FreeCAD** (headless) for the solids, **Blender** for renders and
animations, Python with [`uv`](https://docs.astral.sh/uv/) for the 2-D artwork, and [`just`](https://just.systems)
to drive it.

```sh
just check     # lint, spelling, data rules, the 2-D art pipeline and its printability checks, site links (what CI runs)
just all       # + pieces (FreeCAD), board (FreeCAD), fallbacks, renders, animations, site models
just serve     # the website at http://localhost:8765
just release v0.4.0 --prerelease
```

```mermaid
flowchart LR
  T["ref/glyphs<br/>tracings"] --> G["glyphs.py<br/>tops · lineage · icons"]
  D["data/set.json<br/>every word"] --> P["pieces.py<br/>FreeCAD"]
  G --> P
  G --> F["boardface.py · guide.py<br/>board art"]
  D --> F
  F --> B["board.py<br/>FreeCAD"]
  P --> R["render · animate<br/>Blender"]
  B --> R
  R --> W["docs/<br/>website"]
  P --> Z["release<br/>3MF · STL · STEP"]
  B --> Z
```

**✅ What gets checked** (`just check` runs on every push)

- **Spelling:** American English throughout, held by `src/spelling.py` (`just spelling-check`).
- **Words:** [`data/set.json`](data/set.json) holds every printed word.
  - Each saying has four characters and contains its piece's character.
  - Pinyin and Jyutping syllables match the characters one for one.
  - The board's printed table talk must match the data.
- **Glyphs:** every top traces back to a public-domain source listed in `ref/glyphs/SOURCES.md`.
- **Printability:** every glyph, letter and diagram is tested on a raster for strokes thinner than the nozzle allows
  and gaps it would merge.
- **Grid:** the board grid is checked against Josh-3D's original, to within 0.02%.
- **The heavy builds** check themselves, and a release refuses any failed check:
  - **Pieces:** every inlay is flush and conserves volume.
  - **Board:** the halves never collide across a 0° to 180° fold sweep, the feet nest when closed, the stored pieces
    clear the lid, and every part fits the bed and the X2D's two-nozzle zone.

## 🙏 Credits & licenses

- **Base model:** [“Chinese Chess w/magnets!” by Josh-3D](https://makerworld.com/models/153096) (CC BY-NC-SA). This
  remix keeps his piece profile, magnet pockets, board and grid, and his board that folds into its own case. His
  original files are not redistributed; get them from MakerWorld.
- **Glyph tracings:** Wikimedia Commons, [Ancient Chinese Characters project](https://commons.wikimedia.org/wiki/Commons:Ancient_Chinese_characters_project), public domain.
- **Etymology:** English Wiktionary and the CUHK 漢語多功能字庫.
- **Fonts:** Noto Sans CJK SC/TC on the prints (SIL OFL 1.1, in `fonts/`); the website sets its characters in
  [LXGW WenKai](https://github.com/lxgw/LxgwWenKai) and its text in Noto Sans (both OFL, served by Google Fonts).
- **Computer opponent:** the website's play page runs [XQWLight](https://github.com/xqbase/xqwlight) by Morning Yellow
  (xqbase.com), served unchanged with [its license](docs/vendor/xqwlight-6221733/LICENSE) in `docs/vendor/`.

| | License |
|---|---|
| 🧊 Models, renders, artwork, guide text | [CC BY-NC-SA 4.0](LICENSE-MODELS.md) |
| 💻 Code | [MIT](LICENSE), except `docs/js/play-worker.js` |
| ♟️ XQWLight, the play page's engine (`docs/vendor/`), and `docs/js/play-worker.js`, which calls it directly | [GPL-2.0-or-later](docs/vendor/xqwlight-6221733/LICENSE); the engine is unmodified |
| 🔤 Fonts | [OFL 1.1](fonts/LICENSE-Noto-CJK.txt) |
| 🏺 Glyph tracings | Public domain, [sources](ref/glyphs/SOURCES.md) |
