/** 与主站一致，按去除首尾空白后的 Unicode 码点计数。 */
export const PRIVATE_NOTE_LIMIT = 2000;

/** 页面只接收展示所需字段，连接信息和完整书签记录留在后台。 */
export interface NoteText {
  id: string;
  content: string;
  is_pinned: boolean;
  truncated?: boolean;
  source?: 'user' | 'agent';
  created_at?: string;
}

export interface NoteGroup {
  id: string;
  title: string;
  url: string;
  notes: NoteText[];
  /** 空串表示当前是截断的预览，需要从第一页读取原文。 */
  nextNotes: string | null;
}

export type QuickNoteSetting =
  | { field: 'scope'; value: 'page' | 'site' }
  | { field: 'mode'; value: 'button' | 'sidebar' };

export interface PageNotesRequest {
  url: string;
  cursor?: string;
  bookmarkId?: string;
}

export type NoteAction =
  | { kind: 'pin'; pinned: boolean }
  | { kind: 'edit'; content: string }
  | { kind: 'delete' };

export interface PageNoteAppend {
  url: string;
  bookmarkId: string;
  content: string;
}

export interface PageNoteMutation extends PageNotesRequest {
  bookmarkId: string;
  noteId: string;
  action: NoteAction;
}

export interface PageNotesResult {
  /** 首次加载时返回。无法读取密钥信息时，由主站在写入时判定。 */
  canManage?: boolean;
  canAppend?: boolean;
  /** 同源列表可能没有当前书签，新备注始终归属于当前页面。 */
  currentBookmarkId: string;
  groups: NoteGroup[];
  nextBookmarks: string | null;
}
