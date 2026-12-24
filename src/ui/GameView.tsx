import { useEffect, useRef, useState } from 'react';
import { Game, type HudState, type Settings } from '../game/Game';
import type { Session } from './App';
import { HUD } from './HUD';
import { TouchControls } from './TouchControls';
import { IosTip } from './IosTip';

interface Props { session: Session; settings: Settings; onExit: (reason?: string) => void; onRestart: () => void; onSettings: (s: Settings) => void }

export function GameView({ session, settings, onExit, onRestart, onSettings }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const gameRef = useRef<Game | null>(null);
  const [hud, setHud] = useState<HudState | null>(null);
  const [err, setErr] = useState('');
  const [mPaused, setMPaused] = useState(false);
  const [iosTip, setIosTip] = useState(false);
  const pausedAt = useRef(0);

  useEffect(() => {
    let g: Game | null = null;
    try {
      g = new Game(ref.current!, session.role, session.myId, session.players, settings, session.net, session.voice, setHud,
        session.trailer ? 'trailer' : 'play', onExit, onRestart, session.room, session.chat ?? []);
      g.onChatKey = () => { g!.setChatOpen(true); if (document.pointerLockElement) document.exitPointerLock(); };
      gameRef.current = g;
      (window as any).__game = g;
    } catch (e: any) {
      console.error(e);
      setErr(`Oyun başlatılamadı (WebGL destekleniyor mu?): ${e?.message ?? e}`);
    }
    return () => { g?.dispose(); gameRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { gameRef.current?.applySettings(settings); }, [settings]);

  const shown = hud && mPaused ? { ...hud, locked: false } : hud;
  return (
    <div className="game">
      <div ref={ref} className="game-canvas" />
      {err && <div className="center-overlay"><div className="error">{err}</div><button onClick={() => onExit()}>MENÜ</button></div>}
      {shown && (
        <HUD s={shown} onResume={() => { if (performance.now() - pausedAt.current < 500) return; setMPaused(false); gameRef.current?.requestLock(); }} onExit={() => onExit()} onRetry={session.role !== 'client' && !session.trailer ? () => gameRef.current?.restart() : undefined}
          onSkip={() => gameRef.current?.skipCinematic()} onReadNote={(n) => gameRef.current?.readNote(n)}
          code={session.role === 'host' ? session.code : ''} trailer={!!session.trailer} settings={settings} onSettings={onSettings}
          onChat={(t) => { const g = gameRef.current; if (!g) return; if (t) g.sendChat(t); g.setChatOpen(false); }}
          onOpenChat={() => gameRef.current?.onChatKey()} />
      )}
      {hud?.touch && !hud.cine && !hud.ended && !hud.jumpscare && !hud.dead && !mPaused && <TouchControls game={gameRef.current} s={hud} onPause={() => { pausedAt.current = performance.now(); setMPaused(true); }} onIosTip={() => setIosTip(true)} />}
      {iosTip && <IosTip onClose={() => setIosTip(false)} />}
      {hud?.touch && hud.cine && <div className="touch-skip" onPointerDown={() => gameRef.current?.skipCinematic()} />}
      {hud?.touch && (hud.note || hud.file) && <div className="touch-skip" onPointerDown={() => gameRef.current?.press('interact')} />}
      <div className="rotate-hint">📱 Telefonu yatay çevir</div>
    </div>
  );
}
