import { useMemo, useState, FormEvent } from 'react';
import { FileText, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { KNOWLEDGE_CATEGORIES, KnowledgeEntry, NewKnowledgePayload } from '../types';

interface MemoryViewProps {
  entries: KnowledgeEntry[];
  isLoading: boolean;
  onAddEntries: (items: NewKnowledgePayload[]) => Promise<void>;
  onUpdateEntry: (entry: KnowledgeEntry) => void;
  onDeleteEntry: (entry: KnowledgeEntry) => void;
  onToggleActive: (entry: KnowledgeEntry) => void;
  onAuthError: (msg: string) => void;
}

export function MemoryView({
  entries,
  isLoading,
  onAddEntries,
  onUpdateEntry,
  onDeleteEntry,
  onToggleActive,
}: MemoryViewProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('Semua');

  const [showAddModal, setShowAddModal] = useState(false);
  const [editingEntry, setEditingEntry] = useState<KnowledgeEntry | null>(null);
  const [formCategory, setFormCategory] = useState<string>('Fakta');
  const [formKey, setFormKey] = useState('');
  const [formContent, setFormContent] = useState('');
  const [formKeywords, setFormKeywords] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const [showBulkModal, setShowBulkModal] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [isExtracting, setIsExtracting] = useState(false);
  const [bulkPreview, setBulkPreview] = useState<NewKnowledgePayload[]>([]);
  const [bulkError, setBulkError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((item) => {
      const catMatch = categoryFilter === 'Semua' || item.category === categoryFilter;
      if (!catMatch) return false;
      if (!q) return true;
      return `${item.id} ${item.category} ${item.key} ${item.content} ${item.keywords}`
        .toLowerCase()
        .includes(q);
    });
  }, [entries, search, categoryFilter]);

  const activeCategories = useMemo(() => {
    const used = new Set(entries.map((e) => e.category));
    return ['Semua', ...KNOWLEDGE_CATEGORIES.filter((c) => used.has(c))];
  }, [entries]);

  const openCreateModal = () => {
    setEditingEntry(null);
    setFormCategory('Fakta');
    setFormKey('');
    setFormContent('');
    setFormKeywords('');
    setShowAddModal(true);
  };

  const openEditModal = (entry: KnowledgeEntry) => {
    setEditingEntry(entry);
    setFormCategory(entry.category);
    setFormKey(entry.key);
    setFormContent(entry.content);
    setFormKeywords(entry.keywords);
    setShowAddModal(true);
  };

  const handleSaveForm = async (e: FormEvent) => {
    e.preventDefault();
    if (!formKey.trim() || !formContent.trim()) return;

    if (editingEntry) {
      setShowAddModal(false);
      onUpdateEntry({
        ...editingEntry,
        category: formCategory,
        key: formKey.trim(),
        content: formContent.trim(),
        keywords: formKeywords.trim(),
      });
      return;
    }

    setIsSaving(true);
    try {
      await onAddEntries([
        {
          category: formCategory,
          key: formKey.trim(),
          content: formContent.trim(),
          keywords: formKeywords.trim(),
          source: 'Manual',
          active: true,
        },
      ]);
      setShowAddModal(false);
    } finally {
      setIsSaving(false);
    }
  };

  const handleExtractBulk = async () => {
    if (!bulkText.trim()) return;
    setIsExtracting(true);
    setBulkError(null);
    setBulkPreview([]);
    try {
      let res = await fetch('/api/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rawText: bulkText.trim() }),
      });
      let rawText = await res.text();

      if (res.status === 405 || res.status === 404 || !rawText.trim()) {
        const bytes = new TextEncoder().encode(
          JSON.stringify({ rawText: bulkText.trim().slice(0, 4500) })
        );
        let binary = '';
        for (const b of bytes) binary += String.fromCharCode(b);
        const encoded = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
        if (encoded.length < 7000) {
          res = await fetch(`/api/extract?data=${encodeURIComponent(encoded)}`, {
            method: 'GET',
          });
          rawText = await res.text();
        }
      }

      if (!rawText.trim()) {
        throw new Error(`Server mengembalikan respons kosong (HTTP ${res.status}).`);
      }
      if (rawText.trim().startsWith('<!doctype') || rawText.trim().startsWith('<html')) {
        throw new Error(
          'Backend AI tidak aktif pada alamat ini. Buka melalui tautan pratinjau Development.'
        );
      }
      let data: { items?: NewKnowledgePayload[]; error?: string };
      try {
        data = JSON.parse(rawText);
      } catch {
        throw new Error(`Respons server tidak valid (HTTP ${res.status}).`);
      }
      if (!res.ok) {
        throw new Error(data.error || 'Gagal mengekstrak pengetahuan.');
      }
      const items: NewKnowledgePayload[] = (data.items || []).map(
        (it: NewKnowledgePayload) => ({
          category: it.category || 'Umum',
          key: it.key,
          content: it.content,
          keywords: it.keywords || '',
          source: 'Impor Teks',
          active: true,
        })
      );
      if (items.length === 0) {
        setBulkError('Tidak ada fakta terstruktur yang ditemukan dari teks tersebut.');
      } else {
        setBulkPreview(items);
      }
    } catch (err) {
      setBulkError(err instanceof Error ? err.message : 'Gagal mengekstrak teks.');
    } finally {
      setIsExtracting(false);
    }
  };

  const handleSaveBulk = async () => {
    if (bulkPreview.length === 0) return;
    setIsSaving(true);
    try {
      await onAddEntries(bulkPreview);
      setShowBulkModal(false);
      setBulkText('');
      setBulkPreview([]);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 p-6 lg:p-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-ink">
            Memori Pengetahuan
          </h1>
          <p className="mt-1 text-sm text-ink-secondary tabular-nums">
            {entries.length} entri memori tersimpan
            <span className="mx-2">·</span>
            {entries.filter((e) => e.active).length} aktif dipakai saat menjawab
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setBulkError(null);
              setBulkPreview([]);
              setShowBulkModal(true);
            }}
            className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-line-strong bg-surface px-3.5 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface-subtle"
          >
            <FileText className="h-4 w-4" />
            Ajarkan dari Teks
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-accent px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-accent-hover"
          >
            <Plus className="h-4 w-4" />
            Tambah Memori
          </button>
        </div>
      </div>

      {/* Filter & search bar */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="relative w-full md:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari kunci, fakta, atau kata kunci..."
            className="w-full rounded-lg border border-line-strong bg-surface py-2 pl-9 pr-3 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
          />
        </div>

        {activeCategories.length > 1 && (
          <div className="flex items-center gap-1 overflow-x-auto rounded-lg bg-surface-subtle p-1">
            {activeCategories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  categoryFilter === cat
                    ? 'bg-surface text-ink shadow-sm'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Data Table */}
      <div className="overflow-hidden rounded-xl border border-line bg-surface">
        {isLoading ? (
          <div className="space-y-3 p-6">
            {[1, 2, 3, 4].map((row) => (
              <div key={row} className="h-11 animate-pulse rounded-md bg-surface-subtle" />
            ))}
          </div>
        ) : entries.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <h2 className="font-display text-lg font-semibold text-ink">
              Belum ada memori tersimpan
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-ink-secondary">
              Mulai mengobrol di tab Percakapan untuk membiarkan AI belajar otomatis, atau tambahkan
              fakta secara manual ke Google Sheets.
            </p>
            <button
              type="button"
              onClick={openCreateModal}
              className="mt-5 inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-accent-hover"
            >
              <Plus className="h-4 w-4" />
              Tambah Memori Pertama
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-ink-secondary">
            Tidak ada memori yang cocok dengan pencarian Anda.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-line bg-surface-subtle/60 text-xs font-medium text-ink-muted">
                  <th className="px-4 py-3 font-medium">Kunci &amp; Pengetahuan</th>
                  <th className="w-32 px-4 py-3 font-medium">Kategori</th>
                  <th className="w-28 px-4 py-3 font-medium">Sumber</th>
                  <th className="w-36 px-4 py-3 font-medium">Tanggal</th>
                  <th className="w-24 px-4 py-3 font-medium">Status</th>
                  <th className="w-24 px-4 py-3 text-right font-medium">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.map((entry) => (
                  <tr
                    key={`${entry.id}-${entry.rowIndex}`}
                    className="align-top transition-colors hover:bg-canvas"
                  >
                    <td className="px-4 py-3.5">
                      <p className="font-medium text-ink">{entry.key}</p>
                      <p className="mt-1 text-[13.5px] leading-relaxed text-ink-secondary whitespace-pre-wrap">
                        {entry.content}
                      </p>
                      {entry.keywords && (
                        <p className="mt-1 text-xs text-ink-muted">
                          Kata kunci: {entry.keywords}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-ink-secondary">{entry.category}</td>
                    <td className="px-4 py-3.5 text-xs text-ink-muted">{entry.source}</td>
                    <td className="px-4 py-3.5 font-mono text-xs text-ink-muted tabular-nums">
                      {entry.createdAt || '—'}
                    </td>
                    <td className="px-4 py-3.5">
                      <button
                        type="button"
                        onClick={() => onToggleActive(entry)}
                        className={`whitespace-nowrap text-xs font-medium underline-offset-2 hover:underline ${
                          entry.active ? 'text-accent' : 'text-ink-muted'
                        }`}
                      >
                        {entry.active ? 'Aktif' : 'Nonaktif'}
                      </button>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(entry)}
                          aria-label={`Edit ${entry.key}`}
                          className="rounded-md p-1.5 text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteEntry(entry)}
                          aria-label={`Hapus ${entry.key}`}
                          className="rounded-md p-1.5 text-ink-muted transition-colors hover:bg-red-50 hover:text-red-700"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Modal */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveForm}
            className="w-full max-w-lg rounded-xl border border-line bg-surface p-6 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-ink">
                {editingEntry ? 'Sunting Memori' : 'Tambah Memori Baru'}
              </h2>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                aria-label="Tutup"
                className="rounded-md p-1 text-ink-muted hover:bg-surface-subtle hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div>
                <label className="text-xs font-medium text-ink-secondary" htmlFor="mem-cat">
                  Kategori
                </label>
                <select
                  id="mem-cat"
                  value={formCategory}
                  onChange={(e) => setFormCategory(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                >
                  {KNOWLEDGE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-ink-secondary" htmlFor="mem-key">
                  Pertanyaan / Topik Kunci
                </label>
                <input
                  id="mem-key"
                  type="text"
                  required
                  value={formKey}
                  onChange={(e) => setFormKey(e.target.value)}
                  placeholder="Contoh: Jam operasional toko"
                  className="mt-1 w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-ink-secondary" htmlFor="mem-content">
                  Pengetahuan / Fakta
                </label>
                <textarea
                  id="mem-content"
                  required
                  rows={4}
                  value={formContent}
                  onChange={(e) => setFormContent(e.target.value)}
                  placeholder="Tulis informasi yang harus diingat AI..."
                  className="mt-1 w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-ink-secondary" htmlFor="mem-keywords">
                  Kata kunci (opsional, pisahkan koma)
                </label>
                <input
                  id="mem-keywords"
                  type="text"
                  value={formKeywords}
                  onChange={(e) => setFormKeywords(e.target.value)}
                  placeholder="jam buka, toko, jadwal"
                  className="mt-1 w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
                />
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="whitespace-nowrap rounded-lg border border-line-strong bg-surface px-4 py-2 text-sm font-medium text-ink hover:bg-surface-subtle"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSaving || !formKey.trim() || !formContent.trim()}
                className="whitespace-nowrap rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-hover disabled:opacity-60"
              >
                {editingEntry ? 'Lanjutkan Simpan' : isSaving ? 'Menyimpan...' : 'Simpan Memori'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Bulk Extract Modal */}
      {showBulkModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex max-h-[88vh] w-full max-w-2xl flex-col rounded-xl border border-line bg-surface shadow-xl">
            <div className="flex items-center justify-between border-b border-line px-6 py-4">
              <h2 className="font-display text-lg font-semibold text-ink">
                Ajarkan dari Catatan atau Teks Panjang
              </h2>
              <button
                type="button"
                onClick={() => setShowBulkModal(false)}
                aria-label="Tutup"
                className="rounded-md p-1 text-ink-muted hover:bg-surface-subtle hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
              <p className="text-sm text-ink-secondary">
                Tempel FAQ, SOP, dokumentasi kode, atau catatan bebas. AI akan memecahnya menjadi
                baris memori terstruktur agar Anda dapat meninjau sebelum menyimpannya ke Google
                Sheets.
              </p>
              <textarea
                rows={6}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                placeholder="Tempel teks materi Anda di sini..."
                className="w-full rounded-lg border border-line-strong bg-canvas px-3.5 py-2.5 text-sm leading-relaxed text-ink focus:border-accent focus:bg-surface focus:outline-none"
              />
              {bulkError && (
                <p className="text-xs font-medium text-red-700" role="alert">
                  {bulkError}
                </p>
              )}

              {bulkPreview.length > 0 && (
                <div className="space-y-2 border-t border-line pt-4">
                  <p className="text-xs font-medium text-ink-secondary tabular-nums">
                    Pratinjau ({bulkPreview.length} memori siap disimpan):
                  </p>
                  <div className="divide-y divide-line rounded-lg border border-line">
                    {bulkPreview.map((item, idx) => (
                      <div key={idx} className="flex items-start justify-between gap-3 p-3 text-sm">
                        <div className="min-w-0">
                          <p className="font-medium text-ink">
                            {item.key}{' '}
                            <span className="text-xs font-normal text-ink-muted">
                              · {item.category}
                            </span>
                          </p>
                          <p className="mt-0.5 text-xs leading-relaxed text-ink-secondary">
                            {item.content}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setBulkPreview((prev) => prev.filter((_, i) => i !== idx))
                          }
                          aria-label="Hapus item pratinjau"
                          className="shrink-0 rounded p-1 text-ink-muted hover:bg-red-50 hover:text-red-700"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 border-t border-line px-6 py-4">
              <button
                type="button"
                onClick={() => setShowBulkModal(false)}
                className="whitespace-nowrap rounded-lg border border-line-strong bg-surface px-4 py-2 text-sm font-medium text-ink hover:bg-surface-subtle"
              >
                Batal
              </button>
              {bulkPreview.length === 0 ? (
                <button
                  type="button"
                  onClick={() => void handleExtractBulk()}
                  disabled={isExtracting || !bulkText.trim()}
                  className="whitespace-nowrap rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-hover disabled:opacity-60"
                >
                  {isExtracting ? 'Menganalisis...' : 'Ekstrak Pengetahuan'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleSaveBulk()}
                  disabled={isSaving}
                  className="whitespace-nowrap rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-hover disabled:opacity-60"
                >
                  {isSaving
                    ? 'Menyimpan...'
                    : `Simpan ${bulkPreview.length} Memori ke Sheets`}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
