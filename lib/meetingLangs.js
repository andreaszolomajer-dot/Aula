// Limbile în care participanții pot urmări ședința (aceleași ca la subtitrare).
export const MEETING_LANGS = [
  { code: 'ro', bcp: 'ro-RO', flag: '🇷🇴', label: 'Română' },
  { code: 'hu', bcp: 'hu-HU', flag: '🇭🇺', label: 'Magyar' },
  { code: 'en', bcp: 'en-US', flag: '🇬🇧', label: 'English' },
  { code: 'de', bcp: 'de-DE', flag: '🇩🇪', label: 'Deutsch' },
  { code: 'it', bcp: 'it-IT', flag: '🇮🇹', label: 'Italiano' },
  { code: 'es', bcp: 'es-ES', flag: '🇪🇸', label: 'Español' },
  { code: 'fr', bcp: 'fr-FR', flag: '🇫🇷', label: 'Français' },
];

export const isMeetingLang = (code) => MEETING_LANGS.some((l) => l.code === code);
export const meetingLang = (code) => MEETING_LANGS.find((l) => l.code === code) || null;

// Citește limba unui participant din metadatele puse în token.
export function participantLang(p) {
  try {
    const m = JSON.parse(p?.metadata || '{}');
    return isMeetingLang(m.lang) ? m.lang : '';
  } catch (e) {
    return '';
  }
}

export function participantIsHost(p) {
  try {
    return !!JSON.parse(p?.metadata || '{}').host;
  } catch (e) {
    return false;
  }
}
