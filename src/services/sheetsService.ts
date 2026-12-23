import {
  ChatMessage,
  KnowledgeEntry,
  NewKnowledgePayload,
  SpreadsheetMeta,
} from '../types';

export const KNOWLEDGE_TAB = 'Pengetahuan';
export const CHAT_TAB = 'Percakapan';

const KNOWLEDGE_HEADERS = [
  'ID',
  'Tanggal',
  'Kategori',
  'Pertanyaan / Kunci',
  'Pengetahuan / Fakta',
  'Kata Kunci',
  'Sumber',
  'Aktif',
];

const CHAT_HEADERS = ['ID', 'Tanggal', 'Peran', 'Pesan', 'Memori Dipelajari'];

const SHEETS_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

export class SheetsApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'SheetsApiError';
    this.status = status;
  }
}

export function extractSpreadsheetId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (urlMatch && urlMatch[1]) {
    return urlMatch[1];
  }
  if (/^[a-zA-Z0-9-_]{20,}$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}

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

async function sheetsFetch<T>(url: string, token: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    ...(init.body ? { 'Content-Type': 'application/json' } : {}),
  };

  const res = await fetch(url, { ...init, headers });
  if (!res.ok) {
    let message = `Permintaan Google Sheets gagal (${res.status}).`;
    try {
      const errBody = await res.json();
      if (errBody?.error?.message) {
        message = String(errBody.error.message);
      }
    } catch {
      // ignore json parse error
    }
    if (res.status === 401) {
      throw new SheetsApiError(
        'Sesi Google Sheets telah berakhir. Silakan masuk kembali dengan Google.',
        401
      );
    }
    if (res.status === 403) {
      throw new SheetsApiError(
        'Akun ini tidak memiliki izin untuk mengakses spreadsheet tersebut.',
        403
      );
    }
    if (res.status === 404) {
      throw new SheetsApiError('Spreadsheet tidak ditemukan. Periksa kembali tautan atau ID.', 404);
    }
    throw new SheetsApiError(message, res.status);
  }
  return res.json() as Promise<T>;
}

interface RawSpreadsheetResponse {
  spreadsheetId: string;
  spreadsheetUrl?: string;
  properties?: { title?: string };
  sheets?: Array<{
    properties?: {
      sheetId?: number;
      title?: string;
    };
  }>;
}

function parseMeta(raw: RawSpreadsheetResponse): SpreadsheetMeta {
  const sheets = raw.sheets ?? [];
  const knowledgeSheet = sheets.find((s) => s.properties?.title === KNOWLEDGE_TAB);
  const chatSheet = sheets.find((s) => s.properties?.title === CHAT_TAB);

  return {
    spreadsheetId: raw.spreadsheetId,
    title: raw.properties?.title ?? 'Spreadsheet Tanpa Judul',
    spreadsheetUrl:
      raw.spreadsheetUrl ?? `https://docs.google.com/spreadsheets/d/${raw.spreadsheetId}/edit`,
    tabNames: sheets.map((s) => s.properties?.title ?? '').filter(Boolean),
    knowledgeSheetId:
      typeof knowledgeSheet?.properties?.sheetId === 'number'
        ? knowledgeSheet.properties.sheetId
        : null,
    chatSheetId:
      typeof chatSheet?.properties?.sheetId === 'number' ? chatSheet.properties.sheetId : null,
    hasKnowledgeTab: Boolean(knowledgeSheet),
    hasChatTab: Boolean(chatSheet),
  };
}

export async function inspectSpreadsheet(
  token: string,
  spreadsheetId: string
): Promise<SpreadsheetMeta> {
  const raw = await sheetsFetch<RawSpreadsheetResponse>(
    `${SHEETS_BASE}/${encodeURIComponent(
      spreadsheetId
    )}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties(sheetId,title)`,
    token
  );
  return parseMeta(raw);
}

