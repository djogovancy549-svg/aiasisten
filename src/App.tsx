import { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  Code2,
  ExternalLink,
  FileSpreadsheet,
  Menu,
  MessageSquare,
  X,
} from 'lucide-react';
import {
  ChatMessage,
  ConfirmDialogState,
  KnowledgeEntry,
  LearnedItemResult,
  NavSection,
  NewKnowledgePayload,
  SheetConnection,
} from './types';
import {
  bridgeAddKnowledge,
  bridgeAppendMessages,
  bridgeClearMessages,
  bridgeDeleteKnowledge,
  bridgeLoadAll,
  bridgeSyncAll,
  bridgeUpdateKnowledge,
  clearSavedConnection,
  formatIndonesianTimestamp,
  generateShortId,
  loadLocalKnowledge,
  loadLocalMessages,
  loadSavedConnection,
  saveConnection,
  saveLocalKnowledge,
  saveLocalMessages,
} from './services/sheetsBridge';
import { SheetSetupPanel } from './components/SheetSetupPanel';
import { ChatView } from './components/ChatView';
import { MemoryView } from './components/MemoryView';
import { ExportCodeView } from './components/ExportCodeView';
import { ConfirmDialog } from './components/ConfirmDialog';

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: typeof MessageSquare }> = [
  { id: 'chat', label: 'Percakapan', icon: MessageSquare },
  { id: 'memory', label: 'Memori', icon: BookOpen },
  { id: 'sheets', label: 'Google Sheets', icon: FileSpreadsheet },
  { id: 'export', label: 'Ekspor Kode', icon: Code2 },
];

