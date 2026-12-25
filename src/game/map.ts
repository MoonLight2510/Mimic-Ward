// Çamlıca Sanatoryumu — dar, sıkışık ızgara harita.
// Lejant:
//  #  duvar              .  zemin
//  1  koğuş kapısı (şalterle açılır)   2  kazan dairesi kapısı (sigortalarla)
//  3  güvenlik odası kapısı (anahtarla)   4  doğu kanadı kapıları (jeneratörle açılır)   5  ana giriş kapısı (zincir kesilince)
//  X  avlu (dışarısı)    T  fener masası   V  havalandırma girişi   G  ana kapı zinciri
//  S  doğma noktası      f  hasta dosyası (duvar panosu)   b  acil şalter
//  x  sigorta kutusu     g  jeneratör
//  Y/y  bodrum merdiveni (üst/alt)   Z  kanalizasyon ızgarası
//  n  komodin (çekmece)  D  masa (çekmeceler)  c  sandık  K  dosya dolabı   L  saklanma dolabı (metal)
//  B  yatak  s sedye  i serum askısı  w tekerlekli sandalye
export const CELL = 2.5;
export const WALL_H = 2.9;

export const MAP: string[] = [
  '#################################################',
  '#Bn.Bn.#K.D.K#K..KVL#KKKVKKKL#K.V.L#c.K.L########',
  '#L....f#....V#.s..s.#........#.s..L#....L########',
  '#.S..SL#c...L#L....L#.K.K.K.c#D...c#K.c..########',
  '#.ST.S.#L...L#c.i..c#L......L#...s.#...cK########',
  '#L....n#D..c.#.....L#.K.K.K.D#L...K#V...L########',
  '#Bn..Lb#L...K#D....K#c.L.....#c..LD#D..Lc########',
  '###1######.#####.#######.#######.#####.##########',
  '#Y...........................4...........########',
  '##.###.##.#####3###.###.##.#####.##.##.##########',
  '#K..K#.#D..K#K..L#c..K#.#c..c#L..K#.#K..L########',
  '#L..L#.#L..L#L...#s..s#.#L..L#c..L#.#D..K########',
  '#c..L#.#L..c#D..c#L..L#.#K..L#s..c#.#...c########',
  '#D.VK#.#KV.D#K..L#L.sc#.#c.Vc#LV.D#.#LV.L########',
  '######.################.###########.#############',
  '#............x...............4...........########',
  '##############2####################.######XXXXXX#',
  '#####c..................L#####L.c.K..Kc.L#XXXXXX#',
  '#####L...................#####..........G#XXXXXX#',
  '#####Y...K....g.....K....#####..D.....D..5XXXXXX#',
  '#####...................L#####...........#XXXXXX#',
  '#####L..................c#####L.c..L..c.L#XXXXXX#',
  '##########################################XXXXXX#',
  '#################################################',
  '#################################################',
  '#################################################',
  '#......c#K...c.n#K.c...K#K.......c###############',
  '#.y.....#.......#.......#.........###############',
  '#L......#L......#L.....D#..c.....L###############',
  '####.#######.#######.########.###################',
  '#y.......................................########',
  '#####.#########.#########.#########.#############',
  '#D.......K#K.......K#K.......c#c........K########',
  '#.........#.........#.........#..........########',
  '#...s.....#...s..s..#.........#..........########',
  '#.........#.........#.........#......Z...########',
  '#c.......L#L.......c#L.......D#L........c########',
  '#################################################',
  '#################################################',
];

export const W = MAP[0].length;
export const H = MAP.length;

export type DoorId = '1' | '2' | '3' | '4' | '5';

export function cellAt(cx: number, cz: number): string {
  if (cx < 0 || cz < 0 || cx >= W || cz >= H) return '#';
  return MAP[cz][cx];
}
export const cellCenter = (cx: number, cz: number) => ({ x: cx * CELL + CELL / 2, z: cz * CELL + CELL / 2 });
export const toCell = (x: number, z: number) => ({ cx: Math.floor(x / CELL), cz: Math.floor(z / CELL) });
export const wp = (cx: number, cz: number, y = 1.6): [number, number, number] => [cx * CELL + CELL / 2, y, cz * CELL + CELL / 2];

