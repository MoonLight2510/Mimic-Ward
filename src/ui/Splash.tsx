import { enterFullscreen } from './fullscreen';
import { isTouchDevice } from '../game/Game';

/** İlk açılış: dokun → tam ekran + fragman (ses izni de bu dokunuşla açılır) */
export function Splash({ onStart, onSkip }: { onStart: () => void; onSkip: () => void }) {
  const go = () => { if (isTouchDevice()) enterFullscreen(); onStart(); };
  return (
    <div className="splash" onClick={go}>
      <div className="splash-grain" />
      <div className="splash-inner">
        <div className="splash-logo">MIMIC<span>WARD</span></div>
        <div className="splash-sub">ÇAMLICA SANATORYUMU · 13 MART 1998</div>
        <div className="splash-tap">{isTouchDevice() ? 'Başlamak için dokun' : 'Başlamak için tıkla'}</div>
        <div className="splash-note">🎧 Kulaklıkla oyna · Sesi aç</div>
      </div>
      <button className="splash-skip" onClick={(e) => { e.stopPropagation(); onSkip(); }}>Fragmanı atla ›</button>
    </div>
  );
}
