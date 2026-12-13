/**
 * 分段控件：一组互斥选项（主题、样式、截图配色等）
 */

import type { KeyboardEvent, ReactNode } from 'react';
import { SelectionLens } from '@/components/LiquidGlass';

export interface SegmentOption<T extends string> {
  value: T;
  label: ReactNode;
}

interface SegmentedControlProps<T extends string> {
  value: T;
  options: Array<SegmentOption<T>>;
  onChange: (value: T) => void;
  /** 整组的无障碍名称 */
  ariaLabel?: string;
  glass?: boolean;
  disabled?: boolean;
  className?: string;
}

export function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  glass,
  disabled = false,
  className,
}: SegmentedControlProps<T>) {
  function selectByKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const last = options.length - 1;
    const keys: Record<string, number> = {
      ArrowRight: index === last ? 0 : index + 1,
      ArrowDown: index === last ? 0 : index + 1,
      ArrowLeft: index === 0 ? last : index - 1,
      ArrowUp: index === 0 ? last : index - 1,
      Home: 0,
      End: last,
    };
    const next = keys[event.key];
    if (typeof next !== 'number') return;
    event.preventDefault();
    event.currentTarget.parentElement?.querySelectorAll('button')[next]?.focus();
    onChange(options[next].value);
  }

  return (
    <div
      role={glass ? 'radiogroup' : 'group'}
      data-glass-host={glass ? '' : undefined}
      aria-label={ariaLabel}
      className={[
        'mv-options-segments inline-flex max-w-full flex-wrap gap-0.5 rounded-xl border border-[color:var(--tab-options-card-border)] bg-[color:var(--tab-options-segment-bg)] p-1',
        disabled ? 'opacity-60' : '',
        className ?? '',
      ].join(' ')}
    >
      {glass && <SelectionLens value={value} disabled={disabled} />}
      {options.map((option, index) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role={glass ? 'radio' : undefined}
            aria-checked={glass ? selected : undefined}
            aria-pressed={glass ? undefined : selected}
            tabIndex={glass ? (selected ? 0 : -1) : undefined}
            onKeyDown={glass ? (event) => selectByKey(event, index) : undefined}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            className={[
              'min-h-[36px] rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--tab-options-focus-blue)]',
              glass ? 'relative' : '',
              selected && !glass
                ? 'bg-[color:var(--tab-options-button-primary-bg)] text-[color:var(--tab-options-button-primary-text)] shadow'
                : 'text-[color:var(--tab-options-segment-text)] hover:bg-[color:var(--tab-options-button-hover-bg)] hover:text-[color:var(--tab-options-title)]',
              disabled ? 'cursor-not-allowed' : '',
            ].join(' ')}
          >
            {glass && selected && <span aria-hidden="true" data-glass-highlight="" className="absolute inset-0 rounded-full bg-white shadow-sm dark:bg-neutral-700" />}
            {glass ? <span className="relative z-20">{option.label}</span> : option.label}
          </button>
        );
      })}
    </div>
  );
}
