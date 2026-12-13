/**
 * TMarks API - 标签页组模块
 * 所有标签页组相关的 API 操作
 */

import { noteContent } from '@/lib/services/page-notes';
import type { NoteText } from '@/types/page-notes';
import { TMarksClient } from './client';

// ============ Request/Response Types ============

export interface TMarksTabGroup {
  id: string;
  user_id: string;
  title: string;
  parent_id: string | null;
  is_folder: number;
  created_at: string;
  updated_at: string;
  items?: TMarksTabGroupItem[];
  item_count?: number;
}

export interface TMarksTabGroupItem {
  id: string;
  group_id: string;
  title: string;
  url: string;
  favicon: string | null;
  position: number;
  created_at: string;
  notes?: NoteText[];
  note_count?: number;
}

export interface CreateTabGroupInput {
  title?: string;
  parent_id?: string | null;
  is_folder?: boolean;
  items?: Array<{
    title: string;
    url: string;
    favicon?: string;
  }>;
  [key: string]: unknown; // 允许额外的字段
}

export interface AddItemsToGroupInput {
  items: Array<{
    title: string;
    url: string;
    favicon?: string;
  }>;
  [key: string]: unknown; // 允许额外的字段
}

export interface AddItemsToGroupResponse {
  data: {
    message: string;
    added_count: number;
    total_items?: number;
    items?: TMarksTabGroupItem[];
  };
}

export interface UpdateTabGroupInput {
  title?: string;
  [key: string]: unknown; // 允许额外的字段
}

export interface GetTabGroupsParams {
  page_size?: number;
  page_cursor?: string;
}

export interface GetTabGroupsResponse {
  data: {
    tab_groups: TMarksTabGroup[];
    meta: {
      page_size: number;
      count: number;
      next_cursor: string | null;
      has_more: boolean;
    };
  };
}

export interface CreateTabGroupResponse {
  data: {
    tab_group: TMarksTabGroup;
  };
}

export interface GetTabGroupResponse {
  data: {
    tab_group: TMarksTabGroup;
  };
}

type NoteWriteResponse = { data: { note: { id: string } } };
type NotePage = { notes: NoteText[]; meta: { has_more: boolean; next_cursor?: string | null } };

function pathId(id: string): string {
  if (typeof id !== 'string' || !id.trim() || id === '.' || id === '..') throw new Error('page_notes_stale');
  return encodeURIComponent(id);
}

/** 预览和全文只保留展示字段，避免透传密钥名称等来源信息。 */
function noteText(note: NoteText): NoteText {
  if (typeof note?.id !== 'string' || !note.id.trim() || typeof note.content !== 'string' ||
      !note.content.trim() || typeof note.is_pinned !== 'boolean') {
    throw new Error('page_notes_stale');
  }
  const { id, content, is_pinned, truncated, source, created_at } = note;
  return {
    id, content, is_pinned,
    ...(truncated === true && { truncated }),
    ...((source === 'user' || source === 'agent') && { source }),
    ...(typeof created_at === 'string' && { created_at }),
  };
}

function normalizeItems(items?: TMarksTabGroupItem[]) {
  if (!Array.isArray(items)) return;
  for (const item of items) {
    if (!item?.notes) continue;
    try {
      item.notes = item.notes.map(noteText);
    } catch {
      // 组可能已成功创建或追加。无效预览不能导致重发组请求，展开时单独读全文。
      delete item.notes;
      delete item.note_count;
    }
  }
}

function normalizeGroup(group: { is_folder?: number | boolean; items?: TMarksTabGroupItem[] }) {
  // 弹窗用 0/1 严格比较，兼容主站布尔值和无读取权限时仅返回 ID 的响应。
  if (typeof group.is_folder === 'boolean') group.is_folder = Number(group.is_folder);
  normalizeItems(group.items);
}

// ============ API Client ============

export class TabGroupsAPI extends TMarksClient {
  /**
   * 获取标签页组列表
   * GET /api/tab/tab-groups
   */
  async getTabGroups(params?: GetTabGroupsParams): Promise<GetTabGroupsResponse> {
    const response = await this.get<GetTabGroupsResponse>('/tab/tab-groups', params);
    response.data.tab_groups.forEach(normalizeGroup);
    return response;
  }

  /**
   * 创建标签页组
   * POST /api/tab/tab-groups
   */
  async createTabGroup(input: CreateTabGroupInput): Promise<CreateTabGroupResponse> {
    const response = await this.post<CreateTabGroupResponse>('/tab/tab-groups', input);
    normalizeGroup(response.data.tab_group);
    return response;
  }

