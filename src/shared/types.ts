export type LanguageCode = 'en' | 'ar' | 'ta' | 'hi' | 'ur' | 'tl';

export type WorkspaceMode = 'heat' | 'relief';

export type AgentRoute = 'HEAT_ACTION' | 'RELIEF_AUDIT' | 'CLARIFY';

export type RiskLevel = 'LOW' | 'MODERATE' | 'HIGH' | 'EXTREME';

export type SafetyCheckInType = 'SAFE_SHADE' | 'NEED_WATER' | 'EMERGENCY';

export type ReliefVerdict = 'INFO_REQUEST' | 'CLAIM_DENIAL' | 'PARTIAL_APPROVAL';

export type ApprovalStatus = 'PENDING_HUMAN_APPROVAL' | 'APPROVED' | 'REJECTED';

export type TraceStepId =
  | 'REQUEST_ANALYSIS'
  | 'MODE_ROUTING'
  | 'TASK_PLANNING'
  | 'TOOL_EXECUTION'
  | 'RESULT_VALIDATION'
  | 'APPROVAL_GATE'
  | 'STRUCTURED_RESPONSE';

export type TraceStepStatus = 'pending' | 'running' | 'completed' | 'blocked' | 'error' | 'stopped';

export interface TraceStep {
  id: TraceStepId;
  index: number;
  label: string;
  status: TraceStepStatus;
  detail: string;
  latencyMs?: number;
  timestamp?: string;
}

export interface CoolingShelter {
  id: string;
  name: string;
  category: string;
  lat: number;
  lon: number;
  distanceKm: number;
  address?: string;
  osmUrl: string;
}

export interface ShelterSearchResult {
  shelters: CoolingShelter[];
  radiusKm: number;
  source: 'overpass' | 'fallback';
  fallbackNotice?: string;
  osmAreaUrl: string;
}

export interface HourlyPeakWindow {
  startTime: string;
  endTime: string;
  peakWbgtC: number;
  peakTempC: number;
  peakHumidityPct: number;
  peakRiskLevel: RiskLevel;
}

export interface WorkRestProtocol {
  workMinutes: number;
  restMinutes: number;
  hydrationMlPerHour: number;
  summary: string;
  actions: string[];
}

export interface WbgtCardData {
  locationName: string;
  country: string;
  latitude: number;
  longitude: number;
  timezone: string;
  observedAt: string;
  occupation: string;
  shiftHours: number;
  temperatureC: number;
  humidityPct: number;
  windSpeedKmh: number;
  precipitationMm: number;
  wetBulbC: number;
  wbgtC: number;
  riskLevel: RiskLevel;
  protocol: WorkRestProtocol;
  peakWindow: HourlyPeakWindow | null;
  shelters: ShelterSearchResult;
  weatherSource?: string;
  checkIn?: {
    type: SafetyCheckInType;
    loggedAt: string;
  };
}

export interface ReliefClauseRow {
  clauseRef: string;
  sourcePosition: string;
  verifiedRebuttal: string;
}

export interface EvidenceChecklistItem {
  id: string;
  label: string;
  required: boolean;
  checked: boolean;
}

export interface ReliefAuditCardData {
  caseId: string;
  jurisdiction: string;
  verdict: ReliefVerdict;
  verdictHeadline: string;
  verdictExplanation: string;
  issuerName: string;
  policyOrClaimRef: string;
  deadlineText: string;
  deadlineUrgent: boolean;
  clauses: ReliefClauseRow[];
  missingEvidence: EvidenceChecklistItem[];
  nextSteps: string[];
  bilingualSummaryEn: string;
  bilingualSummaryLocal: string;
  approvalStatus: ApprovalStatus;
  approvedAt?: string;
  userNotes: string;
  analysisSource: 'gemini' | 'deterministic_fallback';
}

export interface AttachedFileInfo {
  name: string;
  sizeBytes: number;
  mimeType: string;
  extractedText: string;
}

export interface AgentErrorCardData {
  code:
    | 'INVALID_LOCATION'
    | 'WEATHER_OUTAGE'
    | 'WEATHER_RATE_LIMITED'
    | 'MISSING_DOCUMENT'
    | 'AGENT_ERROR';
  title: string;
  message: string;
  suggestion: string;
  retryLocation?: string;
  retryOccupation?: string;
  retryShiftHours?: number;
}

export interface ClientWeatherReadings {
  locationName: string;
  country: string;
  latitude: number;
  longitude: number;
  timezone: string;
  observedAt: string;
  temperatureC: number;
  humidityPct: number;
  windSpeedKmh?: number;
  precipitationMm?: number;
  hourlyTimes?: string[];
  hourlyTemps?: number[];
  hourlyHumidities?: number[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  mode: WorkspaceMode;
  language: LanguageCode;
  attachment?: {
    name: string;
    sizeBytes: number;
    mimeType: string;
  };
  wbgtCard?: WbgtCardData;
  reliefCard?: ReliefAuditCardData;
  errorCard?: AgentErrorCardData;
  trace?: TraceStep[];
  modelUsed?: string;
  fallbackBanner?: string;
  isStreaming?: boolean;
}

export interface ChatSession {
  id: string;
  title: string;
  mode: WorkspaceMode;
  language: LanguageCode;
  createdAt: string;
  updatedAt: string;
  messages: ChatMessage[];
}

export interface SessionTelemetry {
  runsCompleted: number;
  liveWbgtChecks: number;
  safetyCheckIns: number;
  lettersAudited: number;
  approvedPdfs: number;
  lastUpdated: string | null;
}

export interface HealthStatus {
  status?: 'ok';
  geminiConfigured: boolean;
  model: string;
  envSource?: 'GEMINI_API_KEY' | 'API_KEY' | 'GOOGLE_API_KEY' | 'none';
}

export interface AgentRunPayload {
  prompt: string;
  mode: WorkspaceMode;
  language: LanguageCode;
  attachmentText?: string;
  attachmentName?: string;
  clientWeather?: ClientWeatherReadings;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
}

export type AgentSseEvent =
  | { type: 'trace'; step: TraceStep }
  | { type: 'meta'; route: AgentRoute; modelUsed: string; fallbackBanner?: string }
  | { type: 'text_delta'; delta: string }
  | {
      type: 'result';
      content: string;
      route: AgentRoute;
      modelUsed: string;
      fallbackBanner?: string;
      wbgtCard?: WbgtCardData;
      reliefCard?: ReliefAuditCardData;
      errorCard?: AgentErrorCardData;
      trace: TraceStep[];
    }
  | { type: 'error'; message: string };
