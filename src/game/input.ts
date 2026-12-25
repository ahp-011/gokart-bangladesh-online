import type { KartInput } from '@/sim/kart';

const down = new Set<string>();
let padWas: boolean[] = [];

export type Action = 'reset' | 'view' | 'pause' | 'away';

const KEYS: Record<string, Action> = { KeyR: 'reset', KeyC: 'view', Escape: 'pause', KeyP: 'pause' };
const DRIVE = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space'];

/** Listens for keys. `act` handles one-off actions; `driving` says whether to swallow the page's own keys. */
export function listen(act: (a: Action) => void, driving: () => boolean) {
  const kd = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement | null)?.closest?.('input[type=text]')) return;
    if (driving() && DRIVE.includes(e.code)) e.preventDefault();
    if (!e.repeat && KEYS[e.code]) act(KEYS[e.code]);
    down.add(e.code);
  };
  const ku = (e: KeyboardEvent) => down.delete(e.code);
  const clear = () => { down.clear(); };
  const blur = () => { clear(); if (driving()) act('away'); };
  const hidden = () => { if (document.hidden) blur(); };
  addEventListener('keydown', kd); addEventListener('keyup', ku); addEventListener('blur', blur);
  document.addEventListener('visibilitychange', hidden);
  return () => { removeEventListener('keydown', kd); removeEventListener('keyup', ku); removeEventListener('blur', blur); document.removeEventListener('visibilitychange', hidden); clear(); };
}

const any = (...k: string[]) => k.some((x) => down.has(x));

/** Combines keyboard and the first gamepad (triggers or A/B, left stick or d-pad). */
export function read(act: (a: Action) => void): KartInput {
  let steer = (any('ArrowRight', 'KeyD') ? 1 : 0) - (any('ArrowLeft', 'KeyA') ? 1 : 0);
  let throttle = any('ArrowUp', 'KeyW') ? 1 : 0, brake = any('ArrowDown', 'KeyS') ? 1 : 0, drift = down.has('Space');
  let pads: (Gamepad | null)[] = [];
  try { pads = navigator.getGamepads?.() ?? []; } catch { /* not allowed in some frames */ }
  const pad = pads.find((p) => p?.connected && p.mapping === 'standard');
  if (pad) {
    const b = (i: number) => pad.buttons[i]?.value ?? 0, x = pad.axes[0] ?? 0;
    if (Math.abs(x) > 0.12) steer = Math.sign(x) * ((Math.abs(x) - 0.12) / 0.88) ** 1.4;
    if (b(14)) steer = -1;
    if (b(15)) steer = 1;
    throttle = Math.max(throttle, b(7), b(0)); brake = Math.max(brake, b(6), b(1)); drift ||= b(5) > 0.5 || b(2) > 0.5;
    const now = pad.buttons.map((p) => p.pressed);
    ([[3, 'view'], [8, 'reset'], [9, 'pause']] as const).forEach(([i, a]) => { if (now[i] && !padWas[i]) act(a); });
    padWas = now;
  }
  return { steer, throttle, brake, drift };
}
