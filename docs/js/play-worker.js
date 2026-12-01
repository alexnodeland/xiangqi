// SPDX-License-Identifier: GPL-2.0-or-later
// The computer opponent on the play page (play.html, js/play.js), in a Web Worker so its search never holds up the
// page. The engine is XQWLight (docs/vendor/xqwlight-6221733/: GPL-2.0-or-later, served exactly as published). This
// file calls the engine's own functions directly, in the same worker, so it is a work based on the engine and is
// licensed like it, GPL-2.0-or-later; the rest of the site's code stays MIT, and talks to this file only in messages:
//   ask    {id, moves: ["h2e2", …], level: "learning" | "casual" | "stronger" | "hint", review}
//   answer {id, move: "h7e7" | null, review: {loss, best, cost} | null}   or   {id, error}
//   warm   {warm: true}: load the opening book ahead of the first question (no answer)
//   confirm {id, type: "confirm", moves, claims: [{side, move, net}]} -> {id, confirmed: [true | false]}: whether the
//          engine agrees each capture wins about what the advisor says it does (advise.js; see xqConfirm)
//   line   {id, type: "line", moves, first, plies} -> {id, line: ["h2e2", …]}: the hint and the replies the engine
//          expects after it, each found by its own search
// Moves are ICCS coordinates (files a–i from red's left, ranks 0–9 from red's side), as moves.js iccs() writes them.
// The game always starts from the opening and every move is played again, so the engine sees repetitions. review asks
// how much the last move gave away: the score of the best move there, less the score of the one played; and, when the
// other side's best answer is a capture that accounts for most of that, what it takes (cost).
// The page checks every move this returns against moves.js before playing it, and every cost before saying it.
"use strict";

const XQW = "../vendor/xqwlight-6221733/";
importScripts(XQW + "position.js", XQW + "search.js");

const XQ_START = "rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w";
const XQ_FILES = "abcdefghi";

// The levels. Strength is set by search depth, never by time, so a slow phone plays as well as a fast laptop (the time
// limit on the deeper searches only stops a rare runaway). Calibrated by self-play (tests/play.test.mjs):
// - learning scores every move one ply deep (and on through the captures that follow), picks among the best few at
//   random (spread, in the engine's units: a soldier is about 10 to 20, a horse 90, a chariot 200), and one move in five
//   (slip) plays any legal move at all. It takes what's left hanging but never sees two moves ahead, and its slips
//   leave pieces to take: a player who only takes what's hanging and keeps their own pieces covered beats it. Outside
//   its slips it doesn't walk into a checkmate on the very next move (guard), so a game lasts long enough to learn from.
// - casual looks three plies ahead, with a little randomness and the opening book: it beats that player most games.
// - stronger is XQWLight's own search, seven plies, with the book.
const XQ_LEVELS = {
  learning: { book: false, depth: 1, slip: 0.2, spread: 30, guard: true },
  casual: { book: true, depth: 3, slip: 0, spread: 4 },
  stronger: { book: true, depth: 7, ms: 2500 },
  hint: { book: true, depth: 6, ms: 2500 },  // the hint: the same whatever level the game is at
};
const XQ_REVIEW_DEPTH = 2;  // enough to see a piece left hanging or a simple fork
const XQ_LINE_DEPTH = 5;     // each move of a hint's line

let xqBook = false;
function xqLoadBook() {
  if (!xqBook) { importScripts(XQW + "book.js"); xqBook = true; }
}

// our files and ranks to XQWLight's squares: a 16 × 16 board with the 9 × 10 points from file 3 and rank 3, black's
// back rank at the top
const xqSquare = (f, r) => COORD_XY(FILE_LEFT + f, RANK_TOP + 9 - r);
function xqMove(s) {
  const m = /^([a-i])([0-9])([a-i])([0-9])$/.exec(s);
  return m ? MOVE(xqSquare(XQ_FILES.indexOf(m[1]), +m[2]), xqSquare(XQ_FILES.indexOf(m[3]), +m[4])) : 0;
}
const xqPoint = sq => XQ_FILES[FILE_X(sq) - FILE_LEFT] + (RANK_TOP + 9 - RANK_Y(sq));
const xqIccs = mv => xqPoint(SRC(mv)) + xqPoint(DST(mv));