export async function createKnowledgeSpreadsheet(
  token: string,
  title: string
): Promise<SpreadsheetMeta> {
  const safeTitle = title.trim() || 'Memori AI — NalarSheet';
  const created = await sheetsFetch<RawSpreadsheetResponse>(SHEETS_BASE, token, {
    method: 'POST',
    body: JSON.stringify({
      properties: { title: safeTitle },
      sheets: [
        {
          properties: {
            title: KNOWLEDGE_TAB,
            index: 0,
            gridProperties: { frozenRowCount: 1, columnCount: 8, rowCount: 200 },
          },
        },
        {
          properties: {
            title: CHAT_TAB,
            index: 1,
            gridProperties: { frozenRowCount: 1, columnCount: 5, rowCount: 400 },
          },
        },
      ],
    }),
  });

  const meta = parseMeta(created);

  await sheetsFetch(
    `${SHEETS_BASE}/${encodeURIComponent(meta.spreadsheetId)}/values:batchUpdate`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: [
          { range: `'${KNOWLEDGE_TAB}'!A1:H1`, values: [KNOWLEDGE_HEADERS] },
          { range: `'${CHAT_TAB}'!A1:E1`, values: [CHAT_HEADERS] },
        ],
      }),
    }
  );

  // Format header rows cleanly (subtle emerald tint + bold white text)
  const formatRequests: unknown[] = [];
  for (const sheetId of [meta.knowledgeSheetId, meta.chatSheetId]) {
    if (typeof sheetId !== 'number') continue;
    formatRequests.push({
      repeatCell: {
        range: { sheetId, startRowIndex: 0, endRowIndex: 1 },
        cell: {
          userEnteredFormat: {
            backgroundColor: { red: 0.051, green: 0.431, blue: 0.322 },
            textFormat: {
              foregroundColor: { red: 1, green: 1, blue: 1 },
              bold: true,
            },
          },
        },
        fields: 'userEnteredFormat(backgroundColor,textFormat)',
      },
    });
  }

  if (formatRequests.length > 0) {
    await sheetsFetch(
      `${SHEETS_BASE}/${encodeURIComponent(meta.spreadsheetId)}:batchUpdate`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({ requests: formatRequests }),
      }
    );
  }

  return meta;
}

export async function initializeMissingTabs(
  token: string,
  meta: SpreadsheetMeta
): Promise<SpreadsheetMeta> {
  const requests: unknown[] = [];
  if (!meta.hasKnowledgeTab) {
    requests.push({
      addSheet: {
        properties: {
          title: KNOWLEDGE_TAB,
          gridProperties: { frozenRowCount: 1, columnCount: 8, rowCount: 200 },
        },
      },
    });
  }
  if (!meta.hasChatTab) {
    requests.push({
      addSheet: {
        properties: {
          title: CHAT_TAB,
          gridProperties: { frozenRowCount: 1, columnCount: 5, rowCount: 400 },
        },
      },
    });
  }

  if (requests.length > 0) {
    await sheetsFetch(
      `${SHEETS_BASE}/${encodeURIComponent(meta.spreadsheetId)}:batchUpdate`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({ requests }),
      }
    );
  }

  const headerUpdates: Array<{ range: string; values: string[][] }> = [];
  if (!meta.hasKnowledgeTab) {
    headerUpdates.push({ range: `'${KNOWLEDGE_TAB}'!A1:H1`, values: [KNOWLEDGE_HEADERS] });
  }
  if (!meta.hasChatTab) {
    headerUpdates.push({ range: `'${CHAT_TAB}'!A1:E1`, values: [CHAT_HEADERS] });
  }

  if (headerUpdates.length > 0) {
    await sheetsFetch(
      `${SHEETS_BASE}/${encodeURIComponent(meta.spreadsheetId)}/values:batchUpdate`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({ valueInputOption: 'RAW', data: headerUpdates }),
      }
    );
  }

  return inspectSpreadsheet(token, meta.spreadsheetId);
}

interface ValuesResponse {
  values?: string[][];
}

export async function loadKnowledgeEntries(
  token: string,
  spreadsheetId: string
): Promise<KnowledgeEntry[]> {
  const range = encodeURIComponent(`'${KNOWLEDGE_TAB}'!A2:H1000`);
  const data = await sheetsFetch<ValuesResponse>(
    `${SHEETS_BASE}/${encodeURIComponent(spreadsheetId)}/values/${range}`,
    token
  );
  const rows = data.values ?? [];
  const entries: KnowledgeEntry[] = [];

  rows.forEach((row, index) => {
    const id = (row[0] ?? '').trim();
    const key = (row[3] ?? '').trim();
    const content = (row[4] ?? '').trim();
    if (!id && !key && !content) return;
    const activeRaw = (row[7] ?? 'YA').trim().toUpperCase();
    entries.push({
      id: id || `MEM-${index + 2}`,
      rowIndex: index + 2,
      createdAt: (row[1] ?? '').trim(),
      category: (row[2] ?? 'Umum').trim() || 'Umum',
      key: key || 'Catatan tanpa judul',
      content,
      keywords: (row[5] ?? '').trim(),
      source: (row[6] ?? 'Manual').trim() || 'Manual',
      active: activeRaw !== 'TIDAK' && activeRaw !== 'FALSE' && activeRaw !== 'NO',
    });
  });

  return entries;
}

