export type NavSection = 'chat' | 'memory' | 'sheets' | 'export';

export type KnowledgeCategory =
  | 'Fakta'
  | 'Preferensi'
  | 'Prosedur'
  | 'Istilah'
  | 'Pemrograman'
  | 'Bisnis'
  | 'FAQ'
  | 'Umum';

export const KNOWLEDGE_CATEGORIES: KnowledgeCategory[] = [
  'Fakta',
  'Preferensi',
  'Prosedur',
  'Istilah',
  'Pemrograman',
  'Bisnis',
  'FAQ',
  'Umum',
];

export interface KnowledgeEntry {
  id: string;
  rowIndex: number;
  createdAt: string;
  category: string;
  key: string;
  content: string;
  keywords: string;
  source: string;
  active: boolean;
}

export interface NewKnowledgePayload {
  category: string;
  key: string;
  content: string;
  keywords: string;
  source?: string;
  active?: boolean;
}

export interface LearnedItemResult {
  action: 'create' | 'update';
  existingId: string;
  category: string;
  key: string;
  content: string;
  keywords: string;
}

export interface ChatMessage {
  id: string;
  createdAt: string;
  role: 'user' | 'assistant';
  content: string;
  learnedSummary?: string;
  usedKnowledgeIds?: string[];
  pendingUpdates?: LearnedItemResult[];
}

export interface SpreadsheetMeta {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl: string;
  tabNames: string[];
  knowledgeSheetId: number | null;
  chatSheetId: number | null;
  hasKnowledgeTab: boolean;
  hasChatTab: boolean;
}

export interface ConfirmDialogState {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => Promise<void> | void;
}
