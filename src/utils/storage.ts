import type { ChatSession, LanguageCode, SessionTelemetry } from '../shared/types';

const SESSIONS_KEY = 'cairn_sessions_v1';
const TELEMETRY_KEY = 'cairn_telemetry_v1';
const THEME_KEY = 'cairn_theme_v1';
const LANG_KEY = 'cairn_lang_v1';

export const DEFAULT_TELEMETRY: SessionTelemetry = {
  runsCompleted: 0,
  liveWbgtChecks: 0,
  safetyCheckIns: 0,
  lettersAudited: 0,
  approvedPdfs: 0,
  lastUpdated: null,
};

export function loadSessions(): ChatSession[] {
  try {
    const raw = localStorage.getItem(SESSIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed;
  } catch {
    return [];
  }
}

export function saveSessions(sessions: ChatSession[]): void {
  try {
    localStorage.setItem(SESSIONS_KEY, JSON.stringify(sessions.slice(0, 40)));
  } catch {
    // Ignore storage quota issues gracefully
  }
}

export function loadTelemetry(): SessionTelemetry {
  try {
    const raw = localStorage.getItem(TELEMETRY_KEY);
    if (!raw) return { ...DEFAULT_TELEMETRY };
    const parsed = JSON.parse(raw);
    return {
      runsCompleted: Number(parsed.runsCompleted) || 0,
      liveWbgtChecks: Number(parsed.liveWbgtChecks) || 0,
      safetyCheckIns: Number(parsed.safetyCheckIns) || 0,
      lettersAudited: Number(parsed.lettersAudited) || 0,
      approvedPdfs: Number(parsed.approvedPdfs) || 0,
      lastUpdated: typeof parsed.lastUpdated === 'string' ? parsed.lastUpdated : null,
    };
  } catch {
    return { ...DEFAULT_TELEMETRY };
  }
}

export function incrementTelemetry(
  updates: Partial<Omit<SessionTelemetry, 'lastUpdated'>>
): SessionTelemetry {
  const current = loadTelemetry();
  const next: SessionTelemetry = {
    runsCompleted: current.runsCompleted + (updates.runsCompleted || 0),
    liveWbgtChecks: current.liveWbgtChecks + (updates.liveWbgtChecks || 0),
    safetyCheckIns: current.safetyCheckIns + (updates.safetyCheckIns || 0),
    lettersAudited: current.lettersAudited + (updates.lettersAudited || 0),
    approvedPdfs: current.approvedPdfs + (updates.approvedPdfs || 0),
    lastUpdated: new Date().toISOString(),
  };
  try {
    localStorage.setItem(TELEMETRY_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

export function resetTelemetry(): SessionTelemetry {
  const fresh = { ...DEFAULT_TELEMETRY };
  try {
    localStorage.setItem(TELEMETRY_KEY, JSON.stringify(fresh));
  } catch {
    // Ignore storage errors
  }
  return fresh;
}

export function loadTheme(): 'light' | 'dark' {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Ignore
  }
  return 'light';
}

export function saveTheme(theme: 'light' | 'dark'): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Ignore
  }
}

export function loadLanguage(): LanguageCode {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (saved && ['en', 'ar', 'ta', 'hi', 'ur', 'tl'].includes(saved)) {
      return saved as LanguageCode;
    }
  } catch {
    // Ignore
  }
  return 'en';
}

export function saveLanguage(lang: LanguageCode): void {
  try {
    localStorage.setItem(LANG_KEY, lang);
  } catch {
    // Ignore
  }
}
