import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ConnectionSection } from '@/options/components/sections/ConnectionSection'
import { checkPermissions, testMarkVaultConnection } from '@/options/hooks/form/connectionPermissions'
import { useFormActions } from '@/options/hooks/form/useFormActions'
import type { OptionsFormData } from '@/types/form'

// 保留真实表单操作、设置卡片和 HTTP 客户端，隔离存储与无关的 AI 依赖。
vi.mock('@/lib/store', () => ({ useAppStore: () => ({ config: {} }) }))
vi.mock('@/lib/db', () => ({ db: {} }))
vi.mock('@/lib/providers', () => ({ getAIProvider: vi.fn() }))
vi.mock('@/lib/services/description-generator', () => ({ generateDescription: vi.fn() }))
vi.mock('@/lib/services/ai-connection', () => ({ getTagConnection: vi.fn(), getDescriptionConnection: vi.fn() }))
vi.mock('@/lib/utils/logger', () => ({ logger: { log: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/i18n', () => ({ t: (key: string, value?: string) => value ? `${key} ${value}` : key }))
vi.mock('@/options/hooks/form/mapping', () => ({
  defaultForm: vi.fn(),
  formToConfig: (form: OptionsFormData) => ({
    bookmarkSite: { apiUrl: form.bookmarkApiUrl.trim(), apiKey: form.bookmarkApiKey.trim() },
  }),
}))

const site = { apiUrl: 'https://vault.example/team/api/', apiKey: 'example-key' }
const basic = ['bookmarks.create', 'bookmarks.read', 'bookmarks.note', 'tags.create', 'tags.read', 'tags.assign', 'user.read']
const full = ['bookmarks.*', 'tags.*', 'tab_groups.*', 'user.read']
const request = vi.fn<typeof fetch>()
const me = (permissions?: unknown, username = '示例账号') => Response.json({
  data: { user: { username }, api_key: permissions === undefined ? undefined : { permissions } },
})

let root: Root | undefined
beforeEach(() => {
  vi.stubGlobal('fetch', request.mockReset())
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
})
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  vi.unstubAllGlobals()
})

function mount() {
  const container = document.createElement('div')
  root = createRoot(container)
  let actions: ReturnType<typeof useFormActions>
  function Form({ apiUrl, apiKey }: typeof site) {
    const form = { bookmarkApiUrl: apiUrl, bookmarkApiKey: apiKey } as OptionsFormData
    actions = useFormActions(form, vi.fn(), vi.fn())
    return createElement(ConnectionSection, {
      apiUrl, apiKey, onChange: vi.fn(), onTest: () => void actions.handleTest('markvault'),
      isTesting: actions.testing === 'markvault', testResult: actions.testResults.markvault,
    })
  }
  function render(patch: Partial<typeof site> = {}) {
    act(() => root!.render(createElement(Form, { ...site, ...patch })))
  }
  render()
  return {
    container, render,
    test: () => actions.handleTest('markvault'),
    result: () => actions.testResults.markvault,
    pending: () => actions.testing === 'markvault',
  }
}

describe('只读权限清单', () => {
  it('BASIC 支持收藏和追加备注，编辑及标签页组需要额外权限', () => {
    const checks = checkPermissions(basic)!
    expect(checks.filter(row => row.missing.length)).toEqual([
      { label: 'options_permissions_edit_note', missing: ['bookmarks.update'] },
      { label: 'options_permissions_collect', missing: ['tab_groups.create'] },
      { label: 'options_permissions_append_group', missing: ['tab_groups.read', 'tab_groups.update'] },
      { label: 'options_permissions_tab_read', missing: ['tab_groups.read'] },
      { label: 'options_permissions_tab_append', missing: ['tab_groups.read', 'tab_groups.note'] },
      { label: 'options_permissions_tab_manage', missing: ['tab_groups.read', 'tab_groups.update'] },
    ])
  })

  it('标签页备注与书签备注分开授权，追加无需更新权限', () => {
    const checks = checkPermissions(['bookmarks.*', 'tab_groups.read', 'tab_groups.note'])!
    expect(checks).toContainEqual({ label: 'options_permissions_tab_read', missing: [] })
    expect(checks).toContainEqual({ label: 'options_permissions_tab_append', missing: [] })
    expect(checks).toContainEqual({ label: 'options_permissions_tab_manage', missing: ['tab_groups.update'] })
  })

  it('只有书签创建权限不能在弹窗保存，自动建标签还需创建标签权限', () => {
    const checks = checkPermissions(['bookmarks.create', 'tags.read'])!
    expect(checks).toContainEqual({ label: 'options_permissions_save', missing: ['tags.assign'] })
    expect(checks).toContainEqual({ label: 'options_permissions_auto_tag', missing: ['tags.assign', 'tags.create'] })
  })

  it('备注面板需读取书签，选择已有组需读取组，直接收集到新组无需读取组', () => {
    const checks = checkPermissions(['bookmarks.note', 'bookmarks.update', 'tab_groups.create', 'tab_groups.update'])!
    expect(checks).toContainEqual({ label: 'options_permissions_append_note', missing: ['bookmarks.read'] })
    expect(checks).toContainEqual({ label: 'options_permissions_edit_note', missing: ['bookmarks.read'] })
    expect(checks).toContainEqual({ label: 'options_permissions_collect', missing: [] })
    expect(checks).toContainEqual({ label: 'options_permissions_append_group', missing: ['tab_groups.read'] })
  })

  it('仅请求一次 GET /me，通配符覆盖全部能力，页面不展示密钥', async () => {
    const view = mount()
    request.mockResolvedValueOnce(me(full))
    const button = view.container.querySelector('button:not([aria-pressed])') as HTMLButtonElement
    await act(async () => button.click())
    expect(request).toHaveBeenCalledTimes(1)
    const [url, init] = request.mock.calls[0]
    expect(url).toBe('https://vault.example/team/api/tab/me')
    expect(init?.method).toBe('GET')
    expect(init?.body).toBeUndefined()
    expect(view.container.querySelectorAll('dt')).toHaveLength(11)
    expect(view.container.textContent).toContain('示例账号')
    expect(view.container.textContent).not.toContain('options_permissions_limited')
    expect(view.container.textContent).not.toContain(site.apiKey)
    expect(JSON.stringify(view.result())).not.toContain(site.apiKey)
  })

  it.each([undefined, null, 'bookmarks.*', ['tags.read', 1]])('权限清单缺失或格式不正确时保留未知状态 %#', async permissions => {
    const view = mount()
    request.mockResolvedValueOnce(me(permissions))
    await act(view.test)
    expect(view.result()?.ok).toBe(true)
    expect(view.container.textContent).toContain('options_permissions_unknown')
    expect(view.container.querySelector('dl')).toBeNull()
  })

  it('明确返回空清单时显示各功能所缺权限和受限提示', async () => {
    const view = mount()
    request.mockResolvedValueOnce(me([]))
    await act(view.test)
    expect(view.container.textContent).toContain('options_permissions_limited')
    expect(view.container.textContent).toContain('tags.assign')
    expect(view.container.querySelectorAll('dd code')).toHaveLength(11)
  })

  it('缺少 user.read 时显示专项提示，不推断其他权限也不误报密钥无效', async () => {
    const view = mount()
    request.mockResolvedValueOnce(Response.json({ error: {
      code: 'INSUFFICIENT_PERMISSIONS', message: 'API Key 缺少权限: user.read',
    } }, { status: 403 }))
    await act(view.test)
    expect(view.result()).toMatchObject({ ok: true, missingUserRead: true })
    expect(view.container.textContent).toContain('options_permissions_user_read')
    expect(view.container.textContent).not.toContain('options_test_markvault_ok')
    expect(view.container.querySelector('dl')).toBeNull()
    expect(request).toHaveBeenCalledTimes(1)
  })

  it.each([[401, 'error_auth_failed'], [403, 'api_test_failed'], [500, 'api_test_failed'], [200, 'api_test_failed']] as const)(
    'HTTP %i 非用户响应不得误报连接成功或回显响应正文', async (status, message) => {
      request.mockResolvedValueOnce(new Response('上游响应', { status }))
      expect(await testMarkVaultConnection(site)).toEqual({ ok: false, message })
    }
  )

  it('缺少密钥时不请求，网络异常时返回连接错误', async () => {
    expect(await testMarkVaultConnection({ ...site, apiKey: ' ' })).toEqual({ ok: false, message: 'options_test_need_key' })
    expect(request).not.toHaveBeenCalled()
    request.mockRejectedValueOnce(new TypeError('连接中断'))
    expect(await testMarkVaultConnection(site)).toEqual({ ok: false, message: 'error_network_error' })
  })
})

describe('连接结果时效', () => {
  it.each([{ apiUrl: 'https://other.example' }, { apiKey: 'changed' }])('修改地址或密钥立即清除旧结果 %#', async patch => {
    const view = mount()
    request.mockResolvedValueOnce(me(basic))
    await act(view.test)
    expect(view.container.textContent).toContain('options_permissions_limited')
    view.render(patch)
    expect(view.result()).toBeUndefined()
    expect(view.container.textContent).not.toContain('示例账号')
    expect(view.container.querySelector('dl')).toBeNull()
    expect(request).toHaveBeenCalledTimes(1)
  })

  it('地址改回原值后，旧响应不能提前结束新测试或重新显示旧数据', async () => {
    const view = mount()
    const old = Promise.withResolvers<Response>()
    const current = Promise.withResolvers<Response>()
    request.mockReturnValueOnce(old.promise).mockReturnValueOnce(current.promise)
    let first!: Promise<void>
    let second!: Promise<void>
    act(() => { first = view.test() })
    view.render({ apiUrl: 'https://other.example/' })
    expect(view.pending()).toBe(false)
    view.render()
    act(() => { second = view.test() })
    await act(async () => { old.resolve(me(full, '旧账号')); await first })
    expect(view.pending()).toBe(true)
    expect(view.result()).toBeUndefined()
    await act(async () => { current.resolve(me(basic, '新账号')); await second })
    expect(view.pending()).toBe(false)
    expect(view.container.textContent).toContain('新账号')
  })

  it('同一配置重复测试，过期失败不得覆盖后发的成功结果', async () => {
    const view = mount()
    const old = Promise.withResolvers<Response>()
    request.mockReturnValueOnce(old.promise).mockResolvedValueOnce(me(full))
    let first!: Promise<void>
    act(() => { first = view.test() })
    await act(view.test)
    await act(async () => { old.resolve(new Response('', { status: 401 })); await first })
    expect(view.result()?.ok).toBe(true)
    expect(view.container.textContent).toContain('示例账号')
  })
})
