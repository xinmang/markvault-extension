import { useLayoutEffect, useRef, useState } from 'react';
import { t } from '@/lib/i18n';
import { PRIVATE_NOTE_LIMIT, type NoteText } from '@/types/page-notes';
import type { ItemNotes, NoteChange } from './useItemNotes';

interface NoteListProps {
  data: ItemNotes;
  canAppend: boolean;
  canManage: boolean;
  load: () => void;
  write: (change: NoteChange) => Promise<boolean>;
}

const action = 'rounded-md px-2 py-1 hover:bg-[color:var(--tab-surface-muted)] disabled:opacity-40';
const primary = 'rounded-md bg-[color:var(--tab-tag-selected-bg)] px-2 py-1 text-[var(--tab-tag-selected-text)] disabled:opacity-40';

function Composer({ note, disabled, write, cancel }: {
  note?: NoteText;
  disabled: boolean;
  write: NoteListProps['write'];
  cancel?: () => void;
}) {
  const [draft, setDraft] = useState(note?.content ?? '');
  const content = draft.trim();
  const length = [...content].length;
  const valid = length > 0 && length <= PRIVATE_NOTE_LIMIT;
  const label = note ? t('page_notes_edit') : t('tab_group_notes_placeholder');
  async function save() {
    if (!valid || disabled || note?.truncated || note?.content === content) return;
    const saved = await write(note ? { kind: 'edit', id: note.id, content } : { kind: 'append', content });
    if (saved) {
      setDraft('');
      cancel?.();
    }
  }

  return (
    <div className="space-y-1" onKeyDown={event => {
      if (event.key === 'Escape' && cancel && !disabled && !event.nativeEvent.isComposing) {
        event.stopPropagation();
        cancel();
      }
    }}>
      <textarea rows={note ? 4 : 2} autoFocus={!!note} spellCheck={false} autoComplete="off"
        aria-label={label} placeholder={label} value={draft} disabled={disabled}
        onChange={event => setDraft(event.target.value)}
        className="block w-full resize-y rounded-lg border border-[color:var(--tab-border-strong)] bg-[color:var(--tab-surface)] p-2" />
      <div className="flex flex-wrap items-center justify-end gap-1">
        <span className="mr-auto text-[11px] text-[var(--tab-text-muted)]" role="status">
          {!valid && (draft.length > 0 || note) ? t('page_notes_length') : `${length}/${PRIVATE_NOTE_LIMIT}`}
        </span>
        {cancel && <button type="button" className={action} disabled={disabled} onClick={cancel}>{t('btn_cancel')}</button>}
        <button type="button" className={primary} disabled={disabled || !valid || note?.content === content} onClick={save}>
          {note ? t('page_notes_save') : t('page_notes_add')}
        </button>
      </div>
    </div>
  );
}

function NoteBody({ note }: { note: NoteText }) {
  const source = note.source === 'agent' ? t('page_notes_source_agent') : note.source === 'user' ? t('page_notes_source_user') : '';
  const date = note.created_at ? new Date(note.created_at) : null;
  const time = date && Number.isFinite(date.getTime()) ? date.toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' }) : '';
  return (
    <>
      <p className="select-text whitespace-pre-wrap [overflow-wrap:anywhere]">{note.content}</p>
      <div className="flex flex-wrap items-center gap-1 text-[11px] text-[var(--tab-text-muted)]">
        {note.is_pinned && <b>{t('page_notes_pinned')}</b>}
        {[source, time].filter(Boolean).join(' · ')}
      </div>
    </>
  );
}

export function NoteList({ data, canAppend, canManage, load, write }: NoteListProps) {
  const [mode, setMode] = useState<{ kind: 'edit' | 'delete'; id: string } | null>(null);
  const busy = data.status === 'reading' || data.status === 'writing';
  const returnFocus = useRef<typeof mode>(null);
  const cancel = () => {
    returnFocus.current = mode;
    setMode(null);
  };
  useLayoutEffect(() => {
    if (!mode) returnFocus.current = null;
  }, [mode]);
  const editing = canManage && mode !== null;
  const truncated = data.notes.some(note => note.truncated);

  return (
    <div className="space-y-2 border-t border-[color:var(--tab-border)] p-2" aria-busy={busy}>
      {canAppend && <Composer disabled={busy || editing} write={write} />}
      {data.status === 'writeError' && <p role="alert">{t('page_notes_write_failed')}</p>}
      {!data.notes.length && data.nextCursor === null && (
        <p className="text-[var(--tab-text-muted)]">{t('tab_group_notes_empty')}</p>
      )}
      <ul className="divide-y divide-[color:var(--tab-border)]">
        {data.notes.map(note => (
          <li className="space-y-1 py-1.5" key={note.id}>
            {canManage && mode?.id === note.id && mode.kind === 'edit' && !note.truncated ? (
              <Composer note={note} disabled={busy} write={write} cancel={cancel} />
            ) : (
              <>
                <NoteBody note={note} />
                {canManage && mode?.id === note.id && mode.kind === 'delete' ? (
                  <div key="confirm" className="flex flex-wrap items-center justify-end gap-1" onKeyDown={event => {
                    if (event.key === 'Escape' && !busy) { event.stopPropagation(); cancel(); }
                  }}>
                    <span role="alert" className="mr-auto">{t('page_notes_confirm_delete')}</span>
                    <button type="button" autoFocus className={action} disabled={busy} onClick={cancel}>{t('btn_cancel')}</button>
                    <button type="button" className={primary} disabled={busy} onClick={async () => {
                      if (await write({ kind: 'delete', id: note.id })) cancel();
                    }}>{t('page_notes_delete')}</button>
                  </div>
                ) : canManage && !editing && (
                  <div key="actions" className="flex flex-wrap justify-end gap-1">
                    <button type="button" className={action} disabled={busy}
                      onClick={() => void write({ kind: 'pin', id: note.id, pinned: !note.is_pinned })}>
                      {note.is_pinned ? t('page_notes_unpin') : t('page_notes_pin')}
                    </button>
                    <button type="button" className={action} disabled={busy || note.truncated}
                      autoFocus={returnFocus.current?.id === note.id && returnFocus.current.kind === 'edit'}
                      title={note.truncated ? t('page_notes_edit_full') : undefined}
                      onClick={() => setMode({ kind: 'edit', id: note.id })}>{t('page_notes_edit')}</button>
                    <button type="button" className={action} disabled={busy}
                      autoFocus={returnFocus.current?.id === note.id && returnFocus.current.kind === 'delete'}
                      onClick={() => setMode({ kind: 'delete', id: note.id })}>{t('page_notes_delete')}</button>
                  </div>
                )}
              </>
            )}
          </li>
        ))}
      </ul>
      {data.status === 'reading' ? <p role="status">{t('page_notes_loading')}</p> : data.status === 'readError' ? (
        <div role="alert">{t('page_notes_error')} <button type="button" className={action} disabled={editing} onClick={load}>{t('page_notes_retry')}</button></div>
      ) : (data.nextCursor !== null || truncated) && (
        <button type="button" className={`${action} w-full`} disabled={busy || editing} onClick={load}>
          {truncated ? t('page_notes_full') : t('page_notes_more_notes')}
        </button>
      )}
    </div>
  );
}
