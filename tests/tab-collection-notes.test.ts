import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { collectCurrentWindowTabs, retryCollectedTabNotes } from '@/lib/services/tab-collection';
import { useTabCollectionHandlers } from '@/popup/hooks/useTabCollectionHandlers';

const { api, db, notify, log } = vi.hoisted(() => ({
  api: {
    getTabGroup: vi.fn(), createTabGroup: vi.fn(), addItemsToGroup: vi.fn(), createItemNote: vi.fn(),
  },
  db: { tabGroups: { add: vi.fn(), update: vi.fn() }, tabGroupItems: { bulkPut: vi.fn() } },
  notify: vi.fn(), log: vi.fn(),
}));
vi.mock('@/lib/api', () => ({ createTMarksClient: () => ({ tabGroups: api }) }));
vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/i18n', () => ({ t: (key: string) => key }));
vi.mock('@/lib/utils/markvault-events', () => ({ notifyMarkVaultChanged: notify }));
vi.mock('@/lib/utils/logger', () => ({ logger: { error: log } }));

const config = { apiUrl: 'https://example.org', apiKey: 'test' };
const page = { url: 'https://example.com/', title: '同一个网页' };
const tabs = [1, 2, 3].map(id => ({ id, ...page }));
const selected = new Set([1, 2, 3]);
const displayedUrls = new Map(tabs.map(tab => [tab.id, tab.url]));
const noteDrafts = new Map([[3, '  第三条私密备注  '], [1, '第一条私密备注']]);
const options = { mode: 'new', noteDrafts, displayedUrls } as const;
const append = { ...options, mode: 'existing', targetId: 'group' } as const;
const item = (id: string, position: number) => ({ id, position, group_id: 'group', ...page });
const created = tabs.map((tab, index) => item(`new-${tab.id}`, index));
const old = [item('old-a', 1), item('old-b', 4)];
const all = [...old, ...tabs.map((tab, index) => item(`new-${tab.id}`, 5 + index))];
const group = (items?: typeof created) => ({ data: { tab_group: { id: 'group', items, item_count: items?.length } } });
const query = vi.fn();
const remove = vi.fn();
let root: Root | undefined;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('chrome', { tabs: { query, remove } });
  query.mockImplementation((_, callback) => callback(tabs));
  api.createTabGroup.mockResolvedValue(group(created));
  api.getTabGroup.mockResolvedValue(group([...old].reverse()));
  api.addItemsToGroup.mockResolvedValue({ data: { added_count: 3, total_items: 5, items: all } });
  api.createItemNote.mockResolvedValue(undefined);
  db.tabGroups.add.mockResolvedValue(10);
});

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe('收集时的独立备注', () => {
  it.each(['new', 'folder'] as const)('%s 按实际标签顺序区分同名同网址，备注不进入组请求或缓存', async mode => {
    const result = await collectCurrentWindowTabs(config, selected, { ...options, mode, targetId: 'folder' });
    expect(result).toMatchObject({ success: true, groupId: 'group', collectedTabIds: [1, 2, 3] });
    expect(result.pendingNotes).toBeUndefined();
    expect(api.createTabGroup).toHaveBeenCalledExactlyOnceWith({
      parent_id: mode === 'folder' ? 'folder' : null,
      title: undefined, items: tabs.map(() => ({ ...page, favicon: expect.any(String) })),
    });
    expect(api.getTabGroup).not.toHaveBeenCalled();
    expect(api.createItemNote.mock.calls).toEqual([['new-3', '第三条私密备注'], ['new-1', '第一条私密备注']]);
    expect(db.tabGroups.add).toHaveBeenCalledWith(expect.objectContaining({ remoteId: 'group' }));
    expect(JSON.stringify([db.tabGroups.add.mock.calls, db.tabGroupItems.bulkPut.mock.calls])).not.toContain('私密备注');
    expect(notify).toHaveBeenCalledExactlyOnceWith(config.apiUrl);
  });

  it('追加前取详情，允许旧项置顶顺序不同和位置不连续，跳过旧项及无备注项', async () => {
    const result = await collectCurrentWindowTabs(config, selected, append);
    expect(result.success).toBe(true);
    expect(api.getTabGroup).toHaveBeenCalledExactlyOnceWith('group');
    expect(api.getTabGroup).toHaveBeenCalledBefore(api.addItemsToGroup);
    expect(api.addItemsToGroup).toHaveBeenCalledBefore(api.createItemNote);
    expect(JSON.stringify(api.addItemsToGroup.mock.calls)).not.toContain('私密备注');
    expect(api.createItemNote.mock.calls).toEqual([['new-3', '第三条私密备注'], ['new-1', '第一条私密备注']]);
    expect(notify).toHaveBeenCalledExactlyOnceWith(config.apiUrl);
    expect(db.tabGroups.add).not.toHaveBeenCalled();
  });

  it.each([
    ['追加数量不符', { added_count: 2 }],
    ['总数不符', { total_items: 6 }],
    ['没有返回列表', { items: undefined }],
    ['有并发追加', { items: [...all, item('other', 8)], total_items: 6 }],
    ['有旧项消失', { items: [item('other', 1), ...all.slice(1)] }],
    ['旧 ID 重复', { items: [...all.slice(0, 4), item('old-a', 7)] }],
    ['同网址次序异常', { items: [...old, all[3], all[2], all[4]] }],
    ['跨组', { items: [...all.slice(0, 4), { ...all[4], group_id: 'other' }] }],
    ['标题不符', { items: [...all.slice(0, 4), { ...all[4], title: '别的标题' }] }],
    ['网址不符', { items: [...all.slice(0, 4), { ...all[4], url: 'https://other.example' }] }],
  ])('追加结果有歧义时保留所有正文且不尝试写入，%s', async (_, changes) => {
    api.addItemsToGroup.mockResolvedValue({ data: { added_count: 3, total_items: 5, items: all, ...changes } });
    const result = await collectCurrentWindowTabs(config, selected, append);
    expect(result.success).toBe(true);
    expect(result.pendingNotes).toEqual([{ tabId: 3, content: '第三条私密备注' }, { tabId: 1, content: '第一条私密备注' }]);
    expect(api.createItemNote).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledOnce();
  });

  it('无法取得可靠快照时在追加前终止', async () => {
    api.getTabGroup.mockResolvedValue(group());
    expect(await collectCurrentWindowTabs(config, selected, append)).toMatchObject({ success: false });
    expect(api.addItemsToGroup).not.toHaveBeenCalled();
    expect(api.createItemNote).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });

  it('空白、未选中草稿不读快照也不写备注，关闭列表只包含可收集项', async () => {
    query.mockImplementation((_, callback) => callback([...tabs, { id: 4, url: 'file:///local' }, { id: 5, url: 'chrome://history' }]));
    const result = await collectCurrentWindowTabs(config, new Set([1, 4, 5, 6]), {
      ...append, noteDrafts: new Map([[1, ' \u0085\u3000\n'], [3, '字'.repeat(2001)]]),
    });
    expect(result).toMatchObject({ success: true, collectedTabIds: [1] });
    expect(api.addItemsToGroup.mock.calls[0][1].items).toHaveLength(1);
    expect(api.getTabGroup).not.toHaveBeenCalled();
    expect(api.createItemNote).not.toHaveBeenCalled();
  });

  it('去首尾空白后按 Unicode 码点限制 2000，超长在写组前拒绝', async () => {
    const content = '🌍'.repeat(2000);
    const collect = (draft: string) => collectCurrentWindowTabs(config, selected, {
      ...options, noteDrafts: new Map([[1, draft]]),
    });
    expect(await collect(content + '字')).toEqual({ success: false, error: 'tab_collection_note_too_long' });
    expect(api.createTabGroup).not.toHaveBeenCalled();
    expect(db.tabGroups.add).not.toHaveBeenCalled();
    await collect(`\n\u0085${content}\u3000`);
    expect(api.createItemNote).toHaveBeenCalledExactlyOnceWith('new-1', content);
  });

  it.each([[], [{ ...tabs[0], url: page.url + '#next' }], [{ ...tabs[0], pendingUrl: 'https://next.example/' }]])(
    '关闭、已经导航或正在导航时拒绝整批写入 %#', async (...currentTabs) => {
      query.mockImplementation((_, callback) => callback([...currentTabs, ...tabs.slice(1)]));
      expect(await collectCurrentWindowTabs(config, selected, append)).toEqual({ success: false, error: 'tab_collection_note_tab_changed' });
      expect(api.getTabGroup).not.toHaveBeenCalled();
      expect(api.addItemsToGroup).not.toHaveBeenCalled();
    },
  );

  it('网络失败时带备注的组不进入离线队列，无备注沿用本地副本且只保存一次', async () => {
    api.createTabGroup.mockRejectedValue(new Error('Network error'));
    expect(await collectCurrentWindowTabs(config, selected, options)).toMatchObject({ success: false });
    expect(db.tabGroups.add).not.toHaveBeenCalled();
    expect(await collectCurrentWindowTabs(config, selected)).toMatchObject({ success: true, offline: true, groupId: '10' });
    expect(db.tabGroups.add).toHaveBeenCalledOnce();
    expect(api.createItemNote).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });

  it('主站已建组时缓存失败不阻断备注，写入异常正文不进日志', async () => {
    db.tabGroups.add.mockRejectedValue(new Error('缓存不可用'));
    api.createItemNote.mockRejectedValueOnce(new Error('第三条私密备注'));
    const result = await collectCurrentWindowTabs(config, selected, options);
    expect(result).toMatchObject({ success: true, pendingNotes: [{ tabId: 3, itemId: 'new-3', content: '第三条私密备注' }] });
    expect(api.createItemNote).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(log.mock.calls)).not.toContain('私密备注');
    expect(notify).toHaveBeenCalledOnce();
  });

  it('重试只提交确定的 ID，未关联的正文继续保留', async () => {
    const unknown = { tabId: 1, content: '无法确认' };
    expect(await retryCollectedTabNotes(config, [unknown, { tabId: 2, itemId: 'two', content: '已确认' }])).toEqual([unknown]);
    expect(api.createItemNote).toHaveBeenCalledExactlyOnceWith('two', '已确认');
    expect(notify).toHaveBeenCalledOnce();
  });
});

