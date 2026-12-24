import { useEffect, useState } from 'react';
import type { Settings } from '../game/Game';
import { DEFAULT_SETTINGS } from './settings';
import { BIND_LIST, DEFAULT_KEYS, keyLabel, keysOf, type Bind } from '../game/keys';

interface Props { settings: Settings; onChange: (s: Settings) => void; inGame?: boolean }
type Tab = 'audio' | 'controls' | 'keys' | 'video' | 'game';

const TABS: [Tab, string][] = [['audio', 'Ses'], ['controls', 'Kontroller'], ['keys', 'Tuşlar'], ['video', 'Görüntü'], ['game', 'Oyun']];

/** tuş atama satırları: tıkla → bir tuşa ya da fare düğmesine bas */
function KeyBinds({ settings, onChange }: { settings: Settings; onChange: (s: Settings) => void }) {
  const [wait, setWait] = useState<Bind | null>(null);
  const k = keysOf(settings.keys);
  const assign = (b: Bind, code: string) => {
    const next: Record<string, string> = { ...k };
    for (const [o] of BIND_LIST) if (o !== b && next[o] === code) next[o] = k[b];   // çakışan tuş yer değiştirir
    next[b] = code; onChange({ ...settings, keys: next as Record<Bind, string> }); setWait(null);
  };
  useEffect(() => {
    if (!wait) return;
    const kd = (e: KeyboardEvent) => { e.preventDefault(); e.stopPropagation(); if (e.code === 'Escape') { setWait(null); return; } assign(wait, e.code); };
    const md = (e: MouseEvent) => { if (e.button === 0) return; e.preventDefault(); assign(wait, 'Mouse' + e.button); };
    window.addEventListener('keydown', kd, true); window.addEventListener('mousedown', md, true);
    return () => { window.removeEventListener('keydown', kd, true); window.removeEventListener('mousedown', md, true); };
  });
  return (
    <>
      <div className="kb-list">
        {BIND_LIST.map(([b, label]) => (
          <div key={b} className="kb-row">
            <span>{label}</span>
            <button className={`kb-key ${wait === b ? 'wait' : ''} ${k[b] !== DEFAULT_KEYS[b] ? 'changed' : ''}`} onClick={() => setWait(wait === b ? null : b)} onContextMenu={(e) => e.preventDefault()}>
              {wait === b ? 'Bir tuşa bas…' : keyLabel(k[b])}
            </button>
          </div>
        ))}
      </div>
      <div className="kb-foot"><small>Tıkla, sonra yeni tuşa bas (ESC: vazgeç). Aynı tuş başka eylemdeyse yer değiştirir.</small>
        <button onClick={() => onChange({ ...settings, keys: { ...DEFAULT_KEYS } })}>Tuşları sıfırla</button></div>
    </>
  );
}
const PRESETS: [string, number, boolean][] = [['Düşük', 0.75, false], ['Orta', 1, false], ['Yüksek', 1.5, true], ['Ultra', 2, true]];

/** Kısa bir deneme sesi (ses seviyesini duymak için) */
function testTone(vol: number) {
  try {
    const c = new AudioContext(); const o = c.createOscillator(); const g = c.createGain();
    o.type = 'sine'; o.frequency.value = 220; g.gain.setValueAtTime(0.0001, c.currentTime);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * 0.3), c.currentTime + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.35);
    o.connect(g).connect(c.destination); o.start(); o.stop(c.currentTime + 0.4); setTimeout(() => c.close(), 600);
  } catch { /* */ }
}

function Slider({ label, value, min, max, step, fmt, onChange, onRelease }: { label: string; value: number; min: number; max: number; step: number; fmt: (v: number) => string; onChange: (v: number) => void; onRelease?: (v: number) => void }) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <label className="sp-row">
      <span className="sp-label">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} style={{ ['--p' as string]: `${pct}%` }}
        onChange={(e) => onChange(+e.target.value)} onPointerUp={(e) => onRelease?.(+(e.target as HTMLInputElement).value)} />
      <b className="sp-val">{fmt(value)}</b>
    </label>
  );
}
function Toggle({ label, value, onChange, hint }: { label: string; value: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return (
    <label className="sp-row toggle-row">
      <span className="sp-label">{label}{hint && <small>{hint}</small>}</span>
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} /><span className="sw" />
    </label>
  );
}

