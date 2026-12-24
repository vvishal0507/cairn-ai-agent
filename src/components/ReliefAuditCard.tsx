import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FileDown,
  FileEdit,
  Lock,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import type { LanguageCode, ReliefAuditCardData } from '../shared/types';
import { getUiStrings } from '../shared/i18n';

interface ReliefAuditCardProps {
  data: ReliefAuditCardData;
  language: LanguageCode;
  onToggleEvidence: (evidenceId: string) => void;
  onUpdateNotes: (notes: string) => void;
  onApproveAndDownload: () => void;
  onReject: () => void;
}

export function ReliefAuditCard({
  data,
  language,
  onToggleEvidence,
  onUpdateNotes,
  onApproveAndDownload,
  onReject,
}: ReliefAuditCardProps) {
  const t = getUiStrings(language);
  const [editingNotes, setEditingNotes] = useState(false);

  const isInfoRequest = data.verdict === 'INFO_REQUEST';
  const isApproved = data.approvalStatus === 'APPROVED';
  const isRejected = data.approvalStatus === 'REJECTED';

  const readyCount = data.missingEvidence.filter((e) => e.checked).length;

  return (
    <section
      data-testid="relief-audit-card"
      aria-label={`Disaster Relief Audit ${data.caseId}`}
      className="mt-3 rounded-2xl border border-[#E5E7EB] dark:border-[#262A34] bg-[#FFFFFF] dark:bg-[#161920] overflow-hidden"
    >
      {/* Verdict Header Banner */}
      <div
        className={`px-4 py-3.5 border-b border-[#E5E7EB] dark:border-[#262A34] ${
          isInfoRequest
            ? 'bg-amber-500/8 dark:bg-amber-500/10'
            : 'bg-rose-500/8 dark:bg-rose-500/10'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {isInfoRequest ? (
              <AlertCircle className="w-4 h-4 text-[#D97706] shrink-0" />
            ) : (
              <ShieldAlert className="w-4 h-4 text-[#E11D48] shrink-0" />
            )}
            <span
              data-testid="relief-verdict-badge"
              className={`text-xs font-bold tracking-tight font-mono ${
                isInfoRequest
                  ? 'text-amber-800 dark:text-amber-300'
                  : 'text-rose-800 dark:text-rose-300'
              }`}
            >
              {data.verdictHeadline}
            </span>
          </div>
          <span className="text-xs font-mono text-[#6B7280] dark:text-[#9CA3AF]">
            {data.caseId} · {data.jurisdiction}
          </span>
        </div>
        <p className="mt-1.5 text-xs text-[#374151] dark:text-[#D1D5DB] leading-relaxed">
          {data.verdictExplanation}
        </p>
      </div>

      {/* Metadata & Deadline Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#E5E7EB] dark:divide-[#262A34] border-b border-[#E5E7EB] dark:border-[#262A34] text-xs">
        <div className="px-4 py-2.5">
          <div className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">Issuer / Agency</div>
          <div className="mt-0.5 font-medium text-[#111827] dark:text-[#F3F4F6] truncate">
            {data.issuerName}
          </div>
        </div>
        <div className="px-4 py-2.5">
          <div className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">Policy / Claim Ref</div>
          <div className="mt-0.5 font-mono text-[#111827] dark:text-[#F3F4F6] truncate">
            {data.policyOrClaimRef}
          </div>
        </div>
        <div className="px-4 py-2.5 bg-amber-500/5">
          <div className="flex items-center gap-1 text-[11px] text-amber-800 dark:text-amber-400 font-medium">
            <Clock className="w-3 h-3" />
            Response / Appeal Deadline
          </div>
          <div className="mt-0.5 font-medium text-[#111827] dark:text-[#F3F4F6]">
            {data.deadlineText}
          </div>
        </div>
      </div>

      {/* Clause-by-Clause Table */}
      <div className="p-4 border-b border-[#E5E7EB] dark:border-[#262A34]">
        <h4 className="text-xs font-semibold text-[#111827] dark:text-[#F3F4F6] mb-2.5">
          Clause-by-Clause Audit
        </h4>
        <div className="overflow-x-auto rounded-xl border border-[#E5E7EB] dark:border-[#262A34]">
          <table className="w-full text-start text-xs border-collapse">
            <thead>
              <tr className="bg-[#FAFAFA] dark:bg-[#12151B] border-b border-[#E5E7EB] dark:border-[#262A34] text-[#6B7280] dark:text-[#9CA3AF]">
                <th className="py-2 px-3 font-medium text-start w-[26%]">Clause / Basis</th>
                <th className="py-2 px-3 font-medium text-start w-[32%]">Letter Position</th>
                <th className="py-2 px-3 font-medium text-start w-[42%]">Verified Rebuttal / Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB] dark:divide-[#262A34]">
              {data.clauses.map((row, idx) => (
                <tr key={idx} className="align-top">
                  <td className="py-2.5 px-3 font-medium text-[#111827] dark:text-[#F3F4F6]">
                    {row.clauseRef}
                  </td>
                  <td className="py-2.5 px-3 text-[#4B5563] dark:text-[#9CA3AF]">
                    {row.sourcePosition}
                  </td>
                  <td className="py-2.5 px-3 text-[#111827] dark:text-[#E5E7EB]">
                    {row.verifiedRebuttal}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Interactive Missing Evidence Checklist */}
      <div className="p-4 border-b border-[#E5E7EB] dark:border-[#262A34] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]">
            Missing Evidence Checklist
          </h4>
          <span className="text-xs font-mono tabular-nums text-[#6B7280] dark:text-[#9CA3AF]">
            {readyCount}/{data.missingEvidence.length} ready
          </span>
        </div>
        <div className="space-y-1.5">
          {data.missingEvidence.map((item) => (
            <label
              key={item.id}
              className="flex items-start gap-2.5 p-2 rounded-lg hover:bg-[#FAFAFA] dark:hover:bg-[#1C2029] cursor-pointer transition-colors"
            >
              <input
                type="checkbox"
                checked={item.checked}
                onChange={() => onToggleEvidence(item.id)}
                className="mt-0.5 h-4 w-4 rounded border-[#D1D5DB] text-[#D97706] focus:ring-[#D97706] accent-[#D97706] cursor-pointer"
              />
              <span
                className={`text-xs leading-relaxed ${
                  item.checked
                    ? 'line-through text-[#6B7280] dark:text-[#9CA3AF]'
                    : 'text-[#111827] dark:text-[#E5E7EB]'
                }`}
              >
                {item.label}
                {item.required && (
                  <span className="ms-1.5 text-[11px] font-mono text-amber-700 dark:text-amber-400">
                    (Required)
                  </span>
                )}
              </span>
            </label>
          ))}
        </div>
      </div>

      {/* Editable Claimant Notes (toggled via Edit Notes) */}
      {editingNotes && (
        <div className="px-4 py-3 border-b border-[#E5E7EB] dark:border-[#262A34] bg-[#FAFAFA] dark:bg-[#12151B]">
          <label
            htmlFor={`notes-${data.caseId}`}
            className="block text-xs font-medium text-[#374151] dark:text-[#D1D5DB] mb-1.5"
          >
            Claimant Notes (included verbatim in your approved PDF packet)
          </label>
          <textarea
            id={`notes-${data.caseId}`}
            value={data.userNotes}
            onChange={(e) => onUpdateNotes(e.target.value)}
            rows={3}
            placeholder="Add vehicle parking location, police report reference, timeline, or contact details..."
            className="w-full rounded-xl border border-[#E5E7EB] dark:border-[#262A34] bg-[#FFFFFF] dark:bg-[#161920] px-3 py-2 text-xs text-[#111827] dark:text-gray-100 placeholder:text-[#6B7280] dark:placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[#D97706]/40"
          />
        </div>
      )}

      {/* Human-in-the-Loop Approval Bar */}
      <div className="px-4 py-3.5 bg-[#FAFAFA] dark:bg-[#12151B] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5">
            {isApproved ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                  Human Approved · Claim Packet PDF Unlocked &amp; Downloaded
                </span>
              </>
            ) : isRejected ? (
              <>
                <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                <span className="font-semibold text-rose-700 dark:text-rose-400">
                  Draft Rejected · PDF Export Remains Locked
                </span>
              </>
            ) : (
              <>
                <Lock className="w-3.5 h-3.5 text-[#D97706]" />
                <span className="font-medium text-[#374151] dark:text-[#D1D5DB]">
                  Human-in-the-Loop Gate: PDF export is locked until you verify and approve.
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onApproveAndDownload}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#D97706] hover:bg-[#B45309] text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            <FileDown className="w-3.5 h-3.5" />
            {t.approveDownloadPdf}
          </button>

          <button
            type="button"
            onClick={() => setEditingNotes((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[#FFFFFF] dark:bg-[#161920] border border-[#E5E7EB] dark:border-[#262A34] text-[#111827] dark:text-[#F3F4F6] hover:border-[#D97706]/50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <FileEdit className="w-3.5 h-3.5" />
            {t.editNotes}
          </button>

          {!isRejected && (
            <button
              type="button"
              onClick={onReject}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[#FFFFFF] dark:bg-[#161920] border border-[#E5E7EB] dark:border-[#262A34] text-rose-700 dark:text-rose-400 hover:bg-rose-500/8 transition-colors cursor-pointer whitespace-nowrap"
            >
              <XCircle className="w-3.5 h-3.5" />
              {t.reject}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
