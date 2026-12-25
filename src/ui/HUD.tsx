import { Leaderboard } from './Leaderboard';
import { badgeOf } from '../game/stats';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import type { HudState } from '../game/Game';
import { PLAYER_COLORS } from '../game/types';
import { NOTES } from '../game/story';
import { controlsFor } from './Menu';
import { keyLabel, keysOf } from '../game/keys';
import { ICONS, Icon } from './TouchControls';
import { SettingsPanel } from './SettingsPanel';
import type { Settings } from '../game/Game';

interface Props {
  s: HudState; onResume: () => void; onExit: () => void; onRetry?: () => void; onSkip: () => void; onReadNote: (n: number) => void;
  code: string; trailer: boolean; settings: Settings; onSettings: (s: Settings) => void;
  onChat?: (text: string | null) => void; onOpenChat?: () => void;
}

// ek çizgi ikonlar
const X = {
  fuse: <><rect x="8" y="3" width="8" height="18" rx="2" /><path d="M8 7h8M8 17h8M12 10l-1.5 2.5h3L12 15" /></>,
  fuel: <><path d="M5 21V6l3-3h7l4 4v14z" /><path d="M9 3v3M9 12h6M12 9v6" /></>,
  note: <><path d="M6 3h9l4 4v14H6z" /><path d="M15 3v4h4M9 12h7M9 16h5" /></>,
  battery: <><rect x="3" y="8" width="16" height="9" rx="2" /><path d="M21 11v3M7 11v3M11 11v3" /></>,
  mind: <><path d="M12 4a6 6 0 0 0-6 6c0 2 1 3 1 5v3h10v-3c0-2 1-3 1-5a6 6 0 0 0-6-6z" /><path d="M9.5 10c1-1 2-1 2.5 0s1.5 1 2.5 0" /></>,
  run: <><circle cx="14" cy="4.5" r="1.8" /><path d="M8 21l3-6 3 2v5M6 12l3-4 4 1 3 4 3 1" /></>,
  clock: <><circle cx="12" cy="13" r="8" /><path d="M12 9v4l2.5 2.5M9 2h6" /></>,
  pin: <><path d="M12 21s-6-5.5-6-11a6 6 0 0 1 12 0c0 5.5-6 11-6 11z" /><circle cx="12" cy="10" r="2.2" /></>,
  heart: <path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z" />,
  cutter: <><circle cx="7" cy="18" r="3" /><circle cx="17" cy="18" r="3" /><path d="M9 16L15 4M15 16L9 4" /></>,
  crowbar: <path d="M5 20L18 7M18 7l2-3M18 7l-3-1" />,
  key: <><circle cx="8" cy="8" r="4" /><path d="M11 11l9 9M16 16l2-2M18 18l2-2" /></>,
  gate: <><path d="M4 21V5h16v16M8 5v16M12 5v16M16 5v16" /><path d="M4 12h16" /></>,
  empty: <><circle cx="12" cy="12" r="8" /><path d="M7 17L17 7" /></>,
  elevator: <><rect x="5" y="3" width="14" height="18" rx="1.5" /><path d="M12 3v18M9 9l-1.5 2h3zM15 15l1.5-2h-3z" /></>,
};
const ITEM_ICON: Record<string, ReactElement> = {
  flashlight: ICONS.torch, crowbar: X.crowbar, key: X.key, cutter: X.cutter, fuse: X.fuse, fuel: X.fuel, gun: ICONS.gun, ammo: ICONS.gun, battery: X.battery, pill: ICONS.pill, note: X.note, '': X.empty,
};
const MOBILE_KEY: Record<string, string> = { E: '✋', F: 'FENER', 'BOŞLUK': 'NEFES', SHIFT: 'joystick ileri', C: 'ÇÖMEL', FARE: 'sağ tarafı kaydır', W: 'sol joystick', A: '', S: '', D: '', '⏱': '⏱' };

