# Cairn — Autonomous Climate-Action & Post-Disaster Relief Agent

**Climate Action Before Impact. Verified Recovery After.**

Cairn is a full-stack autonomous AI agent built with React, Vite, Express, TypeScript, and the server-side `@google/genai` SDK. It combines live Open-Meteo WBGT heat-stress telemetry, OpenStreetMap Overpass cooling shelter mapping, and human-in-the-loop (HITL) post-disaster insurance/FEMA letter auditing with verified PDF appeal packet generation.

## Quick Start (Local Development)

1. Copy `.env.example` to `.env` and add your Gemini API key:
   ```bash
   cp .env.example .env
   ```
2. Install dependencies and start the development server:
   ```bash
   npm install
   npm run dev
   ```
3. Open `http://localhost:3000`.

## Production Build & Single-Server Start

```bash
npm run build
npm start
```

- `npm run build` compiles the React client into `dist/client` and the Express server into `dist/server/index.js`.
- `npm start` runs `node dist/server/index.js`, serving both `/api/*` and the compiled SPA from one server bound to `0.0.0.0:${PORT:-3000}`.

## Cloud Deployment (Render, Railway, Google Cloud Run)

Push this repository to GitHub and configure a single environment variable in your hosting provider's dashboard — no code edits required:

| Variable | Required | Default | Description |
| :--- | :--- | :--- | :--- |
| `GEMINI_API_KEY` | Yes (for live Gemini AI) | — | Server-side Gemini API key (never prefixed with `VITE_`). Also falls back to `API_KEY` or `GOOGLE_API_KEY`. |
| `GEMINI_MODEL` | No | `gemini-3.5-flash-lite` | Gemini model ID used by the backend agent. |
| `PORT` | No | `3000` | HTTP listen port (injected automatically by Render, Railway, and Cloud Run). |

### Health Check
`GET /api/health` returns live readiness and configuration status without exposing any secret values:
```json
{
  "status": "ok",
  "geminiConfigured": true,
  "model": "gemini-3.5-flash-lite",
  "envSource": "GEMINI_API_KEY"
}
```

### Platform Commands
- **Render**: Connect the GitHub repo (auto-detects `render.yaml`), or set Build Command `npm install && npm run build`, Start Command `npm start`, Health Check Path `/api/health`, and add `GEMINI_API_KEY`.
- **Railway**: Connect the GitHub repo, set `GEMINI_API_KEY` in Variables — Railway auto-runs `npm run build` and `npm start`.
- **Google Cloud Run**: Deploy directly from source or the included `Dockerfile`, setting `GEMINI_API_KEY` as a runtime secret/environment variable.
