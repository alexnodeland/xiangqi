A fix to v0.2.0, still a pre-release: the black pieces' file in `xiangqi-3mf-with-project-settings.zip` had its
two colours swapped, so Bambu Studio showed off-white tops with black glyphs. The pieces' files number their slots by
colour (slot 2 off-white, slot 3 black), and black's top, rim and saying are in slot 3. Nothing else changed: the
geometry and the plain 3MFs are v0.2.0's.

Everything is designed and checked in CAD and slices cleanly, but nothing has been printed yet. Print the two test pieces first and open an issue with what you find.

**What's new since v0.1.0**

- **九宮 by each palace.** The board names the palace in its side margins, 九宮 on the left and 九宫 on the right,
  level with the palace, as 楚河 漢界 names the river. The table talk moved a few millimetres toward the river to
  make room. The pieces haven't changed.
- **The face's text is four parts per half:** file numbers, table talk, river and palace. Any of them can be left
  out by printing it in the face's colour; nothing else about the board changes.
- **The 3MFs with project settings carry three filaments,** the three each print uses, coloured with the set's
  Bambu filaments (pieces: PLA Basic Bronze, Jade White and Black; board: PLA Matte Latte Brown, PLA Basic Cocoa
  Brown and Jade White), instead of the six from the original's project.

**Print first:** `xiangqi-coupon.3mf` (four pieces, 0.2 mm nozzle) and `xiangqi-hinge-coupon.3mf` (hinge,
pauses and grip, 0.4 mm nozzle). Then the two piece plates and the board.

| File | What | On X2D presets |
|---|---|---|
| `xiangqi-coupon.3mf` | Four real pieces that test every tone mark, both text colours and the pieces' two pauses | 0.2 mm, about 2.6 h |
| `xiangqi-hinge-coupon.3mf` | The middle of the hinge, with three magnet and three disc pockets | 0.4 mm, under 1 h |
| `xiangqi-pieces-red.3mf`, `xiangqi-pieces-black.3mf` | Sixteen weighted pieces per plate, two pauses (2.6 mm steel discs, 8.6 mm magnets) | 0.2 mm, about 9 h each |
| `xiangqi-board.3mf` | The folding board, face down, two pauses (2.4 mm steel discs, 7.6 mm magnets) | 0.4 mm, about 9.4 h |
| `xiangqi-3mf-with-project-settings.zip` | The same 3MFs with a three-filament project block, if Bambu Studio refuses the others | |
| `xiangqi-stl.zip` | Every colour part as an STL | |
| `xiangqi-step.zip` | CAD: every piece variant, and the board's structure | |

Times are Bambu Studio 02.09.01.70's estimates on its X2D presets. See
[PRINTING.md](https://github.com/alexnodeland/xiangqi/blob/main/PRINTING.md) for nozzles, filament slots, pauses
and hardware. Models are CC BY-NC-SA 4.0, a remix of Josh-3D's
[Chinese Chess w/magnets!](https://makerworld.com/models/153096).
