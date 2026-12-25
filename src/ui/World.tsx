'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Bloom, EffectComposer, N8AO, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing';
import { ToneMappingMode, type BloomEffect } from 'postprocessing';
import { loadAssets } from '@/game/assets';
import { Beat } from '@/game/beat';
import { Game } from '@/game/game';
import { guard } from '@/game/guard';
import { get, set, useGame } from '@/game/store';
import { Meter } from './Meter';

const DPR = { high: 1.75, medium: 1.2, low: 0.9 };
/** Most pixels to start with on Automatic. A 5K screen has over twice as many, more than most computers can keep up with. */
const PIXELS = 6e6;
/** Strength of the soft shadows where things touch. */
const SOFT = 2.2;

function Runner({ onReady }: { onReady: (g: Game) => void }) {
  const scene = useThree((s) => s.scene);
  const game = useRef<Game | null>(null);
  const quality = useGame((s) => s.quality);
  const warm = useRef(0), restore = useRef<(() => void) | null>(null);
  const [beat] = useState(() => new Beat());
  const soft = useRef<{ enabled: boolean; configuration: { intensity: number } } | null>(null), glow = useRef<BloomEffect | null>(null);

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
  useFrame(({ camera, size, gl }) => {
    // The time of the screen's refresh, not of this call, which comes a little earlier or later in every frame.
    const dt = beat.next(Number(document.timeline.currentTime ?? performance.now()) / 1000);
    const g = game.current;
    if (!g) return;
    // Changing the sharpness here, just before the frame is drawn, means the player never sees an empty picture.
    const { autoQuality, ready } = get(), most = autoQuality ? Math.sqrt(PIXELS / (size.width * size.height)) : Infinity;
    const sharp = Math.max(0.6, Math.min(devicePixelRatio, DPR[quality], most) * g.pacer.scale);
    if (Math.abs(gl.getPixelRatio() - sharp) > 0.01) gl.setPixelRatio(sharp);
    restore.current?.(); restore.current = null;
    g.update(dt, camera as THREE.PerspectiveCamera, size.height * sharp, beat.refresh);
    if (soft.current) {
      // Fade the soft shadows before switching them off, so that nobody sees them go.
      const c = soft.current.configuration, step = dt * 3, left = (g.pacer.soft ? SOFT : 0) - c.intensity;
      if (left) c.intensity += Math.max(-step, Math.min(step, left));
      soft.current.enabled = c.intensity > 0;
    }
    if (ready) return;
    // Behind the loading screen, draw everything once: otherwise each thing freezes the race when it first comes into view.
    if (warm.current++ < 2) restore.current = g.showAll();
    else set({ ready: true });
  });

  const clean = useMemo(guard, []);
  useEffect(() => () => clean.dispose(), [clean]);

  // Glow is blurred anyway, so finding the bright spots at half the size looks the same and costs a quarter.
  useEffect(() => { if (glow.current) glow.current.luminancePass.resolution.scale = 0.5; }, [quality]);

  // The composer stays on at every setting, because switching it off would make the browser rebuild every shader.
  return (
    <EffectComposer multisampling={0} enableNormalPass={false}>
      {quality === 'high' ? <N8AO ref={soft as never} aoRadius={1.1} distanceFalloff={0.8} intensity={SOFT} halfRes quality="performance" /> : <></>}
      <primitive object={clean} />
      {quality !== 'low' ? <Bloom ref={glow} intensity={0.35} luminanceThreshold={1.4} luminanceSmoothing={0.3} mipmapBlur /> : <></>}
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <Vignette offset={0.32} darkness={0.42} />
      {quality !== 'low' ? <SMAA /> : <></>}
    </EffectComposer>
  );
}

export function World({ onReady }: { onReady: (g: Game) => void }) {
  const meter = useRef<HTMLParagraphElement>(null), [measure] = useState(() => new URLSearchParams(location.search).has('fps'));
  const [supported] = useState(() => {
    try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; }
  });
  useEffect(() => {
    if (!supported) set({ error: 'This browser cannot draw 3D graphics. Turn on hardware acceleration in its settings, or try another browser.' });
  }, [supported]);
  if (!supported) return null;
  return (
    <>
      <Canvas
        className="world" aria-hidden shadows={{ type: THREE.PCFShadowMap }} dpr={[0.75, DPR.high]}
        gl={{ antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance', toneMapping: THREE.ACESFilmicToneMapping }}
        camera={{ fov: 50, near: 0.2, far: 1300, position: [0, 2, -6] }}
      >
        <Runner onReady={onReady} />
        {measure && <Meter out={meter} />}
      </Canvas>
      {measure && <p className="meter" ref={meter} />}
    </>
  );
}
