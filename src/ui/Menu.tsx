import { useEffect, useRef, useState } from 'react';
import type { Settings } from '../game/Game';
import { CHARACTERS } from '../game/characters';
import { MenuScene } from '../engine/menuScene';
import { CharacterSelect } from './CharacterSelect';
import { enterFullscreen, isFullscreen, toggleFullscreen } from './fullscreen';
import { IosTip } from './IosTip';
import { ICONS, Icon } from './TouchControls';
import { isTouchDevice } from '../game/Game';

export const CONTROLS: [string, string][] = [
  ['W A S D', 'Hareket'], ['SHIFT', 'Koş (gürültülü)'], ['C', 'Çömel / sessiz'], ['FARE', 'Etrafa bak'],
  ['E (basılı)', 'Ara · etkileşim · kaldır'], ['E', 'Dolaba gir / çık'], ['BOŞLUK (basılı)', 'Dolapta nefes tut'],
  ['F', 'Fener'], ['R (basılı)', 'Feneri şarj et'], ['G / SAĞ TIK', 'Kurusıkı ateşle'], ['H', 'Sakinleştirici'],
  ['TAB', 'Defter & notlar'], ['V (basılı)', 'Telsiz'], ['ESC', 'Duraklat'],
];

const HOWTO = [
  { n: 'I', t: 'Uyanış', d: 'Karanlık koğuşta uyanırsın. Komodinlerin çekmecelerini arayıp fenerini bul. Kapının yanındaki acil şalteri indir.' },
  { n: 'II', t: 'Sigortalar', d: 'Asansörün 3 sigortası odalara saklanmış — her oyunda farklı yerde. Çekmece, sandık ve dolapları ara. Odalarda süre işler: dolarsa O gelir.' },
  { n: 'III', t: 'Benzin & Kaçış', d: 'Sigortaları kutuya tak, kazan dairesine gir. İki bidon benzin bul, jeneratöre dök ve çalıştır. Asansörü çağır, gelene kadar hayatta kal.' },
];

type Panel = '' | 'play' | 'char' | 'how' | 'settings';

interface Props {
  settings: Settings; setSettings: (s: Settings) => void; busy: boolean; error: string;
  onCreate: () => void; onJoin: (code: string) => void; onSolo: (bot: boolean) => void; onTrailer: () => void;
}

