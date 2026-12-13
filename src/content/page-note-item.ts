import { t } from '@/lib/i18n';
import { PRIVATE_NOTE_LIMIT, type NoteAction, type NoteText } from '@/types/page-notes';

/** 每条备注独立维护编辑草稿及删除确认；只有主站接受写入才退出编辑。 */
export function createNoteItem(note: NoteText, write: (action: NoteAction) => Promise<void>) {
  const item = document.createElement('li');
  const body = document.createElement('div');
  const controls = document.createElement('div');
  controls.className = 'note-actions';
  const status = document.createElement('small');
  status.setAttribute('role', 'alert');
  item.append(body, controls, status);

  function actionButton(key: string, click: () => void) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = t(key);
    button.addEventListener('click', click);
    return button;
  }

  async function submit(action: NoteAction) {
    status.textContent = '';
    try {
      await write(action);
      if (action.kind === 'edit') {
        note = { ...note, content: action.content };
        show();
      }
    } catch (error) {
      const key = error instanceof Error ? error.message : '';
      status.textContent = t(['page_notes_readonly', 'page_notes_stale', 'page_notes_length'].includes(key) ? key : 'page_notes_write_failed');
    }
  }

  function edit() {
    const input = document.createElement('textarea');
    input.spellcheck = false;
    input.autocomplete = 'off';
    input.setAttribute('aria-label', t('page_notes_edit'));
    input.value = note.content;
    input.rows = 4;
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') { event.stopPropagation(); show(); }
    });
    const save = actionButton('page_notes_save', () => void submit({ kind: 'edit', content: input.value.trim() }));
    const validate = () => {
      const text = input.value.trim();
      const valid = text.length > 0 && [...text].length <= PRIVATE_NOTE_LIMIT;
      save.disabled = !valid || text === note.content;
      status.textContent = valid ? '' : t('page_notes_length');
    };
    input.addEventListener('input', validate);
    body.replaceChildren(input);
    controls.replaceChildren(save, actionButton('btn_cancel', show));
    validate();
    input.focus();
  }

  function confirmDelete() {
    status.textContent = '';
    const cancel = actionButton('btn_cancel', show);
    controls.replaceChildren(document.createTextNode(t('page_notes_confirm_delete')),
      actionButton('page_notes_delete', () => void submit({ kind: 'delete' })), cancel);
    cancel.focus();
  }

  function show() {
    status.textContent = '';
    body.replaceChildren();
    if (note.is_pinned) {
      const badge = document.createElement('b');
      badge.textContent = t('page_notes_pinned');
      body.append(badge);
    }
    body.append(document.createTextNode(note.content));
    const date = note.created_at ? new Date(note.created_at) : null;
    const source = note.source === 'agent' ? t('page_notes_source_agent') : note.source === 'user' ? t('page_notes_source_user') : '';
    const timestamp = date && Number.isFinite(date.getTime())
      ? date.toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' }) : '';
    if (source || timestamp) {
      const meta = document.createElement('small');
      meta.textContent = [source, timestamp].filter(Boolean).join(' · ');
      body.append(meta);
    }
    const editButton = actionButton('page_notes_edit', edit);
    if (note.truncated) {
      editButton.disabled = true;
      editButton.title = t('page_notes_edit_full');
    }
    controls.replaceChildren(actionButton(note.is_pinned ? 'page_notes_unpin' : 'page_notes_pin',
      () => void submit({ kind: 'pin', pinned: !note.is_pinned })), editButton, actionButton('page_notes_delete', confirmDelete));
  }

  show();
  return item;
}
