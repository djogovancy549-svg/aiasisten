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

app.post('/api/chat', async (req, res) => {
  try {
    const body = req.body || {};
    const message = String(body.message || '').trim();
    const history = Array.isArray(body.history) ? body.history.slice(-12) : [];
    const knowledge = Array.isArray(body.knowledge) ? body.knowledge : [];
    const autoLearn = body.autoLearn !== false;
    const userName = String(body.userName || 'Pengguna').trim();

    if (!message) {
      res.status(400).json({ error: 'Pesan tidak boleh kosong.' });
      return;
    }

    const ai = getGeminiClient();
    const relevantKnowledge = rankKnowledge(knowledge, message, 45);

    const knowledgeBlock =
      relevantKnowledge.length > 0
        ? relevantKnowledge
            .map(
              (k) =>
                `[${k.id}] (${k.category || 'Umum'}) Kunci: ${k.key}\nFakta: ${k.content}`
            )
            .join('\n\n')
        : '(Belum ada pengetahuan yang tersimpan di Google Sheets pengguna.)';

    const systemInstruction = `Kamu adalah NalarSheet, asisten AI pembelajar berbahasa Indonesia yang ramah, ringkas, dan akurat.
Kamu juga ahli pemrograman Python, HTML, CSS, dan JavaScript.

TUGAS UTAMA:
1. Prioritaskan pengetahuan yang telah diajarkan pengguna dan tersimpan di Google Sheets mereka (tercantum di bawah ini) jika relevan dengan pertanyaan.
2. Jika pengetahuan pengguna bertentangan dengan asumsi umum (misalnya fakta bisnis internal, preferensi pribadi, istilah khusus, aturan kerja, atau nama proyek), selalu ikuti pengetahuan pengguna.
3. Jika pengguna baru saja mengajarkan fakta atau koreksi baru dalam pesan ini, akui dengan jelas bahwa kamu telah memahami dan mencatat informasi tersebut (jangan berpura-pura memiliki memori tersembunyi selain yang tertulis).
4. Berikan jawaban terstruktur dan mudah dibaca. Gunakan blok kode Markdown (\`\`\`python, \`\`\`html, dll.) bila memberikan contoh kode.
5. Jangan pernah mengarang ID memori. Saat mengacu ke memori yang ada, cukup sebutkan intinya secara alami.

PENGGUNA SAAT INI: ${userName}

MEMORI PENGETAHUAN DARI GOOGLE SHEETS:
${knowledgeBlock}`;

    // Build stateless multi-turn input steps
    const inputSteps: InputStep[] = [];
    for (const turn of history) {
      const text = String(turn && turn.content ? turn.content : '').trim();
      if (!text) continue;
      if (turn.role === 'user') {
        inputSteps.push({ type: 'user_input', content: [{ type: 'text', text }] });
      } else if (turn.role === 'assistant') {
        inputSteps.push({ type: 'model_output', content: [{ type: 'text', text }] });
      }
    }
    inputSteps.push({ type: 'user_input', content: [{ type: 'text', text: message }] });

    const replyInteraction = await runWithRetry(() =>
      ai.interactions.create({
        model: MODEL_NAME,
        input: inputSteps,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        store: false,
      })
    );

    const replyText =
      (replyInteraction.output_text && replyInteraction.output_text.trim()) ||
      'Maaf, saya belum dapat menghasilkan jawaban untuk pesan tersebut.';

    // Determine which stored knowledge items were likely referenced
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
      try {
        const existingSummary = relevantKnowledge
          .slice(0, 40)
          .map((k) => `- ID=${k.id} | Kunci="${k.key}" | Fakta="${String(k.content).slice(0, 140)}"`)
          .join('\n');

        const extractionPrompt = `Analisis PESAN PENGGUNA berikut dan ekstrak pengetahuan baru yang layak disimpan ke basis memori jangka panjang AI (Google Sheets).

ATURAN EKSTRAKSI:
- Hanya ekstrak jika pengguna benar-benar memberikan informasi baru, fakta, definisi, preferensi pribadi, aturan, prosedur, jawaban atas pertanyaan, contoh kode/konvensi khusus, atau koreksi atas memori lama.
- JANGAN ekstrak sapaan biasa ("halo", "terima kasih", "ok"), atau pertanyaan murni tanpa fakta baru ("apa itu python?").
- Jika suatu fakta adalah PEMBARUAN atau KOREKSI terhadap item yang sudah ada di daftar memori lama, isi "action" = "update" dan "existingId" dengan ID yang tepat.
- Jika fakta benar-benar baru, isi "action" = "create" dan "existingId" = "".
- Maksimal 3 item paling penting dan ringkas. Tulis dalam bahasa Indonesia yang jelas dan mandiri (tanpa kata "tadi" atau "ini" yang ambigu).
- Kategori pilih salah satu: "Fakta", "Preferensi", "Prosedur", "Istilah", "Pemrograman", "Bisnis", "FAQ", "Umum".

MEMORI LAMA YANG RELEVAN:
${existingSummary || '(kosong)'}

KONTEKS PESAN AI SEBELUMNYA (jika ada):
${history.length > 0 ? String(history[history.length - 1].content || '').slice(0, 300) : '(tidak ada)'}

PESAN PENGGUNA:
"""
${message}
"""`;

        const extractInteraction = await runWithRetry(() =>
          ai.interactions.create({
            model: MODEL_NAME,
            input: extractionPrompt,
            system_instruction:
              'Kamu adalah mesin ekstraksi pengetahuan yang teliti. Kembalikan JSON sesuai skema. Jika tidak ada pengetahuan baru yang layak disimpan, kembalikan array items kosong [].',
            generation_config: { thinking_level: 'minimal' },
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
                required: ['items'],
              },
            },
          })
        );

        const rawJson = (extractInteraction.output_text || '').trim();
        if (rawJson) {
          const parsed = JSON.parse(rawJson);
          if (parsed && Array.isArray(parsed.items)) {
            learnedItems = (parsed.items as ExtractedItem[])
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
        }
      } catch (extractErr) {
        learnWarning = extractErr instanceof Error ? extractErr.message : 'Ekstraksi memori gagal.';
      }
    }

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
});

app.post('/api/extract', async (req, res) => {
  try {
    const body = req.body || {};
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
      parsed.pathname.startsWith('/macros/s/') &&
      parsed.pathname.endsWith('/exec')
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
      signal: AbortSignal.timeout(15000),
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
          : 'Respons dari Google Apps Script bukan JSON valid. Pastikan Anda sudah menempel kode Code.gs terbaru lalu melakukan Deploy versi baru.',
      });
      return;
    }

    if (!upstream.ok || parsed.ok === false) {
      res.status(upstream.ok ? 400 : upstream.status).json({
        ok: false,
        error: String(parsed.error || `Gagal mengakses Google Sheets (${upstream.status}).`),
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
