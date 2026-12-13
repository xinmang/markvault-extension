/**
 * Tab Collection Service
 * Handles OneTab-like tab collection functionality
 */

import { db } from '@/lib/db';
import { createTMarksClient } from '@/lib/api';
import { logger } from '@/lib/utils/logger';
import type { BookmarkSiteConfig, PendingTabNote, TabGroupInput, TabGroupResult } from '@/types';
import { notifyMarkVaultChanged } from '@/lib/utils/markvault-events';
import {
  matchTabNotes, prepareTabNotes, snapshotGroup, writeTabNotes,
  type CollectedTab, type CollectionDrafts,
} from './collected-tab-notes';
import { EXTERNAL_SERVICES, normalizeApiUrl } from '@/lib/constants/urls';
import { t } from '@/lib/i18n';

/**
 * Get all tabs in the current window
 */
export async function getCurrentWindowTabs(): Promise<chrome.tabs.Tab[]> {
  return new Promise((resolve) => {
    chrome.tabs.query({ currentWindow: true }, (tabs) => {
      resolve(tabs);
    });
  });
}

/**
 * Close tabs by IDs
 */
export async function closeTabs(tabIds: number[]): Promise<void> {
  return new Promise((resolve) => {
    chrome.tabs.remove(tabIds, () => {
      resolve();
    });
  });
}

/**
 * Generate favicon URL using Google Favicon API
 */
function getFaviconUrl(url: string): string {
  if (!url || typeof url !== 'string') {
    return '';
  }

  try {
    const urlObj = new URL(url);
    return `${EXTERNAL_SERVICES.GOOGLE_FAVICON}?domain=${urlObj.hostname}&sz=32`;
  } catch (error) {
    return '';
  }
}

/**
 * Collection options for tab collection
 */
export interface CollectionOptions extends CollectionDrafts {
  mode: 'new' | 'existing' | 'folder';
  targetId?: string; // Group ID for 'existing' mode, or parent folder ID for 'folder' mode
  title?: string; // Optional title for new group
}

/**
 * Collect selected tabs in current window and save to TMarks
 */
