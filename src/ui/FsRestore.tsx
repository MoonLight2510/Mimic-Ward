import { useEffect, useState } from 'react';
import { enterFullscreen, fullscreenSupported, isIPhone, isStandalone } from './fullscreen';
import { isTouchDevice } from '../game/Game';

/**
 * Telefonda tam ekrandan istemeden düşülürse (ör. mikrofon izni penceresi) geri dönmek için
 * tek dokunuşluk bir düğme gösterir. Tarayıcı tam ekranı yalnızca dokunuşla açmaya izin verir.
 */
export function FsRestore() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!isTouchDevice() || !fullscreenSupported() || isIPhone() || isStandalone()) return;
    let was = !!document.fullscreenElement;
    const onChange = () => {
      const now = !!(document.fullscreenElement || (document as any).webkitFullscreenElement);
      if (was && !now) setShow(true);
      if (now) setShow(false);
      was = now;
    };
    // izin penceresi kapanınca sayfa görünür olur; o sırada tam ekran gitmişse göster
    const onVis = () => { if (document.visibilityState === 'visible' && was && !document.fullscreenElement) setShow(true); };
    document.addEventListener('fullscreenchange', onChange);
    document.addEventListener('webkitfullscreenchange', onChange);
    document.addEventListener('visibilitychange', onVis);
    return () => { document.removeEventListener('fullscreenchange', onChange); document.removeEventListener('webkitfullscreenchange', onChange); document.removeEventListener('visibilitychange', onVis); };
  }, []);
  if (!show) return null;
  return (
    <div className="fs-restore" onPointerDown={(e) => e.stopPropagation()}>
      <button onClick={() => { enterFullscreen(); setShow(false); }}>⛶ Tam ekrana dön</button>
    </div>
  );
}
