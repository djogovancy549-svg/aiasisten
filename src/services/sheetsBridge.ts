import {
  ChatMessage,
  KnowledgeEntry,
  NewKnowledgePayload,
  SheetConnection,
} from '../types';

export const APPS_SCRIPT_CODE = `/**
 * NalarSheet — Jembatan Langsung Google Sheets (Tanpa Login / Tanpa Firebase)
 *
 * Cara pasang (sekali saja, ±1 menit):
 * 1. Buka Google Sheets Anda (buat baru di sheets.new).
 * 2. Klik menu: Ekstensi -> Apps Script.
 * 3. Hapus kode default, tempel seluruh kode ini, lalu tekan Simpan (Ctrl+S).
 * 4. Klik "Terapkan" (Deploy) -> "Deployment baru" (New deployment).
 * 5. Pilih jenis: "Aplikasi web" (Web app).
 *    - Jalankan sebagai (Execute as): Saya (Me)
 *    - Yang memiliki akses (Who has access): Siapa saja (Anyone)
 * 6. Klik "Terapkan", izinkan akses jika diminta, lalu salin URL /exec ke NalarSheet!
 */

const SECRET_TOKEN = ""; // Opsional: isi teks acak jika ingin mengunci akses
const KNOWLEDGE_TAB = "Pengetahuan";
const CHAT_TAB = "Percakapan";

const KNOWLEDGE_HEADERS = [
  "ID", "Tanggal", "Kategori", "Pertanyaan / Kunci",
  "Pengetahuan / Fakta", "Kata Kunci", "Sumber", "Aktif"
];
const CHAT_HEADERS = ["ID", "Tanggal", "Peran", "Pesan", "Memori Dipelajari"];

function getOrCreateTab(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(headers);
    const headerRange = sheet.getRange(1, 1, 1, headers.length);
    headerRange.setBackground("#0d6e52").setFontColor("#ffffff").setFontWeight("bold");
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function jsonOutput(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function formatNow() {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone() || "Asia/Jakarta", "yyyy-MM-dd HH:mm");
}

function readAll(ss) {
  const kSheet = getOrCreateTab(ss, KNOWLEDGE_TAB, KNOWLEDGE_HEADERS);
  const cSheet = getOrCreateTab(ss, CHAT_TAB, CHAT_HEADERS);

  const kLast = kSheet.getLastRow();
  const kRows = kLast > 1 ? kSheet.getRange(2, 1, kLast - 1, 8).getDisplayValues() : [];
  const knowledge = [];
  kRows.forEach(function (row, idx) {
    if (!row[0] && !row[3] && !row[4]) return;
    const activeRaw = String(row[7] || "YA").trim().toUpperCase();
    knowledge.push({
      id: row[0] || ("MEM-" + (idx + 2)),
      rowIndex: idx + 2,
      createdAt: row[1] || "",
      category: row[2] || "Umum",
      key: row[3] || "Catatan tanpa judul",
      content: row[4] || "",
      keywords: row[5] || "",
      source: row[6] || "Manual",
      active: activeRaw !== "TIDAK" && activeRaw !== "FALSE" && activeRaw !== "NO"
    });
  });

  const cLast = cSheet.getLastRow();
  const cRows = cLast > 1 ? cSheet.getRange(2, 1, cLast - 1, 5).getDisplayValues() : [];
  const messages = [];
  cRows.forEach(function (row, idx) {
    if (!row[3]) return;
    const roleRaw = String(row[2] || "").trim().toLowerCase();
    messages.push({
      id: row[0] || ("MSG-" + (idx + 2)),
      createdAt: row[1] || "",
      role: (roleRaw === "ai" || roleRaw === "assistant") ? "assistant" : "user",
      content: row[3],
      learnedSummary: row[4] || undefined
    });
  });

  return {
    ok: true,
    title: ss.getName(),
    spreadsheetUrl: ss.getUrl(),
    knowledge: knowledge,
    messages: messages
  };
}

function doGet() {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    if (SECRET_TOKEN) {
      return jsonOutput({ ok: false, error: "Gunakan POST dengan token rahasia." });
    }
    return jsonOutput(readAll(ss));
  } catch (err) {
    return jsonOutput({ ok: false, error: String(err) });
  }
}

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    if (SECRET_TOKEN && String(body.secret || "") !== SECRET_TOKEN) {
      return jsonOutput({ ok: false, error: "Kunci keamanan tidak cocok." });
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const action = String(body.action || "load");

    if (action === "ping" || action === "load") {
      return jsonOutput(readAll(ss));
    }

    const kSheet = getOrCreateTab(ss, KNOWLEDGE_TAB, KNOWLEDGE_HEADERS);
    const cSheet = getOrCreateTab(ss, CHAT_TAB, CHAT_HEADERS);

    if (action === "addKnowledge") {
      const items = Array.isArray(body.items) ? body.items : [];
      const now = formatNow();
      items.forEach(function (it) {
        kSheet.appendRow([
          it.id || ("MEM-" + Date.now().toString(36).toUpperCase().slice(-6)),
          it.createdAt || now,
          it.category || "Umum",
          String(it.key || "").trim(),
          String(it.content || "").trim(),
          String(it.keywords || "").trim(),
          it.source || "Percakapan",
          it.active === false ? "TIDAK" : "YA"
        ]);
      });
      return jsonOutput(readAll(ss));
    }

    if (action === "updateKnowledge") {
      const entry = body.entry || {};
      const row = Number(entry.rowIndex);
      if (row >= 2 && row <= kSheet.getLastRow()) {
        kSheet.getRange(row, 1, 1, 8).setValues([[
          entry.id || ("MEM-" + row),
          entry.createdAt || formatNow(),
          entry.category || "Umum",
          String(entry.key || "").trim(),
          String(entry.content || "").trim(),
          String(entry.keywords || "").trim(),
          entry.source || "Manual",
          entry.active ? "YA" : "TIDAK"
        ]]);
      } else {
        // Cari berdasarkan ID jika rowIndex bergeser
        const ids = kSheet.getLastRow() > 1
          ? kSheet.getRange(2, 1, kSheet.getLastRow() - 1, 1).getDisplayValues().flat()
          : [];
        const foundIdx = ids.indexOf(String(entry.id || ""));
        if (foundIdx === -1) {
          return jsonOutput({ ok: false, error: "Baris memori tidak ditemukan di Google Sheets." });
        }
        kSheet.getRange(foundIdx + 2, 1, 1, 8).setValues([[
          entry.id,
          entry.createdAt || formatNow(),
          entry.category || "Umum",
          String(entry.key || "").trim(),
          String(entry.content || "").trim(),
          String(entry.keywords || "").trim(),
          entry.source || "Manual",
          entry.active ? "YA" : "TIDAK"
        ]]);
      }
      return jsonOutput(readAll(ss));
    }

    if (action === "deleteKnowledge") {
      const id = String(body.id || "");
      const rowIndex = Number(body.rowIndex);
      const kLast = kSheet.getLastRow();
      if (kLast < 2) return jsonOutput(readAll(ss));

      let targetRow = -1;
      if (id) {
        const ids = kSheet.getRange(2, 1, kLast - 1, 1).getDisplayValues().flat();
        const idx = ids.indexOf(id);
        if (idx !== -1) targetRow = idx + 2;
      }
      if (targetRow === -1 && rowIndex >= 2 && rowIndex <= kLast) {
        targetRow = rowIndex;
      }
      if (targetRow >= 2) {
        kSheet.deleteRow(targetRow);
      }
      return jsonOutput(readAll(ss));
    }

    if (action === "appendMessages") {
      const msgs = Array.isArray(body.messages) ? body.messages : [];
      const now = formatNow();
      msgs.forEach(function (m) {
        cSheet.appendRow([
          m.id || ("MSG-" + Date.now().toString(36).toUpperCase().slice(-6)),
          m.createdAt || now,
          m.role === "user" ? "User" : "AI",
          String(m.content || ""),
          String(m.learnedSummary || "")
        ]);
      });
      return jsonOutput({ ok: true });
    }

    if (action === "clearMessages") {
      const cLast = cSheet.getLastRow();
      if (cLast > 1) {
        cSheet.deleteRows(2, cLast - 1);
      }
      return jsonOutput({ ok: true });
    }

    if (action === "syncAll") {
      const items = Array.isArray(body.knowledge) ? body.knowledge : [];
      const msgs = Array.isArray(body.messages) ? body.messages : [];
      const now = formatNow();

      if (items.length > 0) {
        const existingIds = new Set(
          kSheet.getLastRow() > 1
            ? kSheet.getRange(2, 1, kSheet.getLastRow() - 1, 1).getDisplayValues().flat()
            : []
        );
        items.forEach(function (it) {
          if (it.id && existingIds.has(it.id)) return;
          kSheet.appendRow([
            it.id || ("MEM-" + Date.now().toString(36).toUpperCase().slice(-6)),
            it.createdAt || now,
            it.category || "Umum",
            String(it.key || "").trim(),
            String(it.content || "").trim(),
            String(it.keywords || "").trim(),
            it.source || "Lokal",
            it.active === false ? "TIDAK" : "YA"
          ]);
        });
      }

      if (msgs.length > 0) {
        const existingMsgIds = new Set(
          cSheet.getLastRow() > 1
            ? cSheet.getRange(2, 1, cSheet.getLastRow() - 1, 1).getDisplayValues().flat()
            : []
        );
        msgs.forEach(function (m) {
          if (m.id && existingMsgIds.has(m.id)) return;
          cSheet.appendRow([
            m.id || ("MSG-" + Date.now().toString(36).toUpperCase().slice(-6)),
            m.createdAt || now,
            m.role === "user" ? "User" : "AI",
            String(m.content || ""),
            String(m.learnedSummary || "")
          ]);
        });
      }

      return jsonOutput(readAll(ss));
    }

    return jsonOutput({ ok: false, error: "Aksi tidak dikenali: " + action });
  } catch (err) {
    return jsonOutput({ ok: false, error: String(err) });
  }
}
`;

