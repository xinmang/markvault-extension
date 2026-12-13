/**
 * TMarks 批量导入组件 - 重构版
 */

import { UploadStep } from './UploadStep'
import { ImportStep as ImportStepComponent } from './ImportStep'
import { AIOrganizeStep } from './AIOrganizeStep'
import { EditableBookmarkTable, type EditableBookmark } from './EditableBookmarkTable'
import { ImportStepIndicator } from './ImportStepIndicator'
import { useBookmarkImport, useTMarksData, useTMarksImport } from './hooks'
import type { OptionsFormData } from '@/types/form'

interface TMarksImportProps {
  formData: OptionsFormData
  setSuccessMessage: (msg: string) => void
  setError: (msg: string) => void
  onBack: () => void
}

export function TMarksImport({ formData, setSuccessMessage, setError }: TMarksImportProps) {
  const importState = useBookmarkImport({
    mode: 'tmarks',
    storageKey: 'tmarks_import_progress',
    defaultOptions: {
      includeThumbnail: formData.defaultIncludeThumbnail ?? false,
      createSnapshot: formData.defaultCreateSnapshot ?? false
    }
  })

  const { existingTags } = useTMarksData()
  const { selectedCount, processed, importResult, handleFinalImport } = useTMarksImport(
    importState, setSuccessMessage, setError
  )

  const handleAIOrganizeComplete = (organizedBookmarks: EditableBookmark[]) => {
    importState.setBookmarks(organizedBookmarks)
    importState.completeCurrentStep({ bookmarks: organizedBookmarks })
    importState.updateStepData('edit', { bookmarks: organizedBookmarks })
    importState.goToNextStep()
  }

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-xl font-bold text-[var(--tab-options-title)] mb-2">
          {chrome.i18n.getMessage('import_title')}
        </h3>
        <p className="text-sm text-[var(--tab-options-text)]">
          将书签导入到 MarkVault 书签管理系统
        </p>
      </div>

      <ImportStepIndicator
        currentStep={importState.currentStep}
        enableAiOrganize={importState.enableAiOrganize}
        completedSteps={importState.completedSteps}
        onStepClick={importState.goToStep}
        canNavigate={!importState.isImporting}
      />

      {importState.currentStep === 'upload' && (
        <UploadStep
          selectedFormat={importState.selectedFormat}
          setSelectedFormat={importState.setSelectedFormat}
          selectedFile={importState.selectedFile}
          isValidating={importState.isValidating}
          normalizeResult={importState.normalizeResult}
          normalizeProgress={importState.normalizeProgress}
          enableAiOrganize={importState.enableAiOrganize}
          setEnableAiOrganize={importState.setEnableAiOrganize}
          aiAvailable={Boolean(importState.aiConfig)}
          options={importState.importOptions}
          setOptions={importState.setImportOptions}
          onFileSelect={importState.setSelectedFile}
          onReset={importState.handleReset}
          onStartImport={importState.handleStartImport}
        />
      )}

      {importState.currentStep === 'aiOrganize' && importState.normalizeResult && importState.aiConfig && (
        <AIOrganizeStep
          urls={importState.normalizeResult.validUrls}
          provider={importState.aiConfig.provider}
          apiKey={importState.aiConfig.apiKey}
          model={importState.aiConfig.model}
          apiUrl={importState.aiConfig.apiUrl}
          existingTags={existingTags}
          existingFolders={[]}
          mode="tmarks"
          onComplete={handleAIOrganizeComplete}
          onBack={importState.goToPreviousStep}
        />
      )}

      {importState.currentStep === 'edit' && (
        <div hidden={importState.isImporting} className="space-y-4">
          <EditableBookmarkTable
            bookmarks={importState.bookmarks}
            existingTags={existingTags}
            mode="tmarks"
            onBookmarksChange={(updatedBookmarks) => {
              importState.setBookmarks(updatedBookmarks)
              importState.updateStepData('edit', { bookmarks: updatedBookmarks })
            }}
          />
          <div className="flex gap-3">
            <button
              onClick={importState.goToPreviousStep}
              className="flex-1 px-6 py-3 border border-[var(--tab-options-button-border)] text-[var(--tab-options-button-text)] rounded-lg hover:bg-[var(--tab-options-button-hover-bg)] transition-colors"
            >
              返回
            </button>
            <button
              onClick={handleFinalImport}
              disabled={importState.isImporting || !selectedCount}
              className="flex-1 px-6 py-3 bg-[var(--tab-options-button-primary-bg)] text-[var(--tab-options-button-primary-text)] rounded-lg hover:bg-[var(--tab-options-button-primary-hover)] disabled:opacity-50 disabled:cursor-not-allowed transition-all"
            >
              导入 {selectedCount} 个书签
            </button>
          </div>
        </div>
      )}

      {(importState.isImporting || importState.currentStep === 'import') && (
        <ImportStepComponent
          total={selectedCount}
          processed={processed}
          isImporting={importState.isImporting}
          importResult={importResult}
          onImport={handleFinalImport}
        />
      )}
    </div>
  )
}
