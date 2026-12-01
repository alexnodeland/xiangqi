// The Learn page's "Reading a move" (guide.html #reading): one move written large, each character a button that
// lights up on the board what it says, and a few examples between them covering every rule of the record. The moves,
// their records and what each part points at come from lessons.js (pure, tested); this draws them on a board made
// with try-moves.js's public parts (grid, the pieces, the lid's arrow), so it follows the reader's studio design.
// Every word goes through t() with a literal string (tests/moves.test.mjs checks each has its translation); what a
// character says is the play page's own wording (play.js gloss()), word for word, with the reader sitting at red
// (tests/lessons.test.mjs checks the words are still play.js's).
import * as TM from "./try-moves.js?v=4f5953b1e9";
import { EXAMPLES, example, track } from "./lessons.js?v=65b61480c0";

const { ROOT, LANG, EN, NUM, NAME, REDUCE, t, fill, esc, X, Y, grid, top, rim, arrow, MARK } = TM;
const HANS = LANG === "zh-Hans", ZH = HANS ? "zh-Hans" : "zh-Hant";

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
// --- end of the play page's words ---------------------------------------------------------------------------------

// what each part is, under its character
const ROLE = { piece: t("piece"), which: t("which one"), from: t("file"), act: t("verb"), to: t("number") };
// each example's line: the rule it shows (the first names the most common first move, with its card)
const term = (id, s) => `<span class="term" data-term="${id}">${esc(s)}</span>`;
const LINE = {
  across: () => `${term("first-move", t("The most common first move."))} ${esc(t("After 平, the number is the file the piece lands on."))}`,
  steps: () => esc(t("After 進 or 退, a piece that moves straight (chariot, cannon, soldier, general) counts the points it moves.")),
  black: () => esc(t("Black's usual reply. Black counts from its own right, so red's 一 is black's 九; a horse, elephant or advisor names the file it lands on.")),
  back: () => esc(t("退 goes back toward the mover's own side, and the chariot counts its points again.")),
};
const WAY = { forward: "進", back: "退", across: "平" };

// the board's box, and where each side's file numbers are printed: behind its back rank, halfway between the last rank
// line's outer edge and the field's (src/boardface.py FAR_C: (103.5 + 0.8 + 115.5) / 2 mm from the face's centre,
// (460, 568)); the lesson draws its own numbers there, so they show even when a design leaves the board's out
const VB = TM.VIEWBOX, FAR_C = 109.9;
const edge = side => 568 + (side === "red" ? 1 : -1) * FAR_C * TM.MM;
const CLIP = "rm-puck";
const pieceAt = p => TM.piece ? TM.piece(p, CLIP) : `<image href="${top(p)}" x="-43" y="-43" width="86" height="86" clip-path="url(#${CLIP})"/>${rim(p)}`;
const pc = (p, cls = "pc") => `<g class="${cls}" transform="translate(${X(p.x)} ${Y(p.y)})">${pieceAt(p)}</g>`;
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
  const svg = `<svg viewBox="${VB}" aria-hidden="true">${grid(CLIP)}</svg>`;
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
  sayEl.innerHTML = `<b lang="${ZH}">${esc(q.text)}</b> <span class="rd">${esc(ch.map(c => c.py).join(" "))} · ${esc(ch.map(c => c.jp).join(" "))}</span>${EN ? " " : "："}${esc(say(e.np, q))}`;
}

function show(i, animate = true) {
  cur = i;
  pinned = null;
  const e = ex(i);
  root.querySelector(".rm-move").innerHTML = e.np.parts.map(q => {
    const cs = e.chars.filter(c => c.role === q.role);
    return `<button type="button" class="rm-ch" data-role="${q.role}" aria-pressed="false">` +
      cs.map(c => `<span class="c"><span class="py">${esc(c.py)}</span><b lang="${ZH}">${esc(c.ch)}</b><span class="jp">${esc(c.jp)}</span></span>`).join("") +
      `<span class="rl">${esc(ROLE[q.role])}</span><span class="sr">${EN ? ": " : "："}${esc(say(e.np, q))}</span></button>`;
  }).join("");
  root.querySelectorAll(".rm-ex button").forEach((b, k) => { b.setAttribute("aria-selected", String(k === i)); b.tabIndex = k === i ? 0 : -1; });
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

if (root) {
  fetch(ROOT + "data/set.json").then(r => r.json()).then(d => {
    data = d;
    root.querySelector(".rm-ex").innerHTML = EXAMPLES.map((_, i) => {
      const e = ex(i);
      return `<button type="button" role="tab" data-i="${i}" aria-selected="false" lang="${ZH}"><b>${esc(e.text)}</b></button>`;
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
