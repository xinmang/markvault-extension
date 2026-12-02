import type { PageNotesPreferences, StorageConfig } from '@/types/config';
import { mountNotesView } from './page-notes-view';

/** 在顶层网页同步工具栏的收藏状态，路由和配置变化时丢弃旧面板及未完成的响应。 */
export function setupPageNotes() {
  if (window !== window.top || !/^https?:$/.test(location.protocol)) return;
  let view: ReturnType<typeof mountNotesView> | undefined;
  let currentUrl = location.href;

  function clear() {
    view?.remove();
    view = undefined;
  }

  function ready() {
    void chrome.runtime.sendMessage({ type: 'PAGE_NOTES_READY', payload: { url: location.href } }).catch(() => undefined);
  }

  function onNavigate() {
    if (currentUrl === location.href) return;
    currentUrl = location.href;
    clear();
    // 后台 tabs.onUpdated 会在地址更新后发回新状态。
  }

  chrome.runtime.onMessage.addListener((message: { type: string; url?: string; preferences?: PageNotesPreferences }) => {
    if (message.type !== 'PAGE_NOTES_STATE' || message.url !== location.href) return;
    const prefs = message.preferences;
    if (!prefs?.enabled) { clear(); return; }
    onNavigate();
    if (view) view.update(prefs);
    else view = mountNotesView(message.url, prefs, clear);
  });

  (window as Window & { navigation?: EventTarget }).navigation?.addEventListener('currententrychange', onNavigate);
  window.addEventListener('popstate', onNavigate);
  window.addEventListener('hashchange', onNavigate);
  window.addEventListener('pagehide', clear);
  window.addEventListener('pageshow', (event) => { if (event.persisted) ready(); });
  chrome.storage.onChanged.addListener((changes, area) => {
    const change = changes.config;
    if (area !== 'local' || !change) return;
    const previous = change.oldValue as StorageConfig | undefined;
    const next = change.newValue as StorageConfig | undefined;
    const oldSite = previous?.bookmarkSite;
    const newSite = next?.bookmarkSite;
    if (oldSite?.apiUrl !== newSite?.apiUrl || oldSite?.apiKey !== newSite?.apiKey || !next) {
      clear();
      ready();
      return;
    }
    const prefs: PageNotesPreferences | undefined = next.preferences?.pageNotes;
    if (!prefs?.enabled) clear();
    else if (view) view.update(prefs);
    else if (previous?.preferences?.pageNotes?.enabled === false) ready();
  });
  ready();
}
