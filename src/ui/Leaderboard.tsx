import { useEffect, useState } from 'react';
import { BOARDS, badgeOf, loadStats, type BoardField, type BoardRow } from '../game/stats';
import { account, topBoard } from '../net/account';

/** Sıralama tablosu: ilk 10 + kendi toplamların */
export function Leaderboard({ initial = 'escapes' as BoardField }: { initial?: BoardField }) {
  const [tab, setTab] = useState<BoardField>(initial);
  const [rows, setRows] = useState<BoardRow[] | null>(null);
  const [err, setErr] = useState('');
  const me = account();
  const mine = loadStats();
  useEffect(() => {
    let alive = true; setRows(null); setErr('');
    // gece sonu yazımı bitsin diye kısa bekle
    const tm = setTimeout(() => topBoard(tab).then((r) => alive && setRows(r)).catch(() => alive && setErr('Sıralama yüklenemedi (internet ya da veritabanı kuralları).')), 900);
    return () => { alive = false; clearTimeout(tm); };
  }, [tab]);
  return (
    <div className="lbd" onPointerDown={(e) => e.stopPropagation()}>
      <div className="lbd-tabs">{BOARDS.map(([k, label, ic]) => <button key={k} className={k === tab ? 'on' : ''} onClick={() => setTab(k)}>{ic} {label}</button>)}</div>
      {err && <div className="lbd-note">{err}</div>}
      {!err && !rows && <div className="lbd-note">Yükleniyor...</div>}
      {rows && rows.length === 0 && <div className="lbd-note">Henüz kimse yok. İlk sen ol!</div>}
      {rows && rows.map((r, i) => (
        <div key={r.uid} className={`lbd-row ${me && r.uid === me.uid ? 'me' : ''}`}>
          <span className={`rk ${i < 3 ? 't' + (i + 1) : ''}`}>{i + 1}</span>
          <span>{r.name}</span>
          <span className="bd" title={r.badges.map((b) => badgeOf(b)?.name).filter(Boolean).join(', ')}>{r.badges.slice(-4).map((b) => badgeOf(b)?.icon ?? '').join('')}</span>
          <b>{r.value}</b>
        </div>
      ))}
      <div className="lbd-mine">
        <span>Senin toplamın:</span>
        <span>🏃 <b>{mine.stats.escapes}</b></span><span>✚ <b>{mine.stats.revives}</b></span><span>🩸 <b>{mine.stats.deaths}</b></span><span>⛓ <b>{mine.stats.fails}</b></span><span>🌙 <b>{mine.stats.nights}</b> gece</span>
        {!me && <span style={{ color: '#f0a040' }}>Listeye girmek için hesap aç (menü → sağ üst).</span>}
      </div>
    </div>
  );
}