  /**
   * 获取单个标签页组
   * GET /api/tab/tab-groups/:id
   */
  async getTabGroup(id: string): Promise<GetTabGroupResponse> {
    const response = await this.get<GetTabGroupResponse>(`/tab/tab-groups/${pathId(id)}`);
    normalizeGroup(response.data.tab_group);
    return response;
  }

  /**
   * 更新标签页组
   * PATCH /api/tab/tab-groups/:id
   */
  async updateTabGroup(
    id: string,
    input: UpdateTabGroupInput
  ): Promise<CreateTabGroupResponse> {
    const response = await this.patch<CreateTabGroupResponse>(`/tab/tab-groups/${pathId(id)}`, input);
    normalizeGroup(response.data.tab_group);
    return response;
  }

  /**
   * 删除标签页组
   * DELETE /api/tab/tab-groups/:id
   */
  async deleteTabGroup(id: string): Promise<void> {
    return this.delete<void>(`/tab/tab-groups/${pathId(id)}`);
  }

  /**
   * 批量添加标签页项到现有分组
   * POST /api/tab/tab-groups/:id/items/batch
   */
  async addItemsToGroup(id: string, input: AddItemsToGroupInput): Promise<AddItemsToGroupResponse> {
    const response = await this.post<AddItemsToGroupResponse>(`/tab/tab-groups/${pathId(id)}/items/batch`, input);
    normalizeItems(response.data.items);
    return response;
  }

  /** 分组内只有预览，展开时从第一页读取完整备注。 */
  async getItemNotes(itemId: string, cursor?: string): Promise<{ notes: NoteText[]; nextCursor: string | null }> {
    const response = await this.get<{ data: NotePage }>(`/tab/tab-groups/items/${pathId(itemId)}/notes`, {
      page_size: 50, page_cursor: cursor,
    });
    const data = response?.data;
    if (!Array.isArray(data?.notes) || typeof data.meta?.has_more !== 'boolean') throw new Error('page_notes_stale');
    const notes = data.notes.map(noteText);
    if (!data.meta.has_more) return { notes, nextCursor: null };
    const nextCursor = data.meta.next_cursor;
    if (typeof nextCursor !== 'string' || !nextCursor.trim() || nextCursor === cursor) throw new Error('page_notes_stale');
    return { notes, nextCursor };
  }

  /** 仅追加权限也能写入，成功时只保证返回新备注的 ID。 */
  async createItemNote(itemId: string, content: string): Promise<void> {
    const response = await this.post<NoteWriteResponse>(`/tab/tab-groups/items/${pathId(itemId)}/notes`, {
      content: noteContent(content),
    });
    const id = response?.data?.note?.id;
    if (typeof id !== 'string' || !id.trim()) throw new Error('page_notes_write_failed');
  }

  async updateItemNote(noteId: string, fields: { content: string } | { is_pinned: boolean }): Promise<void> {
    const body = 'content' in fields ? { content: noteContent(fields.content) } : { is_pinned: fields.is_pinned };
    if ('is_pinned' in body && typeof body.is_pinned !== 'boolean') throw new Error('page_notes_write_failed');
    const response = await this.patch<NoteWriteResponse>(`/tab/notes/${pathId(noteId)}`, body);
    if (response?.data?.note?.id !== noteId) throw new Error('page_notes_write_failed');
  }

  async deleteItemNote(noteId: string): Promise<void> {
    const response = await this.delete<unknown>(`/tab/notes/${pathId(noteId)}`);
    if (response !== undefined) throw new Error('page_notes_write_failed');
  }

  /**
   * 创建文件夹
   * POST /api/tab/tab-groups
   */
  async createFolder(title: string, parentId?: string | null): Promise<CreateTabGroupResponse> {
    return this.createTabGroup({
      title,
      parent_id: parentId,
      is_folder: true,
    });
  }

  // ============ 辅助方法 ============

  /**
   * 获取所有标签页组（自动分页）
   */
  async getAllTabGroups(params?: Omit<GetTabGroupsParams, 'page_cursor'>): Promise<TMarksTabGroup[]> {
    const allGroups: TMarksTabGroup[] = [];
    let cursor: string | null = null;
    const seen = new Set<string>();

    do {
      const response = await this.getTabGroups({
        ...params,
        page_cursor: cursor || undefined,
        page_size: params?.page_size || 100,
      });

      allGroups.push(...response.data.tab_groups);
      const meta = response.data.meta;
      cursor = meta?.has_more === false ? null : meta?.next_cursor || null;
      if (meta?.has_more && !cursor) throw new Error('tab_collection_load_groups_failed');
      if (cursor) {
        if (typeof cursor !== 'string' || seen.has(cursor)) throw new Error('tab_collection_load_groups_failed');
        seen.add(cursor);
      }
    } while (cursor);

    return allGroups;
  }
}

