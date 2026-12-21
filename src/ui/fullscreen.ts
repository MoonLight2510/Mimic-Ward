// Tam ekran yardımcıları (Android/PC: Fullscreen API · iPhone: Ana Ekrana Ekle)
export const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
/** iPhone Safari tam ekran API'sini (sadece video dışında) desteklemez */
export const isIPhone = () => /iPhone|iPod/.test(navigator.userAgent);
export const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || window.matchMedia?.('(display-mode: fullscreen)').matches || (navigator as any).standalone === true;
export const fullscreenSupported = () => !!(document.documentElement.requestFullscreen || (document.documentElement as any).webkitRequestFullscreen);
export const isFullscreen = () => !!(document.fullscreenElement || (document as any).webkitFullscreenElement) || isStandalone();

/** Kullanıcı tıklaması içinde çağrılmalı */
export function enterFullscreen() {
  const el = document.documentElement as any;
  try {
    const p = el.requestFullscreen ? el.requestFullscreen({ navigationUI: 'hide' }) : el.webkitRequestFullscreen?.();
    Promise.resolve(p).then(() => (screen.orientation as any)?.lock?.('landscape').catch(() => {})).catch(() => {});
  } catch { /* desteklenmiyor */ }
}
export function exitFullscreen() {
  const d = document as any;
  try { (d.exitFullscreen ?? d.webkitExitFullscreen)?.call(d); } catch { /* */ }
}
export function toggleFullscreen(): 'ok' | 'ios' {
  if (isStandalone()) return 'ok';
  if (isIPhone() || (!fullscreenSupported() && isIOS())) return 'ios';
  if (isFullscreen() && !isStandalone()) exitFullscreen(); else enterFullscreen();
  return 'ok';
}
