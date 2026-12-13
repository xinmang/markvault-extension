/**
 * Tab Collection 事件处理 Hook
 */

import { useRef, useState } from 'react';
import type { CollectionOption } from '@/components/CollectionOptionsDialog';
import type { BookmarkSiteConfig, PendingTabNote } from '@/types';
import type { TMarksTabGroup } from '@/lib/api/tab-groups';
import type { TabInfo } from './useTabCollectionState';
import { collectCurrentWindowTabs, closeTabs, retryCollectedTabNotes } from '@/lib/services/tab-collection';
import { createTMarksClient } from '@/lib/api';
import { normalizeApiUrl } from '@/lib/constants/urls';
import { t } from '@/lib/i18n';

interface UseTabCollectionHandlersProps {
  config: BookmarkSiteConfig;
  tabs: TabInfo[];
  noteDrafts?: ReadonlyMap<number, string>;
  selectedTabIds: Set<number>;
  setSelectedTabIds: (ids: Set<number>) => void;
  setIsCollecting: (value: boolean) => void;
  setError: (error: string | null) => void;
  setSuccessMessage: (message: string | null) => void;
  setShowCloseConfirm: (show: boolean) => void;
  setCollectedTabIds: (ids: number[]) => void;
  setShowOptionsDialog: (show: boolean) => void;
  groups: TMarksTabGroup[];
  setGroups: (groups: TMarksTabGroup[]) => void;
}

export function useTabCollectionHandlers({
  config,
  tabs,
  noteDrafts,
  selectedTabIds,
  setSelectedTabIds,
  setIsCollecting,
  setError,
  setSuccessMessage,
  setShowCloseConfirm,
  setCollectedTabIds,
  setShowOptionsDialog,
  groups,
  setGroups,
}: UseTabCollectionHandlersProps) {
  const [pendingNotes, setPendingNotes] = useState<PendingTabNote[]>([]);
  // 同步锁也覆盖 React 尚未重新渲染时的双击和旧回调。
  const busy = useRef(false);
  const collected = useRef<{ config: BookmarkSiteConfig; notes: PendingTabNote[] } | null>(null);

  const toggleTab = (tabId: number) => {
    const newSelected = new Set(selectedTabIds);
    if (newSelected.has(tabId)) {
      newSelected.delete(tabId);
    } else {
      newSelected.add(tabId);
    }
    setSelectedTabIds(newSelected);
  };

  const toggleAll = () => {
    if (selectedTabIds.size === tabs.length) {
      setSelectedTabIds(new Set());
    } else {
      setSelectedTabIds(new Set(tabs.map((tab) => tab.id)));
    }
  };

  const handleCreateFolder = async (title: string): Promise<TMarksTabGroup> => {
    try {
      const client = createTMarksClient({
        baseUrl: normalizeApiUrl(config.apiUrl),
        apiKey: config.apiKey,
      });
      const response = await client.tabGroups.createFolder(title);
      const newFolder = response.data.tab_group;
      setGroups([...groups, newFolder]);
      return newFolder;
    } catch (err) {
      throw new Error(err instanceof Error ? err.message : t('tab_collection_create_folder_failed'));
    }
  };

  const canCollect = () => {
    if (busy.current || collected.current) return false;
    if (!selectedTabIds.size) {
      setError(t('tab_collection_select_at_least_one'));
      return false;
    }
    return true;
  };

  const updatePending = (notes: PendingTabNote[], message?: string) => {
    collected.current = { config: collected.current?.config ?? config, notes };
    setPendingNotes(notes);
    setError(notes.length ? t('tab_collection_notes_pending') : null);
    setSuccessMessage(notes.length ? null : message || t('tab_collection_success'));
    setShowCloseConfirm(!notes.length);
  };

  const collect = async (option?: CollectionOption) => {
    if (!canCollect()) return;
    busy.current = true;
    if (option) setShowOptionsDialog(false);
    setIsCollecting(true);
    setError(null);
    try {
      const options = noteDrafts?.size ? {
        ...option,
        mode: option?.mode ?? 'new',
        noteDrafts,
        displayedUrls: new Map(tabs.map(tab => [tab.id, tab.url])),
      } : option;
      const result = await collectCurrentWindowTabs(config, selectedTabIds, options);
      if (!result.success) {
        setError(result.error || t('tab_collection_failed'));
        return;
      }
      setCollectedTabIds(result.collectedTabIds ?? Array.from(selectedTabIds));
      updatePending(result.pendingNotes ?? [], result.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('tab_collection_failed'));
    } finally {
      busy.current = false;
      setIsCollecting(false);
    }
  };

  const handleQuickCollect = () => collect();
  const handleConfirmCollection = (option: CollectionOption) => collect(option);
  const handleShowOptions = () => {
    if (canCollect()) setShowOptionsDialog(true);
  };

  const retryPendingNotes = async () => {
    const batch = collected.current;
    if (busy.current || !batch?.notes.some(note => note.itemId)) return;
    busy.current = true;
    setIsCollecting(true);
    setError(null);
    try {
      updatePending(await retryCollectedTabNotes(batch.config, batch.notes));
    } catch {
      setError(t('tab_collection_notes_pending'));
    } finally {
      busy.current = false;
      setIsCollecting(false);
    }
  };

  const finishWithoutNotes = () => {
    if (!busy.current && collected.current?.notes.length) updatePending([]);
  };

  const handleCloseTabs = async (collectedTabIds: number[]) => {
    if (busy.current || collected.current?.notes.length) return;
    try {
      await closeTabs(collectedTabIds);
      window.close();
    } catch (err) {
      setError(t('tab_collection_close_tabs_failed'));
    }
  };

  const handleKeepTabs = () => {
    if (busy.current || collected.current?.notes.length) return;
    setShowCloseConfirm(false);
    setCollectedTabIds([]);
    window.close();
  };

  return {
    pendingNotes,
    retryPendingNotes,
    finishWithoutNotes,
    toggleTab,
    toggleAll,
    handleCreateFolder,
    handleQuickCollect,
    handleShowOptions,
    handleConfirmCollection,
    handleCloseTabs,
    handleKeepTabs,
  };
}
