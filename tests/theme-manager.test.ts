import { afterEach, describe, expect, it } from 'vitest';
import { StorageService } from '@/lib/utils/storage';
import { applyTheme, applyThemeStyle, normalizeThemeStyle, type ThemeStyle } from '@/lib/utils/themeManager';
import { configToForm, defaultForm, formToConfig, isFormDirty } from '@/options/hooks/form/mapping';

const styles: ThemeStyle[] = ['default', 'bw', 'tmarks', 'liquid-glass'];

describe('主题样式偏好', () => {
  it('新安装、缺少样式的旧配置和恢复默认都使用默认样式', () => {
    const config = StorageService.mergeWithDefaults();
    expect(config.preferences.themeStyle).toBe('default');
    delete config.preferences.themeStyle;
    const form = configToForm(config);
    expect(form.themeStyle).toBe('default');
    expect(config.preferences).not.toHaveProperty('themeStyle');
    expect(defaultForm({ ...form, themeStyle: 'liquid-glass' }).themeStyle).toBe('default');
  });

  it.each(styles)('配置与表单往返保留 %s、主题模式和标签色', (themeStyle) => {
    const config = StorageService.mergeWithDefaults();
    const appearance = { themeStyle, theme: 'dark', tagTheme: 'mono' } as const;
    const form = configToForm({ ...config, preferences: { ...config.preferences, ...appearance } });
    expect(form).toMatchObject(appearance);
    expect(formToConfig(form, config).preferences).toMatchObject(appearance);
    expect(config.preferences.themeStyle).toBe('default');
  });

  it('非法值和继承属性名均回退到默认样式', () => {
    for (const value of [undefined, null, false, 1, {}, ['bw'], '', 'glass', '__proto__', 'constructor', 'toString']) {
      expect(normalizeThemeStyle(value)).toBe('default');
    }
    const config = StorageService.mergeWithDefaults();
    config.preferences.themeStyle = 'unknown' as ThemeStyle;
    const form = configToForm(config);
    expect(form.themeStyle).toBe('default');
    const invalid = { ...form, themeStyle: 'unknown' as ThemeStyle };
    expect(formToConfig(invalid, config).preferences.themeStyle).toBe('default');
  });

  it('仅修改样式即可触发待保存状态，恢复原样式后清除', () => {
    const form = defaultForm();
    const changed = { ...form, themeStyle: 'liquid-glass' } as const;
    expect(isFormDirty(changed, form)).toBe(true);
    expect(isFormDirty({ ...changed, themeStyle: 'default' }, form)).toBe(false);
  });
});

describe('根元素主题切换', () => {
  const root = document.documentElement;
  const initialClasses = root.className;
  afterEach(() => {
    root.className = initialClasses;
  });

  it('切换样式只保留一个样式类，不影响深色模式和其他类', () => {
    root.className = 'other dark theme-default theme-bw theme-tmarks';
    for (const style of styles) {
      applyThemeStyle('liquid-glass');
      expect([...root.classList].sort()).toEqual(['dark', 'other', 'theme-liquid-glass']);
      applyThemeStyle(style);
      expect([...root.classList].sort()).toEqual(['dark', 'other', `theme-${style}`]);
    }
    applyThemeStyle('constructor' as ThemeStyle);
    expect([...root.classList].sort()).toEqual(['dark', 'other', 'theme-default']);
  });

  it('切换深浅模式时保留液态玻璃', () => {
    applyThemeStyle('liquid-glass');
    applyTheme('dark');
    expect(root.matches('.theme-liquid-glass.dark')).toBe(true);
    applyTheme('light');
    expect(root.matches('.theme-liquid-glass:not(.dark)')).toBe(true);
  });
});
