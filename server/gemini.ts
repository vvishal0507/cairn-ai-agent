import { GoogleGenAI } from '@google/genai';
import type {
  LanguageCode,
  ReliefAuditCardData,
  WbgtCardData,
} from '../src/shared/types';
import { validateReliefAuditPayload } from '../src/shared/auditEngine';
import { resolveServerConfig } from './config';

const GEMINI_TIMEOUT_MS = 15_000;
const FALLBACK_MODELS = ['gemini-3.5-flash-lite', 'gemini-helium'] as const;

const LANGUAGE_NAMES: Record<LanguageCode, string> = {
  en: 'English',
  ar: 'Arabic (العربية)',
  ta: 'Tamil (தமிழ்)',
  hi: 'Hindi (हिन्दी)',
  ur: 'Urdu (اردو)',
  tl: 'Tagalog / Filipino',
};

const CAIRN_SYSTEM_PROMPT = `You are Cairn, an autonomous climate-action and post-disaster relief agent.

Strict rules:
1. Respond in the user's requested language cleanly and naturally.
2. Keep prose ultra-concise and scannable (2-4 short bullets max, zero fluff, zero filler).
3. NEVER invent temperatures, humidity, WBGT readings, shelter addresses, deadlines, or policy clauses not present in tool outputs or the user's document.
4. Cairn is NOT an emergency responder (always remind users to call 999 / 112 / 911 for life-threatening emergencies), NOT a medical doctor, and NOT a licensed attorney.
5. For post-disaster relief letters, NEVER finalize or approve a claim packet automatically — explicitly note that human review and approval are required before exporting the PDF packet.`;

function getApiKey(): string | null {
  const { apiKey } = resolveServerConfig();
  return apiKey || null;
}

export function isGeminiConfigured(): boolean {
  return resolveServerConfig().geminiConfigured;
}

export function getConfiguredModelName(): string {
  return resolveServerConfig().modelName;
}

export function getActiveModelName(): string {
  const cfg = resolveServerConfig();
  return cfg.geminiConfigured ? cfg.modelName : 'Deterministic Fallback';
}

function getCandidateModels(): string[] {
  const primary = getConfiguredModelName();
  const list = [primary];
  for (const fallback of FALLBACK_MODELS) {
    if (!list.includes(fallback)) {
      list.push(fallback);
    }
  }
  return list;
}

function getGenerationConfigForModel(model: string): { thinking_level: 'low' } | undefined {
  // gemini-3.5-flash-lite defaults to ultra-fast minimal thinking; pass low thinking on helium/4 models.
  if (/^gemini-(helium|4)/i.test(model)) {
    return { thinking_level: 'low' };
  }
  return undefined;
}

function createGeminiClient(timeoutMs = GEMINI_TIMEOUT_MS): GoogleGenAI | null {
  const apiKey = getApiKey();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      timeout: timeoutMs,
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });
}

function combineAbortSignals(userSignal: AbortSignal | undefined, timeoutMs: number): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(Math.max(100, timeoutMs));
  if (!userSignal) return timeoutSignal;
  if (typeof AbortSignal.any === 'function') {
    return AbortSignal.any([userSignal, timeoutSignal]);
  }
  return timeoutSignal;
}

function raceWithSignal<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) {
    return Promise.reject(
      signal.reason instanceof Error ? signal.reason : new Error('Request timed out or aborted')
    );
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      reject(
        signal.reason instanceof Error
          ? signal.reason
          : new Error('Gemini API request timed out after 15 seconds.')
      );
    };
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (err) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      }
    );
  });
}

function isModelRetryableError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('404') ||
    msg.includes('NOT_FOUND') ||
    msg.includes('not found') ||
    msg.includes('is not supported')
  );
}

function isTimeoutError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return (
    err.name === 'TimeoutError' ||
    err.message.toLowerCase().includes('timed out') ||
    err.message.toLowerCase().includes('timeout')
  );
}

function formatFallbackReason(err: unknown): string {
  if (isTimeoutError(err)) {
    return 'Gemini API timed out after 15 seconds. Completed immediately with Cairn’s verified Deterministic Audit Fallback — review and approve your PDF packet below.';
  }
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
    return 'Gemini API quota reached (429). Running verified deterministic tools & rule-based analysis honestly — this guidance is not live Gemini AI output.';
  }
  if (msg.includes('401') || msg.includes('403') || msg.includes('API_KEY_INVALID')) {
    return 'Gemini API key was rejected (401/403). Check GEMINI_API_KEY in your environment variables. Running verified deterministic tools honestly in fallback mode.';
  }
  return 'Gemini API is currently unreachable or returned invalid output. Running verified deterministic tools (live WBGT, Overpass shelters, rule-based audit, PDF export) honestly in fallback mode.';
}

