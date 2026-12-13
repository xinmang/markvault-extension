/** MarkVault 批量书签导入。 */
import { BookmarksAPI } from '@/lib/api/bookmarks'
import { TMarksAPIError } from '@/lib/api/client'
import { notifyMarkVaultChanged } from '@/lib/utils/markvault-events'
import type { ParsedBookmark, ImportOptions, ImportResult } from '@/types/import'

const BATCH_SIZE = 50

function batchErrorMessage(error: unknown): string {
  // 不把未经处理的响应正文、请求地址或异常对象写入日志和导入结果。
  if (error instanceof TMarksAPIError) {
    if (error.status === 401) return 'MarkVault API Key 认证失败，请检查设置'
    if (error.status === 403) return '权限不足，请检查 MarkVault API Key 的书签创建权限'
    if (error.status === 429) return '请求过于频繁，请稍后重试'
    if (error.status) return `批量创建失败（HTTP ${error.status}）`
    return '连接 MarkVault 失败，请检查网络和服务地址'
  }
  return '未能确认导入结果，请检查 MarkVault 服务后重试'
}

export async function importToTMarks(
  bookmarks: ParsedBookmark[],
  _options: ImportOptions,
  tmarksUrl: string,
  accessToken?: string,
  onProgress?: (processed: number) => void
): Promise<ImportResult> {
  if (!accessToken?.trim()) {
    throw new Error('未配置 MarkVault API Key，请先在设置中配置')
  }

  // 客户端统一处理站点子路径、/api 后缀和末尾斜杠。
  const api = new BookmarksAPI({ baseUrl: tmarksUrl, apiKey: accessToken })
  let imported = 0
  let skipped = 0
  let failed = 0
  const errors: Array<{ item: { title: string; url: string }; error: string }> = []

  for (let offset = 0; offset < bookmarks.length; offset += BATCH_SIZE) {
    const batch = bookmarks.slice(offset, offset + BATCH_SIZE)
    try {
      const { data } = await api.batchCreateBookmarks(batch.map(bookmark => {
        const tags = bookmark.tags?.map(tag => tag.trim()).filter(Boolean)
        return {
          title: bookmark.title,
          url: bookmark.url,
          description: bookmark.description || '',
          // 主站根据字段是否存在检查标签权限。
          ...(tags?.length ? { tags } : {})
        }
      }))

      // 单条创建或异常响应不能当成「成功导入 0 条」。
      const counts = [data.success, data.skipped, data.failed]
      if (!counts.every(n => Number.isInteger(n) && n >= 0) ||
          data.success + data.skipped + data.failed !== batch.length) {
        throw new Error('批量导入计数异常')
      }

      imported += data.success
      skipped += data.skipped
      failed += data.failed
      if (Array.isArray(data.errors)) {
        for (const entry of data.errors) {
          // 索引相对于当前批次，越界时不能误指向相邻批次的书签。
          if (!Number.isInteger(entry?.index) || !batch[entry.index]) continue
          const { title, url } = batch[entry.index]
          errors.push({ item: { title, url }, error: typeof entry.error === 'string' ? entry.error : '导入失败' })
        }
      }
    } catch (error) {
      const message = batchErrorMessage(error)
      failed += batch.length
      for (const { title, url } of batch) {
        errors.push({ item: { title, url }, error: message })
      }
    }
    onProgress?.(offset + batch.length)
  }

  if (imported > 0) await notifyMarkVaultChanged(tmarksUrl)
  return {
    success: failed === 0,
    imported,
    skipped,
    failed,
    total: bookmarks.length,
    errors: errors.length ? errors : undefined
  }
}
