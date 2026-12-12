// Pure Tetris rules — no React, no canvas, no timers. Every function takes a
// state and returns a new one (or the SAME object when nothing changed, which
// lets callers skip redrawing). That keeps the rules easy to test on their own.

import { COLS, ROWS, PIECE_TYPES, SHAPES, LINE_SCORES, GARBAGE } from "./Tetrisconstants.js";

export const emptyGrid = (rows = ROWS, cols = COLS) =>
  Array.from({ length: rows }, () => Array(cols).fill(0));

/** The filled cells of a piece in a rotation, as [row, col] offsets. */
export const cellsOf = (type, rot) => {
  const out = [];
  SHAPES[type][((rot % 4) + 4) % 4].forEach((row, r) =>
    row.forEach((v, c) => {
      if (v) out.push([r, c]);
    })
  );
  return out;
};

/** True if the piece would be out of bounds or overlap a locked cell.
 *  Cells above the top edge (y < 0) are allowed — pieces spawn there. */
export const collides = (grid, type, rot, x, y) => {
  const rows = grid.length;
  const cols = grid[0].length;
  return cellsOf(type, rot).some(([r, c]) => {
    const gx = x + c;
    const gy = y + r;
    if (gx < 0 || gx >= cols || gy >= rows) return true;
    return gy >= 0 && grid[gy][gx] !== 0;
  });
};