/**
 * Structured Relief Letter Audit via Gemini Interactions API (`response_format` JSON schema)
 * bounded by a strict 15-second total timeout, falling back immediately to Cairn's deterministic
 * auditEngine ("Deterministic Audit Fallback") so Step 4 never hangs.
 */
export async function runGeminiReliefAudit(
  letterText: string,
  language: LanguageCode,
  baselineFallback: ReliefAuditCardData,
  signal?: AbortSignal
): Promise<{
  audit: ReliefAuditCardData;
  usedGemini: boolean;
  modelUsed: string;
  fallbackBanner?: string;
}> {
  const ai = createGeminiClient(GEMINI_TIMEOUT_MS);
  if (!ai) {
    return {
      audit: baselineFallback,
      usedGemini: false,
      modelUsed: 'Deterministic Audit Fallback',
      fallbackBanner:
        'GEMINI_API_KEY is not configured. Running verified Deterministic Audit Fallback & HITL PDF workflow honestly (not live Gemini AI).',
    };
  }

  const schema = {
    type: 'object',
    properties: {
      jurisdiction: { type: 'string' },
      verdict: { type: 'string', enum: ['INFO_REQUEST', 'CLAIM_DENIAL', 'PARTIAL_APPROVAL'] },
      verdictExplanation: { type: 'string' },
      issuerName: { type: 'string' },
      policyOrClaimRef: { type: 'string' },
      deadlineText: { type: 'string' },
      deadlineUrgent: { type: 'boolean' },
      clauses: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            clauseRef: { type: 'string' },
            sourcePosition: { type: 'string' },
            verifiedRebuttal: { type: 'string' },
          },
          required: ['clauseRef', 'sourcePosition', 'verifiedRebuttal'],
        },
      },
      missingEvidence: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            label: { type: 'string' },
            required: { type: 'boolean' },
          },
          required: ['id', 'label', 'required'],
        },
      },
      nextSteps: { type: 'array', items: { type: 'string' } },
      bilingualSummaryEn: { type: 'string' },
      bilingualSummaryLocal: { type: 'string' },
    },
    required: [
      'jurisdiction',
      'verdict',
      'verdictExplanation',
      'issuerName',
      'policyOrClaimRef',
      'deadlineText',
      'clauses',
      'missingEvidence',
      'nextSteps',
      'bilingualSummaryEn',
      'bilingualSummaryLocal',
    ],
  };

  const userPrompt = `Audit the following post-disaster relief or insurance notice and return strictly valid JSON matching the schema.
Target user language for bilingualSummaryLocal: ${LANGUAGE_NAMES[language]}.
Important classification rules:
- If a FEMA determination letter says "ineligible" or "not approved" due to missing occupancy proof, identity verification, or insurance settlement documents, classify verdict as "INFO_REQUEST" (NOT a final denial).
- If a UAE comprehensive motor insurance flood rejection cites "natural disaster / Act of God" or unproven "driver negligence", cite UAE Unified Motor Policy Chapter 3 Clauses 2 & 3 and Sanadak escalation steps, and classify as "CLAIM_DENIAL".
- Do NOT invent policy numbers, dates, or clauses that contradict the text.

DOCUMENT TEXT:
${letterText.slice(0, 14000)}`;

  const deadlineAt = Date.now() + GEMINI_TIMEOUT_MS;
  const overallSignal = combineAbortSignals(signal, GEMINI_TIMEOUT_MS);

  const callModel = async (model: string) => {
    const remainingMs = deadlineAt - Date.now();
    if (remainingMs <= 200) {
      throw new Error('Gemini API request timed out after 15 seconds.');
    }
    const generationConfig = getGenerationConfigForModel(model);
    const requestPromise = ai.interactions.create(
      {
        model,
        input: userPrompt,
        system_instruction: CAIRN_SYSTEM_PROMPT,
        ...(generationConfig ? { generation_config: generationConfig } : {}),
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema,
        },
        store: false,
      },
      { signal: overallSignal, timeout: remainingMs }
    );
    const interaction = await raceWithSignal(requestPromise, overallSignal);
    const rawText = interaction.output_text?.trim();
    if (!rawText) throw new Error('Empty JSON response from Gemini.');
    const parsed = JSON.parse(rawText) as Partial<ReliefAuditCardData>;
    return validateReliefAuditPayload(parsed, baselineFallback);
  };

  const candidates = getCandidateModels();
  let lastError: unknown;
  for (let i = 0; i < candidates.length; i++) {
    if (signal?.aborted) {
      return {
        audit: baselineFallback,
        usedGemini: false,
        modelUsed: 'Deterministic Audit Fallback',
      };
    }
    const model = candidates[i];
    try {
      const audit = await callModel(model);
      return { audit, usedGemini: true, modelUsed: model };
    } catch (err) {
      lastError = err;
      if (signal?.aborted) {
        return {
          audit: baselineFallback,
          usedGemini: false,
          modelUsed: 'Deterministic Audit Fallback',
        };
      }
      if (i < candidates.length - 1 && isModelRetryableError(err) && Date.now() < deadlineAt - 1000) {
        continue;
      }
      break;
    }
  }

  return {
    audit: baselineFallback,
    usedGemini: false,
    modelUsed: 'Deterministic Audit Fallback',
    fallbackBanner: formatFallbackReason(lastError),
  };
}

