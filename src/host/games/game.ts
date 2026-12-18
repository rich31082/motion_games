// What every motion game gets each frame, and what it must provide.
// All positions are in canvas pixels.

export interface Point {
  x: number;
  y: number;
}

/** A hand in view. `side` is the player's own left or right, so a game can follow one hand over time. */
export interface Hand extends Point {
  side: 'left' | 'right';
}

/** The middle of the player's shoulders, and roughly how far a hand can get from it. */
export interface Body extends Point {
  reach: number;
}

export interface GameInput {
  width: number;
  height: number;
  /** Hands currently in view: none, one or two. */
  hands: Hand[];
  body: Body | null;
}

export interface Game {
  update(dt: number, input: GameInput): void;
  draw(ctx: CanvasRenderingContext2D, input: GameInput): void;

  /** Draws behind the player's stick figure. Without it, the app's plain backdrop is used. */
  drawBackground?(ctx: CanvasRenderingContext2D, input: GameInput): void;
  /** True if the game draws the player's hands itself. */
  readonly drawsHands?: boolean;

  /** Called when the game is chosen in the picker, and when the player leaves it. */
  enter?(): void;
  leave?(): void;
  /** Called when the app stops or resumes updating the game (camera setup, player out of view). */
  setSuspended?(suspended: boolean): void;
  /** The Escape key on the big screen. */
  togglePause?(): void;

  /** The game sets this to ask for the game picker; the app clears it. */
  wantsExit?: boolean;
}
