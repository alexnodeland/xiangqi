The third pre-release of the xiangqi learner's set: 九宮 moves into the palace.

- **Each palace carries its name.** 九 and 宮 sit large (9.8 mm) in the palace's front half, either side of the
  centre file, each under its readings, pinyin over Jyutping, just outside the palace toward the river. Red's palace
  is in Simplified (九宫), black's in Traditional (九宮), as on the pieces' undersides. This replaces v0.2's four
  small notes in the side margins, and the table talk is back where it was.
- Every board check passes: the label clears every line by 0.65 mm, the readings are the margin talk's size, and the
  characters print with under 1% of their ink below the 0.4 mm nozzle's limit. The pieces haven't changed.

Everything is designed and checked in CAD and slices cleanly, but nothing has been printed yet. Print the two test pieces first and open an issue with what you find.

**Also since v0.1.0**

- **The face's text is four parts per half:** file numbers, table talk, river and palace name. Any of them can be left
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
