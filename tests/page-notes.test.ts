import { describe, it, expect, vi } from 'vitest';
import type { TMarksBookmark } from '@/lib/api/types';
import { BookmarksAPI } from '@/lib/api/bookmarks';
import { canManageBookmarkNotes, mutatePageNote, readPageNotes } from '@/lib/services/page-notes';
import { configToForm, formToConfig, isFormDirty, defaultForm } from '@/options/hooks/form/mapping';
import { StorageService } from '@/lib/utils/storage';

const url = 'https://github.com/xinmang/MarkVault';
const note = { id: 'n', content: '置顶备注', is_pinned: true };
const bookmark = (id: string, url: string, extras = {}) => ({
  id, url, title: `书签 ${id}`, note_count: 1, notes: [note], ...extras,
} as TMarksBookmark);
const current = bookmark('current', url);
const meta = { page_size: 100, count: 1, has_more: false, next_cursor: null };
function reader() {
  return {
    findMatchingBookmark: vi.fn().mockResolvedValue(current), getBookmarks: vi.fn(), getBookmark: vi.fn(),
    getNotes: vi.fn().mockResolvedValue({ notes: [note], meta }),
  };
}

describe('书签备注显示范围', () => {
  it('同站其他页面已收藏，也不能为未收藏页面加载站点备注', async () => {
    const api = reader();
    api.findMatchingBookmark.mockResolvedValue(null);
    expect(await readPageNotes(api, { url }, 'site')).toBeNull();
    expect(api.getBookmarks).not.toHaveBeenCalled();
  });

  it('当前页读取独立的备注接口，支持分页且不查询站点列表', async () => {
    const api = reader();
    api.getNotes.mockResolvedValue({ notes: [note], meta: { ...meta, has_more: true, next_cursor: '100' } });
    const result = await readPageNotes(api, { url, cursor: '50' }, 'page');
    expect(api.getNotes).toHaveBeenCalledWith(current.id, '50');
    expect(result?.groups[0]).toMatchObject({ id: current.id, notes: [note], nextNotes: '100' });
    expect(api.getBookmarks).not.toHaveBeenCalled();
  });

  it('站点分页仅返回同源且有备注的书签，对截断预览提供全文入口', async () => {
    const api = reader();
    api.getBookmarks.mockResolvedValue({ data: { meta: { ...meta, has_more: true, next_cursor: 'next' }, bookmarks: [
      current, bookmark('long', 'https://github.com/another', { notes: [{ ...note, truncated: true }] }),
      bookmark('empty', 'https://github.com/empty', { note_count: 0 }), bookmark('other', 'https://example.org/github.com'),
      bookmark('sub', 'https://sub.github.com/'), bookmark('port', 'https://github.com:8443/'), bookmark('http', 'http://github.com/'),
    ] } });
    const result = await readPageNotes(api, { url, cursor: 'prev' }, 'site');
    expect(api.getBookmarks).toHaveBeenCalledWith({ keyword: 'github.com', page_cursor: 'prev', page_size: 100 });
    expect(result?.nextBookmarks).toBe('next');
    expect(result?.groups.map(({ id, nextNotes }) => [id, nextNotes])).toEqual([['current', null], ['long', '']]);
    expect(api.getNotes).not.toHaveBeenCalled();
  });

  it('展开其他书签时再次核对范围、来源与回收站状态', async () => {
    const api = reader();
    const query = { url, bookmarkId: 'other' };
    expect(await readPageNotes(api, query, 'page')).toBeNull();
    expect(api.getBookmark).not.toHaveBeenCalled();
    for (const target of [bookmark('other', 'https://example.org/'), bookmark('other', url, { deleted_at: 'today' })]) {
      api.getBookmark.mockResolvedValue({ data: { bookmark: target } });
      expect(await readPageNotes(api, query, 'site')).toBeNull();
    }
    expect(api.getNotes).not.toHaveBeenCalled();
    api.getBookmark.mockResolvedValue({ data: { bookmark: bookmark('other', 'https://github.com/project') } });
    expect((await readPageNotes(api, query, 'site'))?.groups[0].notes).toEqual([note]);
  });

  it('复用并发的收藏查询，保留 Linux Do 不同楼层的匹配规则', async () => {
    const api = new BookmarksAPI({ apiKey: 'test' });
    const saved = bookmark('topic', 'https://linux.do/t/abc/123/2');
    const check = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ data: { exists: false } }));
    const get = vi.spyOn(api, 'getBookmarks')
      .mockResolvedValueOnce({ data: { bookmarks: [], meta } })
      .mockResolvedValueOnce({ data: { bookmarks: [saved], meta } });
    const page = 'https://linux.do/t/renamed/123/9';
    const [match, exists] = await Promise.all([api.findMatchingBookmark(page), api.hasMatchingUrl(page)]);
    expect([match?.id, exists]).toEqual(['topic', true]);
    expect(check).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('旧配置采用右下角当前页按钮，所有设置支持保存和撤销', () => {
    const config = StorageService.mergeWithDefaults();
    delete config.preferences.pageNotes;
    const initial = configToForm(config);
    expect(initial.pageNotes).toEqual({ enabled: true, mode: 'button', corner: 'bottom-right', side: 'right', scope: 'page' });
    const edited = { ...initial, pageNotes: { enabled: false, mode: 'sidebar', corner: 'top-left', side: 'left', scope: 'site' } } as const;
    const saved = configToForm(formToConfig(edited, config));
    expect(saved.pageNotes).toEqual(edited.pageNotes);
    expect(isFormDirty(saved, edited)).toBe(false);
    expect(isFormDirty(saved, initial)).toBe(true);
    expect(isFormDirty(defaultForm(saved), initial)).toBe(false);
  });
});

