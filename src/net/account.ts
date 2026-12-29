// Hesap sistemi (Firebase Auth + Firestore). Firebase yalnızca gerekince yüklenir (ilk açılış hafif kalır).
// Bu yapılandırma herkese açıktır; veriyi koruyan Firestore güvenlik kurallarıdır (firestore.rules).
import type { Auth, User } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore';
import { levelOf, loadProfile, type Profile } from '../game/profile';

const CONFIG = {
  apiKey: 'AIzaSyCUuwcohVurNCsAb87YLtYf10B1y0uCnlA',
  authDomain: 'mimic-ward.firebaseapp.com',
  projectId: 'mimic-ward',
  storageBucket: 'mimic-ward.firebasestorage.app',
  messagingSenderId: '124163319510',
  appId: '1:124163319510:web:c264097539fb866dd04b77',
};

export interface Account { uid: string; email: string; name: string; provider: string }

let fb: Promise<{ auth: Auth; db: Firestore; A: typeof import('firebase/auth'); F: typeof import('firebase/firestore') }> | null = null;
function load() {
  if (!fb) fb = (async () => {
    const [{ initializeApp }, A, F] = await Promise.all([import('firebase/app'), import('firebase/auth'), import('firebase/firestore')]);
    const app = initializeApp(CONFIG);
    const auth = A.getAuth(app);
    await A.setPersistence(auth, A.browserLocalPersistence);
    return { auth, db: F.getFirestore(app), A, F };
  })();
  return fb;
}

let current: Account | null = null;
const subs = new Set<(a: Account | null) => void>();
let started = false;
let pulling = false;

const toAcc = (u: User, name?: string): Account => ({ uid: u.uid, email: u.email ?? '', name: name ?? u.displayName ?? '', provider: u.providerData[0]?.providerId ?? 'password' });
const emit = () => subs.forEach((f) => f(current));

/** oturumu izle (uygulama açılışında bir kez) */
export function startAccount() {
  if (started) return; started = true;
  // daha önce giriş yapılmadıysa Firebase'i hemen indirme
  if (!localStorage.getItem('mw-acc')) { emit(); return; }
  void watch();
}
async function watch() {
  const { auth, A } = await load();
  A.onAuthStateChanged(auth, async (u) => {
    unlive?.(); unlive = null;
    if (!u) { current = null; localStorage.removeItem('mw-acc'); emit(); return; }
    localStorage.setItem('mw-acc', '1');
    try { current = await pull(u); } catch (e) { console.warn('Profil alınamadı', e); current = toAcc(u); }
    emit();
    void live(u.uid);
  });
}
let watching = false;
async function ensureWatch() { if (!watching) { watching = true; started = true; await watch(); } }

export function onAccount(f: (a: Account | null) => void) { subs.add(f); f(current); return () => { subs.delete(f); }; }
export const account = () => current;

/** buluttaki profili al; ilk girişte cihazdaki profili buluta taşı */
async function pull(u: User): Promise<Account> {
  const { db, F } = await load();
  const ref = F.doc(db, 'users', u.uid);
  const snap = await F.getDoc(ref);
  const local = loadProfile();
  if (!snap.exists()) {
    const p: { name?: string; marketing?: boolean } = pendingSignup ?? {};
    const name = (p.name || u.displayName || '').slice(0, 18);
    await F.setDoc(ref, {
      name, email: u.email ?? '', provider: u.providerData[0]?.providerId ?? 'password', marketing: !!p.marketing,
      points: local.points, total: local.total, level: levelOf(local.total), owned: local.owned, equipped: local.equipped,
      createdAt: F.serverTimestamp(), lastSeen: F.serverTimestamp(), logins: 1,
    });
    pendingSignup = null;
    return toAcc(u, name);
  }
  const d = snap.data() as Partial<Profile> & { name?: string };
  // buluttaki puan esas; cihazda misafirken alınan kozmetikler kaybolmasın
  const merged: Profile = {
    ...local,
    points: Math.max(d.points ?? 0, 0), total: resolveTotal(d as { total?: number; level?: number }, local.total),
    owned: [...new Set([...(d.owned ?? []), ...local.owned])],
    equipped: { ...local.equipped, ...(d.equipped ?? {}) },
  };
  pulling = true;
  localStorage.setItem('mw-profile-v2', JSON.stringify(merged)); window.dispatchEvent(new Event('mw-profile'));
  pulling = false;
  void F.updateDoc(ref, { lastSeen: F.serverTimestamp(), logins: F.increment(1), owned: merged.owned, total: merged.total, level: levelOf(merged.total) });
  return toAcc(u, d.name);
}

