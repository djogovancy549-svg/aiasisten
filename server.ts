import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_NAME = 'gemini-helium';

const app = express();
app.use(express.json({ limit: '2mb' }));

interface KnowledgeItemInput {
  id?: string;
  category?: string;
  key?: string;
  content?: string;
  keywords?: string;
  active?: boolean;
}

interface ExtractedItem {
  action?: string;
  existingId?: string;
  category?: string;
  key?: string;
  content?: string;
  keywords?: string;
}

interface InputStep {
  type: 'user_input' | 'model_output';
  content: Array<{ type: 'text'; text: string }>;
}

function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY belum tersedia di konfigurasi server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function tokenize(text: unknown): string[] {
  return String(text || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

function rankKnowledge(
  knowledgeList: unknown,
  queryText: string,
  maxItems = 45
): KnowledgeItemInput[] {
  const rawList = Array.isArray(knowledgeList) ? (knowledgeList as KnowledgeItemInput[]) : [];
  const activeItems = rawList.filter(
    (item) => item && item.active !== false && String(item.content || '').trim().length > 0
  );
  if (activeItems.length <= maxItems) {
    return activeItems;
  }

  const queryTokens = new Set(tokenize(queryText));
  const scored = activeItems.map((item, idx) => {
    const haystack = `${item.category || ''} ${item.key || ''} ${item.content || ''} ${item.keywords || ''}`;
    const tokens = tokenize(haystack);
    let score = 0;
    for (const token of tokens) {
      if (queryTokens.has(token)) {
        score += 3;
      }
    }
    const normalizedQuery = String(queryText || '').toLowerCase();
    const normalizedKey = String(item.key || '').toLowerCase();
    if (normalizedKey && normalizedQuery.includes(normalizedKey)) {
      score += 8;
    }
    score += (idx / Math.max(activeItems.length, 1)) * 0.5;
    return { item, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, maxItems).map((s) => s.item);
}

function formatGeminiError(error: unknown): { status: number; message: string } {
  const raw =
    error instanceof Error
      ? error.message
      : 'Terjadi kesalahan saat menghubungi layanan AI.';
  if (raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID') || raw.includes('403')) {
    return {
      status: 403,
      message: 'Kunci API Gemini belum valid atau tidak memiliki izin. Periksa panel Settings > Secrets.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: 'Kuota permintaan AI sedang penuh (batas laju tercapai). Silakan coba lagi sebentar lagi.',
    };
  }
  return { status: 500, message: raw };
}

async function runWithRetry<T>(fn: () => Promise<T>, attempts = 2): Promise<T> {
  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err || '');
      const retryable = msg.includes('503') || msg.includes('500') || msg.includes('fetch failed');
      if (!retryable || i === attempts - 1) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 400 * (i + 1)));
    }
  }
  throw lastError;
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, model: MODEL_NAME });
});

function decodeBase64UrlJson(raw: unknown): Record<string, unknown> {
  const str = String(raw || '').trim();
  if (!str) return {};
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  const decoded = Buffer.from(padded, 'base64').toString('utf8');
  return JSON.parse(decoded) as Record<string, unknown>;
}

