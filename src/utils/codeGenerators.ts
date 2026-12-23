import { KnowledgeEntry } from '../types';

export function generatePythonCode(entries: KnowledgeEntry[]): string {
  const active = entries.filter((e) => e.active);
  const seedPayload = active.map((e) => ({
    id: e.id,
    kategori: e.category,
    kunci: e.key,
    isi: e.content,
    kata_kunci: e.keywords,
  }));

  const jsonData = JSON.stringify(seedPayload, null, 2);

  return `"""
AI Pembelajar Mandiri (Berbasis Kemiripan Kata + Memori JSON)
Dihasilkan dari basis pengetahuan Google Sheets Anda di NalarSheet.

Cara menjalankan:
    python ai_pembelajar.py
Perintah dalam percakapan:
    belajar: pertanyaan | jawaban   -> Ajarkan fakta baru secara langsung
    memori                          -> Tampilkan semua memori tersimpan
    keluar                          -> Simpan & tutup program
"""

import json
import math
import os
import re
from collections import Counter
from datetime import datetime

MEMORY_FILE = "memori_ai.json"

SEED_MEMORY = json.loads(r'''${jsonData}''')


def tokenize(text: str) -> list[str]:
    return [w for w in re.findall(r"[a-zA-Z0-9]+", text.lower()) if len(w) >= 2]


def cosine_similarity(a: list[str], b: list[str]) -> float:
    if not a or not b:
        return 0.0
    ca, cb = Counter(a), Counter(b)
    common = set(ca) & set(cb)
    dot = sum(ca[k] * cb[k] for k in common)
    mag_a = math.sqrt(sum(v * v for v in ca.values()))
    mag_b = math.sqrt(sum(v * v for v in cb.values()))
    return dot / (mag_a * mag_b) if mag_a and mag_b else 0.0


class SelfLearningAI:
    def __init__(self, path: str = MEMORY_FILE):
        self.path = path
        self.memory = self._load()

    def _load(self) -> list[dict]:
        if os.path.exists(self.path):
            with open(self.path, "r", encoding="utf-8") as f:
                return json.load(f)
        return list(SEED_MEMORY)

    def _save(self) -> None:
        with open(self.path, "w", encoding="utf-8") as f:
            json.dump(self.memory, f, ensure_ascii=False, indent=2)

    def learn(self, key: str, content: str, category: str = "Umum") -> dict:
        entry = {
            "id": f"MEM-{int(datetime.now().timestamp())}",
            "kategori": category,
            "kunci": key.strip(),
            "isi": content.strip(),
            "kata_kunci": ", ".join(tokenize(key)[:6]),
        }
        self.memory.append(entry)
        self._save()
        return entry

    def answer(self, question: str) -> str:
        q_tokens = tokenize(question)
        best_score = 0.0
        best_item = None

        for item in self.memory:
            doc = f"{item.get('kunci', '')} {item.get('isi', '')} {item.get('kata_kunci', '')}"
            score = cosine_similarity(q_tokens, tokenize(doc))
            if score > best_score:
                best_score = score
                best_item = item

        if best_item and best_score >= 0.22:
            return f"[{best_item['kategori']}] {best_item['isi']}"
        return (
            "Saya belum mengetahui jawabannya. "
            "Ajarkan saya dengan format: belajar: pertanyaan | jawaban"
        )


def main():
    ai = SelfLearningAI()
    print(f"AI Pembelajar aktif dengan {len(ai.memory)} memori tersimpan.")
    while True:
        user_input = input("\\nAnda > ").strip()
        if not user_input:
            continue
        if user_input.lower() == "keluar":
            ai._save()
            print("Sampai jumpa! Memori sudah disimpan.")
            break
        if user_input.lower() == "memori":
            for m in ai.memory:
                print(f"- ({m['kategori']}) {m['kunci']}: {m['isi']}")
            continue
        if user_input.lower().startswith("belajar:"):
            raw = user_input[8:].strip()
            if "|" not in raw:
                print("AI > Gunakan format: belajar: pertanyaan | jawaban")
                continue
            k, v = raw.split("|", 1)
            entry = ai.learn(k, v)
            print(f"AI > Tersimpan! Saya akan mengingat '{entry['kunci']}'.")
            continue
        print(f"AI > {ai.answer(user_input)}")


if __name__ == "__main__":
    main()
`;
}

