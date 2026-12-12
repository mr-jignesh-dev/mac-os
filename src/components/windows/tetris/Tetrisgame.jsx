import React, { useState, useRef, useEffect, useLayoutEffect, forwardRef, useImperativeHandle } from "react";
import { COLS, ROWS, CELL, getTetrisBest, setTetrisBestIfHigher } from "./Tetrisconstants.js";
import { gravityMs } from "./Tetrislevels.js";
import { createGame, move, rotate, softDrop, hardDrop, gravity, swapNext } from "./Tetrisengine.js";
import { drawBoard, drawNext, getAccentColor } from "./Tetrisdraw.js";
import { createTetrisSounds } from "./Tetrissounds.js";
import { createGestureHandler } from "./Tetristouch.js";
import { chooseBoardHeight } from "./Tetrisfit.js";
import "./cli-tetris.scss";

// ---------------------------------------------------------------------------
// One playable Tetris level. The arcade shell mounts this when a Tetris level
// is picked; it counts 3-2-1, plays, and reports back through callbacks. The
// shell routes the keyboard in through the ref (setDirection / startGame /
// togglePause / pressKey); touch is handled here.
//
// Input is applied the instant it arrives and the canvas is redrawn right
// away — nothing waits for the next gravity tick — so the controls feel
// immediate.
// ---------------------------------------------------------------------------

const NEXT_PX = 64;

// The "how to play" panel has two versions: keys for a keyboard, gestures for a
// touch screen. CSS shows one or the other by screen size.
const KEY_HELP = [
  ["← →", "move"],
  ["↑", "change shape"],
  ["↓", "go down fast"],
  ["Space", "drop"],
  ["C", "swap next"],
  ["P", "pause"],
];
const TOUCH_HELP = [
  ["Slide", "move"],
  ["Tap", "change shape"],
  ["Slide ▼", "go down fast"],
  ["Flick ▼", "drop"],
  ["Flick ▲", "swap next"],
];

