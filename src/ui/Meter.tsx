import { useRef, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';

interface Timer { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number }

/** Shows how smoothly the game runs on this computer. Add ?fps to the address to see it. Nothing is sent anywhere. */
export function Meter({ out }: { out: RefObject<HTMLParagraphElement | null> }) {
  const m = useRef({ last: 0, since: 0, frames: [] as number[], work: [] as number[], start: 0, card: [] as number[], waiting: null as WebGLQuery | null, open: false });

  useFrame(({ gl }) => {
    const t = m.current, now = Number(document.timeline.currentTime ?? performance.now());
    if (t.last) t.frames.push(now - t.last);
    t.last = now; t.start = performance.now();
    const c = gl.getContext() as WebGL2RenderingContext, x = c.getExtension('EXT_disjoint_timer_query_webgl2') as Timer | null;
    if (x && t.waiting && c.getQueryParameter(t.waiting, c.QUERY_RESULT_AVAILABLE)) {
      if (!c.getParameter(x.GPU_DISJOINT_EXT)) t.card.push(c.getQueryParameter(t.waiting, c.QUERY_RESULT) / 1e6);
      c.deleteQuery(t.waiting); t.waiting = null;
    }
    if (x && !t.waiting) { t.waiting = c.createQuery(); c.beginQuery(x.TIME_ELAPSED_EXT, t.waiting!); t.open = true; }
  }, 0.5);

  useFrame(({ gl }) => {
    const t = m.current, c = gl.getContext() as WebGL2RenderingContext;
    if (t.open) { c.endQuery((c.getExtension('EXT_disjoint_timer_query_webgl2') as Timer).TIME_ELAPSED_EXT); t.open = false; }
    t.work.push(performance.now() - t.start);
    if (t.last - t.since < 1000 || !t.frames.length || !out.current) return;
    const mean = (a: number[]) => a.reduce((p, q) => p + q, 0) / a.length, usual = [...t.frames].sort((a, b) => a - b)[t.frames.length >> 1];
    out.current.textContent = [
      `${(1000 / mean(t.frames)).toFixed(0)} FPS`, `usual ${usual.toFixed(1)} ms`, `longest ${Math.max(...t.frames).toFixed(0)} ms`,
      `processor ${mean(t.work).toFixed(1)} ms`, `graphics ${t.card.length ? `${mean(t.card).toFixed(1)} ms` : '?'}`,
      `${gl.domElement.width}×${gl.domElement.height}`,
    ].join('  ');
    t.since = t.last; t.frames = []; t.work = []; t.card = [];
  }, 2);
  return null;
}
