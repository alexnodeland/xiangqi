// Two of Learn's chapters, each a page of its own, each running only its part of this module: "Reading a move"
// (learn-reading.html #rm), one move written large, each character a button that lights up on the board what it says,
// and a few examples between them covering every rule of the record; and "First strategy" (learn-strategy.html #sb), the
// tips and the four openings beside one board. The moves,
// their records and what each part points at come from lessons.js (pure, tested); this draws them on a board made
// with try-moves.js's public parts (grid, the pieces, the lid's arrow), so it follows the reader's studio design.
// Every word goes through t() with a literal string (tests/moves.test.mjs checks each has its translation); what a
// character says is the play page's own wording (play.js gloss()), word for word, with the reader sitting at red
// (tests/lessons.test.mjs checks the words are still play.js's).
import * as TM from "./try-moves.js?v=e0912a6b9e";
import { EXAMPLES, VALUE, example, opening, record, tipBoard, track } from "./lessons.js?v=ea7c7d82be";
// a run of characters in an English sentence, in its own lang, so it keeps whole (as every sentence of the data is set)
import { zhRuns } from "./charcard.js?v=f0771d961d";

const { ROOT, LANG, EN, NUM, NAME, REDUCE, t, fill, esc, X, Y, grid, arrow, MARK } = TM;
const HANS = LANG === "zh-Hans", ZH = HANS ? "zh-Hans" : "zh-Hant";
// the readings' order, top first: Jyutping leads on the Cantonese pages (src/i18n.py sets html[data-readings])
const JP_FIRST = /^jyutping/.test(document.documentElement.dataset.readings || "");

// --- the play page's words (play.js gloss()), for a reader at red: red's files are "yours" ----------------------------
const SIDE_COUNT = {
  from: { black: t("file {n} by black's count (your file {m})") },
  to: { black: t("to file {n} by black's count (your file {m})") },
};
const WHICH = { front: t("the front one on that file"), middle: t("the middle one on that file"), rear: t("the rear one on that file") };
const ACT = { forward: t("forward"), back: t("back"), across: t("across") };
function say(np, q) {
  const fn = n => (EN ? n : NUM[n - 1]), mine = np.side === "red", yours = n => fn(10 - n);
  if (q.role === "piece") return NAME[np.side][np.kind];
  if (q.role === "from") return mine ? fill(t("file {n} (counted from your right)"), { n: fn(q.n) }) : fill(SIDE_COUNT.from.black, { n: fn(q.n), m: yours(q.n) });
  if (q.role === "which") return q.word ? WHICH[q.word] : fill(t("soldier number {n}, counting front to back along the shared files from the mover's right"), { n: q.n });
  if (q.role === "act") return ACT[q.act];
  if (q.means === "steps") return q.n === 1 ? t("one point") : fill(t("{n} points"), { n: q.n });
  return mine ? fill(t("to file {n}"), { n: fn(q.n) }) : fill(SIDE_COUNT.to.black, { n: fn(q.n), m: yours(q.n) });
}
// the line player's (play.js lineStep()), for the openings on the strategy board, and a point as it names one
const STEP = { n: t("Move {n} of {all}"), to: t("{piece} to {pos}."), takes: t("{piece} takes the {taken} on {pos}.") };
const where = (x, y) => fill(t("file {f}, rank {r}"), EN ? { f: 9 - x, r: 10 - y } : { f: NUM[8 - x], r: NUM[9 - y] });
// --- end of the play page's words ---------------------------------------------------------------------------------

// what each part is, under its character
const ROLE = { piece: t("piece"), which: t("which one"), from: t("file"), act: t("verb"), to: t("number") };
// each example's line: the rule it shows (the first names the most common first move, with its card)
const term = (id, s) => `<span class="term" data-term="${id}">${esc(s)}</span>`;
const LINE = {
  across: () => `${term("first-move", t("The most common first move in the game."))}${EN ? " " : ""}${esc(t("After 平, across, the number names the file where the piece lands."))}`,
  steps: () => esc(t("After 進, forward, or 退, back, the number counts the points a piece moves, as long as it moves in straight lines, as the chariot, cannon, soldier and general do.")),
  black: () => esc(t("Black's usual reply. Black counts the files from its own right, so red's 一 is black's 九. And a piece that moves on the diagonal, as the horse, elephant and advisor do, names the file it lands on, not a count of points.")),
  back: () => esc(t("退 means back, toward the mover's own side, and since the chariot moves straight, the number counts its points again.")),
};
const WAY = { forward: "進", back: "退", across: "平" };

