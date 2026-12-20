import { useEffect, useRef, useState } from 'react';
import type { HudState } from '../game/Game';
import { PLAYER_COLORS } from '../game/types';
import { NOTES } from '../game/story';
import { CONTROLS } from './Menu';

interface Props {
  s: HudState; onResume: () => void; onExit: () => void; onRetry?: () => void; onSkip: () => void; onReadNote: (n: number) => void;
  code: string; trailer: boolean;
}

const MOBILE_KEY: Record<string, string> = { E: '✋', F: '🔦', 'BOŞLUK': '🫁', SHIFT: 'joystick ileri it', C: '⤓', FARE: 'sağ ekranı kaydır', W: 'sol', A: 'joy', S: 'stick', D: '' };
const ITEM_ICON: Record<string, string> = { flashlight: '🔦', fuse: '⚡', fuel: '⛽', gun: '🔫', ammo: '•', battery: '🔋', pill: '💊', note: '📄', '': '∅' };

function Marker({ m }: { m: NonNullable<HudState['marker']> }) {
  const style = { left: `${m.x * 100}%`, top: `${m.y * 100}%` };
  return m.on ? (
    <div className="marker" style={style}><div className="marker-diamond" /><div className="marker-label">{m.label}<span>{Math.round(m.dist)}m</span></div></div>
  ) : (
    <div className="marker edge" style={style}><div className="marker-arrow" style={{ transform: `rotate(${-m.angle}rad)` }}>➤</div><div className="marker-label">{m.label}<span>{Math.round(m.dist)}m</span></div></div>
  );
}

