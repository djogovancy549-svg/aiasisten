import { useState, ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';

interface RichMessageProps {
  content: string;
}

function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="my-3 overflow-hidden rounded-lg border border-slate-800 bg-slate-900 text-slate-100">
      <div className="flex items-center justify-between border-b border-slate-800 px-3.5 py-2 text-xs text-slate-400">
        <span className="font-mono">{language || 'kode'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 rounded px-2 py-1 text-xs font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white whitespace-nowrap shrink-0"
        >
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? 'Disalin' : 'Salin'}
        </button>
      </div>
      <pre className="overflow-x-auto p-3.5 text-[13px] leading-relaxed font-mono">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function renderInline(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={`b-${idx++}`} className="font-semibold text-ink">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={`c-${idx++}`}
          className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[0.88em] text-slate-800"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

export function RichMessage({ content }: RichMessageProps) {
  const segments: Array<{ type: 'text' | 'code'; content: string; language?: string }> = [];
  const codeRegex = /```([a-zA-Z0-9_+-]*)\n?([\s\S]*?)```/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = codeRegex.exec(content)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: 'text', content: content.slice(lastIndex, match.index) });
    }
    segments.push({
      type: 'code',
      language: match[1] || '',
      content: match[2].replace(/\n$/, ''),
    });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < content.length) {
    segments.push({ type: 'text', content: content.slice(lastIndex) });
  }

  return (
    <div className="space-y-2.5 text-[14.5px] leading-[1.65] text-ink">
      {segments.map((seg, i) => {
        if (seg.type === 'code') {
          return <CodeBlock key={`code-${i}`} language={seg.language || ''} code={seg.content} />;
        }

        const blocks = seg.content.trim().split(/\n{2,}/);
        return blocks.map((block, bIdx) => {
          const lines = block.split('\n').filter((l) => l.trim().length > 0);
          if (lines.length === 0) return null;

          const isBulletList = lines.every((l) => /^\s*[-*]\s+/.test(l));
          if (isBulletList) {
            return (
              <ul key={`ul-${i}-${bIdx}`} className="list-disc space-y-1 pl-5">
                {lines.map((line, lIdx) => (
                  <li key={lIdx}>{renderInline(line.replace(/^\s*[-*]\s+/, ''))}</li>
                ))}
              </ul>
            );
          }

          const isOrderedList = lines.every((l) => /^\s*\d+[.)]\s+/.test(l));
          if (isOrderedList) {
            return (
              <ol key={`ol-${i}-${bIdx}`} className="list-decimal space-y-1 pl-5">
                {lines.map((line, lIdx) => (
                  <li key={lIdx}>{renderInline(line.replace(/^\s*\d+[.)]\s+/, ''))}</li>
                ))}
              </ol>
            );
          }

          if (lines.length === 1 && /^#{1,3}\s+/.test(lines[0])) {
            return (
              <p key={`h-${i}-${bIdx}`} className="font-display text-[15.5px] font-semibold text-ink pt-1">
                {renderInline(lines[0].replace(/^#{1,3}\s+/, ''))}
              </p>
            );
          }

          return (
            <p key={`p-${i}-${bIdx}`} className="whitespace-pre-wrap">
              {lines.map((line, lIdx) => (
                <span key={lIdx}>
                  {renderInline(line)}
                  {lIdx < lines.length - 1 ? '\n' : ''}
                </span>
              ))}
            </p>
          );
        });
      })}
    </div>
  );
}
