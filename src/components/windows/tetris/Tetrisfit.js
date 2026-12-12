// Fits the Tetris board to the room that is really left in the terminal window.
//
// A CSS formula based on the phone's screen height can't do this: what matters
// is the height of the terminal WINDOW (on desktop it is a resizable window; on
// a phone it is the screen minus the window chrome and the prompt line below the
// game). So the component measures that room and this function decides, from
// plain numbers, how tall the board can be and whether there is space left for
// the "how to play" panel. Pure, so it can be tested without a browser.

export const BORDER = 6; // the board's 3px dashed frame, top + bottom
export const MIN_BOARD_H = 220; // below this the cells get too small to play
export const MAX_BOARD_H = 440;
const FLOOR_H = 120; // never smaller than this, however cramped

/**
 * @param avail      height available for the whole play area (board row + help if it sits below)
 * @param helpBeside true when the help panel is in the right-hand column (not under the board)
 * @param sideH      height of the NEXT / LINES / LEVEL column
 * @param helpH      natural height of the help panel
 * @param gap        gap between the grid's rows/columns
 * @returns { boardH, compact }  boardH = inner board height in px; compact = hide the help panel
 */
export const chooseBoardHeight = ({ avail, helpBeside, sideH, helpH, gap = 8 }) => {
  let compact = false;
  let budget = avail;

  if (helpBeside) {
    // The right-hand column (side panels + help) must not be taller than the room.
    if (sideH + gap + helpH > avail) compact = true;
  } else {
    // Help sits under the board and takes room from it; if that squeezes the
    // board too small, drop the help instead (the countdown screen still shows the controls).
    budget = avail - helpH - gap;
    if (budget - BORDER < MIN_BOARD_H) {
      compact = true;
      budget = avail;
    }
  }

  const boardH = Math.max(FLOOR_H, Math.min(MAX_BOARD_H, Math.floor(budget - BORDER)));
  return { boardH, compact };
};