// the board's box, and where each side's file numbers are printed: behind its back rank, halfway between the last rank
// line's outer edge and the field's (src/boardface.py FAR_C: (103.5 + 0.8 + 115.5) / 2 mm from the face's center,
// (460, 568)); the lesson draws its own numbers there, so they show even when a design leaves the board's out
const VB = TM.VIEWBOX, FAR_C = 109.9;
const edge = side => 568 + (side === "red" ? 1 : -1) * FAR_C * TM.MM;
// a piece as printed (piece.js, through try-moves.js): its disc, glyph and rim, at its point
const pc = (p, cls = "pc") => `<g class="${cls}" transform="translate(${X(p.x)} ${Y(p.y)})">${TM.piece(p)}</g>`;
const q4 = v => v / 4;  // the lid's arrow at a quarter of the board's scale, enlarged, so its head suits a board
const moveArrow = pts => `<g class="mv-ar" transform="scale(4)">${arrow(pts.map(p => [q4(X(p.x)), q4(Y(p.y))]), q4(50), q4(30))}</g>`;

// one mark (lessons.js marks()) drawn; under: the layer below the pieces
function draw(mk, e) {
  const side = e.np.side;
  if (mk.k === "piece") return `<circle class="hl-pc${mk.me === false ? " kin" : ""}" cx="${X(mk.x)}" cy="${Y(mk.y)}" r="57"/>`;
  if (mk.k === "file") return "";  // under the pieces: band()
  if (mk.k === "end") return MARK.ring(mk.x, mk.y).replace('class="mv"', 'class="mv hl-end"');
  if (mk.k === "count") {
    const y = edge(mk.side), turn = mk.side === "black" ? ` transform="rotate(180 ${X(mk.x)} ${y})"` : "";
    return `<g class="hl-n${mk.last ? " last" : ""}" style="--i:${mk.n}"><circle cx="${X(mk.x)}" cy="${y}" r="30"/>` +
      `<text x="${X(mk.x)}" y="${y}"${turn}>${NUM[mk.n - 1]}</text></g>`;
  }
  if (mk.k === "step") return `<g class="hl-n step${mk.last ? " last" : ""}" style="--i:${mk.n}"><circle cx="${X(mk.x)}" cy="${Y(mk.y)}" r="32"/><text x="${X(mk.x)}" y="${Y(mk.y)}">${NUM[mk.n - 1]}</text></g>`;
  if (mk.k === "ways") {
    // which way it goes, as its own character on the arrow: 進 forward, 退 back, 平 across (the arrow itself is lit too)
    const tr = track(e.pos, e.m), a = tr[0], b = tr[tr.length - 1], dx = X(b.x) - X(a.x), dy = Y(b.y) - Y(a.y), l = Math.hypot(dx, dy);
    const cx = (X(a.x) + X(b.x)) / 2 - dy / l * 50, cy = (Y(a.y) + Y(b.y)) / 2 + dx / l * 50;
    const ch = HANS && mk.act === "forward" ? "进" : WAY[mk.act];
    return `<g class="way on"><circle cx="${cx}" cy="${cy}" r="34"/><text x="${cx}" y="${cy}">${ch}</text></g>`;
  }
  return "";  // arrow: the move's own, lit by CSS
}
const band = (mk, role) => mk.k === "file" ? `<rect class="hl-file" x="${X(mk.x) - 34}" y="${Y(0) - 34}" width="68" height="${Y(9) - Y(0) + 68}" rx="34"/>` : "";

let data = null, cur = -1, on = null, pinned = null;
const made = [], ex = i => made[i] || (made[i] = example(i, data, HANS));
const root = document.getElementById("rm");

