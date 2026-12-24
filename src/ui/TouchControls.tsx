import { memo, useEffect, useRef, useState, type CSSProperties, type ReactElement } from 'react';
import type { Action, Game, HudState } from '../game/Game';
import { toggleFullscreen } from './fullscreen';

interface Props { game: Game | null; s: HudState; onPause: () => void; onIosTip: () => void }

// ---- çizgi ikonlar ----
export const ICONS = {
  hand: <path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V12m0-7a1.5 1.5 0 0 1 3 0v7m0-6a1.5 1.5 0 0 1 3 0v7.5A6.5 6.5 0 0 1 10.5 22H10a6 6 0 0 1-5.2-3l-2.3-4a1.5 1.5 0 0 1 2.6-1.5L7 15" />,
  torch: <><path d="M8 3h8l-1.5 6h-5z" /><path d="M9.5 9h5v11a1 1 0 0 1-1 1h-3a1 1 0 0 1-1-1z" /><path d="M12 13v2" /></>,
  crouch: <><path d="M6 9l6 6 6-6" /><path d="M6 15l6 6 6-6" opacity=".45" /></>,
  bolt: <path d="M13 2L4 14h7l-1 8 9-12h-7z" />,
  gun: <><circle cx="12" cy="12" r="7" /><path d="M12 2v4M12 18v4M2 12h4M18 12h4" /><circle cx="12" cy="12" r="1.5" /></>,
  pill: <><rect x="3" y="8" width="18" height="8" rx="4" transform="rotate(-35 12 12)" /><path d="M9.5 8.4l5 7.2" /></>,
  book: <><path d="M4 4h6a3 3 0 0 1 3 3v13a2 2 0 0 0-2-2H4z" /><path d="M20 4h-6a3 3 0 0 0-3 3" opacity=".5" /><path d="M20 4v14h-7" opacity=".5" /></>,
  lungs: <><path d="M12 3v8" /><path d="M12 11c-2 0-3-2-5-2-2 0-3 3-3 7 0 3 1 5 3 5 3 0 5-2 5-5z" /><path d="M12 11c2 0 3-2 5-2 2 0 3 3 3 7 0 3-1 5-3 5-3 0-5-2-5-5z" /></>,
  pause: <path d="M9 5v14M15 5v14" />,
  full: <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />,
  radio: <><rect x="4" y="8" width="16" height="12" rx="2" /><path d="M8 8l8-5" /><circle cx="9" cy="14" r="2" /></>,
};
export const Icon = ({ d }: { d: ReactElement }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{d}</svg>;

const R = 54; // joystick yarıçapı

interface TBProps { game: Game | null; a: Action; icon: ReactElement; label: string; cls?: string; hold?: boolean; on?: boolean; style?: CSSProperties }
/** Modül düzeyinde: React her güncellemede DOM düğümünü yeniden yaratmaz, dokunuşlar kaybolmaz */
const TB = memo(function TB({ game, a, icon, label, cls = '', hold = false, on = false, style }: TBProps) {
  const held = useRef(false);
  const down = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault(); e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    e.currentTarget.classList.add('press');
    held.current = true;
    game?.press(a);
    if (!hold) { held.current = false; setTimeout(() => game?.release(a), 60); }
  };
  const up = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation(); e.currentTarget.classList.remove('press');
    if (hold && held.current) { held.current = false; game?.release(a); }
  };
  return (
    <button className={`tb ${cls} ${on ? 'on' : ''}`} style={style} onPointerDown={down} onPointerUp={up} onPointerCancel={up} onContextMenu={(e) => e.preventDefault()}>
      <Icon d={icon} />{label && <span>{label}</span>}
    </button>
  );
});

