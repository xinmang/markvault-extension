import { t } from '@/lib/i18n';
import type { PageNotesPreferences } from '@/types/config';
import type { MessageResponse } from '@/types/common';
import type { NoteGroup, PageNotesRequest, PageNotesResult, QuickNoteSetting } from '@/types/page-notes';
import { createNoteComposer } from './page-note-composer';
import { createNoteItem } from './page-note-item';
import styles from './page-notes.css?inline';

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  return node;
}

function button(label: string, action: () => void) {
  const node = element('button', label);
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
}

export function mountNotesView(url: string, prefs: PageNotesPreferences, dismiss: () => void) {
  // 备注只写入封闭的影子树，不进入网页正文、书签快照和页面提取结果。
  const host = element('div');
  const root = host.attachShadow({ mode: 'closed' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(styles);
  root.adoptedStyleSheets = [sheet];
  const shell = element('div');
  function position() {
    const placement = prefs.mode === 'sidebar' ? prefs.side : prefs.corner.split('-').join(' ');
    shell.className = `${prefs.mode} ${placement}`;
  }
  position();
  const launcher = button(t('page_notes_title'), () => open());
  const dock = element('div');
  dock.className = 'launcher';
  launcher.title = `MarkVault · ${t('page_notes_title')}`;
  launcher.setAttribute('aria-controls', 'notes-panel');
  launcher.setAttribute('aria-expanded', 'false');
  const gear = () => {
    const node = button('⚙', () => {
      if (!panel) { settingsOpen = true; open(); }
      else { settingsOpen = !settingsOpen; showSettings(); }
    });
    node.title = t('page_notes_quick_settings');
    node.setAttribute('aria-label', node.title);
    node.setAttribute('aria-controls', 'quick-settings');
    return node;
  };
  const dockGear = gear();
  dockGear.setAttribute('aria-expanded', 'false');
  dock.append(launcher, dockGear);
  shell.append(dock);
  root.append(shell);
  document.documentElement.append(host);
  let session = 0;
  let panel: HTMLElement | undefined;

  let settingsOpen = false;
  const settings = element('div');
  settings.id = 'quick-settings';
  const settingError = element('small');
  settingError.setAttribute('role', 'alert');
  const selects = new Map<QuickNoteSetting['field'], HTMLSelectElement>();
  let saving = false;

  function addSetting<K extends QuickNoteSetting['field']>(field: K, values: PageNotesPreferences[K][]) {
    const label = element('label', t(`page_notes_${field}`));
    const select = element('select');
    for (const value of values) {
      const option = element('option', t(`page_notes_${value}`));
      option.value = value;
      select.append(option);
    }
    select.value = prefs[field];
    selects.set(field, select);
    select.addEventListener('change', async () => {
      if (saving) return;
      saving = true;
      settingError.textContent = '';
      selects.forEach((node) => { node.disabled = true; });
      try {
        const result: MessageResponse = await chrome.runtime.sendMessage({
          type: 'SET_PAGE_NOTES_SETTING', payload: { url, setting: { field, value: select.value } },
        });
        if (!result?.success || !result.data) throw new Error();
      } catch {
        select.value = prefs[field];
        settingError.textContent = t('error_save_failed');
      } finally {
        saving = false;
        selects.forEach((node) => { node.disabled = false; });
      }
    });
    label.append(select);
    settings.append(label);
  }
  addSetting('scope', ['page', 'site']);
  addSetting('mode', ['button', 'sidebar']);
  settings.append(settingError);

  function showSettings() {
    settings.hidden = !settingsOpen;
    panel?.querySelector('[aria-controls="quick-settings"]')?.setAttribute('aria-expanded', String(settingsOpen));
  }

  function close() {
    session++;
    panel?.remove();
    panel = undefined;
    settingsOpen = false;
    dock.hidden = false;
    launcher.setAttribute('aria-expanded', 'false');
    launcher.focus({ preventScroll: true });
  }

  function open(refresh = false) {
    const version = ++session;
    panel?.remove();
    dock.hidden = true;
    launcher.setAttribute('aria-expanded', 'true');
    panel = element('aside');
    panel.id = 'notes-panel';
    panel.setAttribute('aria-label', launcher.title);
    const header = element('header');
    const heading = element('div');
    heading.append(element('small', 'MarkVault'), element('h2', t('page_notes_title')));
    const closer = button('×', close);
    closer.setAttribute('aria-label', t('page_notes_close'));
    const buttons = element('div');
    buttons.append(gear(), closer);
    header.append(heading, buttons);
    const scope = element('div', prefs.scope === 'site' ? `${t('page_notes_site')} · ${new URL(url).host}` : t('page_notes_page'));
    scope.className = 'scope';
    const list = element('div');
    list.className = 'list';
    const access = element('small', t('page_notes_readonly'));
    access.className = 'access';
    access.hidden = true;
    function setReadOnly() {
      list.classList.add('readonly');
      access.hidden = false;
    }
    const composer = createNoteComposer(url, () => open(true));
    panel.append(header, settings, scope, access, list, composer.form);
    showSettings();
    shell.append(panel);
    if (!refresh && (version > 1 || prefs.mode === 'button')) {
      if (settingsOpen) selects.get('scope')?.focus();
      else closer.focus({ preventScroll: true });
    }
    panel.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') { event.stopPropagation(); close(); }
    });
    const seen = new Set<string>();

    async function load(slot: HTMLElement, query: Omit<PageNotesRequest, 'url'>, apply: (data: PageNotesResult) => void) {
      slot.replaceChildren(element('span', t('page_notes_loading')));
      try {
        const response: MessageResponse<PageNotesResult | null> = await chrome.runtime.sendMessage({
          type: 'GET_PAGE_NOTES', payload: { url, ...query },
        });
        if (version !== session || location.href !== url) return;
        if (!response?.success) throw new Error();
        if (!response.data) { dismiss(); return; }
        slot.replaceChildren();
        if (response.data.canManage === false) setReadOnly();
        apply(response.data);
      } catch {
        if (version !== session || location.href !== url) return;
        slot.replaceChildren(element('span', t('page_notes_error')), button(t('page_notes_retry'), () => void load(slot, query, apply)));
      }
    }

    function addGroup(group: NoteGroup) {
      if (seen.has(group.id) || (!group.notes.length && group.nextNotes === null)) return;
      seen.add(group.id);
      const section = element('section');
      const title = element('a', group.title || group.url);
      title.href = group.url;
      title.target = '_blank';
      title.rel = 'noopener noreferrer';
      section.append(title, element('small', group.url));
      const notes = element('ul');
      const more = element('div');
      section.append(notes, more);
      list.insertBefore(section, footer);
      const noteIds = new Set<string>();
      function refreshGroup() {
        // 置顶和删除都会改变分页边界，从第一页重新读取主站顺序。
        notes.replaceChildren();
        noteIds.clear();
        void load(more, { bookmarkId: group.id }, ({ groups }) => {
          const fresh = groups[0];
          if (!fresh?.notes.length && !fresh?.nextNotes) {
            section.remove();
            seen.delete(group.id);
            if (!seen.size && !footer.hasChildNodes()) footer.textContent = t('page_notes_empty');
            return;
          }
          render(fresh);
        });
      }

      function render(part: NoteGroup, pageCursor?: string) {
        for (const note of part.notes) {
          if (noteIds.has(note.id)) continue;
          noteIds.add(note.id);
          notes.append(createNoteItem(note, async (action) => {
            if (section.inert || list.classList.contains('readonly')) throw new Error('page_notes_readonly');
            if (version !== session || location.href !== url) throw new Error('page_notes_stale');
            section.inert = true;
            try {
              const response: MessageResponse<boolean> = await chrome.runtime.sendMessage({
                type: 'MUTATE_PAGE_NOTE', payload: { url, bookmarkId: group.id, noteId: note.id, cursor: pageCursor, action },
              });
              if (version !== session || location.href !== url) return;
              if (!response?.success || response.data !== true) {
                if (response?.error === 'page_notes_readonly') setReadOnly();
                throw new Error(response?.error || 'page_notes_stale');
              }
              if (action.kind !== 'edit') refreshGroup();
            } finally {
              section.inert = false;
            }
          }));
        }
        const cursor = part.nextNotes;
        if (cursor === null) return;
        more.append(button(t(cursor ? 'page_notes_more_notes' : 'page_notes_full'), () => {
          void load(more, { bookmarkId: group.id, cursor }, (result) => {
            if (!cursor) { notes.replaceChildren(); noteIds.clear(); }
            for (const next of result.groups) render(next, cursor || undefined);
          });
        }));
      }
      render(group);
    }

    const footer = element('div');
    footer.setAttribute('role', 'status');
    list.append(footer);
    function renderPage(result: PageNotesResult) {
      result.groups.forEach(addGroup);
      const cursor = result.nextBookmarks;
      if (cursor) footer.append(button(t('page_notes_more_bookmarks'), () => void load(footer, { cursor }, renderPage)));
      else if (!seen.size) footer.textContent = t('page_notes_empty');
    }
    // 只在首次读取成功且有当前书签时提供追加入口，和管理权限分别处理。
    void load(footer, {}, (result) => {
      if (result.currentBookmarkId && result.canAppend !== false) composer.enable(result.currentBookmarkId);
      renderPage(result);
    });
  }

  function update(next: PageNotesPreferences) {
    const previous = prefs;
    prefs = next;
    position();
    selects.forEach((select, field) => { select.value = prefs[field]; });
    if (next.mode !== previous.mode && next.mode === 'button') { close(); return; }
    if (!panel && next.mode !== previous.mode) { open(); return; }
    if (panel && next.scope !== previous.scope) open(true);
  }

  if (prefs.mode === 'sidebar') open();
  return { update, remove() { session++; host.remove(); } };
}
