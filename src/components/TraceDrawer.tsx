import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  Loader2,
  Lock,
  Square,
  X,
} from 'lucide-react';
import type { LanguageCode, TraceStep } from '../shared/types';
import { getUiStrings } from '../shared/i18n';

interface TraceDrawerProps {
  open: boolean;
  onClose: () => void;
  steps: TraceStep[];
  language: LanguageCode;
  modelUsed?: string;
}

export function TraceDrawer({
  open,
  onClose,
  steps,
  language,
  modelUsed,
}: TraceDrawerProps) {
  const t = getUiStrings(language);
  if (!open) return null;

  const totalLatencyMs = steps.reduce((sum, s) => sum + (s.latencyMs || 0), 0);

  return (
    <>
      <button
        type="button"
        aria-label="Close trace backdrop"
        onClick={onClose}
        className="fixed inset-0 z-30 bg-black/40 backdrop-blur-[1px] lg:hidden"
      />
      <aside
        data-testid="trace-drawer"
        aria-label={t.traceDrawerTitle}
        className="fixed inset-y-0 end-0 z-40 w-[320px] max-w-[88vw] lg:static lg:z-auto lg:w-[320px] shrink-0 border-s border-[#E5E7EB] dark:border-[#262A34] bg-[#FFFFFF] dark:bg-[#161920] flex flex-col"
      >
      <div className="flex items-center justify-between px-4 py-3 border-b border-[#E5E7EB] dark:border-[#262A34]">
        <div className="min-w-0">
          <h2 className="text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]">
            {t.traceDrawerTitle}
          </h2>
          <p dir="ltr" className="text-[11px] font-mono tabular-nums text-[#6B7280] dark:text-[#9CA3AF] truncate text-start">
            {modelUsed || '7-Step Autonomous Pipeline'}
            {totalLatencyMs > 0 ? ` · ${totalLatencyMs}ms` : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Agent Trace Drawer"
          className="p-1.5 rounded-lg text-[#6B7280] hover:text-[#111827] dark:hover:text-[#F3F4F6] hover:bg-[#F3F4F6] dark:hover:bg-[#1F242F] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div dir="ltr" className="flex-1 overflow-y-auto p-4 space-y-3 text-left">
        {steps.length === 0 ? (
          <div className="text-xs text-[#6B7280] dark:text-[#9CA3AF] leading-relaxed">
            Run any heat protection check or disaster relief audit to inspect Cairn’s live 7-step autonomous tool trace and latency timings.
          </div>
        ) : (
          <ol className="space-y-2.5">
            {steps.map((step) => (
              <li
                key={step.id}
                className="rounded-xl border border-[#E5E7EB] dark:border-[#262A34] bg-[#FAFAFA] dark:bg-[#12151B] p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {step.status === 'running' ? (
                      <Loader2 className="w-3.5 h-3.5 text-[#D97706] animate-spin shrink-0" />
                    ) : step.status === 'completed' ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    ) : step.status === 'blocked' ? (
                      <Lock className="w-3.5 h-3.5 text-[#D97706] shrink-0" />
                    ) : step.status === 'stopped' ? (
                      <Square className="w-3 h-3 text-[#6B7280] dark:text-[#9CA3AF] fill-current shrink-0" />
                    ) : step.status === 'error' ? (
                      <AlertTriangle className="w-3.5 h-3.5 text-[#E11D48] shrink-0" />
                    ) : (
                      <Circle className="w-3.5 h-3.5 text-[#9CA3AF] shrink-0" />
                    )}
                    <span className="text-[11px] font-semibold font-mono text-[#111827] dark:text-[#F3F4F6] truncate">
                      {step.index}. {step.label}
                    </span>
                  </div>
                  {step.status === 'stopped' ? (
                    <span
                      data-testid="trace-step-stopped"
                      className="text-[10px] font-mono uppercase text-[#6B7280] dark:text-[#9CA3AF] shrink-0"
                    >
                      stopped
                    </span>
                  ) : typeof step.latencyMs === 'number' ? (
                    <span className="text-[10px] font-mono tabular-nums text-[#6B7280] dark:text-[#9CA3AF] shrink-0">
                      {step.latencyMs}ms
                    </span>
                  ) : null}
                </div>
                <p className="mt-1.5 text-[11px] text-[#4B5563] dark:text-[#9CA3AF] leading-relaxed break-words">
                  {step.detail}
                </p>
              </li>
            ))}
          </ol>
        )}
      </div>
    </aside>
    </>
  );
}
