'use client';

import '@livekit/components-styles';
import { LiveKitRoom, VideoConference, StartAudio } from '@livekit/components-react';
import Captions from '../../components/Captions';
import BackgroundControl from '../../components/BackgroundControl';
import LivePresentation from '../../components/LivePresentation';
import BreakoutRooms from '../../components/BreakoutRooms';
import RoomNotice from '../../components/RoomNotice';
import Reactions from '../../components/Reactions';
import Recording from '../../components/Recording';
import Whiteboard from '../../components/Whiteboard';
import Polls from '../../components/Polls';
import HostControls from '../../components/HostControls';
import FileShare from '../../components/FileShare';
import QA from '../../components/QA';
import YouTubeVideo from '../../components/YouTubeVideo';
import CopyInvite from '../../components/CopyInvite';
import Dock from '../../components/Dock';
import MicWatch from '../../components/MicWatch';
import LangSwitch from '../../components/LangSwitch';
import { ToolsProvider } from '../../components/ToolsProvider';
import { useT } from '../../components/LangProvider';
import { MEETING_LANGS, isMeetingLang } from '../../../lib/meetingLangs';
import { useEffect, useState, useMemo } from 'react';
import { useParams, useSearchParams, useRouter } from 'next/navigation';

const validName = (n) => {
  const s = (n || '').trim();
  return s.length >= 2 && s.toLowerCase() !== 'invitat' && s.toLowerCase() !== 'gazdă';
};

// Pe telefon (mai ales iPhone) browserul nu redă sunet până nu atinge omul ecranul.
// Apăsarea butonului „Intră” e acel gest: deblocăm sunetul chiar atunci.
function unlockAudio() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    const buf = ctx.createBuffer(1, 1, 22050);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    src.start(0);
    ctx.resume?.();
    setTimeout(() => { try { ctx.close(); } catch (e) {} }, 1500);
  } catch (e) {}
}

function PreJoin({ initialName, initialLang, isHostLink, onJoin }) {
  const { t, lang: uiLang } = useT();
  const [name, setName] = useState(initialName);
  // Limba vine deja aleasă (cea a interfeței), ca nimeni să nu rămână blocat la intrare.
  const [lang, setLangSel] = useState(isMeetingLang(initialLang) ? initialLang : (isMeetingLang(uiLang) ? uiLang : 'ro'));
  const [touched, setTouched] = useState(false);
  const ok = validName(name) && isMeetingLang(lang);

  const submit = (e) => {
    e?.preventDefault();
    setTouched(true);
    if (!ok) return;
    unlockAudio();
    onJoin(name.trim().replace(/\s+/g, ' ').slice(0, 40), lang);
  };

  return (
    <div className="landing">
      <div className="topbar-utils"><LangSwitch /></div>
      <form className="card prejoin" onSubmit={submit}>
        <h2 className="pj-title">{t('pjTitle')}</h2>
        <p className="pj-text">{t('pjText')}</p>
        {isHostLink && <div className="pj-host">🛡 {t('pjHost')}</div>}

        <label>{t('pjName')}</label>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t('exName')}
          autoComplete="name"
          autoFocus
          className={touched && !validName(name) ? 'pj-bad' : ''}
        />
        {touched && !validName(name) && <small className="pj-err">{t('pjNameHint')}</small>}

        <label>{t('pjLang')}</label>
        <div className="pj-langs">
          {MEETING_LANGS.map((l) => (
            <button
              type="button"
              key={l.code}
              className={`pj-lang ${lang === l.code ? 'on' : ''}`}
              onClick={() => setLangSel(l.code)}
            >
              <span>{l.flag}</span> {l.label}
            </button>
          ))}
        </div>
        {touched && !isMeetingLang(lang) && <small className="pj-err">{t('pjChoose')}</small>}

        <button type="submit">{t('pjJoin')}</button>
        <p className="pj-phone">📱 {t('pjPhone')}</p>
      </form>
    </div>
  );
}