export default function App() {
  const [section, setSection] = useState<NavSection>('chat');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [connection, setConnection] = useState<SheetConnection | null>(() => loadSavedConnection());
  const [knowledge, setKnowledge] = useState<KnowledgeEntry[]>(() => loadLocalKnowledge());
  const [messages, setMessages] = useState<ChatMessage[]>(() => loadLocalMessages());

  const [isLoadingSheet, setIsLoadingSheet] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);

  const [autoLearn, setAutoLearn] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const [confirmState, setConfirmState] = useState<ConfirmDialogState | null>(null);

  const applyKnowledge = useCallback((next: KnowledgeEntry[]) => {
    setKnowledge(next);
    saveLocalKnowledge(next);
  }, []);

  const applyMessages = useCallback((next: ChatMessage[]) => {
    setMessages(next);
    saveLocalMessages(next);
  }, []);

  const refreshFromSheet = useCallback(
    async (conn: SheetConnection) => {
      setIsLoadingSheet(true);
      setSheetError(null);
      try {
        const res = await bridgeLoadAll(conn);
        const updatedConn: SheetConnection = {
          ...conn,
          title: res.title || conn.title || 'Google Sheets',
          spreadsheetUrl: res.spreadsheetUrl || conn.spreadsheetUrl || '',
          lastSyncedAt: formatIndonesianTimestamp(),
        };
        setConnection(updatedConn);
        saveConnection(updatedConn);
        if (Array.isArray(res.knowledge)) applyKnowledge(res.knowledge);
        if (Array.isArray(res.messages)) applyMessages(res.messages);
      } catch (err) {
        setSheetError(
          err instanceof Error ? err.message : 'Gagal memuat data dari Google Sheets.'
        );
      } finally {
        setIsLoadingSheet(false);
      }
    },
    [applyKnowledge, applyMessages]
  );

  // If a Google Sheets Apps Script URL was previously saved, refresh automatically on open.
  useEffect(() => {
    const saved = loadSavedConnection();
    if (saved) {
      void refreshFromSheet(saved);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleConnectSheet = async (webAppUrl: string, secret: string) => {
    setIsLoadingSheet(true);
    setSheetError(null);
    try {
      const res = await bridgeLoadAll({ webAppUrl, secret });
      const newConn: SheetConnection = {
        webAppUrl,
        secret: secret || undefined,
        title: res.title || 'Google Sheets Terhubung',
        spreadsheetUrl: res.spreadsheetUrl || '',
        lastSyncedAt: formatIndonesianTimestamp(),
      };
      setConnection(newConn);
      saveConnection(newConn);

      const remoteKnowledge = Array.isArray(res.knowledge) ? res.knowledge : [];
      const remoteMessages = Array.isArray(res.messages) ? res.messages : [];

      if (remoteKnowledge.length === 0 && remoteMessages.length === 0 && (knowledge.length > 0 || messages.length > 0)) {
        // Keep existing local data ready and let the user push it with confirmation
        setSheetError(null);
        setConfirmState({
          open: true,
          title: 'Kirim memori lokal ke spreadsheet ini?',
          description: `Spreadsheet "${newConn.title}" masih kosong, sementara ada ${knowledge.length} memori dan ${messages.length} pesan lokal di browser. Salin semuanya ke Google Sheets sekarang?`,
          confirmLabel: 'Salin ke Sheets',
          onConfirm: async () => {
            const synced = await bridgeSyncAll(newConn, knowledge, messages);
            if (Array.isArray(synced.knowledge)) applyKnowledge(synced.knowledge);
            if (Array.isArray(synced.messages)) applyMessages(synced.messages);
          },
        });
      } else {
        applyKnowledge(remoteKnowledge);
        applyMessages(remoteMessages);
      }
    } catch (err) {
      setSheetError(
        err instanceof Error ? err.message : 'Gagal terhubung ke URL Apps Script tersebut.'
      );
    } finally {
      setIsLoadingSheet(false);
    }
  };

  const handleSyncLocalToSheet = () => {
    if (!connection) return;
    setConfirmState({
      open: true,
      title: 'Kirim memori lokal ke Google Sheets?',
      description: `Aplikasi akan menambahkan ${knowledge.length} baris memori dan ${messages.length} pesan yang belum ada di "${connection.title}" ke Google Sheets.`,
      confirmLabel: 'Kirim Sekarang',
      onConfirm: async () => {
        setIsLoadingSheet(true);
        setSheetError(null);
        try {
          const res = await bridgeSyncAll(connection, knowledge, messages);
          if (Array.isArray(res.knowledge)) applyKnowledge(res.knowledge);
          if (Array.isArray(res.messages)) applyMessages(res.messages);
          const updated: SheetConnection = {
            ...connection,
            lastSyncedAt: formatIndonesianTimestamp(),
          };
          setConnection(updated);
          saveConnection(updated);
        } catch (err) {
          setSheetError(
            err instanceof Error ? err.message : 'Gagal mengirim data ke Google Sheets.'
          );
        } finally {
          setIsLoadingSheet(false);
        }
      },
    });
  };

  const handleDisconnectSheet = () => {
    clearSavedConnection();
    setConnection(null);
    setSheetError(null);
  };

  const handleAddKnowledge = async (items: NewKnowledgePayload[]) => {
    if (items.length === 0) return;

    if (connection) {
      setSheetError(null);
      try {
        const res = await bridgeAddKnowledge(connection, items);
        if (Array.isArray(res.knowledge)) applyKnowledge(res.knowledge);
        const updated = { ...connection, lastSyncedAt: formatIndonesianTimestamp() };
        setConnection(updated);
        saveConnection(updated);
        return;
      } catch (err) {
        const msg =
          err instanceof Error
            ? `Gagal menyimpan ke Google Sheets (${err.message}). Data disimpan sementara di browser.`
            : 'Gagal menyimpan ke Google Sheets. Data disimpan sementara di browser.';
        setSheetError(msg);
      }
    }

    const now = formatIndonesianTimestamp();
    const added: KnowledgeEntry[] = items.map((item, idx) => ({
      id: generateShortId('MEM'),
      rowIndex: knowledge.length + idx + 2,
      createdAt: now,
      category: item.category || 'Umum',
      key: item.key.trim(),
      content: item.content.trim(),
      keywords: item.keywords.trim(),
      source: item.source || 'Manual',
      active: item.active !== false,
    }));
    applyKnowledge([...knowledge, ...added]);
  };

  const handleRequestUpdateEntry = (updatedEntry: KnowledgeEntry) => {
    const targetName = connection ? `Google Sheets "${connection.title}"` : 'memori lokal';
    setConfirmState({
      open: true,
      title: 'Simpan perubahan memori?',
      description: `Entri "${updatedEntry.key}" (${updatedEntry.id}) pada ${targetName} akan diperbarui dengan isi terbaru.`,
      confirmLabel: 'Simpan Perubahan',
      onConfirm: async () => {
        if (connection) {
          try {
            const res = await bridgeUpdateKnowledge(connection, updatedEntry);
            if (Array.isArray(res.knowledge)) {
              applyKnowledge(res.knowledge);
              return;
            }
          } catch (err) {
            setSheetError(
              err instanceof Error ? err.message : 'Gagal memperbarui baris di Google Sheets.'
            );
            return;
          }
        }
        applyKnowledge(knowledge.map((k) => (k.id === updatedEntry.id ? updatedEntry : k)));
      },
    });
  };

  const handleRequestToggleActive = (entry: KnowledgeEntry) => {
    const nextActive = !entry.active;
    const targetName = connection ? `Google Sheets "${connection.title}"` : 'memori lokal';
    setConfirmState({
      open: true,
      title: nextActive ? 'Aktifkan memori ini?' : 'Nonaktifkan memori ini?',
      description: nextActive
        ? `Status "${entry.key}" di ${targetName} akan diubah menjadi Aktif agar kembali dipakai AI saat menjawab.`
        : `Status "${entry.key}" di ${targetName} akan diubah menjadi Nonaktif. Data tetap tersimpan dan dapat diaktifkan kembali.`,
      confirmLabel: nextActive ? 'Aktifkan' : 'Nonaktifkan',
      onConfirm: async () => {
        const nextEntry = { ...entry, active: nextActive };
        if (connection) {
          try {
            const res = await bridgeUpdateKnowledge(connection, nextEntry);
            if (Array.isArray(res.knowledge)) {
              applyKnowledge(res.knowledge);
              return;
            }
          } catch (err) {
            setSheetError(
              err instanceof Error ? err.message : 'Gagal mengubah status di Google Sheets.'
            );
            return;
          }
        }
        applyKnowledge(knowledge.map((k) => (k.id === entry.id ? nextEntry : k)));
      },
    });
  };

  const handleRequestDeleteEntry = (entry: KnowledgeEntry) => {
    const targetName = connection ? `Google Sheets "${connection.title}"` : 'memori lokal';
    setConfirmState({
      open: true,
      title: 'Hapus memori?',
      description: `Entri "${entry.key}" (${entry.id}) akan dihapus permanen dari ${targetName}. Tindakan ini tidak dapat dibatalkan.`,
      confirmLabel: 'Hapus Permanen',
      destructive: true,
      onConfirm: async () => {
        if (connection) {
          try {
            const res = await bridgeDeleteKnowledge(connection, entry);
            if (Array.isArray(res.knowledge)) {
              applyKnowledge(res.knowledge);
              return;
            }
          } catch (err) {
            setSheetError(
              err instanceof Error ? err.message : 'Gagal menghapus baris di Google Sheets.'
            );
            return;
          }
        }
        applyKnowledge(knowledge.filter((k) => k.id !== entry.id));
      },
    });
  };

  const handleSendMessage = async (text: string) => {
    setChatError(null);
    const now = formatIndonesianTimestamp();
    const userMsg: ChatMessage = {
      id: generateShortId('USR'),
      createdAt: now,
      role: 'user',
      content: text,
    };

    const withUser = [...messages, userMsg];
    applyMessages(withUser);
    setIsSending(true);

    try {
      const chatPayload = {
        message: text,
        history: messages.slice(-10).map((m) => ({ role: m.role, content: m.content })),
        knowledge: knowledge.filter((k) => k.active),
        autoLearn,
        userName: 'Pengguna',
      };

      const encodeBase64Url = (obj: unknown) => {
        const bytes = new TextEncoder().encode(JSON.stringify(obj));
        let binary = '';
        for (const b of bytes) binary += String.fromCharCode(b);
        return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      };

      let response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(chatPayload),
      });

      let rawText = await response.text();

      // Fallback to GET if an upstream proxy rejects POST with 405/404
      if (response.status === 405 || response.status === 404 || !rawText.trim()) {
        const compactPayload = {
          message: text,
          history: messages.slice(-4).map((m) => ({
            role: m.role,
            content: m.content.slice(0, 350),
          })),
          knowledge: knowledge.filter((k) => k.active).slice(-20).map((k) => ({
            id: k.id,
            category: k.category,
            key: k.key,
            content: k.content.slice(0, 220),
            keywords: k.keywords,
            active: k.active,
          })),
          autoLearn,
          userName: 'Pengguna',
        };
        const encoded = encodeBase64Url(compactPayload);
        if (encoded.length < 7000) {
          response = await fetch(`/api/chat?data=${encodeURIComponent(encoded)}`, {
            method: 'GET',
          });
          rawText = await response.text();
        }
      }

      if (!rawText.trim()) {
        throw new Error(
          response.status === 405
            ? `Alamat aplikasi saat ini menolak permintaan API (HTTP 405) di ${window.location.origin}. Pastikan membuka lewat tautan pratinjau Development / aplikasi dengan backend aktif.`
            : `Server tidak mengembalikan balasan (HTTP ${response.status}). Silakan coba kirim ulang.`
        );
      }

      if (rawText.trim().startsWith('<!doctype') || rawText.trim().startsWith('<html')) {
        throw new Error(
          `Backend AI tidak aktif pada alamat ini (${window.location.origin}) karena mengembalikan halaman HTML bukan data JSON. Buka lewat pratinjau Development agar server AI berjalan.`
        );
      }

      let data: {
        reply?: string;
        error?: string;
        usedKnowledgeIds?: string[];
        learnedItems?: LearnedItemResult[];
        learnWarning?: string | null;
      };
      try {
        data = JSON.parse(rawText);
      } catch {
        throw new Error(
          `Respons server tidak dapat dibaca (HTTP ${response.status}). Silakan coba kirim ulang.`
        );
      }
      if (!response.ok) {
        throw new Error(data.error || 'Gagal mendapatkan jawaban dari AI.');
      }

      const learnedItems: LearnedItemResult[] = Array.isArray(data.learnedItems)
        ? data.learnedItems
        : [];
      const newCreates = learnedItems.filter((it) => it.action === 'create');
      const suggestedUpdates = learnedItems.filter((it) => {
        if (it.action !== 'update' || !it.existingId) return false;
        return knowledge.some((k) => k.id === it.existingId);
      });

      let learnedSummary: string | undefined;
      if (newCreates.length > 0) {
        const payloads: NewKnowledgePayload[] = newCreates.map((it) => ({
          category: it.category || 'Umum',
          key: it.key,
          content: it.content,
          keywords: it.keywords || '',
          source: 'Percakapan',
          active: true,
        }));
        await handleAddKnowledge(payloads);
        learnedSummary = newCreates.map((it) => it.key).join(', ');
      }

      const aiMsg: ChatMessage = {
        id: generateShortId('AI'),
        createdAt: formatIndonesianTimestamp(),
        role: 'assistant',
        content: String(data.reply || ''),
        usedKnowledgeIds: Array.isArray(data.usedKnowledgeIds) ? data.usedKnowledgeIds : [],
        learnedSummary,
        pendingUpdates: suggestedUpdates.length > 0 ? suggestedUpdates : undefined,
      };

      const nextMessages = [...withUser, aiMsg];
      applyMessages(nextMessages);

      if (connection) {
        try {
          await bridgeAppendMessages(connection, [userMsg, aiMsg]);
          const updated = { ...connection, lastSyncedAt: formatIndonesianTimestamp() };
          setConnection(updated);
          saveConnection(updated);
        } catch (err) {
          setChatError(
            err instanceof Error
              ? `Percakapan tampil lokal, namun gagal ditulis ke Google Sheets: ${err.message}`
              : 'Gagal menulis percakapan ke Google Sheets.'
          );
        }
      }

      if (data.learnWarning) {
        setChatError(
          `Jawaban berhasil dibuat, namun ekstraksi memori terkendala: ${data.learnWarning}`
        );
      }
    } catch (err) {
      setChatError(
        err instanceof Error ? err.message : 'Terjadi kesalahan saat menghubungi AI.'
      );
    } finally {
      setIsSending(false);
    }
  };

  const handleApplyPendingUpdate = (messageId: string, item: LearnedItemResult) => {
    const target = knowledge.find((k) => k.id === item.existingId);
    if (!target) return;

    const targetName = connection ? `Google Sheets "${connection.title}"` : 'memori lokal';
    setConfirmState({
      open: true,
      title: 'Terapkan pembaruan memori?',
      description: `AI mengusulkan pembaruan baris "${target.key}" (${target.id}) di ${targetName} menjadi:\n"${item.content}"`,
      confirmLabel: 'Perbarui Baris',
      onConfirm: async () => {
        const nextEntry: KnowledgeEntry = {
          ...target,
          category: item.category || target.category,
          key: item.key || target.key,
          content: item.content,
          keywords: item.keywords || target.keywords,
          createdAt: formatIndonesianTimestamp(),
          source: 'Pembaruan Chat',
        };

        if (connection) {
          try {
            const res = await bridgeUpdateKnowledge(connection, nextEntry);
            if (Array.isArray(res.knowledge)) {
              applyKnowledge(res.knowledge);
            }
          } catch (err) {
            setChatError(
              err instanceof Error ? err.message : 'Gagal memperbarui baris di Google Sheets.'
            );
            return;
          }
        } else {
          applyKnowledge(knowledge.map((k) => (k.id === target.id ? nextEntry : k)));
        }

        const updatedMsgs = messages.map((m) =>
          m.id === messageId
            ? {
                ...m,
                pendingUpdates: m.pendingUpdates?.filter((u) => u.existingId !== item.existingId),
                learnedSummary: m.learnedSummary
                  ? `${m.learnedSummary}, ${nextEntry.key} (diperbarui)`
                  : `${nextEntry.key} (diperbarui)`,
              }
            : m
        );
        applyMessages(updatedMsgs);
      },
    });
  };

  const handleDismissPendingUpdate = (messageId: string, existingId: string) => {
    applyMessages(
      messages.map((m) =>
        m.id === messageId
          ? {
              ...m,
              pendingUpdates: m.pendingUpdates?.filter((u) => u.existingId !== existingId),
            }
          : m
      )
    );
  };

  const handleRequestClearHistory = () => {
    const targetName = connection ? `tab Percakapan di "${connection.title}"` : 'riwayat lokal';
    setConfirmState({
      open: true,
      title: 'Bersihkan riwayat percakapan?',
      description: `Semua ${messages.length} pesan pada ${targetName} akan dikosongkan. Memori pengetahuan Anda tetap aman dan tidak terhapus.`,
      confirmLabel: 'Bersihkan Riwayat',
      destructive: true,
      onConfirm: async () => {
        if (connection) {
          try {
            await bridgeClearMessages(connection);
          } catch (err) {
            setChatError(
              err instanceof Error ? err.message : 'Gagal mengosongkan riwayat di Google Sheets.'
            );
            return;
          }
        }
        applyMessages([]);
      },
    });
  };

  const currentNav = NAV_ITEMS.find((n) => n.id === section)!;

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-surface">
      <div>
        <div className="flex h-14 items-center justify-between border-b border-line px-5">
          <span className="font-display text-lg font-bold tracking-tight text-ink whitespace-nowrap">
            NalarSheet
          </span>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Tutup menu"
            className="rounded-md p-1 text-ink-muted hover:bg-surface-subtle md:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="space-y-1 p-3" aria-label="Navigasi utama">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSection(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-accent-soft text-accent'
                    : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4 shrink-0" />
                  {item.label}
                </span>
                {item.id === 'memory' && knowledge.length > 0 && (
                  <span className="font-mono text-xs tabular-nums text-ink-muted">
                    {knowledge.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-line p-4">
        <p className="text-xs font-medium text-ink-muted">Penyimpanan</p>
        {connection ? (
          <button
            type="button"
            onClick={() => {
              setSection('sheets');
              setMobileMenuOpen(false);
            }}
            className="mt-1.5 block w-full text-left"
          >
            <p className="truncate text-xs font-semibold text-accent hover:underline">
              {connection.title}
            </p>
            <p className="mt-0.5 text-[11px] text-ink-muted tabular-nums">
              Terhubung · {knowledge.length} memori
            </p>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              setSection('sheets');
              setMobileMenuOpen(false);
            }}
            className="mt-1.5 block w-full text-left"
          >
            <p className="text-xs font-semibold text-ink">Penyimpanan Lokal</p>
            <p className="mt-0.5 text-[11px] font-medium text-accent hover:underline">
              Hubungkan Google Sheets
            </p>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex h-screen overflow-hidden bg-canvas">
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-line md:block">
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 flex md:hidden">
          <div
            className="fixed inset-0 bg-slate-900/35"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 h-full w-64 border-r border-line bg-surface">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main viewport */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-line bg-surface px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka menu"
              className="rounded-md p-1.5 text-ink-secondary hover:bg-surface-subtle md:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex min-w-0 items-center gap-2 text-sm">
              <span className="hidden text-ink-muted sm:inline">NalarSheet</span>
              <span className="hidden text-ink-muted sm:inline" aria-hidden="true">
                /
              </span>
              <span className="truncate font-medium text-ink">{currentNav.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {connection?.spreadsheetUrl ? (
              <a
                href={connection.spreadsheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-line-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-surface-subtle"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Buka Sheet
              </a>
            ) : (
              <button
                type="button"
                onClick={() => setSection('sheets')}
                className="whitespace-nowrap shrink-0 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-accent-hover"
              >
                {connection ? 'Kelola Sheet' : 'Hubungkan Sheet'}
              </button>
            )}
          </div>
        </header>

        <main className="min-h-0 flex-1 overflow-y-auto">
          {section === 'chat' && (
            <ChatView
              messages={messages}
              knowledge={knowledge}
              autoLearn={autoLearn}
              onToggleAutoLearn={() => setAutoLearn((v) => !v)}
              isSending={isSending}
              onSendMessage={handleSendMessage}
              onApplyPendingUpdate={handleApplyPendingUpdate}
              onDismissPendingUpdate={handleDismissPendingUpdate}
              onClearHistory={handleRequestClearHistory}
              onOpenMemory={() => setSection('memory')}
              error={chatError}
            />
          )}

          {section === 'memory' && (
            <MemoryView
              entries={knowledge}
              isLoading={isLoadingSheet}
              onAddEntries={handleAddKnowledge}
              onUpdateEntry={handleRequestUpdateEntry}
              onDeleteEntry={handleRequestDeleteEntry}
              onToggleActive={handleRequestToggleActive}
              onAuthError={(msg) => setSheetError(msg)}
            />
          )}

          {section === 'sheets' && (
            <SheetSetupPanel
              connection={connection}
              knowledgeCount={knowledge.length}
              chatCount={messages.length}
              isLoading={isLoadingSheet}
              onConnect={handleConnectSheet}
              onRefresh={() => (connection ? refreshFromSheet(connection) : Promise.resolve())}
              onSyncLocalToSheet={handleSyncLocalToSheet}
              onDisconnect={handleDisconnectSheet}
              error={sheetError}
            />
          )}

          {section === 'export' && <ExportCodeView entries={knowledge} />}
        </main>
      </div>

      <ConfirmDialog state={confirmState} onClose={() => setConfirmState(null)} />
    </div>
  );
}
