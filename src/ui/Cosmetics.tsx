import { useEffect, useRef, useState } from 'react';
import { CHARACTERS } from '../game/characters';
import { COSMETICS, DEFAULTS, encodeLoadout, levelOf, loadProfile, saveProfile, type Cosmetic, type Loadout, type Profile, type Slot } from '../game/profile';
import { CharPreview } from '../engine/menuScene';
import { accThumb, charThumb } from '../engine/thumbs';

const ROLE_ICON = ['✚', '⚡', '🛏', '🧠'];
const ROLE_COL = ['#5fe08a', '#f5c542', '#c27bff', '#ff9a4a'];
const RAR_COL: Record<string, string> = { 'Yaygın': '#b9bdb6', 'Nadir': '#4aa3ff', 'Destansı': '#b65cff', 'Efsanevi': '#ffb020' };
const SLOTS: [Slot, string, string][] = [['outfit', 'Kıyafetler', '👕'], ['eyes', 'Gözlük & Yüz', '🕶'], ['head', 'Şapkalar', '🎩']];

function Thumb({ c, char, lo }: { c: Cosmetic; char: number; lo: Loadout }) {
  const [u, setU] = useState('');
  useEffect(() => {
    let alive = true;
    if (c.slot === 'outfit') charThumb(char, encodeLoadout({ ...DEFAULTS, outfit: c.id }), false, (x) => alive && setU(x));
    else if (!c.id.startsWith('none')) accThumb(c.slot, c.id, char, (x) => alive && setU(x));
    return () => { alive = false; };
  }, [c.id, char]); // eslint-disable-line react-hooks/exhaustive-deps
  void lo;
  if (c.id.startsWith('none')) return <div className="ck-none">∅</div>;
  return u ? <img src={u} alt="" draggable={false} /> : <div className="ck-load" />;
}
function Portrait({ char, enc }: { char: number; enc: string }) {
  const [u, setU] = useState('');
  useEffect(() => { let a = true; charThumb(char, enc, true, (x) => a && setU(x)); return () => { a = false; }; }, [char, enc]);
  return u ? <img src={u} alt="" draggable={false} /> : <div className="ck-load" />;
}

