import { useState } from 'react';
import { ConfirmDialogState } from '../types';

interface ConfirmDialogProps {
  state: ConfirmDialogState | null;
  onClose: () => void;
}

export function ConfirmDialog({ state, onClose }: ConfirmDialogProps) {
  const [busy, setBusy] = useState(false);

  if (!state || !state.open) {
    return null;
  }

  const handleConfirm = async () => {
    setBusy(true);
    try {
      await state.onConfirm();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-md rounded-xl border border-line bg-surface p-6 shadow-xl">
        <h2
          id="confirm-dialog-title"
          className="font-display text-lg font-semibold text-ink"
        >
          {state.title}
        </h2>
        <p className="mt-2.5 text-sm leading-relaxed text-ink-secondary">
          {state.description}
        </p>
        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="whitespace-nowrap shrink-0 rounded-lg border border-line-strong bg-surface px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface-subtle disabled:opacity-60"
          >
            {state.cancelLabel || 'Batal'}
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={busy}
            className={`whitespace-nowrap shrink-0 rounded-lg px-4 py-2 text-sm font-semibold text-white transition-colors disabled:opacity-60 ${
              state.destructive
                ? 'bg-red-600 hover:bg-red-700'
                : 'bg-accent hover:bg-accent-hover'
            }`}
          >
            {busy ? 'Memproses...' : state.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
