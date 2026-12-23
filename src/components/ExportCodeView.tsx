import { useMemo, useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import { KnowledgeEntry } from '../types';
import {
  generateCsvExport,
  generateHtmlJsCode,
  generateJsonExport,
  generatePythonCode,
  triggerDownload,
} from '../utils/codeGenerators';

interface ExportCodeViewProps {
  entries: KnowledgeEntry[];
}

type ExportTab = 'python' | 'web' | 'json' | 'csv';

const TABS: Array<{ id: ExportTab; label: string; filename: string; mime: string; note: string }> =
  [
    {
      id: 'python',
      label: 'Python (.py)',
      filename: 'ai_pembelajar.py',
      mime: 'text/x-python;charset=utf-8',
      note: 'Jalankan dengan `python ai_pembelajar.py`. Menggunakan kemiripan kosinus kata (tanpa library eksternal) dan menyimpan memori ke memori_ai.json.',
    },
    {
      id: 'web',
      label: 'HTML / CSS / JS',
      filename: 'ai_pembelajar.html',
      mime: 'text/html;charset=utf-8',
      note: 'Satu berkas mandiri berisi HTML, CSS, dan JavaScript. Buka langsung di browser untuk menjalankan chatbot pembelajar offline dengan localStorage.',
    },
    {
      id: 'json',
      label: 'JSON',
      filename: 'memori_nalarsheet.json',
      mime: 'application/json;charset=utf-8',
      note: 'Format data terstruktur untuk dipakai pada API, database lain, atau fine-tuning dan evaluasi model.',
    },
    {
      id: 'csv',
      label: 'CSV',
      filename: 'memori_nalarsheet.csv',
      mime: 'text/csv;charset=utf-8',
      note: 'Format tabel standar yang mudah diimpor ke Excel, pandas, atau spreadsheet lain.',
    },
  ];

export function ExportCodeView({ entries }: ExportCodeViewProps) {
  const [activeTab, setActiveTab] = useState<ExportTab>('python');
  const [copied, setCopied] = useState(false);

  const currentTab = TABS.find((t) => t.id === activeTab)!;

  const content = useMemo(() => {
    switch (activeTab) {
      case 'python':
        return generatePythonCode(entries);
      case 'web':
        return generateHtmlJsCode(entries);
      case 'json':
        return generateJsonExport(entries);
      case 'csv':
        return generateCsvExport(entries);
    }
  }, [activeTab, entries]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 p-6 lg:p-8">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-ink">
          Ekspor Kode &amp; Data Memori
        </h1>
        <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary tabular-nums">
          Kode di bawah ini otomatis menyertakan{' '}
          {entries.filter((e) => e.active).length} memori aktif dari Google Sheets Anda agar dapat
          langsung dijalankan di Python atau browser.
        </p>
      </div>

      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-1 overflow-x-auto rounded-lg bg-surface-subtle p-1">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setActiveTab(tab.id);
                setCopied(false);
              }}
              className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                activeTab === tab.id
                  ? 'bg-surface text-ink shadow-sm'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-line-strong bg-surface px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-surface-subtle"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-accent" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Disalin' : 'Salin Kode'}
          </button>
          <button
            type="button"
            onClick={() => triggerDownload(currentTab.filename, content, currentTab.mime)}
            className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-accent px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-accent-hover"
          >
            <Download className="h-3.5 w-3.5" />
            Unduh {currentTab.filename}
          </button>
        </div>
      </div>

      <p className="text-xs leading-relaxed text-ink-muted">{currentTab.note}</p>

      <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5 text-xs text-slate-400">
          <span className="font-mono">{currentTab.filename}</span>
          <span className="font-mono tabular-nums">{content.split('\n').length} baris</span>
        </div>
        <pre className="max-h-[540px] overflow-auto p-4 font-mono text-[13px] leading-relaxed text-slate-100">
          <code>{content}</code>
        </pre>
      </div>
    </div>
  );
}
