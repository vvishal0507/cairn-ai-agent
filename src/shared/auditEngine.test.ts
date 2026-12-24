import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeUserRequest,
  detectPiiPatterns,
  extractLocationFromPrompt,
  runDeterministicReliefAudit,
  validateReliefAuditPayload,
} from './auditEngine';
import { DEMO_PRESETS } from './i18n';
import { generateApprovedClaimPdf } from '../utils/pdfGenerator';

test('Request routing separates heat queries from disaster relief audits', () => {
  const heat = analyzeUserRequest(DEMO_PRESETS[0].prompt, 'heat', 'en');
  assert.equal(heat.route, 'HEAT_ACTION');
  assert.equal(heat.extractedLocation, 'Dubai');
  assert.equal(heat.shiftHours, 8);

  const uae = analyzeUserRequest(DEMO_PRESETS[1].prompt, 'relief', 'en');
  assert.equal(uae.route, 'RELIEF_AUDIT');
  assert.equal(uae.jurisdictionHint, 'UAE');

  const fema = analyzeUserRequest(DEMO_PRESETS[2].prompt, 'relief', 'en');
  assert.equal(fema.route, 'RELIEF_AUDIT');
  assert.equal(fema.jurisdictionHint, 'US_FEMA');
});

test('Location extractor handles invalid city test inputs cleanly', () => {
  assert.equal(extractLocationFromPrompt('XyzInvalidCity999'), 'XyzInvalidCity999');
  assert.equal(extractLocationFromPrompt('Check live WBGT in XyzInvalidCity999 today'), 'XyzInvalidCity999');
});

test('FEMA missing-document letter is flagged INFORMATION REQUEST — NOT A FINAL DENIAL', () => {
  const audit = runDeterministicReliefAudit(DEMO_PRESETS[2].prompt, 'en', 'CASE-FEMA-1');
  assert.equal(audit.verdict, 'INFO_REQUEST');
  assert.equal(audit.verdictHeadline, 'INFORMATION REQUEST — NOT A FINAL DENIAL');
  assert.equal(audit.approvalStatus, 'PENDING_HUMAN_APPROVAL');
  assert.ok(audit.missingEvidence.length >= 3);
});

test('UAE flood insurance rejection extracts Chapter 3 clauses and Sanadak escalation', () => {
  const audit = runDeterministicReliefAudit(DEMO_PRESETS[1].prompt, 'en', 'CASE-UAE-1');
  assert.equal(audit.verdict, 'CLAIM_DENIAL');
  assert.equal(audit.verdictHeadline, 'CLAIM DENIAL — APPEALABLE');
  assert.ok(audit.clauses.some((c) => c.clauseRef.includes('Chapter 3, Clause 2')));
  assert.ok(audit.clauses.some((c) => c.clauseRef.includes('Sanadak')));
  assert.equal(audit.approvalStatus, 'PENDING_HUMAN_APPROVAL');
});

test('HITL gate blocks PDF generation until explicitly approved and generates valid PDF once approved', () => {
  const audit = runDeterministicReliefAudit(DEMO_PRESETS[1].prompt, 'en', 'CASE-HITL-1');
  assert.throws(
    () => generateApprovedClaimPdf(audit, '', 'en', false),
    /HUMAN_APPROVAL_REQUIRED/
  );

  const approved = { ...audit, approvalStatus: 'APPROVED' as const, approvedAt: new Date().toISOString() };
  const result = generateApprovedClaimPdf(approved, 'Attached Dubai Police report.', 'en', true);
  assert.ok(result.filename.endsWith('.pdf'));
  assert.ok(result.byteLength > 1000, `Expected real PDF bytes, got ${result.byteLength}`);
});

test('validateReliefAuditPayload always enforces PENDING_HUMAN_APPROVAL lock', () => {
  const fallback = runDeterministicReliefAudit(DEMO_PRESETS[2].prompt, 'en', 'CASE-VAL-1');
  const validated = validateReliefAuditPayload(
    { verdict: 'INFO_REQUEST', approvalStatus: 'APPROVED' },
    fallback
  );
  assert.equal(validated.approvalStatus, 'PENDING_HUMAN_APPROVAL');
});

test('PII detector flags email and Emirates ID patterns', () => {
  const flags = detectPiiPatterns('Contact me at worker@example.com, ID 784-1990-1234567-1');
  assert.ok(flags.includes('email_address'));
  assert.ok(flags.includes('emirates_id'));
});
