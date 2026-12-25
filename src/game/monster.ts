import { CELL, ROOMS, ROOM_DOOR, W, cellAt, cellCenter, isSolid, portalOf, roomAt, toCell } from './map';
import { bfs, distanceField, lineOfSight } from './pathfinding';
import type { GameEvent, MonsterKind, MonsterMode, MonsterNet, PlayerNet, WorldState } from './types';

export interface MonsterHost {
  players: PlayerNet[];
  world: WorldState;
  emit(ev: GameEvent): void;
  down(p: PlayerNet): void;
  rand: () => number;
}

/** zorluk: canavar hız çarpanı (HostSim ayarlar) */
export const DIFF = { speed: 1, hearing: 1 };
/** canavar türü (HostSim ayarlar) */
export const MKIND: { kind: MonsterKind } = { kind: 'normal' };
const SPEED: Record<MonsterMode, number> = { idle: 0, patrol: 1.6, search: 0.6, investigate: 2.5, chase: 4.0, hunt: 3.5, retreat: 2.6, stunned: 0 };
const open = (id: string, doors: Record<string, boolean>) => !ROOM_DOOR[id] || !!doors[ROOM_DOOR[id]];

const MIMIC_LINES = [
  'buraya gel... bir şey buldum...', 'neredesin? ... beni bırakma...', 'dolabın içindeyim... gel...',
  'yardım et... bacağım sıkıştı...', 'kapı açıldı... koş...', 'sesimi duyuyor musun?', 'neden kapıyı kilitledin?',
];
const PA_LINES = (n: string) => [
  `Hasta ${n}... lütfen B-101'e dönün.`, `Dikkat. ${n}, nöbetiniz bitmedi.`,
  `${n}... seni gördüm. Saklanma.`, `${n}. Bu kaçıncı gece?`, `Ziyaret saatleri sona ermiştir. ${n} kalsın.`,
];

export class MonsterAI implements MonsterNet {
  x: number; z: number; yaw = 0;
  mode: MonsterMode = 'patrol';
  speed = 0;
  private path: { cx: number; cz: number }[] = [];
  private repath = 0;
  private modeTimer = 0;
  private chaseId = '';
  private lostTimer = 0;
  private lastSeen = { x: 0, z: 0 };
  private mimicTimer = 45;
  private exposure = new Map<string, number>();
  private lastRoom = '';
  private anchor = { x: 0, z: 0, t: 0 };
  private recent: string[] = [];
  private clock = 0;

  constructor(cx: number, cz: number) {
    const c = cellCenter(cx, cz);
    this.x = c.x; this.z = c.z;
  }

  blocked = (doors: Record<string, boolean>) => (cx: number, cz: number) => {
    const ch = cellAt(cx, cz);
    if (ch === 'X' || ch === '5') return true;
    return isSolid(cx, cz, doors);
  };

  net(): MonsterNet { return { x: this.x, z: this.z, yaw: this.yaw, mode: this.mode, speed: this.speed }; }

  setMode(m: MonsterMode, t = 0) { this.mode = m; this.modeTimer = t; this.path = []; this.repath = 0; }

  private goTo(x: number, z: number, h: MonsterHost): boolean {
    const s = toCell(this.x, this.z), t = toCell(x, z);
    const p = bfs(s.cx, s.cz, t.cx, t.cz, this.blocked(h.world.doors));
    this.path = p ?? [];
    return !!p;
  }
  private reachable(x: number, z: number, h: MonsterHost, maxSteps = 99) {
    const s = toCell(this.x, this.z), t = toCell(x, z);
    const p = bfs(s.cx, s.cz, t.cx, t.cz, this.blocked(h.world.doors));
    return !!p && p.length <= maxSteps;
  }

  /** Dışarıdan gelen ses (arama, silah, jeneratör, alarm) */
  hear(x: number, z: number, radius: number, h: MonsterHost, force = false) {
    if (this.mode === 'stunned' || this.mode === 'retreat') return;
    if (MKIND.kind === 'deaf') return;                 // sağır: hiçbir sesi duymaz
    if (MKIND.kind === 'blind') radius *= 1.7;
    if (this.mode === 'chase' && !force) return;
    if (!force && Math.hypot(x - this.x, z - this.z) > radius) return;
    if (!this.reachable(x, z, h, force ? 99 : Math.ceil(radius / 2.5) + 3)) return; // duvar arkasındaysa ulaşamaz
    this.lastSeen = { x, z };
    this.setMode('investigate', force ? 25 : 14);
    this.goTo(x, z, h);
  }

