import { StrictMode, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useAppStore } from '@/lib/store';
import { StorageService } from '@/lib/utils/storage';
import { Popup } from '@/popup/Popup';

vi.mock('@/lib/i18n', () => ({ t: (key: string) => key }));
vi.mock('@/lib/api', () => ({
  createTMarksClient: () => ({
    user: { getMe: async () => undefined },
    tabGroups: { getAllTabGroups: async () => [{ id: 'group', title: '阅读', items: [page] }] },
  }),
}));

const page = { id: 1, title: '阅读页', url: 'https://example.com/' };
const html = document.documentElement;
const originalClasses = html.className;
const host = document.createElement('div');
const openTab = vi.fn();
const media = new Set<() => void>();
const changes = new Set<(changes: Record<string, chrome.storage.StorageChange>, area: string) => void>();
let root: Root;
let dark: boolean;

function systemTheme(matches: boolean) {
  dark = matches;
  act(() => media.forEach(listener => listener()));
}

function changeConfig(value: unknown, area = 'local') {
  act(() => changes.forEach(listener => listener({ config: { newValue: value } }, area)));
}

function config() {
  const result = StorageService.mergeWithDefaults();
  result.bookmarkSite = { apiUrl: 'https://example.com/vault/api/', apiKey: 'test' };
  result.preferences.themeStyle = 'liquid-glass';
  return result;
}

async function renderPopup() {
  await act(async () => root.render(<StrictMode><Popup /></StrictMode>));
}

async function click(selector: string) {
  await act(async () => host.querySelector<HTMLElement>(selector)!.click());
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  dark = false;
  vi.stubGlobal('matchMedia', (query: string) => query !== '(prefers-color-scheme: dark)'
    ? { matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }
    : ({
    get matches() { return dark; },
    addEventListener: (_: string, listener: () => void) => media.add(listener),
    removeEventListener: (_: string, listener: () => void) => media.delete(listener),
  }));
  vi.stubGlobal('chrome', {
    storage: { onChanged: { addListener: changes.add.bind(changes), removeListener: changes.delete.bind(changes) } },
    runtime: {
      sendMessage: async ({ type }: { type: string }, respond?: (value: unknown) => void) => {
        if (type === 'EXTRACT_PAGE_INFO') return page;
        if (type === 'GET_NEWTAB_FOLDERS') respond?.({ success: true, data: { rootId: 'root', folders: [] } });
      },
    },
    tabs: { create: openTab, query: (_: unknown, cb: (tabs: unknown[]) => void) => cb([page]) },
  });
  document.body.append(host);
  root = createRoot(host);
  vi.spyOn(StorageService, 'loadConfig').mockResolvedValue(config());
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  html.className = originalClasses;
  useAppStore.setState(useAppStore.getInitialState(), true);
  vi.unstubAllGlobals();
  expect(media.size).toBe(0);
  expect(changes.size).toBe(0);
});

it('首屏等待配置，严格模式只读一次，迟到的初始配置不覆盖更新的偏好', async () => {
  let resolve!: (value: ReturnType<typeof config>) => void;
  vi.mocked(StorageService.loadConfig).mockReturnValue(new Promise(done => { resolve = done; }));
  await renderPopup();
  expect(host.childElementCount).toBe(0);
  changeConfig({ preferences: { theme: 'dark', themeStyle: 'bw' } });
  await act(async () => resolve(config()));
  expect(html.matches('.theme-bw.dark')).toBe(true);
  expect(host.querySelectorAll('.popup-modes > .mv-glass-surface')).toHaveLength(3);
  await click('footer button:last-child');
  expect(openTab).toHaveBeenCalledWith({ url: 'https://example.com/vault/tab' });
  expect(StorageService.loadConfig).toHaveBeenCalledTimes(1);
});

it('自动模式跟随系统，手选明暗优先，忽略其他存储区域并兼容旧偏好和清空配置', async () => {
  const legacy = config();
  delete legacy.preferences.themeStyle;
  vi.mocked(StorageService.loadConfig).mockResolvedValue(legacy);
  dark = true;
  await renderPopup();
  expect(html.matches('.theme-default.dark')).toBe(true);
  changeConfig(config(), 'sync');
  expect(html.matches('.theme-default.dark')).toBe(true);
  changeConfig(config());
  expect(html.matches('.theme-liquid-glass.dark')).toBe(true);
  systemTheme(false);
  expect(html.matches('.theme-liquid-glass:not(.dark)')).toBe(true);
  changeConfig({ preferences: { theme: 'light', themeStyle: 'liquid-glass' } });
  systemTheme(true);
  expect(html.matches('.theme-liquid-glass:not(.dark)')).toBe(true);
  changeConfig({ preferences: { theme: 'dark', themeStyle: 'tmarks' } });
  systemTheme(false);
  expect(html.matches('.theme-tmarks.dark')).toBe(true);
  changeConfig({ preferences: { themeStyle: 'unknown' } });
  expect(html.matches('.theme-default:not(.dark)')).toBe(true);
  changeConfig(config());
  changeConfig(undefined);
  systemTheme(true);
  expect(html.matches('.theme-default.dark')).toBe(true);
  expect(media.size).toBe(1);
  expect(changes.size).toBe(1);
  expect(StorageService.loadConfig).toHaveBeenCalledTimes(1);
});

it('收藏、新标签保存和收纳共用一个主题，切换明暗保留已保存组视图', async () => {
  await renderPopup();
  await click('.popup-modes > button:first-child');
  expect(host.querySelector('.mv-glass-canvas .popup-editor > section')).toBeTruthy();
  expect(host.querySelector('footer.mv-glass-bar input')).toBeTruthy();
  await click('header button');
  await click('.popup-modes > button:nth-child(2)');
  expect(host.querySelector('.popup-folders > section')).toBeTruthy();
  await click('header button');
  await click('.popup-modes > button:last-child');
  expect(host.querySelector('.popup-collection main .popup-tab-list li')).toBeTruthy();
  await click('header [aria-pressed="false"]');
  const saved = host.querySelector('.popup-collection section .popup-tab-list li');
  expect(saved?.textContent).toContain(page.title);
  systemTheme(true);
  expect(html.matches('.theme-liquid-glass.dark')).toBe(true);
  expect(host.querySelector('.popup-collection section .popup-tab-list li')).toBe(saved);
  expect(host.querySelector('.popup-tab-list .mv-glass-surface')).toBeNull();
  expect(StorageService.loadConfig).toHaveBeenCalledTimes(1);
});
