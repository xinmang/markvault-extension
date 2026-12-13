/**
 * Mode Selector Component
 */

import { GlassSurface } from '@/components/LiquidGlass';
import { useEffect } from 'react';
import { BookOpen, Layers, LayoutGrid } from 'lucide-react';
import { getTMarksUrls } from '@/lib/constants/urls';
import { t } from '@/lib/i18n';

interface ModeSelectorProps {
  glass?: boolean;
  bookmarkApiUrl?: string;
  onSelectBookmark: () => void;
  onSelectNewTab: () => void;
  onSelectTabCollection: () => void;
  onOpenOptions: () => void;
}

export function ModeSelector({
  glass,
  bookmarkApiUrl,
  onSelectBookmark,
  onSelectNewTab,
  onSelectTabCollection,
  onOpenOptions,
}: ModeSelectorProps) {
  const tmarksUrls = getTMarksUrls(bookmarkApiUrl?.replace(/\/api\/?$/, ''));

  useEffect(() => {
    chrome.runtime.sendMessage({ type: 'REFRESH_BOOKMARK_ICON' }).catch(() => {
      // 后台状态刷新失败不影响弹出窗口使用。
    });
  }, []);

  return (
    <div className="mv-glass-canvas popup-home relative h-[80vh] min-h-[580px] w-[380px] overflow-hidden bg-[var(--tab-popup-bg)] text-[var(--tab-popup-text)]">
      <div className="relative flex h-full flex-col">
        {/* Header */}
        <header className="px-5 pt-5 pb-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="popup-home-mark flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[var(--tab-popup-primary-from)] to-[var(--tab-popup-primary-via)] shadow-lg">
                <svg className="h-5 w-5 text-[var(--tab-popup-primary-text)]" fill="currentColor" viewBox="0 0 20 20">
                  <path d="M5 4a2 2 0 012-2h6a2 2 0 012 2v14l-5-2.5L5 18V4z" />
                </svg>
              </div>
              <h1 className="text-lg font-bold text-[var(--tab-popup-text)]">{t('popup_title')}</h1>
            </div>
            <button
              data-glass-host={glass ? '' : undefined}
              aria-label={t('popup_open_settings')}
              onClick={onOpenOptions}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--tab-popup-text-muted)] transition-all duration-200 hover:bg-[var(--tab-popup-action-neutral-bg)] active:scale-95"
              title={t('popup_open_settings')}
            >
              {glass && <GlassSurface />}
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
            </button>
          </div>
        </header>

        {/* Main Content */}
        <main className="popup-modes flex-1 space-y-2 overflow-y-auto px-5 pb-[50px] bg-[var(--tab-popup-bg)]">
          {/* Bookmark Mode */}
          <button
            onClick={onSelectBookmark}
            className="mv-glass-surface group w-full rounded-xl border border-[var(--tab-popup-border)] bg-[var(--tab-popup-surface)] p-4 text-left shadow-lg transition-all duration-200 hover:scale-[1.02] hover:border-[var(--tab-popup-section-blue-border)] hover:shadow-xl active:scale-[0.98]"
          >
            <div className="flex items-start gap-3">
              <div
                data-glass-host={glass ? '' : undefined}
                className="popup-mode-icon flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-[var(--tab-popup-action-blue-text)] to-[var(--tab-popup-badge-indigo-text)] shadow-lg transition-transform duration-200 group-hover:scale-110"
              >
                {glass && <GlassSurface variant="icon" />}
                <svg className="h-5 w-5 text-[var(--tab-popup-primary-text)]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z" />
                </svg>
              </div>
              <div className="flex-1">
                <h2 className="text-base font-semibold text-[var(--tab-popup-text)]">{t('popup_save_bookmark')}</h2>
                <p className="mt-0.5 text-xs text-[var(--tab-popup-text-muted)]">{t('popup_save_bookmark_desc')}</p>
                <div className="popup-mode-badges mt-2 flex flex-wrap gap-1.5 text-[10px]">
                  <span className="rounded-md bg-[var(--tab-popup-badge-blue-bg)] px-1.5 py-0.5 text-[var(--tab-popup-badge-blue-text)]">{t('popup_ai_recommend')}</span>
                  <span className="rounded-md bg-[var(--tab-popup-badge-indigo-bg)] px-1.5 py-0.5 text-[var(--tab-popup-badge-indigo-text)]">{t('popup_smart_tags')}</span>
                  <span className="rounded-md bg-[var(--tab-popup-badge-purple-bg)] px-1.5 py-0.5 text-[var(--tab-popup-badge-purple-text)]">{t('popup_cloud_sync')}</span>
                </div>
              </div>
              <svg className="h-5 w-5 text-[var(--tab-popup-text-muted)] transition-transform duration-200 group-hover:translate-x-1 group-hover:text-[var(--tab-popup-action-blue-text)]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
              </svg>
            </div>
          </button>

          {/* NewTab Mode */}
          <button
            onClick={onSelectNewTab}
            className="mv-glass-surface group w-full rounded-xl border border-[var(--tab-popup-border)] bg-[var(--tab-popup-surface)] p-4 text-left shadow-lg transition-all duration-200 hover:scale-[1.02] hover:border-[var(--tab-popup-section-amber-border)] hover:shadow-xl active:scale-[0.98]"
          >
            <div className="flex items-start gap-3">
              <div
                data-glass-host={glass ? '' : undefined}
                className="popup-mode-icon flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-[var(--tab-popup-action-amber-text)] to-[var(--tab-popup-primary-via)] shadow-lg transition-transform duration-200 group-hover:scale-110"
              >
                {glass && <GlassSurface variant="icon" />}
                <LayoutGrid className="h-5 w-5 text-[var(--tab-popup-primary-text)]" aria-hidden="true" />
              </div>
              <div className="flex-1">
                <h2 className="text-base font-semibold text-[var(--tab-popup-text)]">{t('popup_save_to_newtab')}</h2>
                <p className="mt-0.5 text-xs text-[var(--tab-popup-text-muted)]">{t('popup_save_to_newtab_desc')}</p>
                <div className="popup-mode-badges mt-2 flex flex-wrap gap-1.5 text-[10px]">
                  <span className="rounded-md bg-[var(--tab-popup-badge-amber-bg)] px-1.5 py-0.5 text-[var(--tab-popup-badge-amber-text)]">{t('popup_folder')}</span>
                  <span className="rounded-md bg-[var(--tab-popup-section-amber-badge-bg)] px-1.5 py-0.5 text-[var(--tab-popup-section-amber-badge-text)]">{t('popup_bookmark_bar')}</span>
                  <span className="rounded-md bg-[var(--tab-popup-badge-amber-bg)] px-1.5 py-0.5 text-[var(--tab-popup-badge-amber-text)]">{t('popup_local_sync')}</span>
                </div>
              </div>
              <svg className="h-5 w-5 text-[var(--tab-popup-text-muted)] transition-transform duration-200 group-hover:translate-x-1 group-hover:text-[var(--tab-popup-action-amber-text)]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
              </svg>
            </div>
          </button>

          {/* Tab Collection Mode */}
          <button
            onClick={onSelectTabCollection}
            className="mv-glass-surface group w-full rounded-xl border border-[var(--tab-popup-border)] bg-[var(--tab-popup-surface)] p-4 text-left shadow-lg transition-all duration-200 hover:scale-[1.02] hover:border-[var(--tab-popup-section-emerald-border)] hover:shadow-xl active:scale-[0.98]"
          >
            <div className="flex items-start gap-3">
              <div
                data-glass-host={glass ? '' : undefined}
                className="popup-mode-icon flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-[var(--tab-popup-action-emerald-text)] to-[var(--tab-popup-section-emerald-icon)] shadow-lg transition-transform duration-200 group-hover:scale-110"
              >
                {glass && <GlassSurface variant="icon" />}
                <svg className="h-5 w-5 text-[var(--tab-popup-primary-text)]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
                </svg>
              </div>
              <div className="flex-1">
                <h2 className="text-base font-semibold text-[var(--tab-popup-text)]">{t('popup_collect_tabs')}</h2>
                <p className="mt-0.5 text-xs text-[var(--tab-popup-text-muted)]">{t('popup_collect_tabs_desc')}</p>
                <div className="popup-mode-badges mt-2 flex flex-wrap gap-1.5 text-[10px]">
                  <span className="rounded-md bg-[var(--tab-popup-section-emerald-badge-bg)] px-1.5 py-0.5 text-[var(--tab-popup-section-emerald-badge-text)]">{t('popup_batch_collect')}</span>
                  <span className="rounded-md bg-[var(--tab-popup-section-emerald-badge-bg)] px-1.5 py-0.5 text-[var(--tab-popup-section-emerald-badge-text)]">{t('popup_one_click_restore')}</span>
                  <span className="rounded-md bg-[var(--tab-popup-section-emerald-badge-bg)] px-1.5 py-0.5 text-[var(--tab-popup-section-emerald-badge-text)]">{t('popup_save_memory')}</span>
                </div>
              </div>
              <svg className="h-5 w-5 text-[var(--tab-popup-text-muted)] transition-transform duration-200 group-hover:translate-x-1 group-hover:text-[var(--tab-popup-action-emerald-text)]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
              </svg>
            </div>
          </button>

        </main>

        {/* Footer */}
        <footer className="mv-glass-bar fixed bottom-0 left-0 right-0 z-20 p-2 bg-[var(--tab-popup-footer-bg)]/80 backdrop-blur-sm">
          <div className="flex gap-2">
            <button
              data-glass-host={glass ? '' : undefined}
              onClick={() => chrome.tabs.create({ url: tmarksUrls.WEB_APP })}
              className="flex-1 flex items-center justify-center py-2.5 rounded-lg border border-[var(--tab-popup-border)] bg-[var(--tab-popup-surface)] hover:bg-[var(--tab-popup-action-neutral-bg)] transition-colors shadow-sm"
            >
              {glass && <GlassSurface />}
              <BookOpen className="popup-footer-icon hidden" size={17} aria-hidden="true" />
              <span className="text-sm text-[var(--tab-popup-text)]">{t('popup_my_bookmarks')}</span>
            </button>
            <button
              data-glass-host={glass ? '' : undefined}
              onClick={() => chrome.tabs.create({ url: tmarksUrls.TAB_GROUPS })}
              className="flex-1 flex items-center justify-center py-2.5 rounded-lg border border-[var(--tab-popup-border)] bg-[var(--tab-popup-surface)] hover:bg-[var(--tab-popup-action-neutral-bg)] transition-colors shadow-sm"
            >
              {glass && <GlassSurface />}
              <Layers className="popup-footer-icon hidden" size={17} aria-hidden="true" />
              <span className="text-sm text-[var(--tab-popup-text)]">{t('popup_my_collections')}</span>
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
