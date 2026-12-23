import { useCallback, useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  BookOpen,
  Code2,
  ExternalLink,
  FileSpreadsheet,
  Loader2,
  LogOut,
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
  SpreadsheetMeta,
} from './types';
import {
  clearCachedToken,
  getAccessToken,
  googleSignIn,
  initAuth,
  logout,
} from './services/authService';
import {
  appendChatMessages,
  appendKnowledgeEntries,
  clearChatHistory,
  createKnowledgeSpreadsheet,
  deleteKnowledgeEntry,
  extractSpreadsheetId,
  formatIndonesianTimestamp,
  generateShortId,
  getSavedSpreadsheetId,
  initializeMissingTabs,
  inspectSpreadsheet,
  loadChatMessages,
  loadKnowledgeEntries,
  removeSavedSpreadsheetId,
  saveSpreadsheetId,
  SheetsApiError,
  updateKnowledgeEntry,
} from './services/sheetsService';
import { SignedOutLanding } from './components/SignedOutLanding';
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
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [section, setSection] = useState<NavSection>('chat');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [sheetMeta, setSheetMeta] = useState<SpreadsheetMeta | null>(null);
  const [knowledge, setKnowledge] = useState<KnowledgeEntry[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isLoadingSheet, setIsLoadingSheet] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);

  const [autoLearn, setAutoLearn] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const [confirmState, setConfirmState] = useState<ConfirmDialogState | null>(null);

  const handleApiError = useCallback((err: unknown, setter?: (msg: string) => void) => {
    if (err instanceof SheetsApiError && err.status === 401) {
      clearCachedToken();
      setNeedsAuth(true);
      setAuthNotice('Sesi Google Sheets berakhir. Silakan masuk kembali untuk melanjutkan.');
      return;
    }
    const msg =
      err instanceof Error ? err.message : 'Terjadi kesalahan saat berkomunikasi dengan server.';
    if (setter) {
      setter(msg);
    } else {
      setSheetError(msg);
    }
  }, []);

  const loadSpreadsheetData = useCallback(
    async (token: string, spreadsheetId: string) => {
      setIsLoadingSheet(true);
      setSheetError(null);
      try {
        const meta = await inspectSpreadsheet(token, spreadsheetId);
        setSheetMeta(meta);

        const [loadedKnowledge, loadedMessages] = await Promise.all([
          meta.hasKnowledgeTab ? loadKnowledgeEntries(token, spreadsheetId) : Promise.resolve([]),
          meta.hasChatTab ? loadChatMessages(token, spreadsheetId) : Promise.resolve([]),
        ]);

        setKnowledge(loadedKnowledge);
        setMessages(loadedMessages);
        if (!meta.hasKnowledgeTab || !meta.hasChatTab) {
          setSection('sheets');
        }
      } catch (err) {
        handleApiError(err, setSheetError);
        if (err instanceof SheetsApiError && (err.status === 404 || err.status === 403)) {
          setSheetMeta(null);
          setKnowledge([]);
          setMessages([]);
          setSection('sheets');
        }
      } finally {
        setIsLoadingSheet(false);
      }
    },
    [handleApiError]
  );

  useEffect(() => {
    const unsubscribe = initAuth(
      (signedInUser, accessToken) => {
        setUser(signedInUser);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
        const savedId = getSavedSpreadsheetId(signedInUser.email);
        if (savedId) {
          void loadSpreadsheetData(accessToken, savedId);
        } else {
          setSection('sheets');
        }
      },
      () => {
        setUser(null);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      }
    );
    return unsubscribe;
  }, [loadSpreadsheetData]);

  const handleLogin = async () => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    try {
      const result = await googleSignIn();
      if (result) {
        setUser(result.user);
        setNeedsAuth(false);
        const savedId = getSavedSpreadsheetId(result.user.email);
        if (savedId) {
          await loadSpreadsheetData(result.accessToken, savedId);
          setSection('chat');
        } else {
          setSection('sheets');
        }
      }
    } catch {
      setAuthNotice('Proses masuk dibatalkan atau diblokir. Izinkan pop-up lalu coba kembali.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    setUser(null);
    setSheetMeta(null);
    setKnowledge([]);
    setMessages([]);
    setChatError(null);
    setSheetError(null);
    setNeedsAuth(true);
  };

  const requireToken = useCallback(async (): Promise<string | null> => {
    const token = await getAccessToken();
    if (!token) {
      setNeedsAuth(true);
      setAuthNotice('Sesi Google Sheets berakhir. Silakan masuk kembali.');
      return null;
    }
    return token;
  }, []);

  const handleCreateSpreadsheet = async (title: string) => {
    const token = await requireToken();
    if (!token) return;
    setIsLoadingSheet(true);
    setSheetError(null);
    try {
      const meta = await createKnowledgeSpreadsheet(token, title);
      setSheetMeta(meta);
      setKnowledge([]);
      setMessages([]);
      if (user?.email) {
        saveSpreadsheetId(user.email, meta.spreadsheetId);
      }
      setSection('chat');
    } catch (err) {
      handleApiError(err, setSheetError);
    } finally {
      setIsLoadingSheet(false);
    }
  };

  const handleConnectSpreadsheet = async (urlOrId: string) => {
    const id = extractSpreadsheetId(urlOrId);
    if (!id) {
      setSheetError('Format tautan atau ID Google Sheets tidak valid.');
      return;
    }
    const token = await requireToken();
    if (!token) return;
    setIsLoadingSheet(true);
    setSheetError(null);
    try {
      const meta = await inspectSpreadsheet(token, id);
      setSheetMeta(meta);
      if (user?.email) {
        saveSpreadsheetId(user.email, meta.spreadsheetId);
      }
      const [loadedKnowledge, loadedMessages] = await Promise.all([
        meta.hasKnowledgeTab ? loadKnowledgeEntries(token, id) : Promise.resolve([]),
        meta.hasChatTab ? loadChatMessages(token, id) : Promise.resolve([]),
      ]);
      setKnowledge(loadedKnowledge);
      setMessages(loadedMessages);

      if (meta.hasKnowledgeTab && meta.hasChatTab) {
        setSection('chat');
      }
    } catch (err) {
      handleApiError(err, setSheetError);
    } finally {
      setIsLoadingSheet(false);
    }
  };

  const handleInitializeTabs = async () => {
    if (!sheetMeta) return;
    const missing = [
      !sheetMeta.hasKnowledgeTab && 'Pengetahuan',
      !sheetMeta.hasChatTab && 'Percakapan',
    ]
      .filter(Boolean)
      .join(' dan ');

    setConfirmState({
      open: true,
      title: 'Tambahkan tab ke spreadsheet ini?',
      description: `Aplikasi akan menambahkan tab ${missing} beserta baris judul kolom ke spreadsheet "${sheetMeta.title}". Data pada tab lain tidak akan diubah.`,
      confirmLabel: 'Tambahkan Tab',
      onConfirm: async () => {
        const token = await requireToken();
        if (!token) return;
        setIsLoadingSheet(true);
        setSheetError(null);
        try {
          const updated = await initializeMissingTabs(token, sheetMeta);
          setSheetMeta(updated);
          const [loadedKnowledge, loadedMessages] = await Promise.all([
            loadKnowledgeEntries(token, updated.spreadsheetId),
            loadChatMessages(token, updated.spreadsheetId),
          ]);
          setKnowledge(loadedKnowledge);
          setMessages(loadedMessages);
          setSection('chat');
        } catch (err) {
          handleApiError(err, setSheetError);
        } finally {
          setIsLoadingSheet(false);
        }
      },
    });
  };

  const handleRefreshSheet = async () => {
    if (!sheetMeta) return;
    const token = await requireToken();
    if (!token) return;
    await loadSpreadsheetData(token, sheetMeta.spreadsheetId);
  };

  const handleDisconnectSheet = () => {
    removeSavedSpreadsheetId(user?.email);
    setSheetMeta(null);
    setKnowledge([]);
    setMessages([]);
    setSheetError(null);
    setSection('sheets');
  };

  const handleAddKnowledge = async (items: NewKnowledgePayload[]) => {
    if (!sheetMeta || !sheetMeta.hasKnowledgeTab) {
      setSection('sheets');
      setSheetError('Hubungkan atau buat spreadsheet terlebih dahulu sebelum menyimpan memori.');
      return;
    }
    const token = await requireToken();
    if (!token) return;
    try {
      const updated = await appendKnowledgeEntries(token, sheetMeta.spreadsheetId, items);
      setKnowledge(updated);
    } catch (err) {
      handleApiError(err, setSheetError);
    }
  };

  const handleRequestUpdateEntry = (updatedEntry: KnowledgeEntry) => {
    if (!sheetMeta) return;
    setConfirmState({
      open: true,
      title: 'Perbarui baris di Google Sheets?',
      description: `Baris #${updatedEntry.rowIndex} ("${updatedEntry.key}") pada spreadsheet "${sheetMeta.title}" akan diperbarui dengan isi terbaru.`,
      confirmLabel: 'Simpan Perubahan',
      onConfirm: async () => {
        const token = await requireToken();
        if (!token) return;
        try {
          await updateKnowledgeEntry(token, sheetMeta.spreadsheetId, updatedEntry);
          setKnowledge((prev) =>
            prev.map((k) => (k.rowIndex === updatedEntry.rowIndex ? updatedEntry : k))
          );
        } catch (err) {
          handleApiError(err, setSheetError);
        }
      },
    });
  };

  const handleRequestToggleActive = (entry: KnowledgeEntry) => {
    const nextActive = !entry.active;
    if (!sheetMeta) return;
    setConfirmState({
      open: true,
      title: nextActive ? 'Aktifkan memori ini?' : 'Nonaktifkan memori ini?',
      description: nextActive
        ? `Kolom Aktif untuk "${entry.key}" di Google Sheets akan diubah menjadi YA agar kembali dipakai AI saat menjawab.`
        : `Kolom Aktif untuk "${entry.key}" di Google Sheets akan diubah menjadi TIDAK. Baris tetap tersimpan dan dapat diaktifkan lagi.`,
      confirmLabel: nextActive ? 'Aktifkan' : 'Nonaktifkan',
      onConfirm: async () => {
        const token = await requireToken();
        if (!token) return;
        const nextEntry = { ...entry, active: nextActive };
        try {
          await updateKnowledgeEntry(token, sheetMeta.spreadsheetId, nextEntry);
          setKnowledge((prev) =>
            prev.map((k) => (k.rowIndex === entry.rowIndex ? nextEntry : k))
          );
        } catch (err) {
          handleApiError(err, setSheetError);
        }
      },
    });
  };

  const handleRequestDeleteEntry = (entry: KnowledgeEntry) => {
    if (!sheetMeta || sheetMeta.knowledgeSheetId === null) return;
    const sheetIdNum = sheetMeta.knowledgeSheetId;
    setConfirmState({
      open: true,
      title: 'Hapus memori dari Google Sheets?',
      description: `Baris #${entry.rowIndex} ("${entry.key}") akan dihapus permanen dari tab Pengetahuan di "${sheetMeta.title}". Tindakan ini tidak dapat dibatalkan.`,
      confirmLabel: 'Hapus Permanen',
      destructive: true,
      onConfirm: async () => {
        const token = await requireToken();
        if (!token) return;
        try {
          const remaining = await deleteKnowledgeEntry(
            token,
            sheetMeta.spreadsheetId,
            sheetIdNum,
            entry.rowIndex
          );
          setKnowledge(remaining);
        } catch (err) {
          handleApiError(err, setSheetError);
        }
      },
    });
  };

  const handleSendMessage = async (text: string) => {
    if (!sheetMeta || !sheetMeta.hasKnowledgeTab || !sheetMeta.hasChatTab) {
      setSection('sheets');
      setSheetError('Buat atau hubungkan spreadsheet lengkap terlebih dahulu.');
      return;
    }

    const token = await requireToken();
    if (!token) return;

    setChatError(null);
    const now = formatIndonesianTimestamp();
    const userMsg: ChatMessage = {
      id: generateShortId('USR'),
      createdAt: now,
      role: 'user',
      content: text,
    };

    setMessages((prev) => [...prev, userMsg]);
    setIsSending(true);

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          history: messages.slice(-10).map((m) => ({ role: m.role, content: m.content })),
          knowledge: knowledge.filter((k) => k.active),
          autoLearn,
          userName: user?.displayName || user?.email || 'Pengguna',
        }),
      });

      const data = await response.json();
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
        const reloaded = await appendKnowledgeEntries(token, sheetMeta.spreadsheetId, payloads);
        setKnowledge(reloaded);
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

      setMessages((prev) => [...prev, aiMsg]);

      try {
        await appendChatMessages(token, sheetMeta.spreadsheetId, [userMsg, aiMsg]);
      } catch (sheetErr) {
        handleApiError(sheetErr, setChatError);
      }

      if (data.learnWarning) {
        setChatError(`Jawaban berhasil dibuat, namun ekstraksi memori terkendala: ${data.learnWarning}`);
      }
    } catch (err) {
      handleApiError(err, setChatError);
    } finally {
      setIsSending(false);
    }
  };

  const handleApplyPendingUpdate = (messageId: string, item: LearnedItemResult) => {
    const target = knowledge.find((k) => k.id === item.existingId);
    if (!target || !sheetMeta) return;

    setConfirmState({
      open: true,
      title: 'Terapkan pembaruan memori?',
      description: `AI mengusulkan pembaruan baris "${target.key}" (${target.id}) di Google Sheets menjadi:\n"${item.content}"`,
      confirmLabel: 'Perbarui Baris',
      onConfirm: async () => {
        const token = await requireToken();
        if (!token) return;
        const nextEntry: KnowledgeEntry = {
          ...target,
          category: item.category || target.category,
          key: item.key || target.key,
          content: item.content,
          keywords: item.keywords || target.keywords,
          createdAt: formatIndonesianTimestamp(),
          source: 'Pembaruan Chat',
        };
        try {
          await updateKnowledgeEntry(token, sheetMeta.spreadsheetId, nextEntry);
          setKnowledge((prev) =>
            prev.map((k) => (k.id === target.id ? nextEntry : k))
          );
          setMessages((prev) =>
            prev.map((m) =>
              m.id === messageId
                ? {
                    ...m,
                    pendingUpdates: m.pendingUpdates?.filter(
                      (u) => u.existingId !== item.existingId
                    ),
                    learnedSummary: m.learnedSummary
                      ? `${m.learnedSummary}, ${nextEntry.key} (diperbarui)`
                      : `${nextEntry.key} (diperbarui)`,
                  }
                : m
            )
          );
        } catch (err) {
          handleApiError(err, setChatError);
        }
      },
    });
  };

  const handleDismissPendingUpdate = (messageId: string, existingId: string) => {
    setMessages((prev) =>
      prev.map((m) =>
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
    if (!sheetMeta) return;
    setConfirmState({
      open: true,
      title: 'Bersihkan riwayat percakapan?',
      description: `Semua ${messages.length} pesan pada tab Percakapan di "${sheetMeta.title}" akan dikosongkan. Memori pada tab Pengetahuan tetap aman dan tidak terhapus.`,
      confirmLabel: 'Bersihkan Riwayat',
      destructive: true,
      onConfirm: async () => {
        const token = await requireToken();
        if (!token) return;
        try {
          await clearChatHistory(token, sheetMeta.spreadsheetId);
          setMessages([]);
        } catch (err) {
          handleApiError(err, setChatError);
        }
      },
    });
  };

  if (isCheckingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas">
        <div className="flex items-center gap-2.5 text-sm text-ink-secondary">
          <Loader2 className="h-4 w-4 animate-spin text-accent" />
          <span>Memeriksa sesi masuk...</span>
        </div>
      </div>
    );
  }

  if (needsAuth) {
    return (
      <SignedOutLanding
        onSignIn={() => void handleLogin()}
        isSigningIn={isLoggingIn}
        notice={authNotice}
      />
    );
  }

  const currentNav = NAV_ITEMS.find((n) => n.id === section)!;
  const readyToChat = Boolean(sheetMeta && sheetMeta.hasKnowledgeTab && sheetMeta.hasChatTab);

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
                  <span className="text-xs font-mono tabular-nums text-ink-muted">
                    {knowledge.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="mx-3 mt-2 border-t border-line pt-4 px-2">
          <p className="text-xs font-medium text-ink-muted">Spreadsheet terhubung</p>
          {sheetMeta ? (
            <button
              type="button"
              onClick={() => {
                setSection('sheets');
                setMobileMenuOpen(false);
              }}
              className="mt-1.5 block w-full text-left"
            >
              <p className="truncate text-xs font-semibold text-ink hover:text-accent">
                {sheetMeta.title}
              </p>
              <p className="mt-0.5 text-[11px] text-ink-muted tabular-nums">
                {knowledge.length} memori · {messages.length} pesan
              </p>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setSection('sheets');
                setMobileMenuOpen(false);
              }}
              className="mt-1.5 text-xs font-medium text-accent hover:underline"
            >
              Hubungkan Google Sheets
            </button>
          )}
        </div>
      </div>

      <div className="border-t border-line p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-ink">
              {user?.displayName || 'Akun Google'}
            </p>
            <p className="truncate text-[11px] text-ink-muted">{user?.email}</p>
          </div>
          <button
            type="button"
            onClick={() => void handleLogout()}
            title="Keluar"
            aria-label="Keluar dari akun Google"
            className="shrink-0 rounded-md p-2 text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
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
            {sheetMeta ? (
              <a
                href={sheetMeta.spreadsheetUrl}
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
                Hubungkan Sheet
              </button>
            )}
          </div>
        </header>

        <main className="min-h-0 flex-1 overflow-y-auto">
          {section === 'sheets' && (
            <SheetSetupPanel
              meta={sheetMeta}
              knowledgeCount={knowledge.length}
              chatCount={messages.length}
              isLoading={isLoadingSheet}
              onCreateNew={handleCreateSpreadsheet}
              onConnectExisting={handleConnectSpreadsheet}
              onInitializeTabs={handleInitializeTabs}
              onRefresh={handleRefreshSheet}
              onDisconnect={handleDisconnectSheet}
              error={sheetError}
            />
          )}

          {section === 'chat' &&
            (readyToChat ? (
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
            ) : (
              <SheetSetupPanel
                meta={sheetMeta}
                knowledgeCount={knowledge.length}
                chatCount={messages.length}
                isLoading={isLoadingSheet}
                onCreateNew={handleCreateSpreadsheet}
                onConnectExisting={handleConnectSpreadsheet}
                onInitializeTabs={handleInitializeTabs}
                onRefresh={handleRefreshSheet}
                onDisconnect={handleDisconnectSheet}
                error={sheetError}
              />
            ))}

          {section === 'memory' &&
            (readyToChat ? (
              <MemoryView
                entries={knowledge}
                isLoading={isLoadingSheet}
                onAddEntries={handleAddKnowledge}
                onUpdateEntry={handleRequestUpdateEntry}
                onDeleteEntry={handleRequestDeleteEntry}
                onToggleActive={handleRequestToggleActive}
                onAuthError={(msg) => setSheetError(msg)}
              />
            ) : (
              <SheetSetupPanel
                meta={sheetMeta}
                knowledgeCount={knowledge.length}
                chatCount={messages.length}
                isLoading={isLoadingSheet}
                onCreateNew={handleCreateSpreadsheet}
                onConnectExisting={handleConnectSpreadsheet}
                onInitializeTabs={handleInitializeTabs}
                onRefresh={handleRefreshSheet}
                onDisconnect={handleDisconnectSheet}
                error={sheetError}
              />
            ))}

          {section === 'export' && <ExportCodeView entries={knowledge} />}
        </main>
      </div>

      <ConfirmDialog state={confirmState} onClose={() => setConfirmState(null)} />
    </div>
  );
}
