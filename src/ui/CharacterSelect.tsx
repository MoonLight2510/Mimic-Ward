import { useEffect, useRef } from 'react';
import { CHARACTERS } from '../game/characters';
import { CharPreview } from '../engine/menuScene';

interface Props { value: number; onChange: (id: number) => void; taken?: number[] }

const STAT_NAMES: [keyof (typeof CHARACTERS)[number]['stats'], string][] = [['speed', 'Hız'], ['stamina', 'Dayanıklılık'], ['battery', 'Fener'], ['calm', 'Soğukkanlılık']];

export function CharacterSelect({ value, onChange, taken = [] }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const prev = useRef<CharPreview | null>(null);
  useEffect(() => {
    prev.current = new CharPreview(host.current!);
    prev.current.setChar(value);
    return () => prev.current?.dispose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { prev.current?.setChar(value); }, [value]);
  const ch = CHARACTERS[value];

  return (
    <div className="charsel">
      <div className="char-list">
        {CHARACTERS.map((c) => (
          <button key={c.id} className={`char-card ${c.id === value ? 'active' : ''}`} onClick={() => onChange(c.id)}>
            <span className="char-swatch" style={{ background: `linear-gradient(135deg, ${c.cloth}, ${c.accent})` }} />
            <span className="char-meta">
              <b>{c.name}</b>
              <small>{c.role}</small>
            </span>
            {taken.includes(c.id) && c.id !== value && <em className="taken">seçili</em>}
          </button>
        ))}
      </div>
      <div className="char-stage">
        <div className="char-preview" ref={host} />
        <div className="char-info">
          <div className="char-role">{ch.role}</div>
          <h2>{ch.name}</h2>
          <p className="char-bio">{ch.bio}</p>
          <div className="perk"><span>YETENEK</span>{ch.perk}</div>
          <div className="stats">
            {STAT_NAMES.map(([k, label]) => (
              <div key={k} className="stat"><span>{label}</span><div className="pips">{[1, 2, 3, 4, 5].map((i) => <i key={i} className={i <= ch.stats[k] ? 'on' : ''} />)}</div></div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