const CONN_STORAGE_KEY = 'nalarsheet_bridge_connection';
const LOCAL_KNOWLEDGE_KEY = 'nalarsheet_local_knowledge';
const LOCAL_MESSAGES_KEY = 'nalarsheet_local_messages';

export function generateShortId(prefix: string): string {
  const stamp = Date.now().toString(36).slice(-5);
  const rand = Math.random().toString(36).slice(2, 5);
  return `${prefix}-${stamp}${rand}`.toUpperCase();
}

export function formatIndonesianTimestamp(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

export function isValidAppsScriptUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname === 'script.google.com' &&
      /^\/macros\/(?:u\/\d+\/)?s\/[a-zA-Z0-9_-]+\/exec\/?$/.test(parsed.pathname)
    );
  } catch {
    return false;
  }
}

export function loadSavedConnection(): SheetConnection | null {
  try {
    const raw = window.localStorage.getItem(CONN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SheetConnection;
    if (!parsed?.webAppUrl || !isValidAppsScriptUrl(parsed.webAppUrl)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveConnection(conn: SheetConnection): void {
  try {
    window.localStorage.setItem(CONN_STORAGE_KEY, JSON.stringify(conn));
  } catch {
    // ignore storage errors
  }
}

export function clearSavedConnection(): void {
  try {
    window.localStorage.removeItem(CONN_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function loadLocalKnowledge(): KnowledgeEntry[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_KNOWLEDGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as KnowledgeEntry[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalKnowledge(entries: KnowledgeEntry[]): void {
  try {
    window.localStorage.setItem(LOCAL_KNOWLEDGE_KEY, JSON.stringify(entries));
  } catch {
    // ignore storage errors
  }
}

export function loadLocalMessages(): ChatMessage[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_MESSAGES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ChatMessage[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalMessages(messages: ChatMessage[]): void {
  try {
    window.localStorage.setItem(LOCAL_MESSAGES_KEY, JSON.stringify(messages));
  } catch {
    // ignore storage errors
  }
}

export interface BridgeResponse {
  ok: boolean;
  title?: string;
  spreadsheetUrl?: string;
  knowledge?: KnowledgeEntry[];
  messages?: ChatMessage[];
  error?: string;
}

function parseBridgeText(rawText: string, status: number): BridgeResponse {
  if (!rawText.trim()) {
    throw new Error(
      `Google Apps Script mengembalikan respons kosong (HTTP ${status}). Pastikan URL berakhiran /exec dari Deployment Aplikasi Web dengan akses "Siapa saja (Anyone)".`
    );
  }
  try {
    return JSON.parse(rawText) as BridgeResponse;
  } catch {
    const looksLikeLogin =
      rawText.includes('ServiceLogin') ||
      rawText.includes('accounts.google.com') ||
      rawText.trim().startsWith('<!DOCTYPE') ||
      rawText.trim().startsWith('<html');
    throw new Error(
      looksLikeLogin
        ? 'Apps Script meminta login Google. Pastikan saat Deploy dipilih: "Yang memiliki akses: Siapa saja (Anyone)".'
        : `Respons bukan JSON valid (HTTP ${status}). Pastikan Code.gs terbaru sudah disimpan dan di-deploy sebagai versi baru.`
    );
  }
}

async function callBridgeDirect(
  connection: Pick<SheetConnection, 'webAppUrl' | 'secret'>,
  action: string,
  payload: Record<string, unknown>
): Promise<BridgeResponse> {
  const directRes = await fetch(connection.webAppUrl.trim(), {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      action,
      secret: connection.secret || '',
      ...payload,
    }),
    redirect: 'follow',
  });
  const rawText = await directRes.text();
  const data = parseBridgeText(rawText, directRes.status);
  if (!directRes.ok || !data.ok) {
    throw new Error(data.error || `Gagal menghubungi Google Sheets (HTTP ${directRes.status}).`);
  }
  return data;
}

async function callBridge(
  connection: Pick<SheetConnection, 'webAppUrl' | 'secret'>,
  action: string,
  payload: Record<string, unknown> = {}
): Promise<BridgeResponse> {
  // Try server proxy first; automatically fall back to direct browser request
  // if the proxy endpoint returns 404/405 or empty body (e.g., static preview host).
  try {
    const res = await fetch('/api/sheet-bridge', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        webAppUrl: connection.webAppUrl.trim(),
        secret: connection.secret || '',
        action,
        ...payload,
      }),
    });

    const rawText = await res.text();
    if (res.status === 404 || res.status === 405 || !rawText.trim()) {
      return await callBridgeDirect(connection, action, payload);
    }

    const data = parseBridgeText(rawText, res.status);
    if (!res.ok || !data.ok) {
      throw new Error(data.error || `Gagal menghubungi Google Sheets (HTTP ${res.status}).`);
    }
    return data;
  } catch (err) {
    if (err instanceof TypeError) {
      return callBridgeDirect(connection, action, payload);
    }
    throw err;
  }
}

export async function bridgeLoadAll(
  connection: Pick<SheetConnection, 'webAppUrl' | 'secret'>
): Promise<BridgeResponse> {
  return callBridge(connection, 'load');
}

export async function bridgeAddKnowledge(
  connection: Pick<SheetConnection, 'webAppUrl' | 'secret'>,
  items: NewKnowledgePayload[]
): Promise<BridgeResponse> {
  const now = formatIndonesianTimestamp();
  const enriched = items.map((it) => ({
    id: generateShortId('MEM'),
    createdAt: now,
    category: it.category || 'Umum',
    key: it.key.trim().slice(0, 180),
    content: it.content.trim().slice(0, 4000),
    keywords: it.keywords.trim().slice(0, 400),
    source: it.source || 'Percakapan',
    active: it.active !== false,
  }));
  return callBridge(connection, 'addKnowledge', { items: enriched });
}

export async function bridgeUpdateKnowledge(
  connection: Pick<SheetConnection, 'webAppUrl' | 'secret'>,
  entry: KnowledgeEntry
): Promise<BridgeResponse> {
  return callBridge(connection, 'updateKnowledge', { entry });
}

export async function bridgeDeleteKnowledge(
  connection: Pick<SheetConnection, 'webAppUrl' | 'secret'>,
  entry: KnowledgeEntry
): Promise<BridgeResponse> {
  return callBridge(connection, 'deleteKnowledge', {
    id: entry.id,
    rowIndex: entry.rowIndex,
  });
}

export async function bridgeAppendMessages(
  connection: Pick<SheetConnection, 'webAppUrl' | 'secret'>,
  messages: ChatMessage[]
): Promise<BridgeResponse> {
  return callBridge(connection, 'appendMessages', { messages });
}

export async function bridgeClearMessages(
  connection: Pick<SheetConnection, 'webAppUrl' | 'secret'>
): Promise<BridgeResponse> {
  return callBridge(connection, 'clearMessages');
}

export async function bridgeSyncAll(
  connection: Pick<SheetConnection, 'webAppUrl' | 'secret'>,
  knowledge: KnowledgeEntry[],
  messages: ChatMessage[]
): Promise<BridgeResponse> {
  return callBridge(connection, 'syncAll', { knowledge, messages });
}
