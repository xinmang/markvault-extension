/**
 * Options 表单类型定义
 */

export type { OptionsFormData, FormDataSetter } from '@/types/form'

export interface FormStats {
  tags: number
  bookmarks: number
  lastSync: number
}

export interface ModelFetchState {
  availableModels: string[]
  isFetchingModels: boolean
  modelFetchError: string | null
  modelFetchNonce: number
}

/** 连接测试的结果，显示在对应的设置区块内 */
export interface ConnectionTestResult {
  ok: boolean
  message: string
  testedAt: number
  /** 仅 MarkVault 连接检测使用，未返回清单时不推断各项权限。 */
  permissionChecks?: Array<{ label: string; missing: string[] }>
  missingUserRead?: boolean
}

export type ConnectionTestTarget = 'markvault' | 'tags' | 'description'