/**
 * Streams concise, multilingual agent guidance grounded strictly in verified tool outputs,
 * bounded by a strict 15-second total timeout.
 */
export async function streamGeminiGuidance(options: {
  prompt: string;
  language: LanguageCode;
  contextSummary: string;
  fallbackText: string;
  onDelta: (chunk: string) => void;
  signal?: AbortSignal;
}): Promise<{
  fullText: string;
  usedGemini: boolean;
  modelUsed: string;
  fallbackBanner?: string;
}> {
  const ai = createGeminiClient(GEMINI_TIMEOUT_MS);
  if (!ai) {
    options.onDelta(options.fallbackText);
    return {
      fullText: options.fallbackText,
      usedGemini: false,
      modelUsed: 'Deterministic Fallback',
      fallbackBanner:
        'GEMINI_API_KEY is not configured. Displaying verified deterministic tool results honestly (not live Gemini AI prose).',
    };
  }

  const groundedInput = `User Language: ${LANGUAGE_NAMES[options.language]}
User Request: ${options.prompt.slice(0, 2000)}

Verified Tool Output (USE ONLY THESE FACTS — DO NOT INVENT ANY OTHER NUMBERS OR ADDRESSES):
${options.contextSummary}

Write a concise 2-3 bullet actionable response in ${LANGUAGE_NAMES[options.language]} summarizing the immediate next action. Keep total response under 75 words. Do not use markdown asterisks.`;

  const deadlineAt = Date.now() + GEMINI_TIMEOUT_MS;
  const overallSignal = combineAbortSignals(options.signal, GEMINI_TIMEOUT_MS);

  const runStream = async (model: string): Promise<string> => {
    const remainingMs = deadlineAt - Date.now();
    if (remainingMs <= 200) {
      throw new Error('Gemini API request timed out after 15 seconds.');
    }
    const generationConfig = getGenerationConfigForModel(model);
    const stream = await raceWithSignal(
      ai.interactions.create(
        {
          model,
          input: groundedInput,
          system_instruction: CAIRN_SYSTEM_PROMPT,
          ...(generationConfig ? { generation_config: generationConfig } : {}),
          stream: true,
          store: false,
        },
        { signal: overallSignal, timeout: remainingMs }
      ),
      overallSignal
    );

    let accumulated = '';
    const iterator = stream[Symbol.asyncIterator]();
    while (true) {
      if (options.signal?.aborted) break;
      const next = await raceWithSignal(iterator.next(), overallSignal);
      if (next.done) break;
      const event = next.value;
      if (event.event_type === 'step.delta' && event.delta.type === 'text' && event.delta.text) {
        accumulated += event.delta.text;
        options.onDelta(event.delta.text);
      }
    }
    return accumulated.trim();
  };

  const candidates = getCandidateModels();
  let lastError: unknown;
  for (let i = 0; i < candidates.length; i++) {
    if (options.signal?.aborted) {
      return { fullText: '', usedGemini: true, modelUsed: candidates[i] };
    }
    const model = candidates[i];
    try {
      const text = await runStream(model);
      if (!text && !options.signal?.aborted) {
        options.onDelta(options.fallbackText);
        return { fullText: options.fallbackText, usedGemini: true, modelUsed: model };
      }
      return { fullText: text, usedGemini: true, modelUsed: model };
    } catch (err) {
      if (options.signal?.aborted) {
        return { fullText: '', usedGemini: true, modelUsed: model };
      }
      lastError = err;
      if (i < candidates.length - 1 && isModelRetryableError(err) && Date.now() < deadlineAt - 1000) {
        continue;
      }
      break;
    }
  }

  options.onDelta(options.fallbackText);
  return {
    fullText: options.fallbackText,
    usedGemini: false,
    modelUsed: 'Deterministic Fallback',
    fallbackBanner: formatFallbackReason(lastError),
  };
}

