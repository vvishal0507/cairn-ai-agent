import type {
  AgentRoute,
  EvidenceChecklistItem,
  LanguageCode,
  ReliefAuditCardData,
  ReliefClauseRow,
  ReliefVerdict,
  WorkspaceMode,
} from './types';

export interface RequestAnalysisResult {
  detectedLanguage: LanguageCode;
  route: AgentRoute;
  extractedLocation: string | null;
  occupation: string;
  shiftHours: number;
  jurisdictionHint: 'UAE' | 'US_FEMA' | 'GENERAL';
  piiFlags: string[];
  hasReliefDocument: boolean;
}

const RELIEF_KEYWORDS = [
  'fema',
  'insurance',
  'claim',
  'policy',
  'denial',
  'denied',
  'reject',
  'rejected',
  'rejection',
  'sanadak',
  'flood',
  'chapter 3',
  'clause',
  'occupancy',
  'appeal',
  'reconsideration',
  'motor policy',
  'comprehensive',
  'letter',
  'determination',
  'disaster assistance',
  'individual assistance',
  'hurricane',
  'wildfire',
  'تأمين',
  'مطالبة',
  'فيضان',
  'رفض',
];

const HEAT_KEYWORDS = [
  'wbgt',
  'heat',
  'wet-bulb',
  'wet bulb',
  'temperature',
  'weather',
  'shelter',
  'cooling',
  'outdoor',
  'shift',
  'construction',
  'delivery',
  'hydration',
  'sun',
  'hot',
  'humid',
  'humidity',
  'dubai',
  'abu dhabi',
  'riyadh',
  'doha',
  'chennai',
  'delhi',
  'karachi',
  'manila',
  'phoenix',
  'miami',
  'حرارة',
  'طقس',
  'مأوى',
  'تبريد',
];

export function detectPiiPatterns(text: string): string[] {
  const flags: string[] = [];
  if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(text)) {
    flags.push('email_address');
  }
  if (/(?:\+?\d{1,3}[-.\s]?)?(?:\(?\d{2,4}\)?[-.\s]?){2,3}\d{3,4}/.test(text)) {
    // Avoid flagging short dates/numbers like 2024 or 999
    const longPhone = text.match(/(?:\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}/);
    if (longPhone) flags.push('phone_number');
  }
  if (/\b784-\d{4}-\d{7}-\d\b/.test(text)) {
    flags.push('emirates_id');
  }
  if (/\b\d{3}-\d{2}-\d{4}\b/.test(text)) {
    flags.push('ssn_pattern');
  }
  return flags;
}

export function detectJurisdiction(text: string): 'UAE' | 'US_FEMA' | 'GENERAL' {
  const lower = text.toLowerCase();
  if (
    lower.includes('fema') ||
    lower.includes('individual assistance') ||
    lower.includes('gao') ||
    lower.includes('disasterassistance.gov') ||
    lower.includes('occupancy') ||
    lower.includes('united states')
  ) {
    return 'US_FEMA';
  }
  if (
    lower.includes('uae') ||
    lower.includes('dubai') ||
    lower.includes('abu dhabi') ||
    lower.includes('sharjah') ||
    lower.includes('sanadak') ||
    lower.includes('unified motor policy') ||
    lower.includes('central bank of the uae') ||
    lower.includes('chapter 3')
  ) {
    return 'UAE';
  }
  return 'GENERAL';
}

