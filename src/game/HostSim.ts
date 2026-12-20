// Sunucu-otoriter simülasyon (oda sahibinin tarayıcısında çalışır)
import { SEARCH_TIME, buildInteractables, type Interactable } from './interactables';
import { CELL, ROOMS, cellAt, cellCenter, findAll, isSolid, roomAt, toCell } from './map';
import { MonsterAI } from './monster';
import { bfs, lineOfSight } from './pathfinding';
import { rng } from '../engine/textures';
import { NOTES } from './story';
import type { GameEvent, ItemType, LobbyPlayer, PlayerNet, ToClient, ToHost, WorldState } from './types';

const BLEED_OUT = 20;
const ROOM_TIME = 40;
const STUN = 18;

export function initialWorld(nPlayers: number): WorldState {
  const roomTimers: Record<string, number> = {};
  ROOMS.filter((r) => r.timed).forEach((r) => (roomTimers[r.id] = ROOM_TIME));
  return {
    stage: 1, doors: {}, flashlights: {}, fileRead: false, breaker: false,
    opened: {}, fuses: 0, fuel: 0, fuelPoured: 0, fusesInstalled: false, generator: false,
    gunOwner: '', ammo: 0, pills: 0, notes: [], hidden: {}, roomTimers, alarmRoom: '', alarmUntil: 0,
    elevatorCalled: false, elevatorArrive: 0, elevatorClose: 0,
    breaths: 3 + nPlayers, wipeAt: 0, stunUntil: 0, ended: null, time: 0,
  };
}

interface Bot { p: PlayerNet; path: { cx: number; cz: number }[]; repath: number; revive: number; search: number; searchId: string }

export class HostSim {
  world: WorldState;
  players = new Map<string, PlayerNet>();
  monster: MonsterAI;
  items: Interactable[] = buildInteractables();
  bots: Bot[] = [];
  rand = rng(Date.now() & 0xffff);
  private contents = new Map<string, { item: ItemType; note?: number }>();
  private snapTimer = 0;
  private spawns = findAll('S');

  constructor(lobby: LobbyPlayer[], private out: (m: ToClient) => void) {
    this.world = initialWorld(lobby.length);
    lobby.forEach((lp, i) => {
      const s = this.spawns[i % this.spawns.length];
      const c = cellCenter(s.cx, s.cz);
      const p: PlayerNet = {
        id: lp.id, name: lp.name, color: lp.color, char: lp.char ?? 0, x: c.x, y: 0, z: c.z, yaw: Math.PI, pitch: 0,
        fl: false, run: false, crouch: false, moving: false, holding: false, downed: false, downedAt: 0, escaped: false, bot: lp.bot,
      };
      this.players.set(lp.id, p);
      if (lp.bot) { this.bots.push({ p, path: [], repath: 0, revive: 0, search: 0, searchId: '' }); this.world.flashlights[lp.id] = true; p.fl = true; }
    });
    this.distribute(lobby.filter((p) => !p.bot).length);
    this.monster = new MonsterAI(26, 12);
  }

  /** Eşyaları kaplara rastgele dağıt */
  private distribute(humans: number) {
    const r = this.rand;
    const shuffle = <T,>(a: T[]) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const cont = this.items.filter((i) => i.kind === 'container');
    const ward = cont.filter((i) => i.room === 'ward');
    const boiler = cont.filter((i) => i.room === 'boiler');
    const security = shuffle(cont.filter((i) => i.room === 'security'));
    const rest = shuffle(cont.filter((i) => i.room !== 'ward' && i.room !== 'boiler'));
    const put = (it: Interactable | undefined, item: ItemType, note?: number) => { if (it && !this.contents.has(it.id)) this.contents.set(it.id, { item, note }); };
    const wardS = shuffle([...ward]);
    const fl = Math.min(wardS.length, Math.max(humans, 2));
    for (let i = 0; i < wardS.length; i++) put(wardS[i], i < fl ? 'flashlight' : i === fl ? 'note' : 'battery', i === fl ? 0 : undefined);
    if (fl >= wardS.length) put(rest.pop(), 'note', 0);
    put(security[0], 'gun');
    const usedRooms = new Set<string>();
    for (const it of rest) { if (usedRooms.size >= 3) break; if (usedRooms.has(it.room) || this.contents.has(it.id)) continue; usedRooms.add(it.room); put(it, 'fuse'); }
    put(shuffle([...boiler])[0], 'fuel');
    const free = () => rest.find((i) => !this.contents.has(i.id));
    put(free(), 'fuel');
    for (let i = 0; i < 2; i++) put(free(), 'ammo');
    for (let i = 0; i < 3; i++) put(free(), 'pill');
    for (let i = 0; i < 3; i++) put(free(), 'battery');
    for (let n = 1; n < NOTES.length; n++) put(free(), 'note', n);
    for (const b of boiler) if (!this.contents.has(b.id)) put(b, r() < 0.5 ? 'battery' : '');
  }