function board(e) {
  const roles = Object.keys(e.marks);
  const under = roles.map(r => `<g class="hl" data-role="${r}">${e.marks[r].map(mk => band(mk, r)).join("")}</g>`).join("");
  const over = roles.map(r => `<g class="hl" data-role="${r}">${e.marks[r].map(mk => draw(mk, e)).join("")}</g>`).join("");
  const others = e.pos.filter(p => !(p.x === e.m.from.x && p.y === e.m.from.y));
  const me = e.pos.find(p => p.x === e.m.from.x && p.y === e.m.from.y);
  const svg = `<svg viewBox="${VB}" aria-hidden="true">${grid()}</svg>`;
  const field = root.querySelector(".rm-field");
  field.innerHTML = svg;
  const s = field.querySelector("svg");
  s.querySelector(".under").innerHTML = under + MARK.ring(e.m.x, e.m.y);
  s.querySelector(".pcs").innerHTML = others.map(p => pc(p)).join("") + pc(me, "pc me");
  s.querySelector(".over").innerHTML = moveArrow(track(e.pos, e.m)) + over;
  field.setAttribute("aria-label", `${e.text}: ${e.np.parts.map(q => say(e.np, q)).join(EN ? ", " : "，")}`);
}

// the move, once: the arrow draws itself and a copy of the piece goes along it and fades at its end
function playOnce(e) {
  const s = root.querySelector(".rm-field svg");
  if (!s || REDUCE.matches || !s.animate) return;
  const ar = s.querySelector(".mv-ar .ar"), ah = s.querySelector(".mv-ar .ah"), me = s.querySelector(".pc.me");
  if (ar) { ar.setAttribute("pathLength", "1"); ar.style.strokeDasharray = "1"; ar.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 700, easing: "ease-in-out", fill: "backwards" }); }
  if (ah) ah.animate([{ opacity: 0 }, { opacity: 0, offset: .85 }, { opacity: 1 }], { duration: 700 });
  if (me) {
    const pts = track(e.pos, e.m).map(p => `translate(${X(p.x)}px, ${Y(p.y)}px)`);
    const ghost = me.cloneNode(true);
    ghost.setAttribute("class", "pc ghost");
    ghost.removeAttribute("transform");
    me.after(ghost);
    const a = ghost.animate([...pts.map(transform => ({ transform, opacity: .9 })), { transform: pts[pts.length - 1], opacity: 0 }],
      { duration: 1500, delay: 250, easing: "ease-in-out", fill: "both" });
    a.onfinish = () => ghost.remove();
  }
}

function light(role) {
  on = role;
  root.dataset.on = role || "";
  const e = ex(cur), sayEl = root.querySelector(".rm-say");
  root.querySelectorAll(".rm-ch").forEach(b => b.classList.toggle("on", b.dataset.role === role));
  root.querySelectorAll(".rm-ch").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.role === pinned)));
  if (!role) { sayEl.innerHTML = LINE[e.id](); return; }
  const q = e.np.parts.find(p => p.role === role), ch = e.chars.filter(c => c.role === role);
  sayEl.innerHTML = `<b lang="${ZH}">${esc(q.text)}</b> <span class="rd">${esc((JP_FIRST ? [ch.map(c => c.jp), ch.map(c => c.py)] : [ch.map(c => c.py), ch.map(c => c.jp)]).map(r => r.join(" ")).join(" · "))}</span>${EN ? " " : "："}${esc(say(e.np, q))}`;
}

function show(i, animate = true) {
  cur = i;
  pinned = null;
  const e = ex(i);
  root.querySelector(".rm-move").innerHTML = e.np.parts.map(q => {
    const cs = e.chars.filter(c => c.role === q.role);
    return `<button type="button" class="rm-ch pm" data-role="${q.role}" aria-pressed="false">` +
      cs.map(c => `<span class="c"><span class="py">${esc(c.py)}</span><b lang="${ZH}">${esc(c.ch)}</b><span class="jp">${esc(c.jp)}</span></span>`).join("") +
      `<span class="rl">${esc(ROLE[q.role])}</span><span class="sr">${EN ? ": " : "："}${esc(say(e.np, q))}</span></button>`;
  }).join("");
  root.querySelectorAll(".rm-ex button").forEach((b, k) => { b.setAttribute("aria-checked", String(k === i)); b.tabIndex = k === i ? 0 : -1; });
  board(e);
  light(null);
  if (animate) playOnce(e);
}

