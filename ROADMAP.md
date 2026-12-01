# Roadmap

What's planned, in rough order. Open an issue if you'd like to help with one.

## Before the first print is called done

- **Print the rules card and lay it in the lid.** It's cut to 98 × 140 mm to lie on the pieces in the closed case;
  check that it lies flat and the cut outline survives the printer's margins.
- **Print the test pieces and weigh one.** Pieces print at default infill. If a finished piece feels light in the
  hand, switch the piece plates to solid infill or add a second steel disc, then reprint.

## On the website

The site's V1 is tagged `site-v1`: Learn, Play, Design and Build, every board and picture drawn from the printed set
in the reader's own colours, and one shared set of design tokens (`docs/css/site.css`).

- **V2: a detailed design, UX and interaction pass.** Next. Points the V1 pass left open on purpose, as design
  questions rather than fixes:
  - **Page heads:** brown title bands on some pages, light heads with a mark on others; and the spacing after a
    head.
  - **Toggles:** four patterns, which could become one.
  - **Dark-mode contrast:** primary buttons sit at 1.72:1 against the page, outline controls' borders at
    1.3–1.5:1. Both are named by their text, but they're faint.
  - **Piece pickers at 320 px:** the 7-across pickers can't reach 44 px targets.
  - **Recoloured stills:** 1200 px wide, so the picture viewer shows them softer than the 1600 px originals.
  - **Live loops on a slow phone:** about 30–40 s to arrive (the 3D models), with the recoloured still meanwhile.
  - **Firefox:** untested; Chromium and WebKit are checked.
- **Chinese lines since the sign-off.** The play page, its ratings and advisor, the landing page, the Learn page's
  new sections and the bibliography added about two hundred lines in Traditional Chinese (Simplified follows by
  OpenCC). They want a native reader, like the 2026-11-30 review.
- **The play page, still to do.** The rule against perpetual chasing (only perpetual check is judged now), and a game
  on a real phone and in real Safari (it was checked in Chromium and Playwright's WebKit).

- **The mainland font, subset.** The Simplified pages still load LXGW WenKai from jsDelivr in slices (2.4–3.5 MB a
  page); a self-hosted subset built by a script, like the other pages' Google Fonts subsets, would cut that.

- **Hear each reading.** Mandarin and Cantonese audio from the dictionary cards. Checked 2026-11-30: openly licensed
  native recordings on Wikimedia Commons (Lingua Libre and others) cover 13 of the set's 57 words in Mandarin and 12
  in Cantonese, none of the 14 sayings, and get the readings that matter most wrong or leave them out (車 as jū /
  geoi1, 將 as zoeng3). So: either a native Mandarin and a native Cantonese speaker record all 57 through Lingua
  Libre (about an hour each, open licence, and Wiktionary gains them too), or synthesised speech from the readings
  in `data/set.json`, labelled as synthetic and spot-checked by a native speaker.
- **Check the studio's filament types in Bambu Studio.** A studio download now names each slot's Bambu line (Silk+,
  Matte, …) as well as its colour. Still to check: that "Adapt Settings" (P1S to X2D) keeps them.
- **Studio files for the X2D.** The studio's 3MFs carry a project block that opens on the original P1S and asks
  to switch to the X2D. An X2D project block would open directly; it needs a check in Bambu Studio itself, since
  the command-line slicer can't slice one.

## After the first print

- **Post the remix on MakerWorld,** under CC BY-NC-SA, crediting Josh-3D's original, with photos of the real set.