async function handleChatRequest(body: Record<string, unknown>, res: express.Response) {
  try {
    const message = String(body.message || '').trim();
    const history = Array.isArray(body.history) ? body.history.slice(-10) : [];
    const knowledge = Array.isArray(body.knowledge) ? body.knowledge : [];
    const autoLearn = body.autoLearn !== false;
    const userName = String(body.userName || 'Pengguna').trim();

    if (!message) {
      res.status(400).json({ error: 'Pesan tidak boleh kosong.' });
      return;
    }

    const ai = getGeminiClient();
    const relevantKnowledge = rankKnowledge(knowledge, message, 40);

    const knowledgeBlock =
      relevantKnowledge.length > 0
        ? relevantKnowledge
            .map(
              (k) =>
                `[${k.id}] (${k.category || 'Umum'}) Kunci: ${k.key}\nFakta: ${k.content}`
            )
            .join('\n\n')
        : '(Belum ada pengetahuan yang tersimpan.)';

    const existingSummary = relevantKnowledge
      .slice(0, 35)
      .map((k) => `- ID=${k.id} | Kunci="${k.key}"`)
      .join('\n');

    const systemInstruction = `Kamu adalah NalarSheet, asisten AI pembelajar berbahasa Indonesia yang ramah, ringkas, dan akurat.
Kamu juga ahli pemrograman Python, HTML, CSS, dan JavaScript.

TUGAS UTAMA:
1. Prioritaskan pengetahuan yang telah diajarkan pengguna dan tersimpan di Google Sheets (tercantum di bawah ini) jika relevan dengan pertanyaan.
2. Jika pengetahuan pengguna bertentangan dengan asumsi umum (misalnya fakta bisnis internal, preferensi pribadi, aturan kerja, atau nama proyek), selalu ikuti pengetahuan pengguna.
3. Jika pengguna belum pernah mengajarkan fakta yang ditanyakan (misalnya jam buka toko atau harga satuan internal), katakan terus terang bahwa fakta itu belum tercatat di memori dan tawarkan agar pengguna mengajarkannya langsung.
4. Jika pengguna baru saja mengajarkan fakta atau koreksi baru dalam pesan ini, akui dengan jelas bahwa kamu telah memahami dan mencatatnya.
5. Gunakan blok kode Markdown (\`\`\`python, \`\`\`html, dll.) bila memberikan contoh kode.
${
  autoLearn
    ? `
ATURAN EKSTRAKSI MEMORI (isi array "learnedItems"):
- Hanya isi jika PESAN TERAKHIR pengguna benar-benar memberikan informasi baru, fakta, definisi, preferensi pribadi, aturan, prosedur, jawaban atas pertanyaan, atau koreksi memori lama.
- JANGAN ekstrak sapaan biasa ("halo", "terima kasih", "ok"), atau pertanyaan murni tanpa fakta baru ("toko buka jam berapa", "harga satuan pekerjaan jalan").
- Jika suatu fakta adalah PEMBARUAN atau KOREKSI terhadap item lama, isi "action" = "update" dan "existingId" dengan ID yang tepat dari daftar.
- Jika fakta benar-benar baru, isi "action" = "create" dan "existingId" = "".
- Maksimal 3 item paling penting dan mandiri. Kategori pilih dari: "Fakta", "Preferensi", "Prosedur", "Istilah", "Pemrograman", "Bisnis", "FAQ", "Umum".`
    : ''
}

PENGGUNA: ${userName}

MEMORI PENGETAHUAN:
${knowledgeBlock}
${autoLearn && existingSummary ? `\nDAFTAR ID MEMORI LAMA:\n${existingSummary}` : ''}`;

    // Build alternating stateless multi-turn input steps (coalescing consecutive same-role turns)
    const inputSteps: InputStep[] = [];
    const pushTurn = (role: 'user_input' | 'model_output', text: string) => {
      const cleaned = text.trim();
      if (!cleaned) return;
      const prev = inputSteps[inputSteps.length - 1];
      if (prev && prev.type === role) {
        prev.content[0].text += `\n\n${cleaned}`;
      } else {
        inputSteps.push({ type: role, content: [{ type: 'text', text: cleaned }] });
      }
    };

    for (const turn of history) {
      const text = String(turn && turn.content ? turn.content : '').trim();
      if (!text) continue;
      if (turn.role === 'user') {
        pushTurn('user_input', text);
      } else if (turn.role === 'assistant') {
        pushTurn('model_output', text);
      }
    }
    pushTurn('user_input', message);

    const interaction = await runWithRetry(() =>
      ai.interactions.create({
        model: MODEL_NAME,
        input: inputSteps,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'minimal' },
        store: false,
        ...(autoLearn
          ? {
              response_format: {
                type: 'text' as const,
                mime_type: 'application/json' as const,
                schema: {
                  type: 'object',
                  properties: {
                    reply: { type: 'string' },
                    learnedItems: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          action: { type: 'string', enum: ['create', 'update'] },
                          existingId: { type: 'string' },
                          category: { type: 'string' },
                          key: { type: 'string' },
                          content: { type: 'string' },
                          keywords: { type: 'string' },
                        },
                        required: ['action', 'existingId', 'category', 'key', 'content', 'keywords'],
                      },
                    },
                  },
                  required: ['reply', 'learnedItems'],
                },
              },
            }
          : {}),
      })
    );

    let replyText = '';
    let learnedItems: Array<{
      action: 'create' | 'update';
      existingId: string;
      category: string;
      key: string;
      content: string;
      keywords: string;
    }> = [];
    let learnWarning: string | null = null;

    if (autoLearn) {
      const rawJson = (interaction.output_text || '').trim();
      try {
        const parsed = rawJson ? JSON.parse(rawJson) : null;
        if (parsed && typeof parsed.reply === 'string') {
          replyText = parsed.reply.trim();
        }
        if (parsed && Array.isArray(parsed.learnedItems)) {
          learnedItems = (parsed.learnedItems as ExtractedItem[])
            .filter(
              (it) =>
                it &&
                typeof it.key === 'string' &&
                it.key.trim().length > 0 &&
                typeof it.content === 'string' &&
                it.content.trim().length > 0
            )
            .slice(0, 3)
            .map((it) => ({
              action: it.action === 'update' && it.existingId ? 'update' : 'create',
              existingId: String(it.existingId || '').trim(),
              category: String(it.category || 'Umum').trim().slice(0, 40),
              key: String(it.key || '').trim().slice(0, 140),
              content: String(it.content || '').trim().slice(0, 2000),
              keywords: String(it.keywords || '').trim().slice(0, 300),
            }));
        }
      } catch {
        replyText = rawJson;
        learnWarning = 'Format ekstraksi otomatis tidak sesuai, jawaban tetap ditampilkan.';
      }
    } else {
      replyText = (interaction.output_text || '').trim();
    }

    if (!replyText) {
      replyText = 'Maaf, saya belum dapat menghasilkan jawaban untuk pesan tersebut.';
    }

    const queryAndReplyTokens = new Set([...tokenize(message), ...tokenize(replyText)]);
    const usedKnowledgeIds = relevantKnowledge
      .filter((k) => {
        const keyTokens = tokenize(k.key);
        const contentTokens = tokenize(k.keywords || '');
        const keyMatch = keyTokens.length > 0 && keyTokens.every((t) => queryAndReplyTokens.has(t));
        const overlap = [...keyTokens, ...contentTokens].filter((t) => queryAndReplyTokens.has(t)).length;
        return keyMatch || overlap >= 2;
      })
      .slice(0, 5)
      .map((k) => String(k.id));

    res.json({
      reply: replyText,
      usedKnowledgeIds,
      learnedItems,
      learnWarning,
    });
  } catch (error) {
    const formatted = formatGeminiError(error);
    res.status(formatted.status).json({ error: formatted.message });
  }
}

