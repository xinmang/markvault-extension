import { useLayoutEffect, useRef, useState } from 'react';
import { useGlassEffects } from '@/components/LiquidGlass';
import type { UserPreferences } from '@/types/config';
import { applyThemeStyle, initThemeListener, normalizeThemeStyle } from '@/lib/utils/themeManager';
import { StorageService } from '@/lib/utils/storage';

function readTheme(preferences?: Partial<UserPreferences>) {
  const theme = preferences?.theme;
  return {
    theme: theme === 'dark' || theme === 'light' ? theme : 'auto',
    style: normalizeThemeStyle(preferences?.themeStyle),
  } as const;
}

/** 设置页独立预览草稿，其他页面只响应保存后的外观变化。 */
export function useStoredTheme(page: 'popup' | 'newtab', preferences?: UserPreferences) {
  const [updated, setUpdated] = useState<ReturnType<typeof readTheme>>();
  const { theme, style } = updated ?? readTheme(preferences);
  const initial = useRef<Promise<ReturnType<typeof readTheme>> | null>(null);

  useLayoutEffect(() => {
    let stale = false;
    const onChanged = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== 'local' || !changes.config) return;
      stale = true;
      const config = changes.config.newValue as { preferences?: Partial<UserPreferences> } | undefined;
      const next = readTheme(config?.preferences);
      setUpdated(current => current?.style === next.style && current.theme === next.theme ? current : next);
    };
    chrome.storage.onChanged.addListener(onChanged);
    // 弹窗由应用状态提供初始偏好。新标签页只缓存外观字段，避免并发读取覆盖更新。
    if (page === 'newtab') {
      initial.current ??= StorageService.loadConfig().then(config => readTheme(config.preferences));
      void initial.current.then(value => {
        if (!stale) setUpdated(value);
      });
    }
    return () => {
      stale = true;
      chrome.storage.onChanged.removeListener(onChanged);
    };
  }, [page]);

  useLayoutEffect(() => {
    // 其他三种外观沿用新标签页原有的壁纸和配色。
    if (page === 'newtab' && style !== 'liquid-glass') return;
    const classes = document.documentElement.classList;
    const wasDark = classes.contains('dark');
    applyThemeStyle(style);
    const stop = initThemeListener(() => theme);
    return () => {
      stop();
      if (page === 'newtab') {
        classes.remove('theme-liquid-glass');
        classes.toggle('dark', wasDark);
      }
    };
  }, [page, style, theme]);

  return useGlassEffects(style);
}
