import { CELL, H, MAP, W, cellAt, cellCenter, roomAt } from './map';
import type { WorldState } from './types';

export type IKind = 'file' | 'breaker' | 'fusebox' | 'generator' | 'container' | 'locker' | 'fltable' | 'vent' | 'gate';
export type CSub = 'nightstand' | 'desk' | 'chest' | 'cabinet';

export interface Interactable {
  id: string; kind: IKind; sub?: CSub;
  cx: number; cz: number;
  x: number; y: number; z: number;
  face: number;      // yüzün baktığı yön (rad, +Z = 0)
  room: string;
}

const CHAR: Record<string, [IKind, CSub?]> = {
  f: ['file'], b: ['breaker'], x: ['fusebox'], g: ['generator'], T: ['fltable'], V: ['vent'], G: ['gate'],
  n: ['container', 'nightstand'], D: ['container', 'desk'], c: ['container', 'chest'], K: ['container', 'cabinet'], L: ['locker'],
};
const WALL_MOUNTED: IKind[] = ['breaker', 'fusebox', 'file', 'vent', 'gate'];
const AGAINST_WALL: (IKind | CSub)[] = ['locker', 'cabinet', 'nightstand', 'desk', 'chest'];
const HEIGHT: Record<string, number> = { file: 1.45, breaker: 1.4, fusebox: 1.4, fltable: 0.85, vent: 0.38, gate: 1.15, generator: 0.7, nightstand: 0.55, desk: 0.75, chest: 0.45, cabinet: 1.0, locker: 1.1 };

export function buildInteractables(): Interactable[] {
  const list: Interactable[] = [];
  let n = 0;
  for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
    const def = CHAR[MAP[z][x]];
    if (!def) continue;
    const [kind, sub] = def;
    const c = cellCenter(x, z);
    let px = c.x, pz = c.z, face = 0;
    const dirs: [number, number, number][] = [[0, -1, 0], [0, 1, Math.PI], [-1, 0, Math.PI / 2], [1, 0, -Math.PI / 2]];
    const mounted = WALL_MOUNTED.includes(kind);
    if (mounted || AGAINST_WALL.includes(sub ?? kind)) {
      for (const [dx, dz, f] of dirs) {
        if (cellAt(x + dx, z + dz) === '#') {
          const off = mounted ? CELL / 2 - 0.1 : kind === 'locker' ? CELL / 2 - 0.4 : sub === 'cabinet' ? CELL / 2 - 0.35 : CELL / 2 - 0.45;
          px += dx * off; pz += dz * off; face = f; break;
        }
      }
    }
    const room = roomAt(c.x, c.z)?.id ?? '';
    list.push({ id: `${sub ?? kind}${n++}`, kind, sub, cx: x, cz: z, x: px, y: HEIGHT[sub ?? kind] ?? 1, z: pz, face, room });
  }
  return list;
}

export const SEARCH_TIME: Record<CSub, number> = { nightstand: 1.0, desk: 1.4, chest: 1.9, cabinet: 1.6 };
const SUB_NAME: Record<CSub, string> = { nightstand: 'komodini', desk: 'masa çekmecelerini', chest: 'sandığı', cabinet: 'dolabı' };

export function promptFor(it: Interactable, w: WorldState, pid: string): string | null {
  switch (it.kind) {
    case 'file': return '[E] Panodaki dosyayı oku';
    case 'breaker': return w.breaker ? null : (w.flashlights[pid] ? '[E] Acil şalteri indir' : '[E] Acil şalter (karanlıkta bir şey göremiyorsun...)');
    case 'container': return w.opened[it.id] !== undefined ? null : `[E basılı] ${SUB_NAME[it.sub!]} ara`;
    case 'locker': {
      const occ = Object.entries(w.hidden).find(([, l]) => l === it.id);
      if (occ && occ[0] !== pid) return null;
      return occ ? '[E] Dolaptan çık' : '[E] Dolaba saklan';
    }
    case 'fusebox':
      if (w.fusesInstalled) return null;
      return w.fuses >= 3 ? '[E] Sigortaları tak' : `Sigorta kutusu — boş yuvalar (${w.fuses}/3 sigorta sende)`;
    case 'generator':
      if (w.stage < 3 || w.generator) return null;
      if (w.fuelPoured < 2) return w.fuel > 0 ? `[E] Benzin doldur (${w.fuelPoured}/2)` : `Jeneratör — depo boş (${w.fuelPoured}/2 bidon)`;
      return '[E basılı] Jeneratörü çalıştır (GÜRÜLTÜLÜ)';
    case 'fltable': return w.flashlights[pid] ? null : '[E] Masadaki el fenerini al';
    case 'vent': return '[E] Havalandırmaya gir (sürün)';
    case 'gate':
      if (w.chainCut) return null;
      if (w.stage < 4) return 'Ana giriş kapısı — zincirli. Kapı motorunda elektrik yok.';
      if (w.cutter <= 0) return 'Ana kapı zincirli — bir zincir makası bul (doğu kanadı odaları)';
      return '[E basılı] Zinciri kes (ÇOK GÜRÜLTÜLÜ)';
  }
}
