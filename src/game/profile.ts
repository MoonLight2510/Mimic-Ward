// Oyuncu profili: Mimic puanı, seviye, satın alınan ve kuşanılan kozmetikler (tarayıcıda saklanır)
export type Slot = 'outfit' | 'eyes' | 'head';
export type Rarity = 'Yaygın' | 'Nadir' | 'Destansı' | 'Efsanevi';
export interface Cosmetic {
  id: string; slot: Slot; name: string; desc: string; price: number; rarity: Rarity;
  /** yalnızca bu karakterler (boşsa herkes) */
  chars?: number[];
  /** gerekli seviye (toplam puan / 100 + 1) */
  level?: number;
  /** kıyafet gövdesi: erkek / kadın kaynak model */
  body?: { m?: string; f?: string };
}

export const COSMETICS: Cosmetic[] = [
  // ---- kıyafetler (gerçek gövde değişimi)
  { id: 'default', slot: 'outfit', name: 'Görev Kıyafeti', desc: 'Kapatma gecesi giydiğin kıyafet.', price: 0, rarity: 'Yaygın' },
  { id: 'track', slot: 'outfit', name: 'Eşofman Takımı', desc: 'Sabah yürüyüşüne çıkmış gibi. Kaçarken de rahat.', price: 300, rarity: 'Nadir', body: { m: 'track_m', f: 'track_f' } },
  { id: 'street', slot: 'outfit', name: 'Sokak Kıyafeti', desc: 'Kapüşon / deri ceket. Nöbet dışı.', price: 450, rarity: 'Nadir', body: { m: 'street_m', f: 'street_f' } },
  { id: 'suit', slot: 'outfit', name: 'Takım Elbise', desc: 'Ölüme bile şık git.', price: 800, rarity: 'Destansı', body: { m: 'suit_m', f: 'suit_f' } },
  { id: 'football', slot: 'outfit', name: 'Futbol Forması', desc: 'Maç bitti, hastanede uyandın.', price: 650, rarity: 'Destansı', chars: [1, 2, 3], body: { m: 'football_m' } },
  { id: 'chef', slot: 'outfit', name: 'Aşçı Önlüğü', desc: 'Hastane yemekhanesinden kaçtın.', price: 650, rarity: 'Destansı', chars: [0], body: { f: 'chef_f' } },
  { id: 'pilot', slot: 'outfit', name: 'Pilot Üniforması', desc: 'Kaptan konuşuyor: türbülans bölgesine girdik.', price: 600, rarity: 'Nadir', body: { m: 'pilot_m', f: 'pilot_f' } },
  { id: 'lumber', slot: 'outfit', name: 'Oduncu Gömleği', desc: 'Kareli gömlek, kot pantolon. Balta nerede?', price: 400, rarity: 'Nadir', chars: [1, 2, 3], body: { m: 'lumber_m' } },
  { id: 'fire', slot: 'outfit', name: 'İtfaiyeci', desc: 'Jeneratör yanarsa diye.', price: 700, rarity: 'Destansı', chars: [1, 2, 3], body: { m: 'fire_m' } },
  { id: 'army', slot: 'outfit', name: 'Kamuflaj', desc: 'Karanlıkta zaten görünmüyorsun. Şimdi hiç görünmüyorsun.', price: 900, rarity: 'Destansı', level: 4, body: { m: 'army_m', f: 'army_f' } },
  // ---- gözlük / yüz
  { id: 'none_e', slot: 'eyes', name: 'Yok', desc: 'Yüzün çıplak.', price: 0, rarity: 'Yaygın' },
  { id: 'nerd', slot: 'eyes', name: 'İnek Gözlüğü', desc: 'Kalın, siyah çerçeve. Bantlı.', price: 120, rarity: 'Yaygın' },
  { id: 'sun', slot: 'eyes', name: 'Güneş Gözlüğü', desc: 'Karanlıkta güneş gözlüğü. Cesur.', price: 200, rarity: 'Nadir' },
  { id: 'heart', slot: 'eyes', name: 'Kalp Gözlük', desc: 'Nöbetçi\'ye âşık mısın?', price: 250, rarity: 'Nadir' },
  { id: 'groucho', slot: 'eyes', name: 'Bıyıklı Gözlük', desc: 'Sahte burun, sahte bıyık. Kimse tanımaz.', price: 350, rarity: 'Destansı' },
  { id: 'pixel', slot: 'eyes', name: 'Piksel Gözlük', desc: 'Deal with it.', price: 500, rarity: 'Destansı', level: 5 },
  { id: 'clown', slot: 'eyes', name: 'Palyaço Burnu', desc: 'Korku oyununda palyaço. Daha korkunç.', price: 300, rarity: 'Nadir' },
  { id: 'stache', slot: 'eyes', name: 'Pala Bıyık', desc: 'Kıvrık uçlu. Nöbetçi bile saygı duyar.', price: 220, rarity: 'Nadir' },
  { id: 'mono', slot: 'eyes', name: 'Monokl', desc: 'Tek camlı, altın zincirli. Pek kibar.', price: 260, rarity: 'Nadir' },
  { id: 'cine', slot: 'eyes', name: '3D Gözlük', desc: 'Canavar ekrandan fırlıyor gibi. Çünkü fırlıyor.', price: 180, rarity: 'Yaygın' },
  { id: 'snorkel', slot: 'eyes', name: 'Dalgıç Maskesi', desc: 'Kanalizasyona hazırlıklı.', price: 420, rarity: 'Destansı' },
  // ---- şapka
  { id: 'none_h', slot: 'head', name: 'Yok', desc: 'Başın açık.', price: 0, rarity: 'Yaygın' },
  { id: 'party', slot: 'head', name: 'Parti Şapkası', desc: 'Kimin doğum günü? Senin ölüm günün.', price: 150, rarity: 'Yaygın' },
  { id: 'cowboy', slot: 'head', name: 'Kovboy Şapkası', desc: 'Bu hastane ikimize dar.', price: 300, rarity: 'Nadir' },
  { id: 'propeller', slot: 'head', name: 'Pervaneli Şapka', desc: 'Koştukça döner.', price: 400, rarity: 'Destansı' },
  { id: 'bunny', slot: 'head', name: 'Tavşan Kulakları', desc: 'Pembe ve tüylü.', price: 350, rarity: 'Destansı' },
  { id: 'cone', slot: 'head', name: 'Trafik Konisi', desc: 'Dikkat: çalışma var.', price: 350, rarity: 'Destansı' },
  { id: 'pot', slot: 'head', name: 'Tencere', desc: 'Mutfaktan kaptın. Kafanı korur (korumaz).', price: 200, rarity: 'Nadir' },
  { id: 'tophat', slot: 'head', name: 'Silindir Şapka', desc: 'Monoklla çok yakışır.', price: 450, rarity: 'Nadir' },
  { id: 'duck', slot: 'head', name: 'Lastik Ördek', desc: 'Vak.', price: 300, rarity: 'Nadir' },
  { id: 'viking', slot: 'head', name: 'Viking Miğferi', desc: 'Boynuzlu. Valhalla bu koridorun sonunda.', price: 650, rarity: 'Destansı' },
  { id: 'unicorn', slot: 'head', name: 'Tek Boynuz', desc: 'Gökkuşağı renginde. Korku oyununda.', price: 480, rarity: 'Destansı' },
  { id: 'halo', slot: 'head', name: 'Melek Halkası', desc: 'Kaç kez öldün ki?', price: 900, rarity: 'Efsanevi', level: 7 },
  { id: 'crown', slot: 'head', name: 'Altın Taç', desc: 'Gecenin hayatta kalan kralı.', price: 1500, rarity: 'Efsanevi', level: 10 },
];
export const cosmeticOf = (id?: string) => COSMETICS.find((c) => c.id === id);
export const DEFAULTS: Record<Slot, string> = { outfit: 'default', eyes: 'none_e', head: 'none_h' };

