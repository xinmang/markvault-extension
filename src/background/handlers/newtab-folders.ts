/**
 * NewTab 文件夹相关处理器
 */

import type { Message, MessageResponse } from '@/types';
import { ensureNewtabRootFolder } from '../services/newtab-folder';
import { importAllBookmarksToNewtab } from '../services/bookmark-collector';

/**
 * 保存到 NewTab
 */
export async function handleSaveToNewtab(message: Message): Promise<MessageResponse> {
  const payload = message.payload as {
    url: string;
    title?: string;
    parentBookmarkId?: string;
  };
  const url = payload?.url;
  const title = payload?.title || payload?.url || 'Untitled';
  if (!url) {
    throw new Error('Missing url');
  }

  const rootResult = await ensureNewtabRootFolder();
  if (!rootResult) {
    throw new Error('NewTab root folder not found');
  }
  const rootId = rootResult.id;

  const parentId = payload.parentBookmarkId || rootId;

  const created = await chrome.bookmarks.create({ parentId, title, url });
  return {
    success: true,
    data: { id: created.id },
  };
}

/**
 * 导入所有书签到 NewTab
 */
export async function handleImportAllBookmarksToNewtab(): Promise<MessageResponse> {
  const newtabRootResult = await ensureNewtabRootFolder();
  if (!newtabRootResult) {
    throw new Error('NewTab root folder not found');
  }
  const newtabRootId = newtabRootResult.id;

  const importInfo = await importAllBookmarksToNewtab(newtabRootId);

  return {
    success: true,
    data: {
      importFolderId: importInfo.importFolderId,
      folderTitle: importInfo.folderTitle,
      counts: importInfo.counts,
    },
  };
}

export interface NewTabImportResult {
  importedCount: number;
  skippedCount: number;
  failedCount: number;
  totalCount: number;
  errors: string[];
  createdFolders: string[];
  folderCount: number;
}

interface LocalBookmark {
  url: string;
  title: string;
  folder?: string;
}

// 浏览器保存网址时会规范化域名、末尾斜杠等，保留路径、查询参数和锚点。
function bookmarkKey(url: string): string {
  try {
    return new URL(url).href;
  } catch {
    return url;
  }
}

/** 只写入新标签页使用的浏览器书签文件夹。 */
export async function handleImportUrlsToNewtab(message: Message): Promise<MessageResponse<NewTabImportResult>> {
  const payload = message.payload as {
    bookmarks: LocalBookmark[];
    options?: { skipDuplicates?: boolean };
  };
  if (!Array.isArray(payload?.bookmarks) || !payload.bookmarks.length) {
    throw new Error('No bookmarks to import');
  }

  const root = await ensureNewtabRootFolder();
  if (!root) throw new Error('NewTab root folder not found');

  const children = await chrome.bookmarks.getChildren(root.id);
  const existingFolders = new Map(children.filter(child => !child.url).map(child => [child.title.toLowerCase(), child.id]));
  const groups = new Map<string, { title: string; bookmarks: LocalBookmark[] }>();
  for (const bookmark of payload.bookmarks) {
    const title = bookmark.folder?.trim() || '未分类';
    const key = title.toLowerCase();
    const group = groups.get(key) ?? { title, bookmarks: [] };
    group.bookmarks.push(bookmark);
    groups.set(key, group);
  }

  const skipDuplicates = payload.options?.skipDuplicates ?? true;
  let importedCount = 0;
  let skippedCount = 0;
  const errors: string[] = [];
  const createdFolders: string[] = [];
  const recordError = (item: string, error: unknown) => {
    if (errors.length < 10) errors.push(item + ': ' + (error instanceof Error ? error.message : String(error)));
  };

  for (const [key, { title, bookmarks }] of groups) {
    let folderId = existingFolders.get(key);
    const seen = new Set<string>();
    try {
      if (!folderId) {
        const folder = await chrome.bookmarks.create({ parentId: root.id, title });
        folderId = folder.id;
        createdFolders.push(title);
      } else if (skipDuplicates) {
        for (const child of await chrome.bookmarks.getChildren(folderId)) {
          if (child.url) seen.add(bookmarkKey(child.url));
        }
      }
    } catch (error) {
      recordError(title, error);
      continue;
    }

    for (const bookmark of bookmarks) {
      const url = bookmark.url.trim();
      const urlKey = bookmarkKey(url);
      if (skipDuplicates && seen.has(urlKey)) {
        skippedCount++;
        continue;
      }
      try {
        if (!url) throw new Error('Missing url');
        await chrome.bookmarks.create({ parentId: folderId, title: bookmark.title?.trim() || url, url });
        if (skipDuplicates) seen.add(urlKey);
        importedCount++;
      } catch (error) {
        recordError(url || bookmark.title, error);
      }
    }
  }

  // 文件夹失败会影响整组书签，错误摘要的条数不能用作失败数。
  const totalCount = payload.bookmarks.length;
  return {
    success: true,
    data: {
      importedCount,
      skippedCount,
      failedCount: totalCount - importedCount - skippedCount,
      totalCount,
      errors,
      createdFolders,
      folderCount: groups.size,
    },
  };
}

export async function handleGetNewtabFolders(): Promise<MessageResponse> {
  const rootResult = await ensureNewtabRootFolder();
  if (!rootResult) {
    throw new Error('NewTab root folder not found');
  }
  const rootId = rootResult.id;

  const rootFolder = (await chrome.bookmarks.get(rootId))?.[0];
  if (!rootFolder) {
    throw new Error('NewTab root folder not found');
  }

  type FolderNode = {
    id: string;
    title: string;
    parentId: string | null;
    path: string;
  };
  const folders: FolderNode[] = [];

  const queue: Array<{
    node: chrome.bookmarks.BookmarkTreeNode;
    parentId: string | null;
    pathPrefix: string;
  }> = [{ node: rootFolder, parentId: null, pathPrefix: '' }];

  while (queue.length > 0 && folders.length < 200) {
    const { node, parentId, pathPrefix } = queue.shift()!;

    const currentPath = pathPrefix ? `${pathPrefix}/${node.title}` : node.title;
    folders.push({ id: node.id, title: node.title, parentId, path: currentPath });

    const children = await chrome.bookmarks.getChildren(node.id);
    const childFolders = children.filter((c) => !c.url);
    for (const child of childFolders) {
      if (folders.length + queue.length >= 200) break;
      queue.push({ node: child, parentId: node.id, pathPrefix: currentPath });
    }
  }

  return {
    success: true,
    data: { rootId: rootFolder.id, folders },
  };
}
