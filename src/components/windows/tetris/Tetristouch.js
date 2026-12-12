// Touch controls for Tetris, as a plain function with no React or DOM in it,
// so it can be tested on its own. Phones have no D-pad here; instead:
//   drag sideways     slide the piece one column per `step` pixels of finger travel
//   drag down         soft drop, one row per `step` pixels
//   quick tap         rotate
//   fast flick down   hard drop
//   fast flick up     swap the falling piece with the next one
//
// Everything is applied WHILE the finger moves (not when it lifts), and each
// recognised step re-anchors to the finger, so one continuous drag can chain
// many moves — the same fix that made Snake's swipes feel instant.

export const createGestureHandler = ({
  getStepPx = () => 24,
  isActive = () => true,
  onMove,
  onSoftDrop,
  onRotate,
  onHardDrop,
  onSwap,
  now = () => Date.now(),
}) => {
  let start = null;
  let anchor = null;
  let moved = false;
  let step = 24;

  const reset = () => {
    start = null;
    anchor = null;
    moved = false;
  };

  return {
    start(x, y) {
      step = Math.max(12, getStepPx());
      start = { x, y, t: now() };
      anchor = { x, y };
      moved = false;
    },

    move(x, y) {
      if (!start || !isActive()) return;
      while (x - anchor.x >= step) {
        onMove(1);
        anchor.x += step;
        moved = true;
      }
      while (anchor.x - x >= step) {
        onMove(-1);
        anchor.x -= step;
        moved = true;
      }
      if (y - anchor.y >= step) {
        while (y - anchor.y >= step) {
          onSoftDrop();
          anchor.y += step;
          moved = true;
        }
      } else if (y < anchor.y) {
        anchor.y = y; // finger drifted up: measure the next drop from here
      }
    },

    end(x, y) {
      if (!start) return;
      const dx = x - start.x;
      const dy = y - start.y;
      const dt = now() - start.t;
      const wasMoved = moved;
      reset();
      if (!isActive()) return;

      const isTap = !wasMoved && Math.abs(dx) < 10 && Math.abs(dy) < 10 && dt < 300;
      if (isTap) {
        onRotate();
        return;
      }
      // A flick is fast as well as short: a deliberate quick drag of a few rows
      // (~0.2 px/ms) must stay a soft drop; real flicks are well above 0.4.
      const speed = dy / Math.max(dt, 1);
      const isFlickDown = dy > step * 2 && dt < 250 && speed > 0.4 && Math.abs(dy) > 2 * Math.abs(dx);
      if (isFlickDown) {
        onHardDrop();
        return;
      }
      // ...and the same flick going UP swaps the piece with the next one.
      const upSpeed = -dy / Math.max(dt, 1);
      const isFlickUp = -dy > step * 2 && dt < 250 && upSpeed > 0.4 && Math.abs(dy) > 2 * Math.abs(dx);
      if (isFlickUp && onSwap) onSwap();
    },

    cancel: reset,
  };
};