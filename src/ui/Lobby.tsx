import { Cosmetics } from './Cosmetics';
import { useEffect, useRef, useState } from 'react';
import { PLAYER_COLORS, MONSTER_KINDS, type Difficulty, type RoomInfo } from '../game/types';
import { CHARACTERS, charOf } from '../game/characters';
import type { Settings } from '../game/Game';
import type { Session } from './App';
import { CharacterSelect } from './CharacterSelect';
import { SettingsPanel } from './SettingsPanel';
import { LobbyScene, type SlotInfo } from '../engine/lobbyScene';

interface Props {
  session: Session; error: string; settings: Settings; onSettings: (s: Settings) => void;
  onStart: () => void; onLeave: () => void; onAddBot: () => void; onRemoveBot: (id: string) => void; onChar: (c: number) => void; myChar: number;
  onChat: (text: string) => void; onRoom: (patch: Partial<RoomInfo>) => void; onReady: (on: boolean) => void; onMic: () => void;
  talkers: Set<string>;
}

const DIFFS: [Difficulty, string, string][] = [
  ['easy', 'Kolay', 'Yavaş canavar · 42 sn kanama · uzun oda süresi'],
  ['normal', 'Normal', 'Dengeli'],
  ['hard', 'Zor', 'Hızlı canavar · keskin kulaklar · 22 sn kanama'],
];
const ROLE_ICON = ['✚', '⚡', '🛏', '🧠'];
const ROLE_COL = ['#5fe08a', '#6aa8ff', '#c27bff', '#ff9a4a'];