export function isDoor(c: string): c is DoorId { return c === '1' || c === '2' || c === '3' || c === '4' || c === '5'; }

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
  { id: 'xray', name: 'RÖNTGEN', x0: 30, z0: 1, x1: 34, z1: 6, timed: true, door: [32, 7] },
  { id: 'laundry', name: 'ÇAMAŞIRHANE', x0: 36, z0: 1, x1: 40, z1: 6, timed: true, door: [38, 7] },
  { id: 'chapel', name: 'ŞAPEL', x0: 30, z0: 10, x1: 33, z1: 13, timed: true, door: [32, 9] },
  { id: 'director', name: 'MÜDÜRİYET', x0: 37, z0: 10, x1: 40, z1: 13, timed: true, door: [38, 9] },
  { id: 'lobby', name: 'GİRİŞ HOLÜ', x0: 30, z0: 17, x1: 40, z1: 21, timed: false, door: [35, 16] },
  { id: 'b_landing', name: 'BODRUM — MERDİVEN', x0: 1, z0: 26, x1: 7, z1: 28, timed: false, door: [4, 29] },
  { id: 'b_cells', name: 'BODRUM — HÜCRELER', x0: 9, z0: 26, x1: 15, z1: 28, timed: false, door: [12, 29] },
  { id: 'b_store', name: 'BODRUM — ESKİ DEPO', x0: 17, z0: 26, x1: 23, z1: 28, timed: false, door: [20, 29] },
  { id: 'b_pipes', name: 'BODRUM — KAZAN BORULARI', x0: 25, z0: 26, x1: 33, z1: 28, timed: false, door: [29, 29] },
  { id: 'b_pit', name: 'BODRUM — OTOPSİ ÇUKURU', x0: 1, z0: 32, x1: 9, z1: 36, timed: false, door: [5, 31] },
  { id: 'b_bodies', name: 'BODRUM — CESET DEPOSU', x0: 11, z0: 32, x1: 19, z1: 36, timed: false, door: [15, 31] },
  { id: 'b_pump', name: 'BODRUM — SU POMPASI', x0: 21, z0: 32, x1: 29, z1: 36, timed: false, door: [25, 31] },
  { id: 'b_sewer', name: 'BODRUM — KANALİZASYON', x0: 31, z0: 32, x1: 40, z1: 36, timed: false, door: [35, 31] },
];
/** Kilitli kanatlar: oda → gereken kapı */
export const ROOM_DOOR: Record<string, string> = { ward: '1', boiler: '2', security: '3', xray: '4', laundry: '4', chapel: '4', director: '4', lobby: '4' };
/** Havalandırma çiftleri (iki uç birbirine bağlı) */
export const VENTS: [[number, number], [number, number]][] = [
  [[12, 2], [3, 13]], [[18, 1], [9, 13]], [[24, 1], [27, 13]], [[32, 1], [38, 13]], [[31, 13], [36, 5]],
];
export const isYard = (cx: number, cz: number) => cellAt(cx, cz) === 'X';
/** bodrum: z >= 25. Merdiven iki ucu birbirine bağlı (yol bulmada komşu sayılır) */
export const isBasement = (z: number) => z >= 25 * CELL;
/** merdiven çiftleri: [üst, alt]. 1) ana koridorun batı ucu ↔ bodrum koridoru  2) kazan dairesi ↔ bodrum merdiven sahanlığı */
export const STAIR_PAIRS: [{ cx: number; cz: number }, { cx: number; cz: number }][] = [
  [{ cx: 1, cz: 8 }, { cx: 1, cz: 30 }],
  [{ cx: 5, cz: 19 }, { cx: 2, cz: 27 }],
];
/**
 * Gerçek merdiven boşluğu (U dönüşlü, iki kol + sahanlık). Üst uçta zemin katın altına 3 m iner, alt uçta bodrumdan 3 m yukarı çıkar.
 * İki uçtaki merdiven boşluğu birebir aynı modeldir; sahanlıkta bir uçtan ötekine geçilir (fark edilmez).
 * Hücre içi yerel koordinat: u = doğuya (0..CELL), v = güneye (0..CELL); yükseklik h: 0 alt kat, 1.5 sahanlık, 3 üst kat.
 *  - sahanlık: u < LAND          - kol A (kuzey yarı, v < CELL/2): sahanlıktan doğuya çıkar (1.5 → 3), üst kapı doğu kenarda
 *  - kol B (güney yarı): sahanlıktan doğuya iner (1.5 → 0), alt kapı doğu kenarda
 */
