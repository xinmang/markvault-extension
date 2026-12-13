import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppearanceSection } from '@/options/components/sections/AppearanceSection';
import { useTheme } from '@/options/hooks/form/useTheme';
import type { OptionsFormData } from '@/types/form';

vi.mock('@/lib/i18n', () => ({ t: (key: string) => key }));
vi.mock('@/components/LiquidGlass', () => ({ SelectionLens: vi.fn(() => null) }));

type Appearance = Pick<OptionsFormData, 'theme' | 'themeStyle' | 'tagTheme'>;
const patch = vi.fn();
const onReset = vi.fn();
let host: HTMLDivElement;
let root: Root;
const initialClasses = document.documentElement.className;

// 用内存中的受控表单验证实时预览，不访问扩展存储。
function Preview() {
  const [form, setForm] = useState<Appearance>({ theme: 'dark', themeStyle: 'tmarks', tagTheme: 'mono' });
  useTheme(form.theme, form.themeStyle);
  return (
    <AppearanceSection
      {...form}
      glass={form.themeStyle === 'liquid-glass'}
      patch={(changes) => {
        patch(changes);
        setForm({ ...form, ...changes });
      }}
      onReset={onReset}
    />
  );
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root.render(<Preview />));
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  document.documentElement.className = initialClasses;
  vi.unstubAllGlobals();
});

function buttons(group: string) {
  return Array.from(host.querySelectorAll<HTMLButtonElement>(`[role="group"][aria-label="${group}"] button, [role="radiogroup"][aria-label="${group}"] button`));
}

describe('设置页外观选择器', () => {
  it('四款样式按原顺序追加液态玻璃，色卡不干扰键盘焦点和读屏名称', () => {
    const styles = buttons('options_appearance_style');
    expect(styles.map((button) => button.textContent)).toEqual([
      'pref_style_default', 'pref_style_bw', 'MarkVault', 'pref_style_liquid_glass',
    ]);
    expect(styles[0].parentElement?.getAttribute('role')).toBe('group');
    expect(styles[2].getAttribute('aria-pressed')).toBe('true');
    for (const button of styles) {
      expect(button.type).toBe('button');
      expect(button.tabIndex).toBe(0);
      expect(button.querySelector('[aria-hidden="true"]')).not.toBeNull();
      button.focus();
      expect(document.activeElement).toBe(button);
    }
    expect(patch).not.toHaveBeenCalled();
  });

  it('选择液态玻璃和切回原样式时仅更新样式，实时预览保留模式和标签色', () => {
    const styles = buttons('options_appearance_style');
    const selected = (attribute: 'aria-pressed' | 'aria-checked') => styles.filter((button) => button.getAttribute(attribute) === 'true');
    expect(selected('aria-pressed')).toEqual([styles[2]]);
    act(() => styles[3].click());
    expect(patch).toHaveBeenCalledWith({ themeStyle: 'liquid-glass' });
    expect(styles[0].parentElement?.getAttribute('role')).toBe('radiogroup');
    expect(selected('aria-checked')).toEqual([styles[3]]);
    expect(document.documentElement.matches('.dark.theme-liquid-glass')).toBe(true);
    expect(buttons('options_appearance_theme')[2].getAttribute('aria-checked')).toBe('true');
    expect(buttons('options_appearance_tag_style')[1].getAttribute('aria-checked')).toBe('true');

    act(() => styles[2].click());
    expect(patch).toHaveBeenLastCalledWith({ themeStyle: 'tmarks' });
    expect(styles[0].parentElement?.getAttribute('role')).toBe('group');
    expect(selected('aria-pressed')).toEqual([styles[2]]);
    expect(document.documentElement.matches('.dark.theme-tmarks:not(.theme-liquid-glass)')).toBe(true);
    expect(onReset).not.toHaveBeenCalled();
  });

  it('切换明暗模式或标签色不会取消液态玻璃', () => {
    const glass = buttons('options_appearance_style')[3];
    act(() => glass.click());
    act(() => buttons('options_appearance_theme')[1].click());
    expect(patch).toHaveBeenLastCalledWith({ theme: 'light' });
    expect(document.documentElement.matches('.theme-liquid-glass:not(.dark)')).toBe(true);

    act(() => buttons('options_appearance_tag_style')[2].click());
    expect(patch).toHaveBeenLastCalledWith({ tagTheme: 'bw' });
    expect(glass.getAttribute('aria-checked')).toBe('true');
    expect(document.documentElement.matches('.theme-liquid-glass:not(.dark)')).toBe(true);
  });
});
