/**
 * TMarks API - 书签模块
 * 所有书签相关的 API 操作
 */

import type { NoteText } from '@/types/page-notes';
import { TMarksAPIError, TMarksClient } from './client';
import {
  getBookmarkUrlCandidateQuery,
  normalizeBookmarkUrlForMatch,
} from '@/lib/utils/bookmark-url';
import type {
  PaginationMeta,
  GetBookmarksParams,
  GetBookmarksResponse,
  CreateBookmarkInput,
  CreateBookmarkResponse,
  GetBookmarkResponse,
  UpdateBookmarkInput,
  TMarksBookmark,
} from './types';

export class BookmarksAPI extends TMarksClient {
  private readonly pendingMatches = new Map<string, Promise<TMarksBookmark | null>>();

  /**
   * 获取书签列表
   * GET /api/tab/bookmarks
   */
  async getBookmarks(params?: GetBookmarksParams): Promise<GetBookmarksResponse> {
    return this.get<GetBookmarksResponse>('/tab/bookmarks', params);
  }

  /**
   * 按页面匹配键检查书签是否存在。
   *
   * 先用原始网址精确查询，未命中时按规范化网址、站点或主题 ID 分页查找。
   */
  async findMatchingBookmark(url: string): Promise<TMarksBookmark | null> {
    const normalizedUrl = normalizeBookmarkUrlForMatch(url);
    if (!normalizedUrl) {
      return null;
    }

    // 工具栏、内容脚本就绪和标签页加载完成可能同时触发，复用进行中的查询。
    const pending = this.pendingMatches.get(normalizedUrl);
    if (pending) return pending;
    const search = this.searchForMatch(url.trim(), normalizedUrl)
      .finally(() => this.pendingMatches.delete(normalizedUrl));
    this.pendingMatches.set(normalizedUrl, search);
    return search;
  }

  async hasMatchingUrl(url: string): Promise<boolean> {
    return Boolean(await this.findMatchingBookmark(url));
  }

  private async searchForMatch(url: string, normalizedUrl: string): Promise<TMarksBookmark | null> {
    const matches = (bookmark: TMarksBookmark) => Boolean(bookmark?.id) && !bookmark.deleted_at
      && typeof bookmark.url === 'string' && normalizeBookmarkUrlForMatch(bookmark.url) === normalizedUrl;

    try {
      const response = await this.get<{ data: { exists: boolean; bookmark?: TMarksBookmark } }>(
        '/tab/bookmarks/check-url', { url }
      );
      const data = response?.data;
      if (data?.exists === true && data.bookmark && matches(data.bookmark)) return data.bookmark;
    } catch (error) {
      // 仅在旧服务缺少此接口时回退，避免鉴权、限流或网络故障触发更多请求。
      if (!(error instanceof TMarksAPIError) || ![404, 405, 501].includes(error.status)
        || error.isAuthError() || error.isRateLimitError()) {
        throw error;
      }
    }

    const candidateQuery = getBookmarkUrlCandidateQuery(normalizedUrl);
    const queries = Array.from(
      new Set([normalizedUrl.slice(0, 500), candidateQuery].filter((query): query is string => Boolean(query)))
    );

    for (const keyword of queries) {
      let cursor: string | undefined;

      do {
        const response = await this.getBookmarks({
          keyword,
          page_size: 200,
          page_cursor: cursor,
        });
        const bookmarks = response?.data?.bookmarks ?? [];

        const match = bookmarks.find(matches);
        if (match) return match;

        cursor = response?.data?.meta?.has_more
          ? response.data.meta.next_cursor ?? undefined
          : undefined;
      } while (cursor);
    }

    return null;
  }

  /** 仅追加权限的密钥只能读回新备注的 ID。 */
  async createNote(bookmarkId: string, content: string): Promise<void> {
    const response = await this.post<{ data: { note: { id: string } } }>(
      `/tab/bookmarks/${encodeURIComponent(bookmarkId)}/notes`, { content }
    );
    if (!response?.data?.note?.id) throw new Error('page_notes_write_failed');
  }

