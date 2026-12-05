// A small Tetris autoplayer. It powers the self-playing demo on the game
// select screen: for each new piece it tries every rotation and column, scores
// the resulting board, and picks the best — the classic four-factor heuristic
// (low stack, few holes, flat surface, lines cleared).

import { collides, cellsOf, clearRows } from "./Tetrisengine.js";

const W_HEIGHT = -0.510066;
const W_LINES = 0.760666;
const W_HOLES = -0.35663;
const W_BUMP = -0.184483;

const columnHeights = (grid) => {
  const rows = grid.length;
  const cols = grid[0].length;
  return Array.from({ length: cols }, (_, c) => {
    for (let r = 0; r < rows; r += 1) if (grid[r][c] !== 0) return rows - r;
    return 0;
  });
};

const countHoles = (grid) => {
  const rows = grid.length;
  const cols = grid[0].length;
  let holes = 0;
  for (let c = 0; c < cols; c += 1) {
    let seen = false;
    for (let r = 0; r < rows; r += 1) {
      if (grid[r][c] !== 0) seen = true;
      else if (seen) holes += 1;
    }
  }
  return holes;
};

const evaluate = (grid, linesCleared) => {
  const heights = columnHeights(grid);
  const aggregate = heights.reduce((a, b) => a + b, 0);
  let bumpiness = 0;
  for (let i = 0; i < heights.length - 1; i += 1) bumpiness += Math.abs(heights[i] - heights[i + 1]);
  return W_HEIGHT * aggregate + W_LINES * linesCleared + W_HOLES * countHoles(grid) + W_BUMP * bumpiness;
};

/** Best { rot, x } for `type` on `grid`, or null if nothing fits. `x` is the
 *  column of the piece's matrix box (same meaning as piece.x in the engine). */
export const choosePlacement = (grid, type) => {
  const cols = grid[0].length;
  let best = null;

  for (let rot = 0; rot < 4; rot += 1) {
    for (let x = -3; x < cols; x += 1) {
      const startY = -4;
      if (collides(grid, type, rot, x, startY)) continue; // off the side
      let y = startY;
      while (!collides(grid, type, rot, x, y + 1)) y += 1;

      const cells = cellsOf(type, rot);
      if (cells.some(([r]) => y + r < 0)) continue; // would lock above the board

      const trial = grid.map((row) => row.slice());
      cells.forEach(([r, c]) => {
        trial[y + r][x + c] = 1;
      });
      const { grid: after, count } = clearRows(trial);
      const score = evaluate(after, count);
      if (!best || score > best.score) best = { rot, x, score };
    }
  }
  return best ? { rot: best.rot, x: best.x } : null;
};