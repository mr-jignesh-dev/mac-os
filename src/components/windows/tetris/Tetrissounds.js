// Tetris sound effects, synthesized with Web Audio (no audio files). Like
// Snake, moving and rotating are silent; the sounds mark events: a piece
// landing, line clears (longer for bigger clears), junk rising, pause/resume,
// the countdown, and game over (which also vibrates a phone / rumbles a PC).
//
// `isOnRef` is a React ref holding the mute state, read at play time so a mute
// toggled mid-game takes effect immediately. Call dispose() on unmount to
// release the audio device.

export function createTetrisSounds(isOnRef) {
  let ctx = null;

  const getCtx = () => {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC();
    }
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  };

  // One oscillator note. `at` delays it (seconds) so notes can be scheduled
  // together as a jingle; `to` glides the pitch from freq to that value.
  const tone = ({ freq, to, at = 0, dur = 0.08, type = "square", vol = 0.09 }) => {
    if (!isOnRef.current) return;
    try {
      const c = getCtx();
      const t0 = c.currentTime + at;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      if (to) osc.frequency.exponentialRampToValueAtTime(to, t0 + dur);
      gain.gain.setValueAtTime(vol, t0);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(gain).connect(c.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    } catch {
      /* Web Audio unavailable — the game still works without sound */
    }
  };

  const arpeggio = (notes, step, opts = {}) =>
    notes.forEach((freq, i) => tone({ freq, at: i * step, dur: step * 1.5, ...opts }));

  const CLEAR_NOTES = {
    1: [523, 659],
    2: [523, 659, 784],
    3: [523, 659, 784, 988],
    4: [523, 659, 784, 1047, 1319], // a "Tetris": five-note fanfare
  };

  const sfx = {
    start: () => tone({ freq: 300, to: 900, dur: 0.16 }),
    tick: () => tone({ freq: 480, dur: 0.08, type: "triangle" }),
    go: () => {
      tone({ freq: 880, dur: 0.07 });
      tone({ freq: 1175, at: 0.07, dur: 0.14 });
    },
    pause: () => {
      tone({ freq: 660, dur: 0.07 });
      tone({ freq: 440, at: 0.07, dur: 0.12 });
    },
    resume: () => {
      tone({ freq: 440, dur: 0.07 });
      tone({ freq: 660, at: 0.07, dur: 0.12 });
    },
    // swap: a quick up-and-back "whoosh" — nothing else sounds like it
    swap: () => {
      tone({ freq: 520, to: 820, dur: 0.06, type: "triangle", vol: 0.1 });
      tone({ freq: 820, to: 520, at: 0.06, dur: 0.06, type: "triangle", vol: 0.1 });
    },
    lock: () => tone({ freq: 160, to: 90, dur: 0.07, vol: 0.1 }),
    hardDrop: () => {
      tone({ freq: 700, to: 120, dur: 0.12, type: "sawtooth", vol: 0.08 });
      tone({ freq: 90, at: 0.1, dur: 0.08, vol: 0.12 });
    },
    clear: (lines) => arpeggio(CLEAR_NOTES[lines] || CLEAR_NOTES[1], 0.07, { vol: 0.1 }),
    rise: () => tone({ freq: 140, to: 220, dur: 0.14, type: "sawtooth", vol: 0.07 }),
    gameOver: () => tone({ freq: 420, to: 110, dur: 0.35, type: "sawtooth" }),
  };

  // Deep sawtooth through a lowpass, with an LFO opening and closing the
  // volume ~24x a second — the tremolo is what makes it feel like a shake.
  const rumble = () => {
    if (!isOnRef.current) return;
    try {
      const c = getCtx();
      const t0 = c.currentTime;
      const dur = 0.55;

      const osc = c.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(95, t0);
      osc.frequency.linearRampToValueAtTime(55, t0 + dur);

      const lowpass = c.createBiquadFilter();
      lowpass.type = "lowpass";
      lowpass.frequency.value = 420;

      const shake = c.createGain();
      shake.gain.value = 0.5;
      const lfo = c.createOscillator();
      lfo.frequency.value = 24;
      const lfoDepth = c.createGain();
      lfoDepth.gain.value = 0.5;
      lfo.connect(lfoDepth);
      lfoDepth.connect(shake.gain);

      const env = c.createGain();
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(0.3, t0 + 0.04);
      env.gain.linearRampToValueAtTime(0.0001, t0 + dur);

      osc.connect(lowpass);
      lowpass.connect(shake);
      shake.connect(env);
      env.connect(c.destination);

      osc.start(t0);
      lfo.start(t0);
      osc.stop(t0 + dur + 0.02);
      lfo.stop(t0 + dur + 0.02);
    } catch {
      /* Web Audio unavailable */
    }
  };

  // Phones vibrate; everything else rumbles. A touch screen is detected by its
  // pointer, not by navigator.vibrate existing (desktop Chrome has the function
  // but it does nothing there; iPhones have no vibrate API and get the rumble).
  const deathFeedback = () => {
    if (!isOnRef.current) return;
    const touchPrimary = window.matchMedia("(pointer: coarse)").matches;
    if (touchPrimary && typeof navigator.vibrate === "function") {
      navigator.vibrate([150, 70, 150, 70, 250]);
    } else {
      rumble();
    }
  };

  const dispose = () => {
    const c = ctx;
    ctx = null; // a later sound just opens a fresh context
    if (c && c.state !== "closed") c.close().catch(() => {});
  };

  return { sfx, deathFeedback, dispose };
}