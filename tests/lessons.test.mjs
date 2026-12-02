// docs/js/lessons.js: the Learn page's illustrated lessons, as data and pure functions. `node --test "tests/*.test.mjs"`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { EXAMPLES, example, fileX, path, track } from "../docs/js/lessons.js";
import { pieceAt } from "../docs/js/moves.js";

const DATA = JSON.parse(readFileSync(new URL("../docs/data/set.json", import.meta.url), "utf8"));
const read = f => readFileSync(new URL(`../docs/js/${f}`, import.meta.url), "utf8");

test("Reading a move: each example is a legal move from the opening, written as the books write it", () => {
  const all = EXAMPLES.map((_, i) => example(i, DATA));
  assert.deepEqual(all.map(e => e.text), ["炮二平五", "兵七進一", "馬八進七", "俥二退二"]);
  assert.deepEqual(EXAMPLES.map((_, i) => example(i, DATA, true).text), ["炮二平五", "兵七进一", "马八进七", "车二退二"]);
  assert.deepEqual(all.map(e => e.np.side), ["red", "red", "black", "red"]);
  // each character has its readings and its role
  for (const e of all) {
    assert.equal(e.chars.length, [...e.text].length, e.text);
    for (const c of e.chars) assert.ok(c.py && c.jp && c.role, `${e.text} ${c.ch}`);
  }
  assert.deepEqual(all[0].chars.map(c => `${c.py}/${c.jp}`), ["pào/paau3", "èr/ji6", "píng/ping4", "wǔ/ng5"]);
});

test("Reading a move: between them, the examples cover every rule of the record", () => {
  const all = EXAMPLES.map((_, i) => example(i, DATA)), part = (e, r) => e.np.parts.find(q => q.role === r);
  // the three verbs
  assert.deepEqual([...new Set(all.map(e => part(e, "act").act))].sort(), ["across", "back", "forward"]);
  // after 平 a file; after 進 or 退 points, for a piece that moves straight; a file, for a horse
  assert.deepEqual(all.map(e => [e.np.kind, part(e, "act").act, part(e, "to").means, part(e, "to").n]),
    [["cannon", "across", "file", 5], ["soldier", "forward", "steps", 1], ["horse", "forward", "file", 7], ["chariot", "back", "steps", 2]]);
  // black counts from its own right: its horse on file 八 stands on red's file 二
  const black = all[2];
  assert.equal(part(black, "from").n, 8);
  assert.equal(9 - black.m.from.x, 2);
});

test("Reading a move: what each character lights up on the board", () => {
  for (let i = 0; i < EXAMPLES.length; i++) {
    const e = example(i, DATA), { pos, m, np, marks } = e, side = np.side, p = pieceAt(pos, m.from.x, m.from.y);
    const part = r => np.parts.find(q => q.role === r), at = e.text;
    assert.deepEqual(Object.keys(marks).sort(), np.parts.map(q => q.role).sort(), at);
    // the piece, on its point
    assert.deepEqual(marks.piece, [{ k: "piece", x: p.x, y: p.y }], at);
    // the file it stands on, and the count from the mover's right that reaches it
    const counts = mk => mk.filter(x => x.k === "count");
    const from = counts(marks.from);
    assert.deepEqual(from.map(c => c.n), Array.from({ length: part("from").n }, (_, k) => k + 1), at);
    assert.ok(from.every(c => c.side === side && c.x === fileX(side, c.n)), at);
    assert.equal(from.filter(c => c.last).map(c => c.x).join(), String(m.from.x), at);
    assert.deepEqual(marks.from.find(x => x.k === "file"), { k: "file", x: m.from.x }, at);
    // which way it goes, and its arrow
    assert.deepEqual(marks.act, [{ k: "ways", x: p.x, y: p.y, side, act: part("act").act }, { k: "arrow" }], at);
    // the number: a file counted the same way, ending where the piece lands; or the points along the way, one by one
    const to = part("to");
    if (to.means === "file") {
      const c = counts(marks.to);
      assert.equal(c.length, to.n, at);
      assert.equal(c.find(x => x.last).x, m.x, at);
      assert.deepEqual(marks.to.find(x => x.k === "end"), { k: "end", x: m.x, y: m.y }, at);
    } else {
      const steps = marks.to.filter(x => x.k === "step");
      assert.deepEqual(steps.map(s => s.n), Array.from({ length: to.n }, (_, k) => k + 1), at);
      assert.deepEqual(steps.map(s => `${s.x},${s.y}`), path(pos, m).map(s => `${s.x},${s.y}`), at);
      const last = steps.find(s => s.last);
      assert.deepEqual([last.x, last.y], [m.x, m.y], at);
      assert.ok(steps.every(s => !pieceAt(pos, s.x, s.y) || (s.x === m.x && s.y === m.y)), at + ": the way is clear");
    }
    // the arrow's line: straight, or through the horse's leg
    const tr = track(pos, m);
    assert.deepEqual(tr[0], m.from, at);
    assert.deepEqual(tr[tr.length - 1], { x: m.x, y: m.y }, at);
    if (p.kind === "horse") assert.equal(tr.length, 3, at);
  }
});

