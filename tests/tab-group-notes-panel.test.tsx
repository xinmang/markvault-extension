import { act, StrictMode, type ComponentProps } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TMarksTabGroup, TMarksTabGroupItem } from '@/lib/api';
import { TabGroupNotesPanel } from '@/popup/components/TabGroupNotesPanel';
import type { NoteText } from '@/types/page-notes';

const api = vi.hoisted(() => ({
  getItemNotes: vi.fn(), createItemNote: vi.fn(), updateItemNote: vi.fn(), deleteItemNote: vi.fn(),
}));
const notify = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api', () => ({ createTMarksClient: () => ({ tabGroups: api }) }));
vi.mock('@/lib/utils/markvault-events', () => ({ notifyMarkVaultChanged: notify }));
vi.mock('@/lib/i18n', () => ({ t: (key: string, count?: string) => count ? `${key}(${count})` : key }));

const config = { apiUrl: 'https://example.test/markvault', apiKey: 'test' };
const note: NoteText = { id: 'n', content: '原文', is_pinned: false };
function item(id: string, extra: Partial<TMarksTabGroupItem> = {}): TMarksTabGroupItem {
  return {
    id, title: `网页${id}`, url: `https://example.org/${id}`, notes: [note], note_count: 1,
    created_at: '', position: 0, group_id: 'g', favicon: null, ...extra,
  };
}
function group(id: string, items: TMarksTabGroupItem[]): TMarksTabGroup {
  return { id, title: `分组${id}`, items, is_folder: 0, user_id: 'u', parent_id: null, created_at: '', updated_at: '' };
}
const page = (notes: NoteText[], nextCursor: string | null = null) => ({ notes, nextCursor });
const clipped = item('A', { notes: [{ ...note, content: '预览', truncated: true }] });
const empty = item('B', { notes: [], note_count: 0 });
const open = vi.fn();
let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('chrome', { tabs: { create: open } });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

function render(props: Partial<ComponentProps<typeof TabGroupNotesPanel>> = {}) {
  act(() => root.render(<StrictMode><TabGroupNotesPanel config={config} groups={[group('g', [item('A')])]} {...props} /></StrictMode>));
}
function button(label: string) {
  const found = [...host.querySelectorAll('button')].find(element =>
    element.textContent?.startsWith(label) || element.getAttribute('aria-label') === label);
  if (!found) throw new Error(`缺少操作 ${label}`);
  return found;
}
async function click(label: string) {
  await act(async () => button(label).click());
}
function select(id: string) {
  const field = host.querySelector('select')!;
  act(() => {
    field.value = id;
    field.dispatchEvent(new Event('change', { bubbles: true }));
  });
}
function textbox(label = 'tab_group_notes_placeholder') {
  return host.querySelector<HTMLTextAreaElement>(`textarea[aria-label="${label}"]`)!;
}
function type(text: string, label?: string) {
  const field = textbox(label);
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, text);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

