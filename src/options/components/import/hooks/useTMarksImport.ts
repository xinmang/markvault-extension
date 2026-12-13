/** MarkVault 导入的两个入口共用同一份选中项、进度和结果处理。 */
import { useMemo, useState } from 'react'
import { importToTMarks } from '@/lib/import/api'
import { StorageService } from '@/lib/utils/storage'
import type { ImportResult } from '@/types/import'
import type { useBookmarkImport } from './useBookmarkImport'

type ImportState = Pick<ReturnType<typeof useBookmarkImport>,
  'bookmarks' | 'importOptions' | 'isImporting' | 'setIsImporting' | 'currentStep' | 'completeCurrentStep' | 'goToNextStep'>

export function useTMarksImport(
  state: ImportState,
  setSuccessMessage: (msg: string) => void,
  setError: (msg: string) => void
) {
  const [processed, setProcessed] = useState(0)
  const [importResult, setImportResult] = useState<ImportResult | null>(null)
  const selected = useMemo(() => state.bookmarks.filter(
    b => b.isSelected && !b.isSkipped && b.url?.trim() && b.title?.trim()
  ), [state.bookmarks])

  const handleFinalImport = async () => {
    if (state.isImporting || !selected.length) return
    setSuccessMessage('')
    setError('')
    setImportResult(null)
    setProcessed(0)
    state.setIsImporting(true)
    try {
      // 始终使用同一份已保存的站点地址和密钥，避免混用未保存的表单值。
      const { bookmarkSite } = await StorageService.loadConfig()
      if (!bookmarkSite.apiKey?.trim() || !bookmarkSite.apiUrl?.trim()) {
        setError('请先在设置中配置并保存 MarkVault 地址和 API Key')
        return
      }
      const bookmarks = selected.map(b => ({
        url: b.url.trim(),
        title: b.title.trim(),
        description: b.description?.trim(),
        tags: b.tags.map(tag => typeof tag === 'string' ? tag : tag.name)
      }))
      const result = await importToTMarks(
        bookmarks, state.importOptions, bookmarkSite.apiUrl, bookmarkSite.apiKey, setProcessed
      )
      const { imported, skipped, failed } = result
      const summary = [
        imported && `成功导入 ${imported} 个书签`,
        skipped && `跳过 ${skipped} 个已存在的书签`,
        failed && `${failed} 个失败`
      ].filter(Boolean).join('，')

      // 没有写入且存在错误时保留原步骤，允许修正后重试。
      if (!imported && failed) {
        const first = result.errors?.[0]
        const reason = typeof first === 'string' ? first : first?.error
        setError(`导入失败，${summary}${reason ? `。${reason}` : ''}`)
        return
      }
      setImportResult(result)
      setSuccessMessage(summary)
      if (state.currentStep === 'edit') {
        state.completeCurrentStep({ bookmarks: state.bookmarks })
        state.goToNextStep()
      }
    } catch {
      setError('导入失败，请检查 MarkVault 设置后重试')
    } finally {
      state.setIsImporting(false)
    }
  }

  return { selectedCount: selected.length, processed, importResult, handleFinalImport }
}
