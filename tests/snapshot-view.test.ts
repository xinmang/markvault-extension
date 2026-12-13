import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BookmarkInfo } from '@/components/bookmark-exists/BookmarkInfo';
import { StorageService } from '@/lib/utils/storage';

vi.mock('@/lib/utils/storage', () => ({ StorageService: { getTMarksConfig: vi.fn() } }));
vi.mock('@/lib/i18n', () => ({ t: (key: string) => key }));
vi.mock('@/lib/utils/logger', () => ({ logger: { log: vi.fn(), error: vi.fn() } }));

const config = { bookmarkApiUrl: 'https://vault.example/team/api/', bookmarkApiKey: 'test-key' };
const bookmark = {
  id: 'b1', title: '书签', created_at: '2026-01-01', url: 'https://example.org',
  tags: [], has_snapshot: true, snapshot_count: 2,
};
const signed = '/api/v1/bookmarks/b1/snapshots/s2/view?a=view&exp=2000000000&sig=x%2By%2fZ%3D&u=one+two';
const latest = { is_latest: true, view_url: signed };
const getConfig = vi.mocked(StorageService.getTMarksConfig);
const request = vi.fn<typeof fetch>();
const createTab = vi.fn();
let root: Root;
let host: HTMLDivElement;

function list(...snapshots: unknown[]) {
  return Response.json({ data: { snapshots, total: snapshots.length } });
}

function render(disabled = false, hasSnapshot = true) {
  act(() => root.render(createElement(BookmarkInfo, {
    bookmark: { ...bookmark, has_snapshot: hasSnapshot }, disabled,
  })));
}

function button() {
  return host.querySelector('button')!;
}

async function click() {
  await act(async () => { button().click(); });
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', request.mockReset());
  vi.stubGlobal('chrome', { tabs: { create: createTab.mockReset() } });
  getConfig.mockReset().mockResolvedValue(config);
  host = document.createElement('div');
  root = createRoot(host);
  render();
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

describe('已收藏弹窗查看快照', () => {
  it('点击后才按配置请求，按最新标记选择并原样保留签名，再次查看会重新取链接', async () => {
    expect(getConfig).not.toHaveBeenCalled();
    expect(host.querySelector('a')).toBeNull();
    request.mockResolvedValueOnce(list({ is_latest: false, view_url: '/api/old' }, latest))
      .mockResolvedValueOnce(list({ ...latest, view_url: signed.replace('x%2B', 'new%2B') }));
    await click();
    const [url, options] = request.mock.calls[0];
    expect(url).toBe('https://vault.example/team/api/tab/bookmarks/b1/snapshots');
    expect(options).toMatchObject({ method: 'GET', redirect: 'error', cache: 'no-store' });
    expect(new Headers(options?.headers).get('X-API-Key')).toBe(config.bookmarkApiKey);
    expect(createTab).toHaveBeenCalledWith({ url: `https://vault.example/team${signed}` });
    expect(host.innerHTML).not.toMatch(/vault\.example|test-key|sig=/);
    await click();
    expect(getConfig).toHaveBeenCalledTimes(2);
    expect(createTab).toHaveBeenLastCalledWith({ url: `https://vault.example/team${signed.replace('x%2B', 'new%2B')}` });
  });

  it.each([
    ['https://vault.example', signed, `https://vault.example${signed}`],
    ['https://vault.example/team/', signed.slice(1), `https://vault.example/team${signed}`],
    [config.bookmarkApiUrl, `/team${signed}`, `https://vault.example/team${signed}`],
    [config.bookmarkApiUrl, `https://vault.example/team${signed}`, `https://vault.example/team${signed}`],
    ['http://localhost:8787/api', signed, `http://localhost:8787${signed}`],
  ])('正确处理实例地址 %s 与返回路径 %s', async (bookmarkApiUrl, view_url, url) => {
    getConfig.mockResolvedValue({ ...config, bookmarkApiUrl });
    request.mockResolvedValue(list({ ...latest, view_url }));
    await click();
    expect(createTab).toHaveBeenCalledWith({ url });
  });

  it.each([
    'https://other.example/api/view', '//other.example/api/view', 'http://vault.example/api/view',
    'https://vault.example:8443/api/view', 'https://user@vault.example/api/view', 'javascript:void(0)',
    '/other/api/view', '', undefined,
  ])('拒绝不属于实例或缺失的链接 %s', async (view_url) => {
    request.mockResolvedValue(list({ ...latest, view_url }));
    await click();
    expect(createTab).not.toHaveBeenCalled();
    expect(host.querySelector('[role=alert]')?.textContent).toBe('error_unknown_operation');
  });

  it('未标记最新版时不打开历史快照', async () => {
    request.mockResolvedValue(list({ ...latest, is_latest: false }));
    await click();
    expect(createTab).not.toHaveBeenCalled();
    expect(host.querySelector('[role=alert]')).not.toBeNull();
  });

  it('空列表替换过时的数量，支持重试，无快照的书签隐藏入口', async () => {
    request.mockResolvedValueOnce(list()).mockResolvedValueOnce(list(latest));
    await click();
    expect(createTab).not.toHaveBeenCalled();
    expect(host.textContent).toContain('no_snapshot');
    expect(button().textContent).toBe('btn_retry');
    await click();
    expect(createTab).toHaveBeenCalledTimes(1);
    render(false, false);
    expect(button()).toBeNull();
  });

  it('配置不全、主站报错、浏览器拒绝打开时允许重试且不展示错误详情', async () => {
    getConfig.mockResolvedValueOnce({ ...config, bookmarkApiKey: ' ' });
    const detail = `https://vault.example${signed} test-key`;
    request.mockResolvedValueOnce(Response.json({ message: detail }, { status: 403 }))
      .mockImplementation(async () => list(latest));
    createTab.mockRejectedValueOnce(new Error(detail));
    for (let i = 0; i < 3; i++) {
      await click();
      expect(host.querySelector('[role=alert]')?.textContent).toBe('error_unknown_operation');
      expect(host.innerHTML).not.toMatch(/vault\.example|test-key|sig=/);
      expect(button().disabled).toBe(false);
    }
    expect(request).toHaveBeenCalledTimes(2);
    await click();
    expect(host.querySelector('[role=alert]')).toBeNull();
  });

  it('加载中拦截重复点击，弹窗关闭后忽略迟到的响应', async () => {
    let finish!: (response: Response) => void;
    request.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    await click();
    expect(button().disabled).toBe(true);
    expect(button().textContent).toBe('loading');
    await click();
    expect(request).toHaveBeenCalledTimes(1);
    render(true);
    expect(request.mock.calls[0][1]?.signal?.aborted).toBe(true);
    await act(async () => { finish(list(latest)); });
    expect(createTab).not.toHaveBeenCalled();
  });
});
