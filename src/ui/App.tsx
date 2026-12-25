import { useEffect, useRef, useState } from 'react';
import { ClientNet, HostNet, Voice, makeRoomCode } from '../net/Net';
import type { ChatMsg, LobbyPlayer, RoomInfo, ToClient } from '../game/types';
import type { Settings } from '../game/Game';
import { loadSettings, saveSettings } from './settings';
import { equippedOutfit } from '../game/profile';
import { charOf } from '../game/characters';
import { Menu } from './Menu';
import { Lobby } from './Lobby';
import { GameView } from './GameView';
import { Splash } from './Splash';
import { FsRestore } from './FsRestore';
import { onAccount, startAccount } from '../net/account';

export type Role = 'host' | 'client' | 'solo';
export interface Session {
  role: Role;
  code: string;
  myId: string;
  players: LobbyPlayer[];
  net: HostNet | ClientNet | null;
  voice: Voice | null;
  trailer?: boolean;
  room?: RoomInfo;
  chat?: ChatMsg[];
}

const botName = (char: number) => `${charOf(char).name} (BOT)`;

export default function App() { return <><AppInner /><FsRestore /></>; }

function AppInner() {
  const [settings, setSettingsState] = useState<Settings>(() => {
    const s = loadSettings();
    return s;
  });
  const [screen, setScreen] = useState<'splash' | 'menu' | 'lobby' | 'game'>(() => (location.search || sessionStorage.getItem('mw-intro-seen') ? 'menu' : 'splash'));
  const [session, setSession] = useState<Session | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [gameKey, setGameKey] = useState(0);
  const [joinCode, setJoinCode] = useState('');
  const sessRef = useRef<Session | null>(null);
  const [talkers, setTalkers] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (screen !== 'lobby') return;
    const iv = setInterval(() => {
      const v = sessRef.current?.voice; if (!v) return;
      v.resume();
      const t = new Set<string>(); for (const [id, l] of v.levels()) if (l > 0.08) t.add(id);
      if (v.myLevel() > 0.08 && sessRef.current) t.add(sessRef.current.myId);
      setTalkers((old) => (old.size === t.size && [...t].every((x) => old.has(x)) ? old : t));
    }, 150);
    return () => clearInterval(iv);
  }, [screen]);
  sessRef.current = session;
  // lobideyken kozmetik değişirse (kıyafet/gözlük/şapka) herkese yeniden gönder
  useEffect(() => {
    const f = () => { if (sessRef.current && sessRef.current.role !== 'solo') changeCharRef.current?.(setRef.current.char); };
    window.addEventListener('mw-profile', f); return () => window.removeEventListener('mw-profile', f);
  }, []);
  const setRef = useRef(settings); setRef.current = settings;
  // hesapla girilince oyuncu adı hesaptaki ad olur (boşsa hesaba bu cihazdaki ad yazılır)
  useEffect(() => { startAccount(); return onAccount((a) => { const s = setRef.current; if (a?.name && a.name !== s.name) setSettings({ ...s, name: a.name }); }); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const setSettings = (s: Settings) => { setSettingsState(s); saveSettings(s); sessRef.current?.voice?.setMode(s.voiceMode ?? 'open'); };
  const update = (patch: Partial<Session>) => setSession((s) => (s ? { ...s, ...patch } : s));

  /** sesli konuşma: her zaman dinleyici olarak kur; mikrofon izin verilirse konuşan */
  async function setupVoice(net: HostNet | ClientNet, withMic: boolean): Promise<Voice> {
    const v = new Voice(net.peer);
    net.onCall = (c) => v.answer(c);
    if (withMic) { try { await v.enable(settings.voiceMode ?? 'open'); } catch { setError('Mikrofon izni alınamadı; sadece dinleyebilirsin.'); } }
    return v;
  }
  /** lobide mikrofonu sonradan aç */
  async function enableMic() {
    const cur = sessRef.current; if (!cur?.voice) return;
    try {
      await cur.voice.enable(settings.voiceMode ?? 'open');
      setSettings({ ...settings, mic: true });
      cur.voice.ensure(cur.myId, cur.players.filter((p) => !p.bot).map((p) => p.id));
      setSession({ ...cur });
    } catch { setError('Mikrofon izni reddedildi.'); }
  }

  const sysMsg = (text: string): ChatMsg => ({ id: '', name: '', color: 0, text, sys: true });
  const pushChat = (m: ChatMsg) => setSession((s) => (s ? { ...s, chat: [...(s.chat ?? []), m].slice(-60) } : s));

  async function createRoom() {
    setBusy(true); setError('');
    const code = makeRoomCode();
    const net = new HostNet();
    try {
      const id = await net.open(code);
      const voice = await setupVoice(net, settings.mic);
      const room: RoomInfo = { name: `${settings.name}'in Odası`, diff: 'normal', monster: settings.monster ?? 'normal' };
      const s: Session = { role: 'host', code, myId: id, players: [{ id, name: settings.name, color: 0, char: settings.char, outfit: equippedOutfit(settings.char) }], net, voice, room, chat: [sysMsg(`Oda kuruldu. Kod: ${code}`)] };
      net.onMessage = (from, m) => {
        const cur = sessRef.current; if (!cur) return;
        if (m.t === 'hello') {
          if (cur.players.length >= 4) { net.send(from, { t: 'full' }); return; }
          const used = new Set(cur.players.map((p) => p.color));
          const color = [0, 1, 2, 3].find((c) => !used.has(c)) ?? 0;
          const name = m.name.slice(0, 18) || 'Hasta';
          const players = [...cur.players.filter((p) => p.id !== from), { id: from, name, color, char: m.char ?? 0, outfit: m.outfit }];
          net.send(from, { t: 'welcome', you: from, color });
          net.send(from, { t: 'room', room: cur.room! });
          for (const cm of (cur.chat ?? []).slice(-20)) net.send(from, { t: 'chat', msg: cm });
          net.broadcast({ t: 'lobby', players });
          const j = sysMsg(`${name} odaya katıldı.`); net.broadcast({ t: 'chat', msg: j });
          setSession((x) => (x ? { ...x, players, chat: [...(x.chat ?? []), j] } : x));
        } else if (m.t === 'char') {
          const players = cur.players.map((p) => (p.id === from ? { ...p, char: m.char, outfit: m.outfit } : p));
          net.broadcast({ t: 'lobby', players });
          setSession({ ...cur, players });
        } else if (m.t === 'ready') {
          const players = cur.players.map((p) => (p.id === from ? { ...p, ready: m.on } : p));
          net.broadcast({ t: 'lobby', players });
          setSession({ ...cur, players });
        } else if (m.t === 'chat') {
          const pl = cur.players.find((p) => p.id === from);
          const msg: ChatMsg = { id: from, name: pl?.name ?? '?', color: pl?.color ?? 0, text: m.text.slice(0, 160) };
          net.broadcast({ t: 'chat', msg }); pushChat(msg);
        }
      };
      net.onLeave = (pid) => {
        const cur = sessRef.current; if (!cur) return;
        const gone = cur.players.find((p) => p.id === pid);
        const players = cur.players.filter((p) => p.id !== pid);
        net.broadcast({ t: 'lobby', players });
        const lm = sysMsg(`${gone?.name ?? 'Biri'} odadan ayrıldı.`); net.broadcast({ t: 'chat', msg: lm });
        setSession((x) => (x ? { ...x, players, chat: [...(x.chat ?? []), lm] } : x));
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
      const voice = await setupVoice(net, settings.mic);
      const s: Session = { role: 'client', code: code.toUpperCase(), myId: id, players: [], net, voice, room: { name: '', diff: 'normal' }, chat: [] };
      net.onMessage = (m: ToClient) => {
        if (m.t === 'lobby') { update({ players: m.players }); sessRef.current?.voice?.ensure(id, m.players.filter((p) => !p.bot).map((p) => p.id)); }
        else if (m.t === 'room') update({ room: m.room });
        else if (m.t === 'chat') { if (m.msg.id !== id) pushChat(m.msg); }
        else if (m.t === 'start') { update({ players: m.players, ...(m.room ? { room: m.room } : {}) }); setGameKey((k) => k + 1); setScreen('game'); }
        else if (m.t === 'full') { setError('Oda dolu ya da oyun başlamış.'); leave(); }
      };
      net.onClose = () => { setError('Oda sahibi odadan çıktı. Oda kapandı.'); leave(); };
      net.send({ t: 'hello', name: settings.name, char: settings.char, outfit: equippedOutfit(settings.char) });
      setSession(s); setScreen('lobby');
    } catch (e: any) {
      net.close();
      setError(e?.message ?? String(e));
    } finally { setBusy(false); }
  }

  function lobbyChat(text: string) {
    const cur = sessRef.current; if (!cur) return;
    if (cur.role === 'host') {
      const me = cur.players.find((p) => p.id === cur.myId);
      const msg: ChatMsg = { id: cur.myId, name: me?.name ?? settings.name, color: me?.color ?? 0, text };
      (cur.net as HostNet).broadcast({ t: 'chat', msg }); pushChat(msg);
    } else {
      const me = cur.players.find((p) => p.id === cur.myId);
      pushChat({ id: cur.myId, name: me?.name ?? settings.name, color: me?.color ?? 0, text });
      (cur.net as ClientNet).send({ t: 'chat', text });
    }
  }
  function setRoom(patch: Partial<RoomInfo>) {
    const cur = sessRef.current; if (!cur || cur.role !== 'host') return;
    const room = { ...(cur.room ?? { name: '', diff: 'normal' }), ...patch } as RoomInfo;
    (cur.net as HostNet).broadcast({ t: 'room', room });
    setSession({ ...cur, room });
  }
  function setReady(on: boolean) {
    const cur = sessRef.current; if (!cur || cur.role !== 'client') return;
    (cur.net as ClientNet).send({ t: 'ready', on });
    setSession({ ...cur, players: cur.players.map((p) => (p.id === cur.myId ? { ...p, ready: on } : p)) });
  }

  function solo(withBot: boolean) {
    const players: LobbyPlayer[] = [{ id: 'me', name: settings.name, color: 0, char: settings.char, outfit: equippedOutfit(settings.char) }];
    if (withBot) players.push({ id: 'bot-1', name: botName((settings.char + 1) % 4), color: 1, char: (settings.char + 1) % 4, bot: true });
    setSession({ role: 'solo', code: 'SOLO', myId: 'me', players, net: null, voice: null, room: { name: '', diff: 'normal', monster: settings.monster ?? 'normal' } });
    setGameKey((k) => k + 1);
    setScreen('game');
  }

  function trailer() {
    setSession({ role: 'solo', code: 'TRAILER', myId: 'me', players: [{ id: 'me', name: settings.name, color: 0, char: settings.char }], net: null, voice: null, trailer: true });
    setGameKey((k) => k + 1);
    setScreen('game');
  }

  const changeCharRef = useRef<((c: number) => void) | null>(null);
  changeCharRef.current = (c) => changeChar(c);
  function changeChar(char: number) {
    setSettings({ ...settings, char });
    const cur = sessRef.current; if (!cur) return;
    if (cur.role === 'host') {
      const players = cur.players.map((p) => (p.id === cur.myId ? { ...p, char, outfit: equippedOutfit(char) } : p));
      (cur.net as HostNet).broadcast({ t: 'lobby', players });
      setSession({ ...cur, players });
    } else if (cur.role === 'client') (cur.net as ClientNet).send({ t: 'char', char, outfit: equippedOutfit(char) });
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
    (cur.net as HostNet).broadcast({ t: 'start', players: cur.players, room: cur.room });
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
    if (q.get('join')) { setJoinCode(q.get('join')!.toUpperCase()); history.replaceState(null, '', '/'); setScreen('menu'); }
    else if (q.get('solo')) solo(q.get('bot') === '1');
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
    return <Lobby session={session} error={error} settings={settings} onSettings={setSettings} onStart={start} onLeave={leave} onAddBot={addBot} onRemoveBot={removeBot}
      onChar={changeChar} myChar={settings.char} onChat={lobbyChat} onRoom={setRoom} onReady={setReady} onMic={enableMic} talkers={talkers} />;
  }
  if (screen === 'splash') {
    return <Splash onStart={() => { sessionStorage.setItem('mw-intro-seen', '1'); trailer(); }} onSkip={() => { sessionStorage.setItem('mw-intro-seen', '1'); setScreen('menu'); }} />;
  }
  return (
    <Menu
      settings={settings} setSettings={setSettings} busy={busy} error={error}
      onCreate={createRoom} onJoin={joinRoom} onSolo={solo} joinCode={joinCode}
    />
  );
}
