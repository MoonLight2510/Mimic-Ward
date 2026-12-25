// Gece istatistikleri, rozetler ve sıralama tablosu (yerelde saklanır; hesap varsa buluta da yazılır)
import type { Difficulty, MonsterKind } from './types';

export interface Stats { deaths: number; revives: number; escapes: number; fails: number; nights: number }
export interface NightResult { downs: number; revives: number; escaped: boolean; diff: Difficulty; route?: string; kind: MonsterKind; teamAll: boolean }
export interface Badge { id: string; icon: string; name: string; desc: string; test: (s: Stats, n?: NightResult) => boolean }

export const BADGES: Badge[] = [
  { id: 'first', icon: '🚪', name: 'İlk Kaçış', desc: 'Hastaneden ilk kez kaç.', test: (s) => s.escapes >= 1 },
  { id: 'escape10', icon: '🏃', name: 'Kaçış Ustası', desc: '10 kez kaç.', test: (s) => s.escapes >= 10 },
  { id: 'escape50', icon: '🦅', name: 'Özgür Ruh', desc: '50 kez kaç.', test: (s) => s.escapes >= 50 },
  { id: 'medic', icon: '✚', name: 'Sahra Hemşiresi', desc: '10 arkadaşını yerden kaldır.', test: (s) => s.revives >= 10 },
  { id: 'angel', icon: '👼', name: 'Koruyucu Melek', desc: '50 arkadaşını yerden kaldır.', test: (s) => s.revives >= 50 },
  { id: 'victim', icon: '🩸', name: 'Nöbetçinin Favorisi', desc: '25 kez yakalan.', test: (s) => s.deaths >= 25 },
  { id: 'veteran', icon: '🌙', name: 'Gece Bekçisi', desc: '20 gece oyna.', test: (s) => s.nights >= 20 },
  { id: 'flawless', icon: '💎', name: 'Kusursuz', desc: 'Hiç yakalanmadan kaç.', test: (_s, n) => !!n && n.escaped && n.downs === 0 },
  { id: 'hard', icon: '💀', name: 'Cehennemden Dönen', desc: 'Zor modda kaç.', test: (_s, n) => !!n && n.escaped && n.diff === 'hard' },
  { id: 'sewer', icon: '🐀', name: 'Lağım Faresi', desc: 'Kanalizasyondan kaç.', test: (_s, n) => !!n && n.escaped && n.route === 'sewer' },
  { id: 'shadow', icon: '🕶', name: 'Gölge', desc: 'Sağır Gözcü\'den kaç.', test: (_s, n) => !!n && n.escaped && n.kind === 'deaf' },
  { id: 'silent', icon: '🤫', name: 'Sessiz Adım', desc: 'Kör Dinleyici\'den kaç.', test: (_s, n) => !!n && n.escaped && n.kind === 'blind' },
  { id: 'team', icon: '🤝', name: 'Kimseyi Geride Bırakma', desc: 'Ekipçe (2+ kişi) hep birlikte kaç.', test: (_s, n) => !!n && n.escaped && n.teamAll },
];
export const badgeOf = (id: string) => BADGES.find((b) => b.id === id);

const KEY = 'mw-stats-v1';
export interface StatsStore { stats: Stats; badges: string[] }
const ZERO: Stats = { deaths: 0, revives: 0, escapes: 0, fails: 0, nights: 0 };
export function loadStats(): StatsStore {
  try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s) return { stats: { ...ZERO, ...s.stats }, badges: s.badges ?? [] }; } catch { /* */ }
  return { stats: { ...ZERO }, badges: [] };
}
export function saveStats(s: StatsStore) { localStorage.setItem(KEY, JSON.stringify(s)); window.dispatchEvent(new Event('mw-stats')); }

/** gece bitti: istatistikleri işle, yeni kazanılan rozetleri döndür */
export function recordNight(n: NightResult): { store: StatsStore; fresh: string[] } {
  const st = loadStats();
  const s = st.stats;
  s.deaths += n.downs; s.revives += n.revives; s.nights += 1;
  if (n.escaped) s.escapes += 1; else s.fails += 1;
  const fresh = BADGES.filter((b) => !st.badges.includes(b.id) && b.test(s, n)).map((b) => b.id);
  st.badges.push(...fresh);
  saveStats(st);
  return { store: st, fresh };
}

export type BoardField = 'deaths' | 'revives' | 'escapes' | 'fails';
export const BOARDS: [BoardField, string, string][] = [
  ['escapes', 'En çok kaçan', '🏃'],
  ['revives', 'En çok kaldıran', '✚'],
  ['deaths', 'En çok ölen', '🩸'],
  ['fails', 'En çok kaçamayan', '⛓'],
];
export interface BoardRow { uid: string; name: string; value: number; badges: string[] }
