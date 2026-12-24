import test from 'node:test';
import assert from 'node:assert/strict';
import { createIpRateLimiter, getHealthPayload, resolveServerConfig } from './config';

test('resolveServerConfig enforces exact API key fallback order and rejects placeholders', () => {
  const none = resolveServerConfig({ GEMINI_API_KEY: 'your_gemini_api_key_here' });
  assert.equal(none.geminiConfigured, false);
  assert.equal(none.apiKey, '');
  assert.equal(none.envSource, 'none');
  assert.equal(none.modelName, 'gemini-3.5-flash-lite');
  assert.equal(none.port, 3000);

  const primary = resolveServerConfig({
    GEMINI_API_KEY: '  primary-secret  ',
    API_KEY: 'secondary-secret',
    GOOGLE_API_KEY: 'tertiary-secret',
  });
  assert.equal(primary.geminiConfigured, true);
  assert.equal(primary.apiKey, 'primary-secret');
  assert.equal(primary.envSource, 'GEMINI_API_KEY');

  const second = resolveServerConfig({
    GEMINI_API_KEY: 'MY_GEMINI_API_KEY',
    API_KEY: 'secondary-secret',
    GOOGLE_API_KEY: 'tertiary-secret',
  });
  assert.equal(second.geminiConfigured, true);
  assert.equal(second.apiKey, 'secondary-secret');
  assert.equal(second.envSource, 'API_KEY');

  const third = resolveServerConfig({
    GOOGLE_API_KEY: 'tertiary-secret',
  });
  assert.equal(third.geminiConfigured, true);
  assert.equal(third.apiKey, 'tertiary-secret');
  assert.equal(third.envSource, 'GOOGLE_API_KEY');
});

test('resolveServerConfig parses GEMINI_MODEL and PORT safely', () => {
  const custom = resolveServerConfig({
    GEMINI_MODEL: '  gemini-helium  ',
    PORT: '8080',
  });
  assert.equal(custom.modelName, 'gemini-helium');
  assert.equal(custom.port, 8080);

  const invalidPort = resolveServerConfig({ PORT: 'not-a-port' });
  assert.equal(invalidPort.port, 3000);
});

test('getHealthPayload returns exact schema and never leaks API key', () => {
  const secret = 'AIzaSyTestFakeSecretValue1234567890';
  const payload = getHealthPayload({ GEMINI_API_KEY: secret });
  assert.deepEqual(payload, {
    status: 'ok',
    geminiConfigured: true,
    model: 'gemini-3.5-flash-lite',
    envSource: 'GEMINI_API_KEY',
  });
  assert.equal(JSON.stringify(payload).includes(secret), false);
});

test('createIpRateLimiter enforces per-IP limits and resets after window', () => {
  const check = createIpRateLimiter({ windowMs: 10_000, maxRequests: 2 });
  assert.equal(check('203.0.113.1', 1000).allowed, true);
  assert.equal(check('203.0.113.1', 2000).allowed, true);
  assert.equal(check('203.0.113.1', 3000).allowed, false);
  // Different IP is unaffected
  assert.equal(check('203.0.113.2', 3000).allowed, true);
  // Original IP resets after window expires
  assert.equal(check('203.0.113.1', 11_500).allowed, true);
});
