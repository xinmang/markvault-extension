import { t } from '@/lib/i18n';
import type { MessageResponse } from '@/types/common';
import { PRIVATE_NOTE_LIMIT, type PageNoteAppend } from '@/types/page-notes';

/** 草稿只留在当前页面的影子树里，提交成功后再清空。 */
export function createNoteComposer(url: string, onSaved: () => void) {
  const form = document.createElement('form');
  form.className = 'composer';
  form.hidden = true;
  const input = document.createElement('textarea');
  input.spellcheck = false;
  input.autocomplete = 'off';
  input.rows = 2;
  input.placeholder = t('page_notes_placeholder');
  input.setAttribute('aria-label', input.placeholder);
  const bar = document.createElement('div');
  const status = document.createElement('small');
  status.setAttribute('role', 'status');
  const submit = document.createElement('button');
  submit.type = 'submit';
  submit.textContent = t('page_notes_add');
  bar.append(status, submit);
  form.append(input, bar);
  let bookmarkId: string | undefined;
  let pending = false;
  let denied = false;

  function validate() {
    const length = [...input.value.trim()].length;
    submit.disabled = !bookmarkId || pending || denied || !length || length > PRIVATE_NOTE_LIMIT;
    status.textContent = denied ? t('page_notes_no_append') : length > PRIVATE_NOTE_LIMIT ? t('page_notes_length') : `${length} / ${PRIVATE_NOTE_LIMIT}`;
  }
  input.addEventListener('input', validate);
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.isComposing && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      if (!submit.disabled) form.requestSubmit();
    }
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    validate();
    if (submit.disabled || !bookmarkId || location.href !== url || !form.isConnected) return;
    pending = true;
    input.readOnly = true;
    submit.disabled = true;
    status.textContent = t('popup_saving');
    const payload: PageNoteAppend = { url, bookmarkId, content: input.value.trim() };
    try {
      const result: MessageResponse<boolean> = await chrome.runtime.sendMessage({ type: 'APPEND_PAGE_NOTE', payload });
      if (!result?.success || result.data !== true) throw new Error(result?.error || 'page_notes_stale');
      input.value = '';
      if (form.isConnected && location.href === url) onSaved();
    } catch (error) {
      const key = error instanceof Error ? error.message : '';
      denied = key === 'page_notes_no_append';
      pending = false;
      input.readOnly = false;
      validate();
      status.textContent = t(denied || key === 'page_notes_stale' || key === 'page_notes_length' ? key : 'page_notes_write_failed');
    }
  });
  return {
    form,
    enable(id: string) {
      bookmarkId = id;
      form.hidden = false;
      validate();
    },
  };
}