// --- randomiser: a "7-bag" so every piece appears once per 7, no long droughts
const shuffled = (rng) => {
  const a = [...PIECE_TYPES];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

const takeFromBag = (bag, rng) => {
  const b = bag.length ? bag.slice() : shuffled(rng);
  return { type: b.shift(), bag: b };
};

const firstFilledRow = (type) => SHAPES[type][0].findIndex((row) => row.some(Boolean));

const spawn = (state, type) => {
  const piece = {
    type,
    rot: 0,
    x: Math.floor((state.cols - SHAPES[type][0].length) / 2),
    y: -firstFilledRow(type), // top edge of the piece sits on the top row
  };
  return { ...state, piece, over: collides(state.grid, type, 0, piece.x, piece.y) };
};

const advance = (state) => {
  const t = takeFromBag(state.bag, state.rng);
  // a fresh piece also earns back the one swap allowed per piece
  return spawn({ ...state, nextType: t.type, bag: t.bag, swapUsed: false }, state.nextType);
};

/** Push a junk row up from the bottom. `overflow` is true if that shoved
 *  something off the top of the board. */
export const pushGarbage = (grid, rng) => {
  const cols = grid[0].length;
  const overflow = grid[0].some((v) => v !== 0);
  const hole = Math.floor(rng() * cols);
  const row = Array.from({ length: cols }, (_, c) => (c === hole ? 0 : GARBAGE));
  return { grid: [...grid.slice(1), row], overflow };
};

export const clearRows = (grid) => {
  const cols = grid[0].length;
  const kept = grid.filter((row) => row.some((v) => v === 0));
  const count = grid.length - kept.length;
  const fill = Array.from({ length: count }, () => Array(cols).fill(0));
  return { grid: [...fill, ...kept], count };
};

/** Start a game. `rows`/`cols` default to the real board; the menu preview
 *  passes a smaller one. */
export function createGame({ level, rng = Math.random, rows = ROWS, cols = COLS } = {}) {
  let grid = emptyGrid(rows, cols);
  const junk = level ? level.garbageRows || 0 : 0;
  for (let i = 0; i < junk; i += 1) grid = pushGarbage(grid, rng).grid;

  const first = takeFromBag([], rng);
  const second = takeFromBag(first.bag, rng);
  return spawn(
    {
      grid, piece: null, nextType: second.type, bag: second.bag, rng,
      score: 0, lines: 0, pieces: 0, over: false, level: level || null, rows, cols, swapUsed: false,
    },
    first.type
  );
}

export const move = (state, dx) => {
  if (state.over) return state;
  const p = state.piece;
  if (collides(state.grid, p.type, p.rot, p.x + dx, p.y)) return state;
  return { ...state, piece: { ...p, x: p.x + dx } };
};

// Simple wall kicks: if a rotation doesn't fit, try nudging sideways.
const KICKS = [[0, 0], [-1, 0], [1, 0], [-2, 0], [2, 0]];

export const rotate = (state, dir = 1) => {
  if (state.over) return state;
  const p = state.piece;
  if (p.type === "O") return state;
  const rot = (p.rot + dir + 4) % 4;
  for (const [kx, ky] of KICKS) {
    if (!collides(state.grid, p.type, rot, p.x + kx, p.y + ky)) {
      return { ...state, piece: { ...p, rot, x: p.x + kx, y: p.y + ky } };
    }
  }
  return state;
};

/** Move down one row by the player's choice (+1 point). */
export const softDrop = (state) => {
  if (state.over) return state;
  const p = state.piece;
  if (collides(state.grid, p.type, p.rot, p.x, p.y + 1)) return state;
  return { ...state, piece: { ...p, y: p.y + 1 }, score: state.score + 1 };
};

/** Swap the falling piece with the NEXT piece: the next piece drops in at the
 *  top and the one you were holding becomes the new "next". Allowed once per
 *  piece (the allowance returns when it locks), so it is a choice between two
 *  pieces rather than a free reroll. Returns the SAME state when it can't
 *  swap: already used, both are the same shape, or the other piece wouldn't
 *  fit at the top. */
export const swapNext = (state) => {
  if (state.over || state.swapUsed) return state;
  const current = state.piece.type;
  if (current === state.nextType) return state;
  const swapped = spawn({ ...state, nextType: current }, state.nextType);
  if (swapped.over) return state;
  return { ...swapped, swapUsed: true };
};

/** The row the piece would land on — for the ghost outline. */
export const ghostY = (state) => {
  const p = state.piece;
  let y = p.y;
  while (!collides(state.grid, p.type, p.rot, p.x, y + 1)) y += 1;
  return y;
};

// Merge the piece into the board, clear lines, add rising junk if the level
// calls for it, then bring in the next piece. Returns what happened as
// `events` so the UI can play the right sound.
const lockPiece = (state) => {
  const p = state.piece;
  const events = [{ type: "lock" }];
  const grid = state.grid.map((r) => r.slice());
  let toppedOut = false;

  cellsOf(p.type, p.rot).forEach(([r, c]) => {
    const gy = p.y + r;
    if (gy < 0) {
      toppedOut = true; // locked while still partly above the board
      return;
    }
    grid[gy][p.x + c] = PIECE_TYPES.indexOf(p.type) + 1;
  });

  const { grid: cleared, count } = clearRows(grid);
  const mult = state.level ? state.level.id : 1;
  let next = {
    ...state,
    grid: cleared,
    pieces: state.pieces + 1,
    lines: state.lines + count,
    score: state.score + LINE_SCORES[count] * mult,
  };
  if (count) events.push({ type: "clear", lines: count });

  if (toppedOut) return { state: { ...next, over: true }, events: [...events, { type: "over" }] };

  const every = state.level ? state.level.riseEvery || 0 : 0;
  if (every > 0 && next.pieces % every === 0) {
    const g = pushGarbage(next.grid, next.rng);
    next = { ...next, grid: g.grid };
    events.push({ type: "rise" });
    if (g.overflow) return { state: { ...next, over: true }, events: [...events, { type: "over" }] };
  }

  next = advance(next);
  if (next.over) events.push({ type: "over" });
  return { state: next, events };
};

/** Drop straight down and lock (+2 points per row). */
export const hardDrop = (state) => {
  if (state.over) return { state, events: [] };
  const y = ghostY(state);
  const dy = y - state.piece.y;
  return lockPiece({ ...state, piece: { ...state.piece, y }, score: state.score + 2 * dy });
};

/** One tick of gravity: fall a row, or lock if it can't. */
export const gravity = (state) => {
  if (state.over) return { state, events: [] };
  const p = state.piece;
  if (!collides(state.grid, p.type, p.rot, p.x, p.y + 1)) {
    return { state: { ...state, piece: { ...p, y: p.y + 1 } }, events: [] };
  }
  return lockPiece(state);
};