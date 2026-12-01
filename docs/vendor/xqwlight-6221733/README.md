# XQWLight (XiangQi Wizard Light), JavaScript

The computer opponent on the site's "Play the computer" page (`docs/play.html`).

| | |
|---|---|
| Program | XiangQi Wizard Light, by Morning Yellow (www.xqbase.com), version 1.0, Sep. 2012 |
| Source | <https://github.com/xqbase/xqwlight>, folder `JavaScript/` |
| Version | commit [`6221733f1f79b3acb44cce6f83dc6100443cb2c9`](https://github.com/xqbase/xqwlight/tree/6221733f1f79b3acb44cce6f83dc6100443cb2c9/JavaScript) |
| Licence | GNU General Public License, version 2 or (at your option) any later version: [`LICENSE`](LICENSE), from the same commit |

The files are served exactly as they are at that commit: not edited, minified or bundled. The folder's name carries
the commit, so a new version gets a new folder and no browser keeps an old file beside a new one.

| File | What it is | Bytes | SHA-256 |
|---|---|---|---|
| `position.js` | the board, the move rules and the evaluation | 35907 | `4075706c7a37e2c9dc7cfa767ea8e182388ccb118ab396aedf5f9d0a7c409276` |
| `search.js` | the search | 12372 | `86f24a539fb29adf8fd35519f988db2f85d5afe28a565f5433a5df864e577d27` |
| `book.js` | the opening book | 317808 | `877e8c7d5a8d4a647963c6c677211b011b43f00f55e1f5fd503fee1e9d8f78ac` |
| `LICENSE` | the GPL, version 2 | 18027 | `a45d0bb572ed792ed34627a72621834b3ba92aab6e2cc4e04301dee7a728d753` |

Each file's git blob hash matches the one GitHub reports for it at that commit, and `tests/test_site.py` checks the
SHA-256 sums above, so an edit fails the build.

**How the site uses it.** `docs/js/play-worker.js` loads these files into a Web Worker with `importScripts` and
calls their functions directly, so it is licensed like them, GPL-2.0-or-later. The page's own script (MIT, like the
rest of the site's code) talks to that worker only in messages. The engine runs only when a reader starts a game
on the play page; no other page loads it. The complete source of everything the play page runs is in this repository,
unminified.
