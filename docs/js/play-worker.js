// SPDX-License-Identifier: GPL-2.0-or-later
// The computer opponent on the play page (play.html, js/play.js), in a Web Worker so its search never holds up the
// page. The engine is XQWLight (docs/vendor/xqwlight-6221733/: GPL-2.0-or-later, served exactly as published). This
// file calls the engine's own functions directly, in the same worker, so it is a work based on the engine and is
// licensed like it, GPL-2.0-or-later; the rest of the site's code stays MIT, and talks to this file only in messages:
//   ask    {id, moves: ["h2e2", …], level: "learning" | "casual" | "stronger" | "hint", review}
//   answer {id, move: "h7e7" | null, review: {loss, best, cost} | null}   or   {id, error}
//   warm   {warm: true}: load the opening book ahead of the first question (no answer)
//   confirm {id, type: "confirm", moves, claims: [{side, move, net}], depths?} -> {id, confirmed: [true | false]}: whether
//          the engine agrees each capture wins about what the advisor says it does (advise.js; see xqConfirm), at
//          depths 3, 4 and 5, or at `depths` when given (the review's claims ask for [3, 4, 5, 6])
//   line   {id, type: "line", moves, first, plies} -> {id, line: ["h2e2", …]}: the hint and the replies the engine
//          expects after it, each found by its own search
//   review {id, type: "review", moves, ply?, depth?} -> {id, review: {ply, move, best, legal, depth, score, bestScore,
//          end: {played, best}, line, bestLine, ms}}: how moves[ply] (the last move by default) compares with the
//          engine's own choice there, by a deterministic search `depth` plies deep (XQ_REVIEW, 5): both scores for the
//          side that played it, in the engine's units; end: null, or {win, mate} when a score is a forced end; line:
//          the replies the played move's score rests on (bestLine, the best move's); ms: the search's time. review.js
//          turns it into a verdict, and asks "confirm" for what it says about the move's purpose (see xqReviewMove)
// Moves are ICCS coordinates (files a–i from red's left, ranks 0–9 from red's side), as moves.js iccs() writes them.
// The game always starts from the opening and every move is played again, so the engine sees repetitions. review asks
// how much the last move gave away: the score of the best move there, less the score of the one played; and, when the
// other side's best answer is a capture that accounts for most of that, what it takes (cost).
// The page checks every move this returns against moves.js before playing it, and every cost before saying it.
"use strict";

const XQW = "../vendor/xqwlight-6221733/";
// a file of the engine by its full address: js/play.js starts this file inside a blob: worker (so the page's service
// worker serves it offline), whose own address is no base for XQW, and names this file's own address, XQ_HERE
const xqAt = f => (self.XQ_HERE ? new URL(f, self.XQ_HERE).href : f);
importScripts(xqAt(XQW + "position.js"), xqAt(XQW + "search.js"));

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
  hint: { book: true, steady: true, depth: 6, ms: 2500 },  // the hint: the same whatever level the game is at, and the
  // book's best-weighted move rather than a draw by weight, so asking again in the opening never names another move
};
const XQ_REVIEW_DEPTH = 2;  // enough to see a piece left hanging or a simple fork
const XQ_LINE_DEPTH = 5;     // each move of a hint's line

