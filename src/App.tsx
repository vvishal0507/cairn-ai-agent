import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  FileSearch,
  FileText,
  Pencil,
  RotateCw,
  ShieldCheck,
  Thermometer,
} from 'lucide-react';
import type {
  AgentSseEvent,
  AttachedFileInfo,
  ChatMessage,
  ChatSession,
  HealthStatus,
  LanguageCode,
  SafetyCheckInType,
  SessionTelemetry,
  TraceStep,
  WorkspaceMode,
} from './shared/types';
import { DEMO_PRESETS, getUiStrings, isRtlLanguage } from './shared/i18n';
import {
  incrementTelemetry,
  loadLanguage,
  loadSessions,
  loadTelemetry,
  loadTheme,
  resetTelemetry,
  saveLanguage,
  saveSessions,
  saveTheme,
} from './utils/storage';
import { generateApprovedClaimPdf } from './utils/pdfGenerator';
import { buildClientFallbackWbgtCard, fetchBrowserOpenMeteo } from './utils/clientWeather';
import { CairnLogo } from './components/CairnLogo';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { Composer } from './components/Composer';
import { WbgtCard } from './components/WbgtCard';
import { ReliefAuditCard } from './components/ReliefAuditCard';
import { TraceDrawer } from './components/TraceDrawer';
import { ImpactModal } from './components/ImpactModal';

function createId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function deriveSessionTitle(prompt: string, attachmentName?: string): string {
  const clean = prompt.replace(/\s+/g, ' ').trim();
  if (clean) return clean.slice(0, 44) + (clean.length > 44 ? '…' : '');
  if (attachmentName) return `Audit: ${attachmentName}`;
  return 'New Session';
}

