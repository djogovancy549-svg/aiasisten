import { useState, FormEvent } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  RefreshCw,
  Unlink,
  UploadCloud,
} from 'lucide-react';
import { SheetConnection } from '../types';
import { APPS_SCRIPT_CODE, isValidAppsScriptUrl } from '../services/sheetsBridge';

interface SheetSetupPanelProps {
  connection: SheetConnection | null;
  knowledgeCount: number;
  chatCount: number;
  isLoading: boolean;
  onConnect: (webAppUrl: string, secret: string) => Promise<void>;
  onRefresh: () => Promise<void>;
  onSyncLocalToSheet: () => void;
  onDisconnect: () => void;
  error: string | null;
}

export function SheetSetupPanel({
  connection,
  knowledgeCount,
  chatCount,
  isLoading,
  onConnect,
  onRefresh,
  onSyncLocalToSheet,
  onDisconnect,
  error,
}: SheetSetupPanelProps) {
  const [urlInput, setUrlInput] = useState(connection?.webAppUrl || '');
  const [secretInput, setSecretInput] = useState(connection?.secret || '');
  const [localError, setLocalError] = useState<string | null>(null);
  const [copiedScript, setCopiedScript] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    const trimmed = urlInput.trim();
    if (!isValidAppsScriptUrl(trimmed)) {
      setLocalError(
        'Masukkan URL Aplikasi Web Google Apps Script yang diawali https://script.google.com/macros/s/ dan diakhiri /exec.'
      );
      return;
    }
    await onConnect(trimmed, secretInput.trim());
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(APPS_SCRIPT_CODE);
      setCopiedScript(true);
      setTimeout(() => setCopiedScript(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const displayError = localError || error;

  return (
    <div className="mx-auto w-full max-w-5xl space-y-8 p-6 lg:p-8">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-ink">
          Hubungkan Google Sheets Langsung
        </h1>
        <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-ink-secondary">
          Tanpa login Google, tanpa Firebase, dan tanpa pengaturan Google Cloud Console. Cukup
          tempelkan skrip <span className="font-mono text-[13px] text-ink">Code.gs</span> ke
          spreadsheet Anda lalu masukkan URL Aplikasi Web-nya di sini.
        </p>
      </div>

      {displayError && (
        <div
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          role="alert"
        >
          {displayError}
        </div>
      )}

      {connection && (
        <section className="rounded-xl border border-line bg-surface p-6">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
            <div className="min-w-0">
              <p className="text-xs font-medium text-accent">Terhubung ke Google Sheets</p>
              <h2 className="mt-1 truncate font-display text-xl font-semibold text-ink">
                {connection.title}
              </h2>
              <p className="mt-1.5 text-xs text-ink-muted tabular-nums">
                {knowledgeCount} baris memori
                <span className="mx-2">·</span>
                {chatCount} pesan tersimpan
                {connection.lastSyncedAt && (
                  <>
                    <span className="mx-2">·</span>
                    Terakhir sinkron: {connection.lastSyncedAt}
                  </>
                )}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {connection.spreadsheetUrl && (
                <a
                  href={connection.spreadsheetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-line-strong bg-surface px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-surface-subtle"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Buka Sheet
                </a>
              )}
              <button
                type="button"
                onClick={() => void onRefresh()}
                disabled={isLoading}
                className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-line-strong bg-surface px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-surface-subtle disabled:opacity-60"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                Muat Ulang
              </button>
              <button
                type="button"
                onClick={onSyncLocalToSheet}
                disabled={isLoading}
                className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-line-strong bg-surface px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-surface-subtle disabled:opacity-60"
              >
                <UploadCloud className="h-3.5 w-3.5" />
                Kirim ke Sheet
              </button>
              <button
                type="button"
                onClick={onDisconnect}
                className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-line-strong bg-surface px-3.5 py-2 text-xs font-medium text-red-700 transition-colors hover:bg-red-50"
              >
                <Unlink className="h-3.5 w-3.5" />
                Putuskan
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Step 1: Connect form */}
      <form onSubmit={handleSubmit} className="rounded-xl border border-line bg-surface p-6">
        <h2 className="font-display text-base font-semibold text-ink">
          {connection ? 'Ganti URL Google Sheets' : 'Tempel URL Aplikasi Web Google Sheets'}
        </h2>
        <p className="mt-1 text-sm text-ink-secondary">
          Sebelum terhubung, semua percakapan dan memori tetap berjalan dan tersimpan otomatis di
          browser Anda. Setelah terhubung, setiap perubahan langsung tersimpan ke Google Sheets.
        </p>

        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-12">
          <div className="md:col-span-8">
            <label htmlFor="bridge-url" className="text-xs font-medium text-ink-secondary">
              URL Aplikasi Web Apps Script
            </label>
            <input
              id="bridge-url"
              type="url"
              required
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://script.google.com/macros/s/AKfycb.../exec"
              className="mt-1.5 w-full rounded-lg border border-line-strong bg-canvas px-3.5 py-2.5 font-mono text-[13px] text-ink placeholder:text-ink-muted focus:border-accent focus:bg-surface focus:outline-none"
            />
          </div>
          <div className="md:col-span-4">
            <label htmlFor="bridge-secret" className="text-xs font-medium text-ink-secondary">
              Kunci Keamanan (opsional)
            </label>
            <input
              id="bridge-secret"
              type="password"
              value={secretInput}
              onChange={(e) => setSecretInput(e.target.value)}
              placeholder="Kosongkan jika tidak dipakai"
              className="mt-1.5 w-full rounded-lg border border-line-strong bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:bg-surface focus:outline-none"
            />
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={isLoading || !urlInput.trim()}
            className="whitespace-nowrap rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-accent-hover disabled:opacity-60"
          >
            {isLoading ? 'Menghubungkan...' : 'Hubungkan & Uji Koneksi'}
          </button>
          <a
            href="https://sheets.new"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium text-accent hover:underline"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Buat Google Sheet baru (sheets.new)
          </a>
        </div>
      </form>

      {/* Step 2: Setup guide + copyable Code.gs */}
      <section className="space-y-4">
        <div className="grid grid-cols-1 gap-6 border-t border-line pt-6 md:grid-cols-3">
          <div>
            <p className="text-xs font-medium text-ink-muted">01. Buka Apps Script</p>
            <p className="mt-1 text-sm leading-relaxed text-ink-secondary">
              Buka spreadsheet Anda di Google Sheets, lalu klik menu{' '}
              <strong className="font-semibold text-ink">Ekstensi &gt; Apps Script</strong>.
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-ink-muted">02. Tempel Kode</p>
            <p className="mt-1 text-sm leading-relaxed text-ink-secondary">
              Hapus isi bawaan di editor, tempel kode <span className="font-mono text-xs">Code.gs</span> di bawah ini, lalu tekan{' '}
              <strong className="font-semibold text-ink">Simpan</strong>.
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-ink-muted">03. Terapkan Web App</p>
            <p className="mt-1 text-sm leading-relaxed text-ink-secondary">
              Klik <strong className="font-semibold text-ink">Terapkan &gt; Deployment baru &gt; Aplikasi web</strong>. Pilih{' '}
              <strong className="font-semibold text-ink">Akses: Siapa saja</strong>, lalu salin URL{' '}
              <span className="font-mono text-xs">/exec</span> ke atas.
            </p>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5 text-xs text-slate-400">
            <span className="font-mono">Code.gs</span>
            <button
              type="button"
              onClick={() => void handleCopyCode()}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800"
            >
              {copiedScript ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copiedScript ? 'Disalin' : 'Salin Code.gs'}
            </button>
          </div>
          <pre className="max-h-[420px] overflow-auto p-4 font-mono text-[12.5px] leading-relaxed text-slate-100">
            <code>{APPS_SCRIPT_CODE}</code>
          </pre>
        </div>
      </section>
    </div>
  );
}
