import { afterEach, describe, expect, it, vi } from 'vitest';
import { BookmarksAPI } from '@/lib/api/bookmarks';
import { isMarkVaultPage, notifyMarkVaultChanged } from '@/lib/utils/markvault-events';
import { setupMessageHandler } from '@/content/handlers/message-handler';

vi.mock('@/content/page-notes', () => ({ setupPageNotes: vi.fn() }));
vi.mock('@/content/extractors', () => ({ PageContentExtractor: class {} }));

afterEach(() => vi.unstubAllGlobals());

describe('主站数据刷新通知', () => {
  it('仅通知同协议、主机、端口及部署目录下的顶层页面，并容忍已关闭的标签页', async () => {
    const base = 'https://example.com:8787/team';
    const tabs = [base, `${base}/?page=1`, `${base}2/`, 'https://example.com/team',
      'https://sub.example.com:8787/team', 'http://example.com:8787/team', 'about:blank', undefined,
    ].map((url, id) => ({ id, url }));
    const query = vi.fn().mockResolvedValue(tabs);
    const sendMessage = vi.fn().mockRejectedValueOnce(new Error('标签页已关闭'));
    vi.stubGlobal('chrome', { tabs: { query, sendMessage } });
    await notifyMarkVaultChanged(`${base}/api/`);
    expect(query).toHaveBeenCalledWith({ url: 'https://example.com/*' });
    expect(sendMessage.mock.calls).toEqual([0, 1].map(id => [id, {
      type: 'TMARKS_WEB_DATA_CHANGED', payload: { base },
    }, { frameId: 0 }]));
    expect(isMarkVaultPage('not-a-url', base)).toBe(false);
  });

  it('跨页导航后不再转发消息，匹配时只触发一次主站监听的无数据事件', () => {
    const addListener = vi.fn();
    const onChange = vi.fn();
    vi.stubGlobal('chrome', { runtime: { onMessage: { addListener } } });
    window.addEventListener('markvault:data-changed', onChange);
    try {
      setupMessageHandler();
      setupMessageHandler();
      expect(addListener).toHaveBeenCalledTimes(1);
      const receive = addListener.mock.calls[0][0];
      const respond = vi.fn();
      for (const base of ['https://other.example', location.origin + '/elsewhere', undefined]) {
        receive({ type: 'TMARKS_WEB_DATA_CHANGED', payload: { base } }, {}, respond);
      }
      expect(onChange).not.toHaveBeenCalled();
      receive({ type: 'TMARKS_WEB_DATA_CHANGED', payload: { base: location.origin } }, {}, respond);
      expect(onChange).toHaveBeenCalledTimes(1);
      expect(onChange.mock.calls[0][0].detail).toBeUndefined();
      expect(respond).toHaveBeenCalledWith({ success: true });
    } finally {
      window.removeEventListener('markvault:data-changed', onChange);
      Reflect.deleteProperty(window, '__AITMARKS_CONTENT_SCRIPT_LOADED__');
    }
  });

  it('通知失败不改变写入结果', async () => {
    vi.stubGlobal('chrome', { tabs: { query: vi.fn().mockRejectedValue(new Error('不可用')) } });
    await expect(notifyMarkVaultChanged('https://example.org/')).resolves.toBeUndefined();
  });
});

it('移入回收站使用普通 DELETE，接受 204 响应，不触发永久删除', async () => {
  const request = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', request);
  await new BookmarksAPI({ apiKey: 'test', baseUrl: 'https://vault.example/api' }).trashBookmark('a/b');
  expect(request).toHaveBeenCalledWith('https://vault.example/api/tab/bookmarks/a%2Fb', expect.objectContaining({ method: 'DELETE' }));
});
