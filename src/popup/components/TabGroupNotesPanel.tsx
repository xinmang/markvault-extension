import { useId, useState } from 'react';
import { ChevronDown, ExternalLink } from 'lucide-react';
import type { TMarksTabGroup, TMarksTabGroupItem } from '@/lib/api';
import { t } from '@/lib/i18n';
import { isHttpUrl } from '@/lib/utils/urlUtils';
import type { BookmarkSiteConfig } from '@/types';
import { NoteList } from './tab-group-notes/NoteList';
import { useItemNotes } from './tab-group-notes/useItemNotes';

interface TabGroupNotesPanelProps {
  config: BookmarkSiteConfig;
  groups: TMarksTabGroup[];
  canAppend?: boolean;
  canManage?: boolean;
}

function OpenPage({ url }: { url: string }) {
  const [state, setState] = useState<'ready' | 'opening' | 'failed'>('ready');
  if (!isHttpUrl(url)) return null;

  async function open() {
    setState('opening');
    try {
      await chrome.tabs.create({ url: new URL(url).href });
      setState('ready');
    } catch {
      setState('failed');
    }
  }

  return (
    <>
      <button type="button" disabled={state === 'opening'} onClick={open}
        title={t('tab_group_notes_open')} aria-label={t('tab_group_notes_open')}
        className="rounded-lg p-2 hover:bg-[color:var(--tab-surface-muted)] disabled:opacity-50">
        <ExternalLink size={15} aria-hidden="true" />
      </button>
      {state === 'failed' && <p role="alert" className="w-full px-2 pb-2">{t('tab_group_notes_open_failed')}</p>}
    </>
  );
}

export function TabGroupNotesPanel({ config, groups, canAppend, canManage }: TabGroupNotesPanelProps) {
  const available = groups.filter(group => !group.is_folder);
  const [groupId, setGroupId] = useState(available[0]?.id);
  const [expanded, setExpanded] = useState<string | null>(null);
  const panelId = useId();
  const store = useItemNotes(config);
  const group = available.find(group => group.id === groupId) ?? available[0];
  if (!group) return <p className="p-4 text-center text-xs text-[var(--tab-text-muted)]">{t('collection_no_groups')}</p>;

  function toggle(item: TMarksTabGroupItem) {
    if (expanded === item.id) {
      setExpanded(null);
      return;
    }
    setExpanded(item.id);
    const data = store.get(item);
    if (data.nextCursor === undefined && !data.status) void store.load(item);
  }

  return (
    <section className="min-w-0 space-y-2 text-xs text-[var(--tab-text)]">
      <label className="flex items-center gap-2 font-medium">
        <span className="shrink-0">{t('tab_group_notes_group')}</span>
        <select value={group.id} onChange={event => { setGroupId(event.target.value); setExpanded(null); }}
          className="min-w-0 flex-1 truncate rounded-lg border border-[color:var(--tab-border-strong)] bg-[color:var(--tab-surface)] p-2">
          {available.map(option => (
            <option key={option.id} value={option.id}>{option.title} · {t('group_item_count', String(option.items?.length ?? 0))}</option>
          ))}
        </select>
      </label>
      {!group.items?.length && <p className="py-3 text-center text-[var(--tab-text-muted)]">{t('tab_group_notes_no_items')}</p>}
      <ul key={store.version} className="popup-tab-list space-y-1.5">
        {group.items?.map(item => {
          const data = store.get(item);
          const active = expanded === item.id;
          return (
            <li key={item.id} className="rounded-xl border border-[color:var(--tab-border)] bg-[color:var(--tab-surface)]">
              <div className="flex flex-wrap items-center pr-1">
                <button type="button" aria-expanded={active} aria-controls={active ? panelId : undefined}
                  onClick={() => toggle(item)} title={item.url}
                  className="flex min-w-0 flex-1 items-center gap-1.5 rounded-lg p-2 text-left hover:bg-[color:var(--tab-surface-muted)]">
                  <ChevronDown aria-hidden="true" size={14} className={`shrink-0 ${active ? '' : '-rotate-90'}`} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{item.title || item.url}</span>
                    <span className="block truncate text-[11px] text-[var(--tab-text-muted)]" dir="ltr">{item.url}</span>
                  </span>
                  {data.count !== undefined && (
                    <span className="shrink-0 rounded-full bg-[color:var(--tab-surface-muted)] px-1.5 text-[10px]">
                      {t('tab_group_notes_count', String(data.count))}
                    </span>
                  )}
                </button>
                <OpenPage key={item.url} url={item.url} />
              </div>
              {active && (
                <div id={panelId}>
                  <NoteList data={data} canAppend={canAppend !== false} canManage={canManage !== false}
                    load={() => void store.load(item)} write={change => store.write(item, change)} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
