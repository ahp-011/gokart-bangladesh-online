import * as THREE from 'three';
import { Client } from '@/net/client';
import type { Grid } from '@/net/protocol';
import { Sync } from '@/net/sync';
import { NO_INPUT } from '@/sim/kart';
import { LIVERIES } from '@/sim/liveries';
import { cleanModel } from '@/sim/models';
import { COUNTDOWN, Race, STEP, cleanLaps, type Snap } from '@/sim/race';
import { TRACK, at } from '@/sim/track';
import type { LevelId } from '@/sim/levels';
import type { Assets } from './assets';
import { Sound } from './audio';
import { Effects } from './effects';
import { HAZE, buildGround } from './ground';
import { buildHurdles } from './hurdles';
import { read, type Action } from './input';
import { Pacer } from './pacer';
import { nameTag } from './nameTag';
import { buildKart, type KartModel } from './kartModel';
import { buildScenery } from './scenery';
import { SUN, shiver, steady } from './steady';
import { get, set, type Quality, type View } from './store';
import { buildTrees, setGround } from './trees';

interface Pose { x: number; y: number; z: number; h: number }
const VIEWS: View[] = ['chase', 'close', 'onboard'];
const lerpAngle = (a: number, b: number, t: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;

/** Owns the 3D world and connects the race simulation to the screen, the controls and the speakers. */
export class Game {
  readonly sun = new THREE.DirectionalLight('#fff1dc', 3.6);
  readonly sound = new Sound();
  race: Race;
  /** Livery index and driver's name for each kart. */
  liveries: number[] = [];
  /** Kind of kart each driver has, an index into MODELS. */
  models: number[] = [];
  names: string[] = [];
  /** The player's kart. */
  me = 0;
  readonly pacer = new Pacer();
  readonly client: Client;
  /** Set during a race with friends, which the server runs. */
  private net: Sync | null = null;
  private news: { s: Snap; m?: number } | null = null;
  /** How far each kart is drawn from where it is, while a correction from the server fades out. */
  private drift: Pose[] = [];
  private karts: KartModel[] = [];
  /** One model per livery and kind of kart, kept between races. */
  private garage = new Map<string, KartModel>();
  private tags: { sprite: THREE.Sprite; id: number }[] = [];
  private kartRoot = new THREE.Group();
  private prev: Pose[] = [];
  private roll: number[] = [];
  private lean: { roll: number; pitch: number; speed: number }[] = [];
  private owed = 0;
  private time = 0;
  private hudTimer = 0;
  private lampState = -1;
  private camHeading = 0;
  private shake = 0;
  private shots = 0;
  private saved = false;
  private finishedAt = 0;
  private effects = new Effects();
  private hurdles = buildHurdles();
  private scenery = buildScenery();
  private trees: ReturnType<typeof buildTrees>;
  private sky: THREE.Mesh;
  private tufts: THREE.Object3D | undefined;

  constructor(assets: Assets, private scene: THREE.Scene) {
    const ground = buildGround(assets.textures);
    setGround((ground.children[0] as THREE.Mesh).geometry);
    this.trees = buildTrees(assets.trees, assets.bush);
    this.tufts = ground.getObjectByName('tufts');
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1000, 48, 24).scale(-1, 1, 1), new THREE.MeshBasicMaterial({ map: assets.sky, fog: false, depthWrite: false }));
    this.sky.renderOrder = 4; // last, so that only the sky in view costs anything
    this.scene.environment = assets.env;
    this.scene.environmentIntensity = 0.66;
    this.scene.fog = new THREE.Fog(HAZE, 180, 1250);
    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sky, this.sun, this.sun.target, ground, this.scenery.group, this.hurdles.group, this.trees.group, this.effects.group, this.kartRoot);
    this.race = this.newRace(get().level, true);
    this.client = new Client({
      go: (g) => this.together(g), snap: (s, m) => { this.news = { s, m }; },
      lobby: () => this.idle('friends'), out: () => { if (get().online) this.idle('friends'); }, room: () => this.preview(),
    });
  }

  /** Demo races have no human driver and run behind the menu. */
  private newRace(level: LevelId, demo: boolean) {
    const mine = get().livery, karts = [mine, ...LIVERIES.map((_, i) => i).filter((i) => i !== mine)];
    this.net = null;
    this.setOut(new Race(level, demo ? [] : [0], { laps: cleanLaps(get().laps) }), karts, karts.map((l) => LIVERIES[l].driver), 0, 0, karts.map((_, i) => (i ? 0 : get().model)));
    if (demo) for (let i = 0; i < 9 / STEP; i++) this.race.step();
    return this.race;
  }

  private setOut(race: Race, liveries: number[], names: string[], me: number, tagged: number, models: number[]) {
    Object.assign(this, { race, liveries, names, me, models });
    this.karts = liveries.map((l, i) => {
      const key = `${l} ${models[i]}`;
      let k = this.garage.get(key);
      if (!k) this.garage.set(key, (k = buildKart(LIVERIES[l], false, models[i])));
      k.driver.forEach((d) => { d.visible = true; });
      return k;
    });
    this.tags.forEach(({ sprite }) => { sprite.removeFromParent(); sprite.material.map?.dispose(); sprite.material.dispose(); });
    this.kartRoot.clear();
    this.kartRoot.add(...this.karts.map((k) => k.root));
    this.tags = names.slice(0, tagged).map((n, id) => ({ sprite: nameTag(n), id })).filter((t) => t.id !== me);
    this.tags.forEach((t) => this.karts[t.id].root.add(t.sprite));
    this.prev = race.karts.map((k) => ({ x: k.x, y: k.y, z: k.z, h: k.heading }));
    this.drift = race.karts.map(() => ({ x: 0, y: 0, z: 0, h: 0 }));
    this.roll = race.karts.map(() => 0);
    this.lean = race.karts.map(() => ({ roll: 0, pitch: 0, speed: 0 }));
    this.owed = 0; this.lampState = -1; this.saved = false; this.shake = 0; this.news = null;
    this.camHeading = race.karts[me].heading;
    this.effects.clear();
    this.hurdles.show(race.level.id);
    this.lighten();
  }

  /** Between races is the time to drop a graphics effect, if this computer needs it. */
  private lighten() {
    const { autoQuality, quality } = get();
    if (!this.pacer.heavy || !autoQuality || quality === 'low') return;
    this.pacer.reset();
    set({ quality: quality === 'high' ? 'medium' : 'low' });
  }

  /** Draws everything there is for one frame, in view or not, and returns a way to undo that. */
  showAll() {
    const was: [THREE.Object3D, boolean, boolean][] = [];
    this.scene.traverse((o) => { was.push([o, o.visible, o.frustumCulled]); o.visible = true; o.frustumCulled = false; });
    return () => was.forEach(([o, v, f]) => { o.visible = v; o.frustumCulled = f; });
  }

  start() {
    this.sound.start(get().volume);
    this.newRace(get().level, false);
    set({ screen: 'race', online: false, results: [], record: { lap: false, race: false }, hud: null });
  }
  /** A race with friends begins, or carries on after the connection came back. */
  private together(g: Grid) {
    if (g.me < 0) return;
    this.sound.start(get().volume);
    const net = new Sync(g, this.client.send);
    // Someone with an older copy of the game does not say which kind of kart they drive.
    this.setOut(net.race, g.karts, g.names, g.me, g.humans, g.karts.map((_, i) => cleanModel(g.models?.[i])));
    this.net = net;
    set({ screen: 'race', online: true, level: g.level, results: [], record: { lap: false, race: false }, hud: null });
  }
  menu() { if (get().room) this.client.leave(); this.idle('menu'); }
  private idle(screen: 'menu' | 'friends') { this.sound.silence(); this.newRace(get().level, true); set({ screen, online: false, hud: null }); }
  /** Shows the chosen level and kart behind the menu. */
  preview() {
    const { screen, room, level, livery, model } = get();
    if (screen !== 'menu' && screen !== 'friends') return;
    if (screen === 'friends' && room && room.level !== level) set({ level: room.level });
    if (this.race.level.id !== get().level || this.liveries[0] !== livery || this.models[0] !== model) this.newRace(get().level, true);
  }
  resume() { this.sound.start(get().volume); set({ screen: 'race' }); }

  /** The player has crossed the line for the last time. With friends, the server has the last word. */
  private get over() { return this.net ? this.net.finish !== null : this.race.timing[this.me].finish !== null; }

  act = (a: Action) => {
    const { screen, view } = get();
    if (a === 'away') {
      // Friends race on without you, so let go of the controls; on your own, everything waits.
      if (this.net) { this.net.control(NO_INPUT); if (this.net.free) this.net.step(); return; }
      a = 'pause';
    }
    if (a === 'pause') {
      if (screen === 'race') { if (!this.net) this.sound.silence(); set({ screen: 'paused' }); } else if (screen === 'paused') this.resume();
    } else if (screen !== 'race') return;
    else if (a === 'view') set({ view: VIEWS[(VIEWS.indexOf(view) + 1) % VIEWS.length] });
    else if (a === 'reset' && this.race.time > 0) {
      if (this.net) return this.net.reset();
      this.race.reset(0);
      const k = this.race.karts[0];
      this.prev[0] = { x: k.x, y: k.y, z: k.z, h: k.heading };
      this.camHeading = k.heading;
    }
  };

  setQuality(q: Quality) {
    if (this.tufts) this.tufts.visible = q !== 'low';
    const size = q === 'high' ? 2048 : 1024, s = this.sun.shadow, r = q === 'high' ? 42 : 32;
    if (s.mapSize.x !== size) { s.mapSize.set(size, size); s.map?.dispose(); s.map = null; }
    Object.assign(s.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 160 });
    s.camera.updateProjectionMatrix();
  }

  /** `refresh` is the time between two refreshes of the screen, which the graphics try to keep up with. */
  update(dt: number, camera: THREE.PerspectiveCamera, height: number, refresh = 1 / 60) {
    const { screen, quality, autoQuality, ready } = get(), { net } = this, idle = screen === 'menu' || screen === 'friends';
    if (ready && screen !== 'paused' && !document.hidden && autoQuality) this.pacer.frame(dt, refresh); else this.pacer.pause();
    if (!autoQuality) this.pacer.reset();
    if (idle) this.lighten();
    // A long gap means the tab was hidden or the page stalled: skip it rather than race to catch up. With friends the
    // race does not wait, so even a slow computer has to keep up.
    dt = Math.min(dt, net ? 0.4 : 0.1);
    if (screen !== 'paused' || net) {
      this.time += dt;
      const input = idle ? NO_INPUT : read(this.act);
      if (net) {
        net.control(screen === 'race' ? input : NO_INPUT);
        if (this.news) this.hear(net, this.news);
      } else if (screen === 'race') this.race.inputs.set(0, input);
      this.owed += dt * (net?.rate ?? 1);
      let hit = 0;
      while (this.owed >= STEP) {
        this.owed -= STEP;
        this.remember();
        if (net && !net.free) continue;
        if (net) net.step(); else this.race.step();
        this.race.karts.forEach((k, i) => { this.roll[i] += k.speed * STEP; });
        hit = Math.max(hit, this.race.karts[this.me].hit);
      }
      const fade = Math.exp(-9 * dt);
      this.drift.forEach((d) => { d.x *= fade; d.y *= fade; d.z *= fade; d.h *= fade; });
      if (!idle && hit > 1.2) { this.sound.hit(hit); this.shake = Math.min(1, this.shake + hit / 10); }
      this.effects.update(this.race.karts, dt, height, camera.fov);
      this.hurdles.update(this.race, dt);
      this.scenery.update(this.time, camera);
      this.lights(screen);
    } else read(this.act);
    this.poseKarts(dt, screen === 'paused' && !net);
    this.moveCamera(camera, dt, idle);
    this.sky.position.copy(camera.position);
    this.trees.update(camera.position, quality === 'high' ? 1.2 : quality === 'medium' ? 0.8 : 0.45);
    // Names stay readable from afar.
    this.tags.forEach(({ sprite, id }) => { const h = 0.036 * Math.max(9, Math.min(70, camera.position.distanceTo(this.karts[id].root.position))); sprite.scale.set(h * sprite.userData.wide, h, 1); });
    if (screen === 'race' || screen === 'results' || (screen === 'paused' && net)) this.sound.update(this.race.karts[this.me], this.race.karts, this.race.level.topSpeed, true);
    this.hudTimer -= dt;
    if (this.hudTimer <= 0 && !idle && (screen !== 'paused' || net)) { this.hudTimer = 0.05; this.publish(); }
  }

  /** Notes where every kart is, so that drawing can blend from here to the next step. */
  private remember() { this.race.karts.forEach((k, i) => { const p = this.prev[i]; p.x = k.x; p.y = k.y; p.z = k.z; p.h = k.heading; }); }

  private pose(i: number): Pose {
    const a = this.owed / STEP, k = this.race.karts[i], p = this.prev[i];
    return { x: p.x + (k.x - p.x) * a, y: p.y + (k.y - p.y) * a, z: p.z + (k.z - p.z) * a, h: lerpAngle(p.h, k.heading, a) };
  }

  /** Takes in news from the server without any kart visibly jumping. */
  private hear(net: Sync, { s, m }: { s: Snap; m?: number }) {
    this.news = null;
    const was = this.race.karts.map((_, i) => this.pose(i));
    net.receive(s, m, () => this.remember());
    this.drift.forEach((d, i) => {
      const now = this.pose(i);
      d.x += was[i].x - now.x; d.y += was[i].y - now.y; d.z += was[i].z - now.z; d.h += lerpAngle(now.h, was[i].h, 1) - now.h;
      if (Math.hypot(d.x, d.z) > 6) Object.assign(d, { x: 0, y: 0, z: 0, h: 0 });
    });
  }

  private lights(screen: string) {
    const t = this.race.time, on = t < 0 ? Math.floor(((COUNTDOWN + t) / COUNTDOWN) * 5) + 1 : t < 2.5 ? 6 : 0;
    if (on === this.lampState) return;
    this.lampState = on;
    this.scenery.lamps.forEach((m, i) => {
      m.emissive.set(on === 6 ? '#16ff4a' : '#ff1a10');
      m.emissiveIntensity = on === 6 || i < on ? 7 : 0;
    });
    if ((screen === 'race' || screen === 'paused') && on === 6) this.sound.beep(1046, 0.7);
  }

  private poseKarts(dt: number, still: boolean) {
    this.race.karts.forEach((k, i) => {
      const m = this.karts[i], p = this.pose(i), d = this.drift[i], l = this.lean[i];
      m.root.position.set(p.x + d.x, p.y + d.y, p.z + d.z);
      m.root.rotation.y = -(p.h + d.h);
      m.animate(k.steer, this.roll[i] + k.speed * this.owed);
      if (still || dt <= 0) return;
      const accel = (k.speed - l.speed) / dt;
      l.speed = k.speed;
      const e = 1 - Math.exp(-9 * dt);
      l.roll += (Math.max(-1, Math.min(1, (k.yaw * k.speed) / 18)) * 0.05 - l.roll) * e;
      l.pitch += (Math.max(-1, Math.min(1, accel / 14)) * 0.03 - l.pitch) * e;
      const rough = k.surface === 'asphalt' || k.surface === 'oil' ? 0.0012 : k.surface === 'verge' ? 0.006 : 0.011;
      const v = Math.min(1, Math.abs(k.speed) / 14);
      // An idling single-cylinder engine shakes the whole chassis a little.
      const buzz = Math.sin(this.time * 95 + i) * 0.0012;
      m.chassis.rotation.set(l.roll * m.sway + shiver(this.time, i) * rough * v * 2.4, 0, l.pitch * m.sway + shiver(this.time, i + 9) * rough * v * 1.6);
      m.chassis.position.y = buzz + shiver(this.time, i + 17) * rough * v * 2;
    });
  }

  private moveCamera(cam: THREE.PerspectiveCamera, dt: number, idle: boolean) {
    const { view } = get(), me = this.karts[this.me], k = this.race.karts[this.me], p = me.root.position, heading = -me.root.rotation.y;
    const onboard = view === 'onboard' && !idle && !this.over;
    me.driver.forEach((d) => { d.visible = !onboard; });
    const look = new THREE.Vector3();
    let fov = 60, focus = p;
    if (idle) {
      // Swings slowly from side to side in front of the player's kart, which leads, so that a change of kart shows.
      const lead = p, t = this.time * 0.13, r = 6 + Math.sin(t * 1.7);
      this.camHeading = lerpAngle(this.camHeading, heading, 1 - Math.exp(-1.6 * dt));
      const s = this.camHeading + 0.95 * Math.sin(t * 1.5 + 0.7);
      cam.position.set(lead.x + Math.cos(s) * r, 1.25 + 0.5 * (1 + Math.sin(t * 0.8)), lead.z + Math.sin(s) * r);
      look.set(lead.x, 0.55, lead.z); fov = 42; focus = lead;
      cam.lookAt(look);
      // Leave room for the menu panel on the left.
      if (cam.aspect > 1.2) cam.rotateY(0.2);
    } else if (this.over) {
      const s = (this.time - this.finishedAt) * 0.35 + this.camHeading;
      cam.position.set(p.x + Math.cos(s) * 5.4, 1.7, p.z + Math.sin(s) * 5.4);
      look.set(p.x, 0.5, p.z); fov = 50; cam.lookAt(look);
      if (cam.aspect > 1.2) cam.rotateY(-0.22);
    } else if (onboard) {
      me.root.updateMatrixWorld(true);
      cam.position.copy(me.chassis.localToWorld(me.eyes.clone()));
      me.chassis.localToWorld(look.set(4, me.eyes.y - 0.34, 0));
      cam.up.set(0, 1, 0); cam.lookAt(look);
      cam.rotateZ(-k.yaw * 0.025);
      fov = 74 + 8 * Math.min(1, Math.abs(k.speed) / 30);
    } else {
      const spin = k.spin > 0 ? 0.6 : 7.5;
      this.camHeading = lerpAngle(this.camHeading, heading, 1 - Math.exp(-spin * dt));
      const close = view === 'close', back = close ? 2.5 : 3.7, up = close ? 1.25 : 1.75;
      const r = Math.min(1, Math.abs(k.speed) / 30);
      const c = Math.cos(this.camHeading), s = Math.sin(this.camHeading), b = back - 0.35 * r;
      cam.position.set(p.x - c * b, up + p.y * 0.5, p.z - s * b);
      look.set(p.x + c * 3.4, 0.62 + p.y * 0.4, p.z + s * 3.4);
      fov = (close ? 64 : 60) + 17 * r ** 1.4;
      cam.lookAt(look);
    }
    if (this.shake > 0.01 && !idle) {
      const m = this.shake * 0.09;
      cam.position.x += shiver(this.time, 1) * m; cam.position.y += shiver(this.time, 2) * m; cam.position.z += shiver(this.time, 3) * m;
    }
    this.shake *= Math.exp(-6 * dt);
    cam.near = onboard ? 0.05 : 0.2;
    cam.fov += (fov - cam.fov) * (this.shots++ < 2 ? 1 : 1 - Math.exp(-5 * dt));
    cam.updateProjectionMatrix();
    // Shadows cover the area in view.
    const ahead = cam.getWorldDirection(look).setY(0).normalize(), { camera: area, mapSize } = this.sun.shadow;
    this.sun.target.position.set(focus.x + ahead.x * 22, 0, focus.z + ahead.z * 22);
    steady(this.sun.target.position, SUN, (area.right - area.left) / mapSize.x);
    this.sun.position.copy(this.sun.target.position).addScaledVector(SUN, 80);
  }

  private publish() {
    const r = this.race, { me } = this, k = r.karts[me], t = r.timing[me], order = r.order(), was = get().hud;
    const lead = r.karts[order[0]];
    const count = r.time < 0 ? Math.ceil(-r.time) : r.time < 1 ? 0 : null;
    if (count !== null && count > 0 && count !== was?.count) this.sound.beep(523, 0.25);
    set({ hud: {
      kmh: Math.round(Math.abs(k.speed) * 3.6), place: order.indexOf(me) + 1, lap: Math.max(1, t.lap),
      time: t.finish ?? Math.max(0, r.time), lapTime: Math.max(0, r.time - t.lapStart), bestLap: t.laps.length ? Math.min(...t.laps) : null,
      count, wrongWay: r.wrongWay(me), offTrack: k.surface === 'sand', drifting: k.drifting && Math.abs(k.slip) > 1,
      order: order.map((id) => ({ id, gap: id === order[0] ? null : (lead.progress - r.karts[id].progress) / (r.level.topSpeed * 0.75) })),
      dots: r.karts.map((q): [number, number] => [q.x, q.z]),
    } });
    if (!this.over || t.finish === null) return;
    const bestLap = Math.min(...t.laps);
    if (!this.saved) {
      this.saved = true; this.finishedAt = this.time;
      const id = r.level.id, old = get().best[id], kind = r.laps === 6 ? 'race6' : 'race', time = old?.[kind] ?? Infinity;
      set({
        record: { lap: !old || bestLap < old.lap, race: t.finish < time },
        best: { ...get().best, [id]: { ...old, lap: Math.min(bestLap, old?.lap ?? Infinity), [kind]: Math.min(t.finish, time) } },
        screen: 'results',
      });
    }
    set({ results: order.map((id) => ({ id, time: r.timing[id].finish, bestLap: r.timing[id].laps.length ? Math.min(...r.timing[id].laps) : null })) });
  }

  dispose() {
    this.sound.close();
    this.client.close();
    this.scene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); });
    this.scene.clear();
  }
}

export const mapPath = `M${TRACK.points.filter((_, i) => i % 6 === 0).map((p) => `${p.x.toFixed(1)} ${p.z.toFixed(1)}`).join('L')}Z`;
export const mapBox = (() => {
  const xs = TRACK.points.map((p) => p.x), zs = TRACK.points.map((p) => p.z), x = Math.min(...xs) - 14, z = Math.min(...zs) - 14;
  return `${x.toFixed(0)} ${z.toFixed(0)} ${(Math.max(...xs) + 14 - x).toFixed(0)} ${(Math.max(...zs) + 14 - z).toFixed(0)}`;
})();
export const startLine = (() => { const p = at(0); return { x: p.x, z: p.z }; })();
