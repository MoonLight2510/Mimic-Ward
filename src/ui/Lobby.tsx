import { useState } from 'react';
import { PLAYER_COLORS } from '../game/types';
import { CHARACTERS, charOf } from '../game/characters';
import type { Session } from './App';
import { CharacterSelect } from './CharacterSelect';

interface Props { session: Session; error: string; onStart: () => void; onLeave: () => void; onAddBot: () => void; onRemoveBot: (id: string) => void; onChar: (c: number) => void; myChar: number }

export function Lobby({ session, error, onStart, onLeave, onAddBot, onRemoveBot, onChar, myChar }: Props) {
  const host = session.role === 'host';
  const [copied, setCopied] = useState(false);
  return (
    <div className="m-root lobby2">
      <div className="lobby-grid">
        <div className="lobby-side">
          <div className="tagline">ODA KODU</div>
          <div className="room-code" onClick={() => { navigator.clipboard?.writeText(session.code); setCopied(true); }} title="Kopyala">{session.code}</div>
          <div className="hint">{copied ? '✓ Kopyalandı' : 'Tıkla, kopyala ve arkadaşlarına gönder.'}</div>
          <div className="player-list">
            {session.players.map((p) => {
              const c = charOf(p.char);
              return (
                <div key={p.id} className="player-row">
                  <span className="badge" style={{ background: PLAYER_COLORS[p.color] }} />
                  <span className="char-swatch sm" style={{ background: `linear-gradient(135deg, ${c.cloth}, ${c.accent})` }} />
                  <div className="pr-meta"><b>{p.name}{p.id === session.myId ? ' (sen)' : ''}</b><small>{c.name} · {c.role}</small></div>
                  {p.bot && <em>BOT</em>}
                  {p.bot && host && <button className="bot-x" title="Botu çıkar" onClick={() => onRemoveBot(p.id)}>✕</button>}
                </div>
              );
            })}
            {Array.from({ length: Math.max(0, 4 - session.players.length) }).map((_, i) => <div key={i} className="player-row empty">— boş yatak —</div>)}
          </div>
          {session.voice && <div className="hint">📻 Telsiz açık (oyunda V basılı tut)</div>}
          {error && <div className="error">{error}</div>}
          <div className="lobby-actions">
            {host && <button className="big-btn primary" onClick={onStart}><b>BAŞLAT</b><small>{session.players.length}/4 oyuncu</small></button>}
            {host && session.players.length < 4 && <button className="big-btn" onClick={onAddBot}><b>BOT EKLE</b></button>}
            {!host && <div className="hint blink">Oda sahibinin başlatması bekleniyor...</div>}
            <button className="big-btn ghost" onClick={onLeave}><b>AYRIL</b></button>
          </div>
        </div>
        <div className="lobby-main">
          <h3>KARAKTERİNİ SEÇ</h3>
          <CharacterSelect value={myChar % CHARACTERS.length} onChange={onChar} taken={session.players.filter((p) => p.id !== session.myId).map((p) => p.char)} />
        </div>
      </div>
    </div>
  );
}
