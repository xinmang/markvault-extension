import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { importToTMarks } from '@/lib/import/api'
import { notifyMarkVaultChanged } from '@/lib/utils/markvault-events'
import { TMarksImport } from '@/options/components/import/TMarksImport'
import type { OptionsFormData } from '@/types/form'

const site = 'https://vault.example/team/api/'
const request = vi.fn<typeof fetch>()
const loadConfig = vi.hoisted(() => vi.fn())
const initial = vi.hoisted(() => ({ step: 'edit', count: 1 }))
vi.mock('@/lib/utils/markvault-events', () => ({ notifyMarkVaultChanged: vi.fn() }))
vi.mock('@/lib/utils/storage', () => ({ StorageService: { loadConfig } }))

// 保留真实导入 Hook、两个入口、结果页和 API 客户端，隔离文件解析与 AI 整理。
vi.mock('@/options/components/import/UploadStep', () => ({ UploadStep: () => null }))
vi.mock('@/options/components/import/AIOrganizeStep', () => ({ AIOrganizeStep: () => null }))
vi.mock('@/options/components/import/EditableBookmarkTable', () => ({ EditableBookmarkTable: () => null }))
vi.mock('@/options/components/import/hooks', async () => {
  const { useTMarksImport } = await import('@/options/components/import/hooks/useTMarksImport')
  const { useState } = await import('react')
  return {
    useTMarksImport,
    useTMarksData: () => ({ existingTags: [] }),
    useBookmarkImport() {
      const [currentStep, setStep] = useState(initial.step)
      const [isImporting, setIsImporting] = useState(false)
      const row = { title: ' 示例 ', url: ' https://example.org/ ', tags: [], isSelected: true }
      return {
        currentStep, isImporting, setIsImporting, importOptions: {}, completedSteps: [],
        completeCurrentStep: vi.fn(), goToNextStep: () => setStep('import'),
        bookmarks: [
          ...Array(initial.count).fill(row), { ...row, isSelected: false },
          { ...row, isSkipped: true }, { ...row, title: ' ' }
        ]
      }
    }
  }
})

function rows(count: number) {
  return Array.from({ length: count }, (_, i) => ({ title: `标题${i}`, url: `https://example.org/${i}` }))
}

function response(success: number, skipped = 0, failed = 0, errors: object[] = []) {
  return Response.json({ success: true, data: { success, skipped, failed, errors, total: success + skipped + failed } })
}

let root: Root | undefined
beforeEach(() => {
  initial.step = 'edit'
  initial.count = 1
  request.mockReset()
  loadConfig.mockResolvedValue({ bookmarkSite: { apiUrl: site, apiKey: 'test-key' } })
  vi.stubGlobal('fetch', request)
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('chrome', { i18n: { getMessage: (key: string) => key } })
  vi.spyOn(console, 'log').mockImplementation(() => {})
})
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  vi.unstubAllGlobals()
})

describe('MarkVault 批量导入', () => {
  it.each(['https://vault.example/team/', site, ' https://vault.example/team/api/// '])(
    '保留站点路径并仅添加一次 API 前缀 %s', async base => {
      request.mockResolvedValueOnce(response(3))
      const [a, b, c] = rows(3)
      await importToTMarks([a, { ...b, tags: [' ', ''] }, { ...c, tags: [' 工作 ', ''] }], {}, base, ' test-key ')
      const [url, init] = request.mock.calls[0]
      expect(url).toBe('https://vault.example/team/api/tab/bookmarks/batch')
      expect(init?.method).toBe('POST')
      expect(new Headers(init?.headers).get('X-API-Key')).toBe('test-key')
      const { bookmarks } = JSON.parse(String(init?.body))
      expect(bookmarks[0]).not.toHaveProperty('tags')
      expect(bookmarks[1]).not.toHaveProperty('tags')
      expect(bookmarks[2].tags).toEqual(['工作'])
      expect(JSON.stringify(vi.mocked(console.log).mock.calls)).not.toMatch(/test-key|example.org|标题|工作/)
    }
  )

  it('按 50 条分批，使用批内索引定位错误，越界索引不关联相邻批次', async () => {
    const input = rows(102)
    const progress = vi.fn()
    request.mockResolvedValueOnce(response(50))
      .mockResolvedValueOnce(response(48, 1, 1, [
        { index: 1, error: '无效网址', url: '不可信地址' }, { index: 50, error: '越界' }
      ]))
      .mockResolvedValueOnce(response(1, 1))
    const result = await importToTMarks(input, {}, site, 'test-key', progress)
    expect(request.mock.calls.map(([, init]) => JSON.parse(String(init?.body)).bookmarks.length)).toEqual([50, 50, 2])
    expect(progress.mock.calls).toEqual([[50], [100], [102]])
    expect(result).toEqual({
      success: false, imported: 99, skipped: 2, failed: 1, total: 102,
      errors: [{ item: input[51], error: '无效网址' }]
    })
    expect(notifyMarkVaultChanged).toHaveBeenCalledExactlyOnceWith(site)
  })

  it('整批请求失败时保留失败项并继续处理下一批，不回显原始响应', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    request.mockResolvedValueOnce(new Response('原始响应', { status: 503 })).mockResolvedValueOnce(response(1))
    const result = await importToTMarks(rows(51), {}, site, 'test-key')
    expect(result).toMatchObject({ imported: 1, skipped: 0, failed: 50, total: 51 })
    expect(result.errors).toHaveLength(50)
    expect(JSON.stringify(result.errors)).not.toContain('原始响应')
    expect(notifyMarkVaultChanged).toHaveBeenCalledTimes(1)
  })

  it('错误响应结构或布尔计数不能误报导入成功', async () => {
    request.mockResolvedValueOnce(Response.json({ data: { success: true, skipped: 0, failed: 0 } }))
    expect(await importToTMarks(rows(1), {}, site, 'test-key')).toMatchObject({ success: false, failed: 1, imported: 0 })
    expect(notifyMarkVaultChanged).not.toHaveBeenCalled()
  })

  it('空密钥不发出请求', async () => {
    await expect(importToTMarks(rows(1), {}, site, '  ')).rejects.toThrow('API Key')
    expect(request).not.toHaveBeenCalled()
  })
})