/** Kozmetik ekranı (referans: sol karakterler · orta ızgara · sağ büyük önizleme + bilgi) */
export function Cosmetics({ char, onChar, onClose, name, onNav }: { char: number; onChar: (id: number) => void; onClose: () => void; name: string; onNav: (p: 'play' | 'settings') => void }) {
  const [prof, setProf] = useState<Profile>(loadProfile);
  useEffect(() => { const f = () => setProf(loadProfile()); window.addEventListener('mw-profile', f); return () => window.removeEventListener('mw-profile', f); }, []);
  const [slot, setSlot] = useState<Slot>('outfit');
  const eq = (c: number): Loadout => ({ ...DEFAULTS, ...(prof.equipped[c] ?? {}) });
  const [sel, setSel] = useState<string>(eq(char).outfit);
  const host = useRef<HTMLDivElement>(null);
  const prev = useRef<CharPreview | null>(null);
  useEffect(() => { prev.current = new CharPreview(host.current!); return () => prev.current?.dispose(); }, []);
  useEffect(() => { setSel(eq(char)[slot]); }, [char, slot]); // eslint-disable-line react-hooks/exhaustive-deps

  const items = COSMETICS.filter((c) => c.slot === slot && (!c.chars || c.chars.includes(char)));
  const item = COSMETICS.find((c) => c.id === sel) ?? items[0];
  const preview: Loadout = { ...eq(char), [slot]: item.id };
  useEffect(() => { prev.current?.setChar(char, encodeLoadout(preview)); }, [char, encodeLoadout(preview)]); // eslint-disable-line react-hooks/exhaustive-deps

  const lvl = levelOf(prof.total);
  const owned = prof.owned.includes(item.id);
  const equipped = eq(char)[slot] === item.id;
  const locked = !owned && (item.level ?? 0) > lvl;
  const update = (p: Profile) => { saveProfile(p); setProf({ ...p }); };
  const equip = (p: Profile) => update({ ...p, equipped: { ...p.equipped, [char]: { ...eq(char), [slot]: item.id } } });
  const buy = () => { if (owned || locked || prof.points < item.price) return; equip({ ...prof, points: prof.points - item.price, owned: [...prof.owned, item.id] }); };
  const ch = CHARACTERS[char];

  return (
    <div className="ck">
      <div className="ck-bgshade" />
      {/* üst çubuk */}
      <div className="ck-top">
        <div className="ck-logo">MIMIC <span>WARD</span></div>
        <nav>
          <button onClick={onClose}>⌂ Ana Menü</button>
          <button onClick={() => onNav('play')}>⏻ Oyna</button>
          <button className="on">👕 Kozmetik</button>
          <button onClick={() => onNav('settings')}>⚙ Ayarlar</button>
        </nav>
        <div className="ck-coins">◆ {prof.points.toLocaleString('tr-TR')}</div>
        <div className="ck-user"><div className="ck-ava"><Portrait char={char} enc={encodeLoadout(eq(char))} /></div><div><b>{name || 'Oyuncu'}</b><small>Seviye {lvl} · {prof.total % 100}/100</small></div></div>
      </div>

      {/* sol: karakterler */}
      <div className="ck-chars">
        {CHARACTERS.map((c) => (
          <button key={c.id} className={`ck-char ${c.id === char ? 'on' : ''}`} onClick={() => onChar(c.id)}>
            <Portrait char={c.id} enc={encodeLoadout(eq(c.id))} />
            <span style={{ color: c.id === char ? '#fff' : undefined }}><i style={{ color: ROLE_COL[c.id] }}>{ROLE_ICON[c.id]}</i> {c.name}</span>
          </button>
        ))}
      </div>

      {/* orta: ızgara */}
      <div className="ck-grid-wrap">
        <div className="ck-title"><i style={{ color: ROLE_COL[char] }}>{ROLE_ICON[char]}</i> {ch.name} — {SLOTS.find((s) => s[0] === slot)![1]}</div>
        <div className="ck-tabs">{SLOTS.map(([s, l, ic]) => <button key={s} className={s === slot ? 'on' : ''} onClick={() => setSlot(s)}>{ic} {l}</button>)}</div>
        <div className="ck-grid">
          {items.map((c) => {
            const own = prof.owned.includes(c.id), lk = !own && (c.level ?? 0) > lvl, isEq = eq(char)[slot] === c.id;
            return (
              <button key={c.id} className={`ck-card ${c.id === item.id ? 'sel' : ''} ${lk ? 'lock' : ''}`} onClick={() => setSel(c.id)} style={{ ['--rc' as string]: RAR_COL[c.rarity] }}>
                <Thumb c={c} char={char} lo={eq(char)} />
                {isEq && <span className="ck-check">✓</span>}
                {lk ? <div className="ck-lockv">🔒<br />Seviye {c.level}</div> : !own && <div className="ck-price">◆ {c.price.toLocaleString('tr-TR')}</div>}
                <div className="ck-name">{c.name}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* sağ: büyük önizleme */}
      <div className="ck-prev" ref={host} />
      <div className="ck-info">
        <h3>{item.name}</h3>
        <div className="ck-rar" style={{ color: RAR_COL[item.rarity] }}>{item.rarity}</div>
        <p>{item.desc}</p>
        {item.slot === 'outfit' && item.id !== 'default' && <small>Bu kıyafet co-op'ta arkadaşlarına da görünür.</small>}
      </div>
      <div className="ck-act">
        {owned
          ? <button className={equipped ? 'done' : ''} disabled={equipped} onClick={() => equip(prof)}>{equipped ? '✓ Kuşanıldı' : 'Kuşan'}</button>
          : locked ? <button disabled>🔒 Seviye {item.level} gerekli</button>
          : <button className="buy" disabled={prof.points < item.price} onClick={buy}>◆ {item.price.toLocaleString('tr-TR')} — Satın al</button>}
        {!owned && !locked && prof.points < item.price && <small>{item.price - prof.points} puan daha lazım</small>}
      </div>
      <button className="ck-back" onClick={onClose}>‹ Geri</button>
      <div className="ck-hint">Puan: ilerleme +15 · not +5 · arkadaş kurtarma +15 · kaçış +120 · Zor ×1.5 · Her 100 puan = 1 seviye</div>
    </div>
  );
}