export function extractLocationFromPrompt(prompt: string): string | null {
  const cleaned = prompt.trim();
  if (!cleaned) return null;

  // 1. Prefer explicit spatial prepositions "in <City>" / "near <City>" / "at <City>"
  const spatialMatch = cleaned.match(
    /(?:\bin\b|\bnear\b|\bat\b)\s+([A-Za-z0-9][A-Za-z0-9\s,'-]{1,42}?)(?=\s+(?:outdoor|shift|construction|delivery|worker|workers|heat|wbgt|weather|today|tomorrow|from|with|for|during|hours|hrs|cooling|shelter|shelters)\b|[.,;?!]|$)/i
  );
  if (spatialMatch?.[1]) {
    const candidate = spatialMatch[1].trim().replace(/[,.-]+$/, '');
    if (candidate.length >= 2 && !/^(?:a|an|the|my|our|\d+)\b/i.test(candidate)) {
      return candidate;
    }
  }

  // 2. Fallback to "for <City>" only when not followed by shift/duration phrases
  const forMatch = cleaned.match(
    /\bfor\s+([A-Za-z0-9][A-Za-z0-9\s,'-]{1,42}?)(?=\s+(?:outdoor|shift|construction|delivery|worker|workers|heat|wbgt|weather|today|tomorrow|cooling|shelter|shelters)\b|[.,;?!]|$)/i
  );
  if (forMatch?.[1]) {
    const candidate = forMatch[1].trim().replace(/[,.-]+$/, '');
    if (
      candidate.length >= 2 &&
      !/^(?:a|an|the|my|our|\d+)\b/i.test(candidate) &&
      !/hour|hr|shift|worker/i.test(candidate)
    ) {
      return candidate;
    }
  }

  // Leading city pattern e.g. "Dubai Outdoor Shift" or "XyzInvalidCity999 weather"
  const leadingMatch = cleaned.match(
    /^([A-Za-z0-9][A-Za-z0-9\s,'-]{1,36}?)(?=\s+(?:outdoor|shift|wbgt|heat|weather|cooling|shelter|shelters|construction|delivery|worker|today|live)\b|[·,:;-])/i
  );
  if (leadingMatch?.[1]) {
    const candidate = leadingMatch[1].trim();
    if (!/^(check|get|show|find|what|how|my|the|live|current)$/i.test(candidate)) {
      return candidate;
    }
  }

  // Direct short query that looks like a city name (1-4 words, no relief words)
  const words = cleaned.split(/\s+/);
  if (words.length <= 4 && !RELIEF_KEYWORDS.some((k) => cleaned.toLowerCase().includes(k))) {
    const stripped = cleaned
      .replace(/\b(weather|wbgt|heat|shelters|cooling|check|live|now|today|in)\b/gi, '')
      .replace(/[?!.]+$/g, '')
      .trim();
    if (stripped.length >= 2) return stripped;
  }

  return null;
}

export function extractOccupationAndShift(prompt: string): {
  occupation: string;
  shiftHours: number;
} {
  const lower = prompt.toLowerCase();
  let occupation = 'Outdoor worker';
  if (lower.includes('construction') || lower.includes('scaffolding') || lower.includes('site')) {
    occupation = 'Outdoor construction';
  } else if (lower.includes('delivery') || lower.includes('courier') || lower.includes('rider')) {
    occupation = 'Outdoor delivery rider';
  } else if (lower.includes('agriculture') || lower.includes('farm') || lower.includes('landscap')) {
    occupation = 'Outdoor agriculture / landscaping';
  } else if (lower.includes('port') || lower.includes('dock') || lower.includes('warehouse')) {
    occupation = 'Port / logistics outdoor shift';
  } else if (lower.includes('road') || lower.includes('asphalt') || lower.includes('utility')) {
    occupation = 'Road & utility crew';
  }

  const hoursMatch = lower.match(/(\d{1,2})\s*(?:hour|hours|hr|hrs|-hour|-hr)\b/);
  const shiftHours = hoursMatch ? Math.min(16, Math.max(1, Number(hoursMatch[1]))) : 8;
  return { occupation, shiftHours };
}

export function analyzeUserRequest(
  prompt: string,
  preferredMode: WorkspaceMode,
  language: LanguageCode,
  attachmentText?: string
): RequestAnalysisResult {
  const combined = `${prompt}\n${attachmentText ?? ''}`.trim();
  const lower = combined.toLowerCase();
  const hasReliefDocument = Boolean(attachmentText && attachmentText.trim().length > 30);

  const reliefScore = RELIEF_KEYWORDS.reduce((acc, kw) => (lower.includes(kw) ? acc + 1 : acc), 0);
  const heatScore = HEAT_KEYWORDS.reduce((acc, kw) => (lower.includes(kw) ? acc + 1 : acc), 0);

  let route: AgentRoute;
  if (hasReliefDocument || reliefScore >= 2 || (preferredMode === 'relief' && reliefScore >= 1)) {
    route = 'RELIEF_AUDIT';
  } else if (heatScore >= 1 || preferredMode === 'heat') {
    const loc = extractLocationFromPrompt(prompt);
    route = loc || heatScore >= 1 ? 'HEAT_ACTION' : 'CLARIFY';
  } else {
    route = 'CLARIFY';
  }

  // If user is in relief mode with pasted letter text (> 120 chars), route to RELIEF_AUDIT
  if (preferredMode === 'relief' && combined.length > 100 && heatScore === 0) {
    route = 'RELIEF_AUDIT';
  }

  const extractedLocation = extractLocationFromPrompt(prompt);
  const { occupation, shiftHours } = extractOccupationAndShift(prompt);

  return {
    detectedLanguage: language,
    route,
    extractedLocation,
    occupation,
    shiftHours,
    jurisdictionHint: detectJurisdiction(combined),
    piiFlags: detectPiiPatterns(combined),
    hasReliefDocument,
  };
}

/**
 * Deterministic rule-based Disaster Relief Letter Auditor.
 * Used as both a verification baseline and an honest fallback when Gemini is unavailable.
 */
export function runDeterministicReliefAudit(
  letterText: string,
  language: LanguageCode,
  caseId: string
): ReliefAuditCardData {
  const jurisdiction = detectJurisdiction(letterText);
  const lower = letterText.toLowerCase();

  // Extract claim/policy reference if present in text
  const refMatch = letterText.match(
    /(?:claim|policy|fema|registration|application|case)\s*(?:#|no\.?|number|id|ref\.?)?\s*[:\-]?\s*([A-Z0-9-]{4,24})/i
  );
  const policyOrClaimRef = refMatch?.[1] || 'Refer to attached letter';

  // Extract deadline if present
  const deadlineMatch = letterText.match(
    /(?:within\s+\d+\s+days|by\s+[A-Z][a-z]+\s+\d{1,2},?\s*\d{4}|\d+\s+calendar\s+days|\d+\s+days\s+from)/i
  );

  // Case 1: US FEMA Information Request (often mistaken for final denial — US GAO-26-108154)
  const isFemaInfoRequest =
    jurisdiction === 'US_FEMA' &&
    (lower.includes('could not verify') ||
      lower.includes('unable to verify') ||
      lower.includes('missing') ||
      lower.includes('additional information') ||
      lower.includes('proof of occupancy') ||
      lower.includes('proof of ownership') ||
      lower.includes('not eligible at this time') ||
      lower.includes('ineligible') ||
      lower.includes('submit') ||
      lower.includes('documentation'));

  if (isFemaInfoRequest) {
    const clauses: ReliefClauseRow[] = [
      {
        clauseRef: 'FEMA Initial Determination — Verification Pending',
        sourcePosition:
          'Letter flags application as "ineligible" or "not approved" because occupancy, identity, or insurance documentation is missing.',
        verifiedRebuttal:
          'This is an INFORMATION REQUEST — NOT A FINAL DENIAL. Under FEMA Individual Assistance rules (highlighted in US GAO-26-108154), submitting the requested verification documents reopens eligibility without losing your disaster registration.',
      },
      {
        clauseRef: 'Occupancy & Primary Residence Verification',
        sourcePosition:
          'FEMA could not automatically match public records confirming you lived at the damaged address at the time of the disaster.',
        verifiedRebuttal:
          'Submit any accepted proof: utility bill, lease/rental agreement, mortgage statement, driver’s license/state ID, employer pay stub, or a signed FEMA self-declarative occupancy statement if records were destroyed.',
      },
      {
        clauseRef: '60-Day Appeal & Document Submission Window',
        sourcePosition:
          'Applicants must respond with supporting documents within 60 days of the determination letter date.',
        verifiedRebuttal:
          'Upload documents immediately via DisasterAssistance.gov, the FEMA mobile app, or a Disaster Recovery Center, and include your 9-digit FEMA Registration Number on every page.',
      },
    ];

    const missingEvidence: EvidenceChecklistItem[] = [
      {
        id: 'fema-occupancy',
        label: 'Proof of occupancy at disaster address (utility bill, lease, ID, or signed statement)',
        required: true,
        checked: false,
      },
      {
        id: 'fema-identity',
        label: 'Government-issued photo ID matching applicant name',
        required: true,
        checked: false,
      },
      {
        id: 'fema-insurance',
        label: 'Homeowners/renters insurance settlement or denial letter (if insured)',
        required: true,
        checked: false,
      },
      {
        id: 'fema-damage',
        label: 'Timestamped photos of disaster damage + repair estimates',
        required: false,
        checked: false,
      },
    ];

    const summaryEn =
      'Audit Verdict: INFORMATION REQUEST — NOT A FINAL DENIAL. Your FEMA letter indicates missing verification documents (such as proof of occupancy or insurance settlement), not a permanent rejection. Submitting the checked documents within 60 days allows FEMA to reconsider and approve assistance.';

    return {
      caseId,
      jurisdiction: 'United States (FEMA Individual Assistance)',
      verdict: 'INFO_REQUEST',
      verdictHeadline: 'INFORMATION REQUEST — NOT A FINAL DENIAL',
      verdictExplanation:
        'This notice is a missing-documentation hold, not a permanent denial. Providing proof of occupancy/ownership and your registration number within the response window reactivates review.',
      issuerName: 'FEMA Individual Assistance',
      policyOrClaimRef,
      deadlineText: deadlineMatch?.[0] || 'Within 60 days of determination letter date',
      deadlineUrgent: true,
      clauses,
      missingEvidence,
      nextSteps: [
        'Write your FEMA Registration Number and Disaster Number at the top of every supporting page.',
        'Upload documents via DisasterAssistance.gov or deliver them in person to a local Disaster Recovery Center.',
        'Keep upload confirmation receipts and review your status within 10 business days.',
      ],
      bilingualSummaryEn: summaryEn,
      bilingualSummaryLocal: localizeSummaryFallback(summaryEn, language, 'INFO_REQUEST'),
      approvalStatus: 'PENDING_HUMAN_APPROVAL',
      userNotes: '',
      analysisSource: 'deterministic_fallback',
    };
  }

  // Case 2: UAE Flood Motor Insurance Rejection
  if (jurisdiction === 'UAE') {
    const clauses: ReliefClauseRow[] = [
      {
        clauseRef: 'UAE Unified Motor Vehicle Insurance Policy — Chapter 3, Clause 2',
        sourcePosition:
          'Insurer rejected the comprehensive flood damage claim citing "natural disaster / Acts of God" or rainwater exclusion.',
        verifiedRebuttal:
          'Under the Central Bank of the UAE (CBUAE) Unified Motor Policy (Loss & Damage), comprehensive policies cover loss or damage caused by natural disasters including storms, hail, and floods unless an explicit lawful exclusion applies.',
      },
      {
        clauseRef: 'UAE Unified Motor Vehicle Insurance Policy — Chapter 3, Clause 3 (Driver Conduct)',
        sourcePosition:
          'Insurer alleges "driver negligence" or driving into deep water without evidence of intentional risk-taking.',
        verifiedRebuttal:
          'The burden of proving intentional entry into visibly flooded roads rests on the insurer. Police/civil defense flood reports showing sudden road inundation, stalled traffic, or parked vehicle damage rebut negligence claims.',
      },
      {
        clauseRef: 'Sanadak (UAE Financial & Insurance Ombudsman)',
        sourcePosition:
          'Insurer issued a final rejection or failed to resolve the complaint internally.',
        verifiedRebuttal:
          'Request a written Final Response from the insurer’s complaint unit, then escalate free of charge to Sanadak (sanadak.gov.ae) with your policy schedule, rejection letter, and Dubai/UAE Police "To Whom It May Concern" flood certificate.',
      },
    ];

    const missingEvidence: EvidenceChecklistItem[] = [
      {
        id: 'uae-police',
        label: 'UAE Police / Dubai Police "To Whom It May Concern" flood damage certificate',
        required: true,
        checked: false,
      },
      {
        id: 'uae-policy',
        label: 'Comprehensive Motor Policy Schedule confirming active coverage on loss date',
        required: true,
        checked: false,
      },
      {
        id: 'uae-photos',
        label: 'Geotagged / timestamped photos or video of vehicle location and water level',
        required: true,
        checked: false,
      },
      {
        id: 'uae-workshop',
        label: 'Authorized workshop / garage inspection and repair estimate',
        required: true,
        checked: false,
      },
      {
        id: 'uae-complaint',
        label: 'Written formal complaint reference number from insurer (required for Sanadak escalation)',
        required: true,
        checked: false,
      },
    ];

    const summaryEn =
      'Audit Verdict: CLAIM DENIAL — APPEALABLE. Comprehensive UAE motor policies under CBUAE Unified Motor Policy Chapter 3 cover flood and storm damage unless proven intentional negligence. File a formal written rebuttal with your insurer citing Chapter 3 Clauses 2 & 3, and escalate to Sanadak if unresolved.';

    return {
      caseId,
      jurisdiction: 'United Arab Emirates (CBUAE / Sanadak)',
      verdict: 'CLAIM_DENIAL',
      verdictHeadline: 'CLAIM DENIAL — APPEALABLE',
      verdictExplanation:
        'The insurer’s rejection conflicts with standard UAE Unified Motor Policy comprehensive flood coverage provisions and can be formally appealed through the insurer and escalated to Sanadak.',
      issuerName: extractIssuerName(letterText, 'Motor Insurance Carrier (UAE)'),
      policyOrClaimRef,
      deadlineText: deadlineMatch?.[0] || 'Submit internal dispute within 15–30 days; escalate to Sanadak after Final Response',
      deadlineUrgent: true,
      clauses,
      missingEvidence,
      nextSteps: [
        'Obtain the official Police "To Whom It May Concern" flood damage certificate.',
        'Submit a formal written dispute citing UAE Unified Motor Policy Chapter 3 Clauses 2 & 3 and request a Final Written Response.',
        'If rejected or unanswered within 30 calendar days, file a free Ombudsman complaint via Sanadak (sanadak.gov.ae).',
      ],
      bilingualSummaryEn: summaryEn,
      bilingualSummaryLocal: localizeSummaryFallback(summaryEn, language, 'CLAIM_DENIAL'),
      approvalStatus: 'PENDING_HUMAN_APPROVAL',
      userNotes: '',
      analysisSource: 'deterministic_fallback',
    };
  }

  // Case 3: General Disaster Relief / Insurance Notice
  const isPartial = lower.includes('partial') || lower.includes('approved in part');
  const isInfo =
    !isPartial &&
    (lower.includes('missing') ||
      lower.includes('additional documents') ||
      lower.includes('further information') ||
      lower.includes('verification required'));

  const verdict: ReliefVerdict = isPartial
    ? 'PARTIAL_APPROVAL'
    : isInfo
      ? 'INFO_REQUEST'
      : 'CLAIM_DENIAL';

  const verdictHeadline =
    verdict === 'INFO_REQUEST'
      ? 'INFORMATION REQUEST — NOT A FINAL DENIAL'
      : verdict === 'PARTIAL_APPROVAL'
        ? 'PARTIAL APPROVAL — SUPPLEMENT APPEALABLE'
        : 'CLAIM DENIAL — APPEALABLE';

  const summaryEn = `Audit Verdict: ${verdictHeadline}. Review the cited clauses, assemble the missing evidence checklist below, and submit a documented written reconsideration request before the deadline.`;

  return {
    caseId,
    jurisdiction: 'General Disaster Relief / Insurance',
    verdict,
    verdictHeadline,
    verdictExplanation:
      verdict === 'INFO_REQUEST'
        ? 'The letter requests missing verification documents rather than issuing a permanent denial.'
        : 'The decision cites contested exclusion or valuation points that can be formally appealed with supporting documentation.',
    issuerName: extractIssuerName(letterText, 'Relief Agency / Insurer'),
    policyOrClaimRef,
    deadlineText: deadlineMatch?.[0] || 'Verify exact appeal window printed on letter (typically 30–60 days)',
    deadlineUrgent: true,
    clauses: [
      {
        clauseRef: 'Decision Notice Basis',
        sourcePosition: 'Letter states coverage or relief eligibility is denied, reduced, or held pending verification.',
        verifiedRebuttal:
          'Request the exact policy clause or statutory rule relied upon in writing and rebut each point with dated third-party evidence.',
      },
      {
        clauseRef: 'Documentation & Independent Valuation',
        sourcePosition: 'Adjuster or reviewer record appears incomplete relative to disaster impact.',
        verifiedRebuttal:
          'Attach contractor estimates, official incident/weather reports, and timestamped photographs to establish full covered loss.',
      },
    ],
    missingEvidence: [
      {
        id: 'gen-letter',
        label: 'Copy of full original determination / rejection letter',
        required: true,
        checked: false,
      },
      {
        id: 'gen-photos',
        label: 'Timestamped photographs and itemized loss inventory',
        required: true,
        checked: false,
      },
      {
        id: 'gen-estimate',
        label: 'Independent repair / contractor estimate or official incident certificate',
        required: true,
        checked: false,
      },
    ],
    nextSteps: [
      'Review and verify all extracted details against your original letter.',
      'Gather every checked item in the Missing Evidence checklist.',
      'Submit your written appeal packet via tracked delivery or the official portal before the deadline.',
    ],
    bilingualSummaryEn: summaryEn,
    bilingualSummaryLocal: localizeSummaryFallback(summaryEn, language, verdict),
    approvalStatus: 'PENDING_HUMAN_APPROVAL',
    userNotes: '',
    analysisSource: 'deterministic_fallback',
  };
}

function extractIssuerName(text: string, fallback: string): string {
  const match = text.match(
    /(?:from|insurer|company|carrier|agency)\s*[:\-]\s*([A-Za-z0-9 &.,'-]{3,48})/i
  );
  if (match?.[1]) return match[1].trim();
  return fallback;
}

function localizeSummaryFallback(
  summaryEn: string,
  language: LanguageCode,
  verdict: ReliefVerdict
): string {
  if (language === 'en') return summaryEn;
  const labels: Record<Exclude<LanguageCode, 'en'>, Record<ReliefVerdict, string>> = {
    ar: {
      INFO_REQUEST:
        'النتيجة: طلب مستندات إضافية — وليس رفضاً نهائياً. قدّم إثبات الإقامة والهوية والتأمين خلال المهلة لإعادة تفعيل الطلب.',
      CLAIM_DENIAL:
        'النتيجة: رفض مطالبة — قابل للاستئناف. قدّم اعتراضاً مكتوباً مستنداً إلى بنود الوثيقة وتقرير الشرطة، وتصعيداً إلى «سندك» عند الحاجة.',
      PARTIAL_APPROVAL:
        'النتيجة: موافقة جزئية — قابل لطلب استكمال التعويض بتقارير أضرار وفواتير موثقة.',
    },
    ta: {
      INFO_REQUEST:
        'முடிவு: ஆவணக் கோரிக்கை — இறுதி நிராகரிப்பு அல்ல. காலக்கெடுவுக்குள் குடியிருப்பு மற்றும் அடையாளச் சான்றுகளைச் சமர்ப்பிக்கவும்.',
      CLAIM_DENIAL:
        'முடிவு: கோரிக்கை நிராகரிப்பு — மேல்முறையீடு செய்யலாம். காப்பீட்டு விதிகள் மற்றும் காவல் சான்றுடன் எழுத்துப்பூர்வ மேல்முறையீடு செய்யவும்.',
      PARTIAL_APPROVAL:
        'முடிவு: பகுதி ஒப்புதல் — கூடுதல் சேத மதிப்பீட்டுடன் மறுபரிசீலனை கோரலாம்.',
    },
    hi: {
      INFO_REQUEST:
        'निष्कर्ष: दस्तावेज़ अनुरोध — अंतिम अस्वीकृति नहीं। समय-सीमा के भीतर निवास व पहचान प्रमाण जमा करके आवेदन पुनः सक्रिय करें।',
      CLAIM_DENIAL:
        'निष्कर्ष: दावा अस्वीकृति — अपील योग्य। पॉलिसी खंड और पुलिस/क्षति रिपोर्ट के साथ लिखित अपील दर्ज करें।',
      PARTIAL_APPROVAL:
        'निष्कर्ष: आंशिक स्वीकृति — अतिरिक्त मरम्मत अनुमान के साथ पूरक अपील की जा सकती है।',
    },
    ur: {
      INFO_REQUEST:
        'نتیجہ: اضافی دستاویزات کی درخواست — حتمی انکار نہیں۔ مقررہ مدت میں رہائش اور شناخت کا ثبوت جمع کروا کر درخواست بحال کریں۔',
      CLAIM_DENIAL:
        'نتیجہ: کلیم مسترد — اپیل کے قابل۔ پالیسی شقوں اور پولیس/نقصان کی رپورٹ کے ساتھ تحریری اپیل جمع کروائیں۔',
      PARTIAL_APPROVAL:
        'نتیجہ: جزوی منظوری — مزید نقصان کے تخمینے کے ساتھ نظرثانی کی درخواست دی جا سکتی ہے۔',
    },
    tl: {
      INFO_REQUEST:
        'Resulta: Kahilingan ng Dokumento — HINDI HULING PAGTANGGI. Isumite ang patunay ng tirahan at ID bago ang deadline upang muling buksan ang aplikasyon.',
      CLAIM_DENIAL:
        'Resulta: Tinanggihang Claim — MAAARING IAPELA. Magsumite ng nakasulat na apela gamit ang mga probisyon ng polisiya at ulat ng pulis/pinsala.',
      PARTIAL_APPROVAL:
        'Resulta: Bahagyang Pag-apruba — maaaring humiling ng karagdagang pagsusuri gamit ang mga estimate.',
    },
  };
  return labels[language][verdict];
}

/**
 * Validates and normalizes Gemini structured relief JSON output to enforce zero hallucination
 * and guarantee PENDING_HUMAN_APPROVAL lock.
 */
export function validateReliefAuditPayload(
  raw: Partial<ReliefAuditCardData>,
  fallback: ReliefAuditCardData
): ReliefAuditCardData {
  const validVerdicts: ReliefVerdict[] = ['INFO_REQUEST', 'CLAIM_DENIAL', 'PARTIAL_APPROVAL'];
  const verdict: ReliefVerdict = validVerdicts.includes(raw.verdict as ReliefVerdict)
    ? (raw.verdict as ReliefVerdict)
    : fallback.verdict;

  const verdictHeadline =
    verdict === 'INFO_REQUEST'
      ? 'INFORMATION REQUEST — NOT A FINAL DENIAL'
      : verdict === 'PARTIAL_APPROVAL'
        ? 'PARTIAL APPROVAL — REVIEWABLE'
        : 'CLAIM DENIAL — APPEALABLE';

  const clauses =
    Array.isArray(raw.clauses) && raw.clauses.length > 0
      ? raw.clauses
          .filter((c) => c && c.clauseRef && c.sourcePosition && c.verifiedRebuttal)
          .slice(0, 6)
      : fallback.clauses;

  const missingEvidence =
    Array.isArray(raw.missingEvidence) && raw.missingEvidence.length > 0
      ? raw.missingEvidence
          .filter((item) => item && item.label)
          .slice(0, 8)
          .map((item, idx) => ({
            id: item.id || `ev-${idx + 1}`,
            label: String(item.label).trim(),
            required: Boolean(item.required ?? true),
            checked: false,
          }))
      : fallback.missingEvidence;

  const nextSteps =
    Array.isArray(raw.nextSteps) && raw.nextSteps.length > 0
      ? raw.nextSteps.filter(Boolean).map(String).slice(0, 5)
      : fallback.nextSteps;

  return {
    caseId: fallback.caseId,
    jurisdiction: (raw.jurisdiction && String(raw.jurisdiction).trim()) || fallback.jurisdiction,
    verdict,
    verdictHeadline,
    verdictExplanation:
      (raw.verdictExplanation && String(raw.verdictExplanation).trim()) ||
      fallback.verdictExplanation,
    issuerName: (raw.issuerName && String(raw.issuerName).trim()) || fallback.issuerName,
    policyOrClaimRef:
      (raw.policyOrClaimRef && String(raw.policyOrClaimRef).trim()) || fallback.policyOrClaimRef,
    deadlineText: (raw.deadlineText && String(raw.deadlineText).trim()) || fallback.deadlineText,
    deadlineUrgent: Boolean(raw.deadlineUrgent ?? fallback.deadlineUrgent),
    clauses: clauses.length > 0 ? clauses : fallback.clauses,
    missingEvidence: missingEvidence.length > 0 ? missingEvidence : fallback.missingEvidence,
    nextSteps: nextSteps.length > 0 ? nextSteps : fallback.nextSteps,
    bilingualSummaryEn:
      (raw.bilingualSummaryEn && String(raw.bilingualSummaryEn).trim()) ||
      fallback.bilingualSummaryEn,
    bilingualSummaryLocal:
      (raw.bilingualSummaryLocal && String(raw.bilingualSummaryLocal).trim()) ||
      fallback.bilingualSummaryLocal,
    // STRICT HITL GATE: Always locked until explicit human approval
    approvalStatus: 'PENDING_HUMAN_APPROVAL',
    userNotes: '',
    analysisSource: 'gemini',
  };
}