export function HUD({ s, onResume, onExit, onRetry, onSkip, onReadNote, code, trailer }: Props) {
  const [zoneShown, setZoneShown] = useState('');
  const zoneRef = useRef('');
  useEffect(() => {
    if (s.zone && s.zone !== zoneRef.current) {
      zoneRef.current = s.zone; setZoneShown(s.zone);
      const t = setTimeout(() => setZoneShown(''), 3200);
      return () => clearTimeout(t);
    }
  }, [s.zone]);

  if (s.cine) {
    return (
      <div className="hud cine">
        <div className="letterbox top" /><div className="letterbox bottom" />
        {s.cine.title && <div className="cine-title">{s.cine.title}{s.cine.sub && <small>{s.cine.sub}</small>}</div>}
        {s.cine.caption && <div className="cine-caption" key={s.cine.caption}>{s.cine.caption}</div>}
        <button className="skip" onClick={onSkip}>{trailer ? 'Menüye dön' : 'Geç'} <kbd>{s.touch ? 'DOKUN' : 'BOŞLUK'}</kbd></button>
      </div>
    );
  }

  const paused = !s.locked && !s.ended && !s.file && !s.note && !s.jumpscare && !location.search.includes('debug');
  const sanCls = s.sanity < 30 ? 'crit' : s.sanity < 60 ? 'low' : '';

  return (
    <div className={`hud ${s.touch ? 'touch' : ''}`}>
      {s.hidden && (
        <div className={`locker-view ${s.hidden.danger > 0.4 ? 'danger' : ''}`}>
          <div className="slats" />
          <div className="breath-box">
            <div className="breath-label">{s.hidden.holding ? 'NEFESİNİ TUTUYORSUN' : s.hidden.danger > 0.3 ? 'O YAKINDA — NEFESİNİ TUT!' : 'Saklanıyorsun'}</div>
            <div className="breath-bar"><div style={{ width: `${s.hidden.breath}%` }} /></div>
            <div className="hint">{s.touch ? '🫁 basılı tut · ✋ çık' : 'BOŞLUK basılı: nefes tut · E: çık'}</div>
          </div>
        </div>
      )}
      {!s.jumpscare && !s.downed && !s.hidden && <div className="crosshair" />}
      {s.marker && !s.jumpscare && <Marker m={s.marker} />}
      {s.prompt && !s.downed && (
        <div className="prompt">
          <span>{s.touch ? s.prompt.replace('[E basılı]', '✋ basılı').replace('[E]', '✋') : s.prompt}</span>
          {s.progress > 0 && <div className="hold"><div style={{ width: `${s.progress * 100}%` }} /></div>}
        </div>
      )}
      {zoneShown && <div className="zone" key={zoneShown}>{zoneShown}</div>}

      {s.room && (
        <div className={`room-timer ${s.room.time < 10 ? 'urgent' : ''} ${s.alarm ? 'alarm' : ''}`}>
          <span>⏱ {s.room.name}</span>
          <div className="rt-bar"><div style={{ width: `${(s.room.time / s.room.max) * 100}%` }} /></div>
          <b>{s.alarm ? 'O GELİYOR' : `${Math.ceil(s.room.time)} sn`}</b>
        </div>
      )}

      {s.objective && !s.downed && !s.jumpscare && (
        <div className={`objective ${s.objective.glitch ? 'glitch' : ''}`} key={s.objective.title.split('(')[0]}>
          <div className="obj-stage">GÖREV · {s.objective.stage}/3</div>
          <div className="obj-title">{s.objective.title}</div>
          {!s.touch && <div className="obj-hint">{s.objective.hint}</div>}
        </div>
      )}

      {s.tutorial && !s.downed && !s.jumpscare && !s.file && !s.note && (
        <div className="tutorial" key={s.tutorial.step}>
          <div className="tut-step">EĞİTİM {s.tutorial.step}/{s.tutorial.total}</div>
          <div className="tut-body">{s.tutorial.keys.map((k) => (s.touch ? (MOBILE_KEY[k] ? <kbd key={k}>{MOBILE_KEY[k]}</kbd> : null) : <kbd key={k}>{k}</kbd>))}<span>{s.tutorial.text}</span></div>
        </div>
      )}

      {s.found && (
        <div className={`found ${s.found.item ? '' : 'empty'}`} key={s.found.id}>
          <span className="found-ic">{ITEM_ICON[s.found.item]}</span>{s.found.item ? <><small>BULUNDU</small>{s.found.label}</> : 'Boş...'}
        </div>
      )}

      {s.elevator !== null && !s.ended && (
        <div className={`elevator ${s.elevator < 0 ? 'urgent' : ''}`}>
          {s.elevator >= 0 ? `ASANSÖR GELİYOR · ${Math.ceil(s.elevator)}` : `KAPILAR KAPANIYOR · ${Math.ceil(-s.elevator)}`}
        </div>
      )}

      <div className="status">
        <div className="status-name">{s.charName}</div>
        <div className={`bar sanity ${sanCls}`} title="Akıl sağlığı"><span className="bar-ic">◐</span><div><div style={{ width: `${s.sanity}%` }} /></div><small>AKIL</small></div>
        {s.hasFl && (
          <div className={`bar battery ${s.battery < 20 ? 'low' : ''}`}><span className="bar-ic">{s.charging ? '⟳' : s.flOn ? '◉' : '○'}</span><div><div style={{ width: `${s.battery}%` }} /></div><small>{Math.round(s.battery)}%</small></div>
        )}
        <div className={`bar stamina ${s.stamina < 99 ? 'show' : ''}`}><span className="bar-ic">≈</span><div><div style={{ width: `${s.stamina}%` }} /></div></div>
      </div>

      <div className="inv">
        <div className={`inv-i ${s.inv.fuses ? 'has' : ''}`} title="Sigorta">⚡<b>{s.inv.fuses}/3</b></div>
        {(s.stage >= 2) && <div className={`inv-i ${s.inv.fuel ? 'has' : ''}`} title="Benzin">⛽<b>{s.inv.fuel}{s.stage >= 3 ? ` · ${s.inv.fuelPoured}/2` : ''}</b></div>}
        {s.inv.gun && <div className="inv-i has gun" title="Kurusıkı">🔫<b>{s.inv.ammo}</b></div>}
        {s.inv.pills > 0 && <div className="inv-i has" title="Sakinleştirici (H)">💊<b>{s.inv.pills}</b></div>}
        {s.inv.notes.length > 0 && <div className="inv-i" title="Notlar (TAB)">📄<b>{s.inv.notes.length}</b></div>}
      </div>

      <div className="team">
        <div className="breaths" title="Ortak nefes hakkı">{'●'.repeat(Math.max(0, s.breaths))}<small> nefes</small></div>
        {s.players.length > 1 && s.players.map((p, i) => (
          <div key={i} className={`team-row ${p.downed ? 'down' : ''} ${p.escaped ? 'esc' : ''}`}>
            <span className="badge" style={{ background: PLAYER_COLORS[p.color] }} />{p.name}{p.me ? ' ·sen' : ''}{p.downed ? ' — BAYGIN' : p.hidden ? ' — saklanıyor' : ''}
          </div>
        ))}
      </div>

      <div className="messages">{s.messages.map((m) => <div key={m.id} className={`msg ${m.tone}`}>{m.text}</div>)}</div>
      {s.subtitle && <div className="subtitle-line">{s.subtitle}</div>}

      {s.journal && (
        <div className="journal" style={{ pointerEvents: 'auto' }}>
          <h3>GÖREV DEFTERİ</h3>
          {s.objectives.map((o, i) => <div key={i} className={`obj ${o.done ? 'done' : ''} ${o.head ? '' : 'sub'} ${o.tip ? 'tip' : ''}`}>{o.tip ? '›' : o.done ? '☒' : '☐'} {o.text}</div>)}
          {s.objective && <p className="hint">→ {s.objective.hint}</p>}
          {s.inv.notes.length > 0 && (
            <>
              <h4>BULUNAN NOTLAR</h4>
              {[...s.inv.notes].sort((a, b) => a - b).map((n) => <button key={n} className="note-link" onClick={() => onReadNote(n)}>📄 {NOTES[n].title.replace('{NAME}', '...')}</button>)}
            </>
          )}
          <p className="hint">{s.touch ? '📓 ile kapat' : 'TAB ile kapat'}</p>
        </div>
      )}

      {s.file && <div className="file paper-overlay"><pre>{s.file}</pre></div>}
      {s.note && (
        <div className="paper-overlay note">
          <div className="note-paper"><h4>{s.note.title}</h4><pre>{s.note.body}</pre><small>{s.touch ? '✋ kapat' : '[E] / [ESC] kapat'}</small></div>
        </div>
      )}

      {s.jumpscare && <div className="js-overlay" />}
      {s.jsBlood && <div className="js-blood"><div className="crack" /></div>}
      {s.downed && (
        <div className="downed">
          <div className="big">{s.downed.wipe ? 'BAYILDIN' : 'YARALANDIN'}</div>
          <div>{s.downed.wipe ? 'Herkes yerde... yatak seni geri çağırıyor.' : `Bir arkadaşın seni kaldırabilir · ${Math.ceil(s.downed.bleed)} sn sonra kendine gelirsin`}</div>
        </div>
      )}

      {s.ended && (
        <div className="center-overlay ending">
          <div className="big">{s.ended.all ? 'DÖNGÜ KIRILDI?' : s.ended.escaped ? 'GECE TEKRAR BAŞLAYACAK' : s.ended.escapedNames.length ? 'GERİDE KALDIN' : 'NÖBET BİTMEDİ'}</div>
          <p>
            {s.ended.all
              ? 'Kapılar kapandı. Kimse geride kalmadı. Asansörün aynasında bu sefer sadece yorgun yüzler var... Ama ekranda hâlâ "B-101" yazıyor.'
              : s.ended.escaped
                ? `Kapılar ${s.ended.leftNames.join(', ')} adlı kişinin yüzüne kapandı. Yarın gece, Nöbetçi'nin göğsünde yeni bir yüz olacak. Ve sen yine o yatakta uyanacaksın.`
                : s.ended.escapedNames.length
                  ? `${s.ended.escapedNames.join(', ')} seni bıraktı. Tıpkı 1998'de senin onları bıraktığın gibi. Nöbetçi artık senin sesinle konuşuyor.`
                  : 'Floresanlar söndü. Bir yerlerde bir kalem kâğıda dokunuyor: "Gece ..."'}
          </p>
          <div className="menu-buttons">
            {onRetry && <button onClick={onRetry}>TEKRAR UYAN</button>}
            <button onClick={onExit}>ANA MENÜ</button>
          </div>
        </div>
      )}

      {paused && (
        <div className="center-overlay pause" onClick={onResume}>
          <div className="big">DURAKLATILDI</div>
          {code && <div className="hint">Oda kodu: <b>{code}</b></div>}
          <div className="resume-btn">▶ Devam etmek için {s.touch ? 'dokun' : 'tıkla'}</div>
          {!s.touch && <div className="controls-grid mini">{CONTROLS.map(([k, v]) => <div key={k}><kbd>{k}</kbd><span>{v}</span></div>)}</div>}
          <div className="menu-buttons"><button onClick={(e) => { e.stopPropagation(); onExit(); }}>ANA MENÜYE DÖN</button></div>
        </div>
      )}
      <div className="vignette-fear" style={{ opacity: Math.max(s.fear * 0.55, (100 - s.sanity) / 180) }} />
    </div>
  );
}
