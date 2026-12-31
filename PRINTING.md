# Printing and technical notes

A remix of **Josh-3D's "Chinese Chess w/magnets!"** ([MakerWorld 153096](https://makerworld.com/models/153096),
**CC BY-NC-SA**). The magnetic pucks and board geometry are his. This remix keeps the license: personal and
non-commercial use, share-alike, credit to Josh-3D.

What changed:

- **Tops:** the oldest attested form of each piece's character (oracle bone, bronze or seal script), from
  public-domain vector tracings of attested forms. They replace the original pictograms.
- **Sides:** simplified character · Mandarin pinyin · traditional character · Cantonese Jyutping, evenly spaced around
  each puck. They're inlaid flush in the piece's own face color.
- **Undersides:** each piece carries a well-known saying containing its own character, laid out like a Chinese cash
  coin around the magnet (red's in simplified, black's in traditional).
- **Board margins:** file numbers 一…九 behind each back rank, and table talk along the sides (check, capture,
  draw…) in Mandarin and Cantonese.
- **Board:** folds at the river and is its own case.
  - Half A stores all 32 pieces in wells. Each well floor shows that piece's lineage (oracle → bronze → seal →
    modern).
  - Half B's inside is a picture guide to how every piece moves.
  - The board's magnets are sealed in, out of sight: 45 under each half's points and three catch pairs in the far
    rims. The hinge turns on a 3 mm stainless rod.
  - Rubber bumpers in its feet; every outer edge chamfered.
- **Weight:** each piece carries its magnet sealed inside, with a 1/2-inch steel disc above it: about 3.5 g a piece,
  against about 2.5 g for the original. The disc also backs the magnet, so it grips the board harder. (Printing the
  pieces at 100% infill makes them about 5 g, and each plate takes about 14 h instead of 9.)
  - The river reads 楚河 · Chǔ hé · co2 ho4 and 漢界 汉界 · Hàn jiè · hon3 gaai3.

## Before printing

The whole set has been printed once (2026-12-27 to 12-31, on an X2D): the pieces on a 0.2 mm hotend and the board on
0.4. What that taught is in **What printing the set taught** below, and the 3MFs with project settings carry it.

1. **Open `out/pieces/xiangqi-coupon.3mf` in Bambu Studio.** Check for 4 objects with 5 parts each: body, side
   text, top disc, top glyph and underside saying, on filaments 1, 2 and 3. If Bambu won't take a file, use the copy with the same
   name in `out/fallback/`. Those carry Josh-3D's project settings block and ask you to switch the printer to the
   X2D.
2. **Print the two coupons, in two rounds.** The first needs no hardware; the second needs the magnets and steel discs.
   Each check names what a failure points to in the CAD. With the hardware already in hand, do both in one print: at
   each pause, measure the open pocket first, then drop the part in.

### Round 1: no magnets or discs yet

Print `xiangqi-coupon.3mf` (0.2 mm nozzle, about 2.6 h) and `xiangqi-hinge-coupon.3mf` (0.4 mm, under 1 h). They
pause as for a real print (see Print): at each one the pocket is open, so measure it, then resume and let it seal
over empty. These pieces are for testing only.

| Check | Expect | If not |
|---|---|---|
| Piece disc pocket, at the 2.6 mm pause | 13.2 mm across, 1.3 mm deep | A ½-inch disc (12.7 mm) needs ≥ 12.9 mm: raise `WDISC_D` in `src/pieces.py` |
| Piece magnet pocket, at the 8.6 mm pause | 4.2 mm across | The case test's 4 mm magnets refused 4.09 and went into 4.19 snug: raise `POCKET_R` |
| Lid magnet pockets (hinge coupon, half B), at 2.4 mm | 4.19 mm across, 1.8 mm deep | Raise `LID_MAG_D` / `LID_MAG_POCKET` in `src/board.py` |
| Board magnet pockets (hinge coupon, half A), at 7.6 mm | 4.19 mm across, 6.2 mm deep | Raise `MAG_D` / `MAG_POCKET` |
| Tone marks and pinyin on the rim | Every mark separate and readable | Thin or merged strokes: raise the rim text size, or check the purge between colors |
| Top glyph, underside saying | Clean edges, no color bleeding into the body | Bleed: raise the flushing volumes in Bambu Studio before touching the CAD |
| Hinge coupon, on the 3 mm rod | Folds a full 180° by hand, without force or clicking, and stops flat when opened | Stiff: check the bore with the case test's gauge (`BORE`); welded: raise `KN_GAP` (0.5 mm); doesn't stop flat: check `flat_open_stop` |
| 九宮 with its readings, and the margin talk (on the full board only) | Readable at arm's length | The palace's characters are as large as the palace allows (8.8 mm) under 4.2 mm readings (`ROM_EM` in `src/boardface.py`), which printed clean on a 0.4. The margin talk is 3.4 mm (`TALK_FONT`) and needs a 0.2: on a 0.4 leave it off (see What printing the set taught) |

