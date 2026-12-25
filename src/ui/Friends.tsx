'use client';
import { useState } from 'react';
import type { Game } from '@/game/game';
import { set, useGame } from '@/game/store';
import { canPlayTogether } from '@/net/client';
import { CODE_LENGTH, NAME_LENGTH, cleanCode, type RoomInfo } from '@/net/protocol';
import { LEVELS } from '@/sim/levels';
import { LIVERIES } from '@/sim/liveries';
import { Logo } from './Logo';
import { Karts, Levels } from './Menus';

/** Making or joining a room, then waiting in it. */
export function Friends({ game }: { game: Game }) {
  const room = useGame((s) => s.room);
  return <div className="menu panel"><Logo />{room ? <Lobby game={game} room={room} /> : <Door game={game} />}</div>;
}

function Door({ game }: { game: Game }) {
  const name = useGame((s) => s.name), link = useGame((s) => s.link), trouble = useGame((s) => s.trouble);
  const [code, setCode] = useState(() => cleanCode(new URLSearchParams(location.search).get('room') ?? ''));
  const busy = link !== 'off', named = name.trim() !== '';
  const back = <button className="wide" onClick={() => { game.client.leave(); set({ screen: 'menu' }); }}>Back</button>;
  if (!canPlayTogether()) return <><h2>Race with friends</h2><p>This browser cannot connect to other players. Try the latest Chrome, Edge, Firefox or Safari.</p>{back}</>;
  return (
    <>
      <h2>Race with friends</h2>
      <p className="lead">Get a code and send it to your friends, or enter the code a friend sent you. Up to six can race, each from their own home.</p>
      {trouble && <p className="trouble" role="alert">{trouble}{window.top !== window && ' If this is a preview window, open the game in its own browser tab.'}</p>}
      <label className="field">Your name
        <input type="text" value={name} maxLength={NAME_LENGTH} autoComplete="nickname" autoFocus onChange={(e) => set({ name: e.target.value })} />
      </label>
      <button className="primary" disabled={!named || busy} onClick={() => game.client.create()}>Get a code</button>
      <form className="join" onSubmit={(e) => { e.preventDefault(); if (named && !busy && code.length === CODE_LENGTH) game.client.join(code); }}>
        <label className="field">Or enter a friend’s code
          <input type="text" className="code" value={code} autoComplete="off" autoCapitalize="characters" spellCheck={false} onChange={(e) => setCode(cleanCode(e.target.value))} />
        </label>
        <button disabled={!named || busy || code.length !== CODE_LENGTH}>Join</button>
      </form>
      <p role="status">{link === 'lost' ? 'Getting you back into your room…' : busy ? 'Connecting…' : named ? '' : 'Type your name to continue.'}</p>
      {back}
    </>
  );
}

function Lobby({ game, room }: { game: Game; room: RoomInfo }) {
  const lost = useGame((s) => s.link === 'lost'), livery = useGame((s) => s.livery), model = useGame((s) => s.model);
  const owner = useGame((s) => s.owner);
  const [copied, setCopied] = useState<'' | 'code' | 'link' | 'no'>('');
  const me = room.players.find((p) => p.id === room.you), host = room.host === room.you, { send } = game.client;
  // A copy of the game opened from a file has no address that a friend could open.
  const link = location.protocol.startsWith('http') && location.origin !== 'null' ? `${location.origin}${location.pathname}?room=${room.code}` : '', kart = me?.kart ?? livery;
  // Browsers only allow copying on https and localhost, so elsewhere the text to send is shown instead.
  const copy = async (what: 'code' | 'link') => { try { await navigator.clipboard.writeText(what === 'link' ? link : room.code); setCopied(what); } catch { setCopied('no'); } };
  return (
    <>
      <div className="invite">
        <p>Room code</p>
        <b aria-label={`Room code ${[...room.code].join(' ')}`}>{room.code}</b>
        <button onClick={() => void copy('code')}>{copied === 'code' ? 'Copied' : 'Copy code'}</button>
        {link && <button onClick={() => void copy('link')}>{copied === 'link' ? 'Copied' : 'Copy link'}</button>}
      </div>
      {copied === 'no' && <p className="link">Send your friends {link ? <>this link: <b>{link}</b></> : <>the code <b>{room.code}</b></>}</p>}
      {owner && <p>Keep this tab open. The room runs in it, and closes when you leave.</p>}
      {lost && <p className="trouble" role="alert">Connection lost. Getting you back in…</p>}
      <ul className="crew" aria-label="Drivers in this room">
        {room.players.map((p) => (
          <li key={p.id}><i style={{ background: LIVERIES[p.kart].body }} /><b>{p.name}{p.id === room.you && ' (you)'}</b><span>{!p.here ? 'Reconnecting' : p.id === room.host ? 'Host' : ''}</span></li>
        ))}
      </ul>
      {host ? <Levels value={room.level} pick={(level) => send({ t: 'set', level })} laps={room.laps} pickLaps={(laps) => send({ t: 'set', laps })} /> : <p className="lead">Level: <b>{LEVELS[room.level].name}</b>, <b>{room.laps} laps</b>, up to {Math.round(LEVELS[room.level].topSpeed * 3.6)} km/h</p>}
      <Karts value={kart} taken={room.players.filter((p) => p !== me).map((p) => p.kart)} pick={(i) => { set({ livery: i }); send({ t: 'set', kart: i }); game.preview(); }}
        model={model} pickModel={(i) => { set({ model: i }); send({ t: 'set', model: i }); game.preview(); }} />
      {host && <label className="tick"><input type="checkbox" checked={room.fill} onChange={(e) => send({ t: 'set', fill: e.target.checked })} />Computer drivers take the free karts</label>}
      {room.state !== 'lobby' ? <p className="wait" role="status">A race is on. You will be in the next one.</p>
        : host ? <button className="primary" disabled={lost} onClick={() => send({ t: 'start' })}>{room.players.length > 1 ? 'Start race' : 'Start alone'}</button>
          : <p className="wait" role="status">Waiting for {room.players.find((p) => p.id === room.host)?.name} to start the race.</p>}
      <button className="wide" onClick={() => game.menu()}>{owner ? 'Close room' : 'Leave room'}</button>
    </>
  );
}