function wire() {
  const mv = root.querySelector(".rm-move"), sw = root.querySelector(".rm-ex");
  // a character: the mouse lights it while over it, the keyboard while on it, and a tap keeps it lit (a second
  // tap, or Escape, lets it go): as the words with cards do (terms.js)
  mv.addEventListener("pointerover", e => { const b = e.target.closest(".rm-ch"); if (b && e.pointerType === "mouse") light(b.dataset.role); });
  mv.addEventListener("pointerout", e => { const b = e.target.closest(".rm-ch"); if (b && e.pointerType === "mouse" && !b.contains(e.relatedTarget)) light(pinned); });
  mv.addEventListener("focusin", e => { const b = e.target.closest(".rm-ch"); if (b && b.matches(":focus-visible")) light(b.dataset.role); });
  mv.addEventListener("focusout", e => { if (!mv.contains(e.relatedTarget)) light(pinned); });
  mv.addEventListener("click", e => {
    const b = e.target.closest(".rm-ch");
    if (!b) return;
    pinned = pinned === b.dataset.role ? null : b.dataset.role;
    light(pinned);
  });
  root.addEventListener("keydown", e => { if (e.key === "Escape" && (pinned || on)) { pinned = null; light(null); } });
  sw.addEventListener("click", e => { const b = e.target.closest("button"); if (b) show(+b.dataset.i); });
  sw.addEventListener("keydown", e => {
    const to = { ArrowRight: cur + 1, ArrowDown: cur + 1, ArrowLeft: cur - 1, ArrowUp: cur - 1, Home: 0, End: EXAMPLES.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    show((to + EXAMPLES.length) % EXAMPLES.length);
    sw.querySelector(`[data-i="${cur}"]`).focus();
  });
}

// --- the strategy board (#sb): the tips beside one board, and the openings played on it ------------------------
const sb = document.getElementById("sb");
const cap = s => (EN ? s[0].toUpperCase() + s.slice(1) : s);

// one position with its marks: arrows as the play page draws a line's (under the pieces, from the piece's center, each
// numbered partway along), and the lid's symbols
function sbDraw(b, label) {
  const field = sb.querySelector(".sb-field");
  // the board is drawn again for each position; its pieces' buttons and the hold's ring (board-ui.js) stay beside it
  let s = field.querySelector("svg");
  if (!s) { field.insertAdjacentHTML("afterbegin", `<svg viewBox="${VB}" role="img"></svg>`); s = field.querySelector("svg"); }
  s.innerHTML = grid();
  const k = 2.5, A = p => [X(p.x) / k, Y(p.y) / k];
  let lo = "", hi = "";
  if (b.palace) {
    const y0 = b.palace === "black" ? 0 : 7;
    lo += `<rect class="sb-palace" x="${X(3) - 44}" y="${Y(y0) - 44}" width="${X(5) - X(3) + 88}" height="${Y(y0 + 2) - Y(y0) + 88}" rx="28"/>`;
  }
  if (b.face) hi += `<path class="sb-face" d="M${X(b.face[0].x)} ${Y(b.face[0].y) + 52}V${Y(b.face[1].y) - 52}"/>`;
  for (const q of b.points || []) {
    if (q.k === "ring") lo += MARK.ring(q.x, q.y);
    else if (q.k === "cross") { if (q.on) hi += MARK.cross(q.x, q.y, true); else lo += MARK.cross(q.x, q.y, false); }
    else if (q.k === "square") hi += MARK.square(q.x, q.y);
    else if (q.k === "target") hi += MARK.target(q.x, q.y);
  }
  for (const a of b.arrows || []) {
    const p0 = A(a.from), p1 = A(a.to);
    let pts = [p0, p1];
    if (a.kind === "jump") {  // a cannon's capture: an arc over its screen, bowing to its right
      const dx = p1[0] - p0[0], dy = p1[1] - p0[1], l = Math.hypot(dx, dy), c = [(p0[0] + p1[0]) / 2 - dy / l * 22, (p0[1] + p1[1]) / 2 + dx / l * 22];
      pts = Array.from({ length: 30 }, (_, i) => { const u = i / 29, v = 1 - u; return [v * v * p0[0] + 2 * u * v * c[0] + u * u * p1[0], v * v * p0[1] + 2 * u * v * c[1] + u * u * p1[1]]; });
    }
    lo += `<g class="hint ${a.kind}" transform="scale(${k})">${arrow(pts, a.kind === "jump" ? 18 : 0, 11)}</g>` +
      (a.kind === "move" ? `<circle class="hd" cx="${X(a.to.x)}" cy="${Y(a.to.y)}" r="30"/>` : "");
    if (a.n) {
      const nx = (X(a.from.x) + X(a.to.x)) / 2, ny = (Y(a.from.y) + Y(a.to.y)) / 2;
      hi += `<g class="num" transform="translate(${Math.round(nx)} ${Math.round(ny)})"><circle r="25"/><text>${a.n}</text></g>`;
    }
  }
  for (const l of b.labels || []) hi += `<g class="val" transform="translate(${X(l.x) + 36} ${Y(l.y) - 36})"><circle r="25"/><text>${esc(l.text)}</text></g>`;
  s.querySelector(".under").innerHTML = lo;
  s.querySelector(".pcs").innerHTML = b.pos.map(p => pc(p)).join("");
  s.querySelector(".over").innerHTML = hi;
  s.setAttribute("aria-label", label);
  drawn = b.pos;
  if (pieces) pieces.set(b.pos);
}

let lessons = null, held = null, showing = null, op = null;
// the board's pieces, looked at (board-ui.js, loaded only on the strategy board's page): the mouse or the keyboard on
// one shows where it can go and how the others answer it, a tap keeps it, a hold opens its card; the card's words load
// with the first card opened. Each position drawn is handed to it (sbDraw), the last one again once it has loaded
let guide = null, pieces = null, drawn = null;
if (sb) import("./board-ui.js?v=849f984e0e").then(m => {
  pieces = m.inspect(sb.querySelector(".sb-field"), { name: sb.querySelector(".sb-pc"), box: sb,
    load: () => (guide || (guide = json("move-guide.json").catch(e => { guide = null; throw e; }))).then(g => ({ data, guide: g })) });
  if (drawn) pieces.set(drawn);
}).catch(() => {});
const tipsEl = document.querySelector(".sg-tips"), capEl = sb && sb.querySelector(".sb-cap"), lineEl = sb && sb.querySelector(".sb-line");
const heading = id => tipsEl.querySelector(`[data-tip="${id}"] .tip-b`).textContent.trim();
// the list's items, the tips and the four openings after the Opening group's: each named by a key, a tip by its id and
// an opening by "op:" and its place in data/set.json "openings"
const OP = "op:", keyOf = li => li.classList.contains("opening") ? OP + li.dataset.o : li.dataset.tip;
const itemOf = el => el.closest(".tip, .opening");
// the item the board shows is outlined (.on); the one chosen (a tip pinned, or the opening playing) is pressed
function mark(shown) {
  const chosen = op ? OP + data.openings.indexOf(op.o) : held;
  tipsEl.querySelectorAll(".tip, .opening").forEach(li => {
    li.classList.toggle("on", keyOf(li) === shown);
    li.querySelector(".tip-b").setAttribute("aria-pressed", String(keyOf(li) === chosen));
  });
}
// show what an item shows: a tip its board, an opening its whole line at once
const showItem = k => (k.startsWith(OP) ? showOpening(+k.slice(OP.length)) : showTip(k));

function showTip(id) {
  if (!id || id === showing) return;
  showing = id;
  const b = tipBoard(lessons.tips.find(x => x.id === id)), h = heading(id);
  // the board says in words what its marks show where words help: each piece's worth, a checkmate
  const worth = b.labels.length ? " " + b.labels.map(l => { const p = b.pos.find(q => q.x === l.x && q.y === l.y); return `${NAME[p.side][p.kind]} ${l.text}`; }).join(EN ? ", " : "，") : "";
  const mate = b.mate ? t("Checkmate. The other general has nowhere to go.") : "";
  sbDraw(b, `${h}${worth}${mate ? " " + mate : ""}`);
  capEl.innerHTML = `<b>${esc(h)}</b>${mate ? ` <span>${esc(mate)}</span>` : ""}`;
  mark(id);
}
function pin(id) { closeOpening(); held = id; showing = null; showTip(id); }

// an opening's name in the page's script and its pinyin, as the caption under the board
const opCap = o => `<b lang="${ZH}">${esc(HANS ? o.name : o.trad)}</b> <span class="rd">${esc(o.pinyin)}</span>`;
const stepsOf = o => opening(lessons.openings.find(x => x.name === o.name).moves);
const arrowsOf = steps => steps.map(x => ({ kind: "move", from: x.m.from, to: { x: x.m.x, y: x.m.y }, n: x.n }));
// an opening pointed at, as a tip is: its moves all at once, numbered, on the position they reach
function showOpening(i) {
  const k = OP + i;
  if (k === showing) return;
  showing = k;
  const o = data.openings[i], steps = stepsOf(o), last = steps[steps.length - 1];
  const moves = steps.map(x => record(x.pos, x.m, data, HANS).text).join(EN ? ", " : "，");
  sbDraw({ pos: last.after, arrows: arrowsOf(steps) }, `${HANS ? o.name : o.trad} ${o.pinyin}: ${moves}`);
  capEl.innerHTML = opCap(o);
  mark(k);
}

// an opening chosen, move by move, as the play page's line player steps through a line
function closeOpening() {
  if (!op) return;
  op = null;
  lineEl.hidden = true;
  lineEl.innerHTML = "";
}
function openingStep() {
  const { steps, step } = op, cur = steps[step - 1], r = record(cur.pos, cur.m, data, HANS);
  const p = cur.pos.find(q => q.x === cur.m.from.x && q.y === cur.m.from.y), took = cur.pos.find(q => q.x === cur.m.x && q.y === cur.m.y);
  const said = took ? fill(STEP.takes, { piece: NAME[p.side][p.kind], taken: NAME[took.side][took.kind], pos: where(cur.m.x, cur.m.y) })
    : fill(STEP.to, { piece: NAME[p.side][p.kind], pos: where(cur.m.x, cur.m.y) });
  sbDraw({ pos: cur.after, arrows: arrowsOf(steps.slice(0, step)) }, `${fill(STEP.n, { n: step, all: steps.length })}${EN ? ", " : ""}${r.text}${EN ? ". " : "。"}${cap(said)}`);
  const stack = `<span class="say" lang="${ZH}">` + r.chars.map(c => `<span class="c"><span class="py">${esc(c.py)}</span><b>${esc(c.ch)}</b><span class="jp">${esc(c.jp)}</span></span>`).join("") + "</span>";
  const gloss = r.np.parts.map(q => `<span class="gi"><b lang="${ZH}">${esc(q.text)}</b>${EN ? " " : "："}${esc(say(r.np, q))}</span>`).join(`<span aria-hidden="true"> · </span>`);
  lineEl.innerHTML = `<p class="sb-move"><b>${esc(fill(STEP.n, { n: step, all: steps.length }))}</b> ` +
    `<button type="button" class="sb-nt" aria-expanded="false" aria-controls="sb-gloss">${stack}<span class="sr">${esc(r.text)}</span></button> ${esc(cap(said))}</p>` +
    `<p class="sb-gloss" id="sb-gloss" hidden>${gloss}</p>` +
    `<div class="sb-btns"><button type="button" class="round-btn sb-prev" aria-label="${esc(t("Previous move"))}"${step <= 1 ? " disabled" : ""}>${ARROW(0)}</button>` +
    `<button type="button" class="round-btn sb-next" aria-label="${esc(t("Next move"))}"${step >= steps.length ? " disabled" : ""}>${ARROW(1)}</button>` +
    `<button type="button" class="btn line small sb-back">${esc(t("Back to the tips"))}</button></div>`;
  capEl.innerHTML = opCap(op.o);
}
const ARROW = d => `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d ? "M7.5 4.5L13 10l-5.5 5.5" : "M12.5 4.5L7 10l5.5 5.5"}"/></svg>`;
function playOpening(i) {
  const o = data.openings[i], row = tipsEl.querySelector(`.opening[data-o="${i}"]`);
  op = { o, steps: stepsOf(o), step: 1 };
  held = null; showing = OP + i;
  lineEl.hidden = false;
  openingStep();
  mark(OP + i);
  // on a phone the board sits above the list: bring it into view
  if (sb.getBoundingClientRect().top < 0 || sb.getBoundingClientRect().bottom > innerHeight) sb.scrollIntoView({ block: "nearest" });
  // and the line under it makes it taller, which the browser's scroll anchoring answers by scrolling the list up under
  // it: once that has happened, bring the opening chosen back out from under the board
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const r = row.getBoundingClientRect(), s = sb.getBoundingClientRect();
    if (s.left < r.right && r.left < s.right && r.top < s.bottom + 8) scrollBy({ top: r.top - s.bottom - 8, behavior: "instant" });
  }));
}
// back to the tips, the first showing, and the keyboard back on the opening's own button
function leaveOpening() {
  const i = data.openings.indexOf(op.o);
  pin(lessons.tips[0].id);
  tipsEl.querySelector(`.opening[data-o="${i}"] .tip-b`).focus();
}

