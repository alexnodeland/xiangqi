// Play on a phone held upright is an app's screen (Alex, 2026-12-02: "still a lot of unused blank space over here",
// of bands between whose move, the context row and the buttons; then "it should still be full screen because it is an
// application… center the board in that area"). docs/css/play.css: the stage is the window below the bar (dvh); every
// row has a height of its own but the board's, the one flexible row, so the buttons lie on the stage's foot with the
// context row and whose move right above them; the board lies in its row on a grid of its own, the spare height split
// evenly above and below it, the room under it never less than the piles need; the board runs to a narrow gutter;
// --hud is the other rows' sum, which sizes the board where the height binds. This reads those rules and lays the
// stage out at a phone's sizes, as the CSS does. The browser's own measure of the same thing is
// src/play_gaps.py (`just play-gaps`, outside `just check`: CI has no browser). `node --test "tests/*.test.mjs"`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const CSS = read("docs/css/play.css").replace(/\/\*[\s\S]*?\*\//g, ""), SITE = read("docs/css/site.css");
const px = (s, name) => { const m = s.match(new RegExp(`${name}:(\\d+(?:\\.\\d+)?)px`)); assert.ok(m, name); return +m[1]; };
const NAV = px(SITE, "--nav-h"), SP2 = px(SITE, "--sp-2");
const [, BW, BH] = CSS.match(/--bw:calc\(var\(--bh\) \* (\d+) \/ (\d+)\)/).map(Number);

// a media block's body, by its query as written
function block(query) {
  const i = CSS.indexOf(`@media${query}{`);
  assert.ok(i >= 0, `no block @media${query}`);
  let d = 0, j = CSS.indexOf("{", i);
  for (let k = j; k < CSS.length; k++) {
    if (CSS[k] === "{") d++;
    else if (CSS[k] === "}" && --d === 0) return CSS.slice(j + 1, k);
  }
  throw new Error("unclosed " + query);
}
// a rule's declarations in a block (the first rule with exactly this selector)
const rule = (body, sel) => {
  const m = body.match(new RegExp(`(?:^|[}\\s])${sel.replace(/[.()[\]:]/g, "\\$&")}\\{([^}]*)\\}`));
  return m ? m[1] : "";
};
const decl = (r, prop) => { const m = r.match(new RegExp(`(?:^|;)\\s*${prop}:([^;]+)`)); return m ? m[1].trim() : null; };

const PHONE = block("(max-width:900px) and (orientation:portrait),(max-width:900px) and (min-height:521px)");
const SHORT = block("(max-width:900px) and (orientation:portrait) and (max-height:740px)");
const MID = block("(max-width:900px) and (orientation:portrait) and (min-height:640px) and (max-height:740px)");
const BASE = rule(CSS, ".game");

// a layout's numbers: its rows (with --ctx-h put in), the gap, the stage's padding, the piles' room under the board
function layout(...rules) {
  const get = p => { for (const r of rules.slice().reverse()) { const v = decl(r, p); if (v != null) return v; } return null; };
  const ctxH = parseFloat(get("--ctx-h")), tk = parseFloat(get("--tk-room")), hud = parseFloat(get("--hud"));
  const gapV = get("gap");
  const gap = gapV === "var(--sp-2)" ? SP2 : parseFloat(gapV);
  const pb = get("padding-block"), pad = pb ? 2 * parseFloat(pb) : 16;
  const rows = get("grid-template-rows").split(/\s+/).map(t => (t === "var(--ctx-h)" ? `${ctxH}px` : t));
  return { rows, gap, pad, tk, hud, ctxH, align: get("align-content") };
}
const TALL = layout(BASE, rule(PHONE, ".game"));
const SMALL = layout(BASE, rule(PHONE, ".game"), rule(SHORT, ".game"));
const MIDDLE = layout(BASE, rule(PHONE, ".game"), rule(SHORT, ".game"), rule(MID, ".game"));

