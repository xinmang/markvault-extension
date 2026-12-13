import { readFileSync } from 'node:fs';
import { parse } from 'postcss';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Options } from '@/options/Options';

const form = vi.hoisted(() => ({
  loaded: true,
  isDirty: false,
  formData: { bookmarkApiUrl: '', bookmarkApiKey: '', apiKey: '', screenshotDomains: [], screenshotTheme: 'auto' },
  testResults: {},
  discardChanges: vi.fn(),
}));
vi.mock('@/options/hooks/useOptionsForm', () => ({ useOptionsForm: () => form }));
vi.mock('@/lib/i18n', () => ({ t: (key: string) => key }));
// 导入流程依赖浏览器扩展接口，与设置页的布局无关。
vi.mock('@/options/components/sections/ImportSettingsSection', () => ({ ImportSettingsSection: () => null }));

const css = parse(readFileSync('src/options/index.css', 'utf8'));

describe('液态玻璃设置页', () => {
  let host: HTMLDivElement;
  let root: Root;
  const initialUrl = location.href;
  const initialClasses = document.documentElement.className;

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    history.replaceState(null, '', '#connection');
    form.loaded = true;
    form.isDirty = false;
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    history.replaceState(null, '', initialUrl);
    document.documentElement.className = initialClasses;
    vi.unstubAllGlobals();
  });

  it('加载和表单使用相同画布，固定浮层与玻璃面板互为独立层级', () => {
    form.loaded = false;
    act(() => root.render(<Options />));
    expect(host.querySelector('.mv-glass-canvas [role="status"]')).not.toBeNull();
    form.loaded = true;
    act(() => root.render(<Options />));
    expect(host.querySelector('.mv-glass-canvas > header.sticky.mv-glass-bar')).not.toBeNull();
    expect(host.querySelector('.mv-glass-canvas > .fixed .mv-options-notices')).not.toBeNull();
    expect(host.querySelector('main section.mv-glass-surface input.mv-options-input')).not.toBeNull();
    const saveBar = host.querySelector('.mv-glass-canvas > .fixed.mv-glass-bar')!;
    expect(saveBar.getAttribute('aria-hidden')).toBe('true');
    expect(saveBar.querySelectorAll('button[tabindex="-1"]')).toHaveLength(2);
    form.isDirty = true;
    act(() => root.render(<Options />));
    expect(saveBar.getAttribute('aria-hidden')).toBe('false');
    expect(saveBar.querySelectorAll('button[tabindex="0"]')).toHaveLength(2);
    act(() => saveBar.querySelector<HTMLButtonElement>('[data-variant="secondary"]')!.click());
    expect(form.discardChanges).toHaveBeenCalledOnce();
  });

  it('横向标签切换后侧栏同步高亮，分段项保留选择语义，控件不单独加滤镜', () => {
    act(() => root.render(<Options />));
    const tabs = host.querySelector('.mv-options-tabs.mv-glass-surface.overflow-x-auto')!;
    const screenshot = Array.from(tabs.querySelectorAll('button')).find(b => b.textContent === 'options_nav_screenshot')!;
    act(() => screenshot.click());
    const active = host.querySelectorAll('nav .mv-glass-surface button[aria-current="page"]');
    expect(Array.from(active, b => b.textContent)).toEqual(['options_nav_screenshot', 'options_nav_screenshot']);
    expect(host.querySelector('.mv-options-segments > button[aria-pressed="true"]')?.textContent)
      .toBe('options_screenshot_theme_auto');
    expect(host.querySelector(':is(input, button, li).mv-glass-surface')).toBeNull();
  });

  it('局部规则只在液态玻璃下生效，焦点可见且不额外创建滤镜层', () => {
    const focusRules: string[] = [];
    css.walkRules(rule => {
      if (!rule.selector.includes('.mv-options')) return;
      for (const selector of rule.selectors) {
        expect(selector).toMatch(/^:root\.theme-liquid-glass\s+\.mv-options/);
      }
      rule.walkDecls(decl => {
        if (rule.selector.endsWith(':focus-visible') && decl.prop === 'outline') focusRules.push(decl.value);
        expect(decl.prop).not.toMatch(/^(?:-webkit-)?(?:backdrop-)?filter$/);
      });
    });
    expect(focusRules).toContain('2px solid var(--tab-options-focus-blue)');
  });

  it.each([
    ['theme-liquid-glass', true], ['theme-liquid-glass dark', true],
    ['theme-default', false], ['theme-bw', false], ['theme-tmarks dark', false],
  ] as const)('主题 %s 的侧栏和卡片样式隔离', (theme, glass) => {
    document.documentElement.className = theme;
    const style = document.createElement('style');
    style.textContent = css.toString();
    host.before(style);
    try {
      act(() => root.render(<Options />));
      const sidebar = host.querySelector<HTMLElement>('.mv-options-sidebar')!;
      const card = host.querySelector<HTMLElement>('.mv-options-card')!;
      expect(getComputedStyle(sidebar).overflowY === 'auto').toBe(glass);
      expect(getComputedStyle(card).overflowWrap === 'anywhere').toBe(glass);
    } finally {
      style.remove();
    }
  });
});