export const STAIR_LAND = 0.9;
export const STAIR_DROP = 3;
export function stairLocalH(u: number, v: number) {
  if (u <= STAIR_LAND) return 1.5;
  const k = Math.min(1, (u - STAIR_LAND) / (CELL - STAIR_LAND));
  return v < CELL / 2 ? 1.5 + 1.5 * k : 1.5 - 1.5 * k;
}
export interface StairHit { pair: number; top: boolean; cx: number; cz: number; u: number; v: number; h: number; y: number }
/** bu noktada merdiven boşluğu var mı: dünya yüksekliği (y) ile birlikte */
export function stairAt(x: number, z: number): StairHit | null {
  const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
  for (let i = 0; i < STAIR_PAIRS.length; i++) {
    const [t, b] = STAIR_PAIRS[i];
    const top = t.cx === cx && t.cz === cz;
    if (!top && !(b.cx === cx && b.cz === cz)) continue;
    const u = x - cx * CELL, v = z - cz * CELL, h = stairLocalH(u, v);
    return { pair: i, top, cx, cz, u, v, h, y: top ? h - STAIR_DROP : h };
  }
  return null;
}
/** merdivenin öbür ucundaki aynı nokta */
export function stairOther(hit: StairHit) {
  const [t, b] = STAIR_PAIRS[hit.pair]; const o = hit.top ? b : t;
  return { x: o.cx * CELL + hit.u, z: o.cz * CELL + hit.v };
}
export function portalOf(cx: number, cz: number): { cx: number; cz: number } | null {
  for (const [a, b] of STAIR_PAIRS) {
    if (a.cx === cx && a.cz === cz) return b;
    if (b.cx === cx && b.cz === cz) return a;
  }
  return null;
}
const CORRIDORS = [
  { name: 'ANA KORİDOR', x0: 1, z0: 8, x1: 28, z1: 8 },
  { name: 'BODRUM KORİDORU', x0: 1, z0: 29, x1: 40, z1: 31 },
  { name: 'ALT KORİDOR', x0: 1, z0: 15, x1: 40, z1: 15 },
  { name: 'DOĞU KORİDORU', x0: 29, z0: 8, x1: 40, z1: 8 },
  { name: 'DOĞU GEÇİDİ', x0: 35, z0: 9, x1: 35, z1: 16 },
  { name: 'AVLU — DIŞARISI', x0: 41, z0: 16, x1: 47, z1: 22 },
  { name: 'GEÇİT', x0: 6, z0: 9, x1: 6, z1: 14 },
  { name: 'GEÇİT', x0: 23, z0: 9, x1: 23, z1: 14 },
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
  // bodrum: çoğu ölü, birkaçı titrek
  { cx: 4, cz: 27, kind: 1 }, { cx: 12, cz: 27, kind: 2 }, { cx: 20, cz: 27, kind: 1 }, { cx: 29, cz: 27, kind: 2 },
  { cx: 8, cz: 30, kind: 2 }, { cx: 20, cz: 30, kind: 1 }, { cx: 33, cz: 30, kind: 2 },
  { cx: 5, cz: 34, kind: 2 }, { cx: 15, cz: 34, kind: 1 }, { cx: 25, cz: 34, kind: 2 }, { cx: 35, cz: 34, kind: 1 },
  { cx: 3, cz: 2, kind: 0 }, { cx: 3, cz: 5, kind: 1 },
  { cx: 10, cz: 3, kind: 1 }, { cx: 16, cz: 2, kind: 0 }, { cx: 17, cz: 5, kind: 1 },
  { cx: 23, cz: 2, kind: 1 }, { cx: 26, cz: 4, kind: 0 },
  { cx: 3, cz: 8, kind: 0 }, { cx: 9, cz: 8, kind: 1 }, { cx: 14, cz: 8, kind: 2 }, { cx: 19, cz: 8, kind: 1 }, { cx: 25, cz: 8, kind: 0 },
  { cx: 6, cz: 11, kind: 1 }, { cx: 23, cz: 12, kind: 1 },
  { cx: 2, cz: 11, kind: 1 }, { cx: 10, cz: 11, kind: 0 }, { cx: 14, cz: 12, kind: 1 }, { cx: 20, cz: 12, kind: 2 }, { cx: 27, cz: 11, kind: 1 },
  { cx: 4, cz: 15, kind: 1 }, { cx: 11, cz: 15, kind: 0 }, { cx: 18, cz: 15, kind: 1 }, { cx: 25, cz: 15, kind: 0 },
  { cx: 8, cz: 18, kind: 1 }, { cx: 14, cz: 18, kind: 0 }, { cx: 20, cz: 20, kind: 1 },
  { cx: 32, cz: 3, kind: 1 }, { cx: 38, cz: 3, kind: 0 }, { cx: 31, cz: 11, kind: 1 }, { cx: 39, cz: 12, kind: 2 },
  { cx: 31, cz: 8, kind: 0 }, { cx: 36, cz: 8, kind: 1 }, { cx: 35, cz: 12, kind: 1 }, { cx: 32, cz: 15, kind: 1 }, { cx: 38, cz: 15, kind: 0 },
  { cx: 32, cz: 19, kind: 0 }, { cx: 37, cz: 18, kind: 1 }, { cx: 35, cz: 20, kind: 0 },
];

