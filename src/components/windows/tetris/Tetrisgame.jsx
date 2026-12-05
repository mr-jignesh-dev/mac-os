import React, { useState, useRef, useEffect, forwardRef, useImperativeHandle } from "react";
import { COLS, ROWS, CELL, getTetrisBest, setTetrisBestIfHigher } from "./Tetrisconstants.js";
import { gravityMs } from "./Tetrislevels.js";
import { createGame, move, rotate, softDrop, hardDrop, gravity } from "./Tetrisengine.js";
import { drawBoard, drawNext, getAccentColor } from "./Tetrisdraw.js";
import { createTetrisSounds } from "./Tetrissounds.js";
import { createGestureHandler } from "./Tetristouch.js";
import "./cli-tetris.scss";

// ---------------------------------------------------------------------------
// One playable Tetris level. The arcade shell mounts this when a Tetris level
// is picked; it counts 3-2-1, plays, and reports back through callbacks. The
// shell routes the keyboard in through the ref (setDirection / startGame /
// togglePause); touch is handled here.
//
// Input is applied the instant it arrives and the canvas is redrawn right
// away — nothing waits for the next gravity tick — so the controls feel
// immediate.
// ---------------------------------------------------------------------------

const NEXT_PX = 64;

const TetrisGame = forwardRef(
  ({ level, soundOn, onToggleSound, onBack, onGameStart, onGameOver }, ref) => {
    const canvasRef = useRef(null);
    const nextRef = useRef(null);
    const boardRef = useRef(null);
    const stateRef = useRef(null); // the engine state; a ref so input never waits for a re-render
    const countdownTimers = useRef([]);
    const gravityTimer = useRef(null);

    const soundOnRef = useRef(soundOn);
    soundOnRef.current = soundOn;
    const soundsRef = useRef(null);
    if (!soundsRef.current) soundsRef.current = createTetrisSounds(soundOnRef);
    const { sfx, deathFeedback } = soundsRef.current;

    const [phase, setPhase] = useState("ready"); // ready | countdown | playing | paused | over
    const phaseRef = useRef(phase);
    phaseRef.current = phase;
    const [countdown, setCountdown] = useState(null);
    const [score, setScore] = useState(0);
    const [lines, setLines] = useState(0);
    const [best, setBest] = useState(() => getTetrisBest(level.id));

    // ----- drawing --------------------------------------------------------
    const render = () => {
      const s = stateRef.current;
      if (!s) return;
      const canvas = canvasRef.current;
      if (canvas) {
        drawBoard(canvas.getContext("2d"), s, {
          cell: CELL,
          accent: getAccentColor(canvas),
          ghost: level.ghost,
        });
      }
      const nc = nextRef.current;
      if (nc) drawNext(nc.getContext("2d"), s.nextType, NEXT_PX, getAccentColor(nc));
    };

    const commit = (s) => {
      stateRef.current = s;
      render();
      setScore(s.score); // setState bails out when the value is unchanged
      setLines(s.lines);
    };

    // ----- ending ---------------------------------------------------------
    const finishGame = (s) => {
      clearTimeout(gravityTimer.current);
      setPhase("over");
      sfx.gameOver();
      deathFeedback();
      setTetrisBestIfHigher(level.id, s.score);
      setBest(getTetrisBest(level.id));
      onGameOver && onGameOver(s.score);
    };

    const applyEvents = (events, s) => {
      events.forEach((ev) => {
        if (ev.type === "lock") sfx.lock();
        else if (ev.type === "clear") sfx.clear(ev.lines);
        else if (ev.type === "rise") sfx.rise();
      });
      if (events.some((e) => e.type === "over")) finishGame(s);
    };

    // ----- gravity --------------------------------------------------------
    const scheduleGravity = () => {
      clearTimeout(gravityTimer.current);
      gravityTimer.current = setTimeout(gravityTick, gravityMs(level, stateRef.current.lines));
    };

    function gravityTick() {
      if (phaseRef.current !== "playing") return;
      const { state, events } = gravity(stateRef.current);
      commit(state);
      applyEvents(events, state);
      if (!state.over) scheduleGravity();
    }

    useEffect(() => {
      if (phase !== "playing") return undefined;
      scheduleGravity();
      return () => clearTimeout(gravityTimer.current);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [phase]);

    // ----- player actions (only while actually playing) -------------------
    const act = (fn) => {
      if (phaseRef.current !== "playing") return;
      const s = stateRef.current;
      const n = fn(s);
      if (n !== s) commit(n);
    };
    const doMove = (dx) => act((s) => move(s, dx));
    const doRotate = () => act((s) => rotate(s, 1));
    const doSoftDrop = () => act((s) => softDrop(s));
    const doHardDrop = () => {
      if (phaseRef.current !== "playing") return;
      const { state, events } = hardDrop(stateRef.current);
      commit(state);
      sfx.hardDrop();
      applyEvents(events.filter((e) => e.type !== "lock"), state); // the drop already made its own thud
      if (!state.over) scheduleGravity(); // the next piece gets a full gravity interval
    };

    // ----- countdown (3-2-1), shared by start and resume -------------------
    const clearCountdown = () => {
      countdownTimers.current.forEach(clearTimeout);
      countdownTimers.current = [];
    };

    const runCountdownThen = (afterFn, openingSound) => {
      clearCountdown();
      setPhase("countdown");
      setCountdown(3);
      if (openingSound) openingSound();
      [2, 1].forEach((n, i) => {
        countdownTimers.current.push(
          setTimeout(() => {
            setCountdown(n);
            sfx.tick();
          }, (i + 1) * 700)
        );
      });
      countdownTimers.current.push(
        setTimeout(() => {
          setCountdown(null);
          sfx.go();
          afterFn();
        }, 3 * 700)
      );
    };

    const beginGame = () => {
      clearTimeout(gravityTimer.current);
      stateRef.current = createGame({ level });
      setScore(0);
      setLines(0);
      render();
      runCountdownThen(() => {
        setPhase("playing");
        onGameStart && onGameStart();
      }, sfx.start);
    };

    const pauseGame = () => {
      clearCountdown(); // pausing mid-count must cancel the pending "go"
      clearTimeout(gravityTimer.current);
      setCountdown(null);
      setPhase("paused");
      sfx.pause();
    };

    const resumeGame = () => runCountdownThen(() => setPhase("playing"), sfx.resume);

    const togglePause = () => {
      const p = phaseRef.current;
      if (p === "playing" || p === "countdown") pauseGame();
      else if (p === "paused") resumeGame();
    };

    const handleStartPause = () => {
      const p = phaseRef.current;
      if (p === "playing" || p === "countdown" || p === "paused") togglePause();
      else beginGame();
    };

    // Start on mount; release timers and the audio device on unmount.
    useEffect(() => {
      beginGame();
      return () => {
        clearCountdown();
        clearTimeout(gravityTimer.current);
        soundsRef.current.dispose();
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // ----- keyboard, routed in by the arcade shell -------------------------
    useImperativeHandle(ref, () => ({
      setDirection: (key) => {
        if (key === "ArrowLeft") doMove(-1);
        else if (key === "ArrowRight") doMove(1);
        else if (key === "ArrowDown") doSoftDrop();
        else if (key === "ArrowUp") doRotate();
      },
      // While playing, Space hard-drops. After game over only Enter or R
      // restart: Space is deliberately ignored there, because players mash it
      // to drop pieces and would otherwise skip the Game Over card (and their
      // score) the instant they top out.
      startGame: (key) => {
        const p = phaseRef.current;
        if (p === "over") {
          if (key !== " ") beginGame();
        } else if (p === "ready") beginGame();
        else if (p === "playing" && key === " ") doHardDrop();
      },
      togglePause,
    }));

    // ----- touch ------------------------------------------------------------
    const actionsRef = useRef({});
    actionsRef.current = { doMove, doRotate, doSoftDrop, doHardDrop };
    const gesturesRef = useRef(null);
    if (!gesturesRef.current) {
      gesturesRef.current = createGestureHandler({
        // one finger-step per displayed column, so a drag follows the finger
        getStepPx: () => (boardRef.current ? boardRef.current.getBoundingClientRect().width / COLS : 24),
        isActive: () => phaseRef.current === "playing",
        onMove: (d) => actionsRef.current.doMove(d),
        onSoftDrop: () => actionsRef.current.doSoftDrop(),
        onRotate: () => actionsRef.current.doRotate(),
        onHardDrop: () => actionsRef.current.doHardDrop(),
      });
    }
    const touchStart = (e) => {
      const t = e.touches[0];
      if (t) gesturesRef.current.start(t.clientX, t.clientY);
    };
    const touchMove = (e) => {
      const t = e.touches[0];
      if (t) gesturesRef.current.move(t.clientX, t.clientY);
    };
    const touchEnd = (e) => {
      const t = e.changedTouches[0];
      if (t) gesturesRef.current.end(t.clientX, t.clientY);
    };

    const counting = phase === "playing" || phase === "countdown";

    return (
      <div className="cli-tetris">
        <div className="cli-snake-toolbar">
          <button type="button" className="cli-snake-icon-btn" onClick={onBack} title="Back to levels" aria-label="Back to levels">
            ‹
          </button>
          <span className="cli-snake-score">{score}</span>
          <span className="cli-snake-best-badge">
            BEST <b>{best}</b>
          </span>
          <div className="cli-snake-toolbar-actions">
            <button
              type="button"
              className={`cli-snake-icon-btn ${!soundOn ? "is-muted" : ""}`}
              onClick={onToggleSound}
              title={soundOn ? "Mute sound & vibration" : "Unmute sound & vibration"}
            >
              {soundOn ? "🔊" : "🔇"}
            </button>
            <button type="button" className="cli-snake-icon-btn" onClick={handleStartPause} aria-label={counting ? "Pause" : "Play"}>
              {counting ? "⏸" : "▶"}
            </button>
          </div>
        </div>

        <div className="cli-tetris-legend">
          <span>{level.name}</span>
          <span>{level.desc}</span>
        </div>

        {/* The play surface: touch gestures are read here, not on the toolbar,
            so tapping a toolbar button is never mistaken for "rotate". */}
        <div
          className="cli-tetris-play"
          onTouchStart={touchStart}
          onTouchMove={touchMove}
          onTouchEnd={touchEnd}
          onTouchCancel={() => gesturesRef.current.cancel()}
        >
          <div ref={boardRef} className="cli-snake-board cli-tetris-board">
            <canvas ref={canvasRef} className="cli-tetris-canvas" width={COLS * CELL} height={ROWS * CELL} />

            {phase === "countdown" && (
              <div className="cli-snake-overlay">
                <div className="cli-snake-countdown">{countdown}</div>
                <div className="cli-snake-overlay-text cli-snake-kbd-hint" style={{ whiteSpace: "pre-line", lineHeight: 1.5 }}>
                  {"Arrows move / rotate\nSpace: hard drop\nP: pause"}
                </div>
                <div className="cli-snake-touch-hint" style={{ whiteSpace: "pre-line" }}>
                  {"Drag to move\nTap to rotate\nFlick down to drop"}
                </div>
              </div>
            )}

            {phase === "paused" && (
              <div className="cli-snake-overlay">
                <div className="cli-snake-modal">
                  <div className="cli-snake-overlay-title">PAUSED</div>
                  <button type="button" className="cli-snake-btn" onClick={resumeGame}>
                    Resume
                  </button>
                </div>
              </div>
            )}

            {phase === "over" && (
              <div className="cli-snake-overlay">
                <div className="cli-snake-modal">
                  <div className="cli-snake-overlay-title">GAME OVER</div>
                  <div className="cli-snake-overlay-text" style={{ whiteSpace: "pre-line", lineHeight: 1.6, margin: "8px 0" }}>
                    {level.name}
                    {"\n"}Score: {score}
                    {"\n"}Best: <span className="cli-snake-best-inline">{best}</span>
                    <span className="cli-snake-kbd-hint">{"\n(Press R or Enter)"}</span>
                  </div>
                  <div className="cli-tetris-modal-actions">
                    <button type="button" className="cli-snake-btn" onClick={beginGame}>
                      Play Again
                    </button>
                    <button type="button" className="cli-snake-btn cli-snake-btn-secondary" onClick={onBack}>
                      Levels
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="cli-tetris-side">
            <div className="cli-tetris-panel">
              <span className="cli-tetris-panel-label">NEXT</span>
              <canvas ref={nextRef} className="cli-tetris-next-canvas" width={NEXT_PX} height={NEXT_PX} />
            </div>
            <div className="cli-tetris-panel">
              <span className="cli-tetris-panel-label">LINES</span>
              <span className="cli-tetris-panel-value">{lines}</span>
            </div>
            <div className="cli-tetris-panel">
              <span className="cli-tetris-panel-label">LEVEL</span>
              <span className="cli-tetris-panel-value">{level.id}</span>
            </div>
          </div>
        </div>
      </div>
    );
  }
);

export default TetrisGame;