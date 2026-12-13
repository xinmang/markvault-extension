import { TMarksAPIError } from '@/lib/api/client'
import { hasPermission } from '@/lib/api/permissions'
import { UserAPI } from '@/lib/api/user'
import { t } from '@/lib/i18n'
import type { StorageConfig } from '@/types'
import type { ConnectionTestResult } from './types'

// 按扩展实际操作检查：弹窗必须选择标签，备注面板和已有组选择器要先读取目标。
const features = [
  ['options_permissions_read', ['bookmarks.read']],
  ['options_permissions_tags', ['tags.read']],
  ['options_permissions_save', ['bookmarks.create', 'tags.assign']],
  ['options_permissions_auto_tag', ['bookmarks.create', 'tags.assign', 'tags.create']],
  ['options_permissions_append_note', ['bookmarks.read', 'bookmarks.note']],
  ['options_permissions_edit_note', ['bookmarks.read', 'bookmarks.update']],
  ['options_permissions_collect', ['tab_groups.create']],
  ['options_permissions_append_group', ['tab_groups.read', 'tab_groups.update']],
  ['options_permissions_tab_read', ['tab_groups.read']],
  ['options_permissions_tab_append', ['tab_groups.read', 'tab_groups.note']],
  ['options_permissions_tab_manage', ['tab_groups.read', 'tab_groups.update']],
] as const

/** 未返回清单与明确返回空清单含义不同，不能把未知权限当成缺失。 */
export function checkPermissions(permissions: unknown) {
  if (!Array.isArray(permissions) || !permissions.every(item => typeof item === 'string' && item.trim())) {
    return undefined
  }
  return features.map(([label, required]) => ({
    label,
    missing: required.filter(permission => hasPermission(permissions, permission) === false),
  }))
}

/** 仅请求当前用户，既不执行写入，也不把原始响应或密钥放入表单状态。 */
export async function testMarkVaultConnection(
  site: StorageConfig['bookmarkSite']
): Promise<Omit<ConnectionTestResult, 'testedAt'>> {
  if (!site.apiKey.trim()) return { ok: false, message: t('options_test_need_key') }
  try {
    const api = new UserAPI({ apiKey: site.apiKey, baseUrl: site.apiUrl })
    const { data } = await api.getMe()
    if (!data?.user || typeof data.user.username !== 'string' || !data.user.username.trim()) {
      return { ok: false, message: t('api_test_failed') }
    }
    return {
      ok: true,
      message: t('options_test_markvault_ok', data.user.username),
      permissionChecks: checkPermissions(data.api_key?.permissions),
    }
  } catch (error) {
    // 当前主站的 /me 只要求 user.read，普通代理或网关返回的 403 不能证明密钥有效。
    if (error instanceof TMarksAPIError) {
      if (error.status === 403 && /\buser\.read\b/.test(error.message)) {
        return { ok: true, missingUserRead: true, message: t('options_permissions_user_read') }
      }
      if (error.status === 401) return { ok: false, message: t('error_auth_failed') }
      if (!error.status) return { ok: false, message: t('error_network_error') }
    }
    return { ok: false, message: t('api_test_failed') }
  }
}
