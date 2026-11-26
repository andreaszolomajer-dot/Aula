'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useRoomContext, useLocalParticipant, useChat } from '@livekit/components-react';
import { RoomEvent } from 'livekit-client';
import { THEMES, SlideView } from './SlideView';
import PdfSlide from './PdfSlide';
import { authedFetch } from '../../lib/api';
import { useTools } from './ToolsProvider';
import { useT } from './LangProvider';

const enc = new TextEncoder();
const dec = new TextDecoder();

// ---- Locul unde ai rămas în fiecare prezentare (salvat în browserul tău) ----
const PROGRESS_KEY = 'aula-pres-progress';
function readProgress(key) {
  if (!key) return 0;
  try {
    const all = JSON.parse(localStorage.getItem(PROGRESS_KEY) || '{}');
    return Number(all[key]?.pos) || 0;
  } catch (e) { return 0; }
}
function writeProgress(key, pos) {
  if (!key) return;
  try {
    const all = JSON.parse(localStorage.getItem(PROGRESS_KEY) || '{}');
    all[key] = { pos, at: Date.now() };
    // păstrăm doar ultimele 40 de prezentări
    const keys = Object.keys(all).sort((a, b) => (all[b].at || 0) - (all[a].at || 0));
    keys.slice(40).forEach((k) => delete all[k]);
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(all));
  } catch (e) {}
}

// Nu schimbăm slide-ul când omul scrie în chat sau în alt câmp.
const isTyping = (el) => {
  if (!el) return false;
  const tag = (el.tagName || '').toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable;
};

// Deschide panoul de chat din bara LiveKit (dacă e închis).
function openLkChat() {
  try {
    const chat = document.querySelector('.lk-chat');
    const visible = chat && getComputedStyle(chat).display !== 'none';
    if (!visible) document.querySelector('.lk-chat-toggle')?.click();
  } catch (e) {}
}

