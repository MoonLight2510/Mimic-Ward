import { useEffect, useRef, useState } from 'react';
import type { Settings } from '../game/Game';
import { CHARACTERS } from '../game/characters';
import { MenuScene } from '../engine/menuScene';
import { CharacterSelect } from './CharacterSelect';
import { SettingsPanel } from './SettingsPanel';
import { Cosmetics } from './Cosmetics';
import { CrateScreen } from './Crate';
import { loadProfile } from '../game/profile';
import { enterFullscreen, isFullscreen, isIPhone, isStandalone, toggleFullscreen } from './fullscreen';
import { IosTip } from './IosTip';
import { AccountPanel, useAccount } from './Account';
import { setAccName } from '../net/account';
import { ICONS, Icon } from './TouchControls';
import { isTouchDevice } from '../game/Game';
import { MONSTER_KINDS } from '../game/types';

import { keyLabel, keysOf } from '../game/keys';
import type { Settings as S2 } from '../game/Game';
/** atanmış tuşlarla kontrol listesi */
export function controlsFor(st?: S2): [string, string][] {
  const k = keysOf(st?.keys); const L = keyLabel;
  return [
    [`${L(k.forward)} ${L(k.left)} ${L(k.back)} ${L(k.right)}`, 'Hareket'], [L(k.run), 'Koş (gürültülü)'], [L(k.crouch), 'Çömel / sessiz'], ['FARE', 'Etrafa bak'],
    [L(k.interact), 'Aç · al · etkileşim (kaldırmak için basılı)'], [`${L(k.breath)} (basılı)`, 'Dolapta nefes tut'],
    [L(k.flash), 'Fener'], [`${L(k.charge)} (basılı)`, 'Feneri şarj et'], [k.shoot === 'KeyG' ? 'G / SAĞ TIK' : L(k.shoot), 'Kurusıkı ateşle'], [L(k.pill), 'Sakinleştirici'],
    [L(k.journal), 'Defter & notlar'], [`${L(k.talk)} (basılı)`, 'Telsiz'], [L(k.chat), 'Sohbet'], ['ESC', 'Duraklat'],
  ];
}
export const CONTROLS: [string, string][] = [
  ['W A S D', 'Hareket'], ['SHIFT', 'Koş (gürültülü)'], ['C', 'Çömel / sessiz'], ['FARE', 'Etrafa bak'],
  ['E (basılı)', 'Ara · etkileşim · kaldır'], ['E', 'Dolaba gir / çık'], ['BOŞLUK (basılı)', 'Dolapta nefes tut'],
  ['F', 'Fener'], ['R (basılı)', 'Feneri şarj et'], ['G / SAĞ TIK', 'Kurusıkı ateşle'], ['H', 'Sakinleştirici'],
  ['TAB', 'Defter & notlar'], ['V (basılı)', 'Telsiz'], ['ESC', 'Duraklat'],
];

const HOWTO = [
  { n: 'I', t: 'Uyanış', d: 'Karanlık koğuşta uyanırsın. Ortadaki masadan el fenerini al (herkese bir tane). Kapının yanındaki acil şalteri indir.' },
  { n: 'II', t: 'Sigortalar', d: 'Sigorta kutusunun 3 sigortası batı kanadındaki odalara saklanmış — her oyunda farklı yerde. Çekmece, sandık ve dolapları ara. Odalarda süre işler: dolarsa O gelir. Duvardaki havalandırmalardan sürünerek başka odaya geçebilirsin.' },
  { n: 'III', t: 'Jeneratör', d: 'Sigortaları kutuya tak, kazan dairesine gir. İki bidon benzin bul, jeneratöre dök ve çalıştır. Doğu kanadının kapıları açılır.' },
  { n: 'IV', t: 'Kaçış', d: 'Doğu kanadında zincir makasını bul, giriş holündeki ana kapının zincirini kes. Kapı motoru açılana kadar dayan ve avluya koş.' },
  { n: '!', t: 'Ölüm', d: 'Yakalanınca yere düşer, sürünürsün. 30 saniye içinde bir arkadaşın seni kaldırmazsa ölürsün. Ayakta kimse kalmazsa Nöbetçi hepinizi bitirir ve gece baştan başlar. Kaçmak için herkesin hayatta olması gerekmez.' },
];

