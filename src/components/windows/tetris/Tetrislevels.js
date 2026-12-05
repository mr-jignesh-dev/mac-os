// Tetris levels. Each one is harder than the one before it, along several
// axes at once, so the difficulty comes from more than just speed:
//   gravityMs    how long a piece waits before dropping one row (smaller = faster)
//   garbageRows  junk rows (each with one hole) already on the board at the start
//   ghost        whether the landing-spot outline is shown
//   riseEvery    a new junk row pushes up from below after this many pieces (0 = never)

export const TETRIS_LEVELS = [
  { id: 1, name: "WARM UP", desc: "SLOW · GHOST ON", gravityMs: 800, garbageRows: 0, ghost: true, riseEvery: 0 },
  { id: 2, name: "JUNK YARD", desc: "FASTER · 3 JUNK ROWS", gravityMs: 560, garbageRows: 3, ghost: true, riseEvery: 0 },
  { id: 3, name: "BLIND DROP", desc: "NO GHOST · 4 JUNK ROWS", gravityMs: 400, garbageRows: 4, ghost: false, riseEvery: 0 },
  { id: 4, name: "RISING TIDE", desc: "JUNK RISES EVERY 10", gravityMs: 300, garbageRows: 5, ghost: false, riseEvery: 10 },
  { id: 5, name: "TETRIS GOD", desc: "MAX SPEED · RISES EVERY 6", gravityMs: 180, garbageRows: 6, ghost: false, riseEvery: 6 },
];

export const MIN_GRAVITY_MS = 70;

// Within a level, play also speeds up as lines are cleared: 6% faster for
// every 10 lines, never faster than MIN_GRAVITY_MS.
export const gravityMs = (level, lines) =>
  Math.max(MIN_GRAVITY_MS, Math.round(level.gravityMs * Math.pow(0.94, Math.floor(lines / 10))));