export async function appendKnowledgeEntries(
  token: string,
  spreadsheetId: string,
  items: NewKnowledgePayload[]
): Promise<KnowledgeEntry[]> {
  if (items.length === 0) return [];
  const timestamp = formatIndonesianTimestamp();
  const rows = items.map((item) => {
    const id = generateShortId('MEM');
    return [
      id,
      timestamp,
      item.category || 'Umum',
      item.key.trim().slice(0, 180),
      item.content.trim().slice(0, 4000),
      item.keywords.trim().slice(0, 400),
      item.source || 'Percakapan',
      item.active === false ? 'TIDAK' : 'YA',
    ];
  });

  const range = encodeURIComponent(`'${KNOWLEDGE_TAB}'!A:H`);
  await sheetsFetch(
    `${SHEETS_BASE}/${encodeURIComponent(
      spreadsheetId
    )}/values/${range}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({ values: rows }),
    }
  );

  // Reload to get authoritative rowIndex values for future edit/delete operations.
  return loadKnowledgeEntries(token, spreadsheetId);
}

export async function updateKnowledgeEntry(
  token: string,
  spreadsheetId: string,
  entry: KnowledgeEntry
): Promise<void> {
  const range = encodeURIComponent(`'${KNOWLEDGE_TAB}'!A${entry.rowIndex}:H${entry.rowIndex}`);
  await sheetsFetch(
    `${SHEETS_BASE}/${encodeURIComponent(
      spreadsheetId
    )}/values/${range}?valueInputOption=USER_ENTERED`,
    token,
    {
      method: 'PUT',
      body: JSON.stringify({
        values: [
          [
            entry.id,
            entry.createdAt || formatIndonesianTimestamp(),
            entry.category || 'Umum',
            entry.key.trim(),
            entry.content.trim(),
            entry.keywords.trim(),
            entry.source || 'Manual',
            entry.active ? 'YA' : 'TIDAK',
          ],
        ],
      }),
    }
  );
}

export async function deleteKnowledgeEntry(
  token: string,
  spreadsheetId: string,
  knowledgeSheetId: number,
  rowIndex: number
): Promise<KnowledgeEntry[]> {
  await sheetsFetch(
    `${SHEETS_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          {
            deleteDimension: {
              range: {
                sheetId: knowledgeSheetId,
                dimension: 'ROWS',
                startIndex: rowIndex - 1,
                endIndex: rowIndex,
              },
            },
          },
        ],
      }),
    }
  );

  return loadKnowledgeEntries(token, spreadsheetId);
}

export async function loadChatMessages(
  token: string,
  spreadsheetId: string
): Promise<ChatMessage[]> {
  const range = encodeURIComponent(`'${CHAT_TAB}'!A2:E1000`);
  const data = await sheetsFetch<ValuesResponse>(
    `${SHEETS_BASE}/${encodeURIComponent(spreadsheetId)}/values/${range}`,
    token
  );
  const rows = data.values ?? [];
  const messages: ChatMessage[] = [];

  rows.forEach((row, index) => {
    const content = (row[3] ?? '').trim();
    if (!content) return;
    const roleRaw = (row[2] ?? '').trim().toLowerCase();
    const role: 'user' | 'assistant' =
      roleRaw === 'assistant' || roleRaw === 'ai' ? 'assistant' : 'user';
    messages.push({
      id: (row[0] ?? '').trim() || `MSG-${index + 2}`,
      createdAt: (row[1] ?? '').trim(),
      role,
      content,
      learnedSummary: (row[4] ?? '').trim() || undefined,
    });
  });

  return messages;
}

export async function appendChatMessages(
  token: string,
  spreadsheetId: string,
  messages: ChatMessage[]
): Promise<void> {
  if (messages.length === 0) return;
  const rows = messages.map((m) => [
    m.id,
    m.createdAt || formatIndonesianTimestamp(),
    m.role === 'user' ? 'User' : 'AI',
    m.content,
    m.learnedSummary ?? '',
  ]);

  const range = encodeURIComponent(`'${CHAT_TAB}'!A:E`);
  await sheetsFetch(
    `${SHEETS_BASE}/${encodeURIComponent(
      spreadsheetId
    )}/values/${range}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({ values: rows }),
    }
  );
}

export async function clearChatHistory(token: string, spreadsheetId: string): Promise<void> {
  const range = encodeURIComponent(`'${CHAT_TAB}'!A2:E2000`);
  await sheetsFetch(
    `${SHEETS_BASE}/${encodeURIComponent(spreadsheetId)}/values/${range}:clear`,
    token,
    { method: 'POST', body: JSON.stringify({}) }
  );
}

const STORAGE_PREFIX = 'nalarsheet_linked_';

export function getSavedSpreadsheetId(email?: string | null): string | null {
  if (!email) return null;
  try {
    return window.localStorage.getItem(`${STORAGE_PREFIX}${email.toLowerCase()}`);
  } catch {
    return null;
  }
}

export function saveSpreadsheetId(email: string, spreadsheetId: string): void {
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${email.toLowerCase()}`, spreadsheetId);
  } catch {
    // ignore storage errors
  }
}

export function removeSavedSpreadsheetId(email?: string | null): void {
  if (!email) return;
  try {
    window.localStorage.removeItem(`${STORAGE_PREFIX}${email.toLowerCase()}`);
  } catch {
    // ignore storage errors
  }
}
