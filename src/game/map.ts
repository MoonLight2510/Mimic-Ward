// Çamlıca Sanatoryumu — dar, sıkışık ızgara harita.
// Lejant:
//  #  duvar              .  zemin
//  1  koğuş kapısı (şalterle açılır)   2  kazan dairesi kapısı (sigortalarla)
//  3  asansör kapısı     E  asansör kabini
//  S  doğma noktası      f  hasta dosyası (duvar panosu)   b  acil şalter
//  x  sigorta kutusu     g  jeneratör      e  asansör çağırma paneli
//  n  komodin (çekmece)  D  masa (çekmeceler)  c  sandık  K  dosya dolabı   L  saklanma dolabı (metal)
//  B  yatak  s sedye  i serum askısı  w tekerlekli sandalye
export const CELL = 2.5;
export const WALL_H = 2.9;

export const MAP: string[] = [
  '##############################',
  '#Bn.Bn.#K.D.K#K..K.L#KKK.KKKL#',
  '#L....f#.....#.s..s.#........#',
  '#.S..SL#c...L#L....L#.K.K.K.c#',
  '#.S..S.#L...L#c.i..c#L......L#',
  '#L....n#D..c.#.....L#.K.K.K.D#',
  '#Bn..Lb#L...K#D....K#c.L.....#',
  '###1######.#####.#######.#####',
  '#............................#',
  '##.###.##.#####.###.###.##.###',
  '#K..K#.#D..K#K..L#c..K#.#c..c#',
  '#L..L#.#L..L#L...#s..s#.#L..L#',
  '#c..L#.#L..c#D..c#L..L#.#K..L#',
  '#D..K#.#K..D#K..L#L.sc#.#c..c#',
  '######.################.######',
  '#............x...............#',
  '##############2###############',
  '#####c..................L#####',
  '#####L...................#####',
  '#####....K....g.....K....#####',
  '#####...................L#####',
  '#####L.......e..........c#####',
  '##############3###############',
  '#############EEE##############',
  '##############################',
];

export const W = MAP[0].length;
export const H = MAP.length;

export type DoorId = '1' | '2' | '3';

export function cellAt(cx: number, cz: number): string {
  if (cx < 0 || cz < 0 || cx >= W || cz >= H) return '#';
  return MAP[cz][cx];
}
export const cellCenter = (cx: number, cz: number) => ({ x: cx * CELL + CELL / 2, z: cz * CELL + CELL / 2 });
export const toCell = (x: number, z: number) => ({ cx: Math.floor(x / CELL), cz: Math.floor(z / CELL) });
export const wp = (cx: number, cz: number, y = 1.6): [number, number, number] => [cx * CELL + CELL / 2, y, cz * CELL + CELL / 2];

export function isDoor(c: string): c is DoorId { return c === '1' || c === '2' || c === '3'; }

export function isSolid(cx: number, cz: number, openDoors: Record<string, boolean>): boolean {
  const c = cellAt(cx, cz);
  if (c === '#') return true;
  if (isDoor(c)) return !openDoors[c];
  return false;
}

export function findAll(ch: string): { cx: number; cz: number }[] {
  const out: { cx: number; cz: number }[] = [];
  for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) if (MAP[z][x] === ch) out.push({ cx: x, cz: z });
  return out;
}

export interface Room { id: string; name: string; x0: number; z0: number; x1: number; z1: number; timed: boolean; door: [number, number] }
export const ROOMS: Room[] = [
  { id: 'ward', name: 'KARANTİNA KOĞUŞU', x0: 1, z0: 1, x1: 6, z1: 6, timed: false, door: [3, 7] },
  { id: 'nurse', name: 'HEMŞİRE ODASI', x0: 8, z0: 1, x1: 12, z1: 6, timed: true, door: [10, 7] },
  { id: 'or', name: 'AMELİYATHANE', x0: 14, z0: 1, x1: 19, z1: 6, timed: true, door: [16, 7] },
  { id: 'archive', name: 'ARŞİV', x0: 21, z0: 1, x1: 28, z1: 6, timed: true, door: [24, 7] },
  { id: 'pharmacy', name: 'ECZANE', x0: 1, z0: 10, x1: 4, z1: 13, timed: true, door: [2, 9] },
  { id: 'doctor', name: 'DOKTOR ODASI', x0: 8, z0: 10, x1: 11, z1: 13, timed: true, door: [9, 9] },
  { id: 'security', name: 'GÜVENLİK ODASI', x0: 13, z0: 10, x1: 16, z1: 13, timed: true, door: [15, 9] },
  { id: 'morgue', name: 'MORG', x0: 18, z0: 10, x1: 21, z1: 13, timed: true, door: [19, 9] },
  { id: 'storage', name: 'DEPO', x0: 25, z0: 10, x1: 28, z1: 13, timed: true, door: [26, 9] },
  { id: 'boiler', name: 'KAZAN DAİRESİ', x0: 5, z0: 17, x1: 24, z1: 21, timed: false, door: [14, 16] },
];
const CORRIDORS = [
  { name: 'ANA KORİDOR', x0: 1, z0: 8, x1: 28, z1: 8 },
  { name: 'ALT KORİDOR', x0: 1, z0: 15, x1: 28, z1: 15 },
  { name: 'GEÇİT', x0: 6, z0: 9, x1: 6, z1: 14 },
  { name: 'GEÇİT', x0: 23, z0: 9, x1: 23, z1: 14 },
  { name: 'ASANSÖR', x0: 13, z0: 22, x1: 15, z1: 23 },
];
export function roomAt(x: number, z: number): Room | null {
  const { cx, cz } = toCell(x, z);
  for (const r of ROOMS) if (cx >= r.x0 && cx <= r.x1 && cz >= r.z0 && cz <= r.z1) return r;
  return null;
}
export function zoneAt(x: number, z: number): string {
  const r = roomAt(x, z); if (r) return r.name;
  const { cx, cz } = toCell(x, z);
  for (const c of CORRIDORS) if (cx >= c.x0 && cx <= c.x1 && cz >= c.z0 && cz <= c.z1) return c.name;
  return '';
}