### Round 2: with the hardware

Print the piece coupon again with the steel discs and magnets in, and the hinge coupon with three thin magnets in
half B and three magnets in half A.

| Check | Expect | If not |
|---|---|---|
| Discs drop in flat at the pause, sticky side down if they have backing | Flush, nothing standing proud | Proud: the pocket is too shallow (`WDISC_T_MAX`) |
| Magnets drop in and snap onto the disc | Seated, below the next layer | Proud: `MAGNET_L_MAX`, `MAG_POCKET` |
| A finished piece on a board magnet (hinge coupon, half A) | Holds when the coupon is turned on its side | Weak: thinner skin (`SKIN_A`) or a stronger magnet grade |
| A piece over a lid magnet (hinge coupon, half B) | Pulled onto its point, as on half A | Weak: the magnet is too far down (`LID_SKIN`, which can't go under the face layer, `INLAY`) |
| Weight in the hand | About 3.5 g, against the original's 2.5 g | Feels light: switch the piece plates to solid infill, or add a second disc (see ROADMAP.md) |
| Polarity | Every magnet goes in the same way round | See Hardware: the first four come off one stacked column |

What has been checked:

- **Geometry:** every build check passes (`out/*/report.json`), and the board's fold has been swept from 0° to
  180°.
- **Bambu's importer** reads every part's filament.
- **The case test** (`out/board/xiangqi-case-test.3mf`, printed 2026-12-26): 4 × 6 mm magnets refused 3.99 and
  4.09 mm pockets and went into 4.19 snug; a stand-in piece slid about over a 1/2-inch steel disc and held its point
  over a thin magnet, harder 0.6 mm under the face than 1.0; the rod slid through the 3.4 mm bores; the gauge combs,
  reprinted, passed it down to 3.2 mm round and gripped it at 3.0 mm across a hexagon's flats.
- **Pauses:** Bambu Studio's command-line slicer writes each file's pauses where they belong, the bed's drop and
  return included.
- **Slicing:** the five released files slice on the X2D presets with every filament in use (table below). That's through
  the `out/fallback/` copies, because Bambu Studio's command-line slicer needs a project-settings block. The
  preset-free files in `out/` are meant for the GUI, which is step 1.

## Files

| Path | What |
|---|---|
| `out/pieces/xiangqi-coupon.3mf` | **Print first.** 4 real pieces (將 傌 俥 卒) covering every tone mark, the hardest strokes and both text colors. |
| `out/pieces/xiangqi-pieces-red.3mf`, `-black.3mf` | 16 pieces per plate, every part's filament pre-assigned. |
| `out/board/xiangqi-case-test.3mf` | The test that settled the lid's magnets and the hinge's rod (see What has been checked). A small board through the board's own functions: the middle 80 mm of the hinge, three points a side, two wells and a catch, shutting into a box. Its slab's magnet pockets are a fit ladder, its lid the board's own; beside it lie the rod's bore and grip gauges, the board's two hinge ends and two stand-in pieces. |
| `out/board/xiangqi-hinge-coupon.3mf` | **Print first.** The middle 80 mm of the hinge, both halves, with three of each board pocket. Check that it folds 180° freely on the rod. |
| `out/board/xiangqi-board.3mf` | The folding board, open, face down, the knuckles printed apart for the rod. |
| `out/pieces/variants/*.step`, `out/board/board.step` | CAD for further remixing. |
| `render/*.png` | Previews. |
| `out/*/report.json` | Every check the build ran. |

## Nozzles and filaments

**Nozzles:**

- **Pieces: a matched pair of 0.2 mm hotends.** Every stroke is at least 0.25 mm, so tone marks, top glyphs and
  coin characters keep their detail. Bambu Studio's X2D 0.2 presets assume both nozzles are 0.2.
- **Board: the 0.4 mm pair.** Its artwork is designed to 0.4 rules (strokes 0.5 mm, gaps 0.3 mm), which keeps it
  a ~8.5 h print. The margin talk is the exception: it is finer, and reads cleanly only from a 0.2 (below). Filled
  PLAs such as wood and marble can't go through a 0.2 at all (Bambu marks them incompatible and has no 0.2 presets
  for them), so a board in those prints on the 0.4 with the talk left off.

