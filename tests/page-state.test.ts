import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createStore } from 'zustand/vanilla';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { BookmarkModeView } from '@/popup/components/BookmarkModeView';
import { createPageActions, type PageActions } from '@/lib/store/actions/page';
import { createRecommendActions, type RecommendActions } from '@/lib/store/actions/recommend';
import { createUIActions, type UIActions } from '@/lib/store/actions/ui';
import { createTagActions, type TagActions } from '@/lib/store/actions/tags';
import { createBookmarkActions, type BookmarkActions } from '@/lib/store/actions/bookmark';
import type { PageInfo, StorageConfig } from '@/types';

vi.mock('@/lib/i18n', () => ({ t: (key: string) => key }));

type TestState = PageActions & RecommendActions & UIActions & TagActions & BookmarkActions & { config: StorageConfig | null };
const pageA: PageInfo = { url: 'https://example.com/a', title: '页面 A', description: '页面 A 的原始描述' };
const pageB: PageInfo = { url: 'https://example.com/b', title: '页面 B', description: '页面 B 的原始描述' };
const sendMessage = vi.fn();

function deferred() {
  let resolve!: (value: unknown) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function createTestStore() {
  const store = createStore<TestState>((set, get) => ({
    ...createUIActions(set),
    ...createPageActions(set, get),
    ...createTagActions(set, get),
    ...createRecommendActions(set, get),
    ...createBookmarkActions(set, get),
    config: null,
  }));
  store.getState().setCurrentPage({ ...pageA });
  return store;
}

const recommendation = (description: string) => ({
  success: true,
  data: {
    tags: [{ name: '开发', isNew: false, confidence: 0.9 }],
    source: 'ai', translatedTitle: 'AI 中文标题', translatedDescription: description,
  },
});

beforeEach(() => {
  vi.useFakeTimers();
  sendMessage.mockReset();
  vi.stubGlobal('chrome', { runtime: { sendMessage }, notifications: { create: vi.fn() } });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('AI 推荐回填', () => {
  it('切换页面后丢弃旧页面的描述、标签和完成提示', async () => {
    const pending = deferred();
    sendMessage.mockReturnValueOnce(pending.promise);
    const store = createTestStore();
    const work = store.getState().recommendTags();
    store.getState().setCurrentPage({ ...pageB });
    pending.resolve(recommendation('页面 A 的 AI 描述'));
    await work;
    expect(store.getState().currentPage).toEqual(pageB);
    expect(store.getState().selectedTags).toEqual([]);
    expect(store.getState().successMessage).toBeNull();
    expect(store.getState().isRecommending).toBe(false);
  });

  it('切到其他页面再返回原网址，也不接受上次会话的结果', async () => {
    const pending = deferred();
    sendMessage.mockReturnValueOnce(pending.promise);
    const store = createTestStore();
    const work = store.getState().recommendTags();
    store.getState().setCurrentPage({ ...pageB });
    store.getState().setCurrentPage({ ...pageA });
    pending.resolve(recommendation('旧会话描述'));
    await work;
    expect(store.getState().currentPage).toEqual(pageA);
  });

  it('旧请求失败不会污染新页面的错误状态', async () => {
    const pending = deferred();
    sendMessage.mockReturnValueOnce(pending.promise);
    const store = createTestStore();
    const work = store.getState().recommendTags();
    store.getState().setCurrentPage({ ...pageB });
    pending.reject(new Error('旧请求失败'));
    await work;
    expect(store.getState().error).toBeNull();
  });

  it('同一页面的多次推荐乱序返回时保留最新请求结果', async () => {
    const first = deferred();
    const second = deferred();
    sendMessage.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const store = createTestStore();
    const firstWork = store.getState().recommendTags();
    const secondWork = store.getState().recommendTags();
    second.resolve(recommendation('最新描述'));
    await secondWork;
    first.resolve(recommendation('过期描述'));
    await firstWork;
    expect(store.getState().currentPage?.description).toBe('最新描述');
  });

  it('保留用户编辑的标题和描述，保存时发送这些值', async () => {
    const pending = deferred();
    sendMessage.mockReturnValueOnce(pending.promise);
    const store = createTestStore();
    const work = store.getState().recommendTags();
    store.getState().setCurrentPage({ ...pageA, title: '我的标题', description: '我的描述' });
    pending.resolve(recommendation('AI 描述'));
    await work;
    sendMessage.mockResolvedValueOnce({ success: true, data: { success: true } });
    await store.getState().saveBookmark();
    expect(sendMessage).toHaveBeenLastCalledWith(expect.objectContaining({
      type: 'SAVE_BOOKMARK',
      payload: expect.objectContaining({ url: pageA.url, title: '我的标题', description: '我的描述' }),
    }));
  });

  it('只编辑标题时仍可回填未编辑的描述', async () => {
    const pending = deferred();
    sendMessage.mockReturnValueOnce(pending.promise);
    const store = createTestStore();
    const work = store.getState().recommendTags();
    store.getState().setCurrentPage({ ...pageA, title: '我的标题' });
    pending.resolve(recommendation('当前页面的中文描述'));
    await work;
    expect(store.getState().currentPage).toMatchObject({ title: '我的标题', description: '当前页面的中文描述' });
  });

  it('保留用户主动清空的描述', async () => {
    const pending = deferred();
    sendMessage.mockReturnValueOnce(pending.promise);
    const store = createTestStore();
    const work = store.getState().recommendTags();
    store.getState().setCurrentPage({ ...pageA, description: undefined });
    pending.resolve(recommendation('AI 描述'));
    await work;
    expect(store.getState().currentPage?.description).toBeUndefined();
  });

  it('翻译字段是占位字符串时不覆盖当前有效描述', async () => {
    sendMessage.mockResolvedValueOnce({
      success: true,
      data: {
        tags: [{ name: '开发', isNew: false, confidence: 0.9 }],
        source: 'ai',
        translatedTitle: 'undefined',
        translatedDescription: 'null',
      },
    });
    const store = createTestStore();
    await store.getState().recommendTags();
    expect(store.getState().currentPage).toEqual(pageA);
  });

  it('翻译字段是空占位或英文回填时保留当前有效描述', async () => {
    sendMessage.mockResolvedValueOnce({
      success: true,
      data: {
        tags: [{ name: '开发', isNew: false, confidence: 0.9 }],
        source: 'ai',
        translatedTitle: '暂无标题',
        translatedDescription: 'This page has not been translated.',
      },
    });
    const store = createTestStore();
    await store.getState().recommendTags();
    expect(store.getState().currentPage).toEqual(pageA);
  });

  it('有效中文翻译仍会覆盖未编辑的描述', async () => {
    sendMessage.mockResolvedValueOnce(recommendation('当前页面的中文描述'));
    const store = createTestStore();
    await store.getState().recommendTags();
    expect(store.getState().currentPage).toMatchObject({
      title: 'AI 中文标题',
      description: '当前页面的中文描述',
    });
  });

  it('纯分类模型没有翻译字段时保留网页描述', async () => {
    sendMessage.mockResolvedValueOnce({ success: true, data: { tags: [], source: 'ai' } });
    const store = createTestStore();
    await store.getState().recommendTags();
    expect(store.getState().currentPage).toEqual(pageA);
  });

  it('后台失败不会被误报为推荐完成', async () => {
    sendMessage.mockResolvedValueOnce({ success: false, error: '服务暂不可用' });
    const store = createTestStore();
    await store.getState().recommendTags();
    expect(store.getState().error).toBe('服务暂不可用');
    expect(store.getState().successMessage).toBeNull();
  });
});

describe('页面提取状态', () => {
  it('提取乱序完成时只保留最新页面', async () => {
    const first = deferred();
    const second = deferred();
    sendMessage.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const store = createTestStore();
    const firstWork = store.getState().extractPageInfo();
    const secondWork = store.getState().extractPageInfo();
    second.resolve({ success: true, data: pageB });
    await secondWork;
    first.resolve({ success: true, data: pageA });
    await firstWork;
    expect(store.getState().currentPage).toEqual(pageB);
  });

  it('提取失败时不留下可误存的旧页面和标签', async () => {
    sendMessage.mockResolvedValueOnce({ success: false, error: '提取失败' });
    const store = createTestStore();
    store.getState().addCustomTag('旧标签');
    await store.getState().extractPageInfo();
    expect(store.getState().currentPage).toBeNull();
    expect(store.getState().selectedTags).toEqual([]);
    expect(store.getState().error).toBe('提取失败');
  });

  it('空描述使用同一页面的正文兜底', async () => {
    sendMessage.mockResolvedValueOnce({ success: true, data: { ...pageB, description: ' ', content: '页面 B 的正文' } });
    const store = createTestStore();
    await store.getState().extractPageInfo();
    expect(store.getState().currentPage?.description).toBe('页面 B 的正文');
  });

  it('重新提取时同时使尚未完成的推荐失效', async () => {
    const pending = deferred();
    sendMessage.mockReturnValueOnce(pending.promise).mockResolvedValueOnce({ success: true, data: pageA });
    const store = createTestStore();
    const work = store.getState().recommendTags();
    await store.getState().extractPageInfo();
    pending.resolve(recommendation('提取前的旧描述'));
    await work;
    expect(store.getState().currentPage).toEqual(pageA);
  });
});

describe('收藏弹窗的私人备注', () => {
  function withDraft(text: string) {
    const store = createTestStore();
    store.getState().addCustomTag('开发');
    store.getState().setPrivateNote(text);
    return store;
  }

  it('输入框展示追加说明和长度，超限保留全文并提示，保存时禁用', () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const host = document.createElement('div');
    const root = createRoot(host);
    const store = withDraft('📌');
    const noop = vi.fn();
    function render(isSaving = false) {
      const state = store.getState();
      act(() => root.render(createElement(BookmarkModeView, {
        ...state, isSaving, privateNoteLength: [...state.privateNote.trim()].length,
        onPrivateNoteChange: state.setPrivateNote, isAIEnabled: false, tagTheme: 'classic',
        showTitleEdit: false, showDescEdit: false, titleOverride: '', descriptionOverride: '',
        onToggleTag: noop, onSetTitleOverride: noop, onSetDescriptionOverride: noop,
        onToggleThumbnail: noop, onToggleSnapshot: noop, onToggleScreenshot: noop,
        onPreviewScreenshot: noop, onRegenerateDescription: noop, onToggleTitleEdit: noop,
        onToggleDescEdit: noop, onApplyTitle: noop, onApplyDescription: noop, onThumbnailChange: noop,
      })));
    }
    try {
      render();
      const field = host.querySelector<HTMLTextAreaElement>('#private-note')!;
      expect(host.querySelector('label[for="private-note"]')?.textContent).toBe('popup_private_note');
      expect(host.querySelector('#private-note-hint')?.textContent).toBe('popup_private_note_hint');
      expect(host.textContent).toContain('1 / 2000');
      expect(field.hasAttribute('maxlength')).toBe(false);
      const longNote = '📌'.repeat(2001);
      // 使用原生输入事件触发受控输入框的变更处理。
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, longNote);
      act(() => { field.dispatchEvent(new Event('input', { bubbles: true })); });
      expect(store.getState().privateNote).toBe(longNote);
      render();
      expect(field.value).toBe(longNote);
      expect(field.getAttribute('aria-invalid')).toBe('true');
      expect(host.querySelector('#private-note-error')?.textContent).toBe('page_notes_length');
      store.getState().setPrivateNote('已修改');
      render(true);
      expect(field.disabled).toBe(true);
      expect(host.querySelector('#private-note-error')).toBeNull();
    } finally {
      act(() => root.unmount());
    }
  });

  it('同网址编辑保留草稿，不进入页面数据、标签推荐和描述生成请求', async () => {
    const store = withDraft('仅自己可见');
    store.getState().setCurrentPage({ ...pageA, title: '新标题' });
    sendMessage.mockResolvedValueOnce(recommendation('AI 的描述')).mockResolvedValueOnce({ success: true, data: null });
    await store.getState().recommendTags();
    await store.getState().generateDescription();
    expect(sendMessage.mock.calls.map(([message]) => message.type)).toEqual(['RECOMMEND_TAGS', 'GENERATE_DESCRIPTION']);
    expect(JSON.stringify(sendMessage.mock.calls)).not.toContain('仅自己可见');
    expect(store.getState().currentPage).not.toHaveProperty('privateNote');
    expect(store.getState().privateNote).toBe('仅自己可见');
    expect(createTestStore().getState().privateNote).toBe('');
  });

  it('保存时去除首尾空白并保留换行，成功后清空草稿，不打开重复收藏对话框', async () => {
    const store = withDraft('  第一行\n 第二行  ');
    sendMessage.mockResolvedValueOnce({ success: true, data: { success: true, bookmarkId: 'b1' } });
    await store.getState().saveBookmark();
    expect(sendMessage).toHaveBeenCalledWith({
      type: 'SAVE_BOOKMARK',
      payload: expect.objectContaining({ ...pageA, privateNote: '第一行\n 第二行' }),
    });
    expect(store.getState()).toMatchObject({ privateNote: '', existingBookmark: null, error: null, isSaving: false });
    expect(JSON.stringify(vi.mocked(chrome.notifications.create).mock.calls)).not.toContain('第一行');
  });

  it.each(['', '  \n\t　'])('空白备注不添加消息字段，已收藏时保留原有对话框 %j', async (draft) => {
    const store = withDraft(draft);
    const existingBookmark = { ...pageA, id: 'b1', needsDialog: true };
    sendMessage.mockResolvedValueOnce({ success: true, data: { success: true, existingBookmark } });
    await store.getState().saveBookmark();
    expect(sendMessage.mock.calls[0][0].payload).not.toHaveProperty('privateNote');
    expect(store.getState().existingBookmark).toEqual(existingBookmark);
  });

  it('按去空白后的 Unicode 码点校验，2001 个拒绝提交，2000 个完整发送', async () => {
    const limit = '📌'.repeat(2000);
    const store = withDraft(`${limit}字`);
    await store.getState().saveBookmark();
    expect(sendMessage).not.toHaveBeenCalled();
    expect(store.getState()).toMatchObject({ privateNote: `${limit}字`, error: 'page_notes_length' });
    store.getState().setPrivateNote(` ${limit}\n`);
    sendMessage.mockResolvedValueOnce({ success: true, bookmarkId: 'b1' });
    await store.getState().saveBookmark();
    expect(sendMessage.mock.calls[0][0].payload.privateNote).toBe(limit);
    expect(store.getState().privateNote).toBe('');
  });

  it.each(['page_notes_no_append', 'page_notes_write_failed', 'page_notes_length'])(
    '书签已保存但备注未确认时保留草稿并提示 %s', async (noteError) => {
      const store = withDraft('  保留原文  ');
      sendMessage.mockResolvedValueOnce({ success: true, data: { success: true, bookmarkId: 'b1', noteError } });
      await store.getState().saveBookmark();
      expect(store.getState()).toMatchObject({
        privateNote: '  保留原文  ', existingBookmark: null, isSaving: false, isLoading: false,
        error: `popup_note_not_saved ${noteError}`, successMessage: null,
      });
      expect(chrome.notifications.create).not.toHaveBeenCalled();
    },
  );

  it('离线排队时同时说明书签状态和备注失败', async () => {
    const store = withDraft('待确认');
    sendMessage.mockResolvedValueOnce({ success: true, offline: true, message: '加入离线队列', noteError: 'page_notes_write_failed' });
    await store.getState().saveBookmark();
    expect(store.getState().error).toContain('加入离线队列');
    expect(store.getState().error).toContain('popup_note_not_saved');
    expect(store.getState().privateNote).toBe('待确认');
  });

  it('消息失败和保存失败都保留草稿，重试成功后清空', async () => {
    const store = withDraft('重试一次');
    sendMessage.mockRejectedValueOnce(new Error('通信失败'))
      .mockResolvedValueOnce({ success: true, data: { success: false, message: '保存失败' } })
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({ success: true, bookmarkId: 'b1' });
    for (let attempt = 0; attempt < 3; attempt++) {
      await store.getState().saveBookmark();
      expect(store.getState()).toMatchObject({ privateNote: '重试一次', isSaving: false, successMessage: null });
      expect(store.getState().error).toBeTruthy();
    }
    await store.getState().saveBookmark();
    expect(store.getState()).toMatchObject({ privateNote: '', error: null });
  });

  it('保存中避免重复追加，返回结果不覆盖更新后的草稿', async () => {
    const pending = deferred();
    sendMessage.mockReturnValueOnce(pending.promise);
    const store = withDraft('旧草稿');
    const saving = store.getState().saveBookmark();
    await store.getState().saveBookmark();
    expect(sendMessage).toHaveBeenCalledTimes(1);
    store.getState().setPrivateNote('新草稿');
    pending.resolve({ success: true, bookmarkId: 'b1' });
    await saving;
    expect(store.getState().privateNote).toBe('新草稿');
  });

  it.each(['成功', '失败'])('切换页面清空草稿，再回原网址也不受旧保存%s影响', async (outcome) => {
    const pending = deferred();
    sendMessage.mockReturnValueOnce(pending.promise);
    const store = withDraft('同一句备注');
    const saving = store.getState().saveBookmark();
    store.getState().setCurrentPage(pageB);
    expect(store.getState()).toMatchObject({ privateNote: '', isSaving: false });
    store.getState().setCurrentPage(pageA);
    store.getState().setPrivateNote('同一句备注');
    if (outcome === '成功') pending.resolve({ success: true, bookmarkId: 'b1' });
    else pending.reject(new Error('旧请求失败'));
    await saving;
    expect(store.getState()).toMatchObject({ privateNote: '同一句备注', successMessage: null, error: null });
    expect(chrome.notifications.create).not.toHaveBeenCalled();
  });
});