/** The engine's position after the moves, which must each be legal. */
function xqReplay(moves) {
  const pos = new Position();
  pos.fromFen(XQ_START);
  for (const s of moves) {
    const mv = xqMove(s);
    if (!mv || !pos.legalMove(mv) || !pos.makeMove(mv)) throw new Error("illegal move " + s);
  }
  pos.distance = 0;
  return pos;
}

/** Every legal move in the position, in the engine's numbering. */
function xqLegal(pos) {
  return pos.generateMoves(null).filter(mv => {
    if (!pos.makeMove(mv)) return false;
    pos.undoMakeMove();
    return true;
  });
}

// what Search.searchMain sets up before it searches, so its searchFull can score moves one by one
function xqPrepare(search) {
  search.hashTable = [];
  for (let i = 0; i <= search.hashMask; i++) search.hashTable.push({ depth: 0, flag: 0, vl: 0, mv: 0, zobristLock: 0 });
  search.killerTable = [];
  for (let i = 0; i < LIMIT_DEPTH; i++) search.killerTable.push([0, 0]);
  search.historyTable = [];
  for (let i = 0; i < 4096; i++) search.historyTable.push(0);
  search.mvResult = 0;
  search.allNodes = 0;
  search.pos.distance = 0;
}

/** Every legal move with its score for the side to move, searched depth plies deep (and on through captures). */
function xqScore(pos, depth) {
  const search = new Search(pos, 14), out = [];
  xqPrepare(search);
  for (const mv of xqLegal(pos)) {
    pos.makeMove(mv);
    const vl = -search.searchFull(-MATE_VALUE, MATE_VALUE, pos.inCheck() ? depth : depth - 1, true);
    pos.undoMakeMove();
    out.push({ mv, vl });
  }
  return out.sort((a, b) => b.vl - a.vl);
}

/** The move the engine plays at a level, in its own numbering; 0 when there is none. rnd is Math.random. */
function xqChoose(pos, level, rnd) {
  const L = XQ_LEVELS[level];
  if (!L) throw new Error("no level " + level);
  if (L.book) {
    xqLoadBook();
    const mv = pos.bookMove();
    if (mv > 0 && pos.makeMove(mv)) {  // as searchMain does: a book move that repeats a position isn't played
      const repeats = pos.repStatus(3) !== 0;
      pos.undoMakeMove();
      if (!repeats) return mv;
    }
  }
  if (L.ms) return new Search(pos, 16).searchMain(L.depth, L.ms);
  let scored = xqScore(pos, L.depth);
  if (!scored.length) return 0;
  if (rnd() < L.slip) return scored[Math.floor(rnd() * scored.length)].mv;
  if (L.guard) {  // outside its slips, never a move that walks into checkmate on the very next move
    const safe = new Set(xqScore(pos, 2).filter(s => s.vl > -WIN_VALUE).map(s => s.mv));
    if (safe.size) scored = scored.filter(s => safe.has(s.mv));
  }
  // among the rest, a move a little worse than the best is chosen less often, a much worse one hardly ever
  const best = scored[0].vl, w = scored.map(s => Math.exp((s.vl - best) / L.spread));
  let r = rnd() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < scored.length; i++) if ((r -= w[i]) <= 0) return scored[i].mv;
  return scored[0].mv;
}

// a piece's worth where it stands, in the engine's own table (black's squares read upside down, as addPiece does)
const xqWorth = (pc, sq) => (pc < 16 ? PIECE_VALUE[pc - 8][sq] : PIECE_VALUE[pc - 16][SQUARE_FLIP(sq)]);

/**
 * What the move just played (the last of the moves) cost, when one capture explains it: the other side's best answer
 * takes a piece, and that piece's worth (less the taker's, when the piece can be taken back) is within a half and one
 * and a half times the loss. {kind: "hanging" | "trade", reply} or null; anything else (a fork, a threat further on, a
 * small capture beside a large loss) is left unexplained.
 */
function xqCost(moves, loss) {
  const pos = xqReplay(moves), replies = xqScore(pos, XQ_REVIEW_DEPTH);
  if (!replies.length) return null;
  const r = replies[0].mv, sq = DST(r), taken = pos.squares[sq], taker = pos.squares[SRC(r)];
  if (!taken) return null;
  pos.makeMove(r);
  const back = xqLegal(pos).some(mv => DST(mv) === sq);
  pos.undoMakeMove();
  const net = xqWorth(taken, sq) - (back ? xqWorth(taker, sq) : 0);
  if (net < 0.5 * loss || net > 1.5 * loss) return null;
  return { kind: back ? "trade" : "hanging", reply: xqIccs(r) };
}