**Mapping on your X2D** (AMS on the left nozzle, one spool on the right):

| Slot | Pieces | Board | Nozzle |
|---|---|---|---|
| 1 | bronze body | cream body | **right** (the single spool: the bulk color) |
| 2 | off-white: red's tops, side text and underside; black's glyphs | brown: field, lineage, move guide | left (AMS) |
| 3 | black: black's tops, side text and underside; red's glyphs | white: lines and margin text | left (AMS) |

With this mapping, every layer of the pieces' side-text band switches nozzles rather than swapping filament. The
AMS only swaps between 2 and 3 in a piece's top and bottom millimeter and in the board's face layers. Set the
filament-to-nozzle grouping in Bambu Studio's filament panel.

Red's pieces are the white-topped ones; red moves first. Put a real red in slot 2 if you like.

## Print

Bambu Studio's command-line slicer (02.09.02.65) on the X2D system presets, PLA Basic in three slots: the pieces on
a pair of 0.2 mm hotends at 0.10 mm layers, the board on 0.4 mm at 0.20 mm. Every file slices onto one plate, every
part lands on its filament, each stops at its two pauses, and the weights include purge. Times are the model printing
time.

| File | Nozzle | Layers | Time | Filament (slots 1 / 2 / 3) | Filament changes |
|---|---|---|---|---|---|
| piece coupon (4) | 0.2 | 0.10 mm | ~2.6 h | 14 / 21 / 1 g | 69 (both sides on one plate) |
| red plate (16) | 0.2 | 0.10 mm | ~9.2 h | 28 / 6 / 2 g | 9 |
| black plate (16) | 0.2 | 0.10 mm | ~8.9 h | 26 / 3 / 5 g | 9 |
| hinge coupon | 0.4 | 0.20 mm | ~0.7 h | 11 / 2 / 0.3 g | 1 |
| board | 0.4 | 0.20 mm | ~8.5 h | 143 / 34 / 6 g | 3 |

The CLI put every filament on one nozzle. Assign them across both nozzles in the GUI and the coupon's changes
become fast nozzle swaps.

- **Pieces:**
  - Print with the 0.2 mm hotends at 0.08–0.10 mm layers (the X2D 0.2 presets).
  - They print top face down, as in the original, at the preset's infill.
  - Two pauses per plate, for the steel discs and then the magnets (below).
  - Every stroke is at least 0.25 mm (glyphs at least 0.28 mm).
- **Board:**
  - Print at 0.2 mm layers, face down and open, about 225 × 246 mm.
  - It sits at x 26–251 mm, inside the X2D's two-nozzle zone (x ≥ 20.5).
  - Only the first 0.6 mm (the face) and the 0.4 mm lineage layer on half A's tray floor change color.
  - The hinge's seven knuckles print apart around one 3.4 mm bore. The 3 mm steel rod slides in from the board's
    edge after printing, its last 8 mm tapped into a hexagonal hole at the far end; a 1.6 mm hole there lets a wire
    push it back out. The halves are 0.4 mm apart where closest.
- **Closed:** the case is 16.0 mm thick plus the hinge spine.
- **Stored pieces:** each stands in a Ø22 × 4.8 mm well with 0.3 mm of clearance and 0.8 mm of headroom under the
  lid.
