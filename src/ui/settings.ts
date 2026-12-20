import type { Settings } from '../game/Game';

const KEY = 'mw-settings-v2';
export const DEFAULT_SETTINGS: Settings = {
  sens: 1, volume: 0.8, mic: false, shadows: true, quality: 1.5, name: '',
  char: 0, brightness: 1, guide: true, tutorial: true, intro: true,
};

export function loadSettings(): Settings {
  try { return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { ...DEFAULT_SETTINGS }; }
}
export function saveSettings(s: Settings) { localStorage.setItem(KEY, JSON.stringify(s)); }

const NAMES = ['Ayşe', 'Mert', 'Selin', 'Kerem', 'Deniz', 'Ece', 'Bora', 'Nil', 'Emre', 'Zeynep'];
export const randomName = () => NAMES[Math.floor(Math.random() * NAMES.length)];
