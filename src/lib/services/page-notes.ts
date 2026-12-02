import type { BookmarksAPI } from '@/lib/api/bookmarks';
import type { TMarksBookmark } from '@/lib/api/types';
import type { PageNotesPreferences } from '@/types/config';
import type { NoteText, NoteGroup, PageNoteMutation, PageNotesRequest, PageNotesResult } from '@/types/page-notes';

type Reader = Pick<BookmarksAPI, 'findMatchingBookmark' | 'getBookmarks' | 'getBookmark' | 'getNotes'>;

function belongsToOrigin(bookmark: TMarksBookmark, origin: string) {
  try {
    return !bookmark.deleted_at && new URL(bookmark.url).origin === origin;
  } catch {
    return false;
  }
}

function group(bookmark: TMarksBookmark, notes: NoteText[], nextNotes: string | null): NoteGroup {
  return {
    id: bookmark.id, title: bookmark.title, url: bookmark.url, nextNotes,
    notes: notes.map(({ id, content, is_pinned, truncated }) => ({ id, content, is_pinned, ...(truncated && { truncated }) })),
  };
}

/** 每次只取一页。站点列表复用主站预览，长备注或后续页按需读取。 */
export async function readPageNotes(api: Reader, request: PageNotesRequest, scope: PageNotesPreferences['scope']): Promise<PageNotesResult | null> {
  const page = new URL(request.url);
  const current = await api.findMatchingBookmark(page.href);
  if (!current) return null;

  if (request.bookmarkId || scope === 'page') {
    let target = current;
    if (request.bookmarkId && request.bookmarkId !== current.id) {
      if (scope !== 'site') return null;
      target = (await api.getBookmark(request.bookmarkId)).data.bookmark;
      if (!belongsToOrigin(target, page.origin)) return null;
    }
    const { notes, meta } = await api.getNotes(target.id, request.cursor);
    return { groups: [group(target, notes, meta.has_more ? meta.next_cursor : null)], nextBookmarks: null };
  }

  const { data } = await api.getBookmarks({ keyword: page.hostname, page_size: 100, page_cursor: request.cursor });
  const groups: NoteGroup[] = [];
  for (const bookmark of data.bookmarks) {
    // 搜索也会命中标题、描述和备注，必须逐条核对来源，再向页面发送结果。
    if (!belongsToOrigin(bookmark, page.origin) || bookmark.note_count === 0) continue;
    const preview = bookmark.notes ?? [];
    const complete = preview.length === bookmark.note_count && !preview.some((note) => note.truncated);
    groups.push(group(bookmark, preview, complete ? null : ''));
  }
  return { groups, nextBookmarks: data.meta.has_more ? data.meta.next_cursor : null };
}

export function canManageBookmarkNotes(permissions?: string[]): boolean | undefined {
  if (!Array.isArray(permissions)) return undefined;
  return permissions.includes('bookmarks.update') || permissions.includes('bookmarks.*');
}

/** 主站写接口只接收备注 ID，先从当前范围内的书签读取对应分页，核对备注的归属。 */
export async function mutatePageNote(
  api: Reader & Pick<BookmarksAPI, 'updateNote' | 'deleteNote'>,
  request: PageNoteMutation,
  scope: PageNotesPreferences['scope'],
): Promise<void> {
  const { bookmarkId, noteId, action } = request;
  if (!bookmarkId || !noteId || !action) throw new Error('page_notes_stale');
  const page = await readPageNotes(api, request, scope);
  if (!page?.groups.some((group) => group.id === bookmarkId && group.notes.some((note) => note.id === noteId))) {
    throw new Error('page_notes_stale');
  }

  switch (action.kind) {
    case 'edit': {
      const content = typeof action.content === 'string' ? action.content.trim() : '';
      if (!content || [...content].length > 2000) throw new Error('page_notes_length');
      return api.updateNote(noteId, { content });
    }
    case 'pin':
      if (typeof action.pinned !== 'boolean') throw new Error('page_notes_write_failed');
      return api.updateNote(noteId, { is_pinned: action.pinned });
    case 'delete':
      return api.deleteNote(noteId);
    default:
      throw new Error('page_notes_write_failed');
  }
}
