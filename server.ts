import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AgentRunPayload, AgentSseEvent, LanguageCode, WorkspaceMode } from './src/shared/types';
import { createIpRateLimiter, getHealthPayload, resolveServerConfig } from './server/config';
import { runCairnAgentStream } from './server/orchestrator';
import { extractPdfTextFromBuffer } from './server/tools';
import { validateClientWeatherReadings } from './server/weatherCache';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB strict limit
const VALID_LANGUAGES = new Set<LanguageCode>(['en', 'ar', 'ta', 'hi', 'ur', 'tl']);
const VALID_MODES = new Set<WorkspaceMode>(['heat', 'relief']);

const checkApiRateLimit = createIpRateLimiter({
  windowMs: 60_000,
  maxRequests: 60,
});

function apiRateLimitMiddleware(req: Request, res: Response, next: NextFunction): void {
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  const result = checkApiRateLimit(clientIp);
  res.setHeader('X-RateLimit-Remaining', String(result.remaining));
  if (!result.allowed) {
    res.setHeader('Retry-After', String(result.resetAfterSec));
    res.status(429).json({
      error: `Too many requests. Please wait ${result.resetAfterSec}s before retrying.`,
    });
    return;
  }
  next();
}

function resolveClientDistDir(): string {
  // When running compiled `dist/server/index.js`, __dirname is `<root>/dist/server`
  const relativeToCompiled = path.resolve(__dirname, '../client');
  if (fs.existsSync(path.join(relativeToCompiled, 'index.html'))) {
    return relativeToCompiled;
  }
  const relativeToCwd = path.resolve(process.cwd(), 'dist/client');
  if (fs.existsSync(path.join(relativeToCwd, 'index.html'))) {
    return relativeToCwd;
  }
  return path.resolve(__dirname, 'dist/client');
}

async function startServer() {
  const app = express();

  // Trust single reverse proxy hop (Render, Railway, Cloud Run, Vercel) for accurate req.ip rate limiting
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '8mb' }));

  // Live health & Gemini configuration check (strictly never exposes API key or partial key)
  app.get('/api/health', (_req, res) => {
    res.json(getHealthPayload());
  });

  // Server-side PDF text extraction with strict 5 MB & magic-header validation
  app.post('/api/extract-pdf', apiRateLimitMiddleware, async (req, res) => {
    try {
      const { filename, base64 } = req.body ?? {};
      if (typeof base64 !== 'string' || base64.length === 0) {
        res.status(400).json({ error: 'No PDF content received.' });
        return;
      }

      const buffer = Buffer.from(base64, 'base64');
      if (buffer.byteLength > MAX_UPLOAD_BYTES) {
        res.status(413).json({ error: 'PDF exceeds the 5 MB file size limit.' });
        return;
      }

      // Verify PDF magic bytes (%PDF-)
      const header = buffer.subarray(0, 5).toString('ascii');
      if (header !== '%PDF-') {
        res.status(400).json({
          error: 'Invalid PDF file header. Please upload a valid .pdf, .txt, or .md document.',
        });
        return;
      }

      const extractedText = await extractPdfTextFromBuffer(buffer);
      if (!extractedText) {
        res.status(422).json({
          error: `Could not extract readable text from "${String(filename || 'document.pdf')}". If this is a scanned image PDF, please copy/paste the text directly.`,
        });
        return;
      }

      res.json({ text: extractedText, charCount: extractedText.length });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'PDF parsing failed.';
      res.status(422).json({ error: `Unable to parse PDF: ${msg}` });
    }
  });

  // Streaming SSE endpoint for the 7-step Autonomous Cairn Agent
  app.post('/api/agent/stream', apiRateLimitMiddleware, async (req, res) => {
    const body = req.body ?? {};
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    const attachmentText =
      typeof body.attachmentText === 'string' ? body.attachmentText.slice(0, 45000) : undefined;
    const attachmentName =
      typeof body.attachmentName === 'string' ? body.attachmentName.slice(0, 180) : undefined;

    if (!prompt && !attachmentText) {
      res.status(400).json({ error: 'Prompt or attached document is required.' });
      return;
    }

    const mode: WorkspaceMode = VALID_MODES.has(body.mode) ? body.mode : 'heat';
    const language: LanguageCode = VALID_LANGUAGES.has(body.language) ? body.language : 'en';
    const clientWeather = validateClientWeatherReadings(body.clientWeather) || undefined;

    const payload: AgentRunPayload = {
      prompt: prompt || `Audit the attached document (${attachmentName || 'file'}).`,
      mode,
      language,
      attachmentText,
      attachmentName,
      clientWeather,
    };

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const abortController = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    });

    const emit = (event: AgentSseEvent) => {
      if (res.writableEnded || abortController.signal.aborted) return;
      res.write(`data: ${JSON.stringify(event)}\n\n`);
    };

    try {
      await runCairnAgentStream(payload, emit, abortController.signal);
    } catch (err) {
      if (!abortController.signal.aborted) {
        const message = err instanceof Error ? err.message : 'Unexpected agent pipeline error.';
        emit({ type: 'error', message });
      }
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  // Return JSON 404 for unknown API paths instead of SPA HTML
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  const isCompiledServer = __filename.includes(`${path.sep}dist${path.sep}server${path.sep}`);
  const clientDistDir = resolveClientDistDir();
  const hasBuiltClient = fs.existsSync(path.join(clientDistDir, 'index.html'));
  const serveProductionStatic =
    process.env.NODE_ENV === 'production' || (isCompiledServer && hasBuiltClient);

  if (!serveProductionStatic) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(clientDistDir));
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api')) {
        next();
        return;
      }
      res.sendFile(path.join(clientDistDir, 'index.html'));
    });
  }

  const config = resolveServerConfig();
  const PORT = config.port;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `Cairn server listening on http://0.0.0.0:${PORT} (mode=${
        serveProductionStatic ? 'production' : 'development'
      }, geminiConfigured=${config.geminiConfigured}, model=${config.modelName}, envSource=${
        config.envSource
      })`
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start Cairn server:', err);
  process.exit(1);
});
