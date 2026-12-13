import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TabGroupsAPI, type AddItemsToGroupResponse } from '@/lib/api/tab-groups';
import { logger } from '@/lib/utils/logger';
import type { NoteText } from '@/types/page-notes';

vi.mock('@/lib/utils/logger', () => ({ logger: { log: vi.fn(), error: vi.fn() } }));

const api = new TabGroupsAPI({ baseUrl: 'https://vault.example', apiKey: 'private-test-key' });
const base = 'https://vault.example/api/tab';
const itemPath = `${base}/tab-groups/items/i%2F%3F%23/notes`;
const notePath = `${base}/notes/n%2F%3F%23`;
const note: NoteText = {
  id: 'n/?#', content: '私人内容', is_pinned: true, source: 'agent', created_at: '2026-12-13T01:00:00Z',
};
const request = vi.fn();
beforeEach(() => vi.stubGlobal('fetch', request.mockReset()));
afterEach(() => vi.unstubAllGlobals());
function respond(data: object, status = 200) {
  request.mockResolvedValueOnce(Response.json({ data }, { status }));
}

describe('标签页组备注预览', () => {
  it('兼容数字和布尔文件夹标志，保留完整、截断和条数不足的预览', async () => {
    const preview = { ...note, content: '内容…', truncated: true };
    const items = [
      { id: 'a', note_count: 1, notes: [note] },
      { id: 'b', note_count: 1, notes: [{ ...preview, source_name: '密钥名称' }] },
      { id: 'c', note_count: 4, notes: [note] },
      { id: 'old' },
    ];
    respond({ tab_groups: [{ is_folder: false, items }, { is_folder: true }, { is_folder: 0 }, { is_folder: 1 }] });
    const groups = await api.getAllTabGroups();
    expect(groups.map(group => group.is_folder)).toEqual([0, 1, 0, 1]);
    expect(groups[0].items).toEqual([items[0], { id: 'b', note_count: 1, notes: [preview] }, items[2], items[3]]);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('预览异常不影响已成功的组写入，移除预览并留待展开时读取', async () => {
    respond({ added_count: 1, items: [{ id: 'a', note_count: 1, notes: [{ id: 'no-text' }] }] });
    const response = await api.addItemsToGroup('g', { items: [{ url: 'https://example.org', title: '网页' }] });
    expect(response.data.items).toEqual([{ id: 'a' }]);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('分页游标循环时停止读取分组', async () => {
    const batch = { tab_groups: [], meta: { has_more: true, next_cursor: 'same' } };
    respond(batch);
    respond(batch);
    await expect(api.getAllTabGroups()).rejects.toThrow('tab_collection_load_groups_failed');
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('详情、创建和更新组沿用数字标志，无读取权限时保留仅 ID 的响应', async () => {
    respond({ tab_group: { is_folder: false } });
    respond({ tab_group: { is_folder: true } }, 201);
    respond({ tab_group: { is_folder: false } });
    respond({ tab_group: { id: 'g' } }, 201);
    expect((await api.getTabGroup('g')).data.tab_group.is_folder).toBe(0);
    expect((await api.createFolder('目录')).data.tab_group.is_folder).toBe(1);
    expect((await api.updateTabGroup('g', { title: '更新' })).data.tab_group.is_folder).toBe(0);
    expect((await api.createTabGroup({})).data.tab_group).toEqual({ id: 'g' });
  });

  it('批量追加可以只返回数量，有读取权限时保留预览', async () => {
    const summary: AddItemsToGroupResponse['data'] = { message: '标签页已添加', added_count: 1 };
    const input = { items: [{ title: '示例', url: 'https://example.org' }] };
    respond(summary);
    respond({ ...summary, total_items: 1, items: [{ notes: [{ ...note, source_name: '密钥名称' }] }] });
    expect((await api.addItemsToGroup('g/1', input)).data).toEqual(summary);
    expect(request.mock.calls[0][0]).toBe(`${base}/tab-groups/g%2F1/items/batch`);
    expect((await api.addItemsToGroup('g', input)).data.items?.[0].notes).toEqual([note]);
  });
});

describe('独立备注读取', () => {
  it('按页读取全文，仅返回展示字段，末页没有游标', async () => {
    const full = { ...note, content: '🌿'.repeat(2000) };
    respond({ notes: [{ ...full, source_name: '密钥名称', tab_item_id: 'i/?#' }], meta: { has_more: true, next_cursor: '50' } });
    respond({ notes: [], meta: { has_more: false } });
    const page = await api.getItemNotes('i/?#', '');
    expect(page).toEqual({ notes: [full], nextCursor: '50' });
    expect(await api.getItemNotes('i/?#', page.nextCursor!)).toEqual({ notes: [], nextCursor: null });
    expect(request.mock.calls.map(([url, init]) => [url, init.method])).toEqual([
      [`${itemPath}?page_size=50`, 'GET'], [`${itemPath}?page_size=50&page_cursor=50`, 'GET'],
    ]);
  });

  it('拒绝空响应、无效备注和无法前进的分页', async () => {
    const meta = { has_more: false };
    request.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await expect(api.getItemNotes('i')).rejects.toThrow('page_notes_stale');
    for (const data of [
      { notes: {}, meta }, { notes: [null], meta }, { notes: [{ id: 'n' }], meta },
      { notes: [{ ...note, is_pinned: 1 }], meta }, { notes: [] },
      ...[undefined, null, '', 50, '50'].map(next_cursor => ({ notes: [note], meta: { has_more: true, next_cursor } })),
    ]) {
      respond(data);
      await expect(api.getItemNotes('i', '50')).rejects.toThrow('page_notes_stale');
    }
  });
});

describe('独立备注写入', () => {
  it('仅追加密钥只需要新 ID，去掉首尾空白后可写入 2000 个 Unicode 码点', async () => {
    const content = '🌿'.repeat(2000);
    respond({ note: { id: note.id } }, 201);
    await expect(api.createItemNote('i/?#', ` \n${content}　`)).resolves.toBeUndefined();
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith(itemPath, expect.objectContaining({ method: 'POST', body: JSON.stringify({ content }) }));
  });

  it('编辑、置顶和取消置顶分别只发送一个字段，删除接受 204', async () => {
    const content = '🌿'.repeat(2000);
    respond({ note });
    respond({ note: { id: note.id } });
    respond({ note: { id: note.id } });
    request.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await api.updateItemNote(note.id, { content: ` ${content}\n` });
    await api.updateItemNote(note.id, { is_pinned: true });
    await api.updateItemNote(note.id, { is_pinned: false });
    await expect(api.deleteItemNote(note.id)).resolves.toBeUndefined();
    expect(request.mock.calls.map(([url, init]) => [url, init.method, init.body])).toEqual([
      [notePath, 'PATCH', JSON.stringify({ content })],
      [notePath, 'PATCH', '{"is_pinned":true}'], [notePath, 'PATCH', '{"is_pinned":false}'],
      [notePath, 'DELETE', undefined],
    ]);
  });

  it('空白、超长、非布尔置顶和无效路径在发送前拒绝', async () => {
    for (const content of [' \t\n　', '🌿'.repeat(2001)]) {
      await expect(api.createItemNote('i', content)).rejects.toThrow('page_notes_length');
      await expect(api.updateItemNote('n', { content })).rejects.toThrow('page_notes_length');
    }
    await expect(api.updateItemNote('n', { is_pinned: 1 as unknown as boolean })).rejects.toThrow();
    await expect(api.getItemNotes(' ')).rejects.toThrow();
    await expect(api.deleteItemNote('..')).rejects.toThrow();
    expect(request).not.toHaveBeenCalled();
  });

  it('拒绝无法确认的写入结果', async () => {
    for (const id of [undefined, 1, '  ']) {
      respond({ note: { id } }, 201);
      await expect(api.createItemNote('i', note.content)).rejects.toThrow('page_notes_write_failed');
    }
    respond({ note: { id: 'other' } });
    await expect(api.updateItemNote('n', { is_pinned: true })).rejects.toThrow('page_notes_write_failed');
    request.mockResolvedValueOnce(new Response('<html>登录</html>'));
    await expect(api.deleteItemNote('n')).rejects.toThrow('page_notes_write_failed');
  });

  it('保留权限错误，日志不含正文、密钥、来源名称或游标', async () => {
    respond({ note: { ...note, source_name: '密钥名称' } }, 201);
    await api.createItemNote('i', note.content);
    request.mockResolvedValueOnce(Response.json({ error: { message: note.content } }, { status: 403 }));
    await expect(api.getItemNotes('i', 'private-cursor')).rejects.toMatchObject({ status: 403 });
    expect(JSON.stringify([vi.mocked(logger.log).mock.calls, vi.mocked(logger.error).mock.calls]))
      .not.toMatch(/私人内容|private-test-key|密钥名称|private-cursor/);
  });
});
