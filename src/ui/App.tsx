import { useEffect, useRef, useState } from 'react';
import { ClientNet, HostNet, Voice, makeRoomCode } from '../net/Net';
import type { LobbyPlayer, ToClient } from '../game/types';
import type { Settings } from '../game/Game';
import { loadSettings, saveSettings } from './settings';
import { charOf } from '../game/characters';
import { Menu } from './Menu';
import { Lobby } from './Lobby';
import { GameView } from './GameView';
import { Splash } from './Splash';

export type Role = 'host' | 'client' | 'solo';
export interface Session {
  role: Role;
  code: string;
  myId: string;
  players: LobbyPlayer[];
  net: HostNet | ClientNet | null;
  voice: Voice | null;
  trailer?: boolean;
}

const botName = (char: number) => `${charOf(char).name} (BOT)`;

export default function App() {
  const [settings, setSettingsState] = useState<Settings>(() => {
    const s = loadSettings();
    return s;
  });
  const [screen, setScreen] = useState<'splash' | 'menu' | 'lobby' | 'game'>(() => (location.search || sessionStorage.getItem('mw-intro-seen') ? 'menu' : 'splash'));
  const [session, setSession] = useState<Session | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [gameKey, setGameKey] = useState(0);
  const sessRef = useRef<Session | null>(null);
  sessRef.current = session;

  const setSettings = (s: Settings) => { setSettingsState(s); saveSettings(s); };
  const update = (patch: Partial<Session>) => setSession((s) => (s ? { ...s, ...patch } : s));

  async function setupVoice(net: HostNet | ClientNet): Promise<Voice | null> {
    if (!settings.mic) return null;
    try {
      const v = new Voice(net.peer);
      await v.enable();
      net.onCall = (c) => v.answer(c);
      return v;
    } catch {
      setError('Mikrofon izni alınamadı; telsiz kapalı.');
      return null;
    }
  }

  async function createRoom() {
    setBusy(true); setError('');
    const code = makeRoomCode();
    const net = new HostNet();
    try {
      const id = await net.open(code);
      const voice = await setupVoice(net);
      const s: Session = { role: 'host', code, myId: id, players: [{ id, name: settings.name, color: 0, char: settings.char }], net, voice };
      net.onMessage = (from, m) => {
        const cur = sessRef.current; if (!cur) return;
        if (m.t === 'hello') {
          if (cur.players.length >= 4) { net.send(from, { t: 'full' }); return; }
          const used = new Set(cur.players.map((p) => p.color));
          const color = [0, 1, 2, 3].find((c) => !used.has(c)) ?? 0;
          const players = [...cur.players.filter((p) => p.id !== from), { id: from, name: m.name.slice(0, 18) || 'Hasta', color, char: m.char ?? 0 }];
          net.send(from, { t: 'welcome', you: from, color });
          net.broadcast({ t: 'lobby', players });
          setSession({ ...cur, players });
        } else if (m.t === 'char') {
          const players = cur.players.map((p) => (p.id === from ? { ...p, char: m.char } : p));
          net.broadcast({ t: 'lobby', players });
          setSession({ ...cur, players });
        }
      };
      net.onLeave = (pid) => {
        const cur = sessRef.current; if (!cur) return;
        const players = cur.players.filter((p) => p.id !== pid);
        net.broadcast({ t: 'lobby', players });
        setSession({ ...cur, players });
      };
      setSession(s); setScreen('lobby');
    } catch (e: any) {
      net.close();
      setError(`Oda oluşturulamadı: ${e?.message ?? e}`);
    } finally { setBusy(false); }
  }

  async function joinRoom(code: string) {
    setBusy(true); setError('');
    const net = new ClientNet();
    try {
      const id = await net.join(code.trim().toUpperCase());
      const voice = await setupVoice(net);
      const s: Session = { role: 'client', code: code.toUpperCase(), myId: id, players: [], net, voice };
      net.onMessage = (m: ToClient) => {
        if (m.t === 'lobby') update({ players: m.players });
        else if (m.t === 'start') { update({ players: m.players }); setGameKey((k) => k + 1); setScreen('game'); }
        else if (m.t === 'full') { setError('Oda dolu ya da oyun başlamış.'); leave(); }
      };
      net.onClose = () => { setError('Oda sahibi odadan çıktı. Oda kapandı.'); leave(); };
      net.send({ t: 'hello', name: settings.name, char: settings.char });
      setSession(s); setScreen('lobby');
    } catch (e: any) {
      net.close();
      setError(e?.message ?? String(e));
    } finally { setBusy(false); }
  }

  function solo(withBot: boolean) {
    const players: LobbyPlayer[] = [{ id: 'me', name: settings.name, color: 0, char: settings.char }];
    if (withBot) players.push({ id: 'bot-1', name: botName((settings.char + 1) % 4), color: 1, char: (settings.char + 1) % 4, bot: true });
    setSession({ role: 'solo', code: 'SOLO', myId: 'me', players, net: null, voice: null });
    setGameKey((k) => k + 1);
    setScreen('game');
  }

  function trailer() {
    setSession({ role: 'solo', code: 'TRAILER', myId: 'me', players: [{ id: 'me', name: settings.name, color: 0, char: settings.char }], net: null, voice: null, trailer: true });
    setGameKey((k) => k + 1);
    setScreen('game');
  }

  function changeChar(char: number) {
    setSettings({ ...settings, char });
    const cur = sessRef.current; if (!cur) return;
    if (cur.role === 'host') {
      const players = cur.players.map((p) => (p.id === cur.myId ? { ...p, char } : p));
      (cur.net as HostNet).broadcast({ t: 'lobby', players });
      setSession({ ...cur, players });
    } else if (cur.role === 'client') (cur.net as ClientNet).send({ t: 'char', char });
  }

  function addBot() {
    const cur = sessRef.current; if (!cur || cur.role !== 'host' || cur.players.length >= 4) return;
    const used = new Set(cur.players.map((p) => p.color));
    const color = [0, 1, 2, 3].find((c) => !used.has(c)) ?? 0;
    const nb = cur.players.filter((p) => p.bot).length;
    const players = [...cur.players, { id: `bot-${nb + 1}`, name: botName((nb + 1) % 4), color, char: (nb + 1) % 4, bot: true }];
    (cur.net as HostNet).broadcast({ t: 'lobby', players });
    setSession({ ...cur, players });
  }

  function removeBot(id: string) {
    const cur = sessRef.current; if (!cur || cur.role !== 'host') return;
    const players = cur.players.filter((p) => p.id !== id);
    (cur.net as HostNet).broadcast({ t: 'lobby', players });
    setSession({ ...cur, players });
  }

  /** Yeni gece: aynı oyuncularla oyunu baştan kur (bağlantı korunur) */
  function restartGame() {
    const cur = sessRef.current; if (!cur) return;
    if (cur.role === 'solo') { solo(cur.players.length > 1); return; }
    setGameKey((k) => k + 1);
  }

  function start() {
    const cur = sessRef.current; if (!cur || cur.role !== 'host') return;
    (cur.net as HostNet).broadcast({ t: 'start', players: cur.players });
    setGameKey((k) => k + 1);
    setScreen('game');
  }

  function leave() {
    const cur = sessRef.current;
    cur?.voice?.stop();
    cur?.net?.close();
    setSession(null); setScreen('menu');
  }

  useEffect(() => {
    const q = new URLSearchParams(location.search);
    if (q.get('solo')) solo(q.get('bot') === '1');
    else if (q.get('trailer')) trailer();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (screen === 'game' && session) {
    return (
      <GameView
        key={gameKey}
        session={session}
        settings={location.search.includes('nointro') ? { ...settings, intro: false } : settings}
        onExit={(reason?: string) => { if (reason) setError(reason); setSession(null); setScreen('menu'); }}
        onRestart={restartGame}
        onSettings={setSettings}
      />
    );
  }
  if (screen === 'lobby' && session) {
    return <Lobby session={session} error={error} onStart={start} onLeave={leave} onAddBot={addBot} onRemoveBot={removeBot} onChar={changeChar} myChar={settings.char} />;
  }
  if (screen === 'splash') {
    return <Splash onStart={() => { sessionStorage.setItem('mw-intro-seen', '1'); trailer(); }} onSkip={() => { sessionStorage.setItem('mw-intro-seen', '1'); setScreen('menu'); }} />;
  }
  return (
    <Menu
      settings={settings} setSettings={setSettings} busy={busy} error={error}
      onCreate={createRoom} onJoin={joinRoom} onSolo={solo}
    />
  );
}
