/**
 * 主题管理
 */

import { useLayoutEffect } from 'react'
import { applyThemeStyle, initThemeListener, type ThemeStyle } from '@/lib/utils/themeManager'
import type { ThemeMode } from '@/types/form'

export function useTheme(theme: ThemeMode, themeStyle: ThemeStyle) {
  useLayoutEffect(() => initThemeListener(() => theme), [theme])

  useLayoutEffect(() => {
    applyThemeStyle(themeStyle)
  }, [themeStyle])
}
