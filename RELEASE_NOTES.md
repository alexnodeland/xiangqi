The fourth pre-release of the xiangqi learner's set: the 3MFs with project settings name their filaments.

- **Each filament slot now names its Bambu line, not just its colour.** In
  `xiangqi-3mf-with-project-settings.zip`, every slot carries its Bambu filament ID and system profile as well as its
  colour (the board's Latte Brown is PLA Matte; the other slots are PLA Basic), so Bambu Studio sets up that line's
  profile instead of treating every slot as one kind of PLA. The studio's downloads on the website do the same for
  any colours you choose.
- The models and every other file are unchanged from v0.3.0.

Everything is designed and checked in CAD and slices cleanly, but nothing has been printed yet. Print the two test pieces first and open an issue with what you find.

**Also on the website since v0.3.0:** play the computer in the browser, in 2D or 3D, with hints, an advisor and a
review of your moves; a card for every piece in the guide, with its moves on a real board; and a printable rules card
that lies in the lid.

**Print first:** `xiangqi-coupon.3mf` (four pieces, 0.2 mm nozzle) and `xiangqi-hinge-coupon.3mf` (hinge,
pauses and grip, 0.4 mm nozzle). Then the two piece plates and the board.

| File | What | On X2D presets |
|---|---|---|
| `xiangqi-coupon.3mf` | Four real pieces that test every tone mark, both text colours and the pieces' two pauses | 0.2 mm, about 2.6 h |
| `xiangqi-hinge-coupon.3mf` | The middle of the hinge, with three magnet and three disc pockets | 0.4 mm, under 1 h |
| `xiangqi-pieces-red.3mf`, `xiangqi-pieces-black.3mf` | Sixteen weighted pieces per plate, two pauses (2.6 mm steel discs, 8.6 mm magnets) | 0.2 mm, about 9 h each |
| `xiangqi-board.3mf` | The folding board, face down, two pauses (2.4 mm steel discs, 7.6 mm magnets) | 0.4 mm, about 9.4 h |
| `xiangqi-3mf-with-project-settings.zip` | The same 3MFs with a three-filament project block naming each slot's Bambu filament, if Bambu Studio refuses the others | |
| `xiangqi-stl.zip` | Every colour part as an STL | |
| `xiangqi-step.zip` | CAD: every piece variant, and the board's structure | |

Times are Bambu Studio 02.09.01.70's estimates on its X2D presets. See
[PRINTING.md](https://github.com/alexnodeland/xiangqi/blob/main/PRINTING.md) for nozzles, filament slots, pauses
and hardware. Models are CC BY-NC-SA 4.0, a remix of Josh-3D's
[Chinese Chess w/magnets!](https://makerworld.com/models/153096).