const TetrisGame = forwardRef(
  ({ level, soundOn, onToggleSound, onBack, onGameStart, onGameOver }, ref) => {
    const canvasRef = useRef(null);
    const nextRef = useRef(null);
    const boardRef = useRef(null);
    const rootRef = useRef(null);
    const playRef = useRef(null);
    const sideRef = useRef(null);
    const helpRef = useRef(null);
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
    const [swapUsed, setSwapUsed] = useState(false);
    const [best, setBest] = useState(() => getTetrisBest(level.id));

    // ----- fit the board to the room that is really left in the window -----
    useLayoutEffect(() => {
      const root = rootRef.current;
      const body = root && root.closest(".cli-body");
      if (!body) return undefined;

      const fit = () => {
        const play = playRef.current;
        const board = boardRef.current;
        const side = sideRef.current;
        const help = helpRef.current;
        if (!play || !board || !side || !help) return;

        root.removeAttribute("data-compact"); // measure the help at its natural size
        const cs = getComputedStyle(body);
        const rootR = root.getBoundingClientRect();
        const last = body.lastElementChild;
        const lastR = last.getBoundingClientRect();
        const lastMB = parseFloat(getComputedStyle(last).marginBottom) || 0;

        // The terminal keeps its newest line at the bottom, so what must fit on
        // screen is: this game, plus everything after it (the prompt line).
        const below = lastR.bottom + lastMB - rootR.bottom;
        const extra = rootR.height - play.getBoundingClientRect().height; // toolbar + level line
        const room = body.clientHeight - (parseFloat(cs.paddingTop) || 0) - (parseFloat(cs.paddingBottom) || 0);
        // The play area has its own bottom padding; that is not room for the board.
        const pcs = getComputedStyle(play);
        const playPad = (parseFloat(pcs.paddingTop) || 0) + (parseFloat(pcs.paddingBottom) || 0);
        const avail = room - extra - below - playPad - 4; // a little slack for sub-pixel rounding

        const boardR = board.getBoundingClientRect();
        const helpR = help.getBoundingClientRect();
        const { boardH, compact } = chooseBoardHeight({
          avail,
          helpBeside: helpR.left >= boardR.right - 1,
          sideH: side.getBoundingClientRect().height,
          helpH: helpR.height,
        });
        root.style.setProperty("--tetris-fit-h", `${boardH}px`);
        if (compact) root.setAttribute("data-compact", "");
        body.scrollTop = body.scrollHeight; // keep the game and the prompt in view
      };

      fit();
      // Re-fit whenever anything that feeds the measurement changes size: the
      // window itself, or the side panels / help (which grow when the pixel font
      // finishes loading and its text re-wraps).
      const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(fit) : null;
      if (ro) {
        ro.observe(body);
        if (sideRef.current) ro.observe(sideRef.current);
        if (helpRef.current) ro.observe(helpRef.current);
      }
      window.addEventListener("resize", fit);
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
      return () => {
        if (ro) ro.disconnect();
        window.removeEventListener("resize", fit);
      };
    }, []);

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
      if (nc) drawNext(nc.getContext("2d"), s.nextType, NEXT_PX, getAccentColor(nc), s.swapUsed);
    };

    const commit = (s) => {
      stateRef.current = s;
      render();
      setScore(s.score); // setState bails out when the value is unchanged
      setLines(s.lines);
      setSwapUsed(s.swapUsed);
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
    // Swap the falling piece with the NEXT one. It only sounds when it really
    // happened (not already used, not blocked), so a refused swap is silent.
    const doSwap = () => {
      if (phaseRef.current !== "playing") return;
      const s = stateRef.current;
      const n = swapNext(s);
      if (n === s) return;
      commit(n);
      sfx.swap();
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
      setSwapUsed(false);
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
      // Any other plain key the shell offers us. Returns true if we used it.
      pressKey: (key) => {
        if (key.toLowerCase() === "c") {
          doSwap();
          return true;
        }
        return false;
      },
    }));

    // ----- touch ------------------------------------------------------------
    const actionsRef = useRef({});
    actionsRef.current = { doMove, doRotate, doSoftDrop, doHardDrop, doSwap };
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
        onSwap: () => actionsRef.current.doSwap(),
      });
    }
    const touchStart = (e) => {
      // Touches that begin on a button/panel (NEXT, help) are theirs, not gestures:
      // otherwise tapping NEXT would also count as "rotate".
      if (e.target.closest && e.target.closest("[data-no-gesture]")) return;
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
      <div ref={rootRef} className="cli-tetris">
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
          ref={playRef}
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
                  {"Arrows move / rotate\nSpace: hard drop\nC: swap next\nP: pause"}
                </div>
                <div className="cli-snake-touch-hint" style={{ whiteSpace: "pre-line" }}>
                  {"Slide to move\nTap to rotate\nFlick down to drop\nFlick up to swap"}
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

          <div ref={sideRef} className="cli-tetris-side">
            {/* NEXT doubles as the swap button: tap/click it (or press C) to
                swap it with the falling piece, once per piece. */}
            <button
              type="button"
              data-no-gesture
              className={`cli-tetris-panel cli-tetris-next ${swapUsed ? "is-used" : ""}`}
              onMouseDown={(e) => e.preventDefault()} // don't steal keyboard focus from the game
              onClick={doSwap}
              // On touch, swap on the touch itself rather than on the click the browser
              // derives from it: Chrome swallows that click when it follows a quick flick
              // (exactly when a player wants to swap). Cancelling the touch also cancels
              // that click, so the swap happens once — and a second attempt would be
              // refused anyway (one swap per piece).
              onTouchEnd={(e) => {
                if (e.cancelable) e.preventDefault();
                doSwap();
              }}
              title="Swap with the next piece (C)"
              aria-label="Swap the falling piece with the next piece"
            >
              <span className="cli-tetris-panel-label">NEXT</span>
              <canvas ref={nextRef} className="cli-tetris-next-canvas" width={NEXT_PX} height={NEXT_PX} />
              <span className="cli-tetris-swap-hint">
                <span className="cli-tetris-only-keys">{swapUsed ? "swapped" : "C: swap"}</span>
                <span className="cli-tetris-only-touch">{swapUsed ? "swapped" : "tap: swap"}</span>
              </span>
            </button>

            <div className="cli-tetris-panel cli-tetris-stat">
              <span className="cli-tetris-panel-label">LINES</span>
              <span className="cli-tetris-panel-value">{lines}</span>
            </div>
            <div className="cli-tetris-panel cli-tetris-stat">
              <span className="cli-tetris-panel-label">LEVEL</span>
              <span className="cli-tetris-panel-value">{level.id}</span>
            </div>
          </div>

          {/* A sibling of the side column (not inside it) so CSS can put it beside
              the board on most screens and underneath on very narrow ones. */}
          <div ref={helpRef} className="cli-tetris-panel cli-tetris-help" data-no-gesture>
            <span className="cli-tetris-panel-label">HOW TO PLAY</span>
            <ul className="cli-tetris-help-list cli-tetris-only-keys">
              {KEY_HELP.map(([k, what]) => (
                <li key={k}>
                  <kbd>{k}</kbd>
                  <span>{what}</span>
                </li>
              ))}
            </ul>
            <ul className="cli-tetris-help-list cli-tetris-only-touch">
              {TOUCH_HELP.map(([g, what]) => (
                <li key={g}>
                  <b>{g}</b>
                  <span>{what}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    );
  }
);

export default TetrisGame;