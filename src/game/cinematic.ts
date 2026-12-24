// Oyun motoru içi sinematik sistemi — intro ve fragman
import { wp } from './map';
import { INTRO_CAPTIONS } from './story';
type V3 = [number, number, number];
const c = (cx: number, cz: number, y = 1.6): V3 => wp(cx, cz, y);

export type Sfx = 'drone' | 'droneOff' | 'stinger' | 'boom' | 'riser' | 'scream' | 'static' | 'heartbeat' | 'creak' | 'moan' | 'lullaby' | 'slam' | 'rumble' | 'ding';

export interface Shot {
  dur: number;
  cam?: { from: V3; to: V3; lookFrom: V3; lookTo: V3; fov?: number; shake?: number; roll?: number };
  monster?: { from: [number, number]; to: [number, number]; speed: number; agitated?: boolean; scare?: boolean; faceCam?: boolean };
  caption?: string;
  title?: string;
  sub?: string;
  black?: boolean;
  lids?: [number, number];
  glitch?: number;
  flash?: boolean;
  sfx?: Sfx[];
  type?: boolean;
  door3?: [number, number];   // asansör kapısı açıklığı (başlangıç → bitiş)
  hidePlayers?: boolean;
  /** her karede özel sahne kodu (k: 0..1 ilerleme) */
  act?: (k: number, dt: number, t: number, started: boolean) => void;
}

export const INTRO: Shot[] = [
  { dur: 4.2, black: true, title: INTRO_CAPTIONS.date, sub: 'Çamlıca Sanatoryumu', type: true, sfx: ['drone', 'static'] },
  { dur: 4.8, cam: { from: c(28, 8), to: c(20, 8, 1.55), lookFrom: c(14, 8, 1.5), lookTo: c(8, 8, 1.4), fov: 60 }, caption: INTRO_CAPTIONS.c1 },
  { dur: 4.5, cam: { from: c(3, 8.4, 1.7), to: c(3, 8.1, 1.65), lookFrom: c(3, 7, 1.6), lookTo: c(3, 7, 1.5), fov: 50, shake: 0.15 }, caption: INTRO_CAPTIONS.c2, sfx: ['moan'] },
  { dur: 2.6, cam: { from: c(8, 15), to: c(9, 15), lookFrom: c(17, 15, 1.5), lookTo: c(17, 15, 1.6), fov: 48 }, monster: { from: [16, 15], to: [15, 15], speed: 1.2 }, caption: INTRO_CAPTIONS.c3, sfx: ['lullaby'] },
  { dur: 2.0, cam: { from: c(13.2, 15, 1.75), to: c(13.5, 15, 1.8), lookFrom: c(15, 15, 2.05), lookTo: c(15, 15, 2.1), fov: 38, shake: 0.5 }, monster: { from: [15, 15], to: [14.8, 15], speed: 0.5, agitated: true, scare: true, faceCam: true }, sfx: ['stinger'], glitch: 0.3 },
  { dur: 3.2, black: true, title: 'MIMIC WARD', sfx: ['boom'] },
  { dur: 4.5, cam: { from: [6.25, 0.45, 9.0], to: [6.25, 1.62, 9.4], lookFrom: [6.25, 3.0, 8.2], lookTo: [6.25, 1.55, 11.5], fov: 72, roll: 0.25 }, lids: [1, 0], caption: INTRO_CAPTIONS.wake, sfx: ['heartbeat', 'droneOff'] },
];