type Panel = '' | 'play' | 'char' | 'cosmetic' | 'how' | 'settings' | 'account' | 'crate';

interface Props {
  settings: Settings; setSettings: (s: Settings) => void; busy: boolean; error: string;
  onCreate: () => void; onJoin: (code: string) => void; onSolo: (bot: boolean) => void;
  joinCode?: string;
}

export function Menu({ settings, setSettings, busy, error, onCreate, onJoin, onSolo, joinCode }: Props) {
  const [panel, setPanel] = useState<Panel>('');
  const [code, setCode] = useState(joinCode ?? '');
  useEffect(() => { if (joinCode) { setCode(joinCode); setPanel('play'); } }, [joinCode]);
  // iPhone'da ilk açılışta tam ekran yolunu bir kez göster
  const [iosTip, setIosTip] = useState(() => isIPhone() && !isStandalone() && !localStorage.getItem('mw-ios-tip'));
  useEffect(() => { if (iosTip) localStorage.setItem('mw-ios-tip', '1'); }, [iosTip]);
  const [, force] = useState(0);
  useEffect(() => { const f = () => force((n) => n + 1); document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f); }, []);
  /** Mobilde oyuna geçerken tam ekran (kullanıcı tıklaması içinde) */
  const go = (fn: () => void) => () => { if (isTouchDevice()) enterFullscreen(); fn(); };
  const bg = useRef<HTMLDivElement>(null);
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setSettings({ ...settings, [k]: v });
  const ch = CHARACTERS[settings.char];
  const acc = useAccount();
  // ilk açılışta hesap yoksa bir kez hesap ekranını göster
  useEffect(() => { const t = setTimeout(() => { if (!localStorage.getItem('mw-acc') && !localStorage.getItem('mw-acc-skip') && !joinCode) setPanel((p) => p || 'account'); }, 900); return () => clearTimeout(t); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [points, setPoints] = useState(() => loadProfile().points);
  const [crates, setCrates] = useState(() => loadProfile().crates ?? 0);
  useEffect(() => { const f = () => { setPoints(loadProfile().points); setCrates(loadProfile().crates ?? 0); }; window.addEventListener('mw-profile', f); return () => window.removeEventListener('mw-profile', f); }, []);

  const sceneRef = useRef<MenuScene | null>(null);
  useEffect(() => {
    let scene: MenuScene | null = null;
    try { scene = new MenuScene(bg.current!); } catch (e) { console.warn('Menü sahnesi açılamadı', e); }
    sceneRef.current = scene;
    return () => { scene?.dispose(); sceneRef.current = null; };
  }, []);
  // kozmetik/kasa ekranı tam ekran: arkadaki 3D sahneyi durdur (ekran kartı boşa çalışmasın)
  useEffect(() => { if (sceneRef.current) sceneRef.current.paused = panel === 'cosmetic' || panel === 'crate'; }, [panel]);
  useEffect(() => { if (error) setPanel('play'); }, [error]);

  const NavBtn = ({ id, label, sub }: { id: Panel; label: string; sub: string }) => (
    <button className={`nav-item ${panel === id ? 'active' : ''}`} onClick={() => setPanel(panel === id ? '' : id)}>
      <span className="nav-label">{label}</span><span className="nav-sub">{sub}</span>
    </button>
  );

  return (
    <div className="m-root menu-root">
      <button className="fs-btn" title="Tam ekran" onClick={() => { if (toggleFullscreen() === 'ios') setIosTip(true); }}><Icon d={ICONS.full} /><span>{isFullscreen() ? 'Çık' : 'Tam ekran'}</span></button>
      {!panel && <button className={`acc-btn ${acc ? 'on' : ''}`} onClick={() => setPanel('account')}>{acc ? <><i>{(acc.name || acc.email || '?')[0].toUpperCase()}</i><span>{acc.name || 'Hesabım'}</span></> : <><i>👤</i><span>Giriş yap / Kayıt ol</span></>}</button>}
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
          <NavBtn id="cosmetic" label="KOZMETİK" sub={`${points} Mimic puanı · kıyafetler`} />
          <NavBtn id="crate" label={crates > 0 ? `KASA (${crates})` : 'KASA'} sub={crates > 0 ? 'Açılmayı bekleyen kasan var!' : 'Her seviye atlayışta 1 kasa'} />
          <NavBtn id="how" label="NASIL OYNANIR" sub="Görevler ve kontroller" />
          <NavBtn id="settings" label="AYARLAR" sub="Görüntü, ses, rehber" />
        </nav>
        <div className="player-chip" onClick={() => setPanel(acc ? 'char' : 'account')}>
          <span className="char-swatch" style={{ background: `linear-gradient(135deg, ${ch.cloth}, ${ch.accent})` }} />
          <div><b>{settings.name || 'Adını gir'}</b><small>{ch.name} · {acc ? '☁ hesaba bağlı' : 'misafir'}</small></div>
        </div>
        <div className="m-foot">v0.4 · kulaklık önerilir</div>
      </div>

      {panel === 'cosmetic' && <Cosmetics char={settings.char} onChar={(id) => set('char', id)} onClose={() => setPanel('')} name={settings.name} onNav={(p) => setPanel(p)} />}
      {panel === 'crate' && <CrateScreen char={settings.char} onClose={() => setPanel('')} />}
      {panel && panel !== 'cosmetic' && panel !== 'crate' && (
        <div className={`m-panel ${panel === 'char' ? 'wide' : ''}`}>
          <button className="close" onClick={() => setPanel('')}>✕</button>
          {panel === 'play' && (
            <div className="play">
              <h3>OYNA</h3>
              <label className={`field name-field2 ${settings.name.trim() ? '' : 'need'}`}><span>Adın</span><input value={settings.name} maxLength={18} placeholder="Oyunda görünecek adını yaz" autoFocus={!settings.name} onChange={(e) => set('name', e.target.value)} onBlur={() => settings.name.trim() && void setAccName(settings.name.trim())} />{!settings.name.trim() && <small>Oynamak için önce adını yazmalısın</small>}</label>
              {error && <div className="error">{error}</div>}
              <div className="play-grid">
                <button className="big-btn primary" disabled={busy || !settings.name.trim()} onClick={go(onCreate)}>
                  <b>ODA OLUŞTUR</b><small>Arkadaşlarına kod gönder</small>
                </button>
                <div className="join-box">
                  <input className="code-input" placeholder="KOD" value={code} maxLength={5}
                    onChange={(e) => setCode(e.target.value.toUpperCase())} onKeyDown={(e) => e.key === 'Enter' && code.length === 5 && onJoin(code)} />
                  <button className="big-btn" disabled={busy || code.length !== 5 || !settings.name.trim()} onClick={go(() => onJoin(code))}><b>KATIL</b></button>
                </div>
                <button className="big-btn" disabled={!settings.name.trim()} onClick={go(() => onSolo(true))}><b>BOT İLE OYNA</b><small>Bot seni takip eder ve kurtarır</small></button>
                <button className="big-btn" disabled={!settings.name.trim()} onClick={go(() => onSolo(false))}><b>YALNIZ OYNA</b><small>Sadece sen ve o</small></button>
              </div>
              <div className="mk-pick">
                <span>Canavar (tek kişilik / bot · odada sen seçersin)</span>
                <div>{MONSTER_KINDS.map(([k, name, ic]) => <button key={k} className={(settings.monster ?? 'normal') === k ? 'on' : ''} onClick={() => set('monster', k)}><i>{ic}</i>{name}</button>)}</div>
                <small>{MONSTER_KINDS.find((m) => m[0] === (settings.monster ?? 'normal'))![3]}</small>
              </div>
              {busy && <div className="hint blink">Sinyal aranıyor...</div>}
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
              <div className="controls-grid">{controlsFor(settings).map(([k, v]) => <div key={k}><kbd>{k}</kbd><span>{v}</span></div>)}</div>
            </div>
          )}
          {panel === 'account' && <AccountPanel onGuest={() => { localStorage.setItem('mw-acc-skip', '1'); setPanel(''); }} onDone={() => localStorage.setItem('mw-acc-skip', '1')} />}
          {panel === 'settings' && (
            <div className="settings">
              <h3>AYARLAR</h3>
              <SettingsPanel settings={settings} onChange={setSettings} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
