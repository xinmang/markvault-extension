import { t } from '@/lib/i18n';
import type { ThemeStyle } from '@/types/config';
import { SegmentedControl } from '../ui';

// 色卡使用各自的固定配色，避免随当前选中的主题一起变色。
const swatches: Record<ThemeStyle, string> = {
  default: 'bg-blue-500',
  bw: 'bg-[#18181b]',
  tmarks: 'bg-[#c76236]',
  'liquid-glass': 'bg-[#ececee]',
};

function styleOption(value: ThemeStyle, label: string) {
  return {
    value,
    label: (
      <span className="flex flex-col items-center gap-1 [overflow-wrap:anywhere]">
        <span
          aria-hidden="true"
          className={`relative h-5 w-full max-w-16 overflow-hidden rounded-md outline outline-1 -outline-offset-1 outline-black/15 ${swatches[value]}`}
        >
          {value === 'bw' && <span className="absolute inset-y-0 right-0 w-1/2 bg-[#fafafa]" />}
          {value === 'tmarks' && <span className="absolute inset-y-0 right-0 w-1/2 bg-[#f5e7ce]" />}
          {value === 'liquid-glass' && (
            <span className="absolute inset-x-2 inset-y-1 rounded-full border border-white bg-white shadow-sm" />
          )}
        </span>
        {label}
      </span>
    ),
  };
}

interface ThemeStylePickerProps {
  glass?: boolean;
  value: ThemeStyle;
  onChange: (value: ThemeStyle) => void;
}

export function ThemeStylePicker({ glass, value, onChange }: ThemeStylePickerProps) {
  return (
    <SegmentedControl<ThemeStyle>
      ariaLabel={t('options_appearance_style')}
      glass={glass}
      className="mv-options-theme-styles !grid w-full grid-cols-2 sm:w-[28rem] sm:grid-cols-4 [&>button]:min-w-0 [&>button]:px-1"
      value={value}
      onChange={onChange}
      options={[
        styleOption('default', t('pref_style_default')),
        styleOption('bw', t('pref_style_bw')),
        styleOption('tmarks', 'MarkVault'),
        styleOption('liquid-glass', t('pref_style_liquid_glass')),
      ]}
    />
  );
}
