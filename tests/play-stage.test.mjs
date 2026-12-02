// Play on a phone held upright is one screen with no dead band in it (Alex, 2026-12-02: "still a lot of unused blank
// space over here, don't you think?", of two empty bands between whose move, the context row and the buttons on a tall
// phone). docs/css/play.css: every row of the stage has a height of its own and none takes what's left (no fr track),
// the rows pack under the board (align-content:start), so what a tall phone has left lies below the buttons; the
// board runs to a narrow gutter; --hud is the rows' sum, which sizes the board where the height binds. This reads
// those rules and lays the stage out at a phone's sizes, as the CSS does. The browser's own measure of the same thing is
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

test("no row of a phone's stage takes what's left over: none flexible, packed under the board", () => {
  for (const [name, l] of Object.entries({ TALL, SMALL, MIDDLE })) {
    assert.ok(!l.rows.some(t => /fr\b/.test(t)), `${name}: ${l.rows.join(" ")}`);
    assert.equal(l.rows.filter(t => t === "auto").length, 1, `${name}: the board's row alone is its content's height`);
    assert.equal(l.align, "start", `${name}: what's left lies after the last row`);
  }
  // before a game the lede and the choices pack under the board too (the board's place set by the rows above it)
  const pre = rule(PHONE, ".game:not(.on)");
  assert.match(pre, /grid-template-rows:44px auto auto auto;/);
  assert.match(pre, /grid-template-areas:"title tools" "board board" "ctx ctx" "act act"/);
  // the board alone runs to a narrow gutter; the rows keep the site's
  assert.match(rule(PHONE, ".board-slot"), /margin-left:calc\(max\(8px,env\(safe-area-inset-left,0px\)\) - max\(var\(--pad\),env\(safe-area-inset-left,0px\)\)\)/);
  // the context row keeps its height whatever it holds (nothing below it moves), its one thing in the middle
  assert.doesNotMatch(PHONE + SHORT + MID, /\.hud-ctx\{/, "the base rule's centering holds on a phone");
  assert.match(rule(CSS, ".hud-ctx"), /align-items:center/);
});

test("--hud is the sum of the rows but the board's, so the board takes exactly what's left where the height binds", () => {
  for (const [name, l] of Object.entries({ TALL, SMALL, MIDDLE })) {
    const fixed = l.rows.filter(t => t !== "auto").reduce((s, t) => s + parseFloat(t), 0);
    assert.equal(l.hud, l.pad + fixed + (l.rows.length - 1) * l.gap + l.tk, `${name}: --hud ${l.hud}`);
  }
});

// the stage laid out at a phone's size: the board as wide as the screen less the gutter allows, or as tall as --hud
// leaves; each row's top and bottom; what is left below the buttons
function stage(w, h) {
  const l = h > 740 ? TALL : h >= 640 ? MIDDLE : SMALL;
  const stageH = h - NAV, bh = stageH - l.hud, bw = Math.min(w - 16, bh * BW / BH), boardH = bw * BH / BW;
  const heights = l.rows.map(t => (t === "auto" ? boardH + l.tk : parseFloat(t)));
  const used = l.pad + heights.reduce((s, x) => s + x, 0) + (heights.length - 1) * l.gap;
  return { l, bw, boardH, heights, left: stageH - used };
}

test("at a phone's sizes the stage fits, the board is as large as it can be, and no band opens between the rows", () => {
  for (const [w, h] of [[320, 568], [360, 640], [375, 667], [390, 664], [390, 844], [412, 915], [430, 932]]) {
    const s = stage(w, h);
    assert.ok(s.left >= -0.5, `${w}x${h}: one screen (${s.left.toFixed(1)} px over)`);
    // the board: the screen's width less 8 px a side, unless the height binds it
    assert.ok(s.bw >= Math.min(w - 16, 286) - 0.5, `${w}x${h}: board ${s.bw.toFixed(1)} wide`);
    // between whose move (or the board's piles, on a short phone) and the buttons: at most the context row's box
    // and its two gaps, when it has nothing to say; on Alex's 390 x 844 that was 208 px
    const ctx = s.l.ctxH;
    assert.ok(ctx + 2 * s.l.gap <= 80, `${w}x${h}: an empty context row leaves ${ctx + 2 * s.l.gap} px`);
  }
  // on the tall phones Alex looks at, what's left lies below the buttons
  for (const [w, h] of [[390, 844], [430, 932]]) {
    const s = stage(w, h);
    assert.equal(s.l, TALL);
    assert.ok(s.left > 0, `${w}x${h}`);
  }
});
