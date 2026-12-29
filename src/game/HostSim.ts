// Sunucu-otoriter simülasyon (oda sahibinin tarayıcısında çalışır)
import { SEARCH_TIME, buildInteractables, type Interactable } from './interactables';
import { CELL, ROOMS, VENTS, cellAt, cellCenter, findAll, isSolid, portalOf, roomAt, toCell } from './map';
import { DIFF, MKIND, MonsterAI } from './monster';
import { bfs, lineOfSight } from './pathfinding';
import { rng } from '../engine/textures';
import { NOTES } from './story';
import type { DeathVariant, Difficulty, GameEvent, ItemType, LobbyPlayer, MonsterKind, PlayerNet, ToClient, ToHost, WorldState } from './types';

// zorluğa göre değişir (setDifficulty); canlı bağlama ile Game de güncel değeri görür
export let BLEED_OUT = 30;   // yerde bu kadar saniye kaldırılmazsan ölürsün
export let ROOM_TIME = 35;
export function setDifficulty(d: Difficulty = 'normal') {
  const T = { easy: [42, 45, 0.85, 0.7], normal: [30, 35, 1, 1], hard: [22, 27, 1.15, 1.35] }[d];
  BLEED_OUT = T[0]; ROOM_TIME = T[1]; DIFF.speed = T[2]; DIFF.hearing = T[3];
}
const STUN = 15;
export const GATE_TIME = 25;   // zincir kesildikten sonra kapı motoru
const EAST_ROOMS = ['xray', 'laundry', 'chapel', 'director'];
const WEST_ROOMS = ['nurse', 'or', 'archive', 'pharmacy', 'doctor', 'security', 'morgue', 'storage'];