export const EMERGENCY: { cx: number; cz: number }[] = [
  { cx: 38, cz: 30 },
  { cx: 6, cz: 8 }, { cx: 16, cz: 8 }, { cx: 27, cz: 8 }, { cx: 6, cz: 13 }, { cx: 23, cz: 10 },
  { cx: 8, cz: 15 }, { cx: 21, cz: 15 }, { cx: 6, cz: 20 }, { cx: 23, cz: 18 }, { cx: 14, cz: 21 },
  { cx: 30, cz: 8 }, { cx: 35, cz: 10 }, { cx: 30, cz: 15 }, { cx: 35, cz: 16 }, { cx: 40, cz: 19 },
];

export type Side = 'N' | 'S' | 'E' | 'W';
export const SIGNS: { cx: number; cz: number; side: Side; text: string; kind: 'room' | 'exit' | 'warn' }[] = [
  { cx: 12, cz: 30, side: 'N', text: 'HÜCRELER', kind: 'warn' },
  { cx: 15, cz: 30, side: 'S', text: 'CESET DEPOSU', kind: 'room' },
  { cx: 35, cz: 30, side: 'S', text: 'KANALİZASYON', kind: 'exit' },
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
  { cx: 27, cz: 15, side: 'S', text: 'ÇIKIŞ →', kind: 'exit' },
  { cx: 27, cz: 8, side: 'N', text: 'ÇIKIŞ →', kind: 'exit' },
  { cx: 30, cz: 8, side: 'N', text: 'DOĞU KANADI', kind: 'warn' },
  { cx: 31, cz: 8, side: 'N', text: 'C-201 RÖNTGEN', kind: 'room' },
  { cx: 37, cz: 8, side: 'N', text: 'C-202 ÇAMAŞIRHANE', kind: 'room' },
  { cx: 31, cz: 8, side: 'S', text: 'C-203 ŞAPEL', kind: 'room' },
  { cx: 39, cz: 8, side: 'S', text: 'C-204 MÜDÜRİYET', kind: 'room' },
  { cx: 34, cz: 15, side: 'S', text: 'GİRİŞ HOLÜ →↓', kind: 'exit' },
  { cx: 40, cz: 20, side: 'E', text: 'ÇIKIŞ', kind: 'exit' },
];
