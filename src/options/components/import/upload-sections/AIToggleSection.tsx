/**
 * AI 整理开关 Section
 */

import { Sparkles } from 'lucide-react'

interface AIToggleSectionProps {
  enableAiOrganize: boolean
  setEnableAiOrganize: (enable: boolean) => void
  aiAvailable: boolean
}

export function AIToggleSection({
  enableAiOrganize,
  setEnableAiOrganize,
  aiAvailable
}: AIToggleSectionProps) {
  return (
    <div className={`p-4 rounded-lg border ${enableAiOrganize ? 'bg-[var(--tab-message-info-bg)] border-[var(--tab-message-info-border)]' : 'bg-[var(--tab-options-card-bg)] border-[var(--tab-options-button-border)]'} ${!aiAvailable ? 'opacity-75' : ''}`}>
      <label className={`flex items-center justify-between ${!aiAvailable ? 'cursor-not-allowed' : 'cursor-pointer'}`}>
        <div className="flex items-center gap-3">
          <div className={`w-10 h-10 rounded-full flex items-center justify-center ${enableAiOrganize ? 'bg-[var(--tab-message-info-icon)] text-[var(--tab-message-info-icon-text)]' : 'bg-[var(--tab-options-button-hover-bg)]'}`}>
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-medium text-[var(--tab-options-title)]">
              {chrome.i18n.getMessage('import_enable_ai')}
            </div>
            <div className="text-xs text-[var(--tab-options-text)]">
              {chrome.i18n.getMessage(aiAvailable ? 'import_ai_hint' : 'import_ai_unavailable')}
            </div>
          </div>
        </div>
        <input
          type="checkbox"
          checked={enableAiOrganize}
          onChange={(e) => setEnableAiOrganize(e.target.checked)}
          disabled={!aiAvailable}
          className="w-5 h-5 disabled:cursor-not-allowed"
        />
      </label>
    </div>
  )
}
