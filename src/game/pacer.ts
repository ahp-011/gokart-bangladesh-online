/**
 * Keeps up with the screen on slower computers. During play it lowers the sharpness and drops the soft contact shadows,
 * which are both instant. Dropping any other effect makes the browser rebuild its shaders, a visible freeze, so `heavy`
 * asks for that and the game does it between races.
 */
export class Pacer {
  /** Sharpness, as a fraction of the full one, and whether to draw contact shadows. */
  static readonly STEPS = [
    { scale: 1, soft: true }, { scale: 0.9, soft: true }, { scale: 0.9, soft: false },
    { scale: 0.8, soft: false }, { scale: 0.7, soft: false }, { scale: 0.6, soft: false },
  ];
  /** Past 60 pictures a second, a sharp picture is worth more than a faster one, so go no lower than this step. */
  static readonly FAST = 3;
  heavy = false;
  private at = 0;
  private time = 0;
  private frames = 0;
  private longest = 0;
  private slow = 0;
  /** Where the search for a faster step began, and the pace there. */
  private from: { at: number; pace: number } | null = null;
  private settled = false;

  get scale() { return Pacer.STEPS[this.at].scale; }
  get soft() { return Pacer.STEPS[this.at].soft; }

  reset() { this.at = 0; this.heavy = false; this.settled = false; this.from = null; this.slow = 0; this.pause(); }
  /** Forget the current measurement, e.g. after a pause. */
  pause() { this.time = 0; this.frames = 0; this.longest = 0; }

  /** Takes the length of each frame and of one refresh of the screen, in seconds. */
  frame(dt: number, refresh = 1 / 60) {
    // One very long frame is a hidden tab or a stall elsewhere, not the usual pace.
    if (dt > 1) return this.pause();
    this.time += dt; this.frames++; this.longest = Math.max(this.longest, dt);
    if (this.time < 0.8 || this.frames < 8) return;
    // Leave out the longest frame, which may be a hiccup.
    const pace = (this.time - this.longest) / (this.frames - 1);
    this.pause();
    if (pace <= Math.max(refresh, 1 / 100) * 1.05) { this.from = null; this.slow = 0; return; }
    if (this.settled || (!this.from && ++this.slow < 2)) return;
    this.from ??= { at: this.at, pace };
    const lowest = pace < 1 / 58 ? Pacer.FAST : Pacer.STEPS.length - 1;
    // Browsers may show every second refresh until a frame is fast enough, so try every step before judging.
    if (this.at < lowest) { this.at++; return; }
    this.settled = true;
    if (pace > this.from.pace * 0.93) {
      // Less work was no faster, so the picture is not what is slow: give it back.
      this.at = this.from.at;
      // A steady 30 frames a second is usually a power-saving limit, which no setting can lift.
      this.heavy = pace > 1 / 28;
    } else this.heavy = pace > 1 / 55;
    this.from = null; this.slow = 0;
  }
}
