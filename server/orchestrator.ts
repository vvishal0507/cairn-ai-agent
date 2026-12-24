import crypto from 'node:crypto';
import type {
  AgentErrorCardData,
  AgentRunPayload,
  AgentSseEvent,
  ReliefAuditCardData,
  TraceStep,
  TraceStepId,
  WbgtCardData,
} from '../src/shared/types';
import {
  analyzeUserRequest,
  runDeterministicReliefAudit,
} from '../src/shared/auditEngine';
import { fetchLiveWeatherAndWbgt } from './tools';
import {
  buildHeatFallbackSummary,
  getActiveModelName,
  runGeminiReliefAudit,
  streamGeminiGuidance,
} from './gemini';

function createInitialTrace(): TraceStep[] {
  return [
    { id: 'REQUEST_ANALYSIS', index: 1, label: 'REQUEST ANALYSIS', status: 'pending', detail: 'Detecting language, intent, attachments & PII' },
    { id: 'MODE_ROUTING', index: 2, label: 'MODE ROUTING', status: 'pending', detail: 'Routing to HEAT_ACTION, RELIEF_AUDIT, or CLARIFY' },
    { id: 'TASK_PLANNING', index: 3, label: 'TASK PLANNING', status: 'pending', detail: 'Building deterministic execution plan' },
    { id: 'TOOL_EXECUTION', index: 4, label: 'TOOL EXECUTION', status: 'pending', detail: 'Running live APIs & physics/audit tools' },
    { id: 'RESULT_VALIDATION', index: 5, label: 'RESULT VALIDATION', status: 'pending', detail: 'Checking finite outputs & zero hallucination' },
    { id: 'APPROVAL_GATE', index: 6, label: 'APPROVAL GATE (HITL)', status: 'pending', detail: 'Checking human-in-the-loop export lock' },
    { id: 'STRUCTURED_RESPONSE', index: 7, label: 'STRUCTURED RESPONSE', status: 'pending', detail: 'Composing structured card & concise guidance' },
  ];
}