test("a phone's stage is the window: the board's row alone takes what's left, the board in its middle", () => {
  assert.match(rule(PHONE, ".game"), /--stage-h:calc\(100dvh - var\(--nav-h\)\)/);
  for (const [name, l] of Object.entries({ TALL, SMALL, MIDDLE })) {
    assert.deepEqual(l.rows.filter(t => !/^\d+px$/.test(t)), ["1fr"], `${name}: ${l.rows.join(" ")}`);
    assert.equal(l.rows[1], "1fr", `${name}: the flexible row is the board's, the buttons' the last`);
    assert.equal(l.align, null, `${name}: the rows fill the stage`);
  }
  // the board in its row: the spare height split evenly above and below it, the room under it never less than the piles'
  const slot = rule(PHONE, ".board-slot");
  assert.match(slot, /grid-template-rows:minmax\(0,1fr\) auto minmax\(var\(--tk-room\),1fr\);place-items:center/);
  assert.match(slot, /align-self:stretch/);
  assert.match(rule(PHONE, ".board-slot > .play-obj"), /^grid-row:2$/);
  // before a game the rows are the game's, so the board never moves: the lede in the middle of the context row's room,
  // the choices and Start where the buttons will
  assert.doesNotMatch(PHONE + SHORT + MID, /\.game:not\(\.on\)\{/);
  assert.match(rule(PHONE, ".game:not(.on) .lede"), /^grid-row:3 \/ 5;align-self:center$/);
  assert.match(rule(SHORT, ".game:not(.on) .lede"), /^grid-row:3;align-self:center$/);
  // one top row of two things (Alex, 2026-12-04: "This part still feels awkward"): the mark and the tools, the title
  // the screen reader's; on a short phone during a game whose move and the tools. On a tall phone whose move stays
  // under the board, so the room above the board and below it stay even when the context row is empty (in the top row
  // it left 99 px above and 172 below at 390 x 844)
  assert.match(rule(PHONE, ".game"), /grid-template-areas:"title tools" "board board" "turn turn" "ctx ctx" "act act"/);
  assert.match(rule(SHORT, ".game"), /grid-template-areas:"title tools" "board board" "ctx ctx" "act act"/);
  assert.match(rule(SHORT, ".game.on .hud-turn"), /^grid-area:title$/);
  assert.match(rule(SHORT, ".game.on .play-title"), /clip-path:inset\(50%\)/);
  assert.match(rule(PHONE, ".play-band .play-title h1"), /clip-path:inset\(50%\)/);
  assert.doesNotMatch(CSS, /tc-readings\{display:none\}/, "the mark is the top row's one word before a game, at every width");
  // the board alone runs to a narrow gutter; the rows keep the site's
  assert.match(rule(PHONE, ".board-slot"), /margin-left:calc\(max\(8px,env\(safe-area-inset-left,0px\)\) - max\(var\(--pad\),env\(safe-area-inset-left,0px\)\)\)/);
  // the context row keeps its height whatever it holds (nothing below it moves), its one thing in the middle
  assert.doesNotMatch(PHONE + SHORT + MID, /\.hud-ctx\{/, "the base rule's centering holds on a phone");
  assert.match(rule(CSS, ".hud-ctx"), /align-items:center/);
});

test("--hud is the sum of the rows but the board's, so the board takes exactly what's left where the height binds", () => {
  for (const [name, l] of Object.entries({ TALL, SMALL, MIDDLE })) {
    const fixed = l.rows.filter(t => t !== "1fr").reduce((s, t) => s + parseFloat(t), 0);
    assert.equal(l.hud, l.pad + fixed + (l.rows.length - 1) * l.gap + l.tk, `${name}: --hud ${l.hud}`);
  }
});

// the stage laid out at a phone's size: the board as wide as the screen less the gutter allows, or as tall as --hud
// leaves; the board's row is what the others leave, the board in its middle (the grid in it: minmax(0,1fr) auto
// minmax(tk,1fr), whose two flexible rows are equal once each is at least its minimum); the gaps above and below the
// board, and where the buttons end
function stage(w, h) {
  const l = h > 740 ? TALL : h >= 640 ? MIDDLE : SMALL;
  const stageH = h - NAV, bh = stageH - l.hud, bw = Math.min(w - 16, bh * BW / BH), boardH = bw * BH / BW;
  const fixed = l.rows.filter(t => t !== "1fr").reduce((s, t) => s + parseFloat(t), 0);
  const row = stageH - l.pad - fixed - (l.rows.length - 1) * l.gap, free = row - boardH;
  const below = Math.max(l.tk, free / 2), above = free - below;
  return { l, bw, boardH, free, top: l.gap + above, bottom: below + l.gap, end: stageH - l.pad / 2 };
}

test("at a phone's sizes the stage fills the window, the board as large as it can be and in the middle of its room", () => {
  for (const [w, h] of [[320, 568], [360, 640], [375, 667], [390, 664], [390, 844], [412, 915], [430, 932]]) {
    const s = stage(w, h);
    assert.ok(s.free >= s.l.tk - 0.5, `${w}x${h}: one screen (${(s.l.tk - s.free).toFixed(1)} px over)`);
    // the board: the screen's width less 8 px a side, unless the height binds it
    assert.ok(s.bw >= Math.min(w - 16, 286) - 0.5, `${w}x${h}: board ${s.bw.toFixed(1)} wide`);
    // between whose move (or the board's piles, on a short phone) and the buttons: at most the context row's box
    // and its two gaps, when it has nothing to say; on Alex's 390 x 844 that was 208 px
    const ctx = s.l.ctxH;
    assert.ok(ctx + 2 * s.l.gap <= 80, `${w}x${h}: an empty context row leaves ${ctx + 2 * s.l.gap} px`);
  }
  // on the tall phones Alex looks at, the board is in the middle: as much room above it as below it
  for (const [w, h] of [[390, 844], [412, 915], [430, 932]]) {
    const s = stage(w, h);
    assert.equal(s.l, TALL);
    assert.ok(Math.abs(s.top - s.bottom) <= 2, `${w}x${h}: ${s.top.toFixed(1)} above the board, ${s.bottom.toFixed(1)} below`);
  }
});
