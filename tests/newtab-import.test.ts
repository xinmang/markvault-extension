import { act, createElement, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { handleImportUrlsToNewtab } from '@/background/handlers/newtab-folders'
import { NewTabImport } from '@/options/components/import/NewTabImport'
import { useNewTabImport } from '@/options/components/import/hooks/useNewTabImport'
import type { EditableBookmark } from '@/options/components/import/EditableBookmarkTable'
import messages from '../public/_locales/zh_CN/messages.json'

vi.mock('@/background/services/newtab-folder', () => ({
  ensureNewtabRootFolder: async () => ({ id: 'root' })
}))
vi.mock('@/options/components/import/AIOrganizeStep', () => ({ AIOrganizeStep: () => null }))
vi.mock('@/options/components/import/UploadStep', () => ({ UploadStep: () => null }))
vi.mock('@/options/components/import/EditableBookmarkTable', () => ({ EditableBookmarkTable: () => null }))
vi.mock('@/options/components/import/hooks', () => ({
  useNewTabData: () => ({ existingFolders: [] }),
  useNewTabImport: () => useNewTabImport(),
  // 从编辑确认开始，验证实际组件、消息处理和结果页之间的衔接。
  useBookmarkImport: () => {
    const [currentStep, setStep] = useState('edit')
    const [isImporting, setIsImporting] = useState(false)
    return {
      bookmarks, currentStep, isImporting, setIsImporting, completedSteps: ['upload'],
      enableAiOrganize: false, importOptions: { skipDuplicates: true },
      completeCurrentStep: vi.fn(), goToNextStep: () => setStep('import'), handleReset: () => setStep('upload')
    }
  }
}))

function item(id: number, folder = '资料'): EditableBookmark {
  return { url: `https://example.com/${id}`, title: `书签${id}`, folder, isSelected: true, tags: [] }
}

let bookmarks: EditableBookmark[]
const create = vi.fn()
const getChildren = vi.fn()
const sendMessage = vi.fn()
const setSuccessMessage = vi.fn()
const setError = vi.fn()
const storage = { get: vi.fn(), set: vi.fn() }
let root: Root | undefined

beforeEach(() => {
  bookmarks = [item(1), item(2)]
  getChildren.mockReset().mockResolvedValue([])
  create.mockReset().mockImplementation(async ({ url }) => ({ id: url || 'new-folder' }))
  sendMessage.mockReset().mockImplementation(handleImportUrlsToNewtab)
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('fetch', vi.fn())
  vi.stubGlobal('chrome', {
    bookmarks: { create, getChildren }, runtime: { sendMessage }, storage: { local: storage },
    i18n: {
      getUILanguage: () => 'zh-CN',
      getMessage: (key: keyof typeof messages, count: string) => messages[key]?.message.replace('$count$', count)
    }
  })
})

afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  vi.unstubAllGlobals()
})

function runImport(skipDuplicates = true) {
  return handleImportUrlsToNewtab({ type: 'IMPORT_URLS_TO_NEWTAB', payload: { bookmarks, options: { skipDuplicates } } })
}