- **Print pauses:** every file carries its own. At each one the bed drops 50 mm, so there is room to reach in, and
  comes back up when you resume. Each shows in Bambu Studio's preview as a custom G-code on the layer slider, on the
  first layer above its height at the file's layer height (0.10 mm for the pieces, 0.20 for the board's files).
  Before printing, check that the slider shows both. At another layer height, or if one is missing, add a pause on
  the first layer above its height (right-click the slider there, then Add pause).
  - **Pieces, at 2.6 mm** (before the 2.7 mm layer): drop a steel disc flat into each piece's wide pocket. The
    layers that close it leave a slot, then a square, before the round magnet pocket: each line over the disc is
    held at both ends. (A straight-cut pocket printed its edge in mid-air over the disc, and the lines that ran into
    it tore away.)
  - **Pieces, at 8.6 mm** (before the 8.7 mm layer): drop a magnet down each piece's narrow pocket; it snaps onto the
    disc, so it needs no glue.
  - **Board, at 2.4 mm** (before the 2.6 mm layer): press the 45 thin magnets (4 × 1.6 mm) into half B's pockets.
  - **Board, at 7.6 mm** (before the 7.8 mm layer): press the 45 board magnets into half A's pockets, and the six catch
    magnets into the far rims.
  - **Polarity:** see Hardware below. Once a magnet is printed over, its polarity is fixed.
  - **Glue:** a dot of CA under each board magnet stops it jumping to the nozzle.
  - The hinge coupon has three of each board pocket, so it rehearses both board pauses.
- **Play:** the board stands on four rubber bumpers, one in each foot, level with the hinge (the knuckles reach
  3.5 mm below the rims). Opened flat, the river edges stop it 2-3° past flat, so it never folds backwards. When
  closed, the feet nest in the other half's recesses, bumpers and all, and line the halves up.
