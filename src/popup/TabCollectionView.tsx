import { useState } from 'react';
import { ArrowLeft, LoaderCircle } from 'lucide-react';
import { ErrorMessage } from '@/components/ErrorMessage';
import { SuccessMessage } from '@/components/SuccessMessage';
import { CollectionOptionsDialog } from '@/components/CollectionOptionsDialog';
import { CloseTabsConfirm } from './components/CloseTabsConfirm';
import { TabDraftRow } from './components/TabDraftRow';
import { TabGroupNotesPanel } from './components/TabGroupNotesPanel';
import { useTabCollectionState } from './hooks/useTabCollectionState';
import { useTabCollectionHandlers } from './hooks/useTabCollectionHandlers';
import { t } from '@/lib/i18n';
import { PRIVATE_NOTE_LIMIT } from '@/types/page-notes';
import type { BookmarkSiteConfig } from '@/types';

interface TabCollectionViewProps {
  config: BookmarkSiteConfig;
  onBack: () => void;
}

const secondary = 'rounded-lg border border-[color:var(--tab-border-strong)] bg-[color:var(--tab-surface)] px-3 py-2 text-xs font-medium hover:bg-[color:var(--tab-surface-muted)] disabled:opacity-40';
const primary = 'rounded-lg bg-[color:var(--tab-popup-success-from)] px-4 py-2 text-xs font-semibold text-[var(--tab-popup-success-text)] hover:opacity-90 disabled:opacity-40';

export function TabCollectionView({ config, onBack }: TabCollectionViewProps) {
  // 切换实例或密钥时，连同草稿、待重试项和未完成的请求一起隔离。密钥不作为组件键。
  const [connection, setConnection] = useState({ ...config, revision: 0 });
  if (config.apiUrl !== connection.apiUrl || config.apiKey !== connection.apiKey) {
    setConnection({ ...config, revision: connection.revision + 1 });
    return null;
  }
  return <TabCollectionSession key={connection.revision} config={config} onBack={onBack} />;
}