/** veritabanında level elle değiştirildiyse toplam puanı o seviyeye çek */
function resolveTotal(d: { total?: number; level?: number }, localTotal: number) {
  const tot = Math.max(0, Math.round(Number(d.total ?? localTotal)));
  const lv = Math.round(Number(d.level ?? 0));
  void localTotal;
  // oyun level'ı hep toplamla uyumlu yazar; uyumsuzsa level elle değiştirilmiştir -> level esas
  if (lv >= 1 && lv !== levelOf(tot)) return (lv - 1) * 100 + (tot % 100);
  return tot;
}

let unlive: (() => void) | null = null;
/** veritabanında elle yapılan değişiklikleri (ör. puan hediyesi) oyun açıkken anında al */
async function live(uid: string) {
  const { db, F } = await load();
  unlive = F.onSnapshot(F.doc(db, 'users', uid), (snap) => {
    if (!snap.exists() || snap.metadata.hasPendingWrites) return;
    const d = snap.data() as Partial<Profile> & { name?: string };
    const l = loadProfile();
    const pts = Number(d.points ?? l.points);
    const tot = resolveTotal(d as { total?: number; level?: number }, l.total);
    const lvFix = Number((d as { level?: number }).level ?? 0) !== levelOf(tot);
    const owned = [...new Set([...(d.owned ?? []), ...l.owned])];
    if (pts === l.points && tot === l.total && owned.length === l.owned.length && !lvFix) return;
    pulling = true;
    localStorage.setItem('mw-profile-v2', JSON.stringify({ ...l, points: Math.max(0, Math.round(pts)), total: Math.max(0, Math.round(tot)), owned }));
    window.dispatchEvent(new Event('mw-profile'));
    pulling = false;
    if (lvFix || tot !== Number(d.total)) void F.updateDoc(snap.ref, { total: Math.round(tot), level: levelOf(tot) }).catch(() => {});
    if (current && d.name && d.name !== current.name) { current = { ...current, name: d.name }; emit(); }
  }, (e) => console.warn('Canlı profil dinlenemedi', e));
}

// profil değişince buluta yaz (puan kazanma, satın alma, kuşanma)
let timer = 0;
window.addEventListener('mw-profile', () => {
  if (pulling || !current) return;
  clearTimeout(timer);
  timer = window.setTimeout(async () => {
    if (!current) return;
    const { db, F } = await load(); const p = loadProfile();
    try { await F.updateDoc(F.doc(db, 'users', current.uid), { points: p.points, total: p.total, owned: p.owned, equipped: p.equipped, level: levelOf(p.total), lastSeen: F.serverTimestamp() }); }
    catch (e) { console.warn('Profil kaydedilemedi', e); }
  }, 800);
});

let pendingSignup: { name: string; marketing: boolean } | null = null;

const TR: Record<string, string> = {
  'auth/email-already-in-use': 'Bu e-posta ile zaten bir hesap var. Giriş yap.',
  'auth/invalid-email': 'E-posta adresi geçersiz.',
  'auth/weak-password': 'Şifre en az 6 karakter olmalı.',
  'auth/invalid-credential': 'E-posta ya da şifre yanlış.',
  'auth/wrong-password': 'E-posta ya da şifre yanlış.',
  'auth/user-not-found': 'Bu e-posta ile hesap yok.',
  'auth/too-many-requests': 'Çok fazla deneme. Biraz bekle.',
  'auth/popup-closed-by-user': 'Google penceresi kapatıldı.',
  'auth/cancelled-popup-request': 'Google penceresi kapatıldı.',
  'auth/popup-blocked': 'Tarayıcı açılır pencereyi engelledi.',
  'auth/network-request-failed': 'İnternet bağlantısı yok.',
  'auth/unauthorized-domain': 'Bu site adresi Firebase\'de izinli değil (Authorized domains).',
  'auth/operation-not-allowed': 'Bu giriş yöntemi Firebase\'de açık değil.',
};
export const errText = (e: any) => TR[e?.code] ?? (e?.message ?? String(e));

