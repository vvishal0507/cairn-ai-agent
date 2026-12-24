import { jsPDF } from 'jspdf';
import type { LanguageCode, ReliefAuditCardData } from '../shared/types';
import { LANGUAGES } from '../shared/i18n';

/**
 * HUMAN-IN-THE-LOOP GATED PDF PACKET GENERATOR.
 * Refuses to generate a document unless `explicitlyApproved` is true and
 * `caseData.approvalStatus === 'APPROVED'`.
 */
export function generateApprovedClaimPdf(
  caseData: ReliefAuditCardData,
  userNotes: string,
  language: LanguageCode,
  explicitlyApproved: boolean
): { filename: string; byteLength: number } {
  if (!explicitlyApproved || caseData.approvalStatus !== 'APPROVED') {
    throw new Error(
      'HUMAN_APPROVAL_REQUIRED: PDF generation is locked until the user explicitly approves the packet.'
    );
  }

  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 44;
  const maxWidth = pageWidth - margin * 2;
  let y = 44;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 54) {
      doc.addPage();
      y = 44;
    }
  };

  // Non-legal disclaimer banner
  doc.setFillColor(254, 243, 199); // warm amber-100
  doc.setDrawColor(217, 119, 6); // amber-600
  doc.roundedRect(margin, y, maxWidth, 38, 4, 4, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(146, 64, 14);
  doc.text('IMPORTANT NON-LEGAL DISCLAIMER', margin + 10, y + 14);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(
    'Prepared by Cairn AI assistant & human-reviewed by the claimant. Not legal advice, not an attorney, and not an emergency responder.',
    margin + 10,
    y + 27,
    { maxWidth: maxWidth - 20 }
  );
  y += 54;

  // Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(17, 24, 39);
  doc.text('CAIRN — Verified Claim & Appeal Packet', margin, y);
  y += 18;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(75, 85, 99);
  const generatedAt = new Date().toISOString();
  doc.text(
    `Case ID: ${caseData.caseId}  |  Human Approved: ${caseData.approvedAt || generatedAt}`,
    margin,
    y
  );
  y += 18;

  // Verdict badge bar
  const isInfoReq = caseData.verdict === 'INFO_REQUEST';
  doc.setFillColor(isInfoReq ? 255 : 254, isInfoReq ? 247 : 242, isInfoReq ? 237 : 242);
  doc.setDrawColor(isInfoReq ? 217 : 225, isInfoReq ? 119 : 29, isInfoReq ? 6 : 72);
  doc.roundedRect(margin, y, maxWidth, 34, 4, 4, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(isInfoReq ? 180 : 190, isInfoReq ? 83 : 18, isInfoReq ? 9 : 60);
  doc.text(`AUDIT VERDICT: ${caseData.verdictHeadline}`, margin + 10, y + 21);
  y += 48;

  // Case Metadata block
  const metaRows: Array<[string, string]> = [
    ['Jurisdiction', caseData.jurisdiction],
    ['Issuer / Agency', caseData.issuerName],
    ['Policy / Claim Ref', caseData.policyOrClaimRef],
    ['Response Deadline', caseData.deadlineText],
  ];

  doc.setFontSize(9.5);
  for (const [k, v] of metaRows) {
    ensureSpace(18);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(55, 65, 81);
    doc.text(`${k}:`, margin, y);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(17, 24, 39);
    const wrapped = doc.splitTextToSize(v, maxWidth - 115);
    doc.text(wrapped, margin + 115, y);
    y += Math.max(15, wrapped.length * 12 + 3);
  }
  y += 8;

  // Section helper
  const drawSectionHeader = (title: string) => {
    ensureSpace(28);
    doc.setDrawColor(229, 231, 235);
    doc.line(margin, y, pageWidth - margin, y);
    y += 16;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(17, 24, 39);
    doc.text(title, margin, y);
    y += 14;
  };

  // Case Summary
  drawSectionHeader('1. Executive Summary & Bilingual Overview');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(31, 41, 55);
  const summaryLines = doc.splitTextToSize(caseData.bilingualSummaryEn, maxWidth);
  ensureSpace(summaryLines.length * 13 + 8);
  doc.text(summaryLines, margin, y);
  y += summaryLines.length * 13 + 8;

  const langMeta = LANGUAGES.find((l) => l.code === language);
  if (language !== 'en' && caseData.bilingualSummaryLocal) {
    // Note: Standard built-in Helvetica in jsPDF covers Latin scripts cleanly.
    // For non-Latin scripts we record the selected language note alongside UTF-8 text.
    const hasNonLatin = /[^\u0000-\u00FF]/.test(caseData.bilingualSummaryLocal);
    const localLabel = `Claimant Language (${langMeta?.nativeLabel || language}):`;
    ensureSpace(28);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text(localLabel, margin, y);
    y += 12;
    doc.setFont('helvetica', 'normal');
    const localDisplay = hasNonLatin
      ? `Multilingual guidance reviewed in ${langMeta?.label || language} within Cairn workspace (English official submission text above).`
      : caseData.bilingualSummaryLocal;
    const localLines = doc.splitTextToSize(localDisplay, maxWidth);
    doc.text(localLines, margin, y);
    y += localLines.length * 12 + 8;
  }

  // Clause-by-Clause Rebuttal Points
  drawSectionHeader('2. Clause-by-Clause Review & Rebuttal Points');
  for (let i = 0; i < caseData.clauses.length; i++) {
    const clause = caseData.clauses[i];
    const posLines = doc.splitTextToSize(`Position Cited: ${clause.sourcePosition}`, maxWidth - 12);
    const rebLines = doc.splitTextToSize(`Verified Rebuttal: ${clause.verifiedRebuttal}`, maxWidth - 12);
    const blockHeight = 16 + posLines.length * 12 + rebLines.length * 12 + 12;
    ensureSpace(blockHeight);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(17, 24, 39);
    doc.text(`${i + 1}. ${clause.clauseRef}`, margin, y);
    y += 13;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(75, 85, 99);
    doc.text(posLines, margin + 10, y);
    y += posLines.length * 12 + 4;

    doc.setTextColor(17, 24, 39);
    doc.text(rebLines, margin + 10, y);
    y += rebLines.length * 12 + 10;
  }

  // Missing Evidence Checklist
  drawSectionHeader('3. Supporting Evidence Checklist');
  doc.setFontSize(9.5);
  for (const item of caseData.missingEvidence) {
    const statusMark = item.checked ? '[X] READY' : '[ ] PENDING';
    const reqMark = item.required ? '(Required)' : '(Recommended)';
    const lines = doc.splitTextToSize(`${statusMark}  ${item.label} ${reqMark}`, maxWidth);
    ensureSpace(lines.length * 13 + 4);
    doc.setFont('helvetica', item.checked ? 'bold' : 'normal');
    doc.setTextColor(item.checked ? 5 : 55, item.checked ? 150 : 65, item.checked ? 105 : 81);
    doc.text(lines, margin, y);
    y += lines.length * 13 + 4;
  }

  // Action Plan
  drawSectionHeader('4. Recommended Submission Steps');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(31, 41, 55);
  caseData.nextSteps.forEach((step, idx) => {
    const lines = doc.splitTextToSize(`${idx + 1}. ${step}`, maxWidth);
    ensureSpace(lines.length * 13 + 4);
    doc.text(lines, margin, y);
    y += lines.length * 13 + 4;
  });

  // Claimant Notes
  const trimmedNotes = userNotes.trim();
  if (trimmedNotes) {
    drawSectionHeader('5. Claimant Notes & Additions');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(17, 24, 39);
    const noteLines = doc.splitTextToSize(trimmedNotes, maxWidth);
    ensureSpace(noteLines.length * 13 + 10);
    doc.text(noteLines, margin, y);
    y += noteLines.length * 13 + 10;
  }

  // Footer on every page
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(107, 114, 128);
    doc.text(
      `Cairn Autonomous Relief Audit Packet  ·  Human-Approved ${caseData.caseId}  ·  Page ${p} of ${totalPages}`,
      margin,
      pageHeight - 24
    );
  }

  const safeId = caseData.caseId.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 24) || 'packet';
  const filename = `cairn-appeal-packet-${safeId}.pdf`;
  const arrayBuffer = doc.output('arraybuffer');

  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    doc.save(filename);
  }

  return { filename, byteLength: arrayBuffer.byteLength };
}
