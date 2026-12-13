import { lazy, Suspense, useSyncExternalStore } from 'react';
import type { ThemeStyle } from '@/types/config';
import type { GlassMaterial } from './liquid-glass/glass-layer';

// 沿用现有的按钮、输入框和键盘处理，仅在启用玻璃主题时加载官方绘制层。
const Layer = lazy(() => import('./liquid-glass/glass-layer'));
const Lens = lazy(() => import('./liquid-glass/glass-lens'));
const solidMode = '(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)';

function subscribe(onChange: () => void) {
  const media = window.matchMedia(solidMode);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

function allowEffects() {
  return !window.matchMedia(solidMode).matches;
}

const noSubscription = () => () => {};
const noEffects = () => false;

export function useGlassEffects(style?: ThemeStyle) {
  const active = style === 'liquid-glass';
  return useSyncExternalStore(active ? subscribe : noSubscription, active ? allowEffects : noEffects);
}

type GlassSurfaceProps = { variant?: 'button' | 'icon' } | { variant: 'search'; material: GlassMaterial };

export function GlassSurface(props: GlassSurfaceProps) {
  return (
    <Suspense fallback={null}>
      {props.variant === 'search' ? (
        <Layer material={props.material} tint={0.68} blur={3} swell={false} />
      ) : (
        <Layer material="tinted" trigger={props.variant === 'icon' ? 'button' : undefined} pull={props.variant !== 'icon'} />
      )}
    </Suspense>
  );
}

export function SelectionLens({ value, disabled }: { value: string; disabled?: boolean }) {
  return (
    <Suspense fallback={null}>
      <Lens value={value} disabled={disabled} />
    </Suspense>
  );
}
