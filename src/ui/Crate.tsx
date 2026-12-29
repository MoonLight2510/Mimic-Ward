import { useEffect, useState } from 'react';
import { CRATE_ODDS, cosmeticOf, encodeLoadout, DEFAULTS, levelOf, loadProfile, openCrate, type CrateResult } from '../game/profile';
import { accThumb, charThumb } from '../engine/thumbs';

const RAR_COL: Record<string, string> = { 'Yaygın': '#b9bdb6', 'Nadir': '#4aa3ff', 'Destansı': '#b65cff', 'Efsanevi': '#ffb020' };

function Prize({ r, char }: { r: CrateResult; char: number }) {
  const [img, setImg] = useState('');
  useEffect(() => {
    if (r.kind !== 'cosmetic') return;
    const c = cosmeticOf(r.id)!; let a = true;
    if (c.slot === 'outfit') charThumb(char, encodeLoadout({ ...DEFAULTS, outfit: c.id }), false, (u) => a && setImg(u));
    else accThumb(c.slot, c.id, char, (u) => a && setImg(u));
    return () => { a = false; };
  }, [r, char]);
  if (r.kind === 'cosmetic') { const c = cosmeticOf(r.id)!; return <div className="cr-prize" style={{ ['--pc' as string]: RAR_COL[c.rarity] }}>{img ? <img src={img} alt="" /> : <div className="cr-big">👕</div>}<b>{c.name}</b><small style={{ color: RAR_COL[c.rarity] }}>{c.rarity} · Kozmetik!</small></div>; }
  if (r.kind === 'points') return <div className="cr-prize" style={{ ['--pc' as string]: '#f0c040' }}><div className="cr-big">◆</div><b>+{r.amount} Mimic puanı</b><small>Kozmetik almak için harca</small></div>;
  if (r.kind === 'xp') return <div className="cr-prize" style={{ ['--pc' as string]: '#5fe08a' }}><div className="cr-big">★</div><b>+{r.amount} XP</b><small>Seviyene doğru ilerleme</small></div>;
  return <div className="cr-prize" style={{ ['--pc' as string]: '#666' }}><div className="cr-big">∅</div><b>Boş...</b><small>Kasa boş çıktı. Bir dahakine.</small></div>;
}

/** Kasa ekranı: her seviye atlayışta bir kasa; açınca çok düşük şansla kozmetik, yoksa puan / XP / boş */
export function CrateScreen({ char, onClose }: { char: number; onClose: () => void }) {
  const [prof, setProf] = useState(loadProfile);
  const [phase, setPhase] = useState<'idle' | 'shake' | 'open'>('idle');
  const [res, setRes] = useState<CrateResult | null>(null);
  useEffect(() => { const f = () => setProf(loadProfile()); window.addEventListener('mw-profile', f); return () => window.removeEventListener('mw-profile', f); }, []);
  const crates = prof.crates ?? 0;
  const lvl = levelOf(prof.total);
  const open = () => {
    if (phase === 'shake' || crates <= 0) return;
    setRes(null); setPhase('shake');
    setTimeout(() => { const r = openCrate(); setRes(r); setPhase('open'); setProf(loadProfile()); }, 1500);
  };
  return (
    <div className="cr">
      <div className="cr-top">
        <div className="ck-logo">MIMIC <span>WARD</span></div>
        <div className="cr-stat">📦 <b>{crates}</b> kasa</div>
        <div className="cr-stat">◆ <b>{prof.points}</b></div>
        <div className="cr-stat">Seviye <b>{lvl}</b> · {prof.total % 100}/100</div>
        <button className="cr-x" onClick={onClose}>✕</button>
      </div>
      <div className="cr-stage">
        <div className={`cr-box ${phase}`} onClick={open}>
          <div className="cr-lid"><span>MIMIC</span></div>
          <div className="cr-body"><span>B-104</span><i /></div>
          <div className="cr-glow" style={res ? { ['--pc' as string]: res.kind === 'cosmetic' ? '#ffb020' : res.kind === 'points' ? '#f0c040' : res.kind === 'xp' ? '#5fe08a' : '#555' } : undefined} />
        </div>
        {phase === 'open' && res && <Prize r={res} char={char} />}
        <button className="cr-open" disabled={crates <= 0 || phase === 'shake'} onClick={open}>
          {phase === 'shake' ? 'Açılıyor...' : crates > 0 ? (phase === 'open' ? `Bir tane daha aç (${crates})` : `KASAYI AÇ (${crates})`) : 'Kasan yok — seviye atla'}
        </button>
        <div className="cr-odds">{CRATE_ODDS.map(([k, w, l]) => <span key={k}>{l}: <b>%{w}</b></span>)}</div>
        <div className="cr-hint">Her <b>seviye atladığında</b> (100 puan) 1 kasa kazanırsın. Kasadan çıkan XP de seviyeni yükseltir.</div>
      </div>
    </div>
  );
}
