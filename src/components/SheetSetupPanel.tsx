import { useState, FormEvent } from 'react';
import { ExternalLink, FileSpreadsheet, Link2, Plus, RefreshCw, Unlink } from 'lucide-react';
import { SpreadsheetMeta } from '../types';

interface SheetSetupPanelProps {
  meta: SpreadsheetMeta | null;
  knowledgeCount: number;
  chatCount: number;
  isLoading: boolean;
  onCreateNew: (title: string) => Promise<void>;
  onConnectExisting: (urlOrId: string) => Promise<void>;
  onInitializeTabs: () => Promise<void>;
  onRefresh: () => Promise<void>;
  onDisconnect: () => void;
  error: string | null;
}

export function SheetSetupPanel({
  meta,
  knowledgeCount,
  chatCount,
  isLoading,
  onCreateNew,
  onConnectExisting,
  onInitializeTabs,
  onRefresh,
  onDisconnect,
  error,
}: SheetSetupPanelProps) {
  const [newTitle, setNewTitle] = useState('Memori AI — NalarSheet');
  const [existingInput, setExistingInput] = useState('');
  const [submitting, setSubmitting] = useState<'create' | 'connect' | null>(null);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting('create');
    try {
      await onCreateNew(newTitle.trim() || 'Memori AI — NalarSheet');
    } finally {
      setSubmitting(null);
    }
  };

  const handleConnect = async (e: FormEvent) => {
    e.preventDefault();
    if (!existingInput.trim()) return;
    setSubmitting('connect');
    try {
      await onConnectExisting(existingInput.trim());
      setExistingInput('');
    } finally {
      setSubmitting(null);
    }
  };

  return (
    <div className="mx-auto w-full max-w-4xl space-y-8 p-6 lg:p-8">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-ink">
          Penyimpanan Google Sheets
        </h1>
        <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary">
          Semua fakta yang dipelajari AI dan riwayat obrolan disimpan langsung ke dua tab (
          <span className="font-mono text-[13px] text-ink">Pengetahuan</span> dan{' '}
          <span className="font-mono text-[13px] text-ink">Percakapan</span>) di Google Sheets
          Anda.
        </p>
      </div>

      {error && (
        <div
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          role="alert"
        >
          {error}
        </div>
      )}

      {meta && (
        <section className="rounded-xl border border-line bg-surface p-6">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
            <div className="min-w-0">
              <p className="text-xs font-medium text-ink-muted">Spreadsheet aktif</p>
              <h2 className="mt-1 truncate font-display text-xl font-semibold text-ink">
                {meta.title}
              </h2>
              <p className="mt-1.5 text-xs text-ink-muted tabular-nums">
                ID: <span className="font-mono">{meta.spreadsheetId}</span>
                <span className="mx-2">·</span>
                {knowledgeCount} baris memori
                <span className="mx-2">·</span>
                {chatCount} pesan tersimpan
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                Tab tersedia: {meta.tabNames.join(', ') || '—'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <a
                href={meta.spreadsheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-line-strong bg-surface px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-surface-subtle"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Buka di Google Sheets
              </a>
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
                onClick={onDisconnect}
                className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-line-strong bg-surface px-3.5 py-2 text-xs font-medium text-red-700 transition-colors hover:bg-red-50"
              >
                <Unlink className="h-3.5 w-3.5" />
                Putuskan
              </button>
            </div>
          </div>

          {(!meta.hasKnowledgeTab || !meta.hasChatTab) && (
            <div className="mt-5 flex flex-col justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center">
              <div className="text-sm text-amber-900">
                <p className="font-semibold">Struktur tab belum lengkap</p>
                <p className="mt-0.5 text-xs text-amber-800">
                  Tab yang belum ada:{' '}
                  {[!meta.hasKnowledgeTab && 'Pengetahuan', !meta.hasChatTab && 'Percakapan']
                    .filter(Boolean)
                    .join(', ')}
                  . Tambahkan sekarang agar penyimpanan otomatis dapat berjalan.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void onInitializeTabs()}
                disabled={isLoading}
                className="whitespace-nowrap shrink-0 rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-accent-hover disabled:opacity-60"
              >
                Siapkan Tab Otomatis
              </button>
            </div>
          )}
        </section>
      )}

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <form
          onSubmit={handleCreate}
          className="flex flex-col rounded-xl border border-line bg-surface p-6"
        >
          <div className="flex items-center gap-2.5 text-ink">
            <FileSpreadsheet className="h-5 w-5 text-accent" />
            <h3 className="font-display text-base font-semibold">
              {meta ? 'Buat Spreadsheet Baru' : 'Mulai dengan Spreadsheet Baru'}
            </h3>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
            Sistem akan membuat Google Sheet baru lengkap dengan tab Pengetahuan dan Percakapan
            serta baris judul kolom yang sudah terformat rapi.
          </p>
          <label htmlFor="new-sheet-title" className="mt-5 text-xs font-medium text-ink-secondary">
            Nama spreadsheet
          </label>
          <input
            id="new-sheet-title"
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Contoh: Memori AI Toko Kopi"
            className="mt-1.5 rounded-lg border border-line-strong bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
          />
          <button
            type="submit"
            disabled={isLoading || submitting !== null}
            className="mt-5 inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-accent-hover disabled:opacity-60"
          >
            <Plus className="h-4 w-4" />
            {submitting === 'create' ? 'Membuat spreadsheet...' : 'Buat Spreadsheet'}
          </button>
        </form>

        <form
          onSubmit={handleConnect}
          className="flex flex-col rounded-xl border border-line bg-surface p-6"
        >
          <div className="flex items-center gap-2.5 text-ink">
            <Link2 className="h-5 w-5 text-accent" />
            <h3 className="font-display text-base font-semibold">Hubungkan Spreadsheet Lama</h3>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
            Tempel tautan lengkap atau ID Google Sheets yang sudah Anda miliki. Struktur tab akan
            diperiksa terlebih dahulu sebelum perubahan apa pun dilakukan.
          </p>
          <label htmlFor="existing-sheet-id" className="mt-5 text-xs font-medium text-ink-secondary">
            Tautan atau ID Spreadsheet
          </label>
          <input
            id="existing-sheet-id"
            type="text"
            value={existingInput}
            onChange={(e) => setExistingInput(e.target.value)}
            placeholder="https://docs.google.com/spreadsheets/d/..."
            className="mt-1.5 rounded-lg border border-line-strong bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
          />
          <button
            type="submit"
            disabled={isLoading || submitting !== null || !existingInput.trim()}
            className="mt-5 inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-line-strong bg-surface px-4 py-2.5 text-sm font-semibold text-ink transition-colors hover:bg-surface-subtle disabled:opacity-60"
          >
            <Link2 className="h-4 w-4" />
            {submitting === 'connect' ? 'Memeriksa spreadsheet...' : 'Hubungkan'}
          </button>
        </form>
      </div>
    </div>
  );
}