export async function signUpEmail(email: string, pass: string, name: string, marketing: boolean) {
  pendingSignup = { name, marketing };
  const { auth, A } = await load(); await ensureWatch();
  const c = await A.createUserWithEmailAndPassword(auth, email.trim(), pass);
  await A.updateProfile(c.user, { displayName: name });
}
export async function signInEmail(email: string, pass: string) {
  const { auth, A } = await load(); await ensureWatch();
  await A.signInWithEmailAndPassword(auth, email.trim(), pass);
}
export async function signInGoogle(marketing: boolean) {
  pendingSignup = { name: '', marketing };
  localStorage.setItem('mw-acc', '1');
  const { auth, A } = await load(); await ensureWatch();
  const prov = new A.GoogleAuthProvider(); prov.setCustomParameters({ prompt: 'select_account' });
  try { await A.signInWithPopup(auth, prov); }
  catch (e: any) { if (e?.code === 'auth/popup-blocked' || e?.code === 'auth/operation-not-supported-in-this-environment') await A.signInWithRedirect(auth, prov); else throw e; }
}
export async function resetPassword(email: string) { const { auth, A } = await load(); await A.sendPasswordResetEmail(auth, email.trim()); }
export async function signOutAcc() { const { auth, A } = await load(); await A.signOut(auth); }
/** oyun içi adı hesaba da yaz */
export async function setAccName(name: string) {
  if (!current || current.name === name) return;
  current = { ...current, name }; emit();
  const { db, F } = await load();
  try { await F.updateDoc(F.doc(db, 'users', current.uid), { name }); } catch { /* */ }
}

// ---------------- sıralama tablosu (herkese açık: yalnızca ad, sayılar, rozetler) ----------------
import { loadStats, saveStats, type BoardField, type BoardRow, type StatsStore } from '../game/stats';
/** gece sonunda: hesap varsa toplam istatistikleri tabloya yaz */
export async function pushBoard(st: StatsStore, name: string) {
  if (!current) return;
  const { db, F } = await load();
  const s = st.stats;
  try {
    await F.setDoc(F.doc(db, 'leaderboard', current.uid), {
      name: (current.name || name || 'Oyuncu').slice(0, 18), deaths: s.deaths, revives: s.revives, escapes: s.escapes, fails: s.fails, nights: s.nights,
      badges: st.badges.slice(0, 40), updatedAt: F.serverTimestamp(),
    });
  } catch (e) { console.warn('Sıralama yazılamadı', e); }
}
/** girişte: buluttaki tablo kaydıyla cihazdakini birleştir (büyük olan) */
async function pullBoard(uid: string) {
  const { db, F } = await load();
  try {
    const sn = await F.getDoc(F.doc(db, 'leaderboard', uid)); const loc = loadStats();
    if (sn.exists()) {
      const d = sn.data() as Partial<StatsStore['stats']> & { badges?: string[] };
      const s = loc.stats;
      for (const k of ['deaths', 'revives', 'escapes', 'fails', 'nights'] as const) s[k] = Math.max(s[k], Number(d[k] ?? 0));
      loc.badges = [...new Set([...loc.badges, ...(d.badges ?? [])])];
      saveStats(loc);
    }
    if (loc.stats.nights > 0) await pushBoard(loc, current?.name ?? '');
  } catch (e) { console.warn('Sıralama okunamadı', e); }
}
onAccount((a) => { if (a) void pullBoard(a.uid); });
/** ilk 10 (alan büyükten küçüğe) */
export async function topBoard(field: BoardField): Promise<BoardRow[]> {
  const { db, F } = await load();
  const q = F.query(F.collection(db, 'leaderboard'), F.orderBy(field, 'desc'), F.limit(10));
  const r = await F.getDocs(q);
  return r.docs.map((d) => { const x = d.data() as Record<string, unknown>; return { uid: d.id, name: String(x.name ?? '?'), value: Number(x[field] ?? 0), badges: (x.badges as string[]) ?? [] }; });
}
