import React, { useRef, useEffect } from "react";
import { createGame, move, rotate, gravity } from "./Tetrisengine.js";
import { choosePlacement } from "./Tetrisai.js";
import { drawBoard, getAccentColor } from "./Tetrisdraw.js";
import "./cli-tetris.scss";

// Self-playing demo for the game-select screen, like Snake's AttractPreview.
// It uses the real engine and the real drawing code, driven by the autoplayer,
// so what you see here is exactly what the game looks like.
const SIZE = 10; // a 10x10 field fits the square preview panel
const CELL_PX = 14;
const DEMO_LEVEL = { id: 1, garbageRows: 0, riseEvery: 0 };

const TetrisPreview = () => {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    canvas.width = SIZE * CELL_PX;
    canvas.height = SIZE * CELL_PX;
    const accent = getAccentColor(canvas);

    const fresh = () => createGame({ level: DEMO_LEVEL, rows: SIZE, cols: SIZE });
    let s = fresh();
    let target = null;
    let plannedFor = -1; // which piece (by lock count) `target` was chosen for

    const render = () => drawBoard(ctx, s, { cell: CELL_PX, accent, ghost: false });

    const step = () => {
      if (s.over) {
        s = fresh(); // topped out — start the demo over
        target = null;
        plannedFor = -1;
        return;
      }
      if (!target || plannedFor !== s.pieces) {
        target = choosePlacement(s.grid, s.piece.type) || { rot: s.piece.rot, x: s.piece.x };
        plannedFor = s.pieces;
      }
      // Walk the piece toward its chosen spot while it falls, one action per tick.
      if (s.piece.rot !== target.rot) s = rotate(s, 1);
      else if (s.piece.x < target.x) s = move(s, 1);
      else if (s.piece.x > target.x) s = move(s, -1);
      s = gravity(s).state;
    };

    render();
    let raf;
    let last = 0;
    const loop = (ts) => {
      if (ts - last > 110) {
        last = ts;
        step();
        render();
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  return <canvas ref={canvasRef} className="cli-snake-preview-canvas" />;
};

export default TetrisPreview;