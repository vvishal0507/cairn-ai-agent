export type GeminiEnvSource = 'GEMINI_API_KEY' | 'API_KEY' | 'GOOGLE_API_KEY' | 'none';

export interface ServerConfig {
  apiKey: string;
  geminiConfigured: boolean;
  modelName: string;
  envSource: GeminiEnvSource;
  port: number;
}

export interface HealthCheckPayload {
  status: 'ok';
  geminiConfigured: boolean;
  model: string;
  envSource: GeminiEnvSource;
}

const PLACEHOLDER_KEYS = new Set([
  'MY_GEMINI_API_KEY',
  'your_gemini_api_key_here',
  'YOUR_GEMINI_API_KEY',
  'REPLACE_ME',
]);

function cleanSecret(raw: string | undefined): string {
  const trimmed = (raw || '').trim();
  if (!trimmed || PLACEHOLDER_KEYS.has(trimmed)) {
    return '';
  }
  return trimmed;
}

/**
 * Resolves server-only Gemini and runtime configuration strictly from process.env.
 * Never returns or logs raw secrets in public responses.
 */
export function resolveServerConfig(
  env: Record<string, string | undefined> = process.env
): ServerConfig {
  const fromGemini = cleanSecret(env.GEMINI_API_KEY);
  const fromApi = cleanSecret(env.API_KEY);
  const fromGoogle = cleanSecret(env.GOOGLE_API_KEY);

  const apiKey = (fromGemini || fromApi || fromGoogle || '').trim();

  let envSource: GeminiEnvSource = 'none';
  if (fromGemini) {
    envSource = 'GEMINI_API_KEY';
  } else if (fromApi) {
    envSource = 'API_KEY';
  } else if (fromGoogle) {
    envSource = 'GOOGLE_API_KEY';
  }

  const rawModel = (env.GEMINI_MODEL || '').trim();
  const modelName = rawModel || 'gemini-3.5-flash-lite';

  const parsedPort = Number(env.PORT);
  const port =
    Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort <= 65535
      ? parsedPort
      : 3000;

  return {
    apiKey,
    geminiConfigured: Boolean(apiKey),
    modelName,
    envSource,
    port,
  };
}

export function getHealthPayload(
  env: Record<string, string | undefined> = process.env
): HealthCheckPayload {
  const cfg = resolveServerConfig(env);
  return {
    status: 'ok',
    geminiConfigured: cfg.geminiConfigured,
    model: cfg.modelName,
    envSource: cfg.envSource,
  };
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAfterSec: number;
}

export function createIpRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  maxEntries?: number;
}) {
  const { windowMs, maxRequests, maxEntries = 5000 } = options;
  const buckets = new Map<string, { count: number; resetAt: number }>();

  return function checkLimit(ip: string, nowMs = Date.now()): RateLimitResult {
    const key = ip || 'unknown';
    const existing = buckets.get(key);

    if (!existing || nowMs >= existing.resetAt) {
      if (buckets.size >= maxEntries) {
        for (const [k, v] of buckets) {
          if (nowMs >= v.resetAt) buckets.delete(k);
        }
        if (buckets.size >= maxEntries) {
          const oldestKey = buckets.keys().next().value;
          if (oldestKey !== undefined) buckets.delete(oldestKey);
        }
      }
      const resetAt = nowMs + windowMs;
      buckets.set(key, { count: 1, resetAt });
      return {
        allowed: true,
        remaining: Math.max(0, maxRequests - 1),
        resetAfterSec: Math.ceil(windowMs / 1000),
      };
    }

    if (existing.count >= maxRequests) {
      return {
        allowed: false,
        remaining: 0,
        resetAfterSec: Math.max(1, Math.ceil((existing.resetAt - nowMs) / 1000)),
      };
    }

    existing.count += 1;
    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - existing.count),
      resetAfterSec: Math.max(1, Math.ceil((existing.resetAt - nowMs) / 1000)),
    };
  };
}
