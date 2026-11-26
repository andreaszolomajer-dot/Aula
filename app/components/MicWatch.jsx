'use client';

import { useEffect, useRef, useState } from 'react';
import { useLocalParticipant, useConnectionState } from '@livekit/components-react';
import { ConnectionState } from 'livekit-client';
import { useT } from './LangProvider';

// Arată mereu, deasupra oricărui ecran (inclusiv prezentarea), când microfonul tău e închis,
// cu un buton care îl pornește dintr-o atingere. Așa nu mai vorbești „în gol”.
export default function MicWatch() {
  const { t } = useT();
  const { localParticipant, isMicrophoneEnabled } = useLocalParticipant();
  const state = useConnectionState();
  const [ready, setReady] = useState(false);
  const [flash, setFlash] = useState(false);
  const [busy, setBusy] = useState(false);
  const prev = useRef(isMicrophoneEnabled);

  // Lăsăm 3 secunde la intrare ca microfonul să apuce să pornească.
  useEffect(() => {
    if (state !== ConnectionState.Connected) return;
    const id = setTimeout(() => setReady(true), 3000);
    return () => clearTimeout(id);
  }, [state]);

  // Când microfonul tocmai s-a închis, mesajul e mare câteva secunde.
  useEffect(() => {
    if (prev.current && !isMicrophoneEnabled) {
      setFlash(true);
      const id = setTimeout(() => setFlash(false), 7000);
      prev.current = isMicrophoneEnabled;
      return () => clearTimeout(id);
    }
    if (isMicrophoneEnabled) setFlash(false);
    prev.current = isMicrophoneEnabled;
  }, [isMicrophoneEnabled]);

  const canPublish = localParticipant?.permissions?.canPublish !== false;
  if (!ready || !canPublish || isMicrophoneEnabled || state !== ConnectionState.Connected) return null;

  const turnOn = async () => {
    setBusy(true);
    try { await localParticipant.setMicrophoneEnabled(true); } catch (e) {}
    setBusy(false);
  };

  return (
    <div className={`mic-watch ${flash ? 'flash' : ''}`} role="status">
      <span>{t('micOff')}</span>
      <button onClick={turnOn} disabled={busy}>🎙 {t('micOn')}</button>
      {flash && <small>{t('micMutedByHost')}</small>}
    </div>
  );
}
