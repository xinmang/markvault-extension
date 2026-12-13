import { StrictMode, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useStoredTheme } from '@/lib/hooks/useStoredTheme';
import { StorageService } from '@/lib/utils/storage';

const html = document.documentElement;
const originalClasses = html.className;
const media = new Set<() => void>();
const changes = new Set<(changes: Record<string, chrome.storage.StorageChange>, area: string) => void>();
let root: Root;
let dark: boolean;

function NewTabTheme() {
  useStoredTheme('newtab');
  return null;
}

async function mount() {
  await act(async () => root.render(<StrictMode><NewTabTheme /></StrictMode>));
}

function changeConfig(preferences?: unknown, area = 'local') {
  const newValue = preferences ? { preferences } : undefined;
  act(() => changes.forEach(listener => listener({ config: { newValue } }, area)));
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  dark = false;
  vi.stubGlobal('matchMedia', (query: string) => query !== '(prefers-color-scheme: dark)'
    ? { matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }
    : ({
    get matches() { return dark; },
    addEventListener: (_: string, handler: () => void) => media.add(handler),
    removeEventListener: (_: string, handler: () => void) => media.delete(handler),
  }));
  vi.stubGlobal('chrome', {
    storage: { onChanged: { addListener: changes.add.bind(changes), removeListener: changes.delete.bind(changes) } },
  });
  vi.spyOn(StorageService, 'loadConfig').mockResolvedValue(StorageService.mergeWithDefaults());
  html.className = 'wallpaper';
  root = createRoot(document.createElement('div'));
});

afterEach(() => {
  act(() => root.unmount());
  html.className = originalClasses;
  vi.unstubAllGlobals();
  expect(changes.size).toBe(0);
  expect(media.size).toBe(0);
});

it('默认、旧主题和无效配置均保留新标签页原有配色，不监听系统明暗', async () => {
  html.classList.add('dark');
  await mount();
  for (const themeStyle of ['default', 'tmarks', 'bw', 'invalid', undefined]) {
    changeConfig({ themeStyle, theme: 'light' });
    expect(html.className).toBe('wallpaper dark');
    expect(media.size).toBe(0);
  }
  expect(StorageService.loadConfig).toHaveBeenCalledTimes(1);
});

it('加载已保存的玻璃主题，跟随系统且允许手动覆盖，删除配置时退出', async () => {
  const config = StorageService.mergeWithDefaults();
  config.preferences.themeStyle = 'liquid-glass';
  vi.mocked(StorageService.loadConfig).mockResolvedValue(config);
  await mount();
  expect(html.matches('.wallpaper.theme-liquid-glass:not(.dark)')).toBe(true);
  expect(media.size).toBe(1);
  dark = true;
  media.forEach(listener => listener());
  expect(html.matches('.theme-liquid-glass.dark')).toBe(true);
  changeConfig({ themeStyle: 'liquid-glass', theme: 'light' });
  media.forEach(listener => listener());
  expect(html.matches('.theme-liquid-glass:not(.dark)')).toBe(true);
  changeConfig(undefined);
  expect(html.className).toBe('wallpaper');
  expect(media.size).toBe(0);
});

it('只响应本地配置，忽略其他存储区域和壁纸更新', async () => {
  await mount();
  const prefs = { themeStyle: 'liquid-glass', theme: 'dark' };
  changeConfig(prefs, 'sync');
  expect(html.className).toBe('wallpaper');
  changeConfig(prefs);
  act(() => changes.forEach(listener => listener({ newtab: { newValue: {} } }, 'local')));
  expect(html.matches('.wallpaper.theme-liquid-glass.dark')).toBe(true);
  changeConfig({ themeStyle: 'bw' });
  expect(html.className).toBe('wallpaper');
});

it('严格模式下初始读取晚于保存时，以最新外观为准', async () => {
  let finish!: (value: ReturnType<typeof StorageService.mergeWithDefaults>) => void;
  vi.mocked(StorageService.loadConfig).mockReturnValue(new Promise(resolve => { finish = resolve; }));
  await mount();
  changeConfig({ themeStyle: 'liquid-glass', theme: 'dark' });
  await act(async () => finish(StorageService.mergeWithDefaults()));
  expect(html.matches('.wallpaper.theme-liquid-glass.dark')).toBe(true);
  expect(StorageService.loadConfig).toHaveBeenCalledTimes(1);
  expect(changes.size).toBe(1);
});