export interface Loadout { outfit: string; eyes: string; head: string }
export interface Profile { points: number; total: number; owned: string[]; equipped: Record<number, Loadout>; crates?: number; crateLevel?: number }
const KEY = 'mw-profile-v2';
const FREE = ['default', 'none_e', 'none_h'];

export const levelOf = (total: number) => Math.floor(total / 100) + 1;

export function loadProfile(): Profile {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (p) return syncCrates({ points: 0, total: 0, owned: [...FREE], equipped: {}, ...p });
    // eski sürüm (renk boyaları): harcanan puanı geri ver
    const old = JSON.parse(localStorage.getItem('mw-profile-v1') || 'null');
    if (old) {
      const prices: Record<string, number> = { blood: 150, night: 200, olive: 250, ash: 350, shadow: 450, ghost: 500, rust: 650, gold: 1200 };
      const refund = (old.owned ?? []).reduce((a: number, id: string) => a + (prices[id] ?? 0), 0);
      const np: Profile = { points: (old.points ?? 0) + refund, total: old.total ?? 0, owned: [...FREE], equipped: {} };
      localStorage.setItem(KEY, JSON.stringify(np)); return np;
    }
  } catch { /* */ }
  return { points: 0, total: 0, owned: [...FREE], equipped: {} };
}
export function saveProfile(p: Profile) { syncCrates(p); localStorage.setItem(KEY, JSON.stringify(p)); window.dispatchEvent(new Event('mw-profile')); }