export default function LivePresentation() {
  const room = useRoomContext();
  const { localParticipant, isMicrophoneEnabled } = useLocalParticipant();
  const { chatMessages } = useChat();
  const { activeTool, setActiveTool } = useTools();
  const { t } = useT();
  const username = localParticipant?.name || 'Prezentator';

  const [picker, setPicker] = useState(false);
  const [list, setList] = useState([]);
  const [role, setRole] = useState('none'); // 'presenter' | 'viewer' | 'none'
  const [mode, setMode] = useState('deck'); // 'deck' | 'pdf'
  const [presenterName, setPresenterName] = useState('');
  const [view, setView] = useState('full'); // 'full' | 'mini' | 'hidden'
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState('');
  const [resumed, setResumed] = useState(0);

  // deck mode
  const [deck, setDeck] = useState(null);
  const [index, setIndex] = useState(0);
  // pdf mode
  const [pdfUrl, setPdfUrl] = useState('');
  const [pdfPage, setPdfPage] = useState(1);
  const [pdfPages, setPdfPages] = useState(1);

  // chat în timpul prezentării
  const [toasts, setToasts] = useState([]);
  const [unread, setUnread] = useState(0);
  const seenChat = useRef(0);

  const fileRef = useRef(null);
  const progressKeyRef = useRef('');

  const roleRef = useRef(role);
  const modeRef = useRef(mode);
  const deckRef = useRef(deck);
  const indexRef = useRef(index);
  const pdfUrlRef = useRef(pdfUrl);
  const pdfPageRef = useRef(pdfPage);
  const pdfPagesRef = useRef(pdfPages);
  const viewRef = useRef(view);
  roleRef.current = role;
  modeRef.current = mode;
  deckRef.current = deck;
  indexRef.current = index;
  pdfUrlRef.current = pdfUrl;
  pdfPageRef.current = pdfPage;
  pdfPagesRef.current = pdfPages;
  viewRef.current = view;

  const broadcast = useCallback(
    (state) => {
      if (!localParticipant) return;
      try {
        localParticipant.publishData(enc.encode(JSON.stringify(state)), {
          reliable: true,
          topic: 'present',
        });
      } catch (e) {}
    },
    [localParticipant]
  );

  const sendCurrent = useCallback(() => {
    if (modeRef.current === 'pdf') {
      broadcast({ presenting: true, mode: 'pdf', url: pdfUrlRef.current, page: pdfPageRef.current, by: username });
    } else {
      broadcast({ presenting: true, mode: 'deck', deck: deckRef.current, index: indexRef.current, by: username });
    }
  }, [broadcast, username]);

  // ---- Receive (viewers) ----
  useEffect(() => {
    if (!room) return;
    const handler = (payload, participant, _k, topic) => {
      if (topic !== 'present') return;
      if (roleRef.current === 'presenter') return;
      let data;
      try {
        data = JSON.parse(dec.decode(payload));
      } catch {
        return;
      }
      if (data.presenting) {
        if (roleRef.current !== 'viewer') setView('full'); // o prezentare nouă pornește mare
        setRole('viewer');
        setPresenterName(data.by || '');
        if (data.mode === 'pdf') {
          setMode('pdf');
          setPdfUrl(data.url || '');
          setPdfPage(data.page || 1);
        } else {
          setMode('deck');
          setDeck(data.deck || null);
          setIndex(data.index || 0);
        }
      } else {
        setRole('none');
        setDeck(null);
        setPdfUrl('');
      }
    };
    room.on(RoomEvent.DataReceived, handler);
    return () => room.off(RoomEvent.DataReceived, handler);
  }, [room]);

  // ---- Presenter heartbeat ----
  useEffect(() => {
    if (role !== 'presenter') return;
    const id = setInterval(sendCurrent, 4000);
    return () => clearInterval(id);
  }, [role, sendCurrent]);

  // ---- Mesaje de chat cât timp prezentarea acoperă ecranul ----
  const live =
    (role === 'presenter' || role === 'viewer') &&
    (mode === 'pdf' ? !!pdfUrl : !!deck?.slides?.[index]);
  const covering = live && view === 'full';

  useEffect(() => {
    const myId = localParticipant?.identity;
    const fresh = chatMessages.slice(seenChat.current).filter((m) => m.from?.identity !== myId);
    seenChat.current = chatMessages.length;
    if (!fresh.length || !covering) return;
    setUnread((u) => u + fresh.length);
    const items = fresh.map((m) => ({
      id: m.id || `${m.timestamp}-${Math.random()}`,
      from: m.from?.name || m.from?.identity || '…',
      text: m.message,
    }));
    setToasts((cur) => [...cur, ...items].slice(-4));
    items.forEach((it) => setTimeout(() => setToasts((cur) => cur.filter((x) => x.id !== it.id)), 12000));
  }, [chatMessages, covering, localParticipant]);

  useEffect(() => { if (!covering) { setUnread(0); setToasts([]); } }, [covering]);

  const openPicker = async () => {
    setErr('');
    setPicker(true);
    try {
      const r = await authedFetch('/api/presentations');
      const d = await r.json();
      setList(d.items || []);
    } catch (e) {}
  };

  const showResumeNote = (pos) => {
    if (pos > 1) {
      setResumed(pos);
      setTimeout(() => setResumed(0), 10000);
    } else setResumed(0);
  };

  const startDeck = async (id) => {
    try {
      const r = await authedFetch(`/api/presentations?id=${id}`);
      const d = await r.json();
      const dk = d.item?.data;
      if (dk?.slides?.length) {
        const key = `deck:${id}`;
        progressKeyRef.current = key;
        const saved = readProgress(key); // 1-based
        const start = Math.min(Math.max(0, saved - 1), dk.slides.length - 1);
        setMode('deck'); modeRef.current = 'deck';
        setDeck(dk); deckRef.current = dk;
        setIndex(start); indexRef.current = start;
        setRole('presenter'); setPicker(false); setView('full');
        showResumeNote(start + 1);
        broadcast({ presenting: true, mode: 'deck', deck: dk, index: start, by: username });
      }
    } catch (e) {}
  };

  const onPdfFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setErr('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      const r = await fetch('/api/upload-pdf', { method: 'POST', body: fd });
      const d = await r.json();
      if (d.url) {
        // Același fișier (nume + mărime) => reluăm de la pagina unde ai rămas data trecută.
        const key = `pdf:${file.name}:${file.size}`;
        progressKeyRef.current = key;
        const start = Math.max(1, readProgress(key));
        setMode('pdf'); modeRef.current = 'pdf';
        setPdfUrl(d.url); pdfUrlRef.current = d.url;
        setPdfPage(start); pdfPageRef.current = start;
        setPdfPages(start); pdfPagesRef.current = start; // se corectează când se citește PDF-ul
        setRole('presenter'); setPicker(false); setView('full');
        showResumeNote(start);
        broadcast({ presenting: true, mode: 'pdf', url: d.url, page: start, by: username });
      } else {
        setErr(d.error || t('lpFail'));
      }
    } catch (e) {
      setErr(t('lpFail'));
    }
    setUploading(false);
    e.target.value = '';
  };

  const navDeck = useCallback(
    (dir) => {
      const len = deckRef.current?.slides?.length || 1;
      const ni = dir === 'start' ? 0 : Math.min(Math.max(0, indexRef.current + dir), len - 1);
      indexRef.current = ni; setIndex(ni);
      writeProgress(progressKeyRef.current, ni + 1);
      broadcast({ presenting: true, mode: 'deck', deck: deckRef.current, index: ni, by: username });
    },
    [broadcast, username]
  );

  const navPdf = useCallback(
    (dir) => {
      const total = pdfPagesRef.current || 1;
      const np = dir === 'start' ? 1 : Math.min(Math.max(1, pdfPageRef.current + dir), total);
      pdfPageRef.current = np; setPdfPage(np);
      writeProgress(progressKeyRef.current, np);
      broadcast({ presenting: true, mode: 'pdf', url: pdfUrlRef.current, page: np, by: username });
    },
    [broadcast, username]
  );

  const nav = useCallback((dir) => (modeRef.current === 'pdf' ? navPdf(dir) : navDeck(dir)), [navPdf, navDeck]);

  const stop = useCallback(() => {
    // locul curent e deja salvat la fiecare schimbare de slide
    broadcast({ presenting: false });
    setRole('none');
    setDeck(null);
    setPdfUrl('');
    setResumed(0);
  }, [broadcast]);

  const askStop = () => { if (confirm(t('lpStopConfirm'))) stop(); };

  const toggleMic = async () => {
    try { await localParticipant?.setMicrophoneEnabled(!isMicrophoneEnabled); } catch (e) {}
  };

  const minimize = () => setView('mini');
  const maximize = () => setView('full');
  const goToChat = () => { setView('mini'); setTimeout(openLkChat, 50); };

  // ---- Tastatură prezentator ----
  useEffect(() => {
    if (role !== 'presenter') return;
    const onKey = (e) => {
      if (isTyping(e.target)) return; // scrii în chat: nu schimbăm slide-ul
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || (e.key === ' ' && viewRef.current === 'full')) { e.preventDefault(); nav(1); }
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); nav(-1); }
      // Escape nu mai oprește prezentarea: doar o micșorează / o mărește.
      if (e.key === 'Escape') setView((v) => (v === 'full' ? 'mini' : 'full'));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [role, nav]);

  useEffect(() => {
    if (activeTool === 'prezinta') {
      if (role === 'none') openPicker();
      else setView('full'); // prezentare deja pornită: o readucem pe ecran
      setActiveTool(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTool]);

  const onPdfPages = useCallback((n) => {
    setPdfPages(n); pdfPagesRef.current = n;
    if (pdfPageRef.current > n) { pdfPageRef.current = n; setPdfPage(n); }
  }, []);

  const theme = deck ? THEMES[deck.theme] || THEMES[0] : THEMES[0];
  const deckSlide = deck?.slides?.[index];

  const total = mode === 'pdf' ? pdfPages : deck?.slides?.length || 1;
  const pos = mode === 'pdf' ? pdfPage : index + 1;
  const mini = view === 'mini';

  return (
    <>
      {picker && (
        <div className="lp-picker-overlay" onClick={() => setPicker(false)}>
          <div className="lp-picker" onClick={(e) => e.stopPropagation()}>
            <h3>{t('lpTitle')}</h3>

            <button className="lp-pdf" onClick={() => fileRef.current?.click()} disabled={uploading}>
              {uploading ? t('lpUploading') : t('lpUploadPdf')}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/pdf"
              onChange={onPdfFile}
              style={{ display: 'none' }}
            />
            {err && <p className="lp-muted" style={{ color: '#F5A742' }}>{err}</p>}

            <div className="lp-sep">{t('lpSaved')}</div>

            {list.length === 0 && (
              <p className="lp-muted">{t('lpNone')}</p>
            )}
            {list.map((p) => (
              <button key={p.id} className="lp-item" onClick={() => startDeck(p.id)}>
                {p.title}
              </button>
            ))}
            <button className="lp-cancel" onClick={() => setPicker(false)}>
              {t('recCancel')}
            </button>
          </div>
        </div>
      )}

      {live && view === 'hidden' && (
        <button className="lp-trigger" onClick={maximize}>
          {t('lpShow')}
        </button>
      )}

      {live && view !== 'hidden' && (
        <div className={`lp-stage ${mini ? 'mini' : ''}`}>
          <div
            className="lp-slide"
            onDoubleClick={mini ? maximize : undefined}
            style={mode === 'pdf' ? { background: '#000' } : { background: theme.bg, color: theme.text }}
          >
            {mode === 'pdf' ? (
              <PdfSlide url={pdfUrl} page={pdfPage} onPages={onPdfPages} />
            ) : (
              <SlideView slide={deckSlide} theme={theme} />
            )}
          </div>

          <div className="lp-bar">
            {role === 'presenter' ? (
              <>
                <button onClick={() => nav(-1)} aria-label="Înapoi">‹</button>
                <span>{pos} / {total}</span>
                <button onClick={() => nav(1)} aria-label="Înainte">›</button>
                <button className={`lp-mic ${isMicrophoneEnabled ? 'on' : 'off'}`} onClick={toggleMic}>
                  {isMicrophoneEnabled ? t('lpMicOn') : t('lpMicOff')}
                </button>
                {!mini && (
                  <button className="lp-chatbtn" onClick={goToChat}>
                    {t('lpChat')}{unread ? <b className="lp-badge">{unread}</b> : null}
                  </button>
                )}
                <button className="lp-size" onClick={mini ? maximize : minimize}>{mini ? t('lpMaximize') : t('lpMinimize')}</button>
                <button className="lp-stop" onClick={askStop}>{t('lpStop')}</button>
              </>
            ) : (
              <>
                {!mini && <span className="lp-live">● LIVE · {presenterName}</span>}
                <span>{pos} / {total}</span>
                {!mini && (
                  <button className="lp-chatbtn" onClick={goToChat}>
                    {t('lpChat')}{unread ? <b className="lp-badge">{unread}</b> : null}
                  </button>
                )}
                <button className="lp-size" onClick={mini ? maximize : minimize}>{mini ? t('lpMaximize') : t('lpMinimize')}</button>
                <button className="lp-size" onClick={() => setView('hidden')}>{t('lpHide')}</button>
              </>
            )}
          </div>

          {resumed > 0 && role === 'presenter' && !mini && (
            <div className="lp-resume">
              {t('lpResumed')} {resumed}
              <button onClick={() => { nav('start'); setResumed(0); }}>{t('lpFromStart')}</button>
            </div>
          )}

          {covering && toasts.length > 0 && (
            <div className="lp-toasts">
              {toasts.map((m) => (
                <button key={m.id} className="lp-toast" onClick={goToChat}>
                  <b>{m.from}</b> {m.text}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}
