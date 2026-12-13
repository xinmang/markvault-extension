import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TabCollectionView } from '@/popup/TabCollectionView';

const service = vi.hoisted(() => ({
  getCurrentWindowTabs: vi.fn(), collectCurrentWindowTabs: vi.fn(), retryCollectedTabNotes: vi.fn(), closeTabs: vi.fn(),
}));
vi.mock('@/lib/services/tab-collection', () => service);
vi.mock('@/lib/i18n', () => ({ t: (key: string) => key }));
vi.mock('@/lib/utils/logger', () => ({ logger: { log: vi.fn(), error: vi.fn() } }));

const site = { apiUrl: 'https://vault.test', apiKey: 'test' };
const tabs = [1, 2].map(id => ({ id, title: '同一网页', url: 'https://page.test/' }));
const groups = [{ id: 'g', title: '已存分组', is_folder: false, items: [] }];
const request = vi.fn<typeof fetch>();
const me = (permissions: string[]) => Response.json({ data: { api_key: { permissions } } });
const list = () => Response.json({ data: { tab_groups: groups, meta: { has_more: false } } });
let root: Root;
let host: HTMLDivElement;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', request);
  service.getCurrentWindowTabs.mockResolvedValue([...tabs, { id: 3, url: 'chrome://settings' }, { id: 4, url: 'file:///tmp/test' }]);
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

async function mount(permissions = ['tab_groups.*'], config = site) {
  request.mockResolvedValueOnce(me(permissions));
  if (permissions.some(item => item === 'tab_groups.*' || item === 'tab_groups.read')) request.mockResolvedValueOnce(list());
  await act(async () => root.render(<TabCollectionView config={config} onBack={vi.fn()} />));
}
function button(key: string) {
  return [...host.querySelectorAll('button')].find(node => node.textContent === key)!;
}
async function click(btn: HTMLButtonElement) {
  await act(async () => btn.click());
}
function write(field: HTMLTextAreaElement, text: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, text);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
const editors = () => host.querySelectorAll<HTMLButtonElement>('main li button[aria-expanded]');

describe('收纳弹窗的权限和独立草稿', () => {
  it('同网址的草稿按标签页隔离，切换分组视图保留草稿，未勾选的超长内容不阻塞收纳', async () => {
    await mount();
    expect(editors()).toHaveLength(2);
    await click(editors()[0]);
    await click(editors()[1]);
    const [a, b] = host.querySelectorAll<HTMLTextAreaElement>('main textarea');
    write(a, '🌿'.repeat(2000));
    write(b, '第二篇');
    expect(button('tab_collection_collect').disabled).toBe(false);
    write(a, '🌿'.repeat(2001));
    expect(button('tab_collection_collect').disabled).toBe(true);
    await click(host.querySelector<HTMLButtonElement>('main button[aria-pressed]')!);
    expect(button('tab_collection_collect').disabled).toBe(false);
    await click(button('tab_collection_saved'));
    expect(host.querySelector('select')?.value).toBe('g');
    await click(button('tab_collection_current'));
    expect(host.querySelector<HTMLTextAreaElement>('main textarea')?.value).toBe('第二篇');
    service.collectCurrentWindowTabs.mockResolvedValue({ success: true, collectedTabIds: [2] });
    await click(button('tab_collection_collect'));
    expect(service.collectCurrentWindowTabs).toHaveBeenCalledWith(site, new Set([2]), expect.objectContaining({
      mode: 'new', displayedUrls: new Map(tabs.map(tab => [tab.id, tab.url])),
    }));
    expect(button('tab_collection_close_tabs')).toBeTruthy();
    expect(host.querySelector<HTMLTextAreaElement>('main textarea')).toBeNull();
  });

  it('切换密钥清空草稿和上一个连接的已保存组', async () => {
    await mount();
    await click(editors()[0]);
    write(host.querySelector('textarea')!, '上一连接的草稿');
    await click(button('tab_collection_saved'));
    await mount(['tab_groups.*'], { ...site, apiKey: 'different' });
    expect(host.querySelector('select')).toBeNull();
    await click(editors()[0]);
    expect(host.querySelector('textarea')?.value).toBe('');
    expect(host.innerHTML).not.toContain('different');
  });

  it('只有创建权限时不读取组，也不显示备注入口', async () => {
    await mount(['tab_groups.create']);
    expect(request).toHaveBeenCalledTimes(1);
    expect(button('tab_collection_collect').disabled).toBe(false);
    expect(editors()).toHaveLength(0);
    await click(button('tab_collection_saved'));
    expect(host.textContent).toContain('tab_collection_no_read');
  });

  it('读写已有分组但没有创建权限时，选项默认选中已有组', async () => {
    await mount(['tab_groups.read', 'tab_groups.update', 'tab_groups.note']);
    expect(button('tab_collection_collect')).toBeUndefined();
    expect(editors()).toHaveLength(2);
    await click(button('tab_collection_options'));
    expect(host.querySelector<HTMLSelectElement>('[role="dialog"] select')?.value).toBe('g');
    expect(host.querySelector<HTMLButtonElement>('[title="collection_create_group"]')?.disabled).toBe(true);
  });

  it('自定义密钥无法读取 /me 时仍能加载分组，网络故障可单独重试', async () => {
    request.mockResolvedValueOnce(Response.json({}, { status: 403 })).mockResolvedValueOnce(Response.json({}, { status: 503 }))
      .mockResolvedValueOnce(Response.json({}, { status: 403 })).mockResolvedValueOnce(list());
    await act(async () => root.render(<TabCollectionView config={site} onBack={vi.fn()} />));
    await click(button('tab_collection_saved'));
    await click(button('btn_retry'));
    expect(host.querySelector('select')?.value).toBe('g');
    expect(request).toHaveBeenCalledTimes(4);
  });

  it('分组成功时仅保留失败草稿，重试备注前不允许重发收纳或关闭标签页', async () => {
    const notes = [{ tabId: 1, itemId: 'i', content: '待重试的备注' }];
    service.collectCurrentWindowTabs.mockResolvedValue({ success: true, pendingNotes: notes });
    service.retryCollectedTabNotes.mockResolvedValue([]);
    await mount();
    await click(editors()[0]);
    write(host.querySelector('textarea')!, notes[0].content);
    await click(button('tab_collection_collect'));
    expect(host.textContent).toContain(notes[0].content);
    expect(button('tab_collection_collect')).toBeUndefined();
    expect(button('tab_collection_close_tabs')).toBeUndefined();
    await click(button('tab_collection_retry_notes'));
    expect(service.collectCurrentWindowTabs).toHaveBeenCalledTimes(1);
    expect(service.retryCollectedTabNotes).toHaveBeenCalledExactlyOnceWith(site, notes);
    expect(button('tab_collection_keep_tabs')).toBeTruthy();
    expect(host.textContent).not.toContain(notes[0].content);
  });
});