// ---------------- kasa: her seviye atlayışta 1 kasa ----------------
/** seviye arttıysa kasa ver (ilk kez: hoş geldin kasası) */
export function syncCrates(p: Profile): Profile {
  const L = levelOf(p.total);
  if (p.crateLevel === undefined) { p.crateLevel = L; p.crates = (p.crates ?? 0) + 1; }
  else if (L > p.crateLevel) { p.crates = (p.crates ?? 0) + (L - p.crateLevel); p.crateLevel = L; }
  return p;
}
export type CrateResult = { kind: 'cosmetic'; id: string } | { kind: 'points'; amount: number } | { kind: 'xp'; amount: number } | { kind: 'empty' };
/** şanslar: kıyafet/aksesuar %4 · Mimic puanı %33 · XP %33 · boş %30 */
export const CRATE_ODDS: [CrateResult['kind'], number, string][] = [['cosmetic', 4, 'Kozmetik (çok nadir)'], ['points', 33, 'Mimic puanı (20–150)'], ['xp', 33, 'XP (25–90)'], ['empty', 30, 'Boş']];
export function openCrate(): CrateResult | null {
  const p = loadProfile();
  if (!p.crates || p.crates <= 0) return null;
  p.crates -= 1;
  const roll = Math.random() * 100;
  let res: CrateResult;
  if (roll < 4) {
    const pool = COSMETICS.filter((c) => !FREE.includes(c.id) && !p.owned.includes(c.id));
    if (pool.length) { const c = pool[Math.floor(Math.random() * pool.length)]; p.owned.push(c.id); res = { kind: 'cosmetic', id: c.id }; }
    else { p.points += 300; p.total += 0; res = { kind: 'points', amount: 300 }; }
  } else if (roll < 37) { const a = Math.round(20 + Math.pow(Math.random(), 2) * 130); p.points += a; res = { kind: 'points', amount: a }; }
  else if (roll < 70) { const a = Math.round(25 + Math.random() * 65); p.total += a; res = { kind: 'xp', amount: a }; }
  else res = { kind: 'empty' };
  saveProfile(p);
  return res;
}
export function addPoints(n: number) { const p = loadProfile(); p.points += n; p.total += n; saveProfile(p); return p; }
export function loadoutOf(char: number): Loadout { return { ...DEFAULTS, ...(loadProfile().equipped[char] ?? {}) }; }
/** ağda tek metin: "kıyafet|gözlük|şapka" */
export const encodeLoadout = (l: Loadout) => `${l.outfit}|${l.eyes}|${l.head}`;
export function decodeLoadout(s?: string): Loadout {
  const [outfit, eyes, head] = (s ?? '').split('|');
  return { outfit: cosmeticOf(outfit)?.slot === 'outfit' ? outfit : 'default', eyes: cosmeticOf(eyes)?.slot === 'eyes' ? eyes : 'none_e', head: cosmeticOf(head)?.slot === 'head' ? head : 'none_h' };
}
/** eski çağrılar için: karakterin kuşandığı kozmetik metni */
export const equippedOutfit = (char: number) => encodeLoadout(loadoutOf(char));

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
