import type { TabGroupsAPI, TMarksTabGroup, TMarksTabGroupItem } from '@/lib/api/tab-groups';
import { t } from '@/lib/i18n';
import type { PendingTabNote } from '@/types';
import { PRIVATE_NOTE_LIMIT } from '@/types/page-notes';

export interface CollectedTab {
  id: number;
  url: string;
  title: string;
  pendingUrl?: string;
}

export interface CollectionDrafts {
  noteDrafts?: ReadonlyMap<number, string>;
  displayedUrls?: ReadonlyMap<number, string>;
}

/** 未选中的草稿不参与校验。关闭、导航或切换窗口导致的缺项必须在写组前发现。 */
export function prepareTabNotes(
  tabs: CollectedTab[], selected: ReadonlySet<number> | undefined, options?: CollectionDrafts,
): PendingTabNote[] {
  if (!options?.noteDrafts?.size) return [];
  const current = new Map(tabs.map(tab => [tab.id, tab]));
  const notes: PendingTabNote[] = [];
  for (const [tabId, draft] of options.noteDrafts) {
    if (selected?.size && !selected.has(tabId)) continue;
    // 与主站 strings.TrimSpace 对齐，包括 U+0085。
    const content = draft.replace(/^[\s\u0085]+|[\s\u0085]+$/gu, '');
    if (!content) continue;
    if ([...content].length > PRIVATE_NOTE_LIMIT) throw new Error(t('tab_collection_note_too_long'));
    const tab = current.get(tabId);
    if (!tab?.url || tab.url !== options.displayedUrls?.get(tabId) || (tab.pendingUrl && tab.pendingUrl !== tab.url)) {
      throw new Error(t('tab_collection_note_tab_changed'));
    }
    notes.push({ tabId, content });
  }
  return notes;
}

function validItems(items: TMarksTabGroupItem[] | undefined, groupId: string, count?: number): items is TMarksTabGroupItem[] {
  if (typeof groupId !== 'string' || !groupId.trim() || !Array.isArray(items) || (count !== undefined && items.length !== count)) return false;
  const ids = new Set<string>();
  for (const item of items) {
    if (typeof item?.id !== 'string' || !item.id.trim() || item.id === '.' || item.id === '..' ||
        ids.has(item.id) || item.group_id !== groupId ||
        !Number.isSafeInteger(item.position) || item.position < 0) return false;
    ids.add(item.id);
  }
  return true;
}

/** 详情可能置顶优先，批量追加却按位置排序，只记录旧 ID 和最大位置。 */
export function snapshotGroup(groupId: string, group: TMarksTabGroup) {
  if (group?.id !== groupId || !validItems(group.items, groupId, group.item_count)) {
    throw new Error(t('error_save_collection_failed'));
  }
  return {
    ids: new Set(group.items.map(item => item.id)),
    offset: group.items.reduce((next, item) => Math.max(next, item.position + 1), 0),
  };
}

/** 主站从 MAX(position)+1 开始按请求顺序插入。同网址也必须逐项核对，整批有歧义时不猜 ID。 */
export function matchTabNotes(
  notes: PendingTabNote[], tabs: CollectedTab[],
  groupId: string, items: TMarksTabGroupItem[] | undefined, count?: number,
  before?: ReturnType<typeof snapshotGroup>,
): PendingTabNote[] {
  const oldCount = before?.ids.size ?? 0;
  if (!validItems(items, groupId, count) || items.length !== oldCount + tabs.length) return notes;
  if (before && items.slice(0, oldCount).some(item => !before.ids.has(item.id))) return notes;

  const ids = new Map<number, string>();
  for (const [index, input] of tabs.entries()) {
    const item = items[oldCount + index];
    if (item.position !== (before?.offset ?? 0) + index || item.url !== input.url || item.title !== input.title) {
      return notes;
    }
    ids.set(input.id, item.id);
  }
  return notes.map(note => ({ ...note, itemId: ids.get(note.tabId) }));
}

/** 逐条确认；写入失败或响应丢失都保留原草稿，不记录异常正文，也不自动重发。 */
export async function writeTabNotes(api: Pick<TabGroupsAPI, 'createItemNote'>, notes: PendingTabNote[]) {
  const pending: PendingTabNote[] = [];
  for (const note of notes) {
    if (note.itemId) {
      try {
        await api.createItemNote(note.itemId, note.content);
        continue;
      } catch {
        // 组已经写入，不能把备注异常交给建组失败或离线保存流程。
      }
    }
    pending.push(note);
  }
  return pending;
}