/** Tavan lambaları: 0 normal, 1 titrek, 2 ölü */
export const FIXTURES: { cx: number; cz: number; kind: 0 | 1 | 2 }[] = [
  { cx: 3, cz: 2, kind: 0 }, { cx: 3, cz: 5, kind: 1 },
  { cx: 10, cz: 3, kind: 1 }, { cx: 16, cz: 2, kind: 0 }, { cx: 17, cz: 5, kind: 1 },
  { cx: 23, cz: 2, kind: 1 }, { cx: 26, cz: 4, kind: 0 },
  { cx: 3, cz: 8, kind: 0 }, { cx: 9, cz: 8, kind: 1 }, { cx: 14, cz: 8, kind: 2 }, { cx: 19, cz: 8, kind: 1 }, { cx: 25, cz: 8, kind: 0 },
  { cx: 6, cz: 11, kind: 1 }, { cx: 23, cz: 12, kind: 1 },
  { cx: 2, cz: 11, kind: 1 }, { cx: 10, cz: 11, kind: 0 }, { cx: 14, cz: 12, kind: 1 }, { cx: 20, cz: 12, kind: 2 }, { cx: 27, cz: 11, kind: 1 },
  { cx: 4, cz: 15, kind: 1 }, { cx: 11, cz: 15, kind: 0 }, { cx: 18, cz: 15, kind: 1 }, { cx: 25, cz: 15, kind: 0 },
  { cx: 8, cz: 18, kind: 1 }, { cx: 14, cz: 18, kind: 0 }, { cx: 20, cz: 20, kind: 1 },
  { cx: 14, cz: 23, kind: 0 },
];

export const EMERGENCY: { cx: number; cz: number }[] = [
  { cx: 6, cz: 8 }, { cx: 16, cz: 8 }, { cx: 27, cz: 8 }, { cx: 6, cz: 13 }, { cx: 23, cz: 10 },
  { cx: 8, cz: 15 }, { cx: 21, cz: 15 }, { cx: 6, cz: 20 }, { cx: 23, cz: 18 }, { cx: 14, cz: 21 },
];

export type Side = 'N' | 'S' | 'E' | 'W';
export const SIGNS: { cx: number; cz: number; side: Side; text: string; kind: 'room' | 'exit' | 'warn' }[] = [
  { cx: 2, cz: 8, side: 'N', text: 'B-101 KARANTİNA', kind: 'room' },
  { cx: 9, cz: 8, side: 'N', text: 'B-102 HEMŞİRE', kind: 'room' },
  { cx: 15, cz: 8, side: 'N', text: 'B-103 AMELİYAT', kind: 'room' },
  { cx: 23, cz: 8, side: 'N', text: 'B-104 ARŞİV', kind: 'room' },
  { cx: 3, cz: 8, side: 'S', text: 'B-105 ECZANE', kind: 'room' },
  { cx: 10, cz: 8, side: 'S', text: 'B-106 DOKTOR', kind: 'room' },
  { cx: 14, cz: 8, side: 'S', text: 'B-107 GÜVENLİK', kind: 'room' },
  { cx: 20, cz: 8, side: 'S', text: 'B-108 MORG', kind: 'room' },
  { cx: 27, cz: 8, side: 'S', text: 'B-109 DEPO', kind: 'room' },
  { cx: 15, cz: 15, side: 'S', text: 'KAZAN DAİRESİ', kind: 'warn' },
  { cx: 12, cz: 15, side: 'N', text: 'EXIT ↓', kind: 'exit' },
  { cx: 14, cz: 21, side: 'E', text: 'EXIT', kind: 'exit' },
];
