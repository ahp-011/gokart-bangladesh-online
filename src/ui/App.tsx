'use client';
import { useCallback, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import type { Game } from '@/game/game';
import { listen } from '@/game/input';
import { get, restore, set, useGame } from '@/game/store';
import { cleanCode } from '@/net/protocol';
import { Friends } from './Friends';
import { Hud } from './Hud';
import { Logo } from './Logo';
import { Menu, Paused, Results } from './Menus';

const World = dynamic(() => import('./World').then((m) => m.World), { ssr: false });

export function App() {
  const [game, setGame] = useState<Game | null>(null);
  const screen = useGame((s) => s.screen), ready = useGame((s) => s.ready);
  const progress = useGame((s) => s.progress), error = useGame((s) => s.error), volume = useGame((s) => s.volume);
  const onReady = useCallback((g: Game) => setGame(g), []);

  useEffect(() => { restore(); set({ screen: 'menu', hud: null }); }, []);
  useEffect(() => (game ? listen(game.act, () => get().screen === 'race') : undefined), [game]);
  useEffect(() => { game?.sound.volume(volume); }, [game, volume]);
  useEffect(() => {
    if (!game) return;
    // Back to the room after a page reload, or on to the room an invite link names.
    game.client.resume();
    if (get().link !== 'off' || cleanCode(new URLSearchParams(location.search).get('room') ?? '')) set({ screen: 'friends' });
  }, [game]);

  return (
    <main>
      <World onReady={onReady} />
      {error ? <div className="loading"><Logo /><p role="alert">{error}</p></div>
        : !ready || !game ? (
          <div className="loading">
            <Logo />
            <div className="bar" role="progressbar" aria-label="Loading the track" aria-valuenow={Math.round(progress * 100)}><i style={{ width: `${progress * 100}%` }} /></div>
            <p>{progress < 1 ? 'Loading the track' : 'Setting out the tyres'}</p>
          </div>
        ) : (
          <>
            {screen === 'menu' && <Menu game={game} />}
            {screen === 'friends' && <Friends game={game} />}
            {(screen === 'race' || screen === 'paused') && <Hud game={game} />}
            {screen === 'paused' && <Paused game={game} />}
            {screen === 'results' && <Results game={game} />}
          </>
        )}
    </main>
  );
}
