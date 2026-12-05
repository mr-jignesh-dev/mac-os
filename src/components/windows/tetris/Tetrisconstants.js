// Board size, piece shapes, scoring and best-score storage for Tetris.

export const COLS = 10;
export const ROWS = 20;
export const CELL = 24; // internal canvas px per cell (CSS scales it to fit)

export const PIECE_TYPES = ["I", "O", "T", "S", "Z", "J", "L"];

// Garbage (junk) cells use this id; piece cells use their index in
// PIECE_TYPES + 1, so 1..7 are pieces and 8 is junk.
export const GARBAGE = 8;

// Base orientation of each piece as a square matrix. The other three
// rotations are generated from it below, so there is one source of truth.
const BASE = {
  I: [[0, 0, 0, 0], [1, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]],
  O: [[1, 1], [1, 1]],
  T: [[0, 1, 0], [1, 1, 1], [0, 0, 0]],
  S: [[0, 1, 1], [1, 1, 0], [0, 0, 0]],
  Z: [[1, 1, 0], [0, 1, 1], [0, 0, 0]],
  J: [[1, 0, 0], [1, 1, 1], [0, 0, 0]],
  L: [[0, 0, 1], [1, 1, 1], [0, 0, 0]],
};

const rotateCW = (m) => m[0].map((_, c) => m.map((row) => row[c]).reverse());

export const SHAPES = Object.fromEntries(
  PIECE_TYPES.map((t) => {
    const rots = [BASE[t]];
    for (let i = 1; i < 4; i += 1) rots.push(rotateCW(rots[i - 1]));
    return [t, rots];
  })
);

// Points for clearing 0..4 lines with one piece. The level's id multiplies
// this, so the same clear is worth more on harder levels.
export const LINE_SCORES = [0, 100, 300, 500, 800];

// --- best score per level, kept in localStorage like Snake's ---------------
export const tetrisBestKey = (levelId) => `tetris-best-level-${levelId}`;

export const getTetrisBest = (levelId) => {
  try {
    return parseInt(localStorage.getItem(tetrisBestKey(levelId)) || "0", 10) || 0;
  } catch {
    return 0;
  }
};

export const setTetrisBestIfHigher = (levelId, score) => {
  try {
    if (score > getTetrisBest(levelId)) localStorage.setItem(tetrisBestKey(levelId), String(score));
  } catch {
    /* private mode / storage disabled — ignore */
  }
};