/**
 * 书签模式视图组件
 */

import type { PageInfo, ExistingTag, TagSuggestion } from '@/types';
import type { TagTheme } from '@/lib/utils/tagStyles';
import type { DescriptionStatus } from '@/lib/store/actions/recommend';
import { PRIVATE_NOTE_LIMIT } from '@/types/page-notes';
import { TagList } from '@/components/TagList';
import { PageInfoCard } from '@/components/PageInfoCard';
import { LoadingSpinner } from '@/components/LoadingSpinner';
import { getExistingTagClass, getSelectedTagClass } from '@/lib/utils/tagStyles';
import { t } from '@/lib/i18n';

interface BookmarkModeViewProps {
  currentPage: PageInfo | null;
  privateNote: string;
  privateNoteLength: number;
  onPrivateNoteChange: (value: string) => void;
  isSaving: boolean;
  recommendedTags: TagSuggestion[];
  existingTags: ExistingTag[];
  selectedTags: string[];
  isRecommending: boolean;
  isAIEnabled: boolean;
  isLoading: boolean;
  includeThumbnail: boolean;
  createSnapshot: boolean;
  createScreenshot: boolean;
  descriptionStatus: DescriptionStatus;
  descriptionMessage: string | null;
  showTitleEdit: boolean;
  showDescEdit: boolean;
  titleOverride: string;
  descriptionOverride: string;
  tagTheme: TagTheme;
  lastSaveDurationMs: number | null;
  onToggleTag: (tag: string) => void;
  onSetTitleOverride: (value: string) => void;
  onSetDescriptionOverride: (value: string) => void;
  onToggleThumbnail: () => void;
  onToggleSnapshot: () => void;
  onToggleScreenshot: () => void;
  onPreviewScreenshot: () => void;
  onRegenerateDescription: () => void;
  onToggleTitleEdit: () => void;
  onToggleDescEdit: () => void;
  onApplyTitle: () => void;
  onApplyDescription: () => void;
  onThumbnailChange: (thumbnail: string) => void;
}