function renderCleanText(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[#111827] dark:text-[#F3F4F6]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export default function App() {
  const [sessions, setSessions] = useState<ChatSession[]>(() => loadSessions());
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [mode, setMode] = useState<WorkspaceMode>('heat');
  const [language, setLanguage] = useState<LanguageCode>(() => loadLanguage());
  const [theme, setTheme] = useState<'light' | 'dark'>(() => loadTheme());
  const [telemetry, setTelemetry] = useState<SessionTelemetry>(() => loadTelemetry());
  const [health, setHealth] = useState<HealthStatus>({
    geminiConfigured: false,
    model: 'Checking...',
  });

  const [sidebarOpenDesktop, setSidebarOpenDesktop] = useState(true);
  const [sidebarOpenMobile, setSidebarOpenMobile] = useState(false);
  const [traceOpen, setTraceOpen] = useState(false);
  const [impactOpen, setImpactOpen] = useState(false);

  const [composerText, setComposerText] = useState('');
  const [attachment, setAttachment] = useState<AttachedFileInfo | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const [liveTrace, setLiveTrace] = useState<TraceStep[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState('');

  const abortRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const t = getUiStrings(language);
  const isRtl = isRtlLanguage(language);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) || null,
    [sessions, activeSessionId]
  );

  // Sync Dark Mode on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    saveTheme(theme);
  }, [theme]);

  // Sync Language & RTL direction on <html>
  useEffect(() => {
    const root = document.documentElement;
    root.lang = language;
    root.dir = isRtl ? 'rtl' : 'ltr';
    saveLanguage(language);
  }, [language, isRtl]);

  // Persist sessions to localStorage
  useEffect(() => {
    saveSessions(sessions);
  }, [sessions]);

  // Fetch server Gemini availability
  useEffect(() => {
    let active = true;
    fetch('/api/health')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((data: HealthStatus) => {
        if (active && typeof data.geminiConfigured === 'boolean') {
          setHealth(data);
        }
      })
      .catch(() => {
        if (active) {
          setHealth({
            status: 'ok',
            geminiConfigured: false,
            model: 'gemini-3.5-flash-lite',
            envSource: 'none',
          });
        }
      });
    return () => {
      active = false;
    };
  }, []);

  // Scroll to bottom when active messages change
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [activeSession?.messages.length, isStreaming]);

  const displayedTrace: TraceStep[] = useMemo(() => {
    if (liveTrace.length > 0) return liveTrace;
    if (!activeSession) return [];
    for (let i = activeSession.messages.length - 1; i >= 0; i--) {
      const m = activeSession.messages[i];
      if (m.role === 'assistant' && m.trace && m.trace.length > 0) {
        return m.trace;
      }
    }
    return [];
  }, [liveTrace, activeSession]);

  const lastModelUsed = useMemo(() => {
    if (!activeSession) return undefined;
    for (let i = activeSession.messages.length - 1; i >= 0; i--) {
      const m = activeSession.messages[i];
      if (m.role === 'assistant' && m.modelUsed) return m.modelUsed;
    }
    return undefined;
  }, [activeSession]);

  const handleStop = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsStreaming(false);

    const markStopped = (steps: TraceStep[]): TraceStep[] =>
      steps.map((step) =>
        step.status === 'running'
          ? {
              ...step,
              status: 'stopped',
              detail: 'Stopped by user.',
              timestamp: new Date().toISOString(),
            }
          : step
      );

    let stoppedTraceSnapshot: TraceStep[] = [];
    setLiveTrace((prev) => {
      stoppedTraceSnapshot = markStopped(prev);
      return stoppedTraceSnapshot;
    });

    if (activeSessionId) {
      setSessions((prev) =>
        prev.map((s) =>
          s.id !== activeSessionId
            ? s
            : {
                ...s,
                messages: s.messages.map((m) =>
                  m.isStreaming
                    ? {
                        ...m,
                        isStreaming: false,
                        content: m.content || 'Generation stopped by user.',
                        trace:
                          m.trace && m.trace.length > 0
                            ? markStopped(m.trace)
                            : stoppedTraceSnapshot.length > 0
                              ? stoppedTraceSnapshot
                              : undefined,
                      }
                    : m
                ),
              }
        )
      );
    }
  };

  const runAgentTurn = async (options: {
    prompt: string;
    runMode: WorkspaceMode;
    file?: AttachedFileInfo | null;
    replaceFromMessageId?: string;
    targetSessionId?: string | null;
  }) => {
    const cleanPrompt = options.prompt.trim();
    if (!cleanPrompt && !options.file) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const now = new Date().toISOString();
    const userMsgId = createId('usr');
    const assistantMsgId = createId('ast');

    const userMsg: ChatMessage = {
      id: userMsgId,
      role: 'user',
      content: cleanPrompt || `Attached document: ${options.file?.name}`,
      createdAt: now,
      mode: options.runMode,
      language,
      attachment: options.file
        ? {
            name: options.file.name,
            sizeBytes: options.file.sizeBytes,
            mimeType: options.file.mimeType,
          }
        : undefined,
    };

    const assistantPlaceholder: ChatMessage = {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      createdAt: now,
      mode: options.runMode,
      language,
      isStreaming: true,
    };

    let sessionId = options.targetSessionId ?? activeSessionId;
    if (!sessionId) {
      sessionId = createId('ses');
      const newSession: ChatSession = {
        id: sessionId,
        title: deriveSessionTitle(cleanPrompt, options.file?.name),
        mode: options.runMode,
        language,
        createdAt: now,
        updatedAt: now,
        messages: [userMsg, assistantPlaceholder],
      };
      setSessions((prev) => [newSession, ...prev]);
      setActiveSessionId(sessionId);
    } else {
      const existingId = sessionId;
      setSessions((prev) =>
        prev.map((s) => {
          if (s.id !== existingId) return s;
          let baseMessages = s.messages;
          if (options.replaceFromMessageId) {
            const idx = baseMessages.findIndex((m) => m.id === options.replaceFromMessageId);
            if (idx >= 0) {
              baseMessages = baseMessages.slice(0, idx);
            }
          }
          return {
            ...s,
            mode: options.runMode,
            updatedAt: now,
            messages: [...baseMessages, userMsg, assistantPlaceholder],
          };
        })
      );
    }

    setMode(options.runMode);
    setComposerText('');
    setAttachment(null);
    setEditingMsgId(null);
    setIsStreaming(true);
    setLiveTrace([]);

    try {
      const executeStreamAttempt = async (
        clientWeather?: Awaited<ReturnType<typeof fetchBrowserOpenMeteo>>
      ): Promise<Extract<AgentSseEvent, { type: 'result' }> | null> => {
        const response = await fetch('/api/agent/stream', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: cleanPrompt,
            mode: options.runMode,
            language,
            attachmentText: options.file?.extractedText,
            attachmentName: options.file?.name,
            ...(clientWeather ? { clientWeather } : {}),
          }),
          signal: controller.signal,
        });

        if (!response.ok || !response.body) {
          const errText = await response.text().catch(() => 'Agent request failed.');
          throw new Error(errText || `HTTP ${response.status}`);
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let finalResult: Extract<AgentSseEvent, { type: 'result' }> | null = null;

        const applyEvent = (ev: AgentSseEvent) => {
          if (ev.type === 'trace') {
            setLiveTrace((prev) => {
              const idx = prev.findIndex((s) => s.id === ev.step.id);
              if (idx >= 0) {
                const next = [...prev];
                next[idx] = ev.step;
                return next;
              }
              return [...prev, ev.step];
            });
            return;
          }

          if (ev.type === 'text_delta') {
            setSessions((prev) =>
              prev.map((s) =>
                s.id !== sessionId
                  ? s
                  : {
                      ...s,
                      messages: s.messages.map((m) =>
                        m.id === assistantMsgId ? { ...m, content: m.content + ev.delta } : m
                      ),
                    }
              )
            );
            return;
          }

          if (ev.type === 'result') {
            finalResult = ev;
            // Defer committing a server rate-limit error until browser-IP Open-Meteo fallback is attempted
            const canTryBrowserFallback =
              !clientWeather &&
              (ev.errorCard?.code === 'WEATHER_RATE_LIMITED' ||
                ev.errorCard?.code === 'WEATHER_OUTAGE') &&
              Boolean(ev.errorCard.retryLocation);

            if (canTryBrowserFallback) {
              return;
            }

            setLiveTrace(ev.trace);
            setSessions((prev) =>
              prev.map((s) =>
                s.id !== sessionId
                  ? s
                  : {
                      ...s,
                      updatedAt: new Date().toISOString(),
                      messages: s.messages.map((m) =>
                        m.id === assistantMsgId
                          ? {
                              ...m,
                              content: ev.content,
                              wbgtCard: ev.wbgtCard,
                              reliefCard: ev.reliefCard,
                              errorCard: ev.errorCard,
                              trace: ev.trace,
                              modelUsed: ev.modelUsed,
                              fallbackBanner: ev.fallbackBanner,
                              isStreaming: false,
                            }
                          : m
                      ),
                    }
              )
            );

            const nextTelemetry = incrementTelemetry({
              runsCompleted: 1,
              liveWbgtChecks: ev.wbgtCard ? 1 : 0,
              lettersAudited: ev.reliefCard ? 1 : 0,
            });
            setTelemetry(nextTelemetry);
            return;
          }

          if (ev.type === 'error') {
            setSessions((prev) =>
              prev.map((s) =>
                s.id !== sessionId
                  ? s
                  : {
                      ...s,
                      messages: s.messages.map((m) =>
                        m.id === assistantMsgId
                          ? {
                              ...m,
                              content: ev.message,
                              errorCard: {
                                code: 'AGENT_ERROR',
                                title: 'Agent Pipeline Error',
                                message: ev.message,
                                suggestion: 'Retry the request or switch to another city/letter.',
                              },
                              isStreaming: false,
                            }
                          : m
                      ),
                    }
              )
            );
          }
        };

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const parts = buffer.split('\n\n');
          buffer = parts.pop() || '';
          for (const rawBlock of parts) {
            const line = rawBlock.split('\n').find((l) => l.startsWith('data: '));
            if (!line) continue;
            try {
              const parsed = JSON.parse(line.slice(6)) as AgentSseEvent;
              applyEvent(parsed);
            } catch {
              // Ignore malformed SSE chunk
            }
          }
        }

        return finalResult;
      };

      const firstResult = await executeStreamAttempt(undefined);

      // Layer (c): If the cloud host IP was rate-limited (HTTP 429) or blocked by Open-Meteo,
      // fetch live Open-Meteo readings directly from the user's browser IP and complete WBGT.
      if (
        firstResult &&
        (firstResult.errorCard?.code === 'WEATHER_RATE_LIMITED' ||
          firstResult.errorCard?.code === 'WEATHER_OUTAGE') &&
        firstResult.errorCard.retryLocation &&
        !controller.signal.aborted
      ) {
        const retryLoc = firstResult.errorCard.retryLocation;
        const retryOcc = firstResult.errorCard.retryOccupation || 'Outdoor worker';
        const retryHours = firstResult.errorCard.retryShiftHours || 8;

        const browserReadings = await fetchBrowserOpenMeteo(retryLoc, controller.signal);
        if (browserReadings && !controller.signal.aborted) {
          try {
            await executeStreamAttempt(browserReadings);
          } catch {
            // Final client-side deterministic WBGT fallback if backend retry fails
            const localCard = buildClientFallbackWbgtCard(browserReadings, retryOcc, retryHours);
            const fallbackSummary = `• Live ${localCard.locationName} Outdoor WBGT is ${localCard.wbgtC.toFixed(
              1
            )}°C (${localCard.riskLevel}) at ${localCard.temperatureC.toFixed(1)}°C air temp and ${
              localCard.humidityPct
            }% RH (fetched directly via browser).\n• Follow ${localCard.protocol.workMinutes}m work / ${
              localCard.protocol.restMinutes
            }m shaded rest with ${localCard.protocol.hydrationMlPerHour} mL/hr fluids.`;
            setSessions((prev) =>
              prev.map((s) =>
                s.id !== sessionId
                  ? s
                  : {
                      ...s,
                      updatedAt: new Date().toISOString(),
                      messages: s.messages.map((m) =>
                        m.id === assistantMsgId
                          ? {
                              ...m,
                              content: fallbackSummary,
                              wbgtCard: localCard,
                              errorCard: undefined,
                              modelUsed: 'Browser Open-Meteo',
                              isStreaming: false,
                            }
                          : m
                      ),
                    }
              )
            );
            setTelemetry(incrementTelemetry({ runsCompleted: 1, liveWbgtChecks: 1 }));
          }
        } else if (!controller.signal.aborted) {
          // Browser fetch also failed — commit the honest inline error recovery card
          setLiveTrace(firstResult.trace);
          setSessions((prev) =>
            prev.map((s) =>
              s.id !== sessionId
                ? s
                : {
                    ...s,
                    updatedAt: new Date().toISOString(),
                    messages: s.messages.map((m) =>
                      m.id === assistantMsgId
                        ? {
                            ...m,
                            content: firstResult.content,
                            errorCard: firstResult.errorCard,
                            trace: firstResult.trace,
                            modelUsed: firstResult.modelUsed,
                            isStreaming: false,
                          }
                        : m
                    ),
                  }
            )
          );
        }
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      const msg =
        err instanceof Error
          ? err.message
          : 'Network error while connecting to Cairn agent server.';
      setSessions((prev) =>
        prev.map((s) =>
          s.id !== sessionId
            ? s
            : {
                ...s,
                messages: s.messages.map((m) =>
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        content: msg,
                        errorCard: {
                          code: 'AGENT_ERROR',
                          title: 'Connection Interrupted',
                          message: msg,
                          suggestion: 'Check your connection and click Retry below.',
                        },
                        isStreaming: false,
                      }
                    : m
                ),
              }
        )
      );
    } finally {
      setIsStreaming(false);
      abortRef.current = null;
    }
  };

  const handleSubmitComposer = () => {
    runAgentTurn({
      prompt: composerText,
      runMode: mode,
      file: attachment,
    });
  };

  const handleRunDemo = (presetId: 'dubai_wbgt' | 'uae_flood' | 'us_fema') => {
    const preset = DEMO_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    if (window.innerWidth >= 1024) {
      setTraceOpen(true);
    }
    runAgentTurn({
      prompt: preset.prompt,
      runMode: preset.mode,
      targetSessionId: activeSessionId,
    });
  };

  const handleNewSession = () => {
    abortRef.current?.abort();
    setIsStreaming(false);
    setActiveSessionId(null);
    setLiveTrace([]);
    setComposerText('');
    setAttachment(null);
    setEditingMsgId(null);
  };

  const handleDeleteSession = (id: string) => {
    setSessions((prev) => prev.filter((s) => s.id !== id));
    if (activeSessionId === id) {
      setActiveSessionId(null);
      setLiveTrace([]);
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // Fallback ignored in restricted clipboard environments
    }
  };

  const handleRetryAssistant = (assistantMsgIndex: number) => {
    if (!activeSession) return;
    const prevUser = activeSession.messages[assistantMsgIndex - 1];
    if (!prevUser || prevUser.role !== 'user') return;
    runAgentTurn({
      prompt: prevUser.content,
      runMode: prevUser.mode,
      replaceFromMessageId: prevUser.id,
      targetSessionId: activeSession.id,
    });
  };

  const handleSafetyCheckIn = (messageId: string, checkInType: SafetyCheckInType) => {
    if (!activeSessionId) return;
    const loggedAt = new Date().toISOString();
    setSessions((prev) =>
      prev.map((s) =>
        s.id !== activeSessionId
          ? s
          : {
              ...s,
              messages: s.messages.map((m) =>
                m.id === messageId && m.wbgtCard
                  ? {
                      ...m,
                      wbgtCard: {
                        ...m.wbgtCard,
                        checkIn: { type: checkInType, loggedAt },
                      },
                    }
                  : m
              ),
            }
      )
    );
    setTelemetry(incrementTelemetry({ safetyCheckIns: 1 }));
  };

  const handleToggleEvidence = (messageId: string, evidenceId: string) => {
    if (!activeSessionId) return;
    setSessions((prev) =>
      prev.map((s) =>
        s.id !== activeSessionId
          ? s
          : {
              ...s,
              messages: s.messages.map((m) =>
                m.id === messageId && m.reliefCard
                  ? {
                      ...m,
                      reliefCard: {
                        ...m.reliefCard,
                        missingEvidence: m.reliefCard.missingEvidence.map((item) =>
                          item.id === evidenceId ? { ...item, checked: !item.checked } : item
                        ),
                      },
                    }
                  : m
              ),
            }
      )
    );
  };

  const handleUpdateNotes = (messageId: string, notes: string) => {
    if (!activeSessionId) return;
    setSessions((prev) =>
      prev.map((s) =>
        s.id !== activeSessionId
          ? s
          : {
              ...s,
              messages: s.messages.map((m) =>
                m.id === messageId && m.reliefCard
                  ? { ...m, reliefCard: { ...m.reliefCard, userNotes: notes } }
                  : m
              ),
            }
      )
    );
  };

  const handleApproveAndDownload = (messageId: string) => {
    if (!activeSession) return;
    const msg = activeSession.messages.find((m) => m.id === messageId);
    if (!msg?.reliefCard) return;

    const approvedAt = new Date().toISOString();
    const approvedCard = {
      ...msg.reliefCard,
      approvalStatus: 'APPROVED' as const,
      approvedAt,
    };

    // Trigger real jsPDF packet generation (strictly gated on explicit human approval)
    generateApprovedClaimPdf(approvedCard, approvedCard.userNotes, language, true);

    // Update message state + HITL trace step to completed
    setSessions((prev) =>
      prev.map((s) =>
        s.id !== activeSession.id
          ? s
          : {
              ...s,
              messages: s.messages.map((m) =>
                m.id === messageId
                  ? {
                      ...m,
                      reliefCard: approvedCard,
                      trace: m.trace?.map((step) =>
                        step.id === 'APPROVAL_GATE'
                          ? {
                              ...step,
                              status: 'completed',
                              detail: `APPROVED by human at ${new Date(
                                approvedAt
                              ).toLocaleTimeString()} — Claim & Appeal Packet PDF generated.`,
                            }
                          : step
                      ),
                    }
                  : m
              ),
            }
      )
    );

    setLiveTrace((prev) =>
      prev.map((step) =>
        step.id === 'APPROVAL_GATE'
          ? {
              ...step,
              status: 'completed',
              detail: 'APPROVED by human — Claim & Appeal Packet PDF generated.',
            }
          : step
      )
    );

    setTelemetry(incrementTelemetry({ approvedPdfs: 1 }));
  };

  const handleRejectRelief = (messageId: string) => {
    if (!activeSessionId) return;
    setSessions((prev) =>
      prev.map((s) =>
        s.id !== activeSessionId
          ? s
          : {
              ...s,
              messages: s.messages.map((m) =>
                m.id === messageId && m.reliefCard
                  ? {
                      ...m,
                      reliefCard: {
                        ...m.reliefCard,
                        approvalStatus: 'REJECTED',
                      },
                      trace: m.trace?.map((step) =>
                        step.id === 'APPROVAL_GATE'
                          ? {
                              ...step,
                              status: 'blocked',
                              detail: 'REJECTED by human — PDF export remains locked.',
                            }
                          : step
                      ),
                    }
                  : m
              ),
            }
      )
    );
  };

  const isEmptyState = !activeSession || activeSession.messages.length === 0;

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="flex h-dvh w-full overflow-hidden bg-[#FAFAFA] dark:bg-[#0F1115] text-[#111827] dark:text-[#F3F4F6]"
    >
      {/* Collapsible Left Sidebar */}
      <Sidebar
        openDesktop={sidebarOpenDesktop}
        openMobile={sidebarOpenMobile}
        onCollapseDesktop={() => setSidebarOpenDesktop(false)}
        onCloseMobile={() => setSidebarOpenMobile(false)}
        sessions={sessions}
        activeSessionId={activeSessionId}
        mode={mode}
        language={language}
        theme={theme}
        health={health}
        onNewSession={handleNewSession}
        onSelectSession={(id) => {
          setActiveSessionId(id);
          setLiveTrace([]);
          const target = sessions.find((s) => s.id === id);
          if (target) setMode(target.mode);
        }}
        onDeleteSession={handleDeleteSession}
        onChangeMode={setMode}
        onChangeLanguage={setLanguage}
        onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
        onOpenImpactModal={() => setImpactOpen(true)}
      />

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <TopBar
          sidebarOpenDesktop={sidebarOpenDesktop}
          onOpenSidebarDesktop={() => setSidebarOpenDesktop(true)}
          onOpenSidebarMobile={() => setSidebarOpenMobile(true)}
          mode={mode}
          language={language}
          onChangeLanguage={setLanguage}
          health={health}
          lastModelUsed={lastModelUsed}
          traceOpen={traceOpen}
          onToggleTrace={() => setTraceOpen((v) => !v)}
          traceCount={displayedTrace.length}
        />

        {/* Workspace Viewport + Collapsible Right Trace Drawer */}
        <div className="flex-1 flex min-h-0 overflow-hidden">
          <main className="flex-1 flex flex-col min-w-0 overflow-hidden">
            {isEmptyState ? (
              /* Clean Centered Empty Index State (ChatGPT / Gemini / Claude / Muse style) */
              <div className="flex-1 overflow-y-auto flex flex-col items-center justify-center px-4 py-8">
                <div className="w-full max-w-2xl flex flex-col items-center space-y-6">
                  <div className="flex flex-col items-center text-center space-y-3">
                    <CairnLogo size={40} />
                    <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#111827] dark:text-[#F3F4F6] text-balance">
                      {t.emptyHeading}
                    </h1>
                  </div>

                  <Composer
                    value={composerText}
                    onChange={setComposerText}
                    mode={mode}
                    onChangeMode={setMode}
                    language={language}
                    attachment={attachment}
                    onChangeAttachment={setAttachment}
                    isStreaming={isStreaming}
                    onSubmit={handleSubmitComposer}
                    onStop={handleStop}
                  />

                  {/* 3 Ultra-Compact One-Click Competition Demo Chips */}
                  <div className="flex flex-wrap items-center justify-center gap-2 w-full">
                    {DEMO_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleRunDemo(preset.id)}
                        className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium bg-[#FFFFFF] dark:bg-[#161920] border border-[#E5E7EB] dark:border-[#262A34] text-[#374151] dark:text-[#D1D5DB] hover:border-[#D97706] hover:text-[#111827] dark:hover:text-[#F3F4F6] transition-colors cursor-pointer whitespace-nowrap"
                      >
                        {preset.mode === 'heat' ? (
                          <Thermometer className="w-3.5 h-3.5 text-[#D97706] shrink-0" />
                        ) : preset.id === 'uae_flood' ? (
                          <FileSearch className="w-3.5 h-3.5 text-[#D97706] shrink-0" />
                        ) : (
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        )}
                        <span>{preset.shortTitle}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              /* Active Conversation Stream */
              <>
                <div className="flex-1 overflow-y-auto px-4 py-6">
                  <div className="mx-auto w-full max-w-3xl space-y-6">
                    {activeSession.messages.map((msg, idx) => (
                      <article
                        key={msg.id}
                        className={`flex flex-col ${
                          msg.role === 'user' ? 'items-end' : 'items-start'
                        }`}
                      >
                        {msg.role === 'user' ? (
                          <div className="max-w-[88%] sm:max-w-[80%] space-y-1.5">
                            {editingMsgId === msg.id ? (
                              <div className="rounded-2xl border border-[#D97706] bg-[#FFFFFF] dark:bg-[#161920] p-3 space-y-2 w-full min-w-[260px]">
                                <textarea
                                  value={editingDraft}
                                  onChange={(e) => setEditingDraft(e.target.value)}
                                  rows={3}
                                  aria-label="Edit message"
                                  className="w-full resize-none rounded-lg bg-white dark:bg-[#161920] text-sm text-[#111827] dark:text-gray-100 placeholder:text-[#6B7280] dark:placeholder:text-gray-400 focus:outline-none"
                                />
                                <div className="flex items-center justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setEditingMsgId(null)}
                                    className="px-2.5 py-1 rounded-lg text-xs text-[#6B7280] hover:text-[#111827] dark:hover:text-[#F3F4F6] cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      runAgentTurn({
                                        prompt: editingDraft,
                                        runMode: msg.mode,
                                        replaceFromMessageId: msg.id,
                                        targetSessionId: activeSession.id,
                                      })
                                    }
                                    className="px-3 py-1 rounded-lg text-xs font-semibold bg-[#D97706] text-white hover:bg-[#B45309] cursor-pointer"
                                  >
                                    Resubmit
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <>
                                <div className="rounded-2xl bg-[#111827] dark:bg-[#232834] text-white px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words">
                                  {msg.attachment && (
                                    <div className="mb-1.5 inline-flex items-center gap-1.5 rounded-md bg-white/10 px-2 py-0.5 text-[11px] font-mono">
                                      <FileText className="w-3 h-3" />
                                      <span>{msg.attachment.name}</span>
                                    </div>
                                  )}
                                  <div>{msg.content}</div>
                                </div>
                                <div className="flex items-center justify-end gap-2 px-1">
                                  <button
                                    type="button"
                                    onClick={() => handleCopy(msg.id, msg.content)}
                                    aria-label="Copy user prompt"
                                    className="inline-flex items-center gap-1 text-[11px] text-[#6B7280] hover:text-[#111827] dark:hover:text-[#F3F4F6] cursor-pointer"
                                  >
                                    {copiedId === msg.id ? (
                                      <Check className="w-3 h-3 text-emerald-600" />
                                    ) : (
                                      <Copy className="w-3 h-3" />
                                    )}
                                    <span>{copiedId === msg.id ? t.copied : t.copy}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingMsgId(msg.id);
                                      setEditingDraft(msg.content);
                                    }}
                                    aria-label="Edit and resubmit prompt"
                                    className="inline-flex items-center gap-1 text-[11px] text-[#6B7280] hover:text-[#111827] dark:hover:text-[#F3F4F6] cursor-pointer"
                                  >
                                    <Pencil className="w-3 h-3" />
                                    <span>{t.edit}</span>
                                  </button>
                                </div>
                              </>
                            )}
                          </div>
                        ) : (
                          <div className="w-full space-y-2">
                            <div className="flex items-center gap-2">
                              <CairnLogo size={18} />
                              <span className="text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]">
                                Cairn
                              </span>
                              {msg.modelUsed && (
                                <span className="text-[11px] font-mono text-[#6B7280] dark:text-[#9CA3AF]">
                                  · {msg.modelUsed}
                                </span>
                              )}
                            </div>

                            {/* Honest Fallback Banner if Gemini unavailable / rate-limited */}
                            {msg.fallbackBanner && (
                              <div
                                role="status"
                                className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/8 px-3.5 py-2 text-xs text-amber-900 dark:text-amber-200"
                              >
                                <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
                                <span>{msg.fallbackBanner}</span>
                              </div>
                            )}

                            {/* Concise Agent Text (omitted when inline errorCard already displays recovery message) */}
                            {!msg.errorCard && msg.content ? (
                              <div className="text-sm text-[#1F2937] dark:text-[#E5E7EB] leading-relaxed whitespace-pre-wrap break-words">
                                {renderCleanText(msg.content)}
                              </div>
                            ) : msg.isStreaming ? (
                              <div className="flex items-center gap-2 text-xs font-mono text-[#6B7280] dark:text-[#9CA3AF]">
                                <span className="inline-block w-2 h-2 rounded-full bg-[#D97706] animate-pulse" />
                                Running autonomous pipeline...
                              </div>
                            ) : null}

                            {/* Inline Error Recovery Card */}
                            {msg.errorCard && (
                              <div
                                role="alert"
                                data-testid="agent-error-card"
                                className="rounded-2xl border border-rose-500/30 bg-rose-500/8 p-4 space-y-1.5"
                              >
                                <div className="flex items-center gap-2 text-xs font-semibold text-rose-800 dark:text-rose-300">
                                  <AlertTriangle className="w-4 h-4 shrink-0" />
                                  <span>{msg.errorCard.title}</span>
                                </div>
                                <p className="text-xs text-[#374151] dark:text-[#D1D5DB]">
                                  {msg.errorCard.message}
                                </p>
                                <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                                  {msg.errorCard.suggestion}
                                </p>
                              </div>
                            )}

                            {/* Rich Inline WBGT Risk Card */}
                            {msg.wbgtCard && (
                              <WbgtCard
                                data={msg.wbgtCard}
                                language={language}
                                onSafetyCheckIn={(type) => handleSafetyCheckIn(msg.id, type)}
                              />
                            )}

                            {/* Rich Inline Relief Audit Card */}
                            {msg.reliefCard && (
                              <ReliefAuditCard
                                data={msg.reliefCard}
                                language={language}
                                onToggleEvidence={(evId) => handleToggleEvidence(msg.id, evId)}
                                onUpdateNotes={(notes) => handleUpdateNotes(msg.id, notes)}
                                onApproveAndDownload={() => handleApproveAndDownload(msg.id)}
                                onReject={() => handleRejectRelief(msg.id)}
                              />
                            )}

                            {/* Assistant Message Actions */}
                            {!msg.isStreaming && (
                              <div className="flex items-center gap-3 pt-1">
                                <button
                                  type="button"
                                  onClick={() => handleCopy(msg.id, msg.content)}
                                  aria-label="Copy Cairn response"
                                  className="inline-flex items-center gap-1 text-[11px] text-[#6B7280] hover:text-[#111827] dark:hover:text-[#F3F4F6] cursor-pointer"
                                >
                                  {copiedId === msg.id ? (
                                    <Check className="w-3 h-3 text-emerald-600" />
                                  ) : (
                                    <Copy className="w-3 h-3" />
                                  )}
                                  <span>{copiedId === msg.id ? t.copied : t.copy}</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleRetryAssistant(idx)}
                                  aria-label="Retry response"
                                  className="inline-flex items-center gap-1 text-[11px] text-[#6B7280] hover:text-[#111827] dark:hover:text-[#F3F4F6] cursor-pointer"
                                >
                                  <RotateCw className="w-3 h-3" />
                                  <span>{t.retry}</span>
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </article>
                    ))}
                    <div ref={messagesEndRef} />
                  </div>
                </div>

                {/* Bottom Docked Composer */}
                <div className="px-4 pb-2 pt-2 border-t border-[#E5E7EB]/70 dark:border-[#262A34]/70 bg-[#FAFAFA] dark:bg-[#0F1115]">
                  <div className="mx-auto w-full max-w-3xl">
                    <Composer
                      value={composerText}
                      onChange={setComposerText}
                      mode={mode}
                      onChangeMode={setMode}
                      language={language}
                      attachment={attachment}
                      onChangeAttachment={setAttachment}
                      isStreaming={isStreaming}
                      onSubmit={handleSubmitComposer}
                      onStop={handleStop}
                      compact
                    />
                  </div>
                </div>
              </>
            )}

            {/* Ultra-thin 1-line Footer Disclaimer */}
            <footer className="px-4 py-1.5 text-center text-[11px] text-[#6B7280] dark:text-[#9CA3AF] truncate">
              {t.disclaimerFooter}
            </footer>
          </main>

          {/* Collapsible Right Agent Trace Drawer */}
          <TraceDrawer
            open={traceOpen}
            onClose={() => setTraceOpen(false)}
            steps={displayedTrace}
            language={language}
            modelUsed={lastModelUsed}
          />
        </div>
      </div>

      {/* Honest Impact & Verification Modal */}
      <ImpactModal
        open={impactOpen}
        onClose={() => setImpactOpen(false)}
        telemetry={telemetry}
        onResetTelemetry={() => setTelemetry(resetTelemetry())}
      />
    </div>
  );
}
