'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Bloom, EffectComposer, N8AO, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import { loadAssets } from '@/game/assets';
import { Game } from '@/game/game';
import { guard } from '@/game/guard';
import { get, set, useGame } from '@/game/store';

const DPR = { high: 1.75, medium: 1.2, low: 0.9 };

function Runner({ onReady }: { onReady: (g: Game) => void }) {
  const scene = useThree((s) => s.scene);
  const game = useRef<Game | null>(null);
  const quality = useGame((s) => s.quality);
  const warm = useRef(0), restore = useRef<(() => void) | null>(null);

  useEffect(() => {
    let live = true;
    loadAssets((progress) => { if (live) set({ progress }); }).then((assets) => {
      if (!live) return;
      const g = (game.current = new Game(assets, scene));
      g.setQuality(get().quality);
      onReady(g);
    }).catch((e: unknown) => {
      console.error(e);
      if (live) set({ error: 'The circuit could not be loaded. Check your connection, then reload the page.' });
    });
    return () => { live = false; game.current?.dispose(); game.current = null; warm.current = 0; restore.current = null; set({ ready: false, progress: 0 }); };
  }, [scene, onReady]);

  useEffect(() => { game.current?.setQuality(quality); }, [quality]);

  // Runs before the composer (priority 1), which then draws the frame.
  useFrame(({ camera, size, gl }, dt) => {
    const g = game.current;
    if (!g) return;
    // Changing the sharpness here, just before the frame is drawn, means the player never sees an empty picture.
    const sharp = Math.max(0.6, Math.min(devicePixelRatio, DPR[quality]) * g.pacer.scale);
    if (Math.abs(gl.getPixelRatio() - sharp) > 0.01) gl.setPixelRatio(sharp);
    restore.current?.(); restore.current = null;
    g.update(dt, camera as THREE.PerspectiveCamera, size.height * sharp);
    if (get().ready) return;
    // Behind the loading screen, draw everything once: otherwise each thing freezes the race when it first comes into view.
    if (warm.current++ < 2) restore.current = g.showAll();
    else set({ ready: true });
  });

  const clean = useMemo(guard, []);
  useEffect(() => () => clean.dispose(), [clean]);

  // The composer stays on at every setting, because switching it off would make the browser rebuild every shader.
  return (
    <EffectComposer multisampling={0} enableNormalPass={false}>
      {quality === 'high' ? <N8AO aoRadius={1.1} distanceFalloff={0.8} intensity={2.2} halfRes quality="medium" /> : <></>}
      <primitive object={clean} />
      {quality !== 'low' ? <Bloom intensity={0.35} luminanceThreshold={1.4} luminanceSmoothing={0.3} mipmapBlur /> : <></>}
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <Vignette offset={0.32} darkness={0.42} />
      {quality !== 'low' ? <SMAA /> : <></>}
    </EffectComposer>
  );
}

export function World({ onReady }: { onReady: (g: Game) => void }) {
  const [supported] = useState(() => {
    try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; }
  });
  useEffect(() => {
    if (!supported) set({ error: 'This browser cannot draw 3D graphics. Turn on hardware acceleration in its settings, or try another browser.' });
  }, [supported]);
  if (!supported) return null;
  return (
    <Canvas
      className="world" aria-hidden shadows={{ type: THREE.PCFShadowMap }} dpr={[0.75, DPR.high]}
      gl={{ antialias: false, powerPreference: 'high-performance', toneMapping: THREE.ACESFilmicToneMapping }}
      camera={{ fov: 50, near: 0.2, far: 1300, position: [0, 2, -6] }}
    >
      <Runner onReady={onReady} />
    </Canvas>
  );
}