export function Lobby(p: Props) {
  const { session, error } = p;
  const host = session.role === 'host';
  const room = session.room ?? { name: '', diff: 'normal' as Difficulty };
  const [panel, setPanel] = useState<'' | 'chars' | 'settings' | 'cosmetic'>('');
  const [copied, setCopied] = useState('');
  const [msg, setMsg] = useState('');
  const [editName, setEditName] = useState(false);
  const [nameDraft, setNameDraft] = useState(room.name);
  const [labels, setLabels] = useState<SlotInfo[]>([]);
  const [shot, setShot] = useState('');
  const bg = useRef<HTMLDivElement>(null);
  const scene = useRef<LobbyScene | null>(null);
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const sc = new LobbyScene(bg.current!);
    scene.current = sc;
    sc.onLabels = setLabels;
    const tm = setTimeout(() => { try { setShot(sc.snapshot()); } catch { /* */ } }, 1500);
    return () => { clearTimeout(tm); sc.dispose(); };
  }, []);
  useEffect(() => { scene.current?.setPlayers(session.players.map((pl) => pl.char), session.players.map((pl) => pl.outfit)); }, [session.players]);
  useEffect(() => { logRef.current?.scrollTo(0, 1e6); }, [session.chat?.length]);

  const copy = (txt: string, what: string) => { navigator.clipboard?.writeText(txt).catch(() => {}); setCopied(what); setTimeout(() => setCopied(''), 1600); };
  const invite = `${location.origin}/?join=${session.code}`;
  const me = session.players.find((pl) => pl.id === session.myId);
  const allReady = session.players.every((pl) => pl.id === session.myId || pl.bot || pl.ready);
  const di = Math.max(0, DIFFS.findIndex((d) => d[0] === room.diff));
  const humans = session.players.filter((pl) => !pl.bot).length;

  return (
    <div className="lb">
      <div className="lb-bg" ref={bg} />
      <div className="lb-shade" />

      {/* başlık */}
      <div className="lb-logo">
        <div className="lb-title">MIMIC <span>WARD</span></div>
        <div className="lb-sub">CO-OP ODA</div>
      </div>

      {/* sol menü */}
      <nav className="lb-nav">
        <button className="on" onClick={() => setPanel('')}><i>▶</i>Oda</button>
        <button onClick={() => setPanel(panel === 'settings' ? '' : 'settings')}><i>⚙</i>Ayarlar</button>
        <button onClick={() => setPanel(panel === 'chars' ? '' : 'chars')}><i>👥</i>Karakterler</button>
        <button onClick={() => setPanel('cosmetic')}><i>👕</i>Kozmetik</button>
        <button onClick={p.onLeave}><i>⎋</i>Ana Menü</button>
      </nav>

      {/* karakter isimleri (başların üstünde) */}
      {session.players.map((pl, i) => {
        const L = labels[i]; if (!L?.visible) return null;
        const c = charOf(pl.char);
        const talking = p.talkers.has(pl.id);
        return (
          <div key={pl.id} className="lb-tag" style={{ left: L.x, top: L.y }}>
            {pl.id === session.players[0]?.id && <div className="lb-crown">👑</div>}
            <div className="lb-name"><span className="sq" style={{ background: PLAYER_COLORS[pl.color % 4] }} />{pl.name}{pl.id === session.myId && <em> (sen)</em>}{talking && <span className="lb-spk">🔊</span>}</div>
            <div className="lb-role" style={{ color: ROLE_COL[pl.char % 4] }}>{ROLE_ICON[pl.char % 4]} {c.name}</div>
            <div className="lb-state">
              {pl.bot ? <span className="bot">BOT{host && <button onClick={() => p.onRemoveBot(pl.id)} title="Botu çıkar">✕</button>}</span>
                : pl.id === session.players[0]?.id ? <span className="host">ODA SAHİBİ</span>
                : pl.ready ? <span className="ok">✓ HAZIR</span> : <span className="wait">bekliyor…</span>}
            </div>
          </div>
        );
      })}
      {/* boş yuvalar */}
      {Array.from({ length: 4 - session.players.length }).map((_, k) => {
        const i = session.players.length + k; const L = labels[i]; if (!L) return null;
        return (
          <div key={'e' + i} className="lb-tag empty" style={{ left: L.x, top: L.y + 120 }}>
            <div className="lb-name">— boş —</div>
            {host && k === 0 && <button className="lb-addbot" onClick={p.onAddBot}>+ Bot ekle</button>}
            {!host && k === 0 && <small>Arkadaşın katılabilir</small>}
          </div>
        );
      })}

      {/* sağ üst: oyuncu sayısı + davet */}
      <div className="lb-top">
        <div className="lb-count">👥 {session.players.length} / 4</div>
        <button className="lb-invite" onClick={() => copy(invite, 'invite')}>🔗 {copied === 'invite' ? 'Bağlantı kopyalandı' : 'Davet Et'}</button>
      </div>

      {/* oda bilgileri */}
      <div className="lb-info">
        <h4>Oda Bilgileri</h4>
        <div className="lb-shot" style={shot ? { backgroundImage: `url(${shot})` } : undefined} />
        <div className="lb-row">
          <small>Oda Adı</small>
          {editName && host ? (
            <form onSubmit={(e) => { e.preventDefault(); p.onRoom({ name: nameDraft.trim().slice(0, 28) || room.name }); setEditName(false); }}>
              <input autoFocus value={nameDraft} maxLength={28} onChange={(e) => setNameDraft(e.target.value)} onBlur={() => { p.onRoom({ name: nameDraft.trim() || room.name }); setEditName(false); }} />
            </form>
          ) : <b>{room.name}{host && <button className="lb-edit" onClick={() => { setNameDraft(room.name); setEditName(true); }} title="Değiştir">✎</button>}</b>}
        </div>
        <div className="lb-row">
          <small>Oda Kodu</small>
          <b className="lb-code" onClick={() => copy(session.code, 'code')}>{session.code} <span>{copied === 'code' ? '✓' : '⧉'}</span></b>
        </div>
        <div className="lb-row"><small>Oyun Modu</small><b>Co-op ({humans} kişi{session.players.length > humans ? ` + ${session.players.length - humans} bot` : ''})</b></div>
        <div className="lb-row">
          <small>Zorluk</small>
          <div className="lb-diff">
            {host && <button onClick={() => p.onRoom({ diff: DIFFS[(di + 2) % 3][0] })}>‹</button>}
            <b>{DIFFS[di][1]}</b>
            {host && <button onClick={() => p.onRoom({ diff: DIFFS[(di + 1) % 3][0] })}>›</button>}
          </div>
          <em>{DIFFS[di][2]}</em>
        </div>
        <div className="lb-row">
          <small>Canavar</small>
          <div className="lb-mk">
            {MONSTER_KINDS.map(([k, name, ic]) => (
              <button key={k} className={(room.monster ?? 'normal') === k ? 'on' : ''} disabled={!host} onClick={() => p.onRoom({ monster: k })}><i>{ic}</i>{name}</button>
            ))}
          </div>
          <em>{MONSTER_KINDS.find((m) => m[0] === (room.monster ?? 'normal'))![3]}</em>
        </div>
        <div className="lb-row">
          <small>Sesli Konuşma</small>
          {session.voice?.stream
            ? <b className="lb-mic on">🎙 Açık · {(p.settings.voiceMode ?? 'open') === 'open' ? 'konuşunca iletilir' : 'bas-konuş'}</b>
            : <button className="lb-mic" onClick={p.onMic}>🎙 Mikrofonu aç</button>}
          <em>Konuşursan Nöbetçi duyar.</em>
        </div>
      </div>

      {/* sohbet */}
      <div className="lb-chat">
        <div className="lb-log" ref={logRef}>
          {(session.chat ?? []).map((m, i) => (
            <div key={i} className={m.sys ? 'sys' : ''}>{!m.sys && <b style={{ color: PLAYER_COLORS[m.color % 4] }}>{m.name}:</b>} {m.text}</div>
          ))}
          {!(session.chat ?? []).length && <div className="sys">Sohbet burada görünür. Arkadaşlarına "hazır mısınız?" diye sor.</div>}
        </div>
        <form className="lb-in" onSubmit={(e) => { e.preventDefault(); if (msg.trim()) { p.onChat(msg.trim()); setMsg(''); } }}>
          <span>💬</span>
          <input value={msg} maxLength={160} placeholder="Mesaj yaz..." onChange={(e) => setMsg(e.target.value)} />
          <button type="submit">➤</button>
        </form>
      </div>

      {error && <div className="lb-error">{error}</div>}

      {/* büyük oyna / hazır */}
      <div className="lb-play">
        {host ? (
          <>
            {!allReady && <small>Bazı oyuncular henüz hazır değil</small>}
            <button className="lb-go" onClick={p.onStart}>▶ OYNA</button>
          </>
        ) : (
          <>
            <small>Oda sahibi başlatınca oyun açılır</small>
            <button className={`lb-go ${me?.ready ? 'ready' : ''}`} onClick={() => p.onReady(!me?.ready)}>{me?.ready ? '✓ HAZIRSIN' : '▶ HAZIR'}</button>
          </>
        )}
      </div>

      {/* paneller */}
      {panel === 'cosmetic' && <div className="lb-cos"><Cosmetics char={p.myChar % CHARACTERS.length} onChar={(c) => p.onChar(c)} onClose={() => setPanel('')} name={me?.name ?? p.settings.name} onNav={(x) => setPanel(x === 'settings' ? 'settings' : '')} /></div>}
      {panel && panel !== 'cosmetic' && <div className="lb-backdrop" onClick={() => setPanel('')} />}
      {panel === 'chars' && (
        <div className="lb-panel wide">
          <button className="close" onClick={() => setPanel('')}>✕</button>
          <h3>KARAKTERİNİ SEÇ</h3>
          <CharacterSelect value={p.myChar % CHARACTERS.length} onChange={(c) => { p.onChar(c); }} taken={session.players.filter((pl) => pl.id !== session.myId).map((pl) => pl.char)} />
        </div>
      )}
      {panel === 'settings' && (
        <div className="lb-panel">
          <button className="close" onClick={() => setPanel('')}>✕</button>
          <h3>AYARLAR</h3>
          <SettingsPanel settings={p.settings} onChange={p.onSettings} />
        </div>
      )}
    </div>
  );
}
