import { RotateCcw, ShieldCheck, X } from 'lucide-react';
import type { SessionTelemetry } from '../shared/types';

interface ImpactModalProps {
  open: boolean;
  onClose: () => void;
  telemetry: SessionTelemetry;
  onResetTelemetry: () => void;
}

const RESEARCH_BENCHMARKS = [
  {
    source: 'ILO (2026)',
    metric: '2.41 billion workers globally',
    detail:
      'Exposed to excessive occupational heat; 9 of 10 excessive-heat exposures occur outside officially declared heatwaves.',
  },
  {
    source: 'UNDRR / WMO (2026)',
    metric: '< 46% of countries',
    detail:
      'Operate complete 4-pillar multi-hazard early-warning systems connecting risk knowledge to last-mile action.',
  },
  {
    source: 'US GAO-26-108154 (2026)',
    metric: 'FEMA Info Requests vs. Denials',
    detail:
      'Disaster survivors routinely mistake FEMA missing-documentation letters (occupancy/insurance proof) for final denials and abandon eligible relief.',
  },
  {
    source: 'Swiss Re (2025) & Guy Carpenter (2025)',
    metric: 'Post-Flood Protection & Claim Dispute Gap',
    detail:
      'Severe convective storms and urban flash floods (including UAE April 2024 floods) leave major insured/uninsured recovery bottlenecks and disputed motor/property rejections.',
  },
];

export function ImpactModal({
  open,
  onClose,
  telemetry,
  onResetTelemetry,
}: ImpactModalProps) {
  if (!open) return null;

  const liveCounts = [
    { label: 'Agent Runs Completed', value: telemetry.runsCompleted },
    { label: 'Live WBGT Checks', value: telemetry.liveWbgtChecks },
    { label: 'Safety Check-Ins Logged', value: telemetry.safetyCheckIns },
    { label: 'Relief Letters Audited', value: telemetry.lettersAudited },
    { label: 'Human-Approved PDFs', value: telemetry.approvedPdfs },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Impact and Verification"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-2xl border border-[#E5E7EB] dark:border-[#262A34] bg-[#FFFFFF] dark:bg-[#161920] shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#E5E7EB] dark:border-[#262A34]">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#D97706]" />
            <h2 className="text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
              Impact &amp; Verification
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Impact and Verification modal"
            className="p-1.5 rounded-lg text-[#6B7280] hover:text-[#111827] dark:hover:text-[#F3F4F6] hover:bg-[#F3F4F6] dark:hover:bg-[#1F242F] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-6">
          {/* Section 1: Live Session Telemetry (strictly real localStorage counts) */}
          <section aria-label="Live Session Telemetry" className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]">
                  1. Live Session Telemetry (This Browser Only)
                </h3>
                <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                  Real counters stored locally in your browser via localStorage — never fabricated.
                </p>
              </div>
              <button
                type="button"
                onClick={onResetTelemetry}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium border border-[#E5E7EB] dark:border-[#262A34] text-[#6B7280] hover:text-[#111827] dark:hover:text-[#F3F4F6] cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {liveCounts.map((item) => (
                <div
                  key={item.label}
                  className="rounded-xl border border-[#E5E7EB] dark:border-[#262A34] bg-[#FAFAFA] dark:bg-[#12151B] p-3"
                >
                  <div className="text-xl font-bold font-mono tabular-nums text-[#111827] dark:text-[#F3F4F6]">
                    {item.value}
                  </div>
                  <div className="mt-1 text-[11px] text-[#6B7280] dark:text-[#9CA3AF] leading-snug">
                    {item.label}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Section 2: Verified Global Research Context */}
          <section aria-label="Verified Global Research Context" className="space-y-3">
            <div>
              <h3 className="text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]">
                2. Verified Global Research Context (External Benchmarks)
              </h3>
              <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                Published global baseline research motivating Cairn’s mission — clearly separated from session metrics above.
              </p>
            </div>

            <div className="divide-y divide-[#E5E7EB] dark:divide-[#262A34] rounded-xl border border-[#E5E7EB] dark:border-[#262A34]">
              {RESEARCH_BENCHMARKS.map((row) => (
                <div key={row.source} className="p-3.5 text-xs space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[#111827] dark:text-[#F3F4F6]">
                      {row.metric}
                    </span>
                    <span className="font-mono text-[11px] text-[#D97706]">{row.source}</span>
                  </div>
                  <p className="text-[#4B5563] dark:text-[#9CA3AF] leading-relaxed">{row.detail}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