// the game's three parts, one at a time: choosing one shows its tips, and its first tip on the board
function phase(g, focus) {
  const bs = [...tipsEl.querySelectorAll(".sg-phase [role=radio]")];
  bs.forEach((b, k) => { b.setAttribute("aria-checked", String(k === g)); b.tabIndex = k === g ? 0 : -1; });
  tipsEl.querySelectorAll(".sg-group").forEach(el => { el.hidden = +el.dataset.g !== g; });
  const first = tipsEl.querySelector(`.sg-group[data-g="${g}"] .tip`);
  if (first) pin(first.dataset.tip);
  if (focus) bs[g].focus();
}

function wireStrategy() {
  // on a phone the board stays at the top of the screen while the tips pass under it, and where the list ends it stops
  // with it: a room after the list as tall as the board (guide.css .sg::after, --sb-h), which it comes to rest in, so it
  // never lies over the last openings at the page's end. Measured only when the board's size changes (a line under it)
  const sg = sb.parentElement;
  if ("ResizeObserver" in window) new ResizeObserver(() => sg.style.setProperty("--sb-h", sb.offsetHeight + "px")).observe(sb);
  const ph = tipsEl.querySelector(".sg-phase");
  if (ph) {
    tipsEl.querySelectorAll(".sg-group").forEach(el => { el.hidden = el.dataset.g !== "0"; });
    ph.addEventListener("click", e => { const b = e.target.closest("[role=radio]"); if (b) phase(+b.dataset.g); });
    ph.addEventListener("keydown", e => {
      const n = ph.children.length, at = [...ph.children].findIndex(b => b.getAttribute("aria-checked") === "true");
      const to = { ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, Home: 0, End: n - 1 }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      phase((to + n) % n, true);
    });
  }
  // every item, a tip or an opening, shows on the board while the mouse or the keyboard is on it (unless an opening is
  // playing), and stays once tapped, clicked, or pressed with Enter or Space: a tip pinned, an opening played move by
  // move under the board; the first tip is showing until then. Moving off the list, or Escape, shows the one chosen
  // again. An opening plays only when pressed (reached, it would replay as Back returns the keyboard to it). Choosing
  // another item leaves the line; so do Back and Escape.
  const back = () => { if (!op) { showing = null; showTip(held || lessons.tips[0].id); } };
  tipsEl.addEventListener("pointerover", e => { const li = itemOf(e.target); if (li && e.pointerType === "mouse" && !op) showItem(keyOf(li)); });
  tipsEl.addEventListener("pointerleave", e => { if (e.pointerType === "mouse") back(); });
  tipsEl.addEventListener("click", e => {
    const li = itemOf(e.target);
    if (!li || e.target.closest(".term")) return;
    if (li.classList.contains("opening")) playOpening(+li.dataset.o); else pin(li.dataset.tip);
  });
  tipsEl.addEventListener("focusin", e => {
    const li = e.target.closest(".tip-b") && itemOf(e.target);
    if (li && e.target.matches(":focus-visible") && !op) showItem(keyOf(li));
  });
  tipsEl.addEventListener("focusout", e => { if (!tipsEl.contains(e.relatedTarget)) back(); });
  sb.parentElement.addEventListener("keydown", e => {
    if (e.key !== "Escape") return;
    if (op) { e.preventDefault(); leaveOpening(); } else if (showing !== (held || lessons.tips[0].id)) { e.preventDefault(); back(); }
  });
  lineEl.addEventListener("click", e => {
    if (e.target.closest(".sb-prev") && op.step > 1) { op.step--; openingStep(); lineEl.querySelector(op.step > 1 ? ".sb-prev" : ".sb-next").focus(); }
    else if (e.target.closest(".sb-next") && op.step < op.steps.length) { op.step++; openingStep(); lineEl.querySelector(op.step < op.steps.length ? ".sb-next" : ".sb-prev").focus(); }
    else if (e.target.closest(".sb-back")) leaveOpening();
    else if (e.target.closest(".sb-nt")) {
      const g = lineEl.querySelector(".sb-gloss"), b = lineEl.querySelector(".sb-nt");
      g.hidden = !g.hidden;
      b.setAttribute("aria-expanded", String(!g.hidden));
    }
  });
}