export function Menu({ settings, setSettings, busy, error, onCreate, onJoin, onSolo, onTrailer }: Props) {
  const [panel, setPanel] = useState<Panel>('');
  const [code, setCode] = useState('');
  const [iosTip, setIosTip] = useState(false);
  const [, force] = useState(0);
  useEffect(() => { const f = () => force((n) => n + 1); document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f); }, []);
  /** Mobilde oyuna geçerken tam ekran (kullanıcı tıklaması içinde) */
  const go = (fn: () => void) => () => { if (isTouchDevice()) enterFullscreen(); fn(); };
  const bg = useRef<HTMLDivElement>(null);
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setSettings({ ...settings, [k]: v });
  const ch = CHARACTERS[settings.char];

  useEffect(() => {
    let scene: MenuScene | null = null;
    try { scene = new MenuScene(bg.current!); } catch (e) { console.warn('Menü sahnesi açılamadı', e); }
    return () => scene?.dispose();
  }, []);
  useEffect(() => { if (error) setPanel('play'); }, [error]);

  const NavBtn = ({ id, label, sub }: { id: Panel; label: string; sub: string }) => (
    <button className={`nav-item ${panel === id ? 'active' : ''}`} onClick={() => setPanel(panel === id ? '' : id)}>
      <span className="nav-label">{label}</span><span className="nav-sub">{sub}</span>
    </button>
  );

  return (
    <div className="m-root menu-root">
      <button className="fs-btn" title="Tam ekran" onClick={() => { if (toggleFullscreen() === 'ios') setIosTip(true); }}><Icon d={ICONS.full} /><span>{isFullscreen() ? 'Çık' : 'Tam ekran'}</span></button>
      {iosTip && <IosTip onClose={() => setIosTip(false)} />}
      <div className="m-bg" ref={bg} />
      <div className="m-shade" />
      <div className="m-left">
        <div className="logo">
          <div className="logo-top">MIMIC</div>
          <div className="logo-bottom"><span className="logo-line" />WARD</div>
          <div className="tagline">Çamlıca Sanatoryumu · 1998 · 1–4 oyuncu co-op korku · PC & mobil</div>
        </div>
        <nav className="nav">
          <NavBtn id="play" label="OYNA" sub="Oda kur, katıl ya da yalnız gir" />
          <NavBtn id="char" label="KARAKTER" sub={`${ch.name} · ${ch.role}`} />
          <button className="nav-item" onClick={onTrailer}><span className="nav-label">FRAGMAN</span><span className="nav-sub">Oyunun fragmanını izle</span></button>
          <NavBtn id="how" label="NASIL OYNANIR" sub="Görevler ve kontroller" />
          <NavBtn id="settings" label="AYARLAR" sub="Görüntü, ses, rehber" />
        </nav>
        <div className="player-chip" onClick={() => setPanel('char')}>
          <span className="char-swatch" style={{ background: `linear-gradient(135deg, ${ch.cloth}, ${ch.accent})` }} />
          <div><b>{settings.name || 'İsimsiz'}</b><small>{ch.name}</small></div>
        </div>
        <div className="m-foot">v0.4 · kulaklık önerilir</div>
      </div>

      {panel && (
        <div className={`m-panel ${panel === 'char' ? 'wide' : ''}`}>
          <button className="close" onClick={() => setPanel('')}>✕</button>
          {panel === 'play' && (
            <div className="play">
              <h3>OYNA</h3>
              <label className="field"><span>Oyuncu adı</span><input value={settings.name} maxLength={18} onChange={(e) => set('name', e.target.value)} /></label>
              <div className="play-grid">
                <button className="big-btn primary" disabled={busy || !settings.name.trim()} onClick={go(onCreate)}>
                  <b>ODA OLUŞTUR</b><small>Arkadaşlarına kod gönder</small>
                </button>
                <div className="join-box">
                  <input className="code-input" placeholder="KOD" value={code} maxLength={5}
                    onChange={(e) => setCode(e.target.value.toUpperCase())} onKeyDown={(e) => e.key === 'Enter' && code.length === 5 && onJoin(code)} />
                  <button className="big-btn" disabled={busy || code.length !== 5 || !settings.name.trim()} onClick={go(() => onJoin(code))}><b>KATIL</b></button>
                </div>
                <button className="big-btn" onClick={go(() => onSolo(true))}><b>BOT İLE OYNA</b><small>Bot seni takip eder ve kurtarır</small></button>
                <button className="big-btn" onClick={go(() => onSolo(false))}><b>YALNIZ OYNA</b><small>Sadece sen ve o</small></button>
              </div>
              {busy && <div className="hint blink">Sinyal aranıyor...</div>}
              {error && <div className="error">{error}</div>}
            </div>
          )}
          {panel === 'char' && (
            <>
              <h3>KARAKTER SEÇ</h3>
              <CharacterSelect value={settings.char} onChange={(id) => set('char', id)} />
            </>
          )}
          {panel === 'how' && (
            <div className="how">
              <h3>NASIL OYNANIR</h3>
              <div className="how-steps">
                {HOWTO.map((h) => <div key={h.n} className="how-step"><span className="how-n">{h.n}</span><div><b>{h.t}</b><p>{h.d}</p></div></div>)}
              </div>
              <div className="how-tips">
                <div>🚪 <b>Metal dolaplara</b> saklan. O yaklaşınca nefesini tut — nefesin biterse seni duyar.</div>
                <div>🔫 <b>Kurusıkı</b> Nöbetçi'yi 18 saniye bayıltır. Iskalarsan sesi onu sana getirir.</div>
                <div>◐ <b>Akıl sağlığın</b> karanlıkta ve onu gördükçe azalır. Azaldıkça... gördüklerine güvenme. Sakinleştirici iyi gelir.</div>
                <div>📻 <b>Arkadaşının sesi</b> koridorun sonundan geliyorsa... o olmayabilir.</div>
                <div>🫁 Yakalanırsan arkadaşın seni kaldırabilir. Herkes düşerse ortak <b>nefes</b> hakkı azalır.</div>
              </div>
              <div className="controls-grid">{CONTROLS.map(([k, v]) => <div key={k}><kbd>{k}</kbd><span>{v}</span></div>)}</div>
            </div>
          )}
          {panel === 'settings' && (
            <div className="settings">
              <h3>AYARLAR</h3>
              <label>Parlaklık <input type="range" min={0.6} max={1.8} step={0.05} value={settings.brightness} onChange={(e) => set('brightness', +e.target.value)} /><b>{Math.round(settings.brightness * 100)}%</b></label>
              <label>Fare hassasiyeti <input type="range" min={0.2} max={3} step={0.05} value={settings.sens} onChange={(e) => set('sens', +e.target.value)} /><b>{settings.sens.toFixed(2)}</b></label>
              <label>Ses <input type="range" min={0} max={1} step={0.05} value={settings.volume} onChange={(e) => set('volume', +e.target.value)} /><b>{Math.round(settings.volume * 100)}%</b></label>
              <label>Grafik kalitesi <input type="range" min={0.5} max={2} step={0.25} value={settings.quality} onChange={(e) => set('quality', +e.target.value)} /><b>{settings.quality}x</b></label>
              <div className="toggles">
                {([['guide', 'Sabit hedef işaretçisi (sigorta kutusu, jeneratör, asansör)'], ['tutorial', 'Eğitim ipuçları'], ['intro', 'Başlangıç sinematiği'], ['shadows', 'Fener gölgeleri']] as const).map(([k, l]) => (
                  <label key={k} className="toggle"><input type="checkbox" checked={settings[k]} onChange={(e) => set(k, e.target.checked)} /><span className="sw" />{l}</label>
                ))}
                <label className="toggle"><input type="checkbox" checked={settings.mic} onChange={async (e) => {
                  const on = e.target.checked;
                  if (on) { try { const s = await navigator.mediaDevices.getUserMedia({ audio: true }); s.getTracks().forEach((t) => t.stop()); } catch { alert('Mikrofon izni reddedildi.'); return; } }
                  set('mic', on);
                }} /><span className="sw" />Mikrofon / telsiz (V basılı)</label>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