  async updateNote(id: string, fields: { content: string } | { is_pinned: boolean }): Promise<void> {
    await this.patch(`/tab/notes/${encodeURIComponent(id)}`, fields);
  }

  async deleteNote(id: string): Promise<void> {
    await this.delete(`/tab/notes/${encodeURIComponent(id)}`);
  }

  async getNotes(bookmarkId: string, cursor?: string) {
    const response = await this.get<{ data: { notes: NoteText[]; meta: PaginationMeta } }>(
      `/tab/bookmarks/${encodeURIComponent(bookmarkId)}/notes`, { page_size: 50, page_cursor: cursor }
    );
    return response.data;
  }

  /**
   * 创建单个书签
   * POST /api/tab/bookmarks
   */
  async createBookmark(input: CreateBookmarkInput): Promise<CreateBookmarkResponse> {
    return this.post<CreateBookmarkResponse>('/tab/bookmarks', input);
  }

  /**
   * 获取单个书签
   * GET /api/tab/bookmarks/:id
   */
  async getBookmark(id: string): Promise<GetBookmarkResponse> {
    return this.get<GetBookmarkResponse>(`/tab/bookmarks/${id}`);
  }

  /**
   * 更新单个书签
   * PATCH /api/tab/bookmarks/:id
   */
  async updateBookmark(
    id: string,
    input: UpdateBookmarkInput
  ): Promise<CreateBookmarkResponse> {
    return this.patch<CreateBookmarkResponse>(`/tab/bookmarks/${id}`, input);
  }

  /**
   * 删除单个书签
   * DELETE /api/tab/bookmarks/:id
   */
  async deleteBookmark(id: string): Promise<void> {
    return this.delete<void>(`/tab/bookmarks/${encodeURIComponent(id)}`);
  }

  /**
   * 软删除书签（移入回收站）
   * MarkVault 的普通删除即移入回收站，永久删除有独立接口。
   */
  async trashBookmark(id: string): Promise<void> {
    return this.deleteBookmark(id);
  }

  /**
   * 从回收站恢复书签
   * PATCH /api/tab/bookmarks/:id/restore
   */
  async restoreBookmark(id: string): Promise<CreateBookmarkResponse> {
    return this.patch<CreateBookmarkResponse>(`/tab/bookmarks/${id}/restore`, {});
  }

  /**
   * 永久删除书签（从回收站彻底删除）
   * DELETE /api/tab/bookmarks/:id/permanent
   */
  async permanentDeleteBookmark(id: string): Promise<void> {
    return this.delete<void>(`/tab/bookmarks/${id}/permanent`);
  }

  /**
   * 获取回收站书签列表
   * GET /api/tab/bookmarks/trash
   */
  async getTrashBookmarks(params?: Omit<GetBookmarksParams, 'trashed'>): Promise<GetBookmarksResponse> {
    return this.get<GetBookmarksResponse>('/tab/bookmarks/trash', params);
  }

  /**
   * 清空回收站
   * DELETE /api/tab/bookmarks/trash/empty
   */
  async emptyTrash(): Promise<{ message: string; count: number }> {
    return this.delete<{ message: string; count: number }>('/tab/bookmarks/trash/empty');
  }

  
  // ============ 辅助方法 ============

  /**
   * 获取所有书签（自动分页）
   */
  async getAllBookmarks(params?: Omit<GetBookmarksParams, 'page_cursor'>): Promise<TMarksBookmark[]> {
    const allBookmarks: TMarksBookmark[] = [];
    let cursor: string | null = null;

    do {
      const response = await this.getBookmarks({
        ...params,
        page_cursor: cursor || undefined,
        page_size: params?.page_size || 100,
      });

      if (response?.data?.bookmarks && Array.isArray(response.data.bookmarks)) {
        allBookmarks.push(...response.data.bookmarks);
      }
      cursor = response?.data?.meta?.next_cursor || null;
    } while (cursor);

    return allBookmarks;
  }