describe('已保存组的逐页备注', () => {
  it('过滤文件夹，区分无组、空组和无备注，完整预览不再请求', async () => {
    const folder = { ...group('f', []), is_folder: 1 };
    render({ groups: [folder] });
    expect(host.textContent).toContain('collection_no_groups');
    render({ groups: [folder, group('g', []), group('h', [empty, item('A')])] });
    expect(host.querySelectorAll('option')).toHaveLength(2);
    expect(host.textContent).toContain('tab_group_notes_no_items');
    select('h');
    await click('网页B');
    expect(host.textContent).toContain('tab_group_notes_empty');
    await click('网页A');
    expect(host.textContent).toContain('原文');
    expect(button('网页B').getAttribute('aria-expanded')).toBe('false');
    await click('网页A');
    expect(host.textContent).not.toContain('原文');
    expect(api.getItemNotes).not.toHaveBeenCalled();
  });

  it('两个权限独立控制，未知权限允许请求主站', async () => {
    render({ canAppend: false, canManage: false });
    await click('网页A');
    expect(textbox()).toBeNull();
    expect(host.textContent).not.toMatch(/page_notes_(edit|pin|delete)/);
    render({ canAppend: true, canManage: false });
    expect(textbox()).toBeTruthy();
    expect(host.textContent).not.toContain('page_notes_delete');
    render({ canAppend: false, canManage: true });
    expect(textbox()).toBeNull();
    expect(button('page_notes_edit').disabled).toBe(false);
    render();
    expect(textbox()).toBeTruthy();
    expect(button('page_notes_pin').disabled).toBe(false);
  });

  it('截断预览不可编辑，失败可重试，分页去重且收起再展开不丢进度', async () => {
    api.getItemNotes.mockRejectedValueOnce(new Error('内部错误'))
      .mockResolvedValueOnce(page([note], 'next'))
      .mockRejectedValueOnce(new Error())
      .mockResolvedValueOnce(page([note, { ...note, id: 'n2', content: '第二条' }]));
    render({ groups: [group('g', [clipped])] });
    expect(api.getItemNotes).not.toHaveBeenCalled();
    await click('网页A');
    expect(api.getItemNotes).toHaveBeenCalledWith('A', undefined);
    expect(button('page_notes_edit').disabled).toBe(true);
    expect(host.textContent).not.toContain('内部错误');
    await click('page_notes_retry');
    await click('page_notes_edit');
    expect(textbox('page_notes_edit').value).toBe('原文');
    act(() => textbox('page_notes_edit').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    expect(textbox('page_notes_edit')).toBeNull();
    expect(document.activeElement).toBe(button('page_notes_edit'));
    await click('page_notes_more_notes');
    expect(host.textContent).toContain('原文');
    await click('page_notes_retry');
    expect(api.getItemNotes).toHaveBeenLastCalledWith('A', 'next');
    await click('网页A');
    await click('网页A');
    expect(host.textContent?.match(/原文/g)).toHaveLength(1);
    expect(host.textContent).toContain('第二条');
    expect(host.textContent).not.toContain('page_notes_more_notes');
    expect(api.getItemNotes).toHaveBeenCalledTimes(4);
  });

  it('按标签页隔离晚到的响应，同一项反复展开只发出一次读取', async () => {
    let resolve!: (data: ReturnType<typeof page>) => void;
    api.getItemNotes.mockReturnValueOnce(new Promise(done => { resolve = done; }));
    render({ groups: [group('g', [clipped, empty])] });
    await click('网页A');
    expect(button('page_notes_edit').disabled).toBe(true);
    await click('网页A');
    await click('网页A');
    expect(api.getItemNotes).toHaveBeenCalledTimes(1);
    await click('网页B');
    type('另一个草稿');
    await act(async () => resolve(page([note])));
    expect(host.textContent).not.toContain('原文');
    expect(textbox().value).toBe('另一个草稿');
    await click('网页A');
    expect(host.textContent).toContain('原文');
    expect(textbox().value).toBe('');
  });

  it('追加按去空白后的码点计数，失败保留草稿，成功回读且切组后仍显示', async () => {
    api.createItemNote.mockRejectedValueOnce(new Error());
    api.getItemNotes.mockResolvedValueOnce(page([{ ...note, content: '新备注' }]));
    render({ groups: [group('g', [empty]), group('h', [])], canManage: false });
    await click('网页B');
    type('  ');
    expect(button('page_notes_add').disabled).toBe(true);
    type('😀'.repeat(2001));
    expect(button('page_notes_add').disabled).toBe(true);
    type(` ${'😀'.repeat(2000)} `);
    expect(button('page_notes_add').disabled).toBe(false);
    type(' 新备注 ');
    await click('page_notes_add');
    expect(textbox().value).toBe(' 新备注 ');
    expect(host.textContent).toContain('page_notes_write_failed');
    expect(notify).not.toHaveBeenCalled();
    await click('page_notes_add');
    expect(api.createItemNote).toHaveBeenCalledWith('B', '新备注');
    expect(notify).toHaveBeenCalledExactlyOnceWith(config.apiUrl);
    expect(textbox().value).toBe('');
    select('h');
    select('g');
    await click('网页B');
    expect(host.textContent).toContain('新备注');
    expect(host.textContent).toContain('tab_group_notes_count(1)');
    expect(api.getItemNotes).toHaveBeenCalledTimes(1);
  });

  it('写入成功后回读失败只重试读，避免重复追加', async () => {
    api.getItemNotes.mockRejectedValueOnce(new Error()).mockResolvedValueOnce(page([note]));
    render({ groups: [group('g', [empty])] });
    await click('网页B');
    type('原文');
    await click('page_notes_add');
    expect(textbox().value).toBe('');
    expect(host.textContent).toContain('page_notes_error');
    expect(host.textContent).not.toContain('page_notes_write_failed');
    await click('page_notes_retry');
    expect(host.textContent).toContain('原文');
    expect(api.createItemNote).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it('置顶和取消置顶按主站排序回读，编辑和二次确认删除更新完整列表', async () => {
    api.getItemNotes.mockResolvedValueOnce(page([{ ...note, is_pinned: true }])).mockResolvedValueOnce(page([note]));
    render({ canAppend: false });
    await click('网页A');
    await click('page_notes_pin');
    expect(api.updateItemNote).toHaveBeenLastCalledWith('n', { is_pinned: true });
    await click('page_notes_unpin');
    expect(api.updateItemNote).toHaveBeenLastCalledWith('n', { is_pinned: false });
    await click('page_notes_edit');
    expect(button('page_notes_save').disabled).toBe(true);
    type(' 修改后 ', 'page_notes_edit');
    await click('page_notes_save');
    expect(api.updateItemNote).toHaveBeenLastCalledWith('n', { content: '修改后' });
    expect(host.textContent).toContain('修改后');
    await click('page_notes_delete');
    expect(host.textContent).toContain('page_notes_confirm_delete');
    expect(document.activeElement).toBe(button('btn_cancel'));
    await click('btn_cancel');
    expect(document.activeElement).toBe(button('page_notes_delete'));
    expect(api.deleteItemNote).not.toHaveBeenCalled();
    await click('page_notes_delete');
    await click('page_notes_delete');
    expect(api.deleteItemNote).toHaveBeenCalledExactlyOnceWith('n');
    expect(host.textContent).toContain('tab_group_notes_empty');
    expect(notify).toHaveBeenCalledTimes(4);
    expect(api.getItemNotes).toHaveBeenCalledTimes(2);
  });

  it('只打开所选的 HTTP(S) 网页，不触发展开或备注读取，并处理浏览器拒绝', async () => {
    const urls = ['javascript:void(0)', 'chrome://settings/', 'file:///path', 'data:,a', '无效', 'https://a.test/1', 'http://b.test/2'];
    render({ groups: [group('g', urls.map((url, i) => item(String(i), { url, notes: undefined })))] });
    const buttons = host.querySelectorAll<HTMLButtonElement>('button[aria-label="tab_group_notes_open"]');
    expect(buttons).toHaveLength(2);
    open.mockRejectedValueOnce(new Error());
    await act(async () => buttons[1].click());
    expect(open).toHaveBeenCalledExactlyOnceWith({ url: 'http://b.test/2' });
    expect(host.textContent).toContain('tab_group_notes_open_failed');
    await act(async () => buttons[0].click());
    expect(open).toHaveBeenLastCalledWith({ url: 'https://a.test/1' });
    expect(api.getItemNotes).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });

  it('切换连接时清空旧草稿和正文，旧请求不能覆盖同 ID 的新标签页', async () => {
    let resolve!: (data: ReturnType<typeof page>) => void;
    api.getItemNotes.mockReturnValueOnce(new Promise(done => { resolve = done; }));
    const groups = [group('g', [clipped, empty])];
    render({ groups });
    await click('网页A');
    await click('网页B');
    type('旧草稿');
    render({ config: { ...config, apiKey: 'other' }, groups: [group('g', [item('A'), empty])] });
    expect(textbox()?.value).not.toBe('旧草稿');
    await act(async () => resolve(page([{ ...note, content: '旧连接备注' }])));
    await click('网页A');
    expect(host.textContent).not.toContain('旧连接备注');
    expect(host.textContent).toContain('原文');
  });

  it('追加请求中禁止重复写，切换项后回读仍归原项，隐藏再显示时保留新正文和编辑草稿', async () => {
    let resolve!: () => void;
    api.createItemNote.mockReturnValueOnce(new Promise<void>(done => { resolve = done; }));
    api.getItemNotes.mockResolvedValueOnce(page([{ ...note, content: '刚写入' }]));
    const groups = [group('g', [empty, item('A')])];
    render({ groups });
    await click('网页B');
    type('刚写入');
    await click('page_notes_add');
    expect(button('page_notes_add').disabled).toBe(true);
    await click('网页A');
    await act(async () => resolve());
    expect(host.textContent).not.toContain('刚写入');
    expect(api.getItemNotes).toHaveBeenCalledExactlyOnceWith('B', undefined);
    await click('网页B');
    expect(host.textContent).toContain('刚写入');
    await click('page_notes_edit');
    type('修改中', 'page_notes_edit');
    host.hidden = true;
    render({ groups: [...groups] });
    host.hidden = false;
    expect(textbox('page_notes_edit').value).toBe('修改中');
    await click('btn_cancel');
    expect(host.textContent).toContain('刚写入');
    expect(api.createItemNote).toHaveBeenCalledTimes(1);
  });

  it('预览条数不足时读第一页，删除后重新从第一页读取，放弃过期游标', async () => {
    const other = { ...note, id: 'n2', content: '剩余备注' };
    api.getItemNotes.mockResolvedValueOnce(page([note], 'old')).mockResolvedValueOnce(page([other]));
    render({ groups: [group('g', [item('A', { note_count: 2 })])] });
    await click('网页A');
    await click('page_notes_delete');
    await click('page_notes_delete');
    expect(api.getItemNotes.mock.calls).toEqual([['A', undefined], ['A', undefined]]);
    expect(host.textContent).toContain('剩余备注');
    expect(host.textContent).not.toContain('page_notes_more_notes');
  });
});