  private get list() { return [...this.players.values()]; }
  emit(ev: GameEvent) { this.out({ t: 'ev', ev }); }
  private msg(text: string, tone: 'info' | 'warn' | 'radio' = 'info') { this.emit({ e: 'msg', text, tone }); }
  private mh() { return { players: this.list, world: this.world, emit: (e: GameEvent) => this.emit(e), down: (p: PlayerNet) => this.down(p), rand: this.rand }; }

  removePlayer(id: string) {
    const p = this.players.get(id);
    if (!p) return;
    this.players.delete(id);
    delete this.world.hidden[id];
    this.msg(`${p.name} bağlantısı koptu...`, 'warn');
  }

  handle(pid: string, m: ToHost) {
    const p = this.players.get(pid);
    if (!p) return;
    const w = this.world;
    if (m.t === 'state') {
      if (p.escaped || w.ended) return;
      const hid = w.hidden[pid];
      Object.assign(p, m.p);
      if (hid) { const l = this.items.find((i) => i.id === hid)!; p.x = l.x; p.z = l.z; p.moving = false; p.fl = false; }
      if (p.downed) { p.run = false; p.crouch = false; p.fl = false; }
      if (!w.flashlights[pid]) p.fl = false;
    } else if (m.t === 'interact') this.interact(p, m.id);
    else if (m.t === 'revive') {
      const t = this.players.get(m.target);
      if (t && t.downed && !p.downed && Math.hypot(t.x - p.x, t.z - p.z) < 3) this.revive(t, p);
    } else if (m.t === 'shoot') this.shoot(p, m.yaw, m.pitch);
    else if (m.t === 'pill') {
      if (w.pills > 0 && !p.downed) { w.pills--; this.emit({ e: 'pill', pid }); }
    }
  }

  private shoot(p: PlayerNet, yaw: number, pitch: number) {
    const w = this.world;
    if (w.gunOwner !== p.id || w.ammo <= 0 || p.downed || w.hidden[p.id]) return;
    w.ammo--;
    const m = this.monster;
    const dx = m.x - p.x, dz = m.z - p.z, d = Math.hypot(dx, dz);
    const lx = -Math.sin(yaw), lz = -Math.cos(yaw);
    const dot = (dx * lx + dz * lz) / (d || 1);
    const hit = d < 13 && dot > 0.92 && Math.abs(pitch) < 0.8 && lineOfSight(p.x, p.z, m.x, m.z, w.doors) && m.mode !== 'stunned';
    this.emit({ e: 'shot', pid: p.id, x: p.x, z: p.z, hit });
    if (hit) {
      m.stun(STUN); w.stunUntil = w.time + STUN;
      this.msg(`${p.name} ateş etti — Nöbetçi yere yığıldı! (${STUN} sn)`, 'warn');
    } else {
      m.hear(p.x, p.z, 40, this.mh(), true);
      this.msg('Patlama koridorlarda yankılandı... O duydu.', 'warn');
    }
  }

  private revive(t: PlayerNet, by: PlayerNet) {
    t.downed = false; t.downedAt = 0;
    this.emit({ e: 'revived', pid: t.id, by: by.id });
    this.msg(`${by.name}, ${t.name} adlı kişiyi ayağa kaldırdı.`);
  }

  down(p: PlayerNet) {
    p.downed = true; p.downedAt = this.world.time; p.fl = false; p.moving = false;
    if (this.world.hidden[p.id]) this.unhide(p, true);
  }

