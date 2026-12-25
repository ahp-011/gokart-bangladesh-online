'use client';
import { useEffect, useRef, type ReactNode } from 'react';
import type { Game } from '@/game/game';
import { clock, set, useGame, type Quality } from '@/game/store';
import { LEVELS, LEVEL_IDS, type LevelId } from '@/sim/levels';
import { LIVERIES } from '@/sim/liveries';
import { MODELS } from '@/sim/models';
import { LAPS } from '@/sim/race';
import { Logo } from './Logo';

const HURDLES = {
  easy: 'A few cones. Steering help is on and crashes cost little.',
  medium: 'Tyre stacks, speed bumps and oil. Crashes hurt.',
  fast: 'Moving barriers, broken asphalt, narrow gaps and more oil. A hard crash spins you round.',
};

const KEYS: [string, string][] = [
  ['W A S D or arrows', 'Drive'], ['Space', 'Drift'], ['C', 'Change camera'], ['R', 'Back to the track'], ['Esc', 'Pause'],
];

export function Settings() {
  const quality = useGame((s) => s.quality), auto = useGame((s) => s.autoQuality), volume = useGame((s) => s.volume);
  return (
    <div className="settings">
      <label htmlFor="quality">Graphics
        <select id="quality" value={auto ? 'auto' : quality} onChange={(e) => (e.target.value === 'auto'
          ? set({ autoQuality: true, quality: 'high' }) : set({ autoQuality: false, quality: e.target.value as Quality }))}>
          <option value="auto">Automatic</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option>
        </select>
      </label>
      <label htmlFor="volume">Sound
        <input id="volume" type="range" min="0" max="1" step="0.05" value={volume} onChange={(e) => set({ volume: +e.target.value })} />
      </label>
    </div>
  );
}

const Controls = () => <dl className="keys">{KEYS.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;

interface LevelsProps { value: LevelId; pick: (id: LevelId) => void; laps: number; pickLaps: (n: number) => void }
export function Levels({ value, pick, laps, pickLaps }: LevelsProps) {
  const best = useGame((s) => s.best);
  return (
    <>
      <fieldset className="levels">
        <legend>Level</legend>
        {LEVEL_IDS.map((id) => (
          <label key={id} className={id === value ? 'on' : ''}>
            <input type="radio" name="level" value={id} checked={id === value} onChange={() => pick(id)} />
            <b>{LEVELS[id].name}</b><span>{Math.round(LEVELS[id].topSpeed * 3.6)} km/h</span><span>{laps} laps</span>
            {best[id] && <small>Best lap {clock(best[id].lap)}</small>}
          </label>
        ))}
      </fieldset>
      <p className="hurdles">{HURDLES[value]}</p>
      <fieldset className="laps">
        <legend>Laps</legend>
        {LAPS.map((n) => (
          <label key={n} className={n === laps ? 'on' : ''}>
            <input type="radio" name="laps" value={n} checked={n === laps} onChange={() => pickLaps(n)} />{n} laps
          </label>
        ))}
      </fieldset>
    </>
  );
}

interface KartsProps { value: number; pick: (i: number) => void; model: number; pickModel: (i: number) => void; taken?: number[] }
export function Karts({ value, pick, model, pickModel, taken = [] }: KartsProps) {
  return (
    <>
      <fieldset className="models">
        <legend>Your kart</legend>
        {MODELS.map((name, i) => (
          <label key={name} className={i === model ? 'on' : ''}>
            <input type="radio" name="model" value={i} checked={i === model} onChange={() => pickModel(i)} />{name}
          </label>
        ))}
      </fieldset>
      <fieldset className="liveries" aria-label={`Colour: ${LIVERIES[value].name}`}>
        {LIVERIES.map((l, i) => {
          const gone = taken.includes(i), label = gone ? `${l.name}, taken` : l.name;
          return (
            <label key={l.name} title={label} className={gone ? 'gone' : ''}>
              <input type="radio" name="livery" value={i} checked={i === value} disabled={gone} aria-label={label} onChange={() => pick(i)} />
              <i style={{ background: `linear-gradient(135deg, ${l.body} 62%, ${l.accent} 62%)` }} />
            </label>
          );
        })}
      </fieldset>
    </>
  );
}

export function Menu({ game }: { game: Game }) {
  const level = useGame((s) => s.level), laps = useGame((s) => s.laps), livery = useGame((s) => s.livery), model = useGame((s) => s.model);
  return (
    <div className="menu panel">
      <Logo />
      <p className="lead intro">Race six karts around Dhaka’s Courtside track.</p>

      <Levels value={level} pick={(id) => { set({ level: id }); game.preview(); }} laps={laps} pickLaps={(n) => set({ laps: n })} />
      <Karts value={livery} pick={(i) => { set({ livery: i }); game.preview(); }} model={model} pickModel={(i) => { set({ model: i }); game.preview(); }} />
      <div className="go">
        <button className="primary" onClick={() => game.start()}>Start race</button>
        <button className="wide" onClick={() => set({ screen: 'friends', trouble: null })}>Race with friends</button>
      </div>
      <Controls />
      <Settings />
      <p className="credit">Made by <a href="https://www.linkedin.com/in/ahp01productdesigner/" target="_blank" rel="noopener">Aman Hasan</a></p>
    </div>
  );
}

function Dialog({ title, className, children }: { title: string; className: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.querySelector('button')?.focus({ preventScroll: true }); }, []);
  return <div ref={ref} className={`panel ${className}`} role="dialog" aria-label={title}><h2>{title}</h2>{children}</div>;
}

