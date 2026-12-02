import type { PageNotesPreferences } from '@/types/config';
import { t } from '@/lib/i18n';
import { Field, SegmentedControl, SettingsCard, ToggleRow } from '../ui';

interface Props {
  value: PageNotesPreferences;
  onChange: (value: PageNotesPreferences) => void;
}

export function PageNotesSection({ value, onChange }: Props) {
  function choices<K extends Exclude<keyof PageNotesPreferences, 'enabled'>>(field: K, values: PageNotesPreferences[K][]) {
    const label = t(`page_notes_${field}`);
    return (
      <Field label={label}>
        <SegmentedControl ariaLabel={label} value={value[field]}
          options={values.map((item) => ({ value: item, label: t(`page_notes_${item.replace('-', '_')}`) }))}
          onChange={(item) => onChange({ ...value, [field]: item })} />
      </Field>
    );
  }

  return (
    <SettingsCard title={t('page_notes_title')} description={t('page_notes_help')}>
      <div className="space-y-5">
        <ToggleRow id="page-notes-enabled" label={t('page_notes_enabled')} checked={value.enabled}
          onChange={(enabled) => onChange({ ...value, enabled })} />
        {value.enabled && <>
          {choices('mode', ['button', 'sidebar'])}
          {value.mode === 'button'
            ? choices('corner', ['top-left', 'top-right', 'bottom-left', 'bottom-right'])
            : choices('side', ['left', 'right'])}
          {choices('scope', ['page', 'site'])}
        </>}
      </div>
    </SettingsCard>
  );
}
