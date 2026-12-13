import { useState, useEffect } from 'react';
import { getCurrentWindowTabs } from '@/lib/services/tab-collection';
import { createTMarksClient, TMarksAPIError } from '@/lib/api';
import { hasPermission } from '@/lib/api/permissions';
import { t } from '@/lib/i18n';
import type { BookmarkSiteConfig } from '@/types';
import type { TMarksTabGroup } from '@/lib/api/tab-groups';

export interface TabInfo {
  id: number;
  title: string;
  url: string;
  favIconUrl?: string;
}

type GroupStatus = 'loading' | 'ready' | 'forbidden' | 'failed';

export function useTabCollectionState(config: BookmarkSiteConfig) {
  const [tabs, setTabs] = useState<TabInfo[]>([]);
  const [selectedTabIds, setSelectedTabIds] = useState<Set<number>>(new Set());
  const [isLoading, setIsLoading] = useState(true);
  const [isCollecting, setIsCollecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [showCloseConfirm, setShowCloseConfirm] = useState(false);
  const [collectedTabIds, setCollectedTabIds] = useState<number[]>([]);
  const [showOptionsDialog, setShowOptionsDialog] = useState(false);
  const [groups, setGroups] = useState<TMarksTabGroup[]>([]);
  const [groupStatus, setGroupStatus] = useState<GroupStatus>('loading');
  const [permissions, setPermissions] = useState<string[]>();
  const [checkingPermissions, setCheckingPermissions] = useState(true);
  const [reload, setReload] = useState(0);
  const [noteDrafts, setNoteDrafts] = useState(new Map<number, string>());

  // 同一网址可以打开多次，只在本次弹窗里按浏览器标签页 ID 保存草稿。
  const setNoteDraft = (tabId: number, text: string) => {
    setNoteDrafts(previous => {
      const drafts = new Map(previous);
      if (text) drafts.set(tabId, text);
      else drafts.delete(tabId);
      return drafts;
    });
  };

  useEffect(() => {
    let cancelled = false;
    getCurrentWindowTabs().then(allTabs => {
      if (cancelled) return;
      const validTabs = allTabs.flatMap(tab => tab.id !== undefined && tab.url && /^https?:\/\//i.test(tab.url)
        ? [{ id: tab.id, title: tab.title || tab.url, url: tab.url, favIconUrl: tab.favIconUrl }]
        : []);
      setTabs(validTabs);
      setSelectedTabIds(new Set(validTabs.map(tab => tab.id)));
    }).catch(() => {
      if (!cancelled) setError(t('tab_collection_load_failed'));
    }).finally(() => {
      if (!cancelled) setIsLoading(false);
    });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setGroupStatus('loading');
    setGroups([]);
    setCheckingPermissions(true);
    async function loadGroups() {
      const client = createTMarksClient({ baseUrl: config.apiUrl, apiKey: config.apiKey });
      // 自定义密钥可能没有 user.read，无法取得清单时仍允许主站判定权限。
      const me = await client.user.getMe().catch(() => undefined);
      if (cancelled) return;
      const granted = me?.data?.api_key?.permissions;
      setCheckingPermissions(false);
      setPermissions(granted);
      if (hasPermission(granted, 'tab_groups.read') === false) {
        setGroupStatus('forbidden');
        return;
      }
      const allGroups = await client.tabGroups.getAllTabGroups();
      if (cancelled) return;
      setGroups(allGroups);
      setGroupStatus('ready');
    }
    loadGroups().catch(err => {
      if (cancelled) return;
      setCheckingPermissions(false);
      setGroupStatus(err instanceof TMarksAPIError && err.status === 403 ? 'forbidden' : 'failed');
    });
    return () => { cancelled = true; };
  }, [config.apiUrl, config.apiKey, reload]);

  return {
    tabs, selectedTabIds, setSelectedTabIds, isLoading, isCollecting, setIsCollecting,
    error, setError, successMessage, setSuccessMessage, showCloseConfirm, setShowCloseConfirm,
    collectedTabIds, setCollectedTabIds, showOptionsDialog, setShowOptionsDialog,
    groups, setGroups, groupStatus, checkingPermissions, reloadGroups: () => setReload(value => value + 1),
    canCreate: hasPermission(permissions, 'tab_groups.create'),
    canAppend: hasPermission(permissions, 'tab_groups.note'),
    canManage: hasPermission(permissions, 'tab_groups.update'),
    noteDrafts, setNoteDraft,
  };
}
