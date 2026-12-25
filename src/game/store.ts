import { useSyncExternalStore } from 'react';
import type { LevelId } from '@/sim/levels';
import type { RoomInfo } from '@/net/protocol';

export type Screen = 'menu' | 'friends' | 'race' | 'paused' | 'results';
export type Quality = 'high' | 'medium' | 'low';
export type View = 'chase' | 'close' | 'onboard';
/** Best times in seconds. A race over six laps has a record of its own. */
export interface Best { lap: number; race?: number; race6?: number }

export interface Hud {
  kmh: number; place: number; lap: number;
  time: number; lapTime: number; bestLap: number | null;
  /** 3, 2, 1, then 0 for "Go", then null. */
  count: number | null;
  wrongWay: boolean; offTrack: boolean; drifting: boolean;
  /** Livery index and gap to the leader in seconds, first to last. */
  order: { id: number; gap: number | null }[];
  /** World positions for the minimap, by kart id. */
  dots: [number, number][];
}

export interface Result { id: number; time: number | null; bestLap: number | null }

export interface State {
  screen: Screen; ready: boolean; progress: number; error: string | null;
  level: LevelId; laps: number; livery: number; model: number; quality: Quality; autoQuality: boolean; volume: number; view: View;
  best: Partial<Record<LevelId, Best>>;
  hud: Hud | null;
  /** The player's name in races with friends. */
  name: string;
  /** Connection to the room; `lost` while trying to get back in. */
  link: 'off' | 'joining' | 'on' | 'lost'; room: RoomInfo | null; trouble: string | null;
  /** The room runs in this browser, so it closes when this player leaves. */
  owner: boolean;
  /** True during a race with friends. */
  online: boolean;
  results: Result[]; record: { lap: boolean; race: boolean };
}

const KEY = 'gokart-bangladesh';
let state: State = {
  screen: 'menu', ready: false, progress: 0, error: null, level: 'easy', laps: 3, livery: 0, model: 0, quality: 'high', autoQuality: true,
  volume: 0.7, view: 'chase', best: {}, name: '', link: 'off', room: null, trouble: null, owner: false, online: false, hud: null, results: [], record: { lap: false, race: false },
};
const initial = state;
const listeners = new Set<() => void>();

export const get = () => state;
export function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  if (['level', 'laps', 'livery', 'model', 'quality', 'autoQuality', 'volume', 'view', 'best', 'name'].some((k) => k in patch)) {
    const { level, laps, livery, model, quality, autoQuality, volume, view, best, name } = state;
    try { localStorage.setItem(KEY, JSON.stringify({ level, laps, livery, model, quality, autoQuality, volume, view, best, name })); } catch { /* storage may be blocked */ }
  }
  listeners.forEach((l) => l());
}
export function restore() {
  try { set(JSON.parse(localStorage.getItem(KEY) ?? '{}')); } catch { /* start fresh */ }
}
export function useGame<T>(pick: (s: State) => T): T {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => pick(state), () => pick(initial));
}

export const clock = (t: number | null) => {
  if (t === null || !Number.isFinite(t)) return '–:––.–––';
  const ms = Math.round(Math.max(0, t) * 1000);
  return `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}.${String(ms % 1000).padStart(3, '0')}`;
};