export async function collectCurrentWindowTabs(
  config: BookmarkSiteConfig,
  selectedTabIds?: Set<number>,
  options?: CollectionOptions
): Promise<TabGroupResult> {
  try {
    // Get all tabs in current window
    const tabs = await getCurrentWindowTabs();

    // 与弹窗列表保持一致，关闭确认也只使用实际收集的标签页。
    const validTabs: CollectedTab[] = [];
    for (const { id, url, title, pendingUrl } of tabs) {
      if (id === undefined || !url || !/^https?:\/\//i.test(url)) continue;
      if (selectedTabIds?.size && !selectedTabIds.has(id)) continue;
      validTabs.push({ id, url, title: title || 'Untitled', pendingUrl });
    }

    const notes = prepareTabNotes(validTabs, selectedTabIds, options);
    if (validTabs.length === 0) {
      return {
        success: false,
        error: t('error_no_tabs_to_collect'),
      };
    }

    const items = validTabs.map(({ title, url }) => ({ title, url, favicon: getFaviconUrl(url) }));
    const collectedTabIds = validTabs.map(tab => tab.id);
    const collectionMode = options?.mode || 'new';
    let localGroupId: number | undefined;
    try {
      const { tabGroups } = createTMarksClient({
        baseUrl: normalizeApiUrl(config.apiUrl),
        apiKey: config.apiKey,
      });
      let groupId: string | undefined;
      let message: string;
      let targets = notes;
      if (collectionMode === 'existing' && options?.targetId) {
        groupId = options.targetId;
        const before = notes.length
          ? snapshotGroup(groupId, (await tabGroups.getTabGroup(groupId)).data.tab_group)
          : undefined;
        const response = await tabGroups.addItemsToGroup(groupId, { items });
        if (before && response?.data?.added_count === items.length) {
          const data = response.data;
          targets = matchTabNotes(notes, validTabs, groupId, data.items, data.total_items, before);
        }
        message = t('msg_tabs_added_to_group', String(items.length));
      } else {
        const input: TabGroupInput = {
          title: options?.title,
          parent_id: collectionMode === 'folder' ? options?.targetId : null,
          items,
        };
        // 带备注时只缓存已确认的组，避免失败后后台另行同步一份没有备注的组。
        if (!notes.length) localGroupId = await saveTabGroupLocally(input);
        const group = (await tabGroups.createTabGroup(input))?.data?.tab_group;
        groupId = group?.id || localGroupId?.toString();
        if (notes.length && group?.id) {
          targets = matchTabNotes(notes, validTabs, group.id, group.items, group.item_count);
        }
        try {
          if (localGroupId !== undefined) {
            await db.tabGroups.update(localGroupId, { remoteId: group?.id });
          } else if (group?.id) {
            await saveTabGroupLocally(input, group.id);
          }
        } catch {
          // 主站已建组，缓存失败不能触发重复收集。
          logger.error('[TabCollection] 更新本地组缓存失败');
        }
        const modeText = collectionMode === 'folder' ? t('msg_to_folder') : '';
        message = t('msg_tabs_collected', [String(items.length), modeText]);
      }

      const pendingNotes = await writeTabNotes(tabGroups, targets);
      await notifyMarkVaultChanged(config.apiUrl);
      return {
        success: true, groupId, message, collectedTabIds,
        ...(pendingNotes.length && { pendingNotes }),
      };
    } catch (error: any) {
      const errorCode = error?.code || '';
      const errorStatus = error?.status || 0;
      const errorMessage = error?.message || '';
      logger.error('[TabCollection] 同步标签页失败', { code: errorCode, status: errorStatus });

      // 判断是否是认证相关错误
      const isAuthError =
        errorCode === 'INVALID_API_KEY' ||
        errorCode === 'MISSING_API_KEY' ||
        errorCode === 'INSUFFICIENT_PERMISSIONS' ||
        errorStatus === 401 ||
        errorStatus === 403 ||
        errorMessage.includes('auth') ||
        errorMessage.includes('API Key');

      // 判断是否是真正的网络错误
      const isNetworkError =
        (errorCode === 'NETWORK_ERROR' || errorStatus === 0) &&
        !isAuthError &&
        (errorMessage.includes('Network') ||
          errorMessage.includes('network') ||
          errorMessage.includes('connect'));

      if (isNetworkError && localGroupId !== undefined) {
        return {
          success: true,
          groupId: localGroupId.toString(),
          collectedTabIds,
          offline: true,
          message: t('msg_tabs_offline_saved', String(validTabs.length)),
        };
      }

      // 认证错误或其他错误，返回失败并显示具体错误信息
      let friendlyMessage: string;
      if (errorStatus === 401 || errorCode === 'INVALID_API_KEY' || errorCode === 'MISSING_API_KEY') {
        friendlyMessage = t('error_auth_failed');
      } else if (errorStatus === 403 || errorCode === 'INSUFFICIENT_PERMISSIONS') {
        friendlyMessage = t('error_permission_denied');
      } else if (errorStatus === 429 || errorCode === 'RATE_LIMIT_EXCEEDED') {
        friendlyMessage = t('error_rate_limit');
      } else if (errorStatus >= 500) {
        friendlyMessage = t('error_server_error');
      } else {
        friendlyMessage = errorMessage || t('error_save_collection_failed');
      }

      return {
        success: false,
        error: friendlyMessage,
      };
    }
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : t('error_collect_tabs_failed');
    return {
      success: false,
      error: errorMessage,
    };
  }
}

/** 只重试明确关联到已收集项的备注，不再查询浏览器或重发建组请求。 */
export async function retryCollectedTabNotes(config: BookmarkSiteConfig, notes: PendingTabNote[]) {
  if (!notes.some(note => note.itemId)) return notes;
  const { tabGroups } = createTMarksClient({
    baseUrl: normalizeApiUrl(config.apiUrl),
    apiKey: config.apiKey,
  });
  const pending = await writeTabNotes(tabGroups, notes);
  if (pending.length < notes.length) await notifyMarkVaultChanged(config.apiUrl);
  return pending;
}

/**
 * Save tab group to local database
 */
async function saveTabGroupLocally(input: TabGroupInput, remoteId?: string): Promise<number> {
  const now = Date.now();

  // Generate default title if not provided
  const title = input.title || new Date().toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).replace(/\//g, '-');

  // Insert tab group
  const groupId = await db.tabGroups.add({
    ...(remoteId && { remoteId }),
    title,
    createdAt: now,
  });

  // Insert tab group items
  const items = input.items.map((item, index) => ({
    groupId: groupId as number,
    title: item.title,
    url: item.url,
    favicon: item.favicon,
    position: index,
    createdAt: now,
  }));

  await db.tabGroupItems.bulkPut(items);

  return groupId as number;
}

/**
 * Restore tabs from a tab group
 */
export async function restoreTabGroup(groupId: number, inNewWindow: boolean = true): Promise<void> {
  try {
    // Get tab group items from local database
    const items = await db.tabGroupItems
      .where('groupId')
      .equals(groupId)
      .sortBy('position');

    if (items.length === 0) {
      throw new Error(t('error_tab_group_empty'));
    }

    const urls = items.map((item) => item.url);

    if (inNewWindow) {
      // Create new window with all tabs
      chrome.windows.create({
        url: urls,
        focused: true,
      });
    } else {
      // Open tabs in current window
      for (const url of urls) {
        chrome.tabs.create({ url, active: false });
      }
    }
  } catch (error) {
    throw error;
  }
}

/**
 * Sync pending tab groups that were saved offline
 */
export async function syncPendingTabGroups(config: BookmarkSiteConfig): Promise<number> {
  try {
    // Find tab groups without remoteId (not synced)
    const pendingGroups = await db.tabGroups
      .filter((group) => !group.remoteId)
      .toArray();

    if (pendingGroups.length === 0) {
      return 0;
    }

    const client = createTMarksClient({
      baseUrl: normalizeApiUrl(config.apiUrl),
      apiKey: config.apiKey,
    });

    let synced = 0;

    for (const group of pendingGroups) {
      try {
        // Get items for this group
        const items = await db.tabGroupItems
          .where('groupId')
          .equals(group.id!)
          .sortBy('position');

        if (items.length === 0) {
          continue;
        }

        // Create tab group on server
        const response = await client.tabGroups.createTabGroup({
          title: group.title,
          items: items.map((item) => ({
            title: item.title,
            url: item.url,
            favicon: item.favicon,
          })),
        });

        // Update local record with remote ID
        await db.tabGroups.update(group.id!, {
          remoteId: response?.data?.tab_group?.id,
        });

        synced++;
      } catch (error) {
        // Skip this group and continue with others
        logger.error('[TabCollection] Failed to sync group:', group.id, error);
      }
    }

    return synced;
  } catch (error) {
    logger.error('[TabCollection] syncPendingTabGroups error:', error);
    return 0;
  }
}

