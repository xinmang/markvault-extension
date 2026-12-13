import { useState } from 'react';
import { Check, FilePenLine, StickyNote } from 'lucide-react';
import { t } from '@/lib/i18n';
import { PRIVATE_NOTE_LIMIT } from '@/types/page-notes';
import type { TabInfo } from '../hooks/useTabCollectionState';

interface TabDraftRowProps {
  tab: TabInfo;
  selected: boolean;
  disabled: boolean;
  canAnnotate: boolean;
  draft: string;
  onToggle: () => void;
  onDraft: (value: string) => void;
}

export function TabDraftRow({ tab, selected, disabled, canAnnotate, draft, onToggle, onDraft }: TabDraftRowProps) {
  const [expanded, setExpanded] = useState(false);
  const length = [...draft.trim()].length;
  const invalid = length > PRIVATE_NOTE_LIMIT;
  const open = selected && canAnnotate && expanded;
  const label = t('tab_collection_note_for', tab.title);
  return (
    <li className={`rounded-xl border bg-[color:var(--tab-surface)] ${selected ? 'border-[color:var(--tab-border-strong)] shadow-sm' : 'border-[color:var(--tab-border)]'}`}>
      <div className="flex items-center gap-1 p-2">
        <button
          type="button" aria-pressed={selected} disabled={disabled} onClick={onToggle}
          className="flex min-w-0 flex-1 items-center gap-2 rounded-lg p-1 text-left hover:bg-[color:var(--tab-surface-muted)]"
        >
          <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${selected ? 'border-transparent bg-[color:var(--tab-popup-primary-from)] text-[var(--tab-popup-primary-text)]' : 'border-[color:var(--tab-border-strong)]'}`}>
            {selected && <Check size={13} strokeWidth={3} aria-hidden />}
          </span>
          {tab.favIconUrl && <img src={tab.favIconUrl} alt="" className="h-4 w-4 shrink-0 rounded" />}
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium" title={tab.title}>{tab.title}</span>
            <span className="block truncate text-xs text-[var(--tab-text-muted)]" title={tab.url}>{tab.url}</span>
          </span>
        </button>
        {canAnnotate && selected && (
          <button
            type="button" aria-label={label} title={label} aria-expanded={open} disabled={disabled}
            onClick={() => setExpanded(value => !value)}
            className={`shrink-0 rounded-lg p-2 hover:bg-[color:var(--tab-surface-muted)] ${length ? 'bg-[color:var(--tab-surface-muted)]' : 'text-[var(--tab-text-muted)]'}`}
          >
            {length ? <FilePenLine size={16} /> : <StickyNote size={16} />}
          </button>
        )}
      </div>
      {open && (
        <div className="px-3 pb-2">
          <textarea
            autoFocus spellCheck={false} autoComplete="off" rows={2} value={draft} onChange={event => onDraft(event.target.value)}
            aria-label={label} aria-invalid={invalid} disabled={disabled} placeholder={t('tab_collection_note_placeholder')}
            className="block w-full resize-y rounded-lg border border-[color:var(--tab-border-strong)] bg-[color:var(--tab-surface-muted)] p-2 text-xs leading-5 focus:outline-offset-2"
          />
          <div className="mt-1 flex justify-between gap-2 text-[11px] text-[var(--tab-text-muted)]">
            <span>{t('tab_collection_note_private')}</span>
            <span className="shrink-0">{length} / {PRIVATE_NOTE_LIMIT}</span>
          </div>
        </div>
      )}
      {selected && invalid && <p role="alert" className="px-3 pb-2 text-xs font-medium">{t('tab_collection_note_too_long')}</p>}
    </li>
  );
}