function Marker({ m }: { m: NonNullable<HudState['marker']> }) {
  const style = { left: `${m.x * 100}%`, top: `${m.y * 100}%` };
  return m.on ? (
    <div className="marker" style={style}><div className="marker-diamond" /><div className="marker-label">{m.label}<span>{Math.round(m.dist)}m</span></div></div>
  ) : (
    <div className="marker edge" style={style}><div className="marker-arrow" style={{ transform: `rotate(${-m.angle}rad)` }}>➤</div><div className="marker-label">{m.label}<span>{Math.round(m.dist)}m</span></div></div>
  );
}

/** "[E basılı] komodini ara" → { hold, text } */
function parsePrompt(p: string) {
  const hold = p.includes('basılı');
  const key = /\[([^\]]+)\]/.exec(p)?.[1]?.split(' ')[0] ?? '';
  void 0;
  const text = p.replace(/\[[^\]]+\]\s*/, '').trim();
  return { hold, key, text: text.charAt(0).toLocaleUpperCase('tr-TR') + text.slice(1) };
}

export function HUD({ s, onResume, onExit, onRetry, onSkip, onReadNote, code, trailer, settings, onSettings, onChat, onOpenChat }: Props) {
  const [draft, setDraft] = useState('');
  const [zoneShown, setZoneShown] = useState('');
  const [showSet, setShowSet] = useState(false);
  const zoneRef = useRef('');
  useEffect(() => {
    if (s.zone && s.zone !== zoneRef.current) {
      zoneRef.current = s.zone; setZoneShown(s.zone);
      const t = setTimeout(() => setZoneShown(''), 3500);
      return () => clearTimeout(t);
    }
  }, [s.zone]);

  if (s.cine) {
    return (
      <div className="hud cine">
        <div className="letterbox top" /><div className="letterbox bottom" />
        {!!s.cine.splat && <div className="blood-splat" style={{ opacity: s.cine.splat }} />}
        {s.cine.title && <div className="cine-title">{s.cine.title}{s.cine.sub && <small>{s.cine.sub}</small>}</div>}
        {s.cine.caption && <div className="cine-caption" key={s.cine.caption}>{s.cine.caption}</div>}
        <button className="skip" onClick={onSkip}>{trailer ? 'Menüye dön' : 'Geç'} <kbd>{s.touch ? 'DOKUN' : 'BOŞLUK'}</kbd></button>
      </div>
    );
  }

  const paused = !s.locked && !s.ended && !s.file && !s.note && !s.jumpscare && !s.chatOpen && !location.search.includes('debug');
  const active = !s.downed && !s.jumpscare && !s.hidden;
  const pr = s.prompt ? parsePrompt(s.prompt) : null;
  const feedMax = s.touch ? 2 : 4;
  const feed = [...s.messages].reverse().slice(0, feedMax);
  const R = 15, C = 2 * Math.PI * R;

  return (
    <div className={`hud v6 ${s.touch ? 'touch' : ''}`}>
      {/* sohbet */}
      {(s.chat.length > 0 || s.chatOpen) && !s.ended && (
        <div className={`g-chat ${s.chatOpen ? 'open' : ''}`}>
          <div className="g-chat-log">{s.chat.map((m, i) => <div key={m.at + '-' + i} className={m.sys ? 'sys' : ''}>{!m.sys && <b style={{ color: PLAYER_COLORS[m.color % 4] }}>{m.name}:</b>} {m.text}</div>)}</div>
          {s.chatOpen && (
            <form className="g-chat-in" onSubmit={(e) => { e.preventDefault(); onChat?.(draft); setDraft(''); }}>
              <input autoFocus value={draft} maxLength={160} placeholder="Mesaj yaz… (ENTER gönder, ESC kapat)" onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Escape') { setDraft(''); onChat?.(null); } }} onBlur={() => { if (!draft) onChat?.(null); }} />
            </form>
          )}
        </div>
      )}
      {/* sesli konuşma göstergesi */}
      {s.voice && !s.ended && (
        <div className="g-voice">
          <div className={`g-mic ${s.micLevel > 0.08 ? 'on' : ''}`} style={{ ['--lv' as string]: String(s.micLevel) }}>🎙{s.voiceMode === 'ptt' && <small>{s.touch ? '' : 'bas-konuş'}</small>}</div>
          {s.talkers.map((n) => <div key={n} className="g-talker">🔊 {n}</div>)}
        </div>
      )}
      {s.touch && !s.chatOpen && !s.ended && <button className="g-chat-btn" onPointerDown={(e) => { e.stopPropagation(); onOpenChat?.(); }}>💬</button>}
      {s.hidden && (
        <div className={`locker-view ${s.hidden.danger > 0.4 ? 'danger' : ''}`}>
          <div className="slats" />
          <div className="breath-box">
            <div className="breath-label">{s.hidden.holding ? 'NEFESİNİ TUTUYORSUN' : s.hidden.danger > 0.3 ? 'O YAKINDA — NEFESİNİ TUT' : 'Saklanıyorsun'}</div>
            <div className="breath-bar"><div style={{ width: `${s.hidden.breath}%` }} /></div>
            <div className="hint">{s.touch ? 'Nefes butonunu basılı tut · ✋ çık' : 'BOŞLUK basılı: nefes tut · E: çık'}</div>
          </div>
        </div>
      )}

      {/* yakındaki etkileşim noktaları */}
      {active && s.nearby.map((n, i) => !n.active && <div key={i} className="h-dot" style={{ left: `${n.x * 100}%`, top: `${n.y * 100}%` }} />)}
      {s.marker && !s.jumpscare && <Marker m={s.marker} />}

      {/* nişangah + etkileşim */}
      {active && (
        <div className={`h-cross ${pr ? 'on' : ''}`}>
          <svg viewBox="0 0 40 40">
            <circle className="h-cross-bg" cx="20" cy="20" r={R} />
            {s.progress > 0 && <circle className="h-cross-prog" cx="20" cy="20" r={R} style={{ strokeDasharray: C, strokeDashoffset: C * (1 - s.progress) }} />}
          </svg>
          <i />
        </div>
      )}
      {pr && active && (
        <div className="h-prompt" key={pr.text}>
          {!s.touch && pr.key && <kbd>{pr.key === 'E' ? keyLabel(keysOf(settings?.keys).interact) : pr.key}</kbd>}
          <div><b>{pr.text}</b>{pr.hold && <small>{s.touch ? 'basılı tut' : 'BASILI TUT'}</small>}</div>
        </div>
      )}

      {/* sol sütun: görev + akış */}
      <aside className="h-left">
        {s.objective && !s.downed && !s.jumpscare && (
          <div className={`h-card ${s.objective.glitch ? 'glitch' : ''}`} key={s.objective.title.split('(')[0]}>
            <div className="h-card-head">
              <span className="h-tag">GÖREV</span>
              <span className="h-pips">{[1, 2, 3, 4].map((i) => <i key={i} className={i < s.stage ? 'done' : i === s.stage ? 'cur' : ''} />)}</span>
              {s.zone && <span className="h-zone"><Icon d={X.pin} />{s.zone}</span>}
            </div>
            <div className="h-title">{s.objective.title}</div>
            {!s.touch && <div className="h-hint">{s.objective.hint}</div>}
            {s.room && (
              <div className={`h-timer ${s.room.time < 10 ? 'urgent' : ''} ${s.alarm ? 'alarm' : ''}`}>
                <Icon d={X.clock} />
                <div className="h-timer-bar"><div style={{ width: `${(s.room.time / s.room.max) * 100}%` }} /></div>
                <b>{s.alarm ? 'O GELİYOR' : `${Math.ceil(s.room.time)}s`}</b>
              </div>
            )}
          </div>
        )}
        {s.touch && (
          <div className="h-inv mini">
            {s.inv.fuses > 0 || s.stage === 2 ? <span className={s.inv.fuses ? 'has' : ''}><Icon d={X.fuse} />{s.inv.fuses}/3</span> : null}
            {s.stage >= 2 && s.stage < 4 && <span className={s.inv.fuel ? 'has' : ''}><Icon d={X.fuel} />{s.inv.fuel}{s.stage >= 3 ? `·${s.inv.fuelPoured}/2` : ''}</span>}
            {s.stage >= 4 && <span className={s.inv.cutter ? 'has' : ''}><Icon d={X.cutter} />{s.inv.cutter}</span>}
            {s.inv.key > 0 && <span className="has"><Icon d={X.key} />{s.inv.key}</span>}
            {s.inv.crowbar > 0 && <span className="has"><Icon d={X.crowbar} />{s.inv.crowbar}</span>}
          </div>
        )}
        <div className="h-feed">
          {s.tutorial && !s.downed && !s.jumpscare && !s.file && !s.note && (
            <div className="h-toast tut" key={`t${s.tutorial.step}`}>
              <span className="h-tut-n">{s.tutorial.step}/{s.tutorial.total}</span>
              <div>{s.tutorial.keys.map((k) => { const lbl = s.touch ? MOBILE_KEY[k] : k; return lbl ? <kbd key={k}>{lbl}</kbd> : null; })}<span>{s.tutorial.text}</span></div>
            </div>
          )}
          {s.found && (
            <div className={`h-toast found ${s.found.item ? '' : 'empty'}`} key={`f${s.found.id}`}>
              <span className="h-ic"><Icon d={ITEM_ICON[s.found.item] ?? X.empty} /></span>
              <div>{s.found.item ? <><small>BULUNDU</small><b>{s.found.label}</b></> : <b>Boş</b>}</div>
            </div>
          )}
          {feed.map((m) => <div key={m.id} className={`h-toast msg ${m.tone}`}>{m.text}</div>)}
        </div>
      </aside>

      {zoneShown && !s.touch && <div className="h-zone-big" key={zoneShown}>{zoneShown}</div>}

      {s.gate !== null && !s.ended && (
        <div className="h-pill urgent"><Icon d={X.gate} />{`Ana kapı açılıyor · ${Math.ceil(s.gate)}s`}</div>
      )}
      {s.escapedWait && <div className="h-banner esc"><b>KAÇTIN</b><span>Avludasın. İçeridekiler kaçana ya da düşene kadar bekle.</span></div>}
      {s.dead && <div className="h-banner dead"><b>ÖLDÜN</b><span>{s.spectate ? `İzleniyor: ${s.spectate}` : 'Ayakta kimse kalmadı...'}</span></div>}

      {/* yaşamsal göstergeler */}
      <div className="h-vitals">
        {!s.touch && <div className="h-name">{s.charName}</div>}
        <div className={`h-bar mind ${s.sanity < 30 ? 'crit' : s.sanity < 60 ? 'low' : ''}`}><Icon d={X.mind} /><div><i style={{ width: `${s.sanity}%` }} /></div></div>
        {s.hasFl && <div className={`h-bar bat ${s.battery < 20 ? 'low' : ''} ${s.flOn ? 'lit' : ''}`}><Icon d={X.battery} /><div><i style={{ width: `${s.battery}%` }} /></div></div>}
        <div className={`h-bar stam ${s.stamina < 99 ? 'show' : ''}`}><Icon d={X.run} /><div><i style={{ width: `${s.stamina}%` }} /></div></div>
      </div>

      {!s.touch && (
        <div className="h-inv">
          {s.stage < 4 && <span className={s.inv.fuses ? 'has' : ''} title="Sigorta"><Icon d={X.fuse} />{s.inv.fuses}/3</span>}
          {s.stage >= 4 && <span className={s.inv.cutter ? 'has' : ''} title="Zincir makası"><Icon d={X.cutter} />{s.inv.cutter}</span>}
          {s.inv.key > 0 && <span className="has" title="Güvenlik anahtarı"><Icon d={X.key} />{s.inv.key}</span>}
          {s.inv.crowbar > 0 && <span className="has" title="Levye"><Icon d={X.crowbar} />{s.inv.crowbar}</span>}
          {s.stage >= 2 && <span className={s.inv.fuel ? 'has' : ''} title="Benzin"><Icon d={X.fuel} />{s.inv.fuel}{s.stage >= 3 ? ` · ${s.inv.fuelPoured}/2` : ''}</span>}
          {s.inv.gun && <span className="has gun" title="Kurusıkı (G)"><Icon d={ICONS.gun} />{s.inv.ammo}</span>}
          {s.inv.pills > 0 && <span className="has" title="Sakinleştirici (H)"><Icon d={ICONS.pill} />{s.inv.pills}</span>}
          {s.inv.notes.length > 0 && <span title="Notlar (TAB)"><Icon d={X.note} />{s.inv.notes.length}</span>}
        </div>
      )}

      <div className="h-team">
        {s.players.length > 1 && s.players.map((p, i) => (
          <div key={i} className={`h-mate ${p.downed ? 'down' : ''} ${p.dead ? 'dead' : ''} ${p.escaped ? 'esc' : ''}`}>
            <i style={{ background: PLAYER_COLORS[p.color] }} />{p.name}{p.me ? ' (sen)' : ''}<small>{p.dead ? 'ÖLDÜ' : p.escaped ? 'KAÇTI' : p.downed ? 'YERDE' : p.hidden ? 'saklanıyor' : ''}</small>
          </div>
        ))}
      </div>

      {s.subtitle && <div className="subtitle-line">{s.subtitle}</div>}

      {s.journal && (
        <div className="h-journal">
          <div className="h-journal-head"><Icon d={ICONS.book} /><h3>Görev Defteri</h3></div>
          <div className="h-journal-body">
            {s.objectives.map((o, i) => (
              <div key={i} className={`h-obj ${o.done ? 'done' : ''} ${o.head ? 'head' : ''} ${o.tip ? 'tip' : ''}`}>
                {!o.head && <span className="h-chk">{o.tip ? '›' : o.done ? '✓' : ''}</span>}{o.text}
              </div>
            ))}
            {s.inv.notes.length > 0 && (
              <>
                <div className="h-obj head">Bulunan Notlar</div>
                {[...s.inv.notes].sort((a, b) => a - b).map((n) => <button key={n} className="h-note" onClick={() => onReadNote(n)}><Icon d={X.note} />{NOTES[n].title.replace('{NAME}', '...')}</button>)}
              </>
            )}
          </div>
          <div className="h-journal-foot">{s.touch ? 'Defter butonuyla kapat' : 'TAB ile kapat'}</div>
        </div>
      )}

      {s.file && <div className="file paper-overlay"><pre>{s.file}</pre></div>}
      {s.note && (
        <div className="paper-overlay note">
          <div className="note-paper"><h4>{s.note.title}</h4><pre>{s.note.body}</pre><small>{s.touch ? 'Kapatmak için dokun' : '[E] / [ESC] kapat'}</small></div>
        </div>
      )}

      {s.jumpscare && <div className="js-overlay" />}
      {s.jsBlood && <div className="js-blood"><div className="crack" /></div>}
      {s.downed && (
        <div className={`downed ${s.downed.bleed < 10 ? 'crit' : ''}`}>
          <div className="big">YERE DÜŞTÜN</div>
          <div>Sürünerek arkadaşlarına ulaş — seni kaldırabilirler</div>
          <div className="bleed"><i style={{ width: `${(s.downed.bleed / s.downed.max) * 100}%` }} /></div>
          <small>{Math.ceil(s.downed.bleed)} sn içinde kaldırılmazsan öleceksin</small>
        </div>
      )}

      {s.ended && !s.ended.restarting && (
        <div className="center-overlay ending">
          <div className="end-kicker">{s.ended.reason === 'escape' ? 'GECE SONA ERDİ' : 'NÖBET BİTMEDİ'}</div>
          <div className="big">{s.ended.escaped ? (s.ended.all ? (s.players.length > 1 ? 'HEPİNİZ KAÇTINIZ' : 'KAÇTIN') : 'KAÇTIN') : 'GERİDE KALDIN'}</div>
          <p>
            {s.ended.escaped
              ? s.ended.all
                ? (s.ended.route === 'sewer' ? 'Leş kokulu, karanlık kanalizasyon tünelinden sürünerek çıktınız. Arkanızda Çamlıca Sanatoryumu sessizce bekliyor.' : 'Ana kapıdan avluya, avludan karanlık yola koştunuz. Arkanızda Çamlıca Sanatoryumu sessizce bekliyor.')
                : `Sen kurtuldun. ${s.ended.leftNames.join(', ')} içeride kaldı — Nöbetçi'nin göğsünde yeni bir yüz olacak.`
              : `${s.ended.escapedNames.join(', ')} kaçtı. Sen içeride kaldın. Nöbetçi artık senin sesinle konuşuyor.`}
          </p>
          <div className="end-stats">
            <div><small>SÜRE</small><b>{`${Math.floor(s.ended.time / 60)}:${String(Math.floor(s.ended.time % 60)).padStart(2, '0')}`}</b></div>
            <div><small>KURTULANLAR</small><b>{s.ended.escapedNames.join(', ') || '—'}</b></div>
            <div><small>GERİDE KALANLAR</small><b>{s.ended.leftNames.join(', ') || '—'}</b></div>
            <div><small>NOTLAR</small><b>{s.ended.notes}/{NOTES.length}</b></div>
          </div>
          {s.ended.score && (
            <div className="end-points">
              <div className="ep-total">+{s.ended.score.sum} <span>MIMIC PUANI</span></div>
              <div className="ep-parts">{s.ended.score.parts.map(([k, v]) => <span key={k}>{k} +{v}</span>)}{s.ended.score.mul !== 1 && <span>Zorluk ×{s.ended.score.mul}</span>}</div>
            </div>
          )}
          {s.ended.badges.length > 0 && (
            <div className="end-badges"><small>YENİ ROZET</small>{s.ended.badges.map((b) => { const x = badgeOf(b); return x ? <span key={b} title={x.desc}><i>{x.icon}</i>{x.name}</span> : null; })}</div>
          )}
          <Leaderboard />
          <div className="menu-buttons">
            {s.ended.canRestart && onRetry ? <button className="primary" onClick={onRetry}>YENİ GECE</button> : <span className="hint">Oda sahibinin yeni geceyi başlatması bekleniyor...</span>}
            <button onClick={onExit}>ANA MENÜ</button>
          </div>
        </div>
      )}

      {paused && (
        <div className="center-overlay pause" onClick={showSet ? undefined : onResume}>
          {showSet ? (
            <div className="pause-set" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
              <button className="panel-x" onClick={() => setShowSet(false)} aria-label="Kapat">✕</button>
              <h3>AYARLAR</h3>
              <SettingsPanel settings={settings} onChange={onSettings} inGame />
              <div className="menu-buttons"><button onClick={() => setShowSet(false)}>GERİ</button></div>
            </div>
          ) : (
            <>
              <div className="big">DURAKLATILDI</div>
              {code && <div className="hint">Oda kodu: <b>{code}</b></div>}
              <div className="resume-btn">▶ Devam etmek için {s.touch ? 'dokun' : 'tıkla'}</div>
              {!s.touch && <div className="controls-grid mini">{controlsFor(settings).map(([k, v]) => <div key={k}><kbd>{k}</kbd><span>{v}</span></div>)}</div>}
              <div className="menu-buttons">
                <button onClick={(e) => { e.stopPropagation(); setShowSet(true); }}>AYARLAR</button>
                <button onClick={(e) => { e.stopPropagation(); onExit(); }}>ANA MENÜYE DÖN</button>
              </div>
            </>
          )}
        </div>
      )}
      <div className="vignette-fear" style={{ opacity: Math.max(s.fear * 0.5, (100 - s.sanity) / 200) }} />
    </div>
  );
}
