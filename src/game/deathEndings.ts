// Ölüm sonları: morg fırını (tek oyunculu), testere (co-op erken), benzin (co-op geç)
import * as THREE from 'three';
import type { AudioEngine } from '../audio/AudioEngine';
import { buildCharacter, type MonsterModel, type MonsterPose, type PlayerModel } from '../engine/models';
import type { PostFX } from '../engine/postfx';
import { DropFX, FireFX, MORGUE, buildJerrycan, buildMatch, buildMorgue, buildSaw, ropeRing, type LightBank } from '../engine/deathSets';
import type { Shot } from './cinematic';

export interface DeathCtx {
  scene: THREE.Scene; camera: THREE.PerspectiveCamera; monster: MonsterModel; audio: AudioEngine; fx: PostFX;
  victims: { id: string; name: string; char: number }[];   // yerdeki herkes (sen dahil)
  myId: string;
  fuelCenter: THREE.Vector3;                                // kazan dairesinde boş bir nokta
  setSplat(v: number): void;
  bank: LightBank;
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const M = (x: number, y: number, z: number) => V(x, y, z).add(MORGUE);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const ease = (k: number) => k * k * (3 - 2 * k);
const _v = new THREE.Vector3();
const CHAR = new THREE.Color('#120a06');

/** kamera yerleştir (titreme + yalpa) */
function cam(c: THREE.PerspectiveCamera, pos: THREE.Vector3, look: THREE.Vector3, fov = 60, shake = 0, roll = 0) {
  c.position.set(pos.x + (Math.random() - 0.5) * shake * 0.05, pos.y + (Math.random() - 0.5) * shake * 0.05, pos.z + (Math.random() - 0.5) * shake * 0.05);
  const f = _v.subVectors(look, pos).normalize();
  c.up.set(0, 1, 0).applyAxisAngle(f, roll);
  c.lookAt(look); c.up.set(0, 1, 0);
  if (c.fov !== fov) { c.fov = fov; c.updateProjectionMatrix(); }
}
/** canavarı yerleştir ve oynat */
function mon(m: MonsterModel, t: number, dt: number, x: number, z: number, yaw: number, speed = 0, agitated = false, scare = false, pose?: MonsterPose) {
  m.group.visible = true; m.group.position.set(x, 0, z); m.group.rotation.set(0, yaw, 0);
  m.update(t, dt, speed, agitated, scare, false, pose);
}
const yawTo = (fx: number, fz: number, tx: number, tz: number) => Math.atan2(tx - fx, tz - fz);
/** elin dünya konumu ve canavarın baktığı yön */
function handPos(m: MonsterModel, out = new THREE.Vector3()) { m.group.updateMatrixWorld(true); return (m.hand ?? m.group).getWorldPosition(out); }

/** yatan / bağlı oyuncu bedenleri */
function makeDoll(char: number, scene: THREE.Scene): PlayerModel {
  const d = buildCharacter(char); d.flash.intensity = 0; scene.add(d.group);
  return d;
}
/** sırtüstü yatır: baş yönü yaw ile (-Z'ye bakan baş) */
function supine(d: PlayerModel, p: THREE.Vector3, yaw: number) {
  d.group.position.set(p.x, p.y + 0.2, p.z); d.group.rotation.set(0, yaw, Math.PI);
}

export function deathShots(variant: 'morgue' | 'saw' | 'fuel', c: DeathCtx): Shot[] {
  const { camera, monster, audio: a, fx, scene } = c;
  const me = c.victims.find((v) => v.id === c.myId) ?? c.victims[0];
  const others = c.victims.filter((v) => v !== me);
  const black = (v: number) => fx.set('uBlack', v);
  const flash = (r: number, g: number, b: number, v: number) => { fx.flashColor(r, g, b); fx.set('uFlash', v); };
  let set: ReturnType<typeof buildMorgue> | null = null;
  const morgue = () => (set ??= (() => { const s = buildMorgue(c.bank); scene.add(s.root); return s; })());
  let fire: FireFX | null = null; const getFire = () => (fire ??= new FireFX(scene, 0.42, c.bank));
  let fireS: FireFX | null = null; const getFireS = () => (fireS ??= new FireFX(scene, 0.2, c.bank));
  let blood: DropFX | null = null; const getBlood = () => (blood ??= new DropFX(scene, '#4a0405', 0.05, true));
  let fuel: DropFX | null = null; const getFuel = () => (fuel ??= new DropFX(scene, '#a89048', 0.03, true, 0.7));
  const tick = (dt: number, t: number) => { set?.update(t); fire?.update(dt, t); fireS?.update(dt, t); blood?.update(dt); fuel?.update(dt); };
  // dekor ve alevleri en başta (kararmış ekranda) kur, sonra derlensin
  if (variant === 'morgue') { getFireS(); getFire(); }   // önce alev ışıkları (telefonda havuz küçük)
  if (variant !== 'fuel') morgue();
  if (variant === 'morgue') { getFire(); getFireS(); } else if (variant === 'fuel') getFire();
  const titleShot = (title: string, sub?: string): Shot => ({ dur: 4.2, black: true, title, sub: sub ?? 'Gece yeniden başlıyor...', sfx: ['boom', 'droneOff'], act: (_k, dt, t) => { tick(dt, t); flash(0, 0, 0, 0); c.setSplat(0); } });

  // ==================================================================
  if (variant === 'morgue') {
    const monL = (t: number, dt: number, x: number, z: number, yaw: number, speed = 0, agitated = false, scare = false, pose?: MonsterPose) => mon(monster, t, dt, x + MORGUE.x, z + MORGUE.z, yaw, speed, agitated, scare, pose);
    const doll = makeDoll(me.char, scene); doll.group.visible = false;
    for (let i = 0; i < 12; i++) doll.update(0.1, false, false, false, true, 0);
    let dragT = 0, screamT = 0, clanged = false;
    return [
      { dur: 2.6, black: true, title: 'GÖZLERİN KARARDI', type: true, sfx: ['heartbeat', 'drone'] },
      { // sürüklenme: sırtüstü, ayaklarından çekiliyorsun
        dur: 6.5, hidePlayers: true, caption: others.length ? 'Gözlerini açtığında... seni bacağından sürüklüyordu. Diğerlerini çoktan götürmüştü.' : 'Gözlerini açtığında... bir şey seni bacağından sürüklüyordu.',
        act: (k, dt, t) => {
          morgue(); tick(dt, t);
          const z = lerp(15.2, 7, k), bob = Math.sin(t * 7) * 0.025;
          monL(t, dt, 0.05, z - 1.75, Math.PI, 1.0, false, false, { name: 'drag' });
          cam(camera, M(0.12, 0.3 + bob, z), M(0, 1.75 - k * 0.3, z - 2.6), 68, 0.4, Math.sin(t * 3.5) * 0.12);
          // göz kırpma: açılıyor, ara ara kararıyor
          const blink = k < 0.15 ? 1 - k / 0.15 : (Math.abs(k - 0.48) < 0.04 || Math.abs(k - 0.8) < 0.03) ? 0.95 : 0.12;
          black(blink);
          dragT -= dt; if (dragT <= 0) { dragT = 0.55; a.drag(); }
        },
      },
      { // morga giriş: tavan lambaları geçiyor, dönüp sana bakıyor
        dur: 4.5, hidePlayers: true, caption: 'Morg. Fırının ağzı açıktı.',
        act: (k, dt, t) => {
          tick(dt, t);
          const z = lerp(7, 1.6, Math.min(1, k * 1.3));
          const mz = z - 1.75;
          const stop = k > 0.7;
          monL(t, dt, 0.05, mz, stop ? yawTo(0.05, mz, 0.1, z) : Math.PI, stop ? 0 : 1.0, stop, false, stop ? undefined : { name: 'drag' });
          cam(camera, M(0.12, 0.3, z), M(0, lerp(2.6, 1.9, k), z - 1.6), 70, 0.3, Math.sin(t * 3) * 0.1);
          black(Math.abs(k - 0.35) < 0.03 ? 0.9 : 0.1);
          dragT -= dt; if (!stop && dragT <= 0) { dragT = 0.55; a.drag(); }
          if (k > 0.7 && k - dt / 4.5 <= 0.7) a.snarl();
        },
      },
      { // geniş plan: tepside canlı canlı, kıpırdıyorsun
        dur: 5.0, hidePlayers: true, caption: 'Canlıydın. Bunu biliyordu.', sfx: ['heartbeat'],
        act: (k, dt, t, started) => {
          tick(dt, t);
          const s = morgue();
          if (started) { a.fire(5, 0.25); a.humanScream({ female: me.char === 0, dur: 1.5, vol: 0.35 }); s.tray.position.set(0, 0.8, -4.9); s.ovenDoor.position.y = 2.05; }
          const f = getFire(); f.emitters = [-6.8, -7.3, -7.8, -8.3].flatMap((zz) => [M(-0.4, 0.8, zz), M(0.4, 0.8, zz)]).map((p) => ({ c: p, r: 0.05, rate: 10 })); f.intensity = 0.25;
          doll.group.visible = true; supine(doll, M(0, 0.82, -4.9), 0);
          doll.update(dt, Math.sin(t * 2) > 0.2, false, false, true, 0);
          monL(t, dt, 0.85, -4.3, yawTo(0.85, -4.3, 0, -4.8), 0, true, false, { name: 'push' });
          cam(camera, M(lerp(3.4, 3.0, k), 1.85, lerp(-0.8, -1.4, k)), M(0, 1.0, -5.3), 52, 0.1);
          black(0); flash(1, 0.45, 0.1, 0.04 + Math.random() * 0.03);
        },
      },
      { // bakış açın: tepsiyle fırına itiliyorsun
        dur: 4.2, hidePlayers: true,
        act: (k, dt, t, started) => {
          tick(dt, t);
          const s = morgue();
          if (started) { a.humanScream({ female: me.char === 0, dur: 2.4, vol: 0.5, agony: true }); a.clang(); }
          const tz = lerp(-4.9, -7.0, ease(k));
          s.tray.position.z = tz; doll.group.visible = false; s.lampScale = 1 - ease(k) * 0.85;
          getFire().intensity = 0.3 + k * 0.3;
          monL(t, dt, 0.55, lerp(-4.0, -5.0, k), Math.PI + 0.35, 0, true, k > 0.55, { name: 'lean' });
          cam(camera, M(0, 1.05, tz + 0.95), M(0, 0.95, tz - 2.5), 62, 0.6, Math.sin(t * 9) * 0.05);
          flash(1, 0.45, 0.1, 0.06 + k * 0.08);
        },
      },
      { // içeriden: kapak iniyor, aralıktan yüzü
        dur: 2.8, hidePlayers: true,
        act: (k, dt, t) => {
          tick(dt, t);
          const s = morgue();
          s.ovenDoor.position.y = lerp(2.05, 1.13, Math.min(1, k / 0.65)); s.lampScale = k > 0.65 ? 0 : 0.15;
          if (k > 0.65 && !clanged) { clanged = true; a.clang(); a.boom(0.6); }
          monL(t, dt, 0.1, -4.7, Math.PI, 0, true, true, { name: 'lean' });
          cam(camera, M(0, 1.05, -7.3), M(0, 1.15, -4.5), 55, k > 0.65 ? 1.2 : 0.3);
          getFire().intensity = 0;
          const fs = getFireS(); fs.emitters = [-6.6, -6.9, -7.2].flatMap((zz) => [M(-0.42, 0.8, zz), M(0.42, 0.8, zz)]).map((p) => ({ c: p, r: 0.02, rate: 12 })); fs.intensity = 0.4;
          flash(1, 0.4, 0.08, 0.05);
        },
      },
      { // ateş
        dur: 5.2, hidePlayers: true, sfx: ['scream'],
        act: (k, dt, t, started) => {
          tick(dt, t);
          if (started) { a.whoosh(); a.fire(5.5, 1); }
          screamT -= dt; if (screamT <= 0 && k < 0.75) { screamT = 0.8 + Math.random() * 0.5; a.humanScream({ female: me.char === 0, dur: 1.3 + Math.random() * 0.6, vol: 0.6, agony: true, pitch: 1 + Math.random() * 0.15 }); }
          monster.group.visible = false;
          const f = getFireS(); morgue().lampScale = 0;
          f.emitters = [-6.3, -6.55, -6.8, -7.05, -7.3].flatMap((zz) => [M(-0.42, 0.8, zz), M(0.42, 0.8, zz), M(0, 0.8, zz)]).map((p) => ({ c: p, r: 0.06 + k * 0.1, rate: 90 }));
          f.intensity = Math.min(1.3, k * 4);
          cam(camera, M(0, 1.0, -7.45), M(0, 1.2 + Math.sin(t * 2) * 0.08, -6.0), 66, 1.6, Math.sin(t * 11) * 0.08);
          flash(1, 0.42, 0.08, Math.min(0.3, k * 0.9) * (0.8 + Math.random() * 0.2));
          black(k > 0.6 ? (k - 0.6) / 0.4 : 0);
        },
      },
      titleShot('YAKILDIN'),
    ];
  }

  // ==================================================================
  if (variant === 'saw') {
    const n = Math.min(4, c.victims.length);
    const order = c.victims.slice(0, n);
    const myI = Math.max(0, order.indexOf(me));
    const s0 = morgue();
    const dolls = order.map((v, i) => { const d = makeDoll(v.char, scene); for (let j = 0; j < 12; j++) d.update(0.1, false, false, false, true, 0); supine(d, s0.tables[i], Math.PI); return d; });
    const vi = myI === 0 ? 1 : 0;           // ilk kurban (sen değil)
    const victim = order[vi];
    const saw = buildSaw(); scene.add(saw.group);
    const holdSaw = (k: number, t: number, dt: number) => {
      const hp = handPos(monster);
      saw.group.position.copy(hp).add(V(0, -0.05, 0));
      saw.group.rotation.set(0, monster.group.rotation.y + Math.PI / 2, 0);
      saw.blade.rotation.z -= dt * (12 + k * 40);
      void t;
    };
    const struggle = (dt: number, t: number, hard: number[] = []) => dolls.forEach((d, i) => { d.update(dt, Math.sin(t * (2 + i) + i) > (hard.includes(i) ? -0.8 : 0.3), false, false, true, 0); d.group.rotation.y = Math.PI + (hard.includes(i) ? (Math.random() - 0.5) * 0.12 : 0); });
    const tbl = (i: number) => s0.tables[i];
    let screamT = 0;
    return [
      { dur: 2.4, black: true, title: 'AYAKTA KİMSE KALMADI', type: true, sfx: ['drone', 'heartbeat'] },
      { // geniş plan: masalara bağlısınız, elinde testereyle geliyor
        dur: 5.5, hidePlayers: true, caption: 'Uyandığınızda otopsi masalarına kayışla bağlanmıştınız.',
        act: (k, dt, t, started) => {
          tick(dt, t); if (started) a.saw(5.5);
          const mx = lerp(-4.0, tbl(vi).x - MORGUE.x - 0.0, k);
          mon(monster, t, dt, MORGUE.x + mx, MORGUE.z + 1.75, Math.PI / 2, 1.1, true, false, { name: 'saw', k: 0.2 });
          holdSaw(0.3, t, dt); struggle(dt, t);
          cam(camera, M(lerp(0.4, 1.4, k), 2.5, 4.3), M(-0.5, 0.8, 0), 58, 0.05);
          screamT -= dt; if (screamT <= 0) { screamT = 1.6; const v = order[Math.floor(Math.random() * order.length)]; a.humanScream({ female: v.char === 0, dur: 1.1, vol: 0.25 }); }
        },
      },
      { // bakış açın: yanındaki masada testereyi kaldırıyor
        dur: 4.0, hidePlayers: true, caption: `Testerenin sesi... önce ${victim.name}.`,
        act: (k, dt, t, started) => {
          tick(dt, t); if (started) a.saw(4.0);
          const v = tbl(vi);
          mon(monster, t, dt, v.x, v.z + 1.4, Math.PI, 0, true, false, { name: 'saw', k: ease(k) });
          holdSaw(0.6, t, dt); struggle(dt, t, [vi, myI]);
          const m = tbl(myI);
          cam(camera, V(m.x, m.y + 0.38, m.z + 0.85), V(v.x, 1.4 + k * 0.6, v.z + 0.6), 66, 0.15, 0.2);
        },
      },
      { // kesiş: kan fışkırır (testere masanın kenarının altında kalır)
        dur: 3.2, hidePlayers: true,
        act: (k, dt, t, started) => {
          tick(dt, t);
          const v = tbl(vi);
          if (started) { a.saw(3.2, 0.7); getBlood().floorY = 0; }
          const down = k < 0.22 ? 1 - k / 0.22 : 0.05 + Math.sin(t * 18) * 0.05;
          mon(monster, t, dt, v.x, v.z + 1.15, Math.PI, 0, true, k > 0.4, { name: 'saw', k: down });
          holdSaw(1, t, dt); struggle(dt, t, k > 0.2 ? [vi, myI] : [myI]);
          if (k > 0.22 && k < 0.85) {
            getBlood().spray(V(v.x + (Math.random() - 0.5) * 0.2, v.y + 0.25, v.z + 0.2), V((Math.random() - 0.5) * 0.6, 1.2, 0.5), 9, 3.2, 0.9);
            if (k - dt / 3.2 <= 0.22) { a.splatter(); a.humanScream({ female: victim.char === 0, dur: 2.6, vol: 0.75, agony: true }); }
          }
          cam(camera, V(v.x - 1.5, 1.25, v.z - 0.6), V(v.x, 1.1, v.z + 0.25), 50, k > 0.22 ? 1.4 : 0.2);
          c.setSplat(k > 0.25 ? Math.min(0.6, (k - 0.25) * 2) : 0);
          flash(0.6, 0, 0, k > 0.22 && k < 0.3 ? 0.35 : 0);
        },
      },
      { // sıra sende: kan damlıyor, sana dönüyor
        dur: 3.4, hidePlayers: true, caption: 'Sıra sende.',
        act: (k, dt, t, started) => {
          tick(dt, t); if (started) a.saw(3.4);
          const v = tbl(vi), m = tbl(myI);
          const x = lerp(v.x, m.x, ease(k)), z = m.z + 1.3;
          mon(monster, t, dt, x, z, Math.PI, k < 0.8 ? 1.2 : 0, true, k > 0.75, { name: 'saw', k: 0.3 + k * 0.7 });
          holdSaw(0.7, t, dt); struggle(dt, t, [myI]);
          cam(camera, V(m.x, m.y + 0.38, m.z + 0.85), V(x, 1.7, z), 70, 0.4, 0.15);
          c.setSplat(0.6 + k * 0.2);
          if (Math.random() < dt * 3) a.splatter();
        },
      },
      { // testere iner
        dur: 1.7, hidePlayers: true, sfx: ['scream'],
        act: (k, dt, t, started) => {
          tick(dt, t); if (started) { a.saw(1.7, 0.45); }
          const m = tbl(myI);
          mon(monster, t, dt, m.x, m.z + 1.1, Math.PI, 0, true, true, { name: 'saw', k: 1 - ease(Math.min(1, k * 2)) * 0.9 });
          holdSaw(1, t, dt);
          const sp = saw.group.position; cam(camera, V(m.x, m.y + 0.38, m.z + 0.85), V(lerp(m.x, sp.x, 0.7), lerp(2.0, sp.y, 0.7), lerp(m.z + 1.1, sp.z, 0.7)), 74, 2.5, (Math.random() - 0.5) * 0.3);
          c.setSplat(Math.min(1, 0.8 + k));
          flash(0.7, 0, 0, Math.random() * 0.5);
          if (k > 0.45) { getBlood().spray(V(m.x, m.y + 0.5, m.z + 0.9), V(0, 1, -0.2), 12, 3.5, 1.2); }
          black(k > 0.55 ? 1 : 0);
        },
      },
      titleShot('HEPİNİZİ PARÇALADI'),
    ];
  }

  // ==================================================================
  // benzin: kazan dairesinde birbirinize bağlısınız
  const C = c.fuelCenter.clone();
  const n = c.victims.length;
  const dolls = c.victims.map((v, i) => {
    const d = makeDoll(v.char, scene);
    const a0 = (i / n) * Math.PI * 2;
    const r = n === 1 ? 0 : 0.32;
    d.group.position.set(C.x + Math.sin(a0) * r, 0, C.z + Math.cos(a0) * r);
    d.group.rotation.y = a0 + Math.PI;   // sırt sırta, yüzler dışarı
    for (let j = 0; j < 8; j++) d.update(0.1, false, false, false, false, 0);
    return d;
  });
  const ropes = [0.95, 1.25, 0.6].map((h) => { const r = ropeRing(0.32 + 0.22); r.position.set(C.x, h, C.z); scene.add(r); return r; });
  void ropes;
  const can = buildJerrycan(); scene.add(can); can.visible = false;
  const mt = buildMatch(c.bank); scene.add(mt.group); mt.group.visible = false;
  const spout = new THREE.Vector3();
  let screamT = 0;
  const struggle = (dt: number, t: number, hard = false) => dolls.forEach((d, i) => {
    d.update(dt, false, false, false, false, 0);
    d.group.rotation.z = Math.sin(t * (5 + i) + i) * (hard ? 0.08 : 0.025);
  });
  const myD = dolls[Math.max(0, c.victims.indexOf(me))];
  const myLook = () => { const p = myD.group.position; const ry = myD.group.rotation.y; return { pos: V(p.x - Math.sin(ry) * 0.32, 1.62, p.z - Math.cos(ry) * 0.32), fwd: V(-Math.sin(ry), 0, -Math.cos(ry)) }; };
  // nokta yönü düzeltmesi: rotation.y = a0+PI → modelin önü -Z yerel; dünya önü (sin(ry+PI)...) — gözle ayarlı
  return [
    { dur: 2.4, black: true, title: 'AYAKTA KİMSE KALMADI', type: true, sfx: ['drone', 'heartbeat'] },
    { // geniş plan: birbirinize bağlısınız, bidonla geliyor
      dur: 5.2, hidePlayers: true, caption: 'Kendinize geldiğinizde birbirinize iple bağlanmıştınız.',
      act: (k, dt, t) => {
        tick(dt, t); struggle(dt, t);
        const ang = -1.2 + k * 0.6;
        const mx = C.x + Math.sin(ang) * 2.4, mz = C.z + Math.cos(ang) * 2.4;
        mon(monster, t, dt, mx, mz, yawTo(mx, mz, C.x, C.z), 0.8, false, false, { name: 'pour', k: 0 });
        can.visible = true; handPos(monster, can.position); can.position.y -= 0.18; can.rotation.set(0, monster.group.rotation.y, 0);
        cam(camera, V(C.x + 3.2, 2.3, C.z + 2.6), V(C.x, 1.0, C.z), 55, 0.05);
        screamT -= dt; if (screamT <= 0) { screamT = 2; const v = c.victims[Math.floor(Math.random() * c.victims.length)]; a.humanScream({ female: v.char === 0, dur: 1, vol: 0.22 }); }
      },
    },
    { // benzini üstünüze döker, etrafınızda dolaşır
      dur: 6.0, hidePlayers: true, caption: 'Jeneratöre taşıdığınız benzin... şimdi üstünüzden akıyordu.',
      act: (k, dt, t, started) => {
        tick(dt, t); struggle(dt, t, true);
        if (started) { a.pour(C.x, C.z); setTimeout(() => a.pour(C.x, C.z), 2100); getFuel().floorY = 0.01; }
        const ang = -0.6 + k * Math.PI * 1.6;
        const mx = C.x + Math.sin(ang) * 1.05, mz = C.z + Math.cos(ang) * 1.05;
        mon(monster, t, dt, mx, mz, yawTo(mx, mz, C.x, C.z), 0.5, false, false, { name: 'pour', k: 1 });
        handPos(monster, can.position); can.position.y -= 0.05;
        can.rotation.set(-1.0, monster.group.rotation.y, 0);
        can.updateMatrixWorld(true); can.getObjectByName('spout')!.getWorldPosition(spout);
        const dir = V(C.x - spout.x, 0.2, C.z - spout.z).normalize();
        getFuel().spray(spout, dir, 6, 1.6, 0.25);
        // başlardan dökülen damlalar
        if (Math.random() < 0.6) getFuel().spray(V(C.x + (Math.random() - 0.5) * 0.6, 1.75, C.z + (Math.random() - 0.5) * 0.6), V(0, -0.2, 0), 2, 0.6, 0.6);
        const { pos } = myLook();
        cam(camera, k < 0.5 ? V(C.x - 2.6, 1.7, C.z + 1.4) : pos.clone().add(V(0, 0.05, 0)), k < 0.5 ? V(C.x, 1.2, C.z) : V(mx, 1.9, mz), k < 0.5 ? 50 : 70, 0.2);
      },
    },
    { // kibrit
      dur: 3.4, hidePlayers: true, caption: 'Bir kibrit.',
      act: (k, dt, t, started) => {
        tick(dt, t); struggle(dt, t, true); can.visible = false;
        const mx = C.x + 1.15, mz = C.z + 0.2;
        mon(monster, t, dt, mx, mz, yawTo(mx, mz, C.x, C.z), 0, true, k > 0.5, { name: 'match' });
        if (k > 0.25) { mt.group.visible = true; handPos(monster, mt.group.position); mt.group.position.y += 0.06; mt.light.intensity = 2 + Math.random(); mt.flame.scale.set(0.05, 0.08 + Math.random() * 0.02, 1); }
        if (started) setTimeout(() => a.match(), 850);
        cam(camera, V(C.x + 0.3, 1.45, C.z + 0.15), handPos(monster).add(V(0, -0.1, 0)), 46, 0.1);
      },
    },
    { // kibrit düşer
      dur: 1.6, hidePlayers: true,
      act: (k, dt, t) => {
        tick(dt, t); struggle(dt, t, true);
        monster.group.visible = true; monster.update(t, dt, 0, true, true, false, { name: 'match' });
        const h = handPos(monster);
        mt.group.position.set(lerp(h.x, C.x + 0.55, k), lerp(h.y, 0.02, k * k), lerp(h.z, C.z + 0.1, k)); mt.group.rotation.z += dt * 9;
        cam(camera, V(C.x + 0.2, 0.25, C.z + 1.2), V(C.x + 0.55, 0.3, C.z + 0.1), 50, 0.05);
      },
    },
    { // alev sarar
      dur: 5.8, hidePlayers: true, sfx: ['scream'],
      act: (k, dt, t, started) => {
        tick(dt, t); struggle(dt, t, true);
        if (started) { a.whoosh(); a.fire(5.8, 1); mt.group.visible = false; }
        screamT -= dt; if (screamT <= 0 && k < 0.8) { screamT = 0.45 + Math.random() * 0.4; const v = c.victims[Math.floor(Math.random() * c.victims.length)]; a.humanScream({ female: v.char === 0, dur: 1.2 + Math.random() * 0.8, vol: 0.55, agony: true, pitch: 0.95 + Math.random() * 0.2 }); }
        const f = getFire();
        const spread = Math.min(1, k * 3);
        f.emitters = [
          { c: V(C.x, 0.05, C.z), r: 0.4 + spread * 0.8, rate: 220 },
          ...dolls.map((d) => ({ c: d.group.position.clone().add(V(0, 0.6 + spread * 0.9, 0)), r: 0.18, rate: 60 * spread })),
        ];
        f.intensity = Math.min(1.5, k * 6);
        // bedenler kararır, alevle parlar
        const burn = Math.min(1, k * 1.6);
        dolls.forEach((d) => d.group.traverse((o) => {
          const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
          if (!m || !(m as THREE.MeshStandardMaterial).isMeshStandardMaterial) return;
          if (!m.userData.c0) m.userData.c0 = m.color.clone();
          m.color.copy(m.userData.c0).lerp(CHAR, burn * 0.92);
          m.emissive.setRGB(0.5, 0.12, 0.02).multiplyScalar(burn * (0.15 + Math.random() * 0.25));
        }));
        const mx = C.x + 2.6, mz = C.z + 1.4;
        mon(monster, t, dt, mx, mz, yawTo(mx, mz, C.x, C.z), 0, true, true);
        cam(camera, V(C.x - lerp(1.6, 3.4, k), lerp(1.3, 2.0, k), C.z - lerp(1.2, 2.5, k)), V(C.x, 1.1, C.z), 58, 0.8 * (1 - k * 0.5));
        flash(1, 0.45, 0.1, Math.min(0.18, k * 0.6) * (0.8 + Math.random() * 0.3));
        black(k > 0.75 ? (k - 0.75) / 0.25 : 0);
      },
    },
    titleShot('YANDINIZ'),
  ];
}
