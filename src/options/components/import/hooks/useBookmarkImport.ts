/**
 * 书签导入通用 Hook
 */

import { useState, useEffect, useRef } from 'react'
import { parseBookmarksFile } from '@/lib/import/parser'
import { normalizeBookmarksWithStream, type NormalizeResult, type NormalizeProgress } from '@/lib/import/normalizer'
import { StorageService } from '@/lib/utils/storage'
import { logger } from '@/lib/utils/logger'
import type { ImportFormat, ImportOptions, ParsedBookmark } from '@/types/import'
import type { EditableBookmark } from '../EditableBookmarkTable'
import { useImportSteps } from '../useImportSteps'
import { canGenerateText, getDescriptionConnection, getTagConnection, type ResolvedAIConnection } from '@/lib/services/ai-connection'

interface UseBookmarkImportOptions {
  mode: 'tmarks' | 'newtab'
  storageKey: string
  defaultOptions?: Partial<ImportOptions>
  onStepChange?: (step: string) => void
}

export function useBookmarkImport(options: UseBookmarkImportOptions) {
  const { mode, storageKey, defaultOptions = {}, onStepChange } = options

  // 文件和格式状态
  const [selectedFormat, setSelectedFormat] = useState<ImportFormat>('html')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [normalizeResult, setNormalizeResult] = useState<NormalizeResult | null>(null)
  const [normalizeProgress, setNormalizeProgress] = useState<NormalizeProgress | null>(null)
  const [isValidating, setIsValidating] = useState(false)

  // 导入状态
  const [isImporting, setIsImporting] = useState(false)
  const [enableAiOrganize, setEnableAiOrganize] = useState(false)
  const parsed = useRef<ParsedBookmark[]>([])
  const [bookmarks, setBookmarks] = useState<EditableBookmark[]>([])

  // 导入选项
  const [importOptions, setImportOptions] = useState<ImportOptions>({
    skipDuplicates: true,
    create_missing_tags: true,
    includeThumbnail: false,
    createSnapshot: false,
    generateTags: false,
    ...defaultOptions
  })

  // AI 配置
  const [aiConfig, setAiConfig] = useState<ResolvedAIConnection | null>()
  const checkedProgress = useRef(false)

  // 步骤管理
  const stepManager = useImportSteps({
    enableAiOrganize,
    storageKey,
    onStepChange
  })

  // 整理需要文本生成能力。加载配置失败时仍允许直接导入。
  useEffect(() => {
    let active = true
    StorageService.loadConfig().then(config => {
      const connection = getDescriptionConnection(config) ?? getTagConnection(config)
      if (active) setAiConfig(connection && canGenerateText(connection.provider) ? connection : null)
    }).catch(() => {
      if (active) setAiConfig(null)
    })
    return () => { active = false }
  }, [])

  useEffect(() => {
    let active = true
    parsed.current = []
    setNormalizeProgress(null)
    if (!selectedFile) {
      setIsValidating(false)
      return
    }
    setNormalizeResult(null)
    setIsValidating(true)
    async function parseFile(file: File) {
      try {
        const content = await file.text()
        if (!active) return
        const entries = parseBookmarksFile(content, selectedFormat)
        if (!entries.length) return
        const result = await normalizeBookmarksWithStream(entries, progress => {
          if (active) setNormalizeProgress(progress)
        })
        if (!active) return
        parsed.current = entries
        setNormalizeResult(result)
      } catch {
        if (active) logger.warn('书签文件解析失败')
      } finally {
        if (active) {
          setIsValidating(false)
          setNormalizeProgress(null)
        }
      }
    }
    void parseFile(selectedFile)
    return () => { active = false }
  }, [selectedFile, selectedFormat])

  // 只在初次进入且尚未选择新文件时恢复，防止旧任务覆盖新任务。
  const { restoreProgress, resetSteps } = stepManager
  useEffect(() => {
    if (checkedProgress.current) return
    if (aiConfig === undefined && !selectedFile) return
    checkedProgress.current = true
    if (selectedFile) return
    const { data, useAI } = restoreProgress(Boolean(aiConfig))
    if (!data?.upload) return
    if (!window.confirm(chrome.i18n.getMessage('import_resume'))) {
      resetSteps()
      return
    }
    setEnableAiOrganize(Boolean(useAI))
    setSelectedFormat(data.upload.format)
    setNormalizeResult(data.upload.normalizeResult)
    setImportOptions(data.upload.options)
    const rows = data.edit?.bookmarks ?? data.aiOrganize?.bookmarks
    if (rows) setBookmarks(rows as EditableBookmark[])
  }, [aiConfig, selectedFile, restoreProgress, resetSteps])

  const handleStartImport = () => {
    if (!selectedFile || isValidating || !normalizeResult?.validUrls.length) return
    if (enableAiOrganize && !aiConfig) return
    stepManager.completeCurrentStep({ format: selectedFormat, normalizeResult, options: importOptions })
    if (!enableAiOrganize) {
      // 主站按网址去重，本地由写入端根据目标文件夹和用户选项判断重复。
      const valid = new Set(normalizeResult.validUrls)
      const rows: EditableBookmark[] = []
      for (const entry of parsed.current) {
        const url = entry.url.trim()
        if (!valid.has(url)) continue
        if (mode === 'tmarks' && importOptions.skipDuplicates !== false) valid.delete(url)
        rows.push({
          url,
          title: entry.title.trim() || url,
          description: entry.description?.trim() || '',
          folder: entry.folder?.trim() || (mode === 'newtab' ? '未分类' : undefined),
          tags: (entry.tags ?? []).map(name => ({ name, isNew: false, confidence: 1 })),
          isSelected: true,
          isSkipped: false
        })
      }
      setBookmarks(rows)
      stepManager.updateStepData('edit', { bookmarks: rows })
    }
    stepManager.goToNextStep()
  }

  const handleReset = () => {
    setSelectedFile(null)
    setBookmarks([])
    setEnableAiOrganize(false)
    setNormalizeResult(null)
    setNormalizeProgress(null)
    stepManager.resetSteps()
  }

  return {
    // 文件状态
    selectedFormat,
    setSelectedFormat,
    selectedFile,
    setSelectedFile,
    normalizeResult,
    normalizeProgress,
    isValidating,

    // 导入状态
    isImporting,
    setIsImporting,
    enableAiOrganize,
    setEnableAiOrganize,
    bookmarks,
    setBookmarks,

    // 选项
    importOptions,
    setImportOptions,

    // AI 配置
    aiConfig,

    // 步骤管理
    ...stepManager,

    // 方法
    handleReset,
    handleStartImport
  }
}