app.post('/api/chat', (req, res) => {
  void handleChatRequest((req.body || {}) as Record<string, unknown>, res);
});

app.get('/api/chat', (req, res) => {
  try {
    const body = decodeBase64UrlJson(req.query.data);
    void handleChatRequest(body, res);
  } catch {
    res.status(400).json({ error: 'Parameter permintaan tidak valid.' });
  }
});

async function handleExtractRequest(body: Record<string, unknown>, res: express.Response) {
  try {
    const rawText = String(body.rawText || '').trim();
    if (!rawText) {
      res.status(400).json({ error: 'Teks materi tidak boleh kosong.' });
      return;
    }

    const ai = getGeminiClient();
    const interaction = await runWithRetry(() =>
      ai.interactions.create({
        model: MODEL_NAME,
        input: `Ubah teks catatan/materi/FAQ berikut menjadi daftar entri pengetahuan terstruktur yang siap disimpan ke Google Sheets untuk dipelajari oleh AI.

ATURAN:
- Setiap entri harus jelas, ringkas, dan dapat berdiri sendiri.
- Maksimal 15 entri.
- Kategori pilih salah satu: "Fakta", "Preferensi", "Prosedur", "Istilah", "Pemrograman", "Bisnis", "FAQ", "Umum".
- "keywords" berisi 3-6 kata kunci pencarian yang dipisahkan koma.

TEKS SUMBER:
"""
${rawText.slice(0, 12000)}
"""`,
        system_instruction:
          'Kamu adalah penyusun basis pengetahuan AI yang rapi dalam bahasa Indonesia. Kembalikan JSON sesuai skema.',
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              items: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    category: { type: 'string' },
                    key: { type: 'string' },
                    content: { type: 'string' },
                    keywords: { type: 'string' },
                  },
                  required: ['category', 'key', 'content', 'keywords'],
                },
              },
            },
            required: ['items'],
          },
        },
      })
    );

    const rawJson = (interaction.output_text || '').trim();
    const parsed = rawJson ? JSON.parse(rawJson) : { items: [] };
    const items = Array.isArray(parsed.items)
      ? (parsed.items as ExtractedItem[])
          .filter((it) => it && Boolean(it.key) && Boolean(it.content))
          .slice(0, 15)
          .map((it) => ({
            category: String(it.category || 'Umum').trim().slice(0, 40),
            key: String(it.key || '').trim().slice(0, 140),
            content: String(it.content || '').trim().slice(0, 2000),
            keywords: String(it.keywords || '').trim().slice(0, 300),
          }))
      : [];

    res.json({ items });
  } catch (error) {
    const formatted = formatGeminiError(error);
    res.status(formatted.status).json({ error: formatted.message });
  }
}