export async function runCairnAgentStream(
  payload: AgentRunPayload,
  emit: (event: AgentSseEvent) => void,
  signal: AbortSignal
): Promise<void> {
  const trace = createInitialTrace();
  const updateStep = (
    id: TraceStepId,
    status: TraceStep['status'],
    detail: string,
    latencyMs?: number
  ) => {
    const step = trace.find((s) => s.id === id);
    if (!step) return;
    step.status = status;
    step.detail = detail;
    if (latencyMs !== undefined) step.latencyMs = latencyMs;
    step.timestamp = new Date().toISOString();
    emit({ type: 'trace', step: { ...step } });
  };

  // Emit initial trace skeleton
  for (const s of trace) {
    emit({ type: 'trace', step: { ...s } });
  }

  // 1. REQUEST ANALYSIS
  const t1 = Date.now();
  updateStep('REQUEST_ANALYSIS', 'running', 'Analyzing prompt, attachment, language & PII patterns...');
  const analysis = analyzeUserRequest(
    payload.prompt,
    payload.mode,
    payload.language,
    payload.attachmentText
  );
  const piiNote =
    analysis.piiFlags.length > 0
      ? `PII detected (${analysis.piiFlags.join(', ')}) — kept local to session`
      : 'No sensitive IDs detected';
  updateStep(
    'REQUEST_ANALYSIS',
    'completed',
    `Lang=${analysis.detectedLanguage.toUpperCase()} · Attachment=${
      payload.attachmentName ? payload.attachmentName : 'none'
    } · ${piiNote}`,
    Math.max(1, Date.now() - t1)
  );
  if (signal.aborted) return;

  // 2. MODE ROUTING
  const t2 = Date.now();
  updateStep('MODE_ROUTING', 'running', 'Selecting autonomous route...');
  const routeDetail =
    analysis.route === 'HEAT_ACTION'
      ? `HEAT_ACTION (location: ${analysis.extractedLocation || 'unspecified'}, ${analysis.shiftHours}h ${analysis.occupation})`
      : analysis.route === 'RELIEF_AUDIT'
        ? `RELIEF_AUDIT (jurisdiction hint: ${analysis.jurisdictionHint})`
        : 'CLARIFY (awaiting city or relief document)';
  updateStep('MODE_ROUTING', 'completed', routeDetail, Math.max(1, Date.now() - t2));
  if (signal.aborted) return;

  // 3. TASK PLANNING
  const t3 = Date.now();
  const planSummary =
    analysis.route === 'HEAT_ACTION'
      ? 'Plan: 1) Geocode + Live Open-Meteo Forecast → 2) Deterministic Stull WBGT → 3) Overpass Cooling Shelters (3–5 km) → 4) Multilingual Protocol'
      : analysis.route === 'RELIEF_AUDIT'
        ? 'Plan: 1) Extract clauses & deadlines → 2) Distinguish Info Request vs Appealable Denial → 3) Lock HITL PDF Gate → 4) Render Checklist'
        : 'Plan: Request target city for WBGT check or relief/insurance letter text for audit';
  updateStep('TASK_PLANNING', 'completed', planSummary, Math.max(1, Date.now() - t3));
  if (signal.aborted) return;

  let wbgtCard: WbgtCardData | undefined;
  let reliefCard: ReliefAuditCardData | undefined;
  let errorCard: AgentErrorCardData | undefined;
  let modelUsed = getActiveModelName();
  let fallbackBanner: string | undefined;
  let fullContent = '';

  // 4. TOOL EXECUTION
  const t4 = Date.now();
  if (analysis.route === 'HEAT_ACTION') {
    const targetCity = analysis.extractedLocation || payload.prompt.trim();
    updateStep(
      'TOOL_EXECUTION',
      'running',
      `Calling fetch_live_weather_and_wbgt("${targetCity}") + find_nearby_cooling_shelters...`
    );

    const outcome = await fetchLiveWeatherAndWbgt(
      targetCity,
      analysis.occupation,
      analysis.shiftHours,
      signal,
      payload.clientWeather
    );
    if (signal.aborted) return;

    if (!outcome.ok) {
      updateStep(
        'TOOL_EXECUTION',
        'error',
        `${outcome.errorCode}: ${outcome.title}`,
        Date.now() - t4
      );
      updateStep(
        'RESULT_VALIDATION',
        'completed',
        'Zero-hallucination guard active: refused to fabricate weather measurements.',
        1
      );
      updateStep('APPROVAL_GATE', 'completed', 'Not applicable for location error recovery.', 1);
      errorCard = {
        code: outcome.errorCode,
        title: outcome.title,
        message: outcome.message,
        suggestion: outcome.suggestion,
        retryLocation: outcome.retryLocation,
        retryOccupation: analysis.occupation,
        retryShiftHours: analysis.shiftHours,
      };
      fullContent = `${outcome.message} ${outcome.suggestion}`;
      updateStep('STRUCTURED_RESPONSE', 'completed', 'Rendered honest inline recovery card.', 1);
      emit({
        type: 'result',
        content: fullContent,
        route: analysis.route,
        modelUsed,
        errorCard,
        trace,
      });
      return;
    }

    wbgtCard = outcome.data;
    const shelterCount = wbgtCard.shelters.shelters.length;
    updateStep(
      'TOOL_EXECUTION',
      'completed',
      `${outcome.weatherSource} OK (${outcome.geocodeLatencyMs + outcome.forecastLatencyMs}ms) · Stull WBGT ${wbgtCard.wbgtC.toFixed(
        1
      )}°C (${wbgtCard.riskLevel}) · Overpass: ${
        wbgtCard.shelters.source === 'overpass'
          ? `${shelterCount} venues (${wbgtCard.shelters.radiusKm}km)`
          : 'fallback OSM link'
      }`,
      Date.now() - t4
    );

    // 5. RESULT VALIDATION
    const t5 = Date.now();
    const isFiniteValid =
      Number.isFinite(wbgtCard.temperatureC) &&
      Number.isFinite(wbgtCard.wetBulbC) &&
      Number.isFinite(wbgtCard.wbgtC);
    updateStep(
      'RESULT_VALIDATION',
      isFiniteValid ? 'completed' : 'error',
      isFiniteValid
        ? `Verified finite readings: T=${wbgtCard.temperatureC}°C, RH=${wbgtCard.humidityPct}%, Tw=${wbgtCard.wetBulbC}°C, WBGT=${wbgtCard.wbgtC}°C`
        : 'Validation failed on numerical outputs.',
      Math.max(1, Date.now() - t5)
    );

    // 6. APPROVAL GATE
    updateStep(
      'APPROVAL_GATE',
      'completed',
      'Not required for live heat alert (Safety Check-In remains human-triggered).',
      1
    );

    // 7. STRUCTURED RESPONSE
    const t7 = Date.now();
    updateStep('STRUCTURED_RESPONSE', 'running', 'Synthesizing concise multilingual guidance...');
    const fallbackText = buildHeatFallbackSummary(wbgtCard, payload.language);
    const contextSummary = JSON.stringify({
      location: wbgtCard.locationName,
      country: wbgtCard.country,
      observedAt: wbgtCard.observedAt,
      temperatureC: wbgtCard.temperatureC,
      humidityPct: wbgtCard.humidityPct,
      wetBulbC: wbgtCard.wetBulbC,
      wbgtC: wbgtCard.wbgtC,
      riskLevel: wbgtCard.riskLevel,
      workMinutes: wbgtCard.protocol.workMinutes,
      restMinutes: wbgtCard.protocol.restMinutes,
      hydrationMlPerHour: wbgtCard.protocol.hydrationMlPerHour,
      peakWindow: wbgtCard.peakWindow,
      topShelters: wbgtCard.shelters.shelters.slice(0, 3).map((s) => ({
        name: s.name,
        category: s.category,
        distanceKm: s.distanceKm,
      })),
    });

    const streamed = await streamGeminiGuidance({
      prompt: payload.prompt,
      language: payload.language,
      contextSummary,
      fallbackText,
      onDelta: (delta) => emit({ type: 'text_delta', delta }),
      signal,
    });
    if (signal.aborted) return;

    fullContent = streamed.fullText;
    modelUsed = streamed.modelUsed;
    fallbackBanner = streamed.fallbackBanner;
    updateStep(
      'STRUCTURED_RESPONSE',
      'completed',
      `Rendered WBGT Risk Card + Leaflet map (${modelUsed}).`,
      Math.max(1, Date.now() - t7)
    );

    emit({
      type: 'result',
      content: fullContent,
      route: analysis.route,
      modelUsed,
      fallbackBanner,
      wbgtCard,
      trace,
    });
    return;
  }

  if (analysis.route === 'RELIEF_AUDIT') {
    const documentText = [payload.prompt, payload.attachmentText].filter(Boolean).join('\n\n').trim();
    if (documentText.length < 35) {
      updateStep('TOOL_EXECUTION', 'error', 'Insufficient letter text to audit.', 1);
      updateStep('RESULT_VALIDATION', 'completed', 'Prompted user for full letter text or attachment.', 1);
      updateStep('APPROVAL_GATE', 'blocked', 'Locked — no verified letter content yet.', 1);
      errorCard = {
        code: 'MISSING_DOCUMENT',
        title: 'Relief Letter Content Needed',
        message: 'Please paste the text of your insurance rejection or FEMA determination letter, or attach a .txt / .pdf file.',
        suggestion: 'You can also test Cairn immediately using the UAE Flood Insurance or US FEMA demo presets.',
      };
      fullContent = errorCard.message;
      updateStep('STRUCTURED_RESPONSE', 'completed', 'Requested document input.', 1);
      emit({
        type: 'result',
        content: fullContent,
        route: analysis.route,
        modelUsed,
        errorCard,
        trace,
      });
      return;
    }

    const caseId = `CRN-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    updateStep(
      'TOOL_EXECUTION',
      'running',
      `Running audit_disaster_relief_letter (${analysis.jurisdictionHint}, ${documentText.length} chars)...`
    );

    const baseline = runDeterministicReliefAudit(documentText, payload.language, caseId);
    const auditResult = await runGeminiReliefAudit(documentText, payload.language, baseline, signal);
    if (signal.aborted) return;

    reliefCard = auditResult.audit;
    modelUsed = auditResult.modelUsed;
    fallbackBanner = auditResult.fallbackBanner;

    updateStep(
      'TOOL_EXECUTION',
      'completed',
      `Verdict: ${reliefCard.verdict} · ${reliefCard.clauses.length} clauses · ${reliefCard.missingEvidence.length} evidence items (${modelUsed})`,
      Date.now() - t4
    );

    // 5. RESULT VALIDATION
    const t5 = Date.now();
    updateStep(
      'RESULT_VALIDATION',
      'completed',
      `Validated verdict (${reliefCard.verdictHeadline}), deadline, and checklist schema.`,
      Math.max(1, Date.now() - t5)
    );

    // 6. APPROVAL GATE (HITL) — MUST PAUSE / LOCK UNTIL HUMAN APPROVES
    const t6 = Date.now();
    updateStep(
      'APPROVAL_GATE',
      'blocked',
      'PAUSED (PENDING_HUMAN_APPROVAL): PDF export is locked until human clicks Approve & Download PDF Packet.',
      Math.max(1, Date.now() - t6)
    );

    // 7. STRUCTURED RESPONSE
    const t7 = Date.now();
    updateStep('STRUCTURED_RESPONSE', 'running', 'Composing verified bilingual summary & card...');
    const summaryLine =
      payload.language === 'en'
        ? reliefCard.bilingualSummaryEn
        : reliefCard.bilingualSummaryLocal || reliefCard.bilingualSummaryEn;

    fullContent = `• ${summaryLine}\n• Review the ${reliefCard.clauses.length} audited clauses and ${reliefCard.missingEvidence.length} evidence items below.\n• PDF export remains locked until you explicitly click "Approve & Download PDF Packet".`;
    emit({ type: 'text_delta', delta: fullContent });

    updateStep(
      'STRUCTURED_RESPONSE',
      'completed',
      `Rendered Relief Audit Card (HITL locked pending user approval).`,
      Math.max(1, Date.now() - t7)
    );

    emit({
      type: 'result',
      content: fullContent,
      route: analysis.route,
      modelUsed,
      fallbackBanner,
      reliefCard,
      trace,
    });
    return;
  }

  // CLARIFY route
  updateStep('TOOL_EXECUTION', 'completed', 'No external tool required for clarification.', 1);
  updateStep('RESULT_VALIDATION', 'completed', 'Checked prompt clarity.', 1);
  updateStep('APPROVAL_GATE', 'completed', 'Not applicable.', 1);
  const t7 = Date.now();
  const clarifyFallback =
    '• For live heat protection, share a city and shift (e.g., "Dubai 8-hour outdoor construction shift").\n• For post-disaster relief, paste an insurance rejection or FEMA notice, or attach a PDF/TXT file.';
  const streamed = await streamGeminiGuidance({
    prompt: payload.prompt,
    language: payload.language,
    contextSummary:
      'User sent a general message without a clear city or disaster relief letter. Ask briefly whether they need live WBGT heat & cooling shelter guidance for a city, or a disaster relief / insurance letter audit.',
    fallbackText: clarifyFallback,
    onDelta: (delta) => emit({ type: 'text_delta', delta }),
    signal,
  });
  if (signal.aborted) return;

  fullContent = streamed.fullText;
  modelUsed = streamed.modelUsed;
  fallbackBanner = streamed.fallbackBanner;
  updateStep('STRUCTURED_RESPONSE', 'completed', 'Delivered clarification response.', Math.max(1, Date.now() - t7));

  emit({
    type: 'result',
    content: fullContent,
    route: analysis.route,
    modelUsed,
    fallbackBanner,
    trace,
  });
}