export function generateHtmlJsCode(entries: KnowledgeEntry[]): string {
  const active = entries.filter((e) => e.active);
  const seedPayload = active.map((e) => ({
    kategori: e.category,
    kunci: e.key,
    isi: e.content,
    kata_kunci: e.keywords,
  }));

  const safeJson = JSON.stringify(seedPayload).replace(/<\//g, '<\\/');

  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>AI Pembelajar Mandiri (HTML + CSS + JS)</title>
  <style>
    body { font-family: system-ui, sans-serif; background: #f7f8fa; color: #0f172a; margin: 0; padding: 24px; }
    .app { max-width: 720px; margin: 0 auto; background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden; }
    header { padding: 16px 20px; border-bottom: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: center; }
    header h1 { font-size: 16px; margin: 0; }
    #log { height: 420px; overflow-y: auto; padding: 20px; display: flex; flex-direction: column; gap: 12px; }
    .msg { max-width: 82%; padding: 10px 14px; border-radius: 10px; line-height: 1.5; font-size: 14px; }
    .user { align-self: flex-end; background: #0d6e52; color: #fff; }
    .ai { align-self: flex-start; background: #f1f4f6; color: #0f172a; }
    form { display: flex; gap: 8px; padding: 16px; border-top: 1px solid #e2e8f0; }
    input { flex: 1; padding: 10px 12px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 14px; }
    button { background: #0d6e52; color: #fff; border: 0; border-radius: 8px; padding: 10px 18px; font-weight: 600; cursor: pointer; }
  </style>
</head>
<body>
  <div class="app">
    <header>
      <h1>AI Pembelajar Mandiri</h1>
      <span id="count" style="font-size:12px;color:#64748b;"></span>
    </header>
    <div id="log"></div>
    <form id="chatForm">
      <input id="input" placeholder="Tanya sesuatu atau ketik: belajar: topik | fakta" autocomplete="off" />
      <button type="submit">Kirim</button>
    </form>
  </div>
  <script>
    const STORAGE_KEY = "ai_pembelajar_memori";
    const SEED = ${safeJson};
    let memory = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null") || SEED;

    const log = document.getElementById("log");
    const count = document.getElementById("count");
    const form = document.getElementById("chatForm");
    const input = document.getElementById("input");

    const tokenize = (s) => (s.toLowerCase().match(/[a-z0-9]+/g) || []).filter((w) => w.length >= 2);
    const updateCount = () => { count.textContent = memory.length + " memori"; };

    function addMsg(role, text) {
      const div = document.createElement("div");
      div.className = "msg " + role;
      div.textContent = text;
      log.appendChild(div);
      log.scrollTop = log.scrollHeight;
    }

    function scoreItem(queryTokens, item) {
      const doc = tokenize(item.kunci + " " + item.isi + " " + (item.kata_kunci || ""));
      if (!queryTokens.length || !doc.length) return 0;
      const setA = new Set(queryTokens);
      const hits = doc.filter((w) => setA.has(w)).length;
      return hits / Math.sqrt(queryTokens.length * doc.length);
    }

    function respond(text) {
      if (text.toLowerCase().startsWith("belajar:")) {
        const parts = text.slice(8).split("|");
        if (parts.length < 2) return "Gunakan format: belajar: topik | fakta";
        const entry = { kategori: "Umum", kunci: parts[0].trim(), isi: parts.slice(1).join("|").trim(), kata_kunci: "" };
        memory.push(entry);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(memory));
        updateCount();
        return "Tersimpan! Saya akan mengingat: " + entry.kunci;
      }
      const qTokens = tokenize(text);
      let best = null, bestScore = 0;
      for (const item of memory) {
        const s = scoreItem(qTokens, item);
        if (s > bestScore) { bestScore = s; best = item; }
      }
      if (best && bestScore >= 0.2) return "[" + best.kategori + "] " + best.isi;
      return "Saya belum tahu jawabannya. Ajarkan dengan: belajar: topik | fakta";
    }

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      input.value = "";
      addMsg("user", text);
      addMsg("ai", respond(text));
    });

    updateCount();
    addMsg("ai", "Halo! Tanyakan apa saja dari memori yang tersimpan, atau ketik: belajar: topik | fakta");
  </script>
</body>
</html>`;
}

export function generateJsonExport(entries: KnowledgeEntry[]): string {
  return JSON.stringify(
    entries.map((e) => ({
      id: e.id,
      tanggal: e.createdAt,
      kategori: e.category,
      kunci: e.key,
      isi: e.content,
      kata_kunci: e.keywords,
      sumber: e.source,
      aktif: e.active,
    })),
    null,
    2
  );
}

function escapeCsvCell(value: string): string {
  const safe = String(value ?? '').replace(/"/g, '""');
  return `"${safe}"`;
}

export function generateCsvExport(entries: KnowledgeEntry[]): string {
  const header = ['ID', 'Tanggal', 'Kategori', 'Pertanyaan / Kunci', 'Pengetahuan / Fakta', 'Kata Kunci', 'Sumber', 'Aktif']
    .map(escapeCsvCell)
    .join(',');
  const rows = entries.map((e) =>
    [
      e.id,
      e.createdAt,
      e.category,
      e.key,
      e.content,
      e.keywords,
      e.source,
      e.active ? 'YA' : 'TIDAK',
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  return [header, ...rows].join('\n');
}

export function triggerDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
