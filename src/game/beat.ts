/**
 * Works out how much time each picture stands for. Screens refresh at an even pace, but the times a browser reports
 * wobble by a few milliseconds, and moving the karts by a wobbling amount looks like stutter even at full speed.
 */
export class Beat {
  /** Seconds between two refreshes of the screen. Assumes 60 a second until the screen proves faster. */
  refresh = 1 / 60;
  private last: number | null = null;
  /** Time not yet handed out, because the steps were rounded. */
  private owed = 0;
  private recent: number[] = [];

  /** Takes the time of this picture and returns the time since the one before, both in seconds. */
  next(now: number): number {
    const dt = this.last === null ? this.refresh : Math.max(0, now - this.last);
    this.last = now;
    this.learn(dt);
    const even = Math.max(1, Math.round(dt / this.refresh)) * this.refresh;
    if (dt > 0.25 || Math.abs(dt - even) > Math.max(0.0012, this.refresh * 0.15)) {
      // Not a multiple of the refresh, e.g. a screen that changes its pace: use the time as it is.
      const step = Math.max(0, dt + this.owed);
      this.owed = 0;
      return step;
    }
    this.owed += dt - even;
    const back = this.owed * 0.1;
    this.owed -= back;
    return even + back;
  }

  private learn(dt: number) {
    if (dt <= 0.002) return;
    this.recent.push(dt);
    if (this.recent.length < 30) return;
    const middle = [...this.recent].sort((a, b) => a - b)[15], near = this.recent.filter((d) => Math.abs(d - middle) < Math.max(0.0012, middle * 0.1));
    this.recent = [];
    // Only a steady pace says something about the screen.
    if (near.length > 21 && middle < this.refresh * 0.93) this.refresh = near.reduce((a, b) => a + b) / near.length;
  }
}