export function SettingsPanel({ settings, onChange, inGame }: Props) {
  const [tab, setTab] = useState<Tab>('audio');
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => onChange({ ...settings, [k]: v });
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  return (
    <div className="sp">
      <div className="sp-tabs">{TABS.map(([id, l]) => <button key={id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>{l}</button>)}</div>
      <div className="sp-body">
        {tab === 'audio' && (
          <>
            <Slider label="Ana ses" value={settings.volume} min={0} max={1} step={0.05} fmt={pct} onChange={(v) => set('volume', v)} onRelease={testTone} />
            <Slider label="Müzik ve ambiyans" value={settings.musicVol ?? 0.8} min={0} max={1} step={0.05} fmt={pct} onChange={(v) => set('musicVol', v)} />
            <Slider label="Efektler" value={settings.sfxVol ?? 1} min={0} max={1} step={0.05} fmt={pct} onChange={(v) => set('sfxVol', v)} onRelease={(v) => testTone(v * settings.volume)} />
            <Toggle label="Mikrofon / telsiz" hint="Oyunda V (mobilde telsiz butonu) basılı tut" value={settings.mic} onChange={async (on) => {
              if (on) { try { const st = await navigator.mediaDevices.getUserMedia({ audio: true }); st.getTracks().forEach((t) => t.stop()); } catch { alert('Mikrofon izni reddedildi.'); return; } }
              set('mic', on);
            }} />
            <div className="sp-row">
              <span className="sp-label">Konuşma modu<small>{(settings.voiceMode ?? 'open') === 'open' ? 'Konuştuğunda otomatik iletilir' : 'Telsiz tuşuna basılı tutarken iletilir'}</small></span>
              <div className="sp-seg">
                <button className={(settings.voiceMode ?? 'open') === 'open' ? 'on' : ''} onClick={() => set('voiceMode', 'open')}>Otomatik</button>
                <button className={settings.voiceMode === 'ptt' ? 'on' : ''} onClick={() => set('voiceMode', 'ptt')}>Bas-konuş</button>
              </div>
            </div>
          </>
        )}
        {tab === 'controls' && (
          <>
            <Slider label="Fare hassasiyeti" value={settings.sens} min={0.1} max={3} step={0.05} fmt={(v) => v.toFixed(2)} onChange={(v) => set('sens', v)} />
            <Slider label="Dokunmatik hassasiyet" value={settings.touchSens ?? 1} min={0.2} max={3} step={0.05} fmt={(v) => v.toFixed(2)} onChange={(v) => set('touchSens', v)} />
            <Toggle label="Dikey bakışı ters çevir" value={!!settings.invertY} onChange={(v) => set('invertY', v)} />
            <Toggle label="Titreşim" hint="Mobil cihazlarda" value={settings.vibration !== false} onChange={(v) => set('vibration', v)} />
          </>
        )}
        {tab === 'keys' && <KeyBinds settings={settings} onChange={onChange} />}
        {tab === 'video' && (
          <>
            <div className="sp-row">
              <span className="sp-label">Grafik kalitesi{inGame && <small>Yeniden başlatınca uygulanır</small>}</span>
              <div className="sp-seg">{PRESETS.map(([l, q, sh]) => <button key={l} className={settings.quality === q ? 'on' : ''} onClick={() => onChange({ ...settings, quality: q, shadows: sh })}>{l}</button>)}</div>
            </div>
            <Slider label="Parlaklık" value={settings.brightness} min={0.6} max={1.8} step={0.05} fmt={pct} onChange={(v) => set('brightness', v)} />
            <Slider label="Görüş alanı (FOV)" value={settings.fov ?? 72} min={60} max={95} step={1} fmt={(v) => `${v}°`} onChange={(v) => set('fov', v)} />
            <Toggle label="Kafa sallanması" value={settings.headBob !== false} onChange={(v) => set('headBob', v)} />
            <Toggle label="Fener gölgeleri" hint={inGame ? 'Yeniden başlatınca uygulanır' : 'PC'} value={settings.shadows} onChange={(v) => set('shadows', v)} />
          </>
        )}
        {tab === 'game' && (
          <>
            <Toggle label="Sabit hedef işaretçisi" hint="Fener masası, sigorta kutusu, jeneratör, ana kapı" value={settings.guide} onChange={(v) => set('guide', v)} />
            <Toggle label="Eğitim ipuçları" value={settings.tutorial} onChange={(v) => set('tutorial', v)} />
            <Toggle label="Başlangıç sinematiği" value={settings.intro} onChange={(v) => set('intro', v)} />
          </>
        )}
      </div>
      <button className="sp-reset" onClick={() => onChange({ ...DEFAULT_SETTINGS, name: settings.name, char: settings.char })}>Varsayılana sıfırla</button>
    </div>
  );
}