function mountHandlers() {
  const props = {
    config, tabs, selectedTabIds: selected, noteDrafts: new Map(noteDrafts), groups: [],
    setSelectedTabIds: vi.fn(), setIsCollecting: vi.fn(), setError: vi.fn(), setSuccessMessage: vi.fn(),
    setShowCloseConfirm: vi.fn(), setCollectedTabIds: vi.fn(), setShowOptionsDialog: vi.fn(), setGroups: vi.fn(),
  };
  let current: ReturnType<typeof useTabCollectionHandlers>;
  function Harness() {
    current = useTabCollectionHandlers(props);
    return null;
  }
  root = createRoot(document.createElement('div'));
  act(() => root!.render(createElement(Harness)));
  return { props, get handlers() { return current; } };
}

describe('弹窗收集与重试', () => {
  it('没有备注时直接显示关闭确认，不读取快照或写备注', async () => {
    const view = mountHandlers();
    view.props.noteDrafts.clear();
    await act(async () => view.handlers.handleQuickCollect());
    expect(view.handlers.pendingNotes).toEqual([]);
    expect(view.props.setShowCloseConfirm).toHaveBeenLastCalledWith(true);
    expect(view.props.setSuccessMessage).toHaveBeenLastCalledWith('msg_tabs_collected');
    expect(api.getTabGroup).not.toHaveBeenCalled();
    expect(api.createItemNote).not.toHaveBeenCalled();
    expect(db.tabGroups.update).toHaveBeenCalledExactlyOnceWith(10, { remoteId: 'group' });
    expect(remove).not.toHaveBeenCalled();
  });

  it('快速收集防双击，部分成功后只重试失败的原始正文，不关闭标签页', async () => {
    api.createItemNote.mockRejectedValueOnce(new Error('响应丢失'));
    const view = mountHandlers();
    const { props, handlers: first } = view;
    await act(async () => {
      await Promise.all([first.handleQuickCollect(), first.handleQuickCollect()]);
      first.handleShowOptions();
      await first.handleConfirmCollection({ mode: 'existing', targetId: 'group' });
      await first.handleCloseTabs([3]);
    });
    expect(props.setShowOptionsDialog).not.toHaveBeenCalled();
    expect(props.setShowCloseConfirm).not.toHaveBeenCalledWith(true);
    expect(props.setError).toHaveBeenLastCalledWith('tab_collection_notes_pending');
    expect(props.setCollectedTabIds).toHaveBeenCalledExactlyOnceWith([1, 2, 3]);
    expect(view.handlers.pendingNotes).toEqual([{ tabId: 3, itemId: 'new-3', content: '第三条私密备注' }]);
    expect(api.createItemNote).toHaveBeenCalledTimes(2);
    expect(notify).toHaveBeenCalledOnce();

    props.noteDrafts.set(3, '已更改的草稿');
    await act(async () => {
      const retry = view.handlers.retryPendingNotes();
      view.handlers.finishWithoutNotes();
      await Promise.all([retry, view.handlers.retryPendingNotes()]);
      await first.retryPendingNotes();
    });
    expect(api.createItemNote.mock.calls).toEqual([
      ['new-3', '第三条私密备注'], ['new-1', '第一条私密备注'], ['new-3', '第三条私密备注'],
    ]);
    expect(view.handlers.pendingNotes).toEqual([]);
    expect(api.createTabGroup).toHaveBeenCalledOnce();
    expect(api.addItemsToGroup).not.toHaveBeenCalled();
    expect(query).toHaveBeenCalledOnce();
    expect(notify).toHaveBeenCalledTimes(2);
    expect(props.setError).toHaveBeenLastCalledWith(null);
    expect(props.setIsCollecting).toHaveBeenLastCalledWith(false);
    expect(props.setShowCloseConfirm).toHaveBeenLastCalledWith(true);
    expect(remove).not.toHaveBeenCalled();
  });

  it('追加后的多轮重试逐次移除确认项，不能再次收集', async () => {
    api.createItemNote.mockRejectedValue(new Error('未确认'));
    const view = mountHandlers();
    const option = { mode: 'existing', targetId: 'group' } as const;
    await act(async () => view.handlers.handleConfirmCollection(option));
    expect(view.handlers.pendingNotes).toHaveLength(2);
    api.createItemNote.mockResolvedValueOnce(undefined);
    await act(async () => view.handlers.retryPendingNotes());
    expect(view.handlers.pendingNotes).toEqual([{ tabId: 1, itemId: 'new-1', content: '第一条私密备注' }]);
    await act(async () => {
      await view.handlers.handleQuickCollect();
      await view.handlers.handleConfirmCollection(option);
      await view.handlers.retryPendingNotes();
    });
    expect(view.props.setShowCloseConfirm).not.toHaveBeenCalledWith(true);
    expect(api.createItemNote.mock.calls.map(([id]) => id)).toEqual(['new-3', 'new-1', 'new-3', 'new-1', 'new-1']);
    expect(api.addItemsToGroup).toHaveBeenCalledOnce();
    expect(api.createTabGroup).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledTimes(2);
    act(() => view.handlers.finishWithoutNotes());
    expect(view.handlers.pendingNotes).toEqual([]);
    expect(view.props.setShowCloseConfirm).toHaveBeenLastCalledWith(true);
    expect(remove).not.toHaveBeenCalled();
  });

  it('文件夹内建组只返回组 ID 时可复制正文，重试无效，放弃后才显示确认', async () => {
    api.createTabGroup.mockResolvedValue(group());
    const view = mountHandlers();
    await act(async () => view.handlers.handleConfirmCollection({ mode: 'folder', targetId: 'folder' }));
    expect(view.handlers.pendingNotes).toEqual([{ tabId: 3, content: '第三条私密备注' }, { tabId: 1, content: '第一条私密备注' }]);
    await act(async () => view.handlers.retryPendingNotes());
    expect(view.props.setShowCloseConfirm).not.toHaveBeenCalledWith(true);
    act(() => view.handlers.finishWithoutNotes());
    expect(view.handlers.pendingNotes).toEqual([]);
    expect(api.createItemNote).not.toHaveBeenCalled();
    expect(view.props.setShowCloseConfirm).toHaveBeenLastCalledWith(true);
    expect(view.props.setError).toHaveBeenLastCalledWith(null);
    expect(remove).not.toHaveBeenCalled();
  });

  it('使用展示时的网址校验，真正建组失败后允许再次提交', async () => {
    const view = mountHandlers();
    query.mockImplementationOnce((_, callback) => callback([{ ...tabs[0], url: 'https://next.example/' }, ...tabs.slice(1)]));
    await act(async () => view.handlers.handleQuickCollect());
    expect(view.props.setError).toHaveBeenLastCalledWith('tab_collection_note_tab_changed');
    expect(api.createTabGroup).not.toHaveBeenCalled();
    api.createTabGroup.mockRejectedValueOnce({ status: 403 });
    await act(async () => view.handlers.handleQuickCollect());
    expect(view.props.setError).toHaveBeenLastCalledWith('error_permission_denied');
    expect(view.props.setShowCloseConfirm).not.toHaveBeenCalledWith(true);
    expect(view.handlers.pendingNotes).toEqual([]);
    await act(async () => view.handlers.handleQuickCollect());
    expect(view.props.setShowCloseConfirm).toHaveBeenLastCalledWith(true);
    expect(api.createTabGroup).toHaveBeenCalledTimes(2);
    expect(notify).toHaveBeenCalledOnce();
  });
});
