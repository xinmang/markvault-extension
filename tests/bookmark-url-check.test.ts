import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BookmarksAPI } from '@/lib/api/bookmarks';

const page = 'https://example.org/path?q=a+b&next=%2Fabc#section';
const saved = { id: 'saved', url: page, deleted_at: null };
const deleted = { ...saved, id: 'deleted', deleted_at: '2026-12-01T00:00:00Z' };
const fetchMock = vi.fn<typeof fetch>();
let api: BookmarksAPI;

function list(bookmarks: object[], next?: string) {
  return Response.json({ data: { bookmarks, meta: { has_more: Boolean(next), next_cursor: next } } });
}

function requestUrl(index: number) {
  return new URL(String(fetchMock.mock.calls[index][0]));
}

beforeEach(() => {
  api = new BookmarksAPI({ baseUrl: 'https://vault.example', apiKey: 'test' });
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => vi.unstubAllGlobals());

describe('书签网址精确查询', () => {
  it('原样传递网址中的加号、查询参数和片段，精确命中只需一次请求', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ data: { exists: true, bookmark: saved } }));
    expect(await api.findMatchingBookmark(page)).toEqual(saved);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1]?.method).toBe('GET');
    expect(requestUrl(0).pathname).toBe('/api/tab/bookmarks/check-url');
    expect([...requestUrl(0).searchParams]).toEqual([['url', page]]);
  });

  it('非网页地址直接返回空结果', async () => {
    expect(await api.findMatchingBookmark('chrome://bookmarks/')).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    { exists: false, bookmark: saved },
    { exists: true },
    { exists: true, bookmark: { id: 'missing-url' } },
    { exists: true, bookmark: { ...saved, url: 'https://example.org/path' } },
    { exists: true, bookmark: deleted },
  ])('精确响应不可信时继续查找，列表也排除已删除记录 %#', async data => {
    fetchMock.mockResolvedValueOnce(Response.json({ data }))
      .mockResolvedValueOnce(list([deleted, { ...saved, id: 'active' }]));
    expect((await api.findMatchingBookmark(page))?.id).toBe('active');
    expect(requestUrl(1).searchParams.get('keyword')).toBe(page);
  });

  it('合并同主题并发查询，按原始地址、规范化地址和主题 ID 跨页查找', async () => {
    const topic = 'https://linux.do/t/new-title/123/9?ref=home#reply';
    const otherFloor = 'https://linux.do/t/123/5';
    const found = { id: 'topic', url: 'https://www.linux.do/t/old-title/123/1' };
    fetchMock.mockResolvedValueOnce(Response.json({ data: { exists: false } }))
      .mockResolvedValueOnce(list([]))
      .mockResolvedValueOnce(list([{ id: 'different', url: 'https://linux.do/t/1234' }], 'next'))
      .mockResolvedValueOnce(list([found]));
    expect(await Promise.all([api.findMatchingBookmark(topic), api.hasMatchingUrl(otherFloor)]))
      .toEqual([found, true]);
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(requestUrl(0).searchParams.get('url')).toBe(topic);
    expect(requestUrl(1).searchParams.get('keyword')).toBe('https://linux.do/t/123');
    expect(requestUrl(2).searchParams.get('keyword')).toBe('123');
    expect(requestUrl(3).searchParams.get('page_cursor')).toBe('next');
  });

  it('只复用进行中的查询，新增和删除后重新读取', async () => {
    const miss = () => fetchMock.mockResolvedValueOnce(Response.json({ data: { exists: false } }))
      .mockResolvedValueOnce(list([])).mockResolvedValueOnce(list([]));
    miss();
    expect(await api.hasMatchingUrl(page)).toBe(false);
    fetchMock.mockResolvedValueOnce(Response.json({ data: { exists: true, bookmark: saved } }));
    expect(await Promise.all([api.findMatchingBookmark(page), api.hasMatchingUrl(page)])).toEqual([saved, true]);
    miss();
    expect(await api.findMatchingBookmark(page)).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(7);
  });

  it.each([404, 405, 501])('旧服务不支持精确接口时回退列表查询，HTTP %i', async status => {
    fetchMock.mockResolvedValueOnce(new Response('Unsupported', { status })).mockResolvedValueOnce(list([saved]));
    expect(await api.findMatchingBookmark(page)).toEqual(saved);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(requestUrl(1).pathname).toBe('/api/tab/bookmarks');
  });

  it.each([401, 403, 429, 500, 503])('HTTP %i 直接抛出，不追加列表请求', async status => {
    fetchMock.mockResolvedValueOnce(new Response('Failed', { status }));
    await expect(api.findMatchingBookmark(page)).rejects.toMatchObject({ status });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    [new TypeError('offline'), 'NETWORK_ERROR'],
    [new DOMException('timeout', 'AbortError'), 'REQUEST_TIMEOUT'],
  ])('并发请求共享失败结果，后续可重新查询 %s', async (error, code) => {
    fetchMock.mockRejectedValueOnce(error);
    const outcomes = await Promise.allSettled([api.findMatchingBookmark(page), api.hasMatchingUrl(page)]);
    for (const outcome of outcomes) expect(outcome).toMatchObject({ status: 'rejected', reason: { code } });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fetchMock.mockResolvedValueOnce(Response.json({ data: { exists: true, bookmark: saved } }));
    expect(await api.findMatchingBookmark(page)).toEqual(saved);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
