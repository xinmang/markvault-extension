/** 新标签页本地书签导入 */
import { t } from '@/lib/i18n'
import type { NewTabImportResult } from '@/background/handlers/newtab-folders'
import type { MessageResponse } from '@/types'
import type { ImportOptions, ImportResult, ImportStepData } from '@/types/import'
import type { EditableBookmark } from '../EditableBookmarkTable'

export function isImportable(bookmark: EditableBookmark) {
  return Boolean(bookmark.isSelected && !bookmark.isSkipped && bookmark.url?.trim() && bookmark.title?.trim())
}

export function formatNewTabResult(result: ImportResult) {
  return [
    `${t('import_result_success')} ${result.imported}`,
    `${t('import_result_skipped')} ${result.skipped}`,
    `${t('import_result_failed')} ${result.failed}`
  ].join(' · ')
}

export function useNewTabImport() {
  const handleFinalImport = async (
    bookmarksToImport: EditableBookmark[],
    options: ImportOptions,
    setIsImporting: (val: boolean) => void,
    setSuccessMessage: (msg: string) => void,
    setError: (msg: string) => void,
    goToNextStep: () => void,
    completeCurrentStep: (data: ImportStepData) => void
  ): Promise<ImportResult | undefined> => {
    const bookmarks = bookmarksToImport.filter(isImportable).map(({ url, title, folder }) => ({
      url: url.trim(), title: title.trim(), folder
    }))
    if (!bookmarks.length) {
      setError(t('import_error_empty'))
      return
    }

    setIsImporting(true)
    try {
      const response: MessageResponse<NewTabImportResult> = await chrome.runtime.sendMessage({
        type: 'IMPORT_URLS_TO_NEWTAB',
        payload: { bookmarks, options: { skipDuplicates: options.skipDuplicates ?? options.skip_duplicates ?? true } }
      })
      if (!response?.success || !response.data) {
        throw new Error(response?.error || t('import_newtab_failed'))
      }

      const { importedCount, skippedCount = 0, failedCount, errors } = response.data
      if (![importedCount, skippedCount, failedCount].every(n => Number.isInteger(n) && n >= 0) ||
          importedCount + skippedCount + failedCount !== bookmarks.length) {
        throw new Error(t('import_newtab_failed'))
      }
      const result = {
        success: importedCount > 0 && failedCount === 0,
        imported: importedCount,
        skipped: skippedCount,
        failed: failedCount,
        total: bookmarks.length,
        errors
      }
      // 全部重复或全部失败时保留编辑页，允许用户调整后重试。
      if (result.failed) setError(formatNewTabResult(result))
      if (!result.imported) return result

      if (result.success) setSuccessMessage(formatNewTabResult(result))
      completeCurrentStep({ bookmarks: bookmarksToImport, result })
      goToNextStep()
      return result
    } catch (err) {
      setError(err instanceof Error ? err.message : t('import_newtab_failed'))
    } finally {
      setIsImporting(false)
    }
  }

  return { handleFinalImport }
}
