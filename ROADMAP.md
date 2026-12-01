# Roadmap

What's planned, in rough order. Open an issue if you'd like to help with one.

## Before the first print is called done

- **Print the rules card and lay it in the lid.** It's cut to 98 × 140 mm to lie on the pieces in the closed case;
  check that it lies flat and the cut outline survives the printer's margins.
- **Print the test pieces and weigh one.** Pieces print at default infill. If a finished piece feels light in the
  hand, switch the piece plates to solid infill or add a second steel disc, then reprint.

## On the website

- **The play page, still to do.** The rule against perpetual chasing (only perpetual check is judged now), a game on
  a real phone and in real Safari (it was checked in Chromium and Playwright's WebKit), and a native reader for its
  Chinese lines.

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