export function TouchControls({ game, s, onPause, onIosTip }: Props) {
  const stick = useRef<{ id: number; x: number; y: number } | null>(null);
  const look = useRef<{ id: number; x: number; y: number } | null>(null);
  const [knob, setKnob] = useState<{ bx: number; by: number; dx: number; dy: number; run: boolean } | null>(null);

  useEffect(() => {
    const el = document.getElementById('touch-layer')!;
    const down = (e: PointerEvent) => {
      if ((e.target as HTMLElement).closest('.tb')) return;
      if (e.clientX < window.innerWidth * 0.45 && !stick.current) {
        stick.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
        setKnob({ bx: e.clientX, by: e.clientY, dx: 0, dy: 0, run: false });
      } else if (!look.current) look.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    };
    const move = (e: PointerEvent) => {
      if (stick.current?.id === e.pointerId) {
        let dx = e.clientX - stick.current.x, dy = e.clientY - stick.current.y;
        const d = Math.hypot(dx, dy);
        const run = d > R * 1.3 && dy < 0;
        if (d > R) { dx = dx / d * R; dy = dy / d * R; }
        game?.setMove(dx / R, dy / R, run);
        setKnob({ bx: stick.current.x, by: stick.current.y, dx, dy, run });
      } else if (look.current?.id === e.pointerId) {
        const lx = e.clientX - look.current.x, ly = e.clientY - look.current.y;
        const acc = 1.35 + Math.min(1.1, Math.hypot(lx, ly) * 0.045); // yavaş hareket = hassas, hızlı = geniş dönüş
        game?.look(lx * acc, ly * acc * 0.85);
        look.current.x = e.clientX; look.current.y = e.clientY;
      }
    };
    const up = (e: PointerEvent) => {
      if (stick.current?.id === e.pointerId) { stick.current = null; setKnob(null); game?.setMove(0, 0, false); }
      if (look.current?.id === e.pointerId) look.current = null;
    };
    el.addEventListener('pointerdown', down); window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
    return () => { el.removeEventListener('pointerdown', down); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); };
  }, [game]);

  // ana butonun (sağ alt) etrafında yay konumu
  const pos = (deg: number, r: number): CSSProperties => {
    const a = deg * Math.PI / 180;
    return { right: `calc(var(--sr) + ${Math.round(46 - Math.cos(a) * r - 29)}px)`, bottom: `calc(var(--sb) + ${Math.round(46 + Math.sin(a) * r - 29)}px)` };
  };
  const secondary = [
    { a: 'flash' as Action, icon: ICONS.torch, label: 'FENER', on: s.flOn, show: !s.hidden },
    { a: 'crouch' as Action, icon: ICONS.crouch, label: 'ÇÖMEL', show: !s.hidden },
    { a: 'charge' as Action, icon: ICONS.bolt, label: 'ŞARJ', hold: true, on: s.charging, show: s.hasFl && !s.hidden },
    { a: 'shoot' as Action, icon: ICONS.gun, label: `ATEŞ ${s.inv.ammo}`, cls: 'danger', show: s.inv.gun && !s.hidden },
    { a: 'pill' as Action, icon: ICONS.pill, label: `HAP ${s.inv.pills}`, show: s.inv.pills > 0 },
  ].filter((b) => b.show);
  const angles = [180, 135, 90, 157, 112];
  const radii = [100, 100, 100, 172, 172];

  return (
    <div id="touch-layer" className={`touch-layer ${s.journal ? 'passthru' : ''}`}>
      <div className={`joy ${knob ? 'active' : ''} ${knob?.run ? 'run' : ''}`} style={knob ? { left: knob.bx, top: knob.by } : undefined}>
        <div className="joy-ring" />
        <div className="joy-knob" style={{ transform: `translate(${knob?.dx ?? 0}px, ${knob?.dy ?? 0}px)` }} />
        {knob?.run && <div className="joy-run">KOŞ</div>}
        {!knob && <div className="joy-hint">HAREKET</div>}
      </div>

      <div className="tb-top">
        <button className="tb mini" onPointerDown={(e) => { e.stopPropagation(); if (toggleFullscreen() === 'ios') onIosTip(); }}><Icon d={ICONS.full} /></button>
        <button className="tb mini" onPointerDown={(e) => { e.stopPropagation(); game?.press('journal'); setTimeout(() => game?.release('journal'), 60); }}><Icon d={ICONS.book} /></button>
        {s.voice && s.voiceMode === 'ptt' && <TB game={game} a="talk" icon={ICONS.radio} label="" cls="mini" hold />}
        <button className="tb mini" onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); onPause(); }}><Icon d={ICONS.pause} /></button>
      </div>

      {!s.journal && (
        <div className="tb-cluster">
          {s.hidden
            ? <TB game={game} a="breath" icon={ICONS.lungs} label={s.hidden.holding ? 'TUTUYOR' : 'NEFES TUT'} cls={`primary breath ${s.hidden.danger > 0.3 ? 'alert' : ''}`} hold on={s.hidden.holding} />
            : <TB game={game} a="interact" icon={ICONS.hand} label={s.progress > 0 ? `${Math.round(s.progress * 100)}%` : (s.action ?? 'ETKİLEŞ')} cls={`primary ${s.prompt ? 'ready' : ''}`} hold />}
          {s.hidden && <TB game={game} a="interact" icon={ICONS.hand} label="ÇIK" style={pos(180, 100)} />}
          {secondary.map((b, i) => <TB game={game} key={b.a} a={b.a} icon={b.icon} label={b.label} hold={b.hold} on={b.on} cls={b.cls} style={pos(angles[i], radii[i])} />)}
          {s.progress > 0 && <svg className="prog-ring" viewBox="0 0 100 100"><circle cx="50" cy="50" r="46" style={{ strokeDashoffset: 289 * (1 - s.progress) }} /></svg>}
        </div>
      )}
    </div>
  );
}