- **Edges:** every outer edge of the case has a 0.8 mm chamfer; the river seam stays square.
- **Grip:** the board magnets sit 1.4 mm under the face (the original's were 2.0 mm), so pieces grip a little
  harder than on Josh-3D's board. Half B's thin magnets sit 0.6 mm under, right below the face layer.

## What printing the set taught

The first full set (X2D, Textured PEI, 2026-12-27 to 12-31). The 3MFs with project settings (`out/fallback/`,
`src/fallbacks.py`) carry the settings below; set them by hand if you start from the plain files.

- **Avoid crossing walls, for every file** (Quality > Avoid crossing walls). The pieces' magnet and disc pockets stand
  open for 6 mm between the pauses, and the green plate's travels crossed them about 2,800 times, dragging strings
  into the holes, which can't be picked clean with sixteen pieces on the bed. With it on, no travel crosses a pocket,
  for about 9 minutes more a plate.
- **The board's first layer** carries the face's small islands of text and lines, and on the first attempt they lifted
  and the next color tore them up. What held them: the plate washed with dish soap and water, the bed at 65 °C for
  the first layer and 60 °C after (the PLA preset's 55 wasn't enough), the first layer at 25 mm/s for walls and
  50 for infill, and its lines 0.42 mm wide rather than 0.5. Classic walls: Arachne didn't make the small text cleaner.
- **The margin talk needs a 0.2 mm nozzle.** At 3.4 mm its readings and its denser traditional characters printed
  dotted and blotted on a 0.4, in every test: larger text, bold strokes and Arachne. On a 0.4, turn the table
  talk off on the Design page; the table-talk card carries every word. The river, the palace (at its 4.2 mm readings)
  and the file numbers print clean on a 0.4.
- **The move guide inside the lid prints as a 0.4 mm inlay on the tray floor.** Its notes at 3.6 mm closed up there;
  the names at 4.6 mm and the diagrams printed clean.
- **Pauses come at the start of a layer.** Watch for the layer number the slicer shows (on the printer's screen, for
  example 13/57), not the clock: the time estimate drifts by several minutes.
- **Magnets** press snug into their 4.19 mm pockets. Each should sit just below the pocket's rim: the layer that closes it passes
  0.3-0.4 mm above a seated magnet, so one standing proud is hit by the nozzle.
- **Bambu Studio may ask** to sync the nozzle and AMS information, then how to group the filaments, when a file
  first opens. Answer both before slicing; slicing waits on them.

## Hardware

| Qty | Part | Where |
|---|---|---|
| 32 | 4 × 6 mm magnets | pieces, sealed in at a print pause on top of the steel disc |
| 32 | 1/2-inch (12.7 mm) steel discs 1 mm thick (up to 1.2 mm fits: measure other discs before printing), sold as magnet strike plates (e.g. [totalElement, 250 pack](https://www.amazon.com/totalElement-Steel-Discs-Strike-Plates/dp/B091J97J2B)). 3/8-inch or 10 mm discs fit too. Plain or adhesive-backed; mild steel or 430 stainless, not 304, which is barely magnetic | pieces, sealed in at a print pause: weight, and a backing plate for the magnet |
| 45 | 4 × 6 mm magnets | half A, under the points, sealed in at a print pause |
| 45 | 4 × 1.6 mm magnets | half B, 0.6 mm under the points, sealed in at a print pause |
| 6 | 4 × 6 mm magnets | catch magnets, three in each half's far rim, sealed in at the 7.6 mm pause |
| 1 | 3 mm stainless rod, 200 mm | the hinge pin: it slides in from the board's +x edge and its far end taps into a hexagonal hole |
| 4 | Round rubber bumpers, 8 mm across, 2-2.5 mm thick (e.g. 3M Bumpon SJ5302) | one in each foot's seat |

**Polarity:**

One rule covers every magnet under a point, in the pieces and in both halves of the board: **touch the end that goes
in first to a finished piece's underside. If it pulls, drop it in that way.** It works for both prints:

- **Board** (printed face down): a magnet's lower end ends up under the playing face, so it has to pull a piece's
  underside.
- **Pieces** (printed top down): a magnet's upper end ends up at the underside. A lower end that pulls the
  reference's underside leaves the reference's own pole at the new piece's underside.
- **The very first four** (the piece coupon, before any finished piece exists): stack them into one column and take
  each off the top without turning it over. From then on, a coupon piece is the reference.
- **Shut,** half A's and half B's magnets face each other pole to pole and push the halves apart; the catches hold
  it shut against that.
- **Catch magnets** go in opposite ways in the two halves, because the rims meet face to face: drop one half's three
  as a stack hands them over, then turn the stack over for the other half's three. Each pair then pulls the board
  shut. They seal in at the 7.6 mm pause, with half A's magnets.


## The move guide (inside the lid)

Eight panels, read like the traditional piece order:

- **Back row:** a key (象棋 xiàngqí · zoeng6 kei4, the symbols, "Red moves first"), then General, Advisor,
  Elephant.
- **Front row:** Horse, Chariot, Cannon, Soldier.

Each panel shows the piece's two tops (red's and black's, the same glyphs as on the pieces) with their characters,
the English name and pinyin, a diagram on board points, and a short note.

**Symbols:** ● this piece, ○ can move here, ■ a piece in the way, ✕ not allowed, ◉ can capture, ≈ the river.

**The diagrams show:**

- the palace for the general and advisor
- the elephant's two-point diagonal, which a piece in between blocks and which never crosses the river
- the horse's straight-then-diagonal step and its blocked "leg"
- the chariot sliding any distance
- the cannon jumping its screen to capture
- the soldier before and after the river

The diagrams are data, `data/move-guide.json`. The guide's piece cards on the website draw the same file.

**Text:** the note text is 2.6 mm cap height, at the limit of a 0.4 nozzle. `out/board/guide.json` records how much
of the ink is that fine (letter joins and arrow tips, about 8%).

## Under each piece: a saying, like a coin

The magnet sits in the middle like the hole of a 方孔錢 cash coin. Around it are a rim, a square frame and four
characters, upright, read clockwise from the top. Each saying is a dictionary headword containing the piece's own
character. Readings, meanings and sources are in `ref/sayings-and-talk.md`.

| Piece | Red | Black |
|---|---|---|
| General | 弃车保帅 qì jū bǎo shuài · hei3 geoi1 bou2 seoi3: give up the chariot to save the general | 將門虎子 jiàng mén hǔ zǐ · zoeng3 mun4 fu2 zi2: a tiger cub from a general's house |
| Advisor | 学优而仕 xué yōu ér shì · hok6 jau1 ji4 si6: study well, then serve | 身先士卒 shēn xiān shì zú · san1 sin1 si6 zeot1: lead from the front |
| Elephant | 出将入相 chū jiàng rù xiàng · ceot1 zoeng3 jap6 soeng3: general abroad, minister at home | 盲人摸象 máng rén mō xiàng · maang4 jan4 mo2 zoeng6: the blind men and the elephant |
| Chariot | 车水马龙 chē shuǐ mǎ lóng · geoi1 seoi2 maa5 lung4: bustling traffic | 前車之鑑 qián chē zhī jiàn · cin4 geoi1 zi1 gaam3: learn from the cart that overturned ahead |
| Horse | 马到成功 mǎ dào chéng gōng · maa5 dou3 sing4 gung1: instant success | 塞翁失馬 sài wēng shī mǎ · coi3 jung1 sat1 maa5: a setback may be a blessing |
| Cannon | 如法炮制 rú fǎ páo zhì · jyu4 faat3 paau3 zai3: follow the old recipe | 一炮而紅 yī pào ér hóng · jat1 paau3 ji4 hung4: overnight fame |
| Soldier | 兵贵神速 bīng guì shén sù · bing1 gwai3 san4 cuk1: speed is everything | 過河卒子 guò hé zú zi · gwo3 ho4 zeot1 zi2: across the river, no way back |

**Readings to notice:**

- **車** is jū in 棄車保帥 but chē in 車水馬龍. Cantonese keeps geoi1 in both.
- **炮** is páo in 如法炮制. That is its oldest meaning, to roast or prepare medicine, which is what 說文 records.
- **將軍 ("check!")** is jiāng / zoeng1, not the piece's jiàng / zoeng3.

## Board margins

- **File numbers.** Each player counts the files 一 to 九 from their own right, so red's 一 is black's 九.
  - Printed notation uses 一–九 for red and 1–9 for black. Here both sides use characters.
  - Moves are written piece, file, verb, number: 進 advance, 退 retreat, 平 sideways.
  - The classic first move 炮二平五: red's cannon slides from file 2 to the central file 5.
- **Table talk**, two lines per side margin (checkmate is in the README and on the companion page only, because its everyday
  Cantonese term is unconfirmed):

| English | Mandarin | Cantonese |
|---|---|---|
| check | 将军 jiāngjūn | 將軍 zoeng1 gwan1 |
| checkmate | 将死 jiāngsǐ | 將死 zoeng1 sei2 |
| capture | 吃 chī | 食 sik6 |
| draw | 和棋 héqí | 打和 daa2 wo4 |
| take back | 悔棋 huǐqí | 悔棋 fui3 kei2 |
| resign | 认输 rènshū | 認輸 jing6 syu1 |
| play chess | 下棋 xiàqí | 捉棋 zuk1 kei2 |
| central cannon | 炮二平五 pào èr píng wǔ | paau3 ji6 ping4 ng5 |

## The characters

Readings come from Wiktionary's pronunciation sections. The Cantonese is cross-checked against Unihan, CUHK's 粵語審音配詞字庫 and CantoDict.

- **車:** read jū in Mandarin and geoi1 in Cantonese when it is the chess piece (not chē / ce1).
- **仕 / 士:** both si6. CUHK's 粵語審音配詞字庫 lists 仕 with that single reading, so it is a homophone of 士 in Cantonese too.
- **Jyutping:** the Linguistic Society of Hong Kong's standard romanization. The number is the tone (1–6).

| Piece | Red 简 / 繁 · pinyin · Jyutping | Black 简 / 繁 · pinyin · Jyutping | Top: red / black |
|---|---|---|---|
| General | 帅 / 帥 · shuài · seoi3 | 将 / 將 · jiàng · zoeng3 | 帥 bronze / 將 seal |
| Advisor | 仕 / 仕 · shì · si6 | 士 / 士 · shì · si6 | 士 bronze (both) |
| Elephant | 相 / 相 · xiàng · soeng3 | 象 / 象 · xiàng · zoeng6 | 相 oracle (composed) / 象 oracle |
| Chariot | 车 / 俥 · jū · geoi1 | 车 / 車 · jū · geoi1 | 車 bronze / 車 oracle |
| Horse | 马 / 傌 · mǎ · maa5 | 马 / 馬 · mǎ · maa5 | 馬 bronze / 馬 oracle |
| Cannon | 炮 / 炮 · pào · paau3 | 炮 / 砲 · pào · paau3 | 火 oracle / 石 oracle |
| Soldier | 兵 / 兵 · bīng · bing1 | 卒 / 卒 · zú · zeot1 | 兵 oracle / 卒 bronze |

### How the tops were chosen

`ref/etymology-research.md` has the full notes and sources: Wiktionary glyph origins and the CUHK 漢語多功能字庫.

- **Shown:** the oldest attested form, from Wikimedia Commons' Ancient Chinese Characters project (public-domain
  vector tracings of attested forms; `ref/glyphs/SOURCES.md`). Nothing is drawn from memory.
- **Thickened for printing:** every stroke is at least 0.5 mm, and gaps under 0.3 mm are closed for a 0.4 mm
  nozzle. The forms are slightly bolder than the originals and fine interior detail merges, most visibly in the
  chariot's spoked wheels.
- **Later characters** (俥, 傌, 砲, and 仕 with no tracing) show the oldest form of the part that carries the
  meaning: 車, 馬, 石 and 士.
- **Contested readings** use the form whose identification is safest: bronze 卒, not the disputed oracle-bone 卒;
  bronze 士, the axe blade.
- **相** is the one composition. It uses the traced oracle-bone 木 (tree) and 目 (eye), placed as in the attested
  oracle-bone 相 (CUHK E357, 合集36901): tree on the left, eye on the right, stood on end.

The stories in brief, with disputes flagged:

- **車:** a chariot from above, two wheels on an axle and a pole to the yoke.
- **馬:** a horse drawn on end with a flowing mane. The four dots at the bottom are legs, not fire.
- **象:** an elephant with its trunk raised.
- **相:** an eye looking at a tree, "to inspect." "Minister" came later, and 相 and 象 are homophones (xiàng).
- **兵:** two hands gripping an axe or adze. It meant "weapon" first, then "soldier." The 丘 + 八 story is folk
  etymology.
- **卒:** a garment (衣) with a mark. Scholars disagree whether the mark meant "finished sewing" or a uniform.
- **士:** most scholars see an axe blade, the warrior's weapon. 說文's "one + ten" reading is later.
- **砲:** stone (石) + 包 for the sound. It named a stone-throwing catapult, which is what the piece first was.
  The oldest form of 石 is a hanging stone chime.
- **炮:** fire (火) + 包. In 說文 it meant roasting meat; "cannon" came after gunpowder.
- **帥:** contested. The oldest forms may show hands and a staff ("to lead"), or a cloth held in both hands.
- **將:** a hand (寸) offering meat (⺼), with 爿 for the sound (maybe an offering table). It is attested from the
  Warring States; "general" came later.
- **Red/black characters:** the different characters for the two sides are later. Song-dynasty chess coins used
  the same characters on both sides.

## Rebuild

```sh
uv run --script src/glyphs.py          # tops + tray lineage from ref/glyphs (about 1 min)
uv run --script src/boardface.py       # board face: grid (checked against the original), river text, palace note, squares
uv run --script src/guide.py           # the move guide for the lid
/Applications/FreeCAD.app/Contents/Resources/bin/freecadcmd src/pieces.py   # 14 piece variants (~4 min)
/Applications/FreeCAD.app/Contents/Resources/bin/freecadcmd src/board.py    # folding board (~15 min)
/opt/homebrew/bin/blender -b -P render/render_pieces.py
/opt/homebrew/bin/blender -b -P render/render_board.py
```

Fonts: Noto Sans CJK SC/TC Bold (SIL OFL, `fonts/`). The original's parts are extracted from Josh-3D's project by
`src/extract_3mf.py` into `ref/parts/`.