export function initialWorld(nPlayers: number): WorldState {
  void nPlayers;
  const roomTimers: Record<string, number> = {};
  ROOMS.filter((r) => r.timed).forEach((r) => (roomTimers[r.id] = ROOM_TIME));
  return {
    stage: 1, doors: {}, flashlights: {}, fileRead: false, breaker: false,
    opened: {}, taken: {}, key: 0, crowbar: 0, sewerOpen: false, fuses: 0, fuel: 0, fuelPoured: 0, fusesInstalled: false, generator: false,
    gunOwner: '', ammo: 0, pills: 0, notes: [], hidden: {}, roomTimers, alarmRoom: '', alarmUntil: 0,
    cutter: 0, chainCut: false, gateOpenAt: 0,
    stunUntil: 0, powerOutUntil: 0, monsterKind: 'normal', ended: null, time: 0,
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

  constructor(lobby: LobbyPlayer[], private out: (m: ToClient) => void, diff: Difficulty = 'normal', kind: MonsterKind = 'normal') {
    setDifficulty(diff);
    MKIND.kind = kind;
    this.world = initialWorld(lobby.length);
    this.world.monsterKind = kind;
    lobby.forEach((lp, i) => {
      const s = this.spawns[i % this.spawns.length];
      const c = cellCenter(s.cx, s.cz);
      const p: PlayerNet = {
        id: lp.id, name: lp.name, color: lp.color, char: lp.char ?? 0, x: c.x, y: 0, z: c.z, yaw: Math.PI, pitch: 0,
        fl: false, run: false, crouch: false, moving: false, holding: false, downed: false, downedAt: 0, dead: false, escaped: false, bot: lp.bot,
      };
      this.players.set(lp.id, p);
      if (lp.bot) { this.bots.push({ p, path: [], repath: 0, revive: 0, search: 0, searchId: '' }); this.world.flashlights[lp.id] = true; p.fl = true; }
    });
    this.distribute();
    this.monster = new MonsterAI(26, 12);
  }

  /** Eşyaları kaplara rastgele dağıt (fenerler artık koğuştaki masada) */
  private distribute() {
    const r = this.rand;
    const shuffle = <T,>(a: T[]) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const cont = this.items.filter((i) => i.kind === 'container');
    const put = (it: Interactable | undefined, item: ItemType, note?: number) => { if (it && !this.contents.has(it.id)) this.contents.set(it.id, { item, note }); };
    const ward = shuffle(cont.filter((i) => i.room === 'ward'));
    const boiler = shuffle(cont.filter((i) => i.room === 'boiler'));
    const west = shuffle(cont.filter((i) => WEST_ROOMS.includes(i.room)));
    const east = shuffle(cont.filter((i) => EAST_ROOMS.includes(i.room)));
    const lobby = shuffle(cont.filter((i) => i.room === 'lobby'));
    put(ward[0], 'note', 0);
    put(ward[1], 'battery');
    put(shuffle(cont.filter((i) => i.room === 'security'))[0], 'gun');
    put(shuffle([...ward.slice(2), ...west.filter((i) => i.room !== 'security')]).find((i) => !this.contents.has(i.id)), 'key');
    // üç sigorta üç farklı batı odasında
    const used = new Set<string>();
    for (const it of west) { if (used.size >= 3) break; if (used.has(it.room) || this.contents.has(it.id)) continue; used.add(it.room); put(it, 'fuse'); }
    put(boiler[0], 'fuel');
    const freeIn = (list: Interactable[]) => list.find((i) => !this.contents.has(i.id));
    put(freeIn(west.filter((i) => !used.has(i.room))) ?? freeIn(west), 'fuel');
    put(freeIn(east), 'cutter');
    const base = shuffle(cont.filter((i) => i.room.startsWith('b_')));
    put(base.find((i) => i.room !== 'b_landing' && !this.contents.has(i.id)), 'crowbar');
    put(freeIn(base), 'ammo'); put(freeIn(base), 'battery'); put(freeIn(base), 'pill');
    put(freeIn(west), 'ammo'); put(freeIn(east), 'ammo');
    put(freeIn(west), 'pill'); put(freeIn(west), 'pill'); put(freeIn(east), 'pill');
    put(freeIn(west), 'battery'); put(freeIn(west), 'battery'); put(freeIn(east), 'battery'); put(freeIn(lobby), 'battery');
    // notlar: önce batı, son ikisi doğu kanadında
    for (let n = 1; n < NOTES.length; n++) put(n >= NOTES.length - 2 ? freeIn(east) ?? freeIn(west) : freeIn(west) ?? freeIn(east), 'note', n);
    for (const b of boiler) if (!this.contents.has(b.id)) put(b, r() < 0.5 ? 'battery' : '');
  }

  private get list() { return [...this.players.values()]; }
  private lastJs = -99; private endAt = 0;
  private nextOutage = 0; private powerWasOut = false; private thunderT = 8;
  emit(ev: GameEvent) { if (ev.e === 'jumpscare') this.lastJs = this.world.time; this.out({ t: 'ev', ev }); }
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
      if (w.ended || p.dead) return;
      const hid = w.hidden[pid];
      Object.assign(p, m.p);
      if (hid) { const l = this.items.find((i) => i.id === hid)!; p.x = l.x; p.z = l.z; p.moving = false; p.fl = false; }
      if (p.downed) { p.run = false; p.crouch = false; p.fl = false; }
      if (!w.flashlights[pid]) p.fl = false;
    } else if (m.t === 'interact') this.interact(p, m.id);
    else if (m.t === 'revive') {
      const t = this.players.get(m.target);
      if (t && t.downed && !t.dead && !p.downed && !p.dead && Math.hypot(t.x - p.x, t.z - p.z) < 3) this.revive(t, p);
    } else if (m.t === 'shoot') this.shoot(p, m.yaw, m.pitch);
    else if (m.t === 'pill') {
      if (w.pills > 0 && !p.downed) { w.pills--; this.emit({ e: 'pill', pid }); }
    } else if (m.t === 'voice') {
      // konuşma sesi: yüksekliğine göre 5–20 m'den duyulur (dolapta bile)
      if (p.dead || p.escaped || w.ended) return;
      const lv = Math.max(0, Math.min(1, m.level));
      this.monster.hear(p.x, p.z, (5 + lv * 15) * DIFF.hearing, this.mh());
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
    if (p.downed || p.dead || p.escaped || w.ended) return;
    const it = this.items.find((i) => i.id === id);
    if (!it) return;
    if (w.hidden[p.id]) { if (w.hidden[p.id] === id) this.unhide(p); return; }
    if (Math.hypot(it.x - p.x, it.z - p.z) > 3) return;
    const snd = (s: Extract<GameEvent, { e: 'sound' }>['s']) => this.emit({ e: 'sound', s, x: it.x, z: it.z });
    switch (it.kind) {
      case 'file': w.fileRead = true; this.emit({ e: 'file', pid: p.id }); break;
      case 'fltable':
        if (w.flashlights[p.id]) return;
        w.flashlights[p.id] = true; snd('pickup');
        this.emit({ e: 'found', pid: p.id, id, item: 'flashlight' });
        break;
      case 'vent': {
        const pair = VENTS.find(([a, b]) => (a[0] === it.cx && a[1] === it.cz) || (b[0] === it.cx && b[1] === it.cz));
        if (!pair) return;
        const [dx, dz] = pair[0][0] === it.cx && pair[0][1] === it.cz ? pair[1] : pair[0];
        const dest = this.items.find((i) => i.kind === 'vent' && i.cx === dx && i.cz === dz);
        if (!dest) return;
        const c = cellCenter(dx, dz);
        snd('vent');
        this.emit({ e: 'vent', pid: p.id, x: c.x, z: c.z, yaw: dest.face + Math.PI });
        setTimeout(() => this.emit({ e: 'sound', s: 'vent', x: dest.x, z: dest.z }), 1800);
        this.monster.hear(it.x, it.z, 5, this.mh());
        break;
      }
      case 'breaker':
        if (w.breaker) return;
        if (!w.flashlights[p.id]) { this.msg('Karanlıkta şalteri bulamıyorsun. Önce masadaki feneri al.'); return; }
        w.breaker = true; w.doors['1'] = true; w.stage = 2; snd('breaker');
        this.emit({ e: 'sound', s: 'door', x: 3 * CELL + 1.25, z: 7 * CELL + 1.25 });
        this.msg('Koğuş kapısı açıldı. Uzaklarda bir şey çığlık attı.', 'warn');
        this.msg('Sigorta kutusunun üç sigortası sökülmüş. Odaları ara: çekmeceler, sandıklar, dolaplar.', 'info');
        break;
      case 'container': {
        const c = this.contents.get(id) ?? { item: '' as ItemType };
        if (w.opened[id] === undefined) {
          // tek basışta açılır; eşya içinde görünür
          w.opened[id] = c.item;
          snd('open');
          this.monster.hear(it.x, it.z, 6, this.mh());
          this.emit({ e: 'opened', pid: p.id, id, item: c.item });
          return;
        }
        if (!c.item || w.taken[id]) return;
        w.taken[id] = true;
        this.give(p, c.item, c.note);
        this.emit({ e: 'found', pid: p.id, id, item: c.item, note: c.note });
        break;
      }
      case 'stairs': {
        const down = it.cz < 25;
        const to = portalOf(it.cx, it.cz); if (!to) break;
        const dest = this.items.find((i) => i.kind === 'stairs' && i.cx === to.cx && i.cz === to.cz) ?? { cx: to.cx, cz: to.cz };
        const c = cellCenter(dest.cx, dest.cz);
        // varınca merdivenden bir adım uzağa (odanın içine) bırak
        const ox = down ? 1.6 : 1.6, oz = 0;
        p.x = c.x + ox; p.z = c.z + oz;
        this.emit({ e: 'stairs', pid: p.id, x: p.x, z: p.z, yaw: -Math.PI / 2, down });
        this.emit({ e: 'sound', s: 'stairs', x: c.x, z: c.z });
        break;
      }
      case 'grate':
        if (w.sewerOpen) {
          // kanalizasyondan kaç: avluya çık
          p.escaped = true; w.escapeRoute = w.escapeRoute ?? 'sewer';
          const y = cellCenter(45, 19); p.x = y.x; p.z = y.z;
          this.emit({ e: 'escaped', pid: p.id });
          this.msg(`${p.name} kanalizasyondan kaçtı!`, 'info');
          return;
        }
        if (w.stage < 4 || w.crowbar <= 0) { snd('locked'); return; }
        w.sewerOpen = true; snd('grate');
        this.monster.hear(it.x, it.z, 999, this.mh(), true);
        this.msg(`${p.name} kanalizasyon ızgarasını söktü! Bodrumdan kaçış yolu açık.`, 'warn');
        break;
      case 'sdoor':
        if (w.doors['3']) return;
        if (w.key <= 0) { snd('locked'); return; }
        w.key--; w.doors['3'] = true;
        this.emit({ e: 'sound', s: 'door', x: it.x, z: it.z + 1 });
        this.msg(`${p.name} güvenlik odasının kilidini açtı.`, 'warn');
        break;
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
        w.generator = true; w.stage = 4; w.doors['4'] = true; snd('generator');
        for (const z of [8, 15]) this.emit({ e: 'sound', s: 'door', x: 29 * CELL + 1.25, z: z * CELL + 1.25 });
        this.monster.hear(it.x, it.z, 99, this.mh(), true);
        this.msg('Jeneratör kükreyerek çalıştı. Doğu kanadının kapıları açıldı!', 'warn');
        this.msg('Ana giriş kapısı zincirli. Doğu kanadında bir zincir makası bul.', 'info');
        break;
      case 'gate':
        if (w.chainCut || w.stage < 4) return;
        if (w.cutter <= 0) { snd('locked'); this.msg('Zincir kalın. Bir zincir makası lazım — doğu kanadı odalarını ara.'); return; }
        w.chainCut = true; w.gateOpenAt = w.time + GATE_TIME;
        snd('chain');
        this.emit({ e: 'gate', x: it.x, z: it.z });
        this.monster.hear(it.x, it.z, 999, this.mh(), true);
        this.msg(`${p.name} zinciri kesti! Kapı motoru çalıştı — ${GATE_TIME} saniye dayanın!`, 'warn');
        break;
    }
  }

  private give(p: PlayerNet, item: ItemType, note?: number) {
    const w = this.world;
    switch (item) {
      case 'flashlight': w.flashlights[p.id] = true; break;
      case 'fuse': w.fuses++; this.msg(`${p.name} bir sigorta buldu (${w.fuses}/3).`); break;
      case 'fuel': w.fuel++; this.msg(`${p.name} bir benzin bidonu buldu.`); break;
      case 'crowbar': w.crowbar++; this.msg(`${p.name} paslı bir levye buldu. Kanalizasyon ızgarası...`, 'warn'); break;
      case 'key': w.key++; this.msg(`${p.name} bir anahtar buldu — üzerinde "GÜVENLİK" yazıyor.`, 'warn'); break;
      case 'cutter': w.cutter++; this.msg(`${p.name} bir zincir makası buldu! Ana kapıya — giriş holüne.`, 'warn'); break;
      case 'gun': if (!w.gunOwner) w.gunOwner = p.id; w.ammo += 2; this.msg(`${p.name} bir kurusıkı tabanca buldu.`, 'warn'); break;
      case 'ammo': w.ammo += 2; break;
      case 'pill': w.pills++; break;
      case 'note': if (note !== undefined && !w.notes.includes(note)) w.notes.push(note); break;
    }
  }

  tick(dt: number) {
    const w = this.world;
    w.time += dt;
    const list = this.list;

    if (!w.ended) {
      for (const r of ROOMS) {
        if (!r.timed) continue;
        const inside = list.some((p) => !p.downed && !p.dead && !p.escaped && !w.hidden[p.id] && roomAt(p.x, p.z)?.id === r.id);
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
        } else w.roomTimers[r.id] = Math.min(ROOM_TIME, w.roomTimers[r.id] + dt * 0.5);
      }
      if (w.alarmRoom && w.time > w.alarmUntil) w.alarmRoom = '';

      // ana kapı
      if (w.chainCut && !w.doors['5'] && w.time >= w.gateOpenAt) {
        w.doors['5'] = true;
        this.emit({ e: 'sound', s: 'door', x: 41 * CELL + 1.25, z: 19 * CELL + 1.25 });
        this.msg('ANA KAPI AÇILDI! Avluya koşun — düşeni bırakmayın!', 'warn');
      }
      // avluya çıkan kurtulur
      for (const p of list) {
        if (p.escaped || p.downed || p.dead) continue;
        const c = toCell(p.x, p.z);
        if (cellAt(c.cx, c.cz) === 'X') {
          p.escaped = true; delete w.hidden[p.id]; w.escapeRoute = w.escapeRoute ?? 'gate';
          this.emit({ e: 'escaped', pid: p.id });
          this.msg(`${p.name} hastaneden kaçtı!`, 'info');
        }
      }
      // kanama → ölüm
      for (const p of list) {
        if (p.downed && !p.dead && w.time - p.downedAt > BLEED_OUT) {
          p.dead = true;
          this.emit({ e: 'died', pid: p.id });
          this.msg(`${p.name} kan kaybından öldü.`, 'warn');
        }
      }
      // ayakta kimse kalmadıysa oyun biter
      const standing = list.filter((p) => !p.downed && !p.dead && !p.escaped);
      // son kişi yakalandıysa önce jumpscare oynasın, sonra bitiş
      if (list.length && standing.length === 0 && !this.endAt) this.endAt = w.time + (w.time - this.lastJs < 1 ? 3.9 : 0.4);
      if (standing.length > 0) this.endAt = 0;
      if (list.length && standing.length === 0 && this.endAt && w.time >= this.endAt) {
        const esc = list.filter((p) => p.escaped).map((p) => p.id);
        const humans = list.filter((p) => !p.bot).length;
        const variant: DeathVariant = humans <= 1 ? 'morgue' : w.stage <= 2 ? 'saw' : w.stage >= 4 ? 'fuel' : (this.rand() < 0.5 ? 'faces' : 'morgue');
        w.ended = { reason: esc.length ? 'escape' : 'wipe', escaped: esc, left: list.filter((p) => !p.escaped).map((p) => p.id), time: w.time, variant };
        w.stage = 5;
        list.forEach((p) => { if (!p.escaped) p.dead = true; });
      }
      // elektrik kesintisi: sigorta aşamasından sonra arada bir 18-28 sn karanlık
      if (w.stage >= 2) {
        if (!this.nextOutage) this.nextOutage = w.time + 160 + this.rand() * 90;
        if (w.time >= this.nextOutage && w.time >= w.powerOutUntil) {
          w.powerOutUntil = w.time + 12 + this.rand() * 6;
          this.nextOutage = w.powerOutUntil + 240 + this.rand() * 120;
          this.emit({ e: 'power', on: false });
          this.msg('Elektrik zayıfladı! Işıklar söndü sönecek... sessiz ol.', 'warn');
          this.powerWasOut = true;
        }
      }
      if (this.powerWasOut && w.time >= w.powerOutUntil) { this.powerWasOut = false; this.emit({ e: 'power', on: true }); this.msg('Işıklar titreyerek geri geldi.'); }
      // fırtına: yıldırım (herkes aynı anda görür)
      this.thunderT -= dt;
      if (this.thunderT <= 0) {
        this.thunderT = 14 + this.rand() * 26;
        this.emit({ e: 'thunder', power: 0.5 + this.rand() * 0.5, delay: 0.3 + this.rand() * 2.2 });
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
      if (p.downed || p.dead || p.escaped) { p.moving = false; continue; }
      const downed = this.list.find((o) => o !== p && o.downed && !o.dead);
      const leader = humans.find((h) => !h.downed && !h.dead && !h.escaped && !w.hidden[h.id]) ?? humans.find((h) => !h.escaped && !h.dead);
      let tx = p.x, tz = p.z, near = 2.6;
      if (downed) { tx = downed.x; tz = downed.z; near = 1.4; }
      else if (w.doors['5']) { const c = cellCenter(44, 19); tx = c.x; tz = c.z; near = 0.5; }
      else if (w.sewerOpen) { const g = this.items.find((i) => i.kind === 'grate')!; tx = g.x; tz = g.z; near = 0.9; if (Math.hypot(g.x - p.x, g.z - p.z) < 1.2) { this.interact(p, g.id); continue; } }
      else if (leader) { tx = leader.x; tz = leader.z; }
      const d = Math.hypot(tx - p.x, tz - p.z);
      if (downed && d < 2) {
        b.revive += dt; p.moving = false; p.crouch = true;
        if (b.revive > 3) { b.revive = 0; this.revive(downed, p); }
        continue;
      }
      b.revive = 0; p.crouch = false;
      if (!downed && d < 4.5 && this.monster.mode !== 'chase') {
        const cnt = this.items.find((i) => i.kind === 'container' && (w.opened[i.id] === undefined || (w.opened[i.id] && !w.taken[i.id])) && i.room !== 'ward' && Math.hypot(i.x - p.x, i.z - p.z) < 2.2);
        if (cnt) {
          if (b.searchId !== cnt.id) { b.searchId = cnt.id; b.search = 0; }
          b.search += dt; p.moving = false;
          p.yaw = Math.atan2(-(cnt.x - p.x), -(cnt.z - p.z));
          if (b.search > SEARCH_TIME[cnt.sub!] * 0.6) { this.interact(p, cnt.id); b.search = 0; }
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
        if (Math.hypot(c.x - p.x, c.z - p.z) > CELL * 2.5) { const pc = toCell(p.x, p.z), pt = portalOf(pc.cx, pc.cz); if (pt && pt.cx === b.path[0].cx && pt.cz === b.path[0].cz) { p.x = c.x; p.z = c.z; b.path.shift(); continue; } }
        else if (Math.hypot(c.x - p.x, c.z - p.z) < 0.4) b.path.shift();
      }
      const dx = nx - p.x, dz = nz - p.z, dd = Math.hypot(dx, dz) || 1;
      const sp = d > 8 ? 4.2 : 2.5;
      p.x += (dx / dd) * Math.min(dd, sp * dt); p.z += (dz / dd) * Math.min(dd, sp * dt);
      p.yaw = Math.atan2(-dx, -dz); p.pitch = -0.1;
      p.moving = true; p.run = sp > 3; p.fl = true;
    }
  }
}