// the four openings, after the Opening group's tips and chosen as a tip is (played on the strategy board): each its name
// in the page's script (as the board's caption names it) with its pinyin, the item's button, and what it is
const zh = (o, f) => (HANS && o[f + "_zh_hans"]) || (LANG === "yue-Hant" && o[f + "_yue"]) || (!EN && o[f + "_zh"]) || o[f];
function openings() {
  document.getElementById("open").innerHTML = data.openings.map((o, i) => `<li class="opening pm" data-o="${i}">` +
    `<button type="button" class="tip-b" aria-pressed="false" aria-controls="sb"><b lang="${ZH}">${esc(HANS ? o.name : o.trad)}</b> ` +
    `<span class="rd">${esc(o.pinyin)}</span></button><span>${zhRuns(esc(zh(o, "en")))}</span></li>`).join("");
}

// each page its own part: the move explained (#rm) or the strategy board (#sb), each with only the data it needs
const json = f => fetch(ROOT + "data/" + f).then(r => r.json());
if (root) {
  json("set.json").then(d => {
    data = d;
    root.querySelector(".rm-ex").innerHTML = EXAMPLES.map((_, i) => {
      const e = ex(i);
      return `<button type="button" role="radio" data-i="${i}" aria-checked="false" lang="${ZH}"><b>${esc(e.text)}</b></button>`;
    }).join("");
    wire();
    show(0, false);
    // the first move plays once as the board comes into view
    const field = root.querySelector(".rm-field");
    if ("IntersectionObserver" in window) {
      const seen = new IntersectionObserver(es => { if (es.some(x => x.isIntersecting)) { seen.disconnect(); if (cur === 0 && !on) playOnce(ex(0)); } }, { threshold: .6 });
      seen.observe(field);
    }
    root.classList.add("ready");
  }).catch(() => { root.querySelector(".rm-say").textContent = t("The pieces didn't load. Try reloading the page."); });
}
if (sb) {
  Promise.all([json("set.json"), json("lessons.json")]).then(([d, l]) => {
    data = d;
    lessons = l;
    openings();
    wireStrategy();
    showTip(lessons.tips[0].id);
  }).catch(() => { capEl.textContent = t("The pieces didn't load. Try reloading the page."); });
}