/** How much the last of the moves gave away, against the best move in its place, and what it cost. */
function xqReview(moves) {
  if (!moves.length) return null;
  const pos = xqReplay(moves.slice(0, -1)), played = xqMove(moves[moves.length - 1]);
  const scored = xqScore(pos, XQ_REVIEW_DEPTH), mine = scored.find(s => s.mv === played);
  if (!mine) return null;
  const loss = scored[0].vl - mine.vl;
  return { loss, best: xqIccs(scored[0].mv), score: mine.vl, bestScore: scored[0].vl, cost: loss > 0 ? xqCost(moves, loss) : null };
}

/** The position after the moves with `side` to move (the side the moves leave to move, or the other one). */
function xqAs(moves, side) {
  const pos = xqReplay(moves), sd = side === "black" ? 1 : 0;
  if (pos.sdPlayer === sd) return pos;
  const turned = new Position();
  turned.fromFen(pos.toFen().replace(/ [wb]$/, sd ? " b" : " w"));
  turned.distance = 0;
  return turned;
}

/**
 * How much `side` gains by taking with `move`, by the engine: the capture searched `depth` plies deep (and on through the
 * captures after it), less the position as it stands, in the engine's units (a horse is about 90, a chariot 200).
 */
function xqGain(moves, c, depth) {
  const pos = xqAs(moves, c.side), mv = xqMove(c.move);
  if (!mv || !pos.legalMove(mv)) return -Infinity;
  const now = pos.evaluate(), search = new Search(pos, 14);
  xqPrepare(search);
  if (!pos.makeMove(mv)) return -Infinity;
  const vl = -search.searchFull(-MATE_VALUE, MATE_VALUE, depth - 1, true);
  pos.undoMakeMove();
  return vl - now;
}

/**
 * Whether the engine agrees with each of the advisor's material claims: that `side`, taking with `move`, comes out
 * about `net` points ahead (advise.js counts a chariot 9, a horse 4). It must gain at least `per` engine units a claimed
 * point (the engine counts some 20 a point, so about the whole claim) at every depth in `depths`, so a claim the search
 * changes its mind about between one depth and the next is dropped. A capture that walks into a mate, or that has a
 * better answer than the advisor's count sees, isn't confirmed, and the page says nothing. Measured on random and
 * self-play games (tests/advise-engine.test.mjs, and 48 more games from three other seeds): of the claims this
 * confirms, 1 in 309 from the other seeds gained under half its points in a search at depth 6, and none in the test's
 * own games. At 15 units a point it said more, but 6 in 525 failed that check.
 */
const XQ_CONFIRM = { depths: [3, 4, 5], per: 20 };
function xqConfirm(moves, claims, depths = XQ_CONFIRM.depths, per = XQ_CONFIRM.per) {
  return claims.map(c => depths.every(d => xqGain(moves, c, d) >= c.net * per));
}

/** The hint's move and the next plies the engine expects, each the engine's own choice at XQ_LINE_DEPTH. */
function xqLine(moves, first, plies) {
  const pos = xqReplay(moves), line = [first];
  let mv = xqMove(first);
  if (!mv || !pos.legalMove(mv) || !pos.makeMove(mv)) throw new Error("illegal move " + first);
  for (let i = 1; i < plies; i++) {
    pos.distance = 0;
    mv = new Search(pos, 16).searchMain(XQ_LINE_DEPTH, 2500);
    if (!(mv > 0) || !pos.legalMove(mv) || !pos.makeMove(mv)) break;
    line.push(xqIccs(mv));
  }
  return line;
}

function xqAnswer(ask, rnd = Math.random) {
  try {
    if (ask.type === "confirm") return { id: ask.id, confirmed: xqConfirm(ask.moves, ask.claims) };
    if (ask.type === "line") return { id: ask.id, line: xqLine(ask.moves, ask.first, ask.plies || 4) };
    const review = ask.review ? xqReview(ask.moves) : null;
    const pos = xqReplay(ask.moves);
    const mv = xqChoose(pos, ask.level, rnd);
    return { id: ask.id, move: mv > 0 ? xqIccs(mv) : null, review };
  } catch (e) {
    return { id: ask.id, error: String(e && e.message || e) };
  }
}

// {warm: true}, sent as a game starts, loads the opening book now rather than on the first question that needs it
self.onmessage = e => (e.data && e.data.warm ? xqLoadBook() : postMessage(xqAnswer(e.data)));
