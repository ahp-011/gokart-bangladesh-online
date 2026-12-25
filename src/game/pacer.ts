/**
 * Keeps the picture smooth on slower computers. During play it only makes the picture slightly less sharp, which is
 * instant. Dropping an effect makes the browser rebuild its shaders, a visible freeze, so `heavy` asks for that and
 * the game does it between races.
 */
export class Pacer {
  static readonly STEPS = [1, 0.85, 0.72, 0.6];
  /** Fraction of full sharpness. */
  scale = 1;
  heavy = false;
  private time = 0;
  private frames = 0;
  private before: number | null = null;
  private settled = false;

  reset() { this.scale = 1; this.heavy = false; this.settled = false; this.before = null; this.pause(); }
  /** Forget the current measurement, e.g. after a pause. */
  pause() { this.time = 0; this.frames = 0; }

  frame(dt: number) {
    // One very long frame is a hidden tab or a stall elsewhere, not the usual pace.
    if (dt > 1) return this.pause();
    this.time += dt; this.frames++;
    if (this.time < 1.2 || this.frames < 8) return;
    const pace = this.time / this.frames, at = Pacer.STEPS.indexOf(this.scale);
    this.pause();
    if (this.before !== null && pace > this.before * 0.93) {
      // Less sharp was no faster, so the pixels are not what is slow: give the sharpness back.
      this.scale = Pacer.STEPS[at - 1]; this.settled = true; this.before = null;
      // A steady 30 frames a second is usually a power-saving limit, which no setting can lift.
      this.heavy = pace > 1 / 28;
      return;
    }
    this.before = null;
    if (pace < 1 / 47 || this.settled) return;
    if (at < Pacer.STEPS.length - 1) { this.before = pace; this.scale = Pacer.STEPS[at + 1]; } else { this.heavy = this.settled = true; }
  }
}