  private checkpoint(i: number) {
    if (this.world.stage >= 3) return cellCenter(13 + (i % 3), 17);
    const s = this.spawns[i % this.spawns.length];
    return cellCenter(s.cx, s.cz);
  }
  /** Bayılan oyuncu düştüğü yerde kendine gelir (oyun baştan başlamaz) */
  private respawn(p: PlayerNet, i: number) {
    void i;
    p.downed = false; p.downedAt = 0;
    this.emit({ e: 'respawn', pid: p.id, x: p.x, z: p.z });
  }

  private unhide(p: PlayerNet, silent = false) {
    const lid = this.world.hidden[p.id]; if (!lid) return;
    delete this.world.hidden[p.id];
    const l = this.items.find((i) => i.id === lid)!;
    const x = l.x + Math.sin(l.face) * 0.9, z = l.z + Math.cos(l.face) * 0.9;
    p.x = x; p.z = z;
    if (!silent) this.emit({ e: 'unhide', pid: p.id, x, z, yaw: l.face + Math.PI });
    this.emit({ e: 'sound', s: 'locker', x: l.x, z: l.z });
  }

  interact(p: PlayerNet, id: string) {
    const w = this.world;
    if (p.downed || p.escaped || w.ended) return;
    const it = this.items.find((i) => i.id === id);
    if (!it) return;
    if (w.hidden[p.id]) { if (w.hidden[p.id] === id) this.unhide(p); return; }
    if (Math.hypot(it.x - p.x, it.z - p.z) > 3) return;
    const snd = (s: Extract<GameEvent, { e: 'sound' }>['s']) => this.emit({ e: 'sound', s, x: it.x, z: it.z });
    switch (it.kind) {
      case 'file': w.fileRead = true; this.emit({ e: 'file', pid: p.id }); break;
      case 'breaker':
        if (w.breaker) return;
        if (!w.flashlights[p.id]) { this.msg('Karanlıkta şalteri bulamıyorsun. Önce bir fener bul — komodinlere bak.'); return; }
        w.breaker = true; w.doors['1'] = true; w.stage = 2; snd('breaker');
        this.emit({ e: 'sound', s: 'door', x: 3 * CELL + 1.25, z: 7 * CELL + 1.25 });
        this.msg('Koğuş kapısı açıldı. Uzaklarda bir şey çığlık attı.', 'warn');
        this.msg('Asansörün sigortaları sökülmüş. Odaları ara: çekmeceler, sandıklar, dolaplar.', 'info');
        break;
      case 'container': {
        if (w.opened[id] !== undefined) return;
        const c = this.contents.get(id) ?? { item: '' as ItemType };
        w.opened[id] = c.item;
        snd('open');
        this.monster.hear(it.x, it.z, 6, this.mh());
        this.give(p, c.item, c.note);
        this.emit({ e: 'found', pid: p.id, id, item: c.item, note: c.note });
        break;
      }
      case 'locker': {
        const occ = Object.entries(w.hidden).find(([, l]) => l === id);
        if (occ) return;
        w.hidden[p.id] = id; p.x = it.x; p.z = it.z; p.fl = false;
        this.emit({ e: 'hide', pid: p.id, locker: id, x: it.x, z: it.z, yaw: it.face });
        snd('locker');
        break;
      }
      case 'fusebox':
        if (w.fusesInstalled) return;
        if (w.fuses < 3) { snd('locked'); this.msg(`Üç yuva boş. Sende ${w.fuses}/3 sigorta var.`); return; }
        w.fusesInstalled = true; w.doors['2'] = true; w.stage = 3; snd('fusebox');
        this.emit({ e: 'sound', s: 'door', x: 14 * CELL + 1.25, z: 16 * CELL + 1.25 });
        this.msg('Sigortalar yerine oturdu. Kazan dairesinin kapısı gıcırdayarak açıldı.', 'warn');
        this.msg('Jeneratörün deposu boş. İki bidon benzin bul.', 'info');
        break;
      case 'generator':
        if (w.stage < 3 || w.generator) return;
        if (w.fuelPoured < 2) {
          if (w.fuel <= 0) { snd('locked'); this.msg(`Depo boş. ${w.fuelPoured}/2 bidon döküldü — benzin bul.`); return; }
          w.fuel--; w.fuelPoured++; snd('pour');
          this.msg(`${p.name} benzin döktü (${w.fuelPoured}/2).`);
          return;
        }
        w.generator = true; snd('generator');
        this.monster.hear(it.x, it.z, 99, this.mh(), true);
        this.msg('Jeneratör kükreyerek çalıştı. Bütün hastane duydu.', 'warn');
        this.msg('Asansör panelinden asansörü çağır!', 'info');
        break;
      case 'elevator':
        if (!w.generator || w.elevatorCalled) { if (!w.generator) snd('locked'); return; }
        w.elevatorCalled = true; w.elevatorArrive = w.time + 30;
        snd('elevator');
        this.msg('ASANSÖR ÇAĞRILDI. 30 saniye... O geliyor.', 'warn');
        break;
    }
  }

