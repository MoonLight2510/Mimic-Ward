import { useEffect, useRef, useState } from 'react';
import { CHARACTERS } from '../game/characters';
import { OUTFITS, loadProfile, saveProfile, type Profile } from '../game/profile';
import { CharPreview } from '../engine/menuScene';

/** Kozmetik mağazası: Mimic puanıyla kıyafet al, karakter başına giy */
export function Cosmetics({ char, onChar }: { char: number; onChar: (id: number) => void }) {
  const [prof, setProf] = useState<Profile>(loadProfile);
  const [sel, setSel] = useState(() => loadProfile().equipped[char] ?? 'default');
  const host = useRef<HTMLDivElement>(null);
  const prev = useRef<CharPreview | null>(null);
  useEffect(() => { prev.current = new CharPreview(host.current!); return () => prev.current?.dispose(); }, []);
  useEffect(() => { setSel(prof.equipped[char] ?? 'default'); }, [char]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { prev.current?.setChar(char, sel); }, [char, sel]);

  const o = OUTFITS.find((x) => x.id === sel)!;
  const owned = prof.owned.includes(sel);
  const equipped = (prof.equipped[char] ?? 'default') === sel;
  const update = (p: Profile) => { saveProfile(p); setProf({ ...p }); };
  const buy = () => { if (owned || prof.points < o.price) return; update({ ...prof, points: prof.points - o.price, owned: [...prof.owned, o.id], equipped: { ...prof.equipped, [char]: o.id } }); };
  const equip = () => update({ ...prof, equipped: { ...prof.equipped, [char]: sel } });
  const sw = (t: [number, number, number], amt: number) => amt ? `linear-gradient(135deg, rgb(${t.map((v) => Math.round(Math.min(1, v * 1.5) * 255)).join(',')}), rgb(${t.map((v) => Math.round(v * 120)).join(',')}))` : 'linear-gradient(135deg,#6a7a78,#2c3332)';

  return (
    <div className="cos-wrap">
      <div className="cos-top"><h3 style={{ margin: 0 }}>KOZMETİK</h3><span className="cos-pts">◆ {prof.points} Mimic puanı</span></div>
      <div className="cos-chars">{CHARACTERS.map((c) => <button key={c.id} className={c.id === char ? 'on' : ''} onClick={() => onChar(c.id)}>{c.name}</button>)}</div>
      <div className="cos">
        <div>
          <div className="cos-prev" ref={host} />
          <div className="cos-act">
            {owned
              ? <button disabled={equipped} onClick={equip}>{equipped ? '✓ Giyili' : 'Giy'}</button>
              : <button disabled={prof.points < o.price} onClick={buy}>◆ {o.price} — Satın al</button>}
            {!owned && prof.points < o.price && <small>{o.price - prof.points} puan daha lazım</small>}
          </div>
        </div>
        <div className="cos-list">
          {OUTFITS.map((x) => {
            const own = prof.owned.includes(x.id);
            return (
              <button key={x.id} className={`cos-card ${x.id === sel ? 'sel' : ''} ${(prof.equipped[char] ?? 'default') === x.id ? 'eq' : ''}`} onClick={() => setSel(x.id)}>
                <div className="cos-sw" style={{ background: sw(x.tint, x.amt) }} />
                <b>{x.name}</b><small>{x.desc}</small>
                <div className={`cos-price ${own ? 'own' : ''}`}>{own ? 'Sende' : `◆ ${x.price}`}</div>
              </button>
            );
          })}
        </div>
      </div>
      <p className="hint" style={{ marginTop: 12 }}>Puan kazan: ilerleme +15, not +5, arkadaş kurtarma +15, kaçış +120. Zor modda ×1.5.</p>
    </div>
  );
}
