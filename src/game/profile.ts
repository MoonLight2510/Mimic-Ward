// Oyuncu profili: Mimic puanı, satın alınan ve giyilen kıyafetler (tarayıcıda saklanır)
export interface Outfit { id: string; name: string; desc: string; price: number; tint: [number, number, number]; amt: number; gloss?: number }

export const OUTFITS: Outfit[] = [
  { id: 'default', name: 'Varsayılan', desc: 'Kapatma gecesi giydiğin.', price: 0, tint: [1, 1, 1], amt: 0 },
  { id: 'blood', name: 'Kanlı', desc: 'Birinin kanı. Belki seninki.', price: 150, tint: [0.22, 0.012, 0.01], amt: 0.95 },
  { id: 'night', name: 'Gece Mavisi', desc: 'Koyu lacivert nöbet kıyafeti.', price: 200, tint: [0.03, 0.05, 0.16], amt: 0.95 },
  { id: 'olive', name: 'Asker Yeşili', desc: 'Eski sığınak deposundan.', price: 250, tint: [0.09, 0.11, 0.045], amt: 0.95 },
  { id: 'ash', name: 'Kül', desc: 'Fırının önünde bulundu.', price: 350, tint: [0.32, 0.31, 0.29], amt: 0.95 },
  { id: 'shadow', name: 'Gölge', desc: 'Karanlıkta görünmez gibi.', price: 450, tint: [0.035, 0.035, 0.04], amt: 0.95 },
  { id: 'ghost', name: 'Hayalet', desc: 'Soluk, kemik beyazı.', price: 500, tint: [0.92, 0.9, 0.84], amt: 0.85 },
  { id: 'rust', name: 'Pas', desc: 'Kazan dairesinin rengi.', price: 650, tint: [0.26, 0.09, 0.03], amt: 0.95 },
  { id: 'gold', name: 'Altın Nöbetçi', desc: 'Gerçek bir hayatta kalan için.', price: 1200, tint: [0.85, 0.62, 0.18], amt: 0.9, gloss: 1 },
];
export const outfitOf = (id?: string) => OUTFITS.find((o) => o.id === id) ?? OUTFITS[0];

export interface Profile { points: number; total: number; owned: string[]; equipped: Record<number, string> }
const KEY = 'mw-profile-v1';
export function loadProfile(): Profile {
  try { const p = JSON.parse(localStorage.getItem(KEY) || 'null'); if (p) return { points: 0, total: 0, owned: ['default'], equipped: {}, ...p }; } catch { /* */ }
  return { points: 0, total: 0, owned: ['default'], equipped: {} };
}
export function saveProfile(p: Profile) { localStorage.setItem(KEY, JSON.stringify(p)); window.dispatchEvent(new Event('mw-profile')); }
export function addPoints(n: number) { const p = loadProfile(); p.points += n; p.total += n; saveProfile(p); return p; }
export function equippedOutfit(char: number) { return loadProfile().equipped[char] ?? 'default'; }

/** gece sonu puanı */
export function scoreNight(o: { stage: number; notes: number; escaped: boolean; teamEscaped: boolean; revives: number; diff: string; route?: string }) {
  const parts: [string, number][] = [];
  if (o.stage > 1) parts.push(['İlerleme', (Math.min(4, o.stage) - 1) * 15]);
  if (o.notes) parts.push(['Notlar', o.notes * 5]);
  if (o.revives) parts.push(['Kurtarılan arkadaş', o.revives * 15]);
  if (o.escaped) parts.push([o.route === 'sewer' ? 'Kanalizasyondan kaçış' : 'Kaçış', 120]);
  else if (o.teamEscaped) parts.push(['Ekip kaçtı', 30]);
  const mul = o.diff === 'hard' ? 1.5 : o.diff === 'easy' ? 0.75 : 1;
  const sum = Math.round(parts.reduce((a, [, v]) => a + v, 0) * mul);
  return { parts, mul, sum };
}