  private give(p: PlayerNet, item: ItemType, note?: number) {
    const w = this.world;
    switch (item) {
      case 'flashlight': w.flashlights[p.id] = true; break;
      case 'fuse': w.fuses++; this.msg(`${p.name} bir sigorta buldu (${w.fuses}/3).`); break;
      case 'fuel': w.fuel++; this.msg(`${p.name} bir benzin bidonu buldu.`); break;
      case 'gun': if (!w.gunOwner) w.gunOwner = p.id; w.ammo += 2; this.msg(`${p.name} bir kurusıkı tabanca buldu.`, 'warn'); break;
      case 'ammo': w.ammo += 2; break;
      case 'pill': w.pills++; break;
      case 'note': if (note !== undefined && !w.notes.includes(note)) w.notes.push(note); break;
    }
  }

  private inElevator(p: PlayerNet) { const c = toCell(p.x, p.z); return cellAt(c.cx, c.cz) === 'E'; }

  tick(dt: number) {
    const w = this.world;
    w.time += dt;
    const list = this.list;

    if (!w.ended) {
      for (const r of ROOMS) {
        if (!r.timed) continue;
        const inside = list.some((p) => !p.downed && !p.escaped && !w.hidden[p.id] && roomAt(p.x, p.z)?.id === r.id);
        if (inside) {
          w.roomTimers[r.id] -= dt;
          if (w.roomTimers[r.id] <= 0) {
            w.roomTimers[r.id] = ROOM_TIME;
            w.alarmRoom = r.id; w.alarmUntil = w.time + 12;
            const c = cellCenter(Math.round((r.x0 + r.x1) / 2), Math.round((r.z0 + r.z1) / 2));
            this.emit({ e: 'alarm', room: r.id, x: c.x, z: c.z });
            this.msg(`${r.name}: Süre doldu! Işıklar kızardı — O GELİYOR. Saklan ya da kaç!`, 'warn');
            this.monster.hear(c.x, c.z, 999, this.mh(), true);
          }
        } else w.roomTimers[r.id] = Math.min(ROOM_TIME, w.roomTimers[r.id] + dt * 0.6);
      }
      if (w.alarmRoom && w.time > w.alarmUntil) w.alarmRoom = '';

      if (w.elevatorCalled && !w.doors['3'] && w.time >= w.elevatorArrive) {
        w.doors['3'] = true; w.elevatorClose = w.time + 30;
        this.emit({ e: 'sound', s: 'elevator', x: 14 * CELL + 1.25, z: 22 * CELL + 1.25 });
        this.msg('ASANSÖR GELDİ! Kapılar 30 saniye içinde kapanacak — kimseyi bırakmayın.', 'warn');
      }
      if (w.doors['3']) {
        const alive = list.filter((p) => !p.downed && !p.escaped);
        const inside = list.filter((p) => !p.downed && this.inElevator(p));
        if (alive.length && inside.length === alive.length && list.every((p) => !p.downed) && w.elevatorClose > w.time + 3) w.elevatorClose = w.time + 3;
        if (w.time >= w.elevatorClose) {
          const esc = inside.map((p) => p.id);
          esc.forEach((id) => (this.players.get(id)!.escaped = true));
          w.ended = { reason: esc.length ? 'escape' : 'wipe', escaped: esc, left: list.filter((p) => !esc.includes(p.id)).map((p) => p.id) };
          w.stage = 4;
        }
      }
      const active = list.filter((p) => !p.escaped);
      const allDown = active.length > 0 && active.every((p) => p.downed);
      if (allDown && !w.wipeAt) {
        w.breaths--;
        if (w.breaths <= 0) { w.ended = { reason: 'wipe', escaped: [], left: list.map((p) => p.id) }; w.stage = 4; }
        else { w.wipeAt = w.time + 6; this.msg(`Herkes bayıldı... Kalan nefes hakkı: ${w.breaths}. Birazdan kendinize geleceksiniz.`, 'warn'); }
      }
      if (w.wipeAt && w.time >= w.wipeAt) {
        w.wipeAt = 0;
        active.forEach((p, i) => this.respawn(p, i));
        this.monster.teleportFar(this.mh());
      } else if (!allDown) {
        active.forEach((p, i) => { if (p.downed && w.time - p.downedAt > BLEED_OUT) this.respawn(p, i); });
      }
      this.updateBots(dt);
      this.monster.update(dt, this.mh());
    }

    this.snapTimer -= dt;
    if (this.snapTimer <= 0) {
      this.snapTimer = 1 / 15;
      this.out({ t: 'snap', players: list, monster: this.monster.net(), world: w });
    }
  }

