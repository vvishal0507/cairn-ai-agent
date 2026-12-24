import { Activity, Menu, PanelLeftOpen } from 'lucide-react';
import type { HealthStatus, LanguageCode, WorkspaceMode } from '../shared/types';
import { getUiStrings, LANGUAGES } from '../shared/i18n';

interface TopBarProps {
  sidebarOpenDesktop: boolean;
  onOpenSidebarDesktop: () => void;
  onOpenSidebarMobile: () => void;
  mode: WorkspaceMode;
  language: LanguageCode;
  onChangeLanguage: (lang: LanguageCode) => void;
  health: HealthStatus;
  lastModelUsed?: string;
  traceOpen: boolean;
  onToggleTrace: () => void;
  traceCount: number;
}

export function TopBar({
  sidebarOpenDesktop,
  onOpenSidebarDesktop,
  onOpenSidebarMobile,
  mode,
  language,
  onChangeLanguage,
  health,
  lastModelUsed,
  traceOpen,
  onToggleTrace,
  traceCount,
}: TopBarProps) {
  const t = getUiStrings(language);
  const modelDisplay =
    lastModelUsed || (health.geminiConfigured ? health.model : t.demoFallbackShort);

  return (
    <header className="sticky top-0 z-20 flex items-center justify-between gap-3 px-4 py-2.5 border-b border-[#E5E7EB] dark:border-[#262A34] bg-[#FAFAFA]/90 dark:bg-[#0F1115]/90 backdrop-blur-sm">
      {/* Left Zone: Sidebar toggle + active mode */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onOpenSidebarMobile}
          aria-label="Open navigation menu"
          className="lg:hidden p-1.5 rounded-lg text-[#4B5563] dark:text-[#9CA3AF] hover:bg-[#E5E7EB]/60 dark:hover:bg-[#1F242F] cursor-pointer"
        >
          <Menu className="w-4 h-4" />
        </button>

        {!sidebarOpenDesktop && (
          <button
            type="button"
            onClick={onOpenSidebarDesktop}
            aria-label="Expand sidebar"
            className="hidden lg:inline-flex p-1.5 rounded-lg text-[#4B5563] dark:text-[#9CA3AF] hover:bg-[#E5E7EB]/60 dark:hover:bg-[#1F242F] cursor-pointer"
          >
            <PanelLeftOpen className="w-4 h-4" />
          </button>
        )}

        <div className="flex items-center gap-2 min-w-0 text-xs">
          <span className="font-semibold text-[#111827] dark:text-[#F3F4F6] whitespace-nowrap">
            {mode === 'heat' ? t.modeHeat : t.modeRelief}
          </span>
          <span className="text-[#9CA3AF] hidden sm:inline" aria-hidden="true">
            ·
          </span>
          <span className="hidden sm:inline font-mono text-[11px] text-[#6B7280] dark:text-[#9CA3AF] truncate max-w-[180px]">
            {modelDisplay}
          </span>
        </div>
      </div>

      {/* Right Zone: Compact Language Switcher + Agent Trace Toggle */}
      <div className="flex items-center gap-2 shrink-0">
        <div
          role="group"
          aria-label="Language switcher"
          className="hidden md:flex items-center rounded-lg border border-[#E5E7EB] dark:border-[#262A34] bg-[#FFFFFF] dark:bg-[#161920] p-0.5"
        >
          {LANGUAGES.map((lang) => (
            <button
              key={lang.code}
              type="button"
              onClick={() => onChangeLanguage(lang.code)}
              aria-pressed={language === lang.code}
              className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                language === lang.code
                  ? 'bg-[#111827] dark:bg-[#F3F4F6] text-white dark:text-[#111827]'
                  : 'text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#111827] dark:hover:text-[#F3F4F6]'
              }`}
            >
              {lang.label}
            </button>
          ))}
        </div>

        {/* Compact select for small screens */}
        <select
          value={language}
          onChange={(e) => onChangeLanguage(e.target.value as LanguageCode)}
          aria-label="Top bar language selector"
          className="md:hidden rounded-lg border border-[#E5E7EB] dark:border-[#262A34] bg-[#FFFFFF] dark:bg-[#161920] px-2 py-1 text-[11px] text-[#111827] dark:text-[#F3F4F6]"
        >
          {LANGUAGES.map((lang) => (
            <option key={lang.code} value={lang.code}>
              {lang.label}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={onToggleTrace}
          aria-expanded={traceOpen}
          aria-label="Toggle Agent Trace Drawer"
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
            traceOpen
              ? 'border-[#D97706] bg-amber-500/10 text-amber-800 dark:text-amber-300'
              : 'border-[#E5E7EB] dark:border-[#262A34] bg-[#FFFFFF] dark:bg-[#161920] text-[#374151] dark:text-[#D1D5DB] hover:border-[#D97706]/50'
          }`}
        >
          <Activity className="w-3.5 h-3.5 text-[#D97706]" />
          <span className="hidden sm:inline">{t.traceDrawerTitle}</span>
          {traceCount > 0 && (
            <span className="font-mono text-[10px] tabular-nums opacity-80">({traceCount})</span>
          )}
        </button>
      </div>
    </header>
  );
}
