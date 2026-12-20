import { useEffect, useRef, useState } from 'react';
import type { Action, Game, HudState } from '../game/Game';

interface Props { game: Game | null; s: HudState; onPause: () => void }

/** Mobil: sol joystick, sağda bakış alanı + eylem butonları */
export function TouchControls({ game, s, onPause }: Props) {
  const stick = useRef<{ id: number; x: number; y: number } | null>(null);
  const look = useRef<{ id: number; x: number; y: number } | null>(null);
  const [knob, setKnob] = useState<{ bx: number; by: number; kx: number; ky: number } | null>(null);

  useEffect(() => {
    const el = document.getElementById('touch-layer')!;
    const R = 60;
    const down = (e: PointerEvent) => {
      if ((e.target as HTMLElement).closest('.tbtn')) return;
      if (e.clientX < window.innerWidth * 0.42 && !stick.current) {
        stick.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
        setKnob({ bx: e.clientX, by: e.clientY, kx: e.clientX, ky: e.clientY });
      } else if (!look.current) look.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    };
    const move = (e: PointerEvent) => {
      if (stick.current?.id === e.pointerId) {
        let dx = e.clientX - stick.current.x, dy = e.clientY - stick.current.y;
        const d = Math.hypot(dx, dy);
        const run = d > R * 1.25;
        if (d > R) { dx = dx / d * R; dy = dy / d * R; }
        game?.setMove(dx / R, dy / R, run);
        setKnob({ bx: stick.current.x, by: stick.current.y, kx: stick.current.x + dx, ky: stick.current.y + dy });
      } else if (look.current?.id === e.pointerId) {
        game?.look((e.clientX - look.current.x) * 1.7, (e.clientY - look.current.y) * 1.7);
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

  const Btn = ({ a, label, cls = '', hold = false }: { a: Action; label: string; cls?: string; hold?: boolean }) => (
    <button className={`tbtn ${cls}`}
      onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); game?.press(a); if (!hold) setTimeout(() => game?.release(a), 80); }}
      onPointerUp={(e) => { e.stopPropagation(); if (hold) game?.release(a); }}
      onPointerLeave={() => hold && game?.release(a)}>{label}</button>
  );

  return (
    <div id="touch-layer" className={`touch-layer ${s.journal ? 'passthru' : ''}`}>
      {knob && (
        <>
          <div className="stick-base" style={{ left: knob.bx, top: knob.by }} />
          <div className="stick-knob" style={{ left: knob.kx, top: knob.ky }} />
        </>
      )}
      {!knob && <div className="stick-hint">⟵ hareket ⟶</div>}
      <button className="tbtn pause-btn" onPointerDown={(e) => { e.stopPropagation(); onPause(); }}>❚❚</button>
      {s.journal ? <div className="tbtns"><Btn a="journal" label="📓" /></div> : <div className="tbtns">
        <Btn a="interact" label="✋" cls="big" hold />
        {s.hidden ? <Btn a="breath" label="🫁" cls="big breath" hold /> : <Btn a="flash" label="🔦" />}
        <Btn a="crouch" label="⤓" />
        {s.hasFl && !s.hidden && <Btn a="charge" label="⚡" hold />}
        {s.inv.gun && <Btn a="shoot" label="💥" cls="danger" />}
        {s.inv.pills > 0 && <Btn a="pill" label="💊" />}
        <Btn a="journal" label="📓" />
        {s.voice && <Btn a="talk" label="📻" hold />}
      </div>}
    </div>
  );
}
