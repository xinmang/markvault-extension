import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useBookmarkImport } from '@/options/components/import/hooks/useBookmarkImport'
import { EditableBookmarkTable } from '@/options/components/import/EditableBookmarkTable'
import { parseJsonBookmarks } from '@/lib/import/parser'

const loadConfig = vi.hoisted(() => vi.fn())
vi.mock('@/lib/i18n', () => ({ t: (key: string) => key }))
vi.mock('@/lib/utils/storage', () => ({ StorageService: { loadConfig } }))

const storageKey = 'test_import'
const url = 'https://example.org/path'
let root: Root
let state: ReturnType<typeof useBookmarkImport>
let confirm: ReturnType<typeof vi.fn>

async function mount(mode: 'newtab' | 'tmarks' = 'tmarks') {
  function Import() {
    state = useBookmarkImport({ storageKey, mode })
    return null
  }
  root = createRoot(document.createElement('div'))
  await act(async () => root.render(createElement(Import)))
}

async function upload(content: string, format: 'html' | 'json') {
  await act(async () => {
    state.setSelectedFormat(format)
    state.setSelectedFile(new File([content], 'marks.' + format))
  })
  await act(async () => { await vi.runAllTimersAsync() })
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('chrome', { i18n: { getMessage: (key: string) => key } })
  confirm = vi.fn(() => true)
  vi.stubGlobal('confirm', confirm)
  loadConfig.mockResolvedValue({ aiConfig: { provider: 'openai', apiKey: '', apiUrl: '' } })
})

afterEach(() => {
  if (root) act(() => root.unmount())
  localStorage.removeItem(storageKey)
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('文件导入', () => {
  it('主站导入预览只编辑可公开的描述，本地书签不显示无法写入的字段', () => {
    const container = document.createElement('div')
    root = createRoot(container)
    const onBookmarksChange = vi.fn()
    const bookmarks = [{ url, title: '标题', tags: [], description: '文件中的描述' }]
    const render = (mode: 'tmarks' | 'newtab') => act(() => root.render(createElement(EditableBookmarkTable, {
      bookmarks, onBookmarksChange, mode
    })))
    render('tmarks')
    const input = container.querySelector('textarea')!
    expect(input.value).toBe('文件中的描述')
    expect(input.getAttribute('aria-label')).toBe('import_description')
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(input, '已修改')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(onBookmarksChange).toHaveBeenCalledWith([{ ...bookmarks[0], description: '已修改' }])
    render('newtab')
    expect(container.querySelector('textarea')).toBeNull()
    expect(container.textContent).not.toContain('文件中的描述')
  })

  it('无模型时可直接从 HTML 提取标题、描述、标签和文件夹，时间格式无效不影响导入', async () => {
    await mount()
    await upload(`<DL><DT><H3>开发</H3><DL><DT><A HREF="${url}" ADD_DATE="无效" TAGS=" 文档,参考 ">标题</A></DT><DD>描述</DD></DL></DT></DL>`, 'html')
    expect(state.aiConfig).toBeNull()
    expect(state.enableAiOrganize).toBe(false)
    act(() => state.handleStartImport())
    expect(state.currentStep).toBe('edit')
    expect(state.bookmarks).toMatchObject([{
      url, title: '标题', description: '描述', tags: [{ name: '文档' }, { name: '参考' }], folder: '开发'
    }])
  })

  it('JSON 支持两种标签格式、过滤无效网址并保留第一条记录，私人备注不会进入预览或进度', async () => {
    await mount()
    await upload(JSON.stringify({ bookmarks: [
      { title: ' 第一条 ', url: ` ${url} `, description: '描述', tags: ['甲', { name: '乙' }, {}, null], note: '私人内容' },
      { title: '第二条', url }, { url: 'file:///invalid' }, null
    ] }), 'json')
    act(() => state.handleStartImport())
    expect(state.bookmarks).toMatchObject([{ url, title: '第一条', description: '描述', tags: [{ name: '甲' }, { name: '乙' }] }])
    expect(localStorage.getItem(storageKey)).not.toContain('私人内容')
    expect(parseJsonBookmarks(JSON.stringify([{ href: url, name: '别名' }]))).toMatchObject([{ url, title: '别名' }])
  })

  it.each([true, false])('本地同网址各行都交给目标文件夹查重，跳过重复为 %s', async skipDuplicates => {
    await mount('newtab')
    act(() => state.setImportOptions({ skipDuplicates }))
    await upload(JSON.stringify(['甲', '乙', '甲'].map(folder => ({ folder, url }))), 'json')
    act(() => state.handleStartImport())
    expect(state.bookmarks.map(b => b.folder)).toEqual(['甲', '乙', '甲'])
  })

  it('配置生成模型后仍默认关闭，主动勾选才进入整理步骤', async () => {
    loadConfig.mockResolvedValue({ aiConfig: { provider: 'openai', apiKey: 'test', apiUrl: '' } })
    await mount()
    await upload(JSON.stringify([{ url }]), 'json')
    expect(state.enableAiOrganize).toBe(false)
    act(() => state.setEnableAiOrganize(true))
    act(() => state.handleStartImport())
    expect(state.currentStep).toBe('aiOrganize')
    expect(localStorage.getItem(storageKey)).not.toContain('apiKey')
  })

  it('没有文本生成模型时不恢复旧的 AI 步骤', async () => {
    loadConfig.mockResolvedValue({ aiConfig: { provider: 'typesafe', apiKey: 'test', apiUrl: '' } })
    localStorage.setItem(storageKey, JSON.stringify({ timestamp: Date.now(), currentStep: 'aiOrganize',
      enableAiOrganize: true, completedSteps: ['upload'], stepData: { upload: { normalizeResult: { validUrls: [url] } } } }))
    await mount()
    expect(state.aiConfig).toBeNull()
    expect(state.currentStep).toBe('upload')
    expect(confirm).not.toHaveBeenCalled()
    expect(localStorage.getItem(storageKey)).toBeNull()
  })

  it('可恢复编辑页，导入完成和卸载时不留下进度', async () => {
    await mount()
    await upload(JSON.stringify([{ url, title: '编辑中' }]), 'json')
    act(() => state.handleStartImport())
    act(() => root.unmount())
    await mount()
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(state.currentStep).toBe('edit')
    expect(state.bookmarks[0].title).toBe('编辑中')
    act(() => state.goToNextStep())
    expect(state.currentStep).toBe('import')
    act(() => root.unmount())
    expect(localStorage.getItem(storageKey)).toBeNull()
  })

  it('旧文件的异步读取不能覆盖后来选择的文件', async () => {
    await mount()
    let resolve!: (text: string) => void
    const file = new File([], '旧文件.json')
    vi.spyOn(file, 'text').mockImplementation(() => new Promise(r => { resolve = r }))
    act(() => { state.setSelectedFormat('json'); state.setSelectedFile(file) })
    expect(state.isValidating).toBe(true)
    await upload(JSON.stringify([{ url, title: '新文件' }]), 'json')
    await act(async () => { resolve('[]'); await vi.runAllTimersAsync() })
    act(() => state.handleStartImport())
    expect(state.bookmarks).toMatchObject([{ url, title: '新文件' }])
  })
})