app.post('/api/extract', (req, res) => {
  void handleExtractRequest((req.body || {}) as Record<string, unknown>, res);
});

app.get('/api/extract', (req, res) => {
  try {
    const body = decodeBase64UrlJson(req.query.data);
    void handleExtractRequest(body, res);
  } catch {
    res.status(400).json({ error: 'Parameter permintaan tidak valid.' });
  }
});

const ALLOWED_BRIDGE_ACTIONS = new Set([
  'ping',
  'load',
  'addKnowledge',
  'updateKnowledge',
  'deleteKnowledge',
  'appendMessages',
  'clearMessages',
  'syncAll',
]);

function isSafeAppsScriptUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname === 'script.google.com' &&
      /^\/macros\/(?:u\/\d+\/)?s\/[a-zA-Z0-9_-]+\/exec\/?$/.test(parsed.pathname)
    );
  } catch {
    return false;
  }
}

app.post('/api/sheet-bridge', async (req, res) => {
  try {
    const body = req.body || {};
    const webAppUrl = String(body.webAppUrl || '').trim();
    const action = String(body.action || 'load').trim();

    if (!isSafeAppsScriptUrl(webAppUrl)) {
      res.status(400).json({
        ok: false,
        error:
          'URL harus berupa alamat Aplikasi Web Google Apps Script yang valid (https://script.google.com/macros/s/.../exec).',
      });
      return;
    }

    if (!ALLOWED_BRIDGE_ACTIONS.has(action)) {
      res.status(400).json({ ok: false, error: `Aksi tidak valid: ${action}` });
      return;
    }

    const forwardPayload: Record<string, unknown> = {
      action,
      secret: String(body.secret || ''),
    };
    if (body.items !== undefined) forwardPayload.items = body.items;
    if (body.entry !== undefined) forwardPayload.entry = body.entry;
    if (body.id !== undefined) forwardPayload.id = body.id;
    if (body.rowIndex !== undefined) forwardPayload.rowIndex = body.rowIndex;
    if (body.messages !== undefined) forwardPayload.messages = body.messages;
    if (body.knowledge !== undefined) forwardPayload.knowledge = body.knowledge;

    const upstream = await fetch(webAppUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(forwardPayload),
      redirect: 'follow',
      signal: AbortSignal.timeout(20000),
    });

    const rawText = await upstream.text();
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      const looksLikeLogin =
        rawText.includes('ServiceLogin') ||
        rawText.includes('accounts.google.com') ||
        rawText.trim().startsWith('<!DOCTYPE') ||
        rawText.trim().startsWith('<html');
      res.status(502).json({
        ok: false,
        error: looksLikeLogin
          ? 'Apps Script meminta login Google. Pastikan saat Deploy dipilih: "Yang memiliki akses: Siapa saja (Anyone)".'
          : `Respons dari Google Apps Script bukan JSON valid (HTTP ${upstream.status}). Pastikan sudah menempel Code.gs terbaru dan melakukan Deploy versi baru.`,
      });
      return;
    }

    if (!upstream.ok || parsed.ok === false) {
      res.status(upstream.ok ? 400 : 502).json({
        ok: false,
        error: String(parsed.error || `Gagal mengakses Google Sheets (HTTP ${upstream.status}).`),
      });
      return;
    }

    res.json(parsed);
  } catch (error) {
    const msg =
      error instanceof Error
        ? error.name === 'TimeoutError'
          ? 'Koneksi ke Google Sheets melewati batas waktu (15 detik). Silakan coba lagi.'
          : error.message
        : 'Gagal menghubungi Google Apps Script.';
    res.status(500).json({ ok: false, error: msg });
  }
});

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
});

async function start() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NalarSheet server running on http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