export function BookmarkModeView({
  currentPage,
  privateNote,
  privateNoteLength,
  onPrivateNoteChange,
  isSaving,
  recommendedTags,
  existingTags,
  selectedTags,
  isRecommending,
  isAIEnabled,
  isLoading,
  includeThumbnail,
  createSnapshot,
  createScreenshot,
  descriptionStatus,
  descriptionMessage,
  showTitleEdit,
  showDescEdit,
  titleOverride,
  descriptionOverride,
  tagTheme,
  lastSaveDurationMs,
  onToggleTag,
  onSetTitleOverride,
  onSetDescriptionOverride,
  onToggleThumbnail,
  onToggleSnapshot,
  onToggleScreenshot,
  onPreviewScreenshot,
  onRegenerateDescription,
  onToggleTitleEdit,
  onToggleDescEdit,
  onApplyTitle,
  onApplyDescription,
  onThumbnailChange,
}: BookmarkModeViewProps) {
  const noteTooLong = privateNoteLength > PRIVATE_NOTE_LIMIT;
  return (
    <>
      {/* AI 推荐中 Loading */}
      {isRecommending && (
        <section className="flex items-center gap-3 rounded-xl border border-[var(--tab-popup-border)] bg-[var(--tab-popup-section-gray-bg)] p-3.5 text-sm text-[var(--tab-popup-text)] shadow-lg">
          <LoadingSpinner />
          <p>{t('popup_ai_analyzing')}</p>
        </section>
      )}

      {/* AI 未启用提示 */}
      {!isAIEnabled && !isRecommending && recommendedTags.length === 0 && (
        <section className="rounded-xl border border-[var(--tab-popup-section-amber-border)] bg-gradient-to-br from-[var(--tab-popup-section-amber-from)] to-[var(--tab-popup-section-amber-to)] p-3.5 shadow-lg">
          <div className="flex items-start gap-3">
            <svg className="mt-0.5 h-5 w-5 flex-shrink-0 text-[var(--tab-popup-section-amber-icon)]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <div>
              <p className="text-sm font-medium text-[var(--tab-popup-section-amber-title)]">{t('popup_ai_disabled_title')}</p>
              <p className="mt-1 text-xs text-[var(--tab-popup-section-amber-text)]">{t('popup_ai_disabled_desc')}</p>
            </div>
          </div>
        </section>
      )}

      {/* 已选标签 */}
      {selectedTags.length > 0 && (
        <section className="rounded-xl border border-[var(--tab-popup-section-blue-border)] bg-gradient-to-br from-[var(--tab-popup-section-blue-from)] to-[var(--tab-popup-section-blue-to)] p-3.5 shadow-lg">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <p className="text-sm font-semibold text-[var(--tab-popup-text)]">{t('popup_selected_tags')}</p>
              <span className="text-[10px] text-[var(--tab-popup-text-muted)]">{t('popup_click_to_remove')}</span>
            </div>
            <span className="rounded-full bg-[var(--tab-popup-section-blue-badge-bg)] px-2 py-0.5 text-xs font-medium text-[var(--tab-popup-section-blue-badge-text)]">{selectedTags.length}</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {selectedTags.map((tag) => (
              <button key={tag} onClick={() => onToggleTag(tag)} title={t('popup_click_to_remove')} className={getSelectedTagClass(tagTheme)}>
                <span className="max-w-[120px] truncate">{tag}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* 页面信息与操作 */}
      {currentPage && (
        <section className="rounded-xl border border-[var(--tab-popup-section-gray-border)] bg-[var(--tab-popup-section-gray-bg)] p-3.5 shadow-lg">
          <div className="mb-3 flex items-center justify-center gap-2">
            <button type="button" onClick={onToggleThumbnail} disabled={!currentPage.thumbnail} className={`flex h-9 w-9 items-center justify-center rounded-lg transition-all duration-150 ${includeThumbnail ? 'bg-[var(--tab-popup-action-amber-bg)] text-[var(--tab-popup-action-amber-text)] hover:bg-[var(--tab-popup-action-amber-bg-hover)]' : 'bg-[var(--tab-popup-action-neutral-bg)] text-[var(--tab-popup-action-neutral-text)] hover:bg-[var(--tab-popup-action-neutral-bg-hover)]'} ${!currentPage.thumbnail ? 'cursor-not-allowed opacity-40' : ''}`} title={includeThumbnail ? t('tooltip_include_thumbnail') : t('tooltip_no_thumbnail')}>
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
            </button>
            <button type="button" onClick={onToggleSnapshot} className={`flex h-9 w-9 items-center justify-center rounded-lg transition-all duration-150 ${createSnapshot ? 'bg-[var(--tab-popup-action-purple-bg)] text-[var(--tab-popup-action-purple-text)] hover:bg-[var(--tab-popup-action-purple-bg-hover)]' : 'bg-[var(--tab-popup-action-neutral-bg)] text-[var(--tab-popup-action-neutral-text)] hover:bg-[var(--tab-popup-action-neutral-bg-hover)]'}`} title={createSnapshot ? t('tooltip_create_snapshot') : t('tooltip_no_snapshot')}>
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" /><path strokeLinecap="round" strokeLinejoin="round" d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
            </button>
            <button type="button" onClick={onToggleScreenshot} aria-pressed={createScreenshot} className={`flex h-9 w-9 items-center justify-center rounded-lg transition-all duration-150 ${createScreenshot ? 'bg-[var(--tab-popup-action-emerald-bg)] text-[var(--tab-popup-action-emerald-text)] hover:bg-[var(--tab-popup-action-emerald-bg-hover)]' : 'bg-[var(--tab-popup-action-neutral-bg)] text-[var(--tab-popup-action-neutral-text)] hover:bg-[var(--tab-popup-action-neutral-bg-hover)]'}`} title={createScreenshot ? t('tooltip_create_screenshot') : t('tooltip_no_screenshot')}>
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 01-2-2V7m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2m-4-3H9M7 16h6M7 8h6v4H7V8z" /></svg>
            </button>
            <button type="button" onClick={onToggleTitleEdit} className={`flex h-9 w-9 items-center justify-center rounded-lg transition-all duration-150 ${showTitleEdit ? 'bg-[var(--tab-popup-action-blue-bg)] text-[var(--tab-popup-action-blue-text)] hover:bg-[var(--tab-popup-action-blue-bg-hover)]' : 'bg-[var(--tab-popup-action-neutral-bg)] text-[var(--tab-popup-action-neutral-text)] hover:bg-[var(--tab-popup-action-neutral-bg-hover)]'}`} title={showTitleEdit ? t('tooltip_edit_title_collapse') : t('tooltip_edit_title_expand')}>
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg>
            </button>
            <button type="button" onClick={onToggleDescEdit} className={`flex h-9 w-9 items-center justify-center rounded-lg transition-all duration-150 ${showDescEdit ? 'bg-[var(--tab-popup-action-blue-bg)] text-[var(--tab-popup-action-blue-text)] hover:bg-[var(--tab-popup-action-blue-bg-hover)]' : 'bg-[var(--tab-popup-action-neutral-bg)] text-[var(--tab-popup-action-neutral-text)] hover:bg-[var(--tab-popup-action-neutral-bg-hover)]'}`} title={showDescEdit ? t('tooltip_edit_desc_collapse') : t('tooltip_edit_desc_expand')}>
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h7" /></svg>
            </button>
          </div>
          {createScreenshot && (
            <div className="mb-2.5 flex items-center gap-2 rounded-lg bg-[var(--tab-popup-action-emerald-bg)] px-2.5 py-1.5 text-[11px] text-[var(--tab-popup-action-emerald-text)]">
              <span className="min-w-0 flex-1">{t('popup_screenshot_hint')}</span>
              <button type="button" onClick={onPreviewScreenshot} className="shrink-0 rounded-md px-1.5 py-0.5 font-semibold transition-colors hover:bg-[var(--tab-popup-action-emerald-bg-hover)]">{t('popup_screenshot_preview')}</button>
            </div>
          )}
          <div className="mb-2.5 space-y-2">
            {showTitleEdit && (
              <div className="animate-in slide-in-from-top-2 fade-in flex gap-2 duration-200">
                <input type="text" value={titleOverride} onChange={(e) => onSetTitleOverride(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') onApplyTitle(); }} placeholder={t('placeholder_custom_title')} className="flex-1 rounded-xl border border-[var(--tab-popup-input-border)] bg-[var(--tab-popup-input-bg)] px-3 py-2 text-sm text-[var(--tab-popup-input-text)] placeholder:text-[var(--tab-popup-input-placeholder)] focus:border-[var(--tab-popup-input-focus-border)] focus:outline-none focus:ring-2 focus:ring-[var(--tab-popup-input-focus-ring)]" autoFocus />
                <button onClick={onApplyTitle} disabled={!titleOverride.trim() || !currentPage} className="rounded-xl bg-gradient-to-r from-[var(--tab-popup-primary-from)] to-[var(--tab-popup-primary-via)] px-4 py-2 text-sm font-medium text-[var(--tab-popup-primary-text)] shadow-sm transition-all hover:shadow-md disabled:cursor-not-allowed disabled:opacity-40 active:scale-95">{t('popup_apply')}</button>
              </div>
            )}
            {showDescEdit && (
              <div className="animate-in slide-in-from-top-2 fade-in flex gap-2 duration-200">
                <textarea value={descriptionOverride} onChange={(e) => onSetDescriptionOverride(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && e.ctrlKey) onApplyDescription(); }} placeholder={t('placeholder_custom_desc')} rows={2} className="flex-1 resize-none rounded-xl border border-[var(--tab-popup-input-border)] bg-[var(--tab-popup-input-bg)] px-3 py-2 text-sm text-[var(--tab-popup-input-text)] placeholder:text-[var(--tab-popup-input-placeholder)] focus:border-[var(--tab-popup-input-focus-border)] focus:outline-none focus:ring-2 focus:ring-[var(--tab-popup-input-focus-ring)]" autoFocus />
                <button onClick={onApplyDescription} disabled={!currentPage} className="rounded-xl bg-gradient-to-r from-[var(--tab-popup-primary-from)] to-[var(--tab-popup-primary-via)] px-4 py-2 text-sm font-medium text-[var(--tab-popup-primary-text)] shadow-sm transition-all hover:shadow-md disabled:cursor-not-allowed disabled:opacity-40 active:scale-95">{t('popup_apply')}</button>
              </div>
            )}
          </div>
          {descriptionStatus !== 'idle' && (
            <div className="mb-2 flex items-center gap-1.5 text-[11px] text-[var(--tab-popup-text-muted)]" role="status">
              {descriptionStatus === 'generating' && (
                <svg className="h-3.5 w-3.5 flex-shrink-0 animate-spin" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" /><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" /></svg>
              )}
              {descriptionStatus === 'done' && (
                <svg className="h-3.5 w-3.5 flex-shrink-0 text-[var(--tab-popup-section-emerald-icon)]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
              )}
              <span className="min-w-0 flex-1 truncate" title={descriptionMessage ?? undefined}>
                {descriptionStatus === 'generating' && t('popup_description_generating')}
                {descriptionStatus === 'done' && t('popup_description_generated')}
                {descriptionStatus === 'failed' && t('popup_description_failed', descriptionMessage ?? '')}
              </span>
              {descriptionStatus !== 'generating' && (
                <button type="button" onClick={onRegenerateDescription} className="shrink-0 rounded-md px-1.5 py-0.5 font-medium text-[var(--tab-popup-text)] transition-colors hover:bg-[var(--tab-popup-action-neutral-bg)]">{t('popup_description_regenerate')}</button>
              )}
            </div>
          )}
          <PageInfoCard title={currentPage.title} url={currentPage.url} description={currentPage.description} thumbnail={includeThumbnail ? currentPage.thumbnail : undefined} thumbnails={includeThumbnail ? currentPage.thumbnails : undefined} favicon={currentPage.favicon} onThumbnailChange={onThumbnailChange} />
          <div className="mt-3 border-t border-[var(--tab-popup-border)] pt-2.5">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label htmlFor="private-note" className="text-xs font-semibold text-[var(--tab-popup-text)]">
                {t('popup_private_note')}
              </label>
              <span className={`text-[11px] tabular-nums ${noteTooLong ? 'text-[var(--tab-message-danger-icon)]' : 'text-[var(--tab-popup-text-muted)]'}`}>
                {privateNoteLength} / {PRIVATE_NOTE_LIMIT}
              </span>
            </div>
            <textarea
              id="private-note"
              rows={2}
              value={privateNote}
              onChange={(event) => onPrivateNoteChange(event.target.value)}
              disabled={isSaving}
              autoComplete="off"
              spellCheck={false}
              aria-invalid={noteTooLong}
              aria-describedby={noteTooLong ? 'private-note-hint private-note-error' : 'private-note-hint'}
              className="block w-full resize-y rounded-xl border border-[var(--tab-popup-input-border)] bg-[var(--tab-popup-input-bg)] px-3 py-2 text-sm text-[var(--tab-popup-input-text)] focus:border-[var(--tab-popup-input-focus-border)] focus:outline-none focus:ring-2 focus:ring-[var(--tab-popup-input-focus-ring)] disabled:opacity-60"
            />
            <p id="private-note-hint" className="mt-1 text-[11px] leading-4 text-[var(--tab-popup-text-muted)]">
              {t('popup_private_note_hint')}
            </p>
            {noteTooLong && (
              <p id="private-note-error" role="alert" className="mt-1 text-xs text-[var(--tab-message-danger-icon)]">
                {t('page_notes_length')}
              </p>
            )}
          </div>
        </section>
      )}

      {/* AI 推荐标签 */}
      {recommendedTags.length > 0 && (
        <section className="rounded-xl border border-[var(--tab-popup-section-purple-border)] bg-gradient-to-br from-[var(--tab-popup-section-purple-from)] to-[var(--tab-popup-section-purple-to)] p-3.5 shadow-lg">
          <div className="mb-2.5 flex items-center justify-between">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--tab-popup-text)]">{t('ai_recommend_title')}</h2>
              <p className="mt-1 text-xs text-[var(--tab-popup-text-muted)]">{t('ai_recommend_desc')}</p>
            </div>
            <span className="rounded-full bg-[var(--tab-popup-section-purple-badge-bg)] px-2 py-0.5 text-xs font-medium text-[var(--tab-popup-section-purple-badge-text)]">{recommendedTags.length}</span>
          </div>
          <TagList tags={recommendedTags} selectedTags={selectedTags} onToggle={onToggleTag} theme={tagTheme} />
        </section>
      )}

      {/* 标签库 */}
      <section className="rounded-xl border border-[var(--tab-popup-section-emerald-border)] bg-gradient-to-br from-[var(--tab-popup-section-emerald-from)] to-[var(--tab-popup-section-emerald-to)] p-3.5 shadow-lg">
        <div className="mb-2.5 flex items-center justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--tab-popup-text)]">
              <svg className="h-4 w-4 text-[var(--tab-popup-section-emerald-icon)]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" /></svg>
              {t('tag_library')}
            </h2>
            <p className="mt-1 text-xs text-[var(--tab-popup-text-muted)]">{t('tag_library_desc')}</p>
          </div>
          <span className="rounded-full bg-[var(--tab-popup-section-emerald-badge-bg)] px-2 py-0.5 text-xs font-medium text-[var(--tab-popup-section-emerald-badge-text)]">{existingTags.length}</span>
        </div>
        <div className="scrollbar-thin scrollbar-thumb-[var(--tab-popup-border-strong)] scrollbar-track-transparent max-h-48 overflow-y-auto pr-1">
          {existingTags.length === 0 ? (
            <div className="flex items-center justify-center py-6"><p className="text-xs text-[var(--tab-popup-text-muted)]">{isLoading ? t('loading') : t('no_tags')}</p></div>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {existingTags.sort((a, b) => b.count - a.count).map((tag) => {
                const isSelected = selectedTags.includes(tag.name);
                return (
                  <button key={tag.id} onClick={() => onToggleTag(tag.name)} className={`inline-flex items-center rounded-lg px-2.5 py-1 text-xs font-medium transition-all duration-200 active:scale-95 ${getExistingTagClass(tagTheme, isSelected)}`}>
                    {tagTheme !== 'bw' && <span className="mr-1.5 h-1.5 w-1.5 flex-shrink-0 rounded-full" style={{ backgroundColor: tag.color || 'var(--tab-message-success-icon)' }} />}
                    <span className="max-w-[110px] truncate">{tag.name}</span>
                    {tag.count > 0 && <span className="ml-1 text-[10px] opacity-60">({tag.count})</span>}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* 保存耗时 */}
      {lastSaveDurationMs !== null && (
        <section className="rounded-xl border border-[var(--tab-popup-section-gray-border)] bg-[var(--tab-popup-section-gray-bg)] p-2.5 text-xs text-[var(--tab-popup-text-muted)] shadow-sm">
          {t('last_save_duration', (lastSaveDurationMs / 1000).toFixed(2))}
        </section>
      )}
    </>
  );
}