  stun(seconds: number) { this.setMode('stunned', seconds); this.speed = 0; }

  /** Belirli bir noktadan (varsayılan: canavarın kendisi) ulaşılabilen hücreler */
  private reachableCells(h: MonsterHost, from?: { cx: number; cz: number }) {
    const s = from ?? toCell(this.x, this.z);
    const df = distanceField(s.cx, s.cz, this.blocked(h.world.doors));
    const out: { cx: number; cz: number }[] = [];
    for (let i = 0; i < df.length; i++) if (df[i] >= 0) { const cx = i % W, cz = (i / W) | 0; const ch = cellAt(cx, cz); if (ch === '.' || ch === 'S') out.push({ cx, cz }); }
    return out;
  }

  teleportFar(h: MonsterHost) {
    const cells = this.reachableCells(h, { cx: 14, cz: 8 });
    let best = { cx: 26, cz: 12 }, bestD = -1;
    for (let i = 0; i < 30 && cells.length; i++) {
      const c = cells[Math.floor(h.rand() * cells.length)];
      const cc = cellCenter(c.cx, c.cz);
      const d = Math.min(...h.players.map((p) => Math.hypot(p.x - cc.x, p.z - cc.z)), 999);
      if (d > bestD) { bestD = d; best = c; }
    }
    const c = cellCenter(best.cx, best.cz);
    this.x = c.x; this.z = c.z;
    this.setMode('retreat', 8);
  }

  private pickPatrol(h: MonsterHost) {
    const w = h.world;
    // çoğunlukla odaları dolaş, bazen oyunculara doğru sezgisel yönel
    let rooms = ROOMS.filter((r) => !this.recent.includes(r.id) && open(r.id, w.doors));
    if (!rooms.length) rooms = ROOMS.filter((r) => r.id !== this.lastRoom && open(r.id, w.doors));
    const alive = h.players.filter((p) => !p.downed && !p.dead && !p.escaped);
    if (alive.length && w.stage >= 2 && h.rand() < 0.15) {
      const p = alive[Math.floor(h.rand() * alive.length)];
      const c = toCell(p.x + (h.rand() - 0.5) * 14, p.z + (h.rand() - 0.5) * 14);
      if (!this.blocked(w.doors)(c.cx, c.cz)) { const cc = cellCenter(c.cx, c.cz); if (this.goTo(cc.x, cc.z, h)) { this.lastRoom = ''; return; } }
    }
    const r = rooms[Math.floor(h.rand() * rooms.length)];
    this.lastRoom = r.id;
    this.recent.push(r.id); if (this.recent.length > 4) this.recent.shift();
    for (let i = 0; i < 10; i++) {
      const cx = r.x0 + Math.floor(h.rand() * (r.x1 - r.x0 + 1)), cz = r.z0 + Math.floor(h.rand() * (r.z1 - r.z0 + 1));
      if (cellAt(cx, cz) === '.' || cellAt(cx, cz) === 'S') { const cc = cellCenter(cx, cz); this.goTo(cc.x, cc.z, h); return; }
    }
    const cc = cellCenter(r.door[0], r.door[1]); this.goTo(cc.x, cc.z, h);
  }