export default function Room() {
  const params = useParams();
  const search = useSearchParams();
  const router = useRouter();
  const { t, setLang } = useT();

  const room = decodeURIComponent(params.room);
  const hostKey = search.get('host') || '';
  const urlName = search.get('username') || '';
  const urlLang = search.get('lang') || '';

  // Numele și limba sunt obligatorii: fără ele arătăm ecranul de intrare.
  const [joined, setJoined] = useState(() => (validName(urlName) && isMeetingLang(urlLang) ? { name: urlName.trim(), lang: urlLang } : null));
  const [remembered, setRemembered] = useState({ name: '', lang: '' });

  useEffect(() => {
    try {
      setRemembered({
        name: localStorage.getItem('aula-my-name') || '',
        lang: localStorage.getItem('aula-meeting-lang') || '',
      });
    } catch (e) {}
  }, []);

  const username = joined?.name || '';
  const meetingLangCode = joined?.lang || '';

  const [token, setToken] = useState('');
  const [error, setError] = useState('');
  const [waiting, setWaiting] = useState(false);
  const [canPub, setCanPub] = useState(true);
  const serverUrl = process.env.NEXT_PUBLIC_LIVEKIT_URL;

  // Identitate stabilă pe sesiune (necesară pentru sala de așteptare)
  const identity = useMemo(() => {
    if (typeof window === 'undefined' || !username) return '';
    const key = 'aula-id-' + room;
    let id = null;
    try { id = sessionStorage.getItem(key); } catch (e) {}
    if (!id) {
      id = (username.replace(/\s+/g, '_').slice(0, 20) || 'user') + '-' + Math.random().toString(36).slice(2, 8);
      try { sessionStorage.setItem(key, id); } catch (e) {}
    }
    return id;
  }, [room, username]);

  const onJoin = (name, lang) => {
    try {
      localStorage.setItem('aula-my-name', name);
      localStorage.setItem('aula-meeting-lang', lang);
    } catch (e) {}
    if (lang === 'ro' || lang === 'hu' || lang === 'en') setLang(lang);
    // Punem numele și limba în adresă, ca la reîncărcare să nu mai fie cerute.
    const q = new URLSearchParams();
    q.set('username', name);
    q.set('lang', lang);
    if (hostKey) q.set('host', hostKey);
    router.replace(`/room/${encodeURIComponent(room)}?${q.toString()}`);
    setJoined({ name, lang });
  };

  useEffect(() => {
    if (!joined || !identity) return;
    let active = true;
    let timer = null;
    const enc = encodeURIComponent;
    const tryJoin = async () => {
      try {
        const res = await fetch(`/api/token?room=${enc(room)}&username=${enc(username)}&lang=${enc(meetingLangCode)}&identity=${enc(identity)}${hostKey ? `&host=${enc(hostKey)}` : ''}`);
        const data = await res.json();
        if (!active) return;
        if (data.error) { setError(data.error); return; }
        if (data.waiting) { setWaiting(true); timer = setTimeout(tryJoin, 4000); return; }
        setWaiting(false);
        setCanPub(data.isHost || !data.webinar);
        setToken(data.token);
      } catch (e) {
        if (active) setError('Nu am putut obține accesul la ședință.');
      }
    };
    tryJoin();
    return () => { active = false; if (timer) clearTimeout(timer); };
  }, [joined, room, username, meetingLangCode, identity, hostKey]);

  if (!joined) {
    return (
      <PreJoin
        key={remembered.name + remembered.lang}
        initialName={validName(urlName) ? urlName : remembered.name}
        initialLang={isMeetingLang(urlLang) ? urlLang : remembered.lang}
        isHostLink={!!hostKey}
        onJoin={onJoin}
      />
    );
  }

  if (error) {
    return (
      <div className="loading">
        {error} — verifică cheile LiveKit din fișierul .env.local
      </div>
    );
  }

  if (waiting) {
    return (
      <div className="loading" style={{ flexDirection: 'column', gap: 12, textAlign: 'center', padding: 24 }}>
        <div style={{ fontSize: 30 }}>⏳</div>
        <div style={{ color: 'var(--text)', fontSize: 18, fontFamily: "'Space Grotesk', sans-serif" }}>{t('lobbyTitle')}</div>
        <div>{t('lobbyText')}</div>
      </div>
    );
  }

  if (!token || !serverUrl) {
    return <div className="loading">{t('connecting')} „{room}”…</div>;
  }

  return (
    <div data-lk-theme="default" style={{ height: '100dvh' }}>
      <LiveKitRoom
        token={token}
        serverUrl={serverUrl}
        connect={true}
        video={canPub}
        audio={canPub}
        onDisconnected={() => router.push('/')}
        options={{
          adaptiveStream: true,
          dynacast: true,
          audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          publishDefaults: { red: true, dtx: true },
        }}
        style={{ height: '100%' }}
      >
        <ToolsProvider>
          <VideoConference />
          {/* Pe telefon: buton mare dacă browserul a blocat sunetul */}
          <StartAudio label={t('startAudio')} className="start-audio" />
          <MicWatch />
          <CopyInvite />
          <RoomNotice />
          <Dock />
          <Captions />
          <BackgroundControl />
          <LivePresentation />
          <BreakoutRooms />
          <Reactions />
          <Recording />
          <Whiteboard />
          <Polls />
          <HostControls />
          <FileShare />
          <QA />
          <YouTubeVideo />
        </ToolsProvider>
      </LiveKitRoom>
    </div>
  );
}