function TabCollectionSession({ config, onBack }: TabCollectionViewProps) {
  const state = useTabCollectionState(config);
  const handlers = useTabCollectionHandlers({ config, ...state });
  // 第一次打开已保存组时才挂载，切回当前窗口也保留阅读进度和未提交的编辑。
  const [view, setView] = useState<'initial' | 'saved' | 'current'>('initial');
  const saved = view === 'saved';
  const { groupStatus, isCollecting, selectedTabIds, tabs, groups, showCloseConfirm } = state;
  const { pendingNotes } = handlers;
  const pending = pendingNotes.length > 0;
  const locked = isCollecting || pending || showCloseConfirm;
  const canCreate = state.canCreate !== false;
  const canAddToGroup = state.canManage !== false && groupStatus === 'ready' && groups.some(group => !group.is_folder);
  const canCollect = canCreate || canAddToGroup;
  const canAnnotate = canCollect && groupStatus === 'ready' && state.canAppend !== false;
  const invalid = Array.from(state.noteDrafts).some(([id, text]) => selectedTabIds.has(id) &&
    ([...text.trim()].length > PRIVATE_NOTE_LIMIT || (!canAnnotate && !!text.trim())));
  const disabled = locked || !selectedTabIds.size || invalid || state.checkingPermissions;

  return (
    <div className="mv-glass-canvas popup-collection flex h-full w-[380px] flex-col overflow-hidden bg-[color:var(--tab-popup-bg)] text-[var(--tab-text)]">
      {state.showOptionsDialog && (
        <CollectionOptionsDialog
          tabCount={selectedTabIds.size} groups={groups} canCreate={canCreate} canAddToGroup={canAddToGroup}
          onConfirm={handlers.handleConfirmCollection} onCancel={() => state.setShowOptionsDialog(false)}
          onCreateFolder={handlers.handleCreateFolder}
        />
      )}
      <header className="mv-glass-bar flex shrink-0 items-center gap-3 border-b border-[color:var(--tab-border)] bg-[color:var(--tab-surface)] px-3 py-2">
        <button aria-label={t('popup_back')} disabled={isCollecting || pending} onClick={onBack} className="rounded-lg p-2 hover:bg-[color:var(--tab-surface-muted)] disabled:opacity-40">
          <ArrowLeft size={17} />
        </button>
        <div className="flex flex-1 gap-1 rounded-xl bg-[color:var(--tab-surface-muted)] p-1">
          {(['current', 'saved'] as const).map(mode => {
            const active = saved === (mode === 'saved');
            return (
              <button key={mode} disabled={locked} aria-pressed={active} onClick={() => setView(mode)}
                className={`flex-1 rounded-lg px-2 py-1.5 text-xs font-medium ${active ? 'bg-[color:var(--tab-surface)] shadow-sm' : 'text-[var(--tab-text-muted)]'}`}>
                {t(mode === 'saved' ? 'tab_collection_saved' : 'tab_collection_current')}
              </button>
            );
          })}
        </div>
      </header>
      {state.error && !pending && <ErrorMessage message={state.error} onDismiss={() => state.setError(null)} />}
      {state.successMessage && <SuccessMessage message={state.successMessage} onDismiss={() => state.setSuccessMessage(null)} />}
      {showCloseConfirm && (
        <CloseTabsConfirm collectedCount={state.collectedTabIds.length}
          onCloseTabs={() => handlers.handleCloseTabs(state.collectedTabIds)} onKeepTabs={handlers.handleKeepTabs} />
      )}
      {pending && (
        <section className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 text-xs">
          <h2 role="alert" className="text-sm font-semibold">{t('tab_collection_notes_pending')}</h2>
          <p className="leading-5 text-[var(--tab-text-muted)]">{t('tab_collection_pending_help')}</p>
          {pendingNotes.map(note => (
            <div key={note.tabId} className="space-y-1 rounded-xl border border-[color:var(--tab-border)] p-3">
              <p className="truncate font-medium">{tabs.find(tab => tab.id === note.tabId)?.title}</p>
              <p className="select-text whitespace-pre-wrap break-words">{note.content}</p>
              {!note.itemId && <p className="text-[var(--tab-text-muted)]">{t('tab_collection_unmatched')}</p>}
            </div>
          ))}
          <div className="flex justify-end gap-2">
            <button className={secondary} disabled={isCollecting} onClick={handlers.finishWithoutNotes}>{t('tab_collection_skip_notes')}</button>
            {pendingNotes.some(note => note.itemId) && (
              <button className={primary} disabled={isCollecting} onClick={handlers.retryPendingNotes}>{t('tab_collection_retry_notes')}</button>
            )}
          </div>
        </section>
      )}
      {!pending && !showCloseConfirm && (
        <main hidden={saved} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
          {state.isLoading ? <p className="text-sm">{t('tab_collection_loading')}</p> : !tabs.length ? (
            <p className="text-sm">{t('error_no_tabs_to_collect')}</p>
          ) : (
            <>
              <div className="flex items-center justify-between text-xs">
                <span className="text-[var(--tab-text-muted)]">{t('tab_collection_selected', String(selectedTabIds.size))} / {tabs.length}</span>
                <button disabled={locked} onClick={handlers.toggleAll} className="rounded-lg px-2 py-1 hover:bg-[color:var(--tab-surface-muted)]">
                  {t(selectedTabIds.size === tabs.length ? 'tab_collection_deselect_all' : 'tab_collection_select_all')}
                </button>
              </div>
              {!canCollect && groupStatus !== 'loading' && <p className="text-xs">{t('tab_collection_cannot_collect')}</p>}
              {canCollect && groupStatus === 'failed' && <p className="text-xs">{t('tab_collection_load_groups_failed')}</p>}
              <ul className="popup-tab-list space-y-2">
                {tabs.map(tab => (
                  <TabDraftRow key={tab.id} tab={tab} selected={selectedTabIds.has(tab.id)} disabled={locked}
                    canAnnotate={canAnnotate} draft={state.noteDrafts.get(tab.id) ?? ''}
                    onToggle={() => handlers.toggleTab(tab.id)} onDraft={text => state.setNoteDraft(tab.id, text)} />
                ))}
              </ul>
            </>
          )}
        </main>
      )}
      {!saved && !pending && !showCloseConfirm && canCollect && (
        <footer className="mv-glass-bar flex shrink-0 justify-end gap-2 border-t border-[color:var(--tab-border)] bg-[color:var(--tab-surface)] px-4 py-3">
          <button className={secondary} disabled={disabled} onClick={handlers.handleShowOptions}>{t('tab_collection_options')}</button>
          {canCreate && (
            <button className={`${primary} inline-flex items-center gap-2`} disabled={disabled} onClick={handlers.handleQuickCollect}>
              {isCollecting && <LoaderCircle size={14} className="animate-spin" />}
              {t(isCollecting ? 'tab_collection_collecting' : 'tab_collection_collect')}
            </button>
          )}
        </footer>
      )}
      {view !== 'initial' && (
        <section hidden={!saved} className="min-h-0 flex-1 overflow-y-auto p-4 text-sm">
          {groupStatus === 'loading' && <p role="status">{t('tab_collection_loading')}</p>}
          {groupStatus === 'forbidden' && <p>{t('tab_collection_no_read')}</p>}
          {groupStatus === 'failed' && <ErrorMessage message={t('tab_collection_load_groups_failed')} onRetry={state.reloadGroups} />}
          {groupStatus === 'ready' && <TabGroupNotesPanel config={config} groups={groups} canAppend={state.canAppend} canManage={state.canManage} />}
        </section>
      )}
    </div>
  );
}
