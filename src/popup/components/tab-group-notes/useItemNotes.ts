import { useMemo, useState } from 'react';
import { createTMarksClient, type TMarksTabGroupItem } from '@/lib/api';
import { normalizeApiUrl } from '@/lib/constants/urls';
import { notifyMarkVaultChanged } from '@/lib/utils/markvault-events';
import type { BookmarkSiteConfig } from '@/types';
import type { NoteText } from '@/types/page-notes';

export type NoteChange =
  | { kind: 'append'; content: string }
  | { kind: 'edit'; id: string; content: string }
  | { kind: 'pin'; id: string; pinned: boolean }
  | { kind: 'delete'; id: string };

export interface ItemNotes {
  notes: NoteText[];
  count?: number;
  // undefined 表示只有预览，null 表示已读完。
  nextCursor?: string | null;
  status?: 'reading' | 'writing' | 'readError' | 'writeError';
}

function preview(item: TMarksTabGroupItem): ItemNotes {
  const notes = item.notes ?? [];
  const complete = item.note_count === notes.length && !notes.some(note => note.truncated);
  return { notes, count: item.note_count, nextCursor: complete ? null : undefined };
}

/** 同一项串行读写，不同项各自保留分页。迟到的响应只能更新发起请求的连接和标签页。 */
export function useItemNotes({ apiUrl, apiKey }: BookmarkSiteConfig) {
  const connection = useMemo(() => ({
    api: createTMarksClient({ baseUrl: normalizeApiUrl(apiUrl), apiKey }).tabGroups,
    pending: new Set<string>(),
  }), [apiUrl, apiKey]);
  const [cache, setCache] = useState({ connection, items: new Map<string, ItemNotes>(), version: 0 });
  if (cache.connection !== connection) {
    setCache({ connection, items: new Map(), version: cache.version + 1 });
  }
  const { api, pending } = connection;
  const get = (item: TMarksTabGroupItem) => cache.items.get(item.id) ?? preview(item);

  function put(id: string, data: ItemNotes) {
    setCache(current => current.connection !== connection ? current : {
      ...current, items: new Map(current.items).set(id, data),
    });
  }

  async function read(id: string, data: ItemNotes) {
    put(id, { ...data, status: 'reading' });
    try {
      const page = await api.getItemNotes(id, data.nextCursor ?? undefined);
      // 首次读取替换预览。后续页可能因为主站同时新增备注而与上一页重叠。
      const merged = new Map<string, NoteText>();
      if (data.nextCursor) for (const note of data.notes) merged.set(note.id, note);
      for (const note of page.notes) merged.set(note.id, note);
      const count = page.nextCursor ? data.count : merged.size;
      put(id, { notes: [...merged.values()], count, nextCursor: page.nextCursor });
    } catch {
      put(id, { ...data, status: 'readError' });
    } finally {
      pending.delete(id);
    }
  }

  function load(item: TMarksTabGroupItem) {
    if (pending.has(item.id)) return;
    pending.add(item.id);
    return read(item.id, get(item));
  }

  async function write(item: TMarksTabGroupItem, change: NoteChange): Promise<boolean> {
    const { id } = item;
    const data = get(item);
    if (pending.has(id)) return false;
    pending.add(id);
    put(id, { ...data, status: 'writing' });
    try {
      switch (change.kind) {
        case 'append': await api.createItemNote(id, change.content); break;
        case 'edit': await api.updateItemNote(change.id, { content: change.content }); break;
        case 'pin': await api.updateItemNote(change.id, { is_pinned: change.pinned }); break;
        case 'delete': await api.deleteItemNote(change.id); break;
      }
    } catch {
      put(id, { ...data, status: 'writeError' });
      pending.delete(id);
      return false;
    }
    void notifyMarkVaultChanged(apiUrl);
    if (change.kind === 'edit') {
      const notes = data.notes.map(note => note.id === change.id ? { ...note, content: change.content } : note);
      put(id, { ...data, notes, status: undefined });
      pending.delete(id);
    } else if (change.kind === 'delete' && data.nextCursor === null) {
      const notes = data.notes.filter(note => note.id !== change.id);
      put(id, { notes, count: notes.length, nextCursor: null });
      pending.delete(id);
    } else {
      // 追加拿不到新 ID，置顶改变排序，删除可能使分页偏移失效。回读失败时只重试读。
      const delta = change.kind === 'append' ? 1 : change.kind === 'delete' ? -1 : 0;
      const count = data.count === undefined ? undefined : data.count + delta;
      void read(id, { notes: [], count });
    }
    return true;
  }

  return { get, load, write, version: cache.version };
}