  private updateBots(dt: number) {
    const humans = this.list.filter((p) => !p.bot);
    const w = this.world;
    for (const b of this.bots) {
      const p = b.p;
      if (p.downed || p.escaped) { p.moving = false; continue; }
      const downed = this.list.find((o) => o !== p && o.downed);
      const leader = humans.find((h) => !h.downed && !h.escaped && !w.hidden[h.id]) ?? humans[0];
      let tx = p.x, tz = p.z, near = 2.6;
      if (downed) { tx = downed.x; tz = downed.z; near = 1.4; }
      else if (w.doors['3']) { const c = cellCenter(14, 23); tx = c.x; tz = c.z; near = 0.5; }
      else if (leader) { tx = leader.x; tz = leader.z; }
      const d = Math.hypot(tx - p.x, tz - p.z);
      if (downed && d < 2) {
        b.revive += dt; p.moving = false; p.crouch = true;
        if (b.revive > 3) { b.revive = 0; this.revive(downed, p); }
        continue;
      }
      b.revive = 0; p.crouch = false;
      if (!downed && d < 4.5 && this.monster.mode !== 'chase') {
        const cnt = this.items.find((i) => i.kind === 'container' && w.opened[i.id] === undefined && i.room !== 'ward' && Math.hypot(i.x - p.x, i.z - p.z) < 2.2);
        if (cnt) {
          if (b.searchId !== cnt.id) { b.searchId = cnt.id; b.search = 0; }
          b.search += dt; p.moving = false;
          p.yaw = Math.atan2(-(cnt.x - p.x), -(cnt.z - p.z));
          if (b.search > SEARCH_TIME[cnt.sub!] * 1.3) { this.interact(p, cnt.id); b.search = 0; }
          continue;
        }
      }
      if (d < near) { p.moving = false; p.run = false; continue; }
      b.repath -= dt;
      if (b.repath <= 0 || !b.path.length) {
        const s = toCell(p.x, p.z), t = toCell(tx, tz);
        b.path = bfs(s.cx, s.cz, t.cx, t.cz, (cx, cz) => isSolid(cx, cz, w.doors)) ?? [];
        b.repath = 0.8;
      }
      let nx = tx, nz = tz;
      if (b.path.length > 1 || (b.path.length === 1 && d > CELL)) {
        const c = cellCenter(b.path[0].cx, b.path[0].cz);
        nx = c.x; nz = c.z;
        if (Math.hypot(c.x - p.x, c.z - p.z) < 0.4) b.path.shift();
      }
      const dx = nx - p.x, dz = nz - p.z, dd = Math.hypot(dx, dz) || 1;
      const sp = d > 8 ? 4.2 : 2.5;
      p.x += (dx / dd) * Math.min(dd, sp * dt); p.z += (dz / dd) * Math.min(dd, sp * dt);
      p.yaw = Math.atan2(-dx, -dz); p.pitch = -0.1;
      p.moving = true; p.run = sp > 3; p.fl = true;
    }
  }
}