export function buildHeatFallbackSummary(data: WbgtCardData, language: LanguageCode): string {
  const shelterSummary =
    data.shelters.shelters.length > 0
      ? `Closest cooling venue: ${data.shelters.shelters[0].name} (${data.shelters.shelters[0].distanceKm} km).`
      : 'Use the OpenStreetMap link in the card to locate nearby shaded or air-conditioned venues.';

  const enText = `• Live ${data.locationName} Outdoor WBGT is ${data.wbgtC.toFixed(1)}°C (${data.riskLevel}) at ${data.temperatureC.toFixed(1)}°C air temp and ${data.humidityPct}% RH.\n• Follow ${data.protocol.workMinutes}m work / ${data.protocol.restMinutes}m shaded rest with ${data.protocol.hydrationMlPerHour} mL/hr fluids.\n• ${shelterSummary}`;

  if (language === 'en') return enText;
  const localizedLead: Record<Exclude<LanguageCode, 'en'>, string> = {
    ar: `• قراءة WBGT الحية في ${data.locationName}: ${data.wbgtC.toFixed(1)}°C (${data.riskLevel}) — حرارة ${data.temperatureC.toFixed(1)}°C ورطوبة ${data.humidityPct}%.\n• البروتوكول: ${data.protocol.workMinutes} دقيقة عمل / ${data.protocol.restMinutes} دقيقة راحة في الظل و${data.protocol.hydrationMlPerHour} مل/ساعة سوائل.`,
    ta: `• ${data.locationName} நேரடி WBGT: ${data.wbgtC.toFixed(1)}°C (${data.riskLevel}) — வெப்பம் ${data.temperatureC.toFixed(1)}°C, ஈரப்பதம் ${data.humidityPct}%.\n• விதிமுறை: ${data.protocol.workMinutes} நிமிடம் பணி / ${data.protocol.restMinutes} நிமிடம் நிழல் ஓய்வு, ${data.protocol.hydrationMlPerHour} mL/மணி நீர்.`,
    hi: `• ${data.locationName} लाइव WBGT: ${data.wbgtC.toFixed(1)}°C (${data.riskLevel}) — तापमान ${data.temperatureC.toFixed(1)}°C, आर्द्रता ${data.humidityPct}%.\n• प्रोटोकॉल: ${data.protocol.workMinutes} मिनट काम / ${data.protocol.restMinutes} मिनट छाँव में आराम और ${data.protocol.hydrationMlPerHour} mL/घंटा तरल पदार्थ।`,
    ur: `• ${data.locationName} لائیو WBGT: ${data.wbgtC.toFixed(1)}°C (${data.riskLevel}) — درجہ حرارت ${data.temperatureC.toFixed(1)}°C، نمی ${data.humidityPct}%.\n• پروٹوکول: ${data.protocol.workMinutes} منٹ کام / ${data.protocol.restMinutes} منٹ سائے میں آرام اور ${data.protocol.hydrationMlPerHour} ملی لیٹر/گھنٹہ پانی۔`,
    tl: `• Live WBGT sa ${data.locationName}: ${data.wbgtC.toFixed(1)}°C (${data.riskLevel}) — ${data.temperatureC.toFixed(1)}°C temp at ${data.humidityPct}% humidity.\n• Protokol: ${data.protocol.workMinutes} min trabaho / ${data.protocol.restMinutes} min pahinga sa lilim at ${data.protocol.hydrationMlPerHour} mL/oras tubig.`,
  };
  return localizedLead[language];
}
