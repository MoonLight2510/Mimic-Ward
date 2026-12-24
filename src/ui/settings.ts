import type { Settings } from '../game/Game';

const KEY = 'mw-settings-v3';
export const DEFAULT_SETTINGS: Settings = {
  sens: 1, touchSens: 1, invertY: false, vibration: true,
  volume: 0.8, musicVol: 0.55, sfxVol: 1, voiceMode: 'open',
  mic: false, shadows: true, quality: 1.5, brightness: 1, fov: 72, headBob: true,
  name: '', char: 0, guide: true, tutorial: true, intro: true,
};

export function loadSettings(): Settings {
  try {
    const old = JSON.parse(localStorage.getItem('mw-settings-v2') || '{}');
    const cur = JSON.parse(localStorage.getItem(KEY) || 'null');
    return { ...DEFAULT_SETTINGS, ...(cur ?? { ...old, name: '' }) };
  } catch { return { ...DEFAULT_SETTINGS }; }
}
export function saveSettings(s: Settings) { localStorage.setItem(KEY, JSON.stringify(s)); }
