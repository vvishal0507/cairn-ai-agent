import { useState } from 'react';
import {
  BarChart3,
  FileSearch,
  Moon,
  PanelLeftClose,
  Plus,
  Search,
  Sun,
  Thermometer,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ChatSession,
  HealthStatus,
  LanguageCode,
  WorkspaceMode,
} from '../shared/types';
import { getUiStrings, LANGUAGES } from '../shared/i18n';
import { CairnLogo } from './CairnLogo';

interface SidebarProps {
  openDesktop: boolean;
  openMobile: boolean;
  onCollapseDesktop: () => void;
  onCloseMobile: () => void;
  sessions: ChatSession[];
  activeSessionId: string | null;
  mode: WorkspaceMode;
  language: LanguageCode;
  theme: 'light' | 'dark';
  health: HealthStatus;
  onNewSession: () => void;
  onSelectSession: (id: string) => void;
  onDeleteSession: (id: string) => void;
  onChangeMode: (mode: WorkspaceMode) => void;
  onChangeLanguage: (lang: LanguageCode) => void;
  onToggleTheme: () => void;
  onOpenImpactModal: () => void;
}

export function Sidebar({
  openDesktop,
  openMobile,
  onCollapseDesktop,
  onCloseMobile,
  sessions,
  activeSessionId,
  mode,
  language,
  theme,
  health,
  onNewSession,
  onSelectSession,
  onDeleteSession,
  onChangeMode,
  onChangeLanguage,
  onToggleTheme,
  onOpenImpactModal,
}: SidebarProps) {
  const t = getUiStrings(language);
  const [searchQuery, setSearchQuery] = useState('');

  const filteredSessions = sessions.filter((s) =>
    s.title.toLowerCase().includes(searchQuery.trim().toLowerCase())
  );

  const renderSidebarBody = (isMobile: boolean) => (
    <div className="flex h-full flex-col bg-[#FFFFFF] dark:bg-[#161920] border-e border-[#E5E7EB] dark:border-[#262A34] text-[#111827] dark:text-[#F3F4F6] w-[260px]">
      {/* Brand Row */}
      <div className="flex items-center justify-between px-4 py-3.5 border-b border-[#E5E7EB] dark:border-[#262A34]">
        <div className="flex items-center gap-2.5 min-w-0">
          <CairnLogo size={24} className="shrink-0" />
          <span className="text-sm font-semibold tracking-tight whitespace-nowrap">Cairn</span>
        </div>
        <button
          type="button"
          onClick={isMobile ? onCloseMobile : onCollapseDesktop}
          aria-label={isMobile ? 'Close navigation drawer' : 'Collapse sidebar'}
          className="p-1.5 rounded-lg text-[#6B7280] hover:text-[#111827] dark:hover:text-[#F3F4F6] hover:bg-[#F3F4F6] dark:hover:bg-[#1F242F] cursor-pointer"
        >
          {isMobile ? <X className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
        </button>
      </div>

      {/* Primary CTA + Workspace Mode Selector */}
      <div className="p-3 space-y-2.5 border-b border-[#E5E7EB] dark:border-[#262A34]">
        <button
          type="button"
          onClick={() => {
            onNewSession();
            onCloseMobile();
          }}
          className="w-full flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#D97706] hover:bg-[#B45309] text-white transition-colors cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4 shrink-0" />
          {t.newSession}
        </button>

        <div
          role="group"
          aria-label="Workspace Mode"
          className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#FAFAFA] dark:bg-[#0F1115] border border-[#E5E7EB] dark:border-[#262A34]"
        >
          <button
            type="button"
            onClick={() => onChangeMode('heat')}
            aria-pressed={mode === 'heat'}
            title={t.modeHeat}
            className={`min-w-0 overflow-hidden flex items-center justify-center gap-1 px-1.5 py-1.5 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
              mode === 'heat'
                ? 'bg-[#FFFFFF] dark:bg-[#1E222B] text-[#111827] dark:text-[#F3F4F6] shadow-xs'
                : 'text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#111827] dark:hover:text-[#F3F4F6]'
            }`}
          >
            <Thermometer className="w-3 h-3 shrink-0 text-[#D97706]" />
            <span className="min-w-0 truncate">{t.modeHeat}</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeMode('relief')}
            aria-pressed={mode === 'relief'}
            title={t.modeRelief}
            className={`min-w-0 overflow-hidden flex items-center justify-center gap-1 px-1.5 py-1.5 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
              mode === 'relief'
                ? 'bg-[#FFFFFF] dark:bg-[#1E222B] text-[#111827] dark:text-[#F3F4F6] shadow-xs'
                : 'text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#111827] dark:hover:text-[#F3F4F6]'
            }`}
          >
            <FileSearch className="w-3 h-3 shrink-0 text-[#D97706]" />
            <span className="min-w-0 truncate">{t.modeRelief}</span>
          </button>
        </div>
      </div>

      {/* Session Search & List */}
      <div className="flex-1 flex flex-col min-h-0 p-3">
        <div className="relative mb-2.5">
          <Search className="w-3.5 h-3.5 text-[#9CA3AF] absolute start-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.searchSessions}
            aria-label={t.searchSessions}
            className="w-full ps-8 pe-2.5 py-1.5 rounded-lg text-xs bg-[#FAFAFA] dark:bg-[#0F1115] border border-[#E5E7EB] dark:border-[#262A34] text-[#111827] dark:text-[#F3F4F6] placeholder:text-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#D97706]/40"
          />
        </div>

        <div className="text-[11px] font-medium text-[#6B7280] dark:text-[#9CA3AF] px-1 mb-1.5">
          {t.recentSessions}
        </div>

        <div className="flex-1 overflow-y-auto space-y-1">
          {filteredSessions.length === 0 ? (
            <p className="px-2 py-4 text-xs text-[#9CA3AF] text-center">{t.noSessions}</p>
          ) : (
            filteredSessions.map((session) => {
              const isActive = session.id === activeSessionId;
              return (
                <div
                  key={session.id}
                  className={`group flex items-center gap-1 rounded-lg transition-colors ${
                    isActive
                      ? 'bg-[#F3F4F6] dark:bg-[#1F242F]'
                      : 'hover:bg-[#FAFAFA] dark:hover:bg-[#1A1E27]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectSession(session.id);
                      onCloseMobile();
                    }}
                    className="flex-1 min-w-0 text-start px-2.5 py-2 cursor-pointer"
                  >
                    <div className="text-xs font-medium text-[#111827] dark:text-[#F3F4F6] truncate">
                      {session.title}
                    </div>
                    <div className="text-[10px] font-mono text-[#6B7280] dark:text-[#9CA3AF] truncate">
                      {session.mode === 'heat' ? 'WBGT' : 'Audit'} ·{' '}
                      {new Date(session.updatedAt).toLocaleDateString()}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteSession(session.id)}
                    aria-label={`Delete session ${session.title}`}
                    className="p-1.5 me-1 rounded-md text-[#9CA3AF] hover:text-rose-600 dark:hover:text-rose-400 opacity-70 group-hover:opacity-100 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Bottom Controls */}
      <div className="p-3 border-t border-[#E5E7EB] dark:border-[#262A34] space-y-2 text-xs">
        <div className="flex items-center gap-2">
          <label htmlFor="sidebar-lang" className="sr-only">
            Language
          </label>
          <select
            id="sidebar-lang"
            value={language}
            onChange={(e) => onChangeLanguage(e.target.value as LanguageCode)}
            aria-label="Sidebar language selector"
            className="flex-1 min-w-0 rounded-lg border border-[#E5E7EB] dark:border-[#262A34] bg-[#FAFAFA] dark:bg-[#0F1115] px-2 py-1.5 text-xs text-[#111827] dark:text-[#F3F4F6] focus:outline-none focus:ring-2 focus:ring-[#D97706]/40 cursor-pointer"
          >
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.label} — {l.nativeLabel}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'light' ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#262A34] bg-[#FAFAFA] dark:bg-[#0F1115] text-[#111827] dark:text-[#F3F4F6] hover:border-[#D97706]/50 cursor-pointer whitespace-nowrap shrink-0"
          >
            {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            <span>{theme === 'light' ? t.darkMode : t.lightMode}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            onOpenImpactModal();
            onCloseMobile();
          }}
          className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[#FAFAFA] dark:hover:bg-[#1A1E27] text-[#374151] dark:text-[#D1D5DB] transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-2 font-medium whitespace-nowrap">
            <BarChart3 className="w-3.5 h-3.5 text-[#D97706] shrink-0" />
            {t.impactTrigger}
          </span>
        </button>

        <div
          data-testid="connection-status"
          className="flex items-start gap-2 px-2.5 pt-0.5 text-[11px] font-mono leading-snug text-[#6B7280] dark:text-[#9CA3AF]"
        >
          <span
            className={`w-2 h-2 mt-1 rounded-full shrink-0 ${
              health.geminiConfigured ? 'bg-emerald-500' : 'bg-amber-500'
            }`}
            aria-hidden="true"
          />
          <span className="min-w-0 break-words">
            {health.geminiConfigured ? t.geminiConnected : t.demoFallback}
          </span>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Collapsible Sidebar */}
      {openDesktop && <aside className="hidden lg:flex h-full shrink-0">{renderSidebarBody(false)}</aside>}

      {/* Mobile Slide-Over Drawer */}
      {openMobile && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <button
            type="button"
            aria-label="Close navigation backdrop"
            onClick={onCloseMobile}
            className="fixed inset-0 bg-black/40 backdrop-blur-[1px]"
          />
          <aside className="relative z-10 h-full">{renderSidebarBody(true)}</aside>
        </div>
      )}
    </>
  );
}