describe('与主站一致的备注操作', () => {
  const query = { url, bookmarkId: current.id, noteId: note.id, cursor: '50' };
  const writer = () => ({ ...reader(), updateNote: vi.fn(), deleteNote: vi.fn() });

  it('只有书签修改权限或其通配符授予管理操作，无法读取密钥信息时交由主站鉴权', () => {
    expect(canManageBookmarkNotes(['bookmarks.update'])).toBe(true);
    expect(canManageBookmarkNotes(['bookmarks.*'])).toBe(true);
    expect(canManageBookmarkNotes(['bookmarks.read', 'bookmarks.note', 'bookmarks.delete', 'tab_groups.*'])).toBe(false);
    expect(canManageBookmarkNotes(undefined)).toBeUndefined();
  });

  it('置顶只改标记，编辑仅发送去除首尾空白后的全文，删除使用备注 ID', async () => {
    const api = writer();
    for (const pinned of [true, false]) {
      await mutatePageNote(api, { ...query, action: { kind: 'pin', pinned } }, 'page');
      expect(api.updateNote).toHaveBeenLastCalledWith(note.id, { is_pinned: pinned });
    }
    const content = '🌱'.repeat(2000);
    await mutatePageNote(api, { ...query, action: { kind: 'edit', content: ` ${content} ` } }, 'page');
    expect(api.updateNote).toHaveBeenLastCalledWith(note.id, { content });
    for (const invalid of ['   ', content + '字']) {
      await expect(mutatePageNote(api, { ...query, action: { kind: 'edit', content: invalid } }, 'page')).rejects.toThrow('page_notes_length');
    }
    await mutatePageNote(api, { ...query, action: { kind: 'delete' } }, 'page');
    expect(api.getNotes).toHaveBeenCalledWith(current.id, '50');
    expect(api.deleteNote).toHaveBeenCalledWith(note.id);
  });

  it('仅对所选范围中属于指定书签的备注执行写入', async () => {
    const api = writer();
    const remove = { ...query, action: { kind: 'delete' } as const };
    await expect(mutatePageNote(api, { ...remove, noteId: 'other-note' }, 'page')).rejects.toThrow('page_notes_stale');
    await expect(mutatePageNote(api, { ...remove, bookmarkId: 'other' }, 'page')).rejects.toThrow('page_notes_stale');
    api.getBookmark.mockResolvedValue({ data: { bookmark: bookmark('other', 'https://example.org/') } });
    await expect(mutatePageNote(api, { ...remove, bookmarkId: 'other' }, 'site')).rejects.toThrow('page_notes_stale');
    expect(api.deleteNote).not.toHaveBeenCalled();
    api.getBookmark.mockResolvedValue({ data: { bookmark: bookmark('other', 'https://github.com/project') } });
    await mutatePageNote(api, { ...remove, bookmarkId: 'other' }, 'site');
    expect(api.deleteNote).toHaveBeenCalledTimes(1);
  });
});