  update(dt: number, h: MonsterHost) {
    const w = h.world;
    if (w.ended) { this.mode = 'idle'; this.speed = 0; return; }
    const alive = h.players.filter((p) => !p.downed && !p.dead && !p.escaped);
    const visible = alive.filter((p) => !w.hidden[p.id]);

    this.modeTimer -= dt;
    if (this.mode === 'stunned') {
      this.speed = 0;
      if (this.modeTimer <= 0) { this.setMode('retreat', 6); h.emit({ e: 'msg', text: 'Bir yerlerde... bir şey yeniden ayağa kalktı.', tone: 'warn' }); }
      return;
    }

    // --- Algı ---
    let seen: PlayerNet | null = null, seenD = 1e9;
    let heard: PlayerNet | null = null, heardD = 1e9;
    for (const p of visible) {
      const dx = p.x - this.x, dz = p.z - this.z;
      const d = Math.hypot(dx, dz);
      if (d > 26) continue;
      const los = lineOfSight(this.x, this.z, p.x, p.z, w.doors);
      const kind = MKIND.kind;
      const dark = w.time < w.powerOutUntil;
      if (los && kind !== 'blind') {
        const facing = (Math.sin(this.yaw) * dx + Math.cos(this.yaw) * dz) / (d || 1);
        let range = p.fl ? 15 : 8;
        if (kind === 'deaf') range = p.fl ? 24 : 13;      // gözleri çok keskin
        if (dark && !p.fl) range *= 0.6;                  // elektrik kesikken fenersiz olan zor görünür
        if (p.crouch) range *= kind === 'deaf' ? 0.7 : 0.55;
        let vis = d < 2.2 || (d < range && facing > (kind === 'deaf' ? 0.05 : 0.3));
        if (p.fl && d < (kind === 'deaf' ? 20 : 12)) {
          const lx = -Math.sin(p.yaw) * Math.cos(p.pitch), lz = -Math.cos(p.yaw) * Math.cos(p.pitch);
          if ((-dx * lx + -dz * lz) / (d || 1) > 0.97) vis = true;
        }
        if (vis && d < seenD) { seen = p; seenD = d; }
      }
      if (kind === 'blind' && d < 1.4 && d < seenD) { seen = p; seenD = d; }   // kör: dokununca bulur
      if (p.moving && kind !== 'deaf') {
        const hm = kind === 'blind' ? 2 : 1;
        const hr = (p.run ? 12 : p.crouch ? 1.4 : 4.2) * hm * (los ? 1 : kind === 'blind' ? 0.6 : 0.35);
        if (d < hr && d < heardD && this.reachable(p.x, p.z, h, Math.ceil(hr / 2.5) + 4)) { heard = p; heardD = d; }
      }
    }
    // dolaptakiler: yakındaysa ve nefesini tutmuyorsa duyar
    for (const p of alive) {
      if (!w.hidden[p.id]) { this.exposure.delete(p.id); continue; }
      const d = Math.hypot(p.x - this.x, p.z - this.z);
      const kind = MKIND.kind;
      if (kind !== 'deaf' && d < (kind === 'blind' ? 5 : 3.3) && !p.holding) {
        const e = (this.exposure.get(p.id) ?? 0) + dt;
        this.exposure.set(p.id, e);
        if (e > (kind === 'blind' ? 0.9 : 1.3)) {
          h.emit({ e: 'msg', text: `Nöbetçi dolabın kapağını söktü!`, tone: 'warn' });
          h.emit({ e: 'jumpscare', pid: p.id });
          h.down(p);
          this.exposure.delete(p.id);
          this.setMode('retreat', 16);
          return;
        }
      } else this.exposure.set(p.id, Math.max(0, (this.exposure.get(p.id) ?? 0) - dt * 0.5));
    }

    // --- Sıkılma: aynı yerde takılı kalmasın ---
    this.clock += dt;
    if (Math.hypot(this.x - this.anchor.x, this.z - this.anchor.z) > 8) this.anchor = { x: this.x, z: this.z, t: this.clock };
    else if (this.clock - this.anchor.t > 22 && (this.mode === 'patrol' || this.mode === 'search' || this.mode === 'investigate' || this.mode === 'idle')) {
      const rooms = ROOMS.filter((r) => open(r.id, w.doors));
      let best = rooms[0], bd = -1;
      for (const r of rooms) { const c = cellCenter(r.door[0], r.door[1]); const d = Math.hypot(c.x - this.x, c.z - this.z) * (0.6 + h.rand() * 0.8); if (d > bd) { bd = d; best = r; } }
      this.setMode('patrol');
      const c = cellCenter(Math.round((best.x0 + best.x1) / 2), Math.round((best.z0 + best.z1) / 2));
      if (!this.goTo(c.x, c.z, h)) { const dc = cellCenter(best.door[0], best.door[1]); this.goTo(dc.x, dc.z, h); }
      this.lastRoom = best.id;
      this.anchor = { x: this.x, z: this.z, t: this.clock };
    }

    // --- Durum makinesi ---
    if (w.chainCut && this.mode !== 'retreat' && this.mode !== 'chase' && this.mode !== 'hunt') this.setMode('hunt');
    switch (this.mode) {
      case 'idle':
      case 'patrol':
        if (seen) { this.chaseId = seen.id; this.setMode('chase'); break; }
        if (heard && MKIND.kind === 'blind' && heardD < 7) { this.chaseId = heard.id; this.lastSeen = { x: heard.x, z: heard.z }; this.setMode('chase'); break; }
        if (heard) { this.lastSeen = { x: heard.x, z: heard.z }; this.setMode('investigate', 12); if (!this.goTo(heard.x, heard.z, h)) this.setMode('patrol'); break; }
        if (this.path.length === 0) {
          if (this.mode === 'patrol' && this.modeTimer < -0.5 && roomAt(this.x, this.z)) { this.setMode('search', 3 + h.rand() * 4); break; }
          this.pickPatrol(h); this.mode = 'patrol'; this.modeTimer = 0;
        }
        break;
      case 'search': // olduğu yerde etrafı kolaçan et
        this.yaw += dt * 1.6 * Math.sin(this.modeTimer * 2);
        if (seen) { this.chaseId = seen.id; this.setMode('chase'); break; }
        if (heard) { this.lastSeen = { x: heard.x, z: heard.z }; this.setMode('investigate', 12); this.goTo(heard.x, heard.z, h); break; }
        if (this.modeTimer <= 0) { this.setMode('patrol'); this.pickPatrol(h); }
        break;
      case 'investigate':
        if (seen) { this.chaseId = seen.id; this.setMode('chase'); break; }
        if (heard && heardD < 9) { this.lastSeen = { x: heard.x, z: heard.z }; this.repath -= dt; if (this.repath <= 0) { this.goTo(heard.x, heard.z, h); this.repath = 1; } }
        if (this.path.length === 0) { this.setMode('search', 4); break; }
        if (this.modeTimer <= 0) this.setMode('patrol');
        break;
      case 'chase': {
        const tgt = alive.find((p) => p.id === this.chaseId);
        if (!tgt) { this.setMode('search', 3); break; }
        if (w.hidden[tgt.id]) {
          // saklanırken görüldü mü?
          const d = Math.hypot(tgt.x - this.x, tgt.z - this.z);
          if (d < 2.6 && this.lostTimer < 0.6) {
            h.emit({ e: 'msg', text: 'Seni dolaba girerken gördü...', tone: 'warn' });
            h.emit({ e: 'jumpscare', pid: tgt.id }); h.down(tgt); this.setMode('retreat', 16); break;
          }
          this.goTo(tgt.x, tgt.z, h); this.setMode('investigate', 8); this.goTo(this.lastSeen.x, this.lastSeen.z, h);
          break;
        }
        const vis = MKIND.kind === 'blind'
          ? (heard?.id === tgt.id || seen?.id === tgt.id || (tgt.moving && !tgt.crouch && Math.hypot(tgt.x - this.x, tgt.z - this.z) < 9))
          : seen?.id === tgt.id || (lineOfSight(this.x, this.z, tgt.x, tgt.z, w.doors) && Math.hypot(tgt.x - this.x, tgt.z - this.z) < 12);
        if (vis) { this.lastSeen = { x: tgt.x, z: tgt.z }; this.lostTimer = 0; } else this.lostTimer += dt;
        if (this.lostTimer > (MKIND.kind === 'blind' ? 2.2 : 3.5)) { this.setMode('investigate', 10); this.goTo(this.lastSeen.x, this.lastSeen.z, h); break; }
        this.repath -= dt;
        if (this.repath <= 0) { this.goTo(this.lastSeen.x, this.lastSeen.z, h); this.repath = 0.5; }
        break;
      }
      case 'hunt': {
        if (seen && seenD < 10) { this.chaseId = seen.id; }
        const pool = visible.length ? visible : alive;
        if (!pool.length) break;
        let tgt = pool[0], bd = 1e9;
        for (const p of pool) { const d = Math.hypot(p.x - this.x, p.z - this.z); if (d < bd) { bd = d; tgt = p; } }
        this.chaseId = tgt.id;
        this.repath -= dt;
        if (this.repath <= 0) { this.goTo(tgt.x, tgt.z, h); this.repath = 1.0; this.lastSeen = { x: tgt.x, z: tgt.z }; }
        break;
      }
      case 'retreat':
        if (this.path.length === 0) {
          let best = toCell(this.x, this.z), bd = -1;
          const cells = this.reachableCells(h);
          for (let i = 0; i < 12 && cells.length; i++) {
            const c = cells[Math.floor(h.rand() * cells.length)];
            const cc = cellCenter(c.cx, c.cz);
            const d = Math.min(...alive.map((p) => Math.hypot(p.x - cc.x, p.z - cc.z)), 99);
            if (d > bd) { bd = d; best = c; }
          }
          const cc = cellCenter(best.cx, best.cz);
          this.goTo(cc.x, cc.z, h);
        }
        if (this.modeTimer <= 0) this.setMode(w.chainCut ? 'hunt' : 'patrol');
        break;
    }

    // --- Hareket ---
    this.speed = (SPEED[this.mode] + (this.mode === 'chase' ? (w.stage - 1) * 0.12 : 0) + (this.mode === 'patrol' && !roomAt(this.x, this.z) ? 0.5 : 0)) * DIFF.speed;
    let tx: number | null = null, tz: number | null = null;
    const chaseT = (this.mode === 'chase' || this.mode === 'hunt') ? visible.find((p) => p.id === this.chaseId) ?? null : null;
    if (chaseT && Math.hypot(chaseT.x - this.x, chaseT.z - this.z) < 4 && lineOfSight(this.x, this.z, chaseT.x, chaseT.z, w.doors)) {
      tx = chaseT.x; tz = chaseT.z;
    } else if (this.path.length) {
      const n = cellCenter(this.path[0].cx, this.path[0].cz);
      tx = n.x; tz = n.z;
      if (Math.hypot(n.x - this.x, n.z - this.z) > CELL * 2.5) {
        // merdiven: önce kendi ucuna yürü, oradan öbür kata geç
        const c = toCell(this.x, this.z), pt = portalOf(c.cx, c.cz);
        if (pt && pt.cx === this.path[0].cx && pt.cz === this.path[0].cz) { this.x = n.x; this.z = n.z; this.path.shift(); tx = null; tz = null; h.emit({ e: 'sound', s: 'stairs', x: n.x, z: n.z }); }
      } else if (Math.hypot(n.x - this.x, n.z - this.z) < 0.3) this.path.shift();
    }
    if (tx !== null && tz !== null && this.mode !== 'search') {
      const dx = tx - this.x, dz = tz - this.z, d = Math.hypot(dx, dz);
      if (d > 0.01) {
        const step = Math.min(d, this.speed * dt);
        this.x += (dx / d) * step; this.z += (dz / d) * step;
        let diff = Math.atan2(dx, dz) - this.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.yaw += diff * Math.min(1, dt * 6);
      }
    } else if (this.mode !== 'search') this.speed = 0;

    // --- Yakalama ---
    if (this.mode !== 'retreat') {
      for (const p of visible) {
        if (Math.hypot(p.x - this.x, p.z - this.z) < 1.0) {
          h.emit({ e: 'jumpscare', pid: p.id });
          h.down(p);
          this.setMode('retreat', w.chainCut ? 8 : 16);
          break;
        }
      }
    }

    // --- Ses taklidi ---
    this.mimicTimer -= dt;
    if (this.mimicTimer <= 0 && w.stage >= 2 && this.mode !== 'chase' && alive.length) {
      this.mimicTimer = 35 + h.rand() * 35;
      let tgt = alive[0], bd = 1e9;
      for (const p of alive) { const d = Math.hypot(p.x - this.x, p.z - this.z); if (d < bd) { bd = d; tgt = p; } }
      const others = h.players.filter((p) => p.id !== tgt.id && !p.bot);
      const pa = others.length === 0 || h.rand() < 0.3;
      if (pa) {
        const lines = PA_LINES(tgt.name);
        h.emit({ e: 'mimic', x: this.x, z: this.z, name: 'ANONS', text: lines[Math.floor(h.rand() * lines.length)], target: tgt.id, pa: true });
      } else {
        // önce ölmüş / yerdeki arkadaşın sesi; yoksa rastgele biri
        const fallen = others.filter((p) => p.dead || p.downed);
        const who = (fallen.length && h.rand() < 0.8 ? fallen : others)[Math.floor(h.rand() * (fallen.length && h.rand() < 0.8 ? fallen : others).length)] ?? others[0];
        // hedefin 7–16 m ötesinde, görüş hattı dışında, ulaşılabilir bir nokta
        let lx = this.x, lz = this.z;
        for (let k = 0; k < 40; k++) {
          const a = h.rand() * Math.PI * 2, r = 7 + h.rand() * 9;
          const x = tgt.x + Math.cos(a) * r, z = tgt.z + Math.sin(a) * r;
          const c = toCell(x, z);
          if (isSolid(c.cx, c.cz, w.doors) || cellAt(c.cx, c.cz) === 'X') continue;
          if (lineOfSight(tgt.x, tgt.z, x, z, w.doors)) continue;
          if (!this.reachable(x, z, h, 30)) continue;
          lx = x; lz = z; break;
        }
        h.emit({ e: 'mimic', x: lx, z: lz, name: who.name, text: MIMIC_LINES[Math.floor(h.rand() * MIMIC_LINES.length)], target: tgt.id, pa: false, who: who.id });
        // sesin geldiği yere gidip bekler
        if (this.mode !== 'retreat') { this.lastSeen = { x: lx, z: lz }; this.setMode('investigate', 25); this.goTo(lx, lz, h); }
      }
    }
  }
}