async function renderAndImport() {
  const container = document.createElement('div')
  root = createRoot(container)
  const setError = vi.fn()
  const setSuccessMessage = vi.fn()
  act(() => root!.render(createElement(TMarksImport, {
    formData: {} as OptionsFormData, setError, setSuccessMessage, onBack: vi.fn()
  })))
  const click = async () => {
    const button = Array.from(container.querySelectorAll('button')).find(b => /导入 \d+ 个书签|import_start/.test(b.textContent || ''))
    expect(button).toBeDefined()
    await act(async () => button!.click())
  }
  await click()
  return { container, click, setError, setSuccessMessage }
}

describe('MarkVault 导入反馈', () => {
  it.each(['edit', 'import'])('从 %s 提交时只导入有效选中项并用数量反馈', async step => {
    initial.step = step
    request.mockResolvedValueOnce(response(1))
    const { container, setSuccessMessage } = await renderAndImport()
    expect(request).toHaveBeenCalledTimes(1)
    expect(JSON.parse(String(request.mock.calls[0][1]?.body)).bookmarks).toEqual([
      { title: '示例', url: 'https://example.org/', description: '' }
    ])
    expect(setSuccessMessage).toHaveBeenLastCalledWith('成功导入 1 个书签')
    expect(container.textContent).toContain('import_result_title')
  })

  it('全部失败时保留编辑入口，允许修正后重试', async () => {
    request.mockResolvedValueOnce(response(0, 0, 1, [{ index: 0, error: '标题无效' }]))
      .mockResolvedValueOnce(response(1))
    const { container, click, setError, setSuccessMessage } = await renderAndImport()
    expect(setError).toHaveBeenLastCalledWith(expect.stringContaining('标题无效'))
    expect(setSuccessMessage).toHaveBeenLastCalledWith('')
    expect(container.textContent).not.toContain('import_result_title')
    expect(notifyMarkVaultChanged).not.toHaveBeenCalled()
    await click()
    expect(setError).toHaveBeenLastCalledWith('')
    expect(setSuccessMessage).toHaveBeenLastCalledWith('成功导入 1 个书签')
  })

  it('部分失败时同时反馈导入、跳过和失败数，并显示失败原因', async () => {
    initial.count = 3
    request.mockResolvedValueOnce(response(1, 1, 1, [{ index: 2, error: '标签权限不足' }]))
    const { container, setSuccessMessage } = await renderAndImport()
    expect(setSuccessMessage).toHaveBeenLastCalledWith('成功导入 1 个书签，跳过 1 个已存在的书签，1 个失败')
    expect(container.textContent).toContain('示例: 标签权限不足')
    expect(notifyMarkVaultChanged).toHaveBeenCalledTimes(1)
  })

  it('存在跳过和失败但没有写入时不进入完成页', async () => {
    initial.count = 2
    request.mockResolvedValueOnce(response(0, 1, 1, [{ index: 1, error: '网址无效' }]))
    const { container, setError } = await renderAndImport()
    expect(setError).toHaveBeenLastCalledWith(expect.stringContaining('跳过 1 个已存在的书签，1 个失败'))
    expect(container.textContent).not.toContain('import_result_title')
    expect(notifyMarkVaultChanged).not.toHaveBeenCalled()
  })

  it('全部跳过时单独提示，不显示 0% 成功率或刷新主站', async () => {
    request.mockResolvedValueOnce(response(0, 1))
    const { container, setSuccessMessage } = await renderAndImport()
    expect(setSuccessMessage).toHaveBeenLastCalledWith('跳过 1 个已存在的书签')
    expect(container.textContent).toContain('import_result_title')
    expect(container.textContent).not.toContain('import_result_rate')
    expect(notifyMarkVaultChanged).not.toHaveBeenCalled()
  })

  it('未保存密钥时停留在原步骤，不发送书签', async () => {
    loadConfig.mockResolvedValueOnce({ bookmarkSite: { apiUrl: site, apiKey: ' ' } })
    const { container, setError } = await renderAndImport()
    expect(setError).toHaveBeenLastCalledWith(expect.stringContaining('API Key'))
    expect(request).not.toHaveBeenCalled()
    expect(container.textContent).not.toContain('import_result_title')
  })
})