test("Reading a move counts the files where the printed face puts their numbers", () => {
  // lessons-ui.js copies src/boardface.py's FAR_C (try-moves.js doesn't export it): the two must agree
  const face = readFileSync(new URL("../src/boardface.py", import.meta.url), "utf8"), ui = read("lessons-ui.js");
  const num = re => Number(face.match(re)[1]);
  const pitch = num(/^PITCH, LINE_W, FRAME_R = ([\d.]+),/m), lineW = num(/^PITCH, LINE_W, FRAME_R = [\d.]+, ([\d.]+),/m);
  const first = num(/^RANKS = \[([\d.]+) \+ PITCH \* k for k in range\(5\)\]/m), fy = num(/^FX, FY = [\d.]+, ([\d.]+)/m);
  assert.match(face, /^FAR_C = \(RANKS\[-1\] \+ LINE_W \/ 2 \+ FY\) \/ 2/m, "the face still puts the numbers halfway");
  const farC = Number(ui.match(/FAR_C = ([\d.]+)/)[1]);
  assert.ok(Math.abs(farC - (first + 4 * pitch + lineW / 2 + fy) / 2) < 1e-9, `${farC}`);
});

test("Reading a move says what each character means in the play page's own words", () => {
  // lessons-ui.js keeps them in one block, word for word from play.js's gloss(): a change there must be made here too
  const ui = read("lessons-ui.js"), play = read("play.js");
  const block = ui.slice(ui.indexOf("// --- the play page's words"), ui.indexOf("// --- end of the play page's words"));
  const words = [...block.matchAll(/\bt\("((?:[^"\\]|\\.)*)"\)/g)].map(m => m[1]);
  assert.ok(words.length >= 12, words.join(" | "));
  for (const w of words) assert.ok(play.includes(`t("${w}")`), `play.js no longer says: ${w}`);
});

// --- the strategy board -----------------------------------------------------------------------------------------------
const LESSONS = JSON.parse(readFileSync(new URL("../data/lessons.json", import.meta.url), "utf8"));
const GUIDE_HTML = readFileSync(new URL("../docs/learn-strategy.html", import.meta.url), "utf8");  // Learn's strategy chapter

test("the strategy board: every tip's position is legal and every mark on it true", async () => {
  const { tipBoard, VALUE } = await import("../docs/js/lessons.js");
  // one board per tip, and the page lists exactly these tips
  assert.deepEqual([...GUIDE_HTML.matchAll(/<li class="tip[^"]*" data-tip="([\w-]+)"/g)].map(m => m[1]), LESSONS.tips.map(t => t.id));
  for (const t of LESSONS.tips) {
    const b = tipBoard(t);  // throws on an illegal position or an untrue mark
    assert.ok(b.arrows.length || b.points.length || b.labels.length || b.palace, `${t.id} shows something`);
    for (const l of b.labels) {
      const p = b.pos.find(q => q.x === l.x && q.y === l.y);
      assert.equal(l.text, p.kind === "soldier" && p.y <= 4 ? "2" : VALUE[p.kind], t.id);
    }
  }
  // the two mates are checkmates (tipBoard checks it), and only they claim one
  assert.deepEqual(LESSONS.tips.filter(t => t.mate).map(t => t.id), ["mate", "ma-hou-pao"]);
  // the values tip labels every kind but the general, and a soldier both sides of the river
  const v = tipBoard(LESSONS.tips.find(t => t.id === "values"));
  assert.deepEqual([...new Set(v.labels.map(l => l.text))].sort(), ["1", "2", "4", "4½", "9"]);
});

test("the strategy board's checks catch what can't be: a position no game reaches, a move the rules don't allow", async () => {
  const { illegal, readFen, tipBoard } = await import("../docs/js/lessons.js");
  const bad = f => illegal(...Object.values(readFen(f)));
  assert.equal(bad("4k4/9/9/9/9/9/9/9/9/3K5 w"), null);
  assert.match(bad("4k4/9/9/9/9/9/9/9/9/4K4 w"), /face/);                 // the generals facing
  assert.match(bad("4k4/9/9/9/9/9/9/9/9/3KK4 w"), /generals/);            // two red generals
  assert.match(bad("4k4/9/9/9/9/9/2B6/9/9/3K5 w"), /elephant/);           // an elephant on no point of its own
  assert.match(bad("4k4/9/9/9/9/9/9/9/2P6/3K5 w"), /soldier/);            // a soldier behind where it starts
  assert.equal(bad("4k4/9/9/9/9/9/9/9/9/3K1R3 b"), null);                 // red's chariot: black to move, no check on red
  assert.match(bad("4k4/9/9/9/9/9/9/9/9/3KR4 w"), /check/);               // black, which has just moved, in check
  assert.throws(() => tipBoard({ id: "x", line: [], marks: [{ move: "b0b2" }] }), /legal/);       // a horse going straight
  assert.throws(() => tipBoard({ id: "x", line: [], marks: [{ jump: "h2h5" }] }), /capture/);     // a cannon's move, no capture
  assert.throws(() => tipBoard({ id: "x", fen: "4k4/R8/9/9/8R/9/p8/9/9/3K5 w", marks: [], mate: "black" }), /checkmate/);
});

test("the four openings: each plays from the start, and its moves are the ones its line names", async () => {
  const { opening, record } = await import("../docs/js/lessons.js");
  assert.deepEqual(LESSONS.openings.map(o => o.name), DATA.openings.map(o => o.name));
  for (const o of DATA.openings) {
    const steps = opening(LESSONS.openings.find(x => x.name === o.name).moves);
    const texts = steps.map(s => record(s.pos, s.m, DATA).text);
    const named = [...o.en.matchAll(/[帥將仕士相象傌馬俥車炮砲兵卒][一二三四五六七八九][進退平][一二三四五六七八九]/g)].map(m => m[0]);
    assert.ok(named.length, o.name);
    // what the line names is played (of two alternatives, 兵三進一 or 兵七進一, one)
    assert.ok(named.some(n => texts.includes(n)), `${o.name}: ${texts} against ${named}`);
    if (!/ or /.test(o.en)) for (const n of named) assert.ok(texts.includes(n), `${o.name} plays ${n}`);
  }
});