describe('新标签页本地文件夹写入', () => {
  it('复用同名文件夹，不修改原数据、不读取旧配置、不发起网络请求', async () => {
    getChildren.mockResolvedValueOnce([{ id: 'existing', title: '资料' }])
    const original = structuredClone(bookmarks)
    const { data } = await runImport()
    expect(create).toHaveBeenCalledTimes(2)
    expect(create).toHaveBeenCalledWith({ parentId: 'existing', title: '书签1', url: item(1).url })
    expect(data).toMatchObject({ importedCount: 2, failedCount: 0, skippedCount: 0, totalCount: 2 })
    expect(data).not.toHaveProperty('syncStatus')
    expect(bookmarks).toEqual(original)
    expect(storage.get).not.toHaveBeenCalled()
    expect(storage.set).not.toHaveBeenCalled()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('同组去重，保留不同文件夹里的相同网址', async () => {
    bookmarks = [item(1, 'Code'), item(1, ' code '), item(1, '其他')]
    expect((await runImport()).data).toMatchObject({ importedCount: 2, skippedCount: 1, folderCount: 2 })
    expect(create).toHaveBeenCalledTimes(4)
  })

  it('关闭去重时允许写入已有网址', async () => {
    bookmarks = [item(1), item(1)]
    getChildren.mockResolvedValueOnce([{ id: 'existing', title: '资料' }])
    expect((await runImport(false)).data).toMatchObject({ importedCount: 2, skippedCount: 0 })
    expect(getChildren).toHaveBeenCalledTimes(1)
  })

  it('错误明细最多展示十条，失败统计仍覆盖全部书签', async () => {
    bookmarks = Array.from({ length: 12 }, (_, i) => item(i))
    create.mockResolvedValueOnce({ id: 'folder' }).mockRejectedValue(new Error('写入失败'))
    const { data } = await runImport()
    expect(data).toMatchObject({ importedCount: 0, failedCount: 12, totalCount: 12 })
    expect(data?.errors).toHaveLength(10)
  })
})

function renderImport() {
  const container = document.createElement('div')
  root = createRoot(container)
  act(() => root!.render(createElement(NewTabImport, { setSuccessMessage, setError, onBack: vi.fn() })))
  const button = Array.from(container.querySelectorAll('button')).find(b => b.textContent?.includes('确认导入'))!
  return { container, button, submit: () => act(async () => { button.click() }) }
}

describe('新标签页本地导入反馈', () => {
  it('仅提交有效且已选的书签，成功后显示实际写入数和本地目的地', async () => {
    bookmarks.push({ ...item(3), isSkipped: true }, { ...item(4), isSelected: false }, { ...item(5), title: ' ' })
    const { container, button, submit } = renderImport()
    expect(container.textContent).toContain('浏览器本地')
    expect(button.textContent).toContain('2')
    await submit()
    expect(sendMessage.mock.calls[0][0].payload.bookmarks).toHaveLength(2)
    expect(setSuccessMessage).toHaveBeenCalledWith('成功 2 · 跳过 0 · 失败 0')
    expect(container.querySelector('[role=status]')?.textContent).toContain('成功 2 · 跳过 0 · 失败 0')
    expect(container.textContent).toContain('继续导入')
    expect(container.textContent).not.toContain('云端')
  })

  it('文件夹失败按整组计数，继续其余文件夹并展示部分失败和原因', async () => {
    bookmarks.push(item(3, '其他'))
    create.mockRejectedValueOnce(new Error('无法创建文件夹'))
    const { container, submit } = renderImport()
    await submit()
    expect(container.querySelector('[role=alert]')?.textContent).toContain('成功 1 · 跳过 0 · 失败 2')
    expect(container.querySelector('details')?.textContent).toContain('无法创建文件夹')
    expect(container.textContent).toContain('继续导入')
    expect(setSuccessMessage.mock.calls.flat().filter(Boolean)).toEqual([])
  })

  it('全部写入失败保留编辑和重试入口，不把零替换成总数', async () => {
    create.mockResolvedValueOnce({ id: 'folder' }).mockRejectedValue(new Error('没有权限'))
    const { container, button, submit } = renderImport()
    await submit()
    expect(container.querySelector('[role=alert]')?.textContent).toContain('成功 0 · 跳过 0 · 失败 2')
    expect(setError).toHaveBeenCalledWith('成功 0 · 跳过 0 · 失败 2')
    expect(container.textContent).not.toContain('继续导入')
    expect(button.disabled).toBe(false)
    expect(setSuccessMessage.mock.calls.flat().filter(Boolean)).toEqual([])
  })

  it('全部重复显示零写入，不提示成功或失败', async () => {
    getChildren.mockResolvedValueOnce([{ id: 'existing', title: '资料' }]).mockResolvedValueOnce(bookmarks)
    const { container, submit } = renderImport()
    await submit()
    expect(create).not.toHaveBeenCalled()
    expect(container.querySelector('[role=status]')?.textContent).toContain('成功 0 · 跳过 2 · 失败 0')
    expect(container.textContent).not.toContain('继续导入')
    expect(setSuccessMessage.mock.calls.flat().filter(Boolean)).toEqual([])
    expect(setError.mock.calls.flat().filter(Boolean)).toEqual([])
  })

  it('没有可导入项时禁用按钮', async () => {
    bookmarks = [{ ...item(1), url: ' ' }, { ...item(2), isSelected: false }]
    const { button, submit } = renderImport()
    expect(button.disabled).toBe(true)
    await submit()
    expect(sendMessage).not.toHaveBeenCalled()
  })

  it('后台异常时不进入完成页，并恢复提交按钮', async () => {
    sendMessage.mockRejectedValueOnce(new Error('无法读取书签目录'))
    const { container, submit, button } = renderImport()
    await submit()
    expect(setError).toHaveBeenCalledWith('无法读取书签目录')
    expect(button.disabled).toBe(false)
    expect(container.textContent).not.toContain('继续导入')
  })
})
