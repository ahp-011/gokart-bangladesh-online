export type LevelId = 'easy' | 'medium' | 'fast';

export interface Level {
  id: LevelId;
  name: string;
  /** Top speed, m/s. */
  topSpeed: number;
  accel: number;
  brake: number;
  /** Cornering grip, in g. */
  grip: number;
  /** 0..1: how much the kart straightens itself along the track. */
  assist: number;
  /** Fraction of speed lost in a hard crash. */
  crashLoss: number;
  /** Impact speed (m/s) above which the kart spins; Infinity means never. */
  spinAt: number;
  /** Pace of the slowest and quickest computer driver, as a fraction of the ideal. */
  ai: [number, number];
}

export const LEVELS: Record<LevelId, Level> = {
  easy: { id: 'easy', name: 'Easy', topSpeed: 60 / 3.6, accel: 5.5, brake: 11, grip: 1.7, assist: 1, crashLoss: 0.2, spinAt: Infinity, ai: [0.66, 0.8] },
  medium: { id: 'medium', name: 'Medium', topSpeed: 85 / 3.6, accel: 7, brake: 12, grip: 1.6, assist: 0.35, crashLoss: 0.45, spinAt: 13, ai: [0.72, 0.87] },
  fast: { id: 'fast', name: 'Fast', topSpeed: 110 / 3.6, accel: 9, brake: 13, grip: 1.5, assist: 0, crashLoss: 0.7, spinAt: 7, ai: [0.8, 0.94] },
};

export const LEVEL_IDS: LevelId[] = ['easy', 'medium', 'fast'];