let xqBook = false;
function xqLoadBook() {
  if (!xqBook) { importScripts(xqAt(XQW + "book.js")); xqBook = true; }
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

/** The book's choice for a hint: the legal move it weights most (the first of equals), as Position.bookMove looks it up
 * but without its draw by weight, so the same position always gives the same hint. 0 when the book has nothing. */
function xqBookBest(pos) {
  if (typeof BOOK_DAT != "object" || !BOOK_DAT.length) return 0;
  let mirror = false, lock = pos.zobristLock >>> 1, i = binarySearch(BOOK_DAT, lock);
  if (i < 0) { mirror = true; lock = pos.mirror().zobristLock >>> 1; i = binarySearch(BOOK_DAT, lock); }
  if (i < 0) return 0;
  while (i > 0 && BOOK_DAT[i - 1][0] === lock) i--;
  let best = 0, weight = 0;
  for (; i < BOOK_DAT.length && BOOK_DAT[i][0] === lock; i++) {
    const mv = mirror ? MIRROR_MOVE(BOOK_DAT[i][1]) : BOOK_DAT[i][1];
    if (BOOK_DAT[i][2] > weight && pos.legalMove(mv)) { best = mv; weight = BOOK_DAT[i][2]; }
  }
  return best;
}

/** The move the engine plays at a level, in its own numbering; 0 when there is none. rnd is Math.random. */
function xqChoose(pos, level, rnd) {
  const L = XQ_LEVELS[level];
  if (!L) throw new Error("no level " + level);
  if (L.book) {
    xqLoadBook();
    const mv = L.steady ? xqBookBest(pos) : pos.bookMove();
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
// a confirm message's own depths (the review asks for 3 to 6), or the advisor's; never deeper than 8
const xqDepths = d => (Array.isArray(d) && d.length && d.every(n => Number.isInteger(n) && n >= 1 && n <= 8) ? d : XQ_CONFIRM.depths);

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

// --- the review: how each move compares with the engine's own choice --------------------------------------------------
// This only measures; review.js (MIT, on the page) turns the numbers into a verdict. The search is deterministic: a fixed
// depth, no clock, no book and none of searchRoot's random ±8, so the same moves always get the same numbers, and the
// best and the played move are scored by the same code path. XQ_REVIEW.depth was chosen by comparing each move's loss
// at that depth with its loss two plies deeper (tests/review-engine.test.mjs; the numbers are in review.js).
const XQ_REVIEW = { depth: 5, line: 4 };

/** One ply of iterative deepening at the root, as Search.searchRoot does it but without its random ±8. */
function xqRoot(search, depth) {
  const pos = search.pos, sort = new MoveSort(search.mvResult, pos, search.killerTable, search.historyTable);
  let best = -MATE_VALUE, bestMv = 0, mv;
  while ((mv = sort.next()) > 0) {
    if (!pos.makeMove(mv)) continue;
    const d = pos.inCheck() ? depth : depth - 1;
    let vl;
    if (best === -MATE_VALUE) vl = -search.searchFull(-MATE_VALUE, MATE_VALUE, d, true);
    else {
      vl = -search.searchFull(-best - 1, -best, d, false);
      if (vl > best) vl = -search.searchFull(-MATE_VALUE, -best, d, true);
    }
    pos.undoMakeMove();
    if (vl > best) { best = vl; bestMv = mv; }
  }
  search.mvResult = bestMv;
  if (bestMv) search.setBestMove(bestMv, depth);
  return best;
}

/** The engine's choice at `depth`, the same every time: {search, mv} (mv 0 when there is no legal move). */
function xqDeep(pos, depth) {
  const search = new Search(pos, 14);
  xqPrepare(search);
  for (let d = 1; d <= depth; d++) {
    const vl = xqRoot(search, d);
    if (vl > WIN_VALUE || vl < -WIN_VALUE) break;  // a mate either way: deeper adds nothing (as searchMain stops)
  }
  return { search, mv: search.mvResult };
}

/**
 * One move scored for the side to move, `depth` plies deep as the root scores each of its moves, with `search` (and its
 * hash) as the root search left it: {vl, line}. line: the replies the score rests on, read from that same search's
 * hash (each proved legal by the engine), up to `plies` long.
 */
function xqMoveScore(search, mv, depth, plies) {
  const pos = search.pos;
  pos.makeMove(mv);
  const vl = -search.searchFull(-MATE_VALUE, MATE_VALUE, pos.inCheck() ? depth : depth - 1, true);
  const line = [];
  for (let i = 0; i < plies; i++) {
    const h = search.getHashItem(), next = h.zobristLock === pos.zobristLock ? h.mv : 0;
    if (!(next > 0) || !pos.legalMove(next) || !pos.makeMove(next)) break;
    line.push(next);
  }
  for (let i = line.length; i >= 0; i--) pos.undoMakeMove();
  return { vl, line: line.map(xqIccs) };
}

/** How a score ends the game, when it does: null, or {win, mate} (mate: plies to checkmate; null for a banned repetition). */
function xqEnd(vl) {
  if (vl > -WIN_VALUE && vl < WIN_VALUE) return null;
  return { win: vl > 0, mate: Math.abs(vl) > BAN_VALUE ? MATE_VALUE - Math.abs(vl) : null };
}

/**
 * The review of moves[ply]: the engine's best move there and both scores, for the side that played it, `depth` plies
 * deep. {ply, move, best, legal, depth, score, bestScore, end: {played, best}, line, bestLine, ms}: scores in the
 * engine's units (a soldier 10 to 20, a horse about 90, a chariot 200); end: xqEnd of each; line: the other side's
 * reply to the played move and the moves after it that the score rests on (bestLine, the same after the best); legal:
 * how many legal moves there were; ms: how long the search took.
 */
function xqReviewMove(moves, ply = moves.length - 1, depth = XQ_REVIEW.depth) {
  const t0 = Date.now();
  if (!(ply >= 0 && ply < moves.length)) throw new Error("no move " + ply);
  const pos = xqReplay(moves.slice(0, ply)), played = xqMove(moves[ply]);
  if (!played || !pos.legalMove(played)) throw new Error("illegal move " + moves[ply]);
  const legal = xqLegal(pos).length, deep = xqDeep(pos, depth);
  const best = xqMoveScore(deep.search, deep.mv, depth, XQ_REVIEW.line);
  const mine = played === deep.mv ? best : xqMoveScore(deep.search, played, depth, XQ_REVIEW.line);
  return { ply, move: moves[ply], best: xqIccs(deep.mv), legal, depth, score: mine.vl, bestScore: best.vl,
    end: { played: xqEnd(mine.vl), best: xqEnd(best.vl) }, line: mine.line, bestLine: best.line, ms: Date.now() - t0 };
}

function xqAnswer(ask, rnd = Math.random) {
  try {
    if (ask.type === "confirm") return { id: ask.id, confirmed: xqConfirm(ask.moves, ask.claims, xqDepths(ask.depths)) };
    if (ask.type === "line") return { id: ask.id, line: xqLine(ask.moves, ask.first, ask.plies || 4) };
    if (ask.type === "review") {
      const depth = Number.isInteger(ask.depth) && ask.depth >= 1 && ask.depth <= 9 ? ask.depth : XQ_REVIEW.depth;
      return { id: ask.id, review: xqReviewMove(ask.moves, ask.ply ?? ask.moves.length - 1, depth) };
    }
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
