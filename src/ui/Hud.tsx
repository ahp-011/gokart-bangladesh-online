'use client';
import { LAP_COUNT, mapBox, mapPath, startLine, type Game } from '@/game/game';
import { clock, useGame } from '@/game/store';
import { LIVERIES } from '@/sim/liveries';

const ORDINAL = ['', 'st', 'nd', 'rd', 'th', 'th', 'th'];

export function Hud({ game }: { game: Game }) {
  const h = useGame((s) => s.hud), level = useGame((s) => s.level), best = useGame((s) => s.best[s.level]), lost = useGame((s) => s.link === 'lost');
  if (!h) return null;
  const top = game.race.level.topSpeed * 3.6;
  return (
    <div className="hud">
      <section className="tower" aria-label="Race order">
        <header><b>Lap {h.lap}<small>/{LAP_COUNT}</small></b><span>{game.race.level.name}</span></header>
        <ol>
          {h.order.map(({ id, gap }) => {
            const l = LIVERIES[game.liveries[id]];
            return (
              <li key={id} className={id === game.me ? 'me' : ''}>
                <i style={{ background: l.body }} /><b>{id === game.me ? 'You' : game.names[id]}</b>
                <span>{gap === null ? 'Leader' : `+${Math.min(99.9, gap).toFixed(1)}`}</span>
              </li>
            );
          })}
        </ol>
      </section>

      <section className="times" aria-label="Lap times">
        <dl>
          <div className="now"><dt>Lap time</dt><dd>{clock(h.lapTime)}</dd></div>
          <div><dt>Best this race</dt><dd>{clock(h.bestLap)}</dd></div>
          <div><dt>{level === 'easy' ? 'Easy' : level === 'medium' ? 'Medium' : 'Fast'} record</dt><dd>{clock(best?.lap ?? null)}</dd></div>
          <div><dt>Race time</dt><dd>{clock(h.time)}</dd></div>
        </dl>
      </section>

      <svg className="map" viewBox={mapBox} aria-hidden>
        <path d={mapPath} className="edge" /><path d={mapPath} className="tar" />
        <rect x={startLine.x - 2} y={startLine.z - 12} width="4" height="24" fill="#fff" />
        {[...h.dots.keys()].sort((a, b) => +(a === game.me) - +(b === game.me)).map((id) => <circle key={id} cx={h.dots[id][0]} cy={h.dots[id][1]} r={id === game.me ? 11 : 7.5} fill={LIVERIES[game.liveries[id]].body} stroke={id === game.me ? '#fff' : '#8b8d90'} strokeWidth={id === game.me ? 4 : 1.5} />)}
      </svg>

      <section className="dash">
        <p className="place"><b>{h.place}</b>{ORDINAL[h.place]}</p>
        <p className="speed"><b>{h.kmh}</b>km/h</p>
        <div className="revs"><i style={{ transform: `scaleX(${Math.min(1, h.kmh / top)})` }} /></div>
      </section>

      <div className="call" role="status">
        {lost ? <strong className="warn">Connection lost. Getting you back in…</strong>
          : h.count !== null ? <strong key={h.count} className={h.count ? 'count' : 'count go'}>{h.count || 'Go!'}</strong>
          : h.wrongWay ? <strong className="warn">Wrong way: turn round</strong>
            : h.offTrack && h.kmh < 12 ? <strong className="tip">Stuck? Press R to return to the track</strong> : null}
      </div>
    </div>
  );
}
