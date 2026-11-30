// The guide's "Try the moves" board (guide.html #try). Pick one of red's seven pieces and it stands in a position
// where its own rule shows (SCENARIOS in moves.js). The board marks, with the symbols of the move guide inside the
// lid, every point it can move to, the points it can't reach and the pieces in the way, and the pieces it can capture;
// tap a ring and it moves there. Only the picked piece moves.
// The line under the board is chosen from what moves.js reports for the piece where it now stands. Every sentence
// and name this writes goes through t() with a literal string, translated in data/i18n/zh-Hant.json "js"
// (tests/moves.test.mjs checks every one).
import { SCENARIOS, analyse, ownHalf, pieceAt, play } from "./moves.js";

const box = document.getElementById("try");
if (box) {
  const ROOT = document.documentElement.dataset.root || "";
  const LANG = window.XQ_LANG || "en", EN = LANG === "en";
  const T = window.XQ_T || {};
  const t = s => T[s] || s;
  const fill = (s, o) => s.replace(/\{(\w+)\}/g, (_, k) => o[k]);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const cap = s => (EN ? s[0].toUpperCase() + s.slice(1) : s);
  const SVG = "http://www.w3.org/2000/svg";
  const REDUCE = matchMedia("(prefers-reduced-motion: reduce)");

  const NAME = {
    red: { general: t("red general"), advisor: t("red advisor"), elephant: t("red elephant"), horse: t("red horse"),
           chariot: t("red chariot"), cannon: t("red cannon"), soldier: t("red soldier") },
    black: { general: t("black general"), advisor: t("black advisor"), elephant: t("black elephant"), horse: t("black horse"),
             chariot: t("black chariot"), cannon: t("black cannon"), soldier: t("black soldier") },
  };
  // a point as the reader names it: files from red's right (as on the board), ranks from red's side
  const NUM = "一二三四五六七八九十";
  const where = (x, y) => fill(t("file {f}, rank {r}"), EN ? { f: 9 - x, r: 10 - y } : { f: NUM[8 - x], r: NUM[9 - y] });

  const SAY = {
    general: t("The general steps one point straight, and never leaves the palace."),
    face: t("It can't step onto the black general's file: with nothing between them, the two generals would face each other."),
    advisor: t("The advisor steps one point diagonally, and never leaves the palace."),
    corner: t("From a corner of the palace, its only move is back to the centre."),
    centre: t("From the centre, it can reach all four corners."),
    elephant: t("The elephant moves two points diagonally, from one corner of a 田 to the far corner."),
    eye: t("A piece in the middle of the 田, the elephant's eye, blocks that move."),
    river: t("The elephant never crosses the river."),
    horse: t("The horse moves one point straight, then one diagonally."),
    leg: t("A piece on the point next to the horse blocks the two moves that pass it: that's hobbling the horse's leg."),
    legs: t("Pieces on the points next to the horse block the moves that pass them: that's hobbling the horse's leg."),
    chariot: t("The chariot moves any distance in a straight line, until a piece is in the way."),
    own: t("Your own piece stops the chariot: it can't jump."),
    take: t("The chariot captures the first black piece in its line, and goes no further."),
    cannon: t("The cannon moves like the chariot. To capture, it must jump exactly one piece, the screen."),
    jump: t("The cannon captures by jumping exactly one piece, the screen, onto the piece behind it. Otherwise it moves like the chariot."),
    home: t("Before the river, the soldier only steps forward, one point at a time."),
    across: t("Across the river, the soldier can also step sideways, but never back."),
    end: t("At the far edge of the board, the soldier can only step sideways."),
  };
  // every line explain() can give: each is laid under the shown one, unseen, so the board never moves when it changes
  const LINES = [["general"], ["general", "face"], ["advisor", "corner"], ["advisor", "centre"], ["elephant"],
    ["elephant", "river"], ["eye"], ["eye", "river"], ["horse"], ["leg"], ["legs"], ["chariot"], ["own"], ["take"],
    ["own", "take"], ["cannon"], ["jump"], ["home"], ["across"], ["end"]];
  const explain = (kind, a) => {
    const p = a.piece, why = w => a.blocked.some(b => b.why === w), legs = a.inWay.filter(w => w.why === "leg").length;
    const own = a.inWay.some(w => w.why === "own"), take = a.moves.some(m => m.capture);
    return {
      general: why("face") ? ["general", "face"] : ["general"],
      advisor: ["advisor", p.x === 4 && p.y === 8 ? "centre" : "corner"],
      elephant: [why("eye") ? "eye" : "elephant", ...(why("river") ? ["river"] : [])],
      horse: [legs > 1 ? "legs" : legs ? "leg" : "horse"],
      chariot: own || take ? [...(own ? ["own"] : []), ...(take ? ["take"] : [])] : ["chariot"],
      cannon: [take ? "jump" : "cannon"],
      soldier: [p.y === 0 ? "end" : ownHalf("red", p.y) ? "home" : "across"],
    }[kind];
  };
  const line = keys => keys.map(k => SAY[k]).join(EN ? " " : "");

  // the board, drawn like the guide's: 100 units between points, file numbers behind each back rank
  const X = i => 60 + 100 * i, Y = j => 118 + 100 * j;
  const FILE = { cannon: "canon" };
  const top = p => `${ROOT}img/tops/${p.side}-${FILE[p.kind] || p.kind}.png`;
  const grid = () => {
    let g = "";
    for (let j = 0; j < 10; j++) g += `<line x1="${X(0)}" y1="${Y(j)}" x2="${X(8)}" y2="${Y(j)}"/>`;
    for (let i = 0; i < 9; i++) g += i === 0 || i === 8 ? `<line x1="${X(i)}" y1="${Y(0)}" x2="${X(i)}" y2="${Y(9)}"/>`
      : `<line x1="${X(i)}" y1="${Y(0)}" x2="${X(i)}" y2="${Y(4)}"/><line x1="${X(i)}" y1="${Y(5)}" x2="${X(i)}" y2="${Y(9)}"/>`;
    for (const [a, b] of [[0, 2], [7, 9]]) g += `<line x1="${X(3)}" y1="${Y(a)}" x2="${X(5)}" y2="${Y(b)}"/><line x1="${X(5)}" y1="${Y(a)}" x2="${X(3)}" y2="${Y(b)}"/>`;
    let nums = "";
    for (let i = 0; i < 9; i++) nums += `<text x="${X(i)}" y="${Y(9) + 74}">${NUM[8 - i]}</text><text x="${X(i)}" y="${Y(0) - 74}" transform="rotate(180 ${X(i)} ${Y(0) - 74})">${NUM[i]}</text>`;
    return `<defs><clipPath id="try-puck" clipPathUnits="objectBoundingBox"><circle cx=".5" cy=".5" r=".5"/></clipPath></defs>
<g class="grid">${g}</g>
<g class="river"><text x="${X(2)}" y="${Y(4) + 66}">楚 河</text><text x="${X(6)}" y="${Y(4) + 66}">${LANG === "zh-Hans" ? "汉 界" : "漢 界"}</text></g>
<g class="nums">${nums}</g><g class="under"></g><g class="pcs"></g><g class="over"></g>`;
  };
  // the lid's symbols: a ring where it can go, a cross where it can't, a square round a piece in the way, a ring round
  // a piece it can capture, and the piece itself on a bronze disc
  const at = (x, y) => `transform="translate(${X(x)} ${Y(y)})"`;
  const MARK = {
    ring: (x, y) => `<circle class="mv" cx="${X(x)}" cy="${Y(y)}" r="17"/>`,
    // on a dark disc, so it never reads as a crossing of the board's lines (the palace's diagonals cross in an X)
    cross: (x, y, onPiece) => `<g class="no${onPiece ? " on" : ""}" ${at(x, y)}><circle class="ko" r="${onPiece ? 25 : 23}"/><path d="M-11 -11L11 11M11 -11L-11 11"/></g>`,
    square: (x, y) => `<rect class="way" x="${X(x) - 49}" y="${Y(y) - 49}" width="98" height="98" rx="12"/>`,
    target: (x, y) => `<circle class="cap" cx="${X(x)}" cy="${Y(y)}" r="52"/>`,
  };

  const field = box.querySelector(".try-field");
  field.innerHTML = `<svg viewBox="0 0 920 1136" role="img">${grid()}</svg><div class="try-hits"></div>`;
  const svg = field.querySelector("svg"), hits = field.querySelector(".try-hits");
  const under = svg.querySelector("g.under"), over = svg.querySelector("g.over"), pcs = svg.querySelector("g.pcs");
  const say = box.querySelector(".try-say"), now = box.querySelector(".try-now");
  say.insertAdjacentHTML("beforeend", LINES.map(k => `<p class="try-line ghost" aria-hidden="true">${esc(line(k))}</p>`).join(""));
  const picks = [...box.querySelectorAll(".try-pick button")];

  let kind = null, pos = [];
  // the piece's <g> moves with a CSS transform, so a move slides (site.css stops it for reduced motion)
  const place = (g, p) => { g.style.transform = `translate(${X(p.x)}px, ${Y(p.y)}px)`; };
  const pieceEl = p => {
    const g = document.createElementNS(SVG, "g");
    g.setAttribute("class", p.uid === 0 ? "pc me" : "pc");
    g.dataset.uid = p.uid;
    g.innerHTML = (p.uid === 0 ? '<circle class="halo" r="54"/><circle class="gap" r="47"/>' : "") +
      `<image href="${top(p)}" x="-43" y="-43" width="86" height="86" clip-path="url(#try-puck)"/>`;
    place(g, p);
    return g;
  };

  function draw(focusFirst) {
    const me = pos[0], a = analyse(pos, me.x, me.y);
    let lo = "", hi = "";
    for (const m of a.moves) if (m.capture) hi += MARK.target(m.x, m.y); else lo += MARK.ring(m.x, m.y);
    for (const b of a.blocked) if (pieceAt(pos, b.x, b.y)) hi += MARK.cross(b.x, b.y, true); else lo += MARK.cross(b.x, b.y, false);
    for (const w of a.inWay) hi += MARK.square(w.x, w.y);
    under.innerHTML = lo;
    over.innerHTML = hi;
    // the pieces: the moved one slides, a captured one fades, then goes
    for (const g of pcs.querySelectorAll(".pc")) {
      const p = pos.find(q => q.uid === +g.dataset.uid);
      if (p) place(g, p);
      else if (!g.classList.contains("gone")) { g.classList.add("gone"); setTimeout(() => g.remove(), REDUCE.matches ? 0 : 260); }
    }
    svg.setAttribute("aria-label", t("The board, red at the bottom. Files count from red's right, ranks from red's side.") + " " +
      pos.map(p => cap(fill(t("{piece} on {pos}"), { piece: NAME[p.side][p.kind], pos: where(p.x, p.y) }))).join(EN ? "; " : "；") + (EN ? "." : "。"));
    // one button per destination, in reading order: a fingertip wide even where the points are closer than that
    const order = [...a.moves].sort((m, n) => m.y - n.y || m.x - n.x);
    hits.innerHTML = order.map(m => `<button type="button" data-x="${m.x}" data-y="${m.y}" style="left:${X(m.x) / 9.2}%;top:${Y(m.y) / 11.36}%" aria-label="${esc(m.capture
      ? fill(t("Capture the {piece} on {pos}"), { piece: NAME[m.capture.side][m.capture.kind], pos: where(m.x, m.y) })
      : fill(t("Move to {pos}"), { pos: where(m.x, m.y) }))}"></button>`).join("");
    if (focusFirst) (hits.querySelector("button") || box.querySelector(".try-reset")).focus({ preventScroll: true });
    return a;
  }

  // the line under the board, and what a screen reader hears: what just happened, then the line
  function tell(a, news) {
    now.innerHTML = (news ? `<span class="sr">${esc(news)}${EN ? " " : ""}</span>` : "") + esc(line(explain(kind, a)));
  }

  function pick(k, news) {
    kind = k;
    pos = SCENARIOS[k].map((p, uid) => ({ ...p, uid }));
    picks.forEach(b => b.setAttribute("aria-pressed", String(b.dataset.kind === k)));
    pcs.innerHTML = "";
    for (const p of [...pos].reverse()) pcs.appendChild(pieceEl(p));  // the moving piece last, so it slides over the rest
    tell(draw(false), news);
  }

  picks.forEach(b => b.addEventListener("click", () => { if (b.dataset.kind !== kind) pick(b.dataset.kind); }));
  box.querySelector(".try-reset").addEventListener("click", () => pick(kind, t("Back to the start.")));
  hits.addEventListener("click", e => {
    let b = e.target.closest("button");
    if (!b) return;
    // a tap or click (detail > 0; the keyboard's is 0): on a small phone the points are closer than a fingertip, so
    // neighbouring targets overlap, and the one whose point is nearest wins
    if (e.detail > 0) {
      let best = Infinity;
      for (const c of hits.querySelectorAll("button")) {
        const r = c.getBoundingClientRect(), d = Math.hypot(r.left + r.width / 2 - e.clientX, r.top + r.height / 2 - e.clientY);
        if (d < best) { best = d; b = c; }
      }
    }
    const x = +b.dataset.x, y = +b.dataset.y, taken = pieceAt(pos, x, y);
    pos = play(pos, pos[0], x, y);
    const news = taken ? fill(t("Captured the {piece}."), { piece: NAME[taken.side][taken.kind] }) : fill(t("Moved to {pos}."), { pos: where(x, y) });
    tell(draw(e.detail === 0), news);  // from the keyboard (no pointer: detail 0), focus goes on to the new rings
  });

  pick("horse");
  now.setAttribute("aria-live", "polite");  // only after the first line, so loading the page announces nothing
}
