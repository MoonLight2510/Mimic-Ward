import { useEffect, useState } from 'react';
import { errText, onAccount, resetPassword, signInEmail, signInGoogle, signOutAcc, signUpEmail, type Account } from '../net/account';
import { levelOf, loadProfile } from '../game/profile';
import { BADGES, loadStats } from '../game/stats';
import { Leaderboard } from './Leaderboard';

export function useAccount() {
  const [a, setA] = useState<Account | null>(null);
  useEffect(() => onAccount(setA), []);
  return a;
}

/** Hesap paneli: giriş / kayıt / misafir; girişliyken hesap bilgisi */
export function AccountPanel({ onGuest, onDone }: { onGuest: () => void; onDone: () => void }) {
  const acc = useAccount();
  const [mode, setMode] = useState<'in' | 'up'>('up');
  const [email, setEmail] = useState('');
  const [pass, setPass] = useState('');
  const [name, setName] = useState('');
  const [mkt, setMkt] = useState(true);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [, tick] = useState(0);
  useEffect(() => { const f = () => tick((n) => n + 1); window.addEventListener('mw-profile', f); return () => window.removeEventListener('mw-profile', f); }, []);

  const run = (f: () => Promise<void>) => async () => {
    setErr(''); setMsg(''); setBusy(true);
    try { await f(); onDone(); } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  };

  if (acc) {
    const p = loadProfile();
    return (
      <div className="acc">
        <h3>HESAP</h3>
        <div className="acc-card">
          <div className="acc-ava">{(acc.name || acc.email || '?')[0].toUpperCase()}</div>
          <div><b>{acc.name || 'İsimsiz'}</b><small>{acc.email}</small><small>{acc.provider === 'google.com' ? 'Google hesabı' : 'E-posta hesabı'}</small></div>
        </div>
        <div className="acc-stats"><div><b>{levelOf(p.total)}</b><small>Seviye</small></div><div><b>{p.points}</b><small>Mimic puanı</small></div><div><b>{p.owned.length - 3}</b><small>Kozmetik</small></div></div>
        <div className="acc-badges">{BADGES.map((b) => { const has = loadStats().badges.includes(b.id); return <span key={b.id} className={has ? 'on' : ''} title={`${b.name} — ${b.desc}`}><i>{b.icon}</i>{b.name}</span>; })}</div>
        <Leaderboard />
        <p className="acc-note">✓ İlerlemen buluta kaydediliyor. Başka cihazda aynı hesapla girersen puanların ve kıyafetlerin gelir.</p>
        <button className="big-btn" onClick={() => void signOutAcc()}><b>ÇIKIŞ YAP</b></button>
      </div>
    );
  }

  const up = mode === 'up';
  return (
    <div className="acc">
      <h3>{up ? 'HESAP OLUŞTUR' : 'GİRİŞ YAP'}</h3>
      <p className="acc-note">Hesabın olursa Mimic puanın ve kıyafetlerin kaybolmaz, telefonda ve bilgisayarda aynı ilerlemeyle oynarsın.</p>
      <button className="acc-google" disabled={busy} onClick={run(() => signInGoogle(mkt))}>
        <svg viewBox="0 0 48 48" width="20" height="20"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
        Google ile {up ? 'kayıt ol' : 'giriş yap'}
      </button>
      <div className="acc-or"><span>ya da e-posta ile</span></div>
      {up && <label className="field"><span>Oyuncu adı</span><input value={name} maxLength={18} placeholder="Oyunda görünecek adın" onChange={(e) => setName(e.target.value)} /></label>}
      <label className="field"><span>E-posta</span><input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
      <label className="field"><span>Şifre</span><input type="password" autoComplete={up ? 'new-password' : 'current-password'} value={pass} placeholder={up ? 'En az 6 karakter' : ''} onChange={(e) => setPass(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && !up && run(() => signInEmail(email, pass))()} /></label>
      {up && <label className="acc-check"><input type="checkbox" checked={mkt} onChange={(e) => setMkt(e.target.checked)} /> Yeni güncellemelerden ve etkinliklerden e-posta ile haberdar olmak istiyorum</label>}
      {err && <div className="error">{err}</div>}
      {msg && <div className="acc-ok">{msg}</div>}
      {up
        ? <button className="big-btn primary" disabled={busy || !email || pass.length < 6 || !name.trim()} onClick={run(() => signUpEmail(email, pass, name.trim(), mkt))}><b>HESAP OLUŞTUR</b></button>
        : <button className="big-btn primary" disabled={busy || !email || !pass} onClick={run(() => signInEmail(email, pass))}><b>GİRİŞ YAP</b></button>}
      <div className="acc-links">
        <button onClick={() => { setMode(up ? 'in' : 'up'); setErr(''); setMsg(''); }}>{up ? 'Zaten hesabın var mı? Giriş yap' : 'Hesabın yok mu? Kayıt ol'}</button>
        {!up && <button disabled={!email} onClick={async () => { setErr(''); try { await resetPassword(email); setMsg('Şifre sıfırlama bağlantısı e-postana gönderildi.'); } catch (e) { setErr(errText(e)); } }}>Şifremi unuttum</button>}
      </div>
      <button className="acc-guest" onClick={onGuest}>Misafir olarak devam et ›</button>
    </div>
  );
}