export const TRAILER: Shot[] = [
  { dur: 3.5, black: true, title: 'BİR KAPI KİLİTLENDİ', type: true, sfx: ['drone'] },
  { dur: 4.5, cam: { from: c(28, 8), to: c(21, 8), lookFrom: c(14, 8, 1.5), lookTo: c(8, 8, 1.4), fov: 58 }, caption: '13 Mart 1998. Çamlıca Sanatoryumu.' },
  { dur: 4.5, cam: { from: c(1, 1, 2.3), to: c(1.4, 2.5, 2.0), lookFrom: c(4, 4, 0.6), lookTo: c(4, 5, 0.6), fov: 55 }, caption: 'İçeride kalanları kimse duymadı.' },
  { dur: 4, cam: { from: c(21, 2, 1.8), to: c(25, 2.4, 1.7), lookFrom: c(24, 5, 1.0), lookTo: c(26, 5, 1.0), fov: 50 }, caption: 'Şimdi uyanan... sensin.' },
  { dur: 1.6, black: true, title: '1–4 OYUNCU CO-OP', sfx: ['boom'] },
  { dur: 4.5, cam: { from: c(2, 15), to: c(3.5, 15), lookFrom: c(14, 15, 1.4), lookTo: c(14, 15, 1.5), fov: 48 }, monster: { from: [17, 15], to: [10, 15], speed: 1.4 }, caption: 'Dolaplara saklan. Nefesini tut.', sfx: ['moan'] },
  { dur: 1.4, cam: { from: c(15, 3, 1.2), to: c(16, 3, 1.3), lookFrom: c(16, 2, 0.8), lookTo: c(17, 2, 0.9), fov: 45 }, sfx: ['riser'] },
  { dur: 1.4, cam: { from: c(12, 19, 1.4), to: c(13, 19.5, 1.2), lookFrom: c(14, 19, 0.6), lookTo: c(14, 19, 0.7), fov: 45 } },
  { dur: 1.3, cam: { from: c(25, 11, 1.8), to: c(25.2, 11, 1.8), lookFrom: c(27.5, 11, 2.0), lookTo: c(27.5, 11, 2.05), fov: 38, shake: 0.5 }, monster: { from: [27.6, 11], to: [27.6, 11], speed: 0.5, agitated: true, faceCam: true }, glitch: 0.4, caption: 'Arkadaşının sesini...' },
  { dur: 4.0, cam: { from: c(14, 8), to: c(6, 8), lookFrom: c(20, 8, 1.6), lookTo: c(12, 8, 1.6), fov: 66, shake: 0.6 }, monster: { from: [19, 8], to: [8.5, 8], speed: 4.5, agitated: true }, caption: '...o da biliyor.', sfx: ['stinger'], glitch: 0.15 },
  { dur: 1.6, cam: { from: c(5, 8, 1.75), to: c(5, 8, 1.75), lookFrom: c(6.2, 8, 2.0), lookTo: c(6.2, 8, 2.0), fov: 40, shake: 1 }, monster: { from: [6.4, 8], to: [6.1, 8], speed: 0, agitated: true, scare: true, faceCam: true }, sfx: ['scream'], glitch: 0.8, flash: true },
  { dur: 4.5, black: true, title: 'MIMIC WARD', sub: 'Bu sefer kimseyi bırakma.', sfx: ['boom', 'droneOff'] },
];

const ease = (t: number) => t * t * (3 - 2 * t);
const lerp3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export interface CineFrame {
  shot: Shot; index: number; t: number;
  cam: { pos: V3; look: V3; fov: number; shake: number; roll: number } | null;
  monster: { x: number; z: number; yaw: number; speed: number; agitated: boolean; scare: boolean } | null;
  caption: string | null; title: string | null; sub: string | null;
  black: number; lids: number; glitch: number; flash: number; started: boolean;
  door3: number | null;
}

export class CinematicPlayer {
  private i = 0;
  private t = 0;
  private lastStarted = -1;
  done = false;
  constructor(public shots: Shot[]) {}
  skip() { this.done = true; }
  update(dt: number): CineFrame | null {
    if (this.done) return null;
    this.t += dt;
    while (this.i < this.shots.length && this.t > this.shots[this.i].dur) { this.t -= this.shots[this.i].dur; this.i++; }
    if (this.i >= this.shots.length) { this.done = true; return null; }
    const s = this.shots[this.i];
    const k = Math.min(1, this.t / s.dur);
    const e = ease(k);
    const started = this.lastStarted !== this.i; this.lastStarted = this.i;
    let cam: CineFrame['cam'] = null;
    if (s.cam) cam = { pos: lerp3(s.cam.from, s.cam.to, e), look: lerp3(s.cam.lookFrom, s.cam.lookTo, e), fov: s.cam.fov ?? 70, shake: s.cam.shake ?? 0, roll: (s.cam.roll ?? 0) * (1 - e) };
    let monster: CineFrame['monster'] = null;
    if (s.monster) {
      const m = s.monster;
      const [fx, , fz] = wp(m.from[0], m.from[1]); const [tx, , tz] = wp(m.to[0], m.to[1]);
      const x = fx + (tx - fx) * k, z = fz + (tz - fz) * k;
      let yaw = Math.atan2(tx - fx, tz - fz);
      if (m.faceCam && cam) yaw = Math.atan2(cam.pos[0] - x, cam.pos[2] - z);
      monster = { x, z, yaw, speed: m.speed, agitated: !!m.agitated, scare: !!m.scare };
    }
    const first = this.i === 0 || !!this.shots[this.i - 1]?.black, last = this.i === this.shots.length - 1 || !!this.shots[this.i + 1]?.black;
    const fadeIn = first ? Math.min(1, this.t / 0.4) : 1, fadeOut = last ? Math.min(1, (s.dur - this.t) / 0.4) : 1;
    let title = s.title ?? null;
    if (s.type && title) title = title.slice(0, Math.ceil(title.length * Math.min(1, k * 1.8)));
    // göz kırpma kapalı: yerine yumuşak kararma/aydınlanma
    const lids = 0;
    const lidFade = 0;
    return {
      shot: s, index: this.i, t: k, cam, monster, caption: s.caption ?? null, title, sub: s.sub ?? null,
      black: s.black ? 1 : Math.max(1 - Math.min(fadeIn, fadeOut), lidFade), lids,
      glitch: (s.glitch ?? 0) * (0.5 + Math.random() * 0.5),
      flash: s.flash && Math.floor(this.t * 14) % 2 === 0 ? 0.6 : 0, started,
      door3: s.door3 ? s.door3[0] + (s.door3[1] - s.door3[0]) * e : null,
    };
  }
}
