# Roadmap

What's planned, in rough order. Open an issue if you'd like to help with one.

## Before the first print is called done

- **Print the test pieces and weigh one.** Pieces print at default infill. If a finished piece feels light in the
  hand, switch the piece plates to solid infill or add a second steel disc, then reprint.

## On the website

- **Hear each reading.** Mandarin and Cantonese audio from the dictionary cards. Checked 2026-11-30: openly licensed
  native recordings on Wikimedia Commons (Lingua Libre and others) cover 13 of the set's 57 words in Mandarin and 12
  in Cantonese, none of the 14 sayings, and get the readings that matter most wrong or leave them out (車 as jū /
  geoi1, 將 as zoeng3). So: either a native Mandarin and a native Cantonese speaker record all 57 through Lingua
  Libre (about an hour each, open licence, and Wiktionary gains them too), or synthesised speech from the readings
  in `data/set.json`, labelled as synthetic and spot-checked by a native speaker.
- **Try the moves.** A small board in the guide: pick a piece and see every point it can reach, with a hobbled
  horse, a blocked elephant and the cannon's screen shown.
- **Studio files name the filament, not just its colour.** A studio download opens in Bambu Studio with your colours,
  but every slot says PLA Basic (or Matte), whatever line the colour belongs to. Writing each slot's Bambu filament
  type too would let the slicer use the right profile; it needs a check in Bambu Studio that the types survive
  "Adapt Settings".
- **Studio files for the X2D.** The studio's 3MFs carry a project block that opens on the original P1S and asks
  to switch to the X2D. An X2D project block would open directly; it needs a check in Bambu Studio itself, since
  the command-line slicer can't slice one.

## In the box

- **A rules card.** One printable page with the rules and how to read a piece, sized to fit in the case.

## After the first print

- **Post the remix on MakerWorld,** under CC BY-NC-SA, crediting Josh-3D's original, with photos of the real set.
