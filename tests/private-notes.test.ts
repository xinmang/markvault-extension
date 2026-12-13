import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createNoteComposer } from '@/content/page-note-composer';
import { createNoteItem } from '@/content/page-note-item';
import { BookmarksAPI } from '@/lib/api/bookmarks';
import { BookmarkAPIClient } from '@/lib/services/bookmark-api';
import { appendPageNote, readPageNotes } from '@/lib/services/page-notes';

vi.mock('@/lib/i18n', () => ({ t: (key: string) => key }));
vi.mock('@/lib/utils/storage', () => ({ StorageService: {
  getBookmarkSiteApiUrl: async () => 'https://vault.example/api', getBookmarkSiteApiKey: async () => 'test',
} }));
vi.mock('@/lib/utils/logger', () => ({ logger: { log: vi.fn(), error: vi.fn() } }));

const url = location.href;
const current = { id: 'current', url, title: '文章' };
const request = vi.fn();
const sendMessage = vi.fn();
beforeEach(() => {
  request.mockReset();
  sendMessage.mockReset();
  vi.stubGlobal('fetch', request);
  vi.stubGlobal('chrome', { tabs: { query: async () => [] }, runtime: { sendMessage } });
});
afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});
function respond(data: object) { request.mockResolvedValueOnce(Response.json({ data })); }

describe('私人备注的写入目标与返回数据', () => {
  it('同源列表无备注时仍返回当前书签，清单不泄露来源密钥名称', async () => {
    const api = new BookmarksAPI({ apiKey: 'test' });
    respond({ exists: true, bookmark: current });
    respond({ bookmarks: [], meta: { has_more: false } });
    expect(await readPageNotes(api, { url }, 'site')).toMatchObject({ currentBookmarkId: current.id, groups: [] });
    respond({ exists: true, bookmark: current });
    const note = { id: 'n1', content: '备注', source: 'agent', is_pinned: false, created_at: '2026-12-13T01:00:00Z' };
    respond({ notes: [{ ...note, source_name: '密钥名称' }], meta: { has_more: false } });
    const result = await readPageNotes(api, { url }, 'page');
    expect(result?.groups[0].notes).toEqual([note]);
    const node = createNoteItem(result!.groups[0].notes[0], async () => {});
    expect(node.querySelector('small')?.textContent).toContain('page_notes_source_agent');
  });

  it('写入前重新核对归属，拒绝当前页以外的书签、已移除和已进入回收站的记录', async () => {
    const api = { createNote: vi.fn(), findMatchingBookmark: vi.fn() };
    const payload = { url, bookmarkId: current.id, content: '私人备注' };
    for (const match of [null, { ...current, id: 'other' }, { ...current, deleted_at: 'today' }]) {
      api.findMatchingBookmark.mockResolvedValueOnce(match);
      await expect(appendPageNote(api, payload)).rejects.toThrow('page_notes_stale');
    }
    for (const content of ['   ', '🌿'.repeat(2001)]) {
      await expect(appendPageNote(api, { ...payload, content })).rejects.toThrow('page_notes_length');
    }
    expect(api.createNote).not.toHaveBeenCalled();
    api.findMatchingBookmark.mockResolvedValueOnce(current);
    await appendPageNote(api, { ...payload, content: ' ' + '🌿'.repeat(2000) + ' ' });
    expect(api.createNote).toHaveBeenCalledWith(current.id, '🌿'.repeat(2000));
  });

  it.each([false, true])('书签已存在为 %s 时，公开书签请求不包含备注，追加只发一次', async (already_exists) => {
    respond({ bookmark: current, already_exists });
    respond({ note: { id: 'n' } });
    const result = await new BookmarkAPIClient().addBookmark({ ...current, tags: [], is_public: true, privateNote: ' 私人内容 ' });
    expect(result).toMatchObject({ id: current.id, isExisting: already_exists });
    expect(result.existingBookmark).toBeUndefined();
    expect(result.noteError).toBeUndefined();
    expect(request).toHaveBeenCalledTimes(2);
    expect(request.mock.calls[0][1].body).not.toContain('私人内容');
    expect(request.mock.calls[1][0]).toBe('https://vault.example/api/tab/bookmarks/current/notes');
    expect(request.mock.calls[1][1].method).toBe('POST');
    expect(JSON.parse(request.mock.calls[1][1].body)).toEqual({ content: '私人内容' });
  });

  it.each([[403, 'page_notes_no_append'], [500, 'page_notes_write_failed'], [200, 'page_notes_write_failed']])(
    '追加接口返回 %i 且未确认写入，保留书签成功状态并不重试', async (status, error) => {
      respond({ bookmark: current });
      request.mockResolvedValueOnce(Response.json({}, { status: Number(status) }));
      const result = await new BookmarkAPIClient().addBookmark({ ...current, tags: [], privateNote: '文字' });
      expect(result).toMatchObject({ id: current.id, noteError: error });
      expect(request).toHaveBeenCalledTimes(2);
    });

  it('基础密钥允许追加但不能管理已有备注', async () => {
    respond({ exists: true, bookmark: current });
    respond({ notes: [], meta: { has_more: false } });
    respond({ api_key: { permissions: ['bookmarks.note', 'bookmarks.read'] } });
    expect(await new BookmarkAPIClient().getPageNotes({ url }, 'page')).toMatchObject({ canAppend: true, canManage: false });
  });
});

describe('网页面板的追加输入框', () => {
  function mount() {
    const done = vi.fn();
    const composer = createNoteComposer(url, done);
    document.body.append(composer.form);
    const input = composer.form.querySelector('textarea')!;
    const submit = composer.form.querySelector('button')!;
    const fill = (content: string) => {
      input.value = content;
      input.dispatchEvent(new Event('input'));
    };
    return { ...composer, input, submit, done, fill };
  }

  it('加载后才能输入，提交期间禁止重复操作，成功后清空', async () => {
    const { form, enable, input, submit, done, fill } = mount();
    expect(form.hidden).toBe(true);
    enable('id');
    expect(submit.disabled).toBe(true);
    fill('🌿'.repeat(2001));
    expect(submit.disabled).toBe(true);
    fill('  私人文字 ');
    sendMessage.mockResolvedValueOnce({ success: true, data: true });
    submit.click();
    submit.click();
    expect(input.readOnly).toBe(true);
    await vi.waitFor(() => expect(done).toHaveBeenCalledTimes(1));
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledWith({ type: 'APPEND_PAGE_NOTE', payload: { url, bookmarkId: 'id', content: '私人文字' } });
    expect(input.value).toBe('');
  });

  it('权限不足时保留草稿并提示所需权限', async () => {
    const { form, enable, input, submit, done, fill } = mount();
    enable('id');
    fill('草稿');
    sendMessage.mockResolvedValueOnce({ success: false, error: 'page_notes_no_append' });
    submit.click();
    await vi.waitFor(() => expect(form.textContent).toContain('page_notes_no_append'));
    expect(input.value).toBe('草稿');
    expect(submit.disabled).toBe(true);
    expect(done).not.toHaveBeenCalled();
  });
});