export function Paused({ game }: { game: Game }) {
  const owner = useGame((s) => s.owner);
  const online = useGame((s) => s.online), room = useGame((s) => s.room), host = !!room && room.host === room.you;
  return (
    <div className="veil">
      <Dialog title={online ? 'Race menu' : 'Paused'} className="paused">
        {online && <p>The race is still running.</p>}
        <button className="primary" onClick={() => game.resume()}>Carry on</button>
        {online ? (
          <div className="row">
            {host && <button onClick={() => game.client.send({ t: 'lobby' })}>Stop race for all</button>}
            <button onClick={() => game.menu()}>{owner ? 'Close room' : 'Leave room'}</button>
          </div>
        ) : <div className="row"><button onClick={() => game.start()}>Restart race</button><button onClick={() => game.menu()}>Leave race</button></div>}
        <Controls />
        <Settings />
      </Dialog>
    </div>
  );
}

const PLACES = ['', 'You won!', 'You finished 2nd', 'You finished 3rd', 'You finished 4th', 'You finished 5th', 'You finished 6th'];

export function Results({ game }: { game: Game }) {
  const owner = useGame((s) => s.owner), results = useGame((s) => s.results), record = useGame((s) => s.record);
  const online = useGame((s) => s.online), room = useGame((s) => s.room), host = !!room && room.host === room.you;
  const place = results.findIndex((r) => r.id === game.me) + 1, first = results[0]?.time ?? 0;
  return (
    <Dialog title={PLACES[place]} className="results">
      {(record.lap || record.race) && <p className="record">{record.lap && record.race ? `New best lap and best ${game.race.laps}-lap race` : record.lap ? 'New best lap' : `New best ${game.race.laps}-lap race`} on {game.race.level.name}</p>}
      <table>
        <thead><tr><th>Pos</th><th>Driver</th><th>Time</th><th>Best lap</th></tr></thead>
        <tbody>
          {results.map((r, i) => {
            const l = LIVERIES[game.liveries[r.id]];
            return (
              <tr key={r.id} className={r.id === game.me ? 'me' : ''}>
                <td>{i + 1}</td><td><i style={{ background: l.body }} />{r.id === game.me ? 'You' : game.names[r.id]}</td>
                <td>{r.time === null ? 'Racing' : i === 0 ? clock(r.time) : `+${(r.time - first).toFixed(3)}`}</td><td>{clock(r.bestLap)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {!online ? (
        <>
          <button className="primary" onClick={() => game.start()}>Race again</button>
          <div className="row"><button onClick={() => game.menu()}>Change level, laps or kart</button></div>
        </>
      ) : (
        <>
          {room?.state === 'racing' ? <p className="wait" role="status">Friends are still racing.</p>
            : !host && <p className="wait" role="status">Waiting for {room?.players.find((p) => p.id === room.host)?.name} to start the next race.</p>}
          {host && <button className="primary" disabled={room.state === 'racing'} onClick={() => game.client.send({ t: 'start' })}>Race again</button>}
          <div className="row">
            {host && <button onClick={() => game.client.send({ t: 'lobby' })}>Back to the room</button>}
            <button onClick={() => game.menu()}>{owner ? 'Close room' : 'Leave room'}</button>
          </div>
        </>
      )}
    </Dialog>
  );
}