  /**
   * 按标签获取书签
   */
  async getBookmarksByTags(tagIds: string[], params?: Omit<GetBookmarksParams, 'tags'>): Promise<GetBookmarksResponse> {
    return this.getBookmarks({
      ...params,
      tags: tagIds.join(','),
    });
  }

  /**
   * 搜索书签
   */
  async searchBookmarks(keyword: string, params?: Omit<GetBookmarksParams, 'keyword'>): Promise<GetBookmarksResponse> {
    return this.getBookmarks({
      ...params,
      keyword,
    });
  }

  /**
   * 获取置顶书签
   */
  async getPinnedBookmarks(params?: Omit<GetBookmarksParams, 'pinned'>): Promise<GetBookmarksResponse> {
    return this.getBookmarks({
      ...params,
      pinned: true,
    });
  }

  /**
   * 获取已归档书签
   */
  async getArchivedBookmarks(params?: Omit<GetBookmarksParams, 'archived'>): Promise<GetBookmarksResponse> {
    return this.getBookmarks({
      ...params,
      archived: true,
    });
  }

  /**
   * 置顶书签
   */
  async pinBookmark(id: string): Promise<CreateBookmarkResponse> {
    const result = await this.updateBookmark(id, { is_pinned: true });
    // 通知 NewTab 页面刷新置顶书签
    this.notifyPinnedBookmarksChanged();
    return result;
  }

  /**
   * 取消置顶书签
   */
  async unpinBookmark(id: string): Promise<CreateBookmarkResponse> {
    const result = await this.updateBookmark(id, { is_pinned: false });
    // 通知 NewTab 页面刷新置顶书签
    this.notifyPinnedBookmarksChanged();
    return result;
  }

  /**
   * 通知 NewTab 页面刷新置顶书签
   */
  private notifyPinnedBookmarksChanged(): void {
    try {
      chrome.runtime.sendMessage({
        type: 'REFRESH_PINNED_BOOKMARKS',
        payload: { timestamp: Date.now() }
      }).catch(() => {
        // 忽略错误，可能在非扩展环境中
      });
    } catch (error) {
      // 忽略错误
    }
  }

  /**
   * 归档书签
   */
  async archiveBookmark(id: string): Promise<CreateBookmarkResponse> {
    return this.updateBookmark(id, { is_archived: true });
  }

  /**
   * 取消归档书签
   */
  async unarchiveBookmark(id: string): Promise<CreateBookmarkResponse> {
    return this.updateBookmark(id, { is_archived: false });
  }

  /**
   * 批量更新置顶书签排序
   * POST /api/tab/bookmarks/reorder-pinned
   */
  async reorderPinnedBookmarks(bookmarkIds: string[]): Promise<{ message: string; count: number }> {
    return this.post<{ message: string; count: number }>('/tab/bookmarks/reorder-pinned', {
      bookmark_ids: bookmarkIds,
    });
  }

  /**
   * 记录书签点击
   * POST /api/tab/bookmarks/:id/click
   */
  async recordClick(id: string): Promise<{ message: string; clicked_at: string }> {
    return this.post<{ message: string; clicked_at: string }>(`/tab/bookmarks/${id}/click`, {});
  }

  /**
   * 批量创建书签
   * POST /api/tab/bookmarks/batch
   */
  async batchCreateBookmarks(bookmarks: CreateBookmarkInput[]) {
    return this.post<{
      data: {
        success: number;
        failed: number;
        skipped: number;
        total: number;
        errors?: Array<{ index: number; url: string; error: string }>;
        created_bookmarks: Array<{ id: string; url: string; title: string }>;
      };
    }>('/tab/bookmarks/batch', { bookmarks });
  }
}
