// Canvas drawing for Tetris. Colours come from the same theme as Snake: the
// live --cli-accent for most pieces, plus Snake's three status colours (cyan,
// gold, red) so the two games read as one family. No shadows anywhere.

import { PIECE_TYPES, SHAPES } from "./Tetrisconstants.js";
import { cellsOf } from "./Tetrisengine.js";
import { ghostY } from "./Tetrisengine.js";

/** Reads the active theme's accent off a DOM node (the .cli-window theme
 *  class sets --cli-accent, and custom properties inherit down). */
export const getAccentColor = (node, fallback = "#34d399") => {
  if (!node || typeof getComputedStyle === "undefined") return fallback;
  const val = getComputedStyle(node).getPropertyValue("--cli-accent").trim();
  return val || fallback;
};

/** Lighten (percent > 0) or darken (percent < 0) a #rrggbb colour. Anything
 *  else (rgb(), named colours) is returned untouched. */
export const shade = (hex, percent) => {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const ch = (shift) => {
    const v = (n >> shift) & 255;
    const t = percent < 0 ? 0 : 255;
    const p = Math.abs(percent) / 100;
    return Math.round((t - v) * p + v);
  };
  return `#${[16, 8, 0].map((s) => ch(s).toString(16).padStart(2, "0")).join("")}`;
};

export const palette = (accent) => ({
  I: "#4fd9ff", // Snake's ghost cyan
  O: "#ffd23f", // Snake's bonus gold
  T: accent,
  S: shade(accent, 28),
  Z: "#ff6b6b", // Snake's apple red
  J: shade(accent, -28),
  L: shade(accent, 50),
  JUNK: "#3b4457", // same grey as Snake's obstacles
});

const colorForId = (id, pal) => (id === 8 ? pal.JUNK : pal[PIECE_TYPES[id - 1]]);

/** One block: flat colour with a light top/left edge and dark bottom/right. */
export const drawCell = (ctx, x, y, size, color) => {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, size, size);
  const e = Math.max(1, Math.round(size / 10));
  ctx.fillStyle = "rgba(255, 255, 255, 0.22)";
  ctx.fillRect(x, y, size, e);
  ctx.fillRect(x, y, e, size);
  ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
  ctx.fillRect(x, y + size - e, size, e);
  ctx.fillRect(x + size - e, y, e, size);
};

export const drawBoard = (ctx, state, { cell, accent, ghost = false, gridLines = true }) => {
  const pal = palette(accent);
  const w = state.cols * cell;
  const h = state.rows * cell;

  ctx.fillStyle = "#0a0d12";
  ctx.fillRect(0, 0, w, h);

  if (gridLines) {
    ctx.fillStyle = "rgba(255, 255, 255, 0.04)";
    for (let c = 1; c < state.cols; c += 1) ctx.fillRect(c * cell, 0, 1, h);
    for (let r = 1; r < state.rows; r += 1) ctx.fillRect(0, r * cell, w, 1);
  }

  for (let r = 0; r < state.rows; r += 1) {
    for (let c = 0; c < state.cols; c += 1) {
      const id = state.grid[r][c];
      if (id) drawCell(ctx, c * cell, r * cell, cell, colorForId(id, pal));
    }
  }

  if (!state.piece) return;
  const p = state.piece;

  if (ghost && !state.over) {
    const gy = ghostY(state);
    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 2;
    cellsOf(p.type, p.rot).forEach(([r, c]) => {
      const y = (gy + r) * cell;
      if (gy + r >= 0) ctx.strokeRect(( p.x + c) * cell + 1, y + 1, cell - 2, cell - 2);
    });
    ctx.globalAlpha = 1;
  }

  cellsOf(p.type, p.rot).forEach(([r, c]) => {
    if (p.y + r >= 0) drawCell(ctx, (p.x + c) * cell, (p.y + r) * cell, cell, pal[p.type]);
  });
};

/** The "next piece" box: the piece centred in a square canvas. */
export const drawNext = (ctx, type, boxPx, accent, dim = false) => {
  const pal = palette(accent);
  ctx.fillStyle = "#05070d";
  ctx.fillRect(0, 0, boxPx, boxPx);
  if (!type) return;

  const cells = cellsOf(type, 0);
  const rs = cells.map(([r]) => r);
  const cs = cells.map(([, c]) => c);
  const hCells = Math.max(...rs) - Math.min(...rs) + 1;
  const wCells = Math.max(...cs) - Math.min(...cs) + 1;
  const size = Math.floor(boxPx / 5);
  const ox = Math.round((boxPx - wCells * size) / 2) - Math.min(...cs) * size;
  const oy = Math.round((boxPx - hCells * size) / 2) - Math.min(...rs) * size;
  if (dim) ctx.globalAlpha = 0.3; // swap already used for this piece
  cells.forEach(([r, c]) => drawCell(ctx, ox + c * size, oy + r * size, size, pal[type]));
  ctx.globalAlpha = 1;
};

export { SHAPES };