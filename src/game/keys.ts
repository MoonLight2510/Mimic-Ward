// Tuş atamaları: eylem → klavye kodu (KeyboardEvent.code). Ayarlarda değiştirilebilir.
export type Bind =
  | 'forward' | 'back' | 'left' | 'right' | 'run' | 'crouch'
  | 'interact' | 'flash' | 'charge' | 'shoot' | 'pill' | 'breath' | 'journal' | 'talk' | 'chat';

export const BIND_LIST: [Bind, string][] = [
  ['forward', 'İleri'], ['back', 'Geri'], ['left', 'Sol'], ['right', 'Sağ'],
  ['run', 'Koş'], ['crouch', 'Çömel'], ['interact', 'Etkileşim / ara / kaldır'],
  ['flash', 'Fener aç / kapat'], ['charge', 'Feneri şarj et'], ['shoot', 'Kurusıkı ateşle'],
  ['pill', 'Sakinleştirici'], ['breath', 'Dolapta nefes tut'], ['journal', 'Defter & notlar'],
  ['talk', 'Bas-konuş (telsiz)'], ['chat', 'Sohbet'],
];

export const DEFAULT_KEYS: Record<Bind, string> = {
  forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', run: 'ShiftLeft', crouch: 'KeyC',
  interact: 'KeyE', flash: 'KeyF', charge: 'KeyR', shoot: 'KeyG', pill: 'KeyH', breath: 'Space',
  journal: 'Tab', talk: 'KeyV', chat: 'Enter',
};

export const keysOf = (k?: Partial<Record<Bind, string>>): Record<Bind, string> => ({ ...DEFAULT_KEYS, ...(k ?? {}) });

/** ekranda gösterilecek kısa ad */
export function keyLabel(code: string): string {
  if (!code) return '—';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'Num' + code.slice(6);
  const m: Record<string, string> = {
    Space: 'BOŞLUK', ShiftLeft: 'SHIFT', ShiftRight: 'SAĞ SHIFT', ControlLeft: 'CTRL', ControlRight: 'SAĞ CTRL',
    AltLeft: 'ALT', AltRight: 'ALT GR', Tab: 'TAB', Enter: 'ENTER', Backspace: '⌫', CapsLock: 'CAPS',
    ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Mouse2: 'SAĞ TIK', Mouse1: 'ORTA TIK', Mouse3: 'FARE 4', Mouse4: 'FARE 5',
    Backquote: '"', Minus: '*', Equal: '-', BracketLeft: 'Ğ', BracketRight: 'Ü', Semicolon: 'Ş', Quote: 'İ', Comma: 'Ö', Period: 'Ç', Slash: '.', Backslash: ',',
  };
  return m[code] ?? code;
}
