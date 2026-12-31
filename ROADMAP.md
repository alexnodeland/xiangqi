# Roadmap

What's planned, in rough order. Open an issue if you'd like to help with one.

## Before the first print is called done

- **Print the table talk card and lay it in the lid.** It's cut to 217 × 99 mm, the lid's tray less a millimeter all
  round; check that it drops in and lies flat, and that the back's gray outline is gone after the cut.
- **Print the test pieces and weigh one.** Pieces print at default infill. If a finished piece feels light in the
  hand, switch the piece plates to solid infill or add a second steel disc, then reprint.

## On the website

The site's V1 is tagged `site-v1`: Learn, Play, Design and Build, every board and picture drawn from the printed set
in the reader's own colors, and one shared set of design tokens (`docs/css/site.css`).

The site's V2 is tagged `site-v2`: the design, UX and interaction pass. The whole site takes its look from the
reader's set (light is the red side, dark the black), with readable contrast for any design and the rubbings as
watermarks. The landing page is one scroll story ending on the set in the reader's hand; Learn is five chapter
pages; Play is one screen on a phone, with a piece's card on a hold and its character card from it; Design chooses
the characters on the tops (oldest, mostly bronze, seal or modern). Characters are written in their true stroke
order, every Chinese word teaches its readings with Hear buttons, written Cantonese joins English, 繁 and 简, and the
whole site is in American English.

- **Native readers.** The Cantonese pages (every line is listed for review, 48 of them flagged) and the
  Traditional lines added since the 2026-11-30 review (Simplified follows by OpenCC).
- **Firefox:** still untested in a real browser; Chromium and WebKit are checked, and nothing used lacks a fallback
  in Firefox 143.
- **On a real iPhone:** the hold that opens a piece's card, the set in hand at the landing page's foot, and the Hear
  buttons.
- **Left from the V1 list:** the 7-across piece pickers at 320 px can't reach 44 px targets; the recolored stills
  are 1200 px wide; the live loops take 30–40 s to arrive on a slow phone.
- **The play page, still to do.** The rule against perpetual chasing (only perpetual check is judged now), and a game
  on a real phone and in real Safari (it was checked in Chromium and Playwright's WebKit).
- **Play offline, still unproven.** It's checked in Chromium and Playwright's WebKit, and in Safari on the iOS
  simulator, but not in Firefox, not in the Home Screen app itself, and not in 3D on iOS. Only Play's own page gives up
  on a weak line after 4 s. The files that come from the network first (set.json, the move guide, the icons) have no
  limit, so on a line that hangs, rather than one that's down, the board may wait. Try it on a hanging line, and give
  those files the same 4 s if it does.
- **A flaky design check.** `just design-check --engine webkit --size 390x844` failed about 1 run in 5 with
  `FAIL print.html (a design on the oldest tops), then the oldest again`: a still that should be back whole and
  recolored is named as its stand-in (`pieces-coupon blob -> img/obj/pieces-coupon.webp`). A second run passes. Find
  the race, don't retry it away.

- **The mainland font, subset.** The Simplified pages still load LXGW WenKai from jsDelivr in slices (2.4–3.5 MB a
  page); a self-hosted subset built by a script, like the other pages' Google Fonts subsets, would cut that.

- **Hear each reading, in a person's voice.** The cards speak every reading now: twelve CC0 Cantonese recordings by
  Luilui6666 (Lingua Libre, checked by ear), and the device's own voice, marked synthetic, for the rest. No Mac
  browser gets a device voice: in Firefox's engine each word ended in a loud pop (it may have damaged a MacBook's
  speakers), and Safari and Chrome there use the same speech system, never proven safe, so on a Mac only the twelve
  recordings play. Still to do: native Mandarin and Cantonese recordings of the other words through Lingua
  Libre, or a Mandarin syllable set whose license is settled (hugolpz/audio-cmn states none); they would give
  every Mac its Mandarin back.
- **Check the studio's filament types in Bambu Studio.** A studio download now names each slot's Bambu line (Silk+,
  Matte, …) as well as its color. Still to check: that "Adapt Settings" (P1S to X2D) keeps them.
- **Studio files for the X2D.** The studio's 3MFs carry a project block that opens on the original P1S and asks
  to switch to the X2D. An X2D project block would open directly; it needs a check in Bambu Studio itself, since
  the command-line slicer can't slice one.

## After the first print

- **Post the remix on MakerWorld,** under CC BY-NC-SA, crediting Josh-3D's original, with photos of the real set.
