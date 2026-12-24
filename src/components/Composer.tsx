import { useRef, useState } from 'react';
import {
  ArrowUp,
  FileSearch,
  FileText,
  Loader2,
  Paperclip,
  Square,
  Thermometer,
  X,
} from 'lucide-react';
import type { AttachedFileInfo, LanguageCode, WorkspaceMode } from '../shared/types';
import { getUiStrings } from '../shared/i18n';

const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_EXT = /\.(txt|md|pdf)$/i;

interface ComposerProps {
  value: string;
  onChange: (value: string) => void;
  mode: WorkspaceMode;
  onChangeMode: (mode: WorkspaceMode) => void;
  language: LanguageCode;
  attachment: AttachedFileInfo | null;
  onChangeAttachment: (file: AttachedFileInfo | null) => void;
  isStreaming: boolean;
  onSubmit: () => void;
  onStop: () => void;
  compact?: boolean;
}

export function Composer({
  value,
  onChange,
  mode,
  onChangeMode,
  language,
  attachment,
  onChangeAttachment,
  isStreaming,
  onSubmit,
  onStop,
  compact = false,
}: ComposerProps) {
  const t = getUiStrings(language);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [extracting, setExtracting] = useState(false);

  const canSend =
    !isStreaming && !extracting && (value.trim().length > 0 || attachment !== null);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (canSend) {
        onSubmit();
      }
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setFileError(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > MAX_FILE_BYTES) {
      setFileError(
        `File "${file.name}" is ${(file.size / (1024 * 1024)).toFixed(1)} MB. Maximum supported size is 5 MB.`
      );
      return;
    }

    if (!ALLOWED_EXT.test(file.name)) {
      setFileError(
        `Unsupported file format "${file.name}". Please attach a .pdf, .txt, or .md document.`
      );
      return;
    }

    setExtracting(true);
    try {
      if (file.name.toLowerCase().endsWith('.pdf')) {
        const buffer = await file.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        let binary = '';
        const chunkSize = 0x8000;
        for (let i = 0; i < bytes.length; i += chunkSize) {
          binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
        }
        const base64 = btoa(binary);

        const res = await fetch('/api/extract-pdf', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ filename: file.name, base64 }),
        });
        const data = await res.json();
        if (!res.ok) {
          setFileError(data.error || 'Could not extract text from PDF.');
          return;
        }
        onChangeAttachment({
          name: file.name,
          sizeBytes: file.size,
          mimeType: file.type || 'application/pdf',
          extractedText: data.text,
        });
        onChangeMode('relief');
      } else {
        const text = await file.text();
        if (!text.trim()) {
          setFileError(`File "${file.name}" appears to be empty.`);
          return;
        }
        onChangeAttachment({
          name: file.name,
          sizeBytes: file.size,
          mimeType: file.type || 'text/plain',
          extractedText: text.slice(0, 45000),
        });
        onChangeMode('relief');
      }
    } catch {
      setFileError(`Failed to read "${file.name}". Please verify the file and try again.`);
    } finally {
      setExtracting(false);
    }
  };

  return (
    <div className="w-full space-y-2">
      {fileError && (
        <div
          role="alert"
          data-testid="file-validation-error"
          className="flex items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-800 dark:text-rose-200"
        >
          <span>{fileError}</span>
          <button
            type="button"
            onClick={() => setFileError(null)}
            aria-label="Dismiss file error"
            className="p-0.5 hover:opacity-80 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="rounded-2xl border border-[#E5E7EB] dark:border-[#262A34] bg-[#FFFFFF] dark:bg-[#161920] shadow-sm focus-within:border-[#D97706]/60 focus-within:ring-2 focus-within:ring-[#D97706]/15 transition-all">
        {/* Attached Document Chip */}
        {attachment && (
          <div className="px-3.5 pt-3 flex items-center gap-2">
            <div className="inline-flex items-center gap-2 rounded-lg border border-[#E5E7EB] dark:border-[#262A34] bg-[#FAFAFA] dark:bg-[#0F1115] px-2.5 py-1.5 text-xs max-w-full">
              <FileText className="w-3.5 h-3.5 text-[#D97706] shrink-0" />
              <span className="font-medium text-[#111827] dark:text-[#F3F4F6] truncate max-w-[220px]">
                {attachment.name}
              </span>
              <span className="font-mono text-[10px] text-[#6B7280] dark:text-[#9CA3AF] shrink-0">
                {(attachment.sizeBytes / 1024).toFixed(1)} KB
              </span>
              <button
                type="button"
                onClick={() => onChangeAttachment(null)}
                aria-label={`Remove attachment ${attachment.name}`}
                className="text-[#6B7280] hover:text-rose-600 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          rows={compact ? 2 : 3}
          placeholder={
            mode === 'heat' ? t.composerPlaceholderHeat : t.composerPlaceholderRelief
          }
          aria-label="Ask Cairn"
          className="w-full resize-none rounded-t-2xl bg-white dark:bg-[#161920] px-4 pt-3.5 pb-2 text-sm text-[#111827] dark:text-gray-100 placeholder:text-[#6B7280] dark:placeholder:text-gray-400 caret-[#D97706] focus:outline-none leading-relaxed"
        />

        {/* Composer Action Toolbar */}
        <div className="flex items-center justify-between gap-2 px-3 pb-2.5 pt-1">
          <div className="flex items-center gap-1.5">
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.md,.pdf,application/pdf,text/plain"
              onChange={handleFileChange}
              className="sr-only"
              aria-label={t.attachFile}
              data-testid="file-upload-input"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={extracting}
              aria-label={t.attachFile}
              title={t.attachFile}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs text-[#4B5563] dark:text-[#9CA3AF] hover:bg-[#F3F4F6] dark:hover:bg-[#1F242F] hover:text-[#111827] dark:hover:text-[#F3F4F6] transition-colors cursor-pointer disabled:opacity-50"
            >
              {extracting ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#D97706]" />
              ) : (
                <Paperclip className="w-4 h-4" />
              )}
              <span className="hidden sm:inline">PDF / TXT</span>
            </button>

            <button
              type="button"
              onClick={() => onChangeMode(mode === 'heat' ? 'relief' : 'heat')}
              aria-label={`Switch mode (currently ${mode === 'heat' ? t.modeHeat : t.modeRelief})`}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#FAFAFA] dark:bg-[#0F1115] border border-[#E5E7EB] dark:border-[#262A34] text-[#374151] dark:text-[#D1D5DB] hover:border-[#D97706]/50 transition-colors cursor-pointer whitespace-nowrap"
            >
              {mode === 'heat' ? (
                <>
                  <Thermometer className="w-3.5 h-3.5 text-[#D97706]" />
                  <span>{t.modeHeat}</span>
                </>
              ) : (
                <>
                  <FileSearch className="w-3.5 h-3.5 text-[#D97706]" />
                  <span>{t.modeRelief}</span>
                </>
              )}
            </button>
          </div>

          {isStreaming ? (
            <button
              type="button"
              onClick={onStop}
              aria-label={t.stop}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-[#111827] dark:bg-[#F3F4F6] text-white dark:text-[#111827] hover:opacity-90 transition-opacity cursor-pointer"
            >
              <Square className="w-3 h-3 fill-current" />
              <span>{t.stop}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onSubmit}
              disabled={!canSend}
              aria-label={t.send}
              className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-[#D97706] hover:bg-[#B45309] disabled:bg-[#E5E7EB] dark:disabled:bg-[#262A34] disabled:text-[#9CA3AF] text-white transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              <ArrowUp className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
