import { useEffect, useRef, useState, FormEvent, KeyboardEvent } from 'react';
import { ArrowUp, BookOpen, Eraser, Loader2 } from 'lucide-react';
import { ChatMessage, KnowledgeEntry, LearnedItemResult } from '../types';
import { RichMessage } from './RichMessage';

interface ChatViewProps {
  messages: ChatMessage[];
  knowledge: KnowledgeEntry[];
  autoLearn: boolean;
  onToggleAutoLearn: () => void;
  isSending: boolean;
  onSendMessage: (text: string) => Promise<void>;
  onApplyPendingUpdate: (messageId: string, item: LearnedItemResult) => void;
  onDismissPendingUpdate: (messageId: string, existingId: string) => void;
  onClearHistory: () => void;
  onOpenMemory: () => void;
  error: string | null;
}

const EXAMPLE_PROMPTS = [
  'Ingat ya: nama proyek utama saya adalah Toko Nusantara, buka setiap hari pukul 08.00 sampai 21.00.',
  'Saat saya meminta contoh kode Python, selalu gunakan type hints dan komentar berbahasa Indonesia.',
  'Apa saja yang sudah kamu ketahui tentang proyek saya saat ini?',
];

export function ChatView({
  messages,
  knowledge,
  autoLearn,
  onToggleAutoLearn,
  isSending,
  onSendMessage,
  onApplyPendingUpdate,
  onDismissPendingUpdate,
  onClearHistory,
  onOpenMemory,
  error,
}: ChatViewProps) {
  const [input, setInput] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isSending]);

  const submit = async () => {
    const trimmed = input.trim();
    if (!trimmed || isSending) return;
    setInput('');
    await onSendMessage(trimmed);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submit();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void submit();
    }
  };

  const getMemoryKey = (id: string) => {
    const found = knowledge.find((k) => k.id === id);
    return found ? found.key : id;
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Compact toolbar */}
      <div className="flex items-center justify-between gap-4 border-b border-line bg-surface px-6 py-3">
        <div className="min-w-0 truncate text-xs text-ink-muted tabular-nums">
          {knowledge.filter((k) => k.active).length} memori aktif dipakai
          <span className="mx-2">·</span>
          {autoLearn ? 'Belajar otomatis aktif' : 'Hanya membaca memori'}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-medium text-ink-secondary transition-colors hover:bg-surface-subtle hover:text-ink"
            >
              <Eraser className="h-3.5 w-3.5" />
              Bersihkan Riwayat
            </button>
          )}
        </div>
      </div>

      {/* Scrollable conversation area */}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-6">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
          {messages.length === 0 ? (
            <div className="py-10 sm:py-16">
              <h1 className="font-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl text-balance">
                Mulai percakapan untuk mengajar AI Anda
              </h1>
              <p className="mt-2.5 max-w-xl text-[15px] leading-relaxed text-ink-secondary">
                Ceritakan fakta baru, aturan kerja, preferensi bahasa pemrograman, atau pertanyaan
                yang ingin dijawab. Saat mode belajar otomatis aktif, pengetahuan baru langsung
                dicatat ke tab <span className="font-mono text-[13px] text-ink">Pengetahuan</span>{' '}
                di Google Sheets.
              </p>

              <div className="mt-8 grid grid-cols-1 gap-3">
                {EXAMPLE_PROMPTS.map((prompt, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setInput(prompt)}
                    className="group rounded-xl border border-line bg-surface px-4 py-3.5 text-left text-sm leading-relaxed text-ink-secondary transition-colors hover:border-line-strong hover:text-ink"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.role === 'user' ? 'items-end' : 'items-start'
                }`}
              >
                <div className="mb-1.5 flex items-center gap-2 text-xs text-ink-muted tabular-nums">
                  <span className="font-medium text-ink-secondary">
                    {msg.role === 'user' ? 'Anda' : 'NalarSheet'}
                  </span>
                  {msg.createdAt && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{msg.createdAt}</span>
                    </>
                  )}
                </div>

                {msg.role === 'user' ? (
                  <div className="max-w-[85%] rounded-2xl bg-accent px-4 py-3 text-[14.5px] leading-[1.6] text-white whitespace-pre-wrap">
                    {msg.content}
                  </div>
                ) : (
                  <div className="w-full max-w-[95%] rounded-2xl border border-line bg-surface px-5 py-4">
                    <RichMessage content={msg.content} />

                    {(msg.learnedSummary || (msg.usedKnowledgeIds && msg.usedKnowledgeIds.length > 0)) && (
                      <div className="mt-4 space-y-1.5 border-t border-line pt-3 text-xs text-ink-muted">
                        {msg.usedKnowledgeIds && msg.usedKnowledgeIds.length > 0 && (
                          <p>
                            Memori dipakai:{' '}
                            <span className="text-ink-secondary">
                              {msg.usedKnowledgeIds.map(getMemoryKey).join(' · ')}
                            </span>
                          </p>
                        )}
                        {msg.learnedSummary && (
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-accent">
                              Dipelajari &amp; disimpan: {msg.learnedSummary}
                            </p>
                            <button
                              type="button"
                              onClick={onOpenMemory}
                              className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 font-medium text-ink-secondary hover:text-ink underline-offset-2 hover:underline"
                            >
                              <BookOpen className="h-3.5 w-3.5" />
                              Lihat Memori
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {msg.pendingUpdates && msg.pendingUpdates.length > 0 && (
                      <div className="mt-4 space-y-2 border-t border-line pt-3">
                        <p className="text-xs font-medium text-ink-secondary">
                          AI mendeteksi pembaruan untuk memori yang sudah ada:
                        </p>
                        {msg.pendingUpdates.map((upd) => (
                          <div
                            key={`${msg.id}-${upd.existingId}`}
                            className="flex flex-col justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 sm:flex-row sm:items-center"
                          >
                            <div className="min-w-0 text-xs leading-relaxed text-amber-950">
                              <p className="font-semibold">
                                {upd.key} <span className="font-normal text-amber-800">({upd.existingId})</span>
                              </p>
                              <p className="mt-0.5 text-amber-900">{upd.content}</p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => onDismissPendingUpdate(msg.id, upd.existingId)}
                                className="whitespace-nowrap shrink-0 rounded-md border border-amber-300 bg-white px-2.5 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100"
                              >
                                Abaikan
                              </button>
                              <button
                                type="button"
                                onClick={() => onApplyPendingUpdate(msg.id, upd)}
                                className="whitespace-nowrap shrink-0 rounded-md bg-accent px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-accent-hover"
                              >
                                Perbarui
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))
          )}

          {isSending && (
            <div className="flex items-center gap-2.5 text-sm text-ink-muted">
              <Loader2 className="h-4 w-4 animate-spin text-accent" />
              <span>Memproses jawaban dan memeriksa pengetahuan baru...</span>
            </div>
          )}

          {error && (
            <div
              className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
              role="alert"
            >
              {error}
            </div>
          )}

          <div ref={bottomRef} />
        </div>
      </div>

      {/* Composer */}
      <div className="border-t border-line bg-surface px-4 py-3.5 sm:px-6">
        <form onSubmit={handleSubmit} className="mx-auto w-full max-w-3xl">
          <div className="flex items-end gap-3 rounded-xl border border-line-strong bg-canvas px-3.5 py-2.5 focus-within:border-accent focus-within:bg-surface transition-colors">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ajarkan pengetahuan baru atau ajukan pertanyaan..."
              rows={1}
              disabled={isSending}
              className="max-h-40 min-h-[28px] flex-1 resize-none bg-transparent text-[14.5px] leading-relaxed text-ink placeholder:text-ink-muted focus:outline-none disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={isSending || !input.trim()}
              aria-label="Kirim pesan"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent text-white transition-colors hover:bg-accent-hover disabled:bg-slate-300 disabled:cursor-not-allowed"
            >
              <ArrowUp className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
            <button
              type="button"
              onClick={onToggleAutoLearn}
              className={`inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-md px-2 py-1 font-medium transition-colors ${
                autoLearn
                  ? 'bg-accent-soft text-accent'
                  : 'bg-surface-subtle text-ink-secondary hover:text-ink'
              }`}
              role="switch"
              aria-checked={autoLearn}
            >
              <span
                className={`h-2 w-2 rounded-full transition-colors ${
                  autoLearn ? 'bg-accent' : 'bg-slate-400'
                }`}
              />
              Belajar Otomatis: {autoLearn ? 'Aktif' : 'Nonaktif'}
            </button>
            <span className="hidden sm:inline">Enter untuk kirim · Shift+Enter untuk baris baru</span>
          </div>
        </form>
      </div>
    </div>
  );
}
