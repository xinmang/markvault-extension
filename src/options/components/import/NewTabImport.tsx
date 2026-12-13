/**
 * NewTab 批量导入组件 - 重构版
 */

import { useEffect, useState } from 'react'
import { ArrowLeft, CheckCircle, AlertTriangle, Info } from 'lucide-react'
import type { ImportResult } from '@/types/import'
import { formatNewTabResult, isImportable } from './hooks/useNewTabImport'
import { UploadStep } from './UploadStep'
import { AIOrganizeStep } from './AIOrganizeStep'
import { EditableBookmarkTable, type EditableBookmark } from './EditableBookmarkTable'
import { ImportStepIndicator } from './ImportStepIndicator'
import { useBookmarkImport, useNewTabData, useNewTabImport } from './hooks'
import { t } from '@/lib/i18n'

const progressKey = 'newtab_import_progress'

interface NewTabImportProps {
  setSuccessMessage: (msg: string) => void
  setError: (msg: string) => void
  onBack: () => void
}

export function NewTabImport({ setSuccessMessage, setError, onBack }: NewTabImportProps) {
  const importState = useBookmarkImport({
    mode: 'newtab',
    storageKey: progressKey
  })

  const { existingFolders } = useNewTabData()
  const { handleFinalImport } = useNewTabImport()
  const [result, setResult] = useState<ImportResult>()
  const importableCount = importState.bookmarks.filter(isImportable).length
  const ResultIcon = result?.failed ? AlertTriangle : result?.imported ? CheckCircle : Info

  useEffect(() => {
    if (importState.currentStep === 'upload') setResult(undefined)
  }, [importState.currentStep])

  const handleAIOrganizeComplete = (organizedBookmarks: EditableBookmark[]) => {
    importState.setBookmarks(organizedBookmarks)
    importState.completeCurrentStep({ bookmarks: organizedBookmarks })
    importState.updateStepData('edit', { bookmarks: organizedBookmarks })
    importState.goToNextStep()
  }

  const handleImport = async (bookmarksToImport: EditableBookmark[]) => {
    setResult(undefined)
    setSuccessMessage('')
    setError('')
    const outcome = await handleFinalImport(
      bookmarksToImport,
      importState.importOptions,
      importState.setIsImporting,
      setSuccessMessage,
      setError,
      importState.goToNextStep,
      importState.completeCurrentStep
    )
    setResult(outcome)
  }

  return (
    <div className="space-y-6">
      <button
        disabled={importState.isImporting}
        onClick={onBack}
        className="flex items-center gap-2 text-sm text-[var(--tab-options-text)] hover:text-[var(--tab-options-title)] transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        {t('btn_back')}
      </button>

      <ImportStepIndicator
        currentStep={importState.currentStep}
        enableAiOrganize={importState.enableAiOrganize}
        completedSteps={importState.completedSteps}
        onStepClick={step => {
          setResult(undefined)
          importState.goToStep(step)
        }}
        canNavigate={!importState.isImporting}
      />

      <div className="relative overflow-hidden rounded-2xl border border-[color:var(--tab-options-card-border)] bg-[color:var(--tab-options-card-bg)] shadow-sm backdrop-blur">
        <div className="absolute inset-x-0 top-0 h-1 bg-[var(--tab-popup-section-purple-badge-bg)]" />
        
        <div className="p-6 pt-10">
          <h2 className="text-xl font-semibold text-[var(--tab-options-title)] mb-2">{t('import_newtab_title')}</h2>
          <p className="mb-6 text-sm text-[var(--tab-options-text)]">{t('import_newtab_local_only')}</p>
          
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
              existingTags={[]}
              existingFolders={existingFolders}
              mode="newtab"
              onComplete={handleAIOrganizeComplete}
              onBack={importState.goToPreviousStep}
            />
          )}

          {result && (
            <div role={result.failed ? 'alert' : 'status'} className={`mb-4 rounded-xl border p-4 ${
              result.failed ? 'bg-[var(--tab-message-warning-bg)] border-[var(--tab-message-warning-border)]'
                : result.imported ? 'bg-[var(--tab-message-success-bg)] border-[var(--tab-message-success-border)]'
                  : 'bg-[var(--tab-message-info-bg)] border-[var(--tab-message-info-border)]'
            }`}>
              <h3 className="flex items-center gap-2 font-semibold text-[var(--tab-options-title)]">
                <ResultIcon className="h-5 w-5" aria-hidden="true" />
                {t('import_result_title')}
              </h3>
              <p className="mt-2 text-sm text-[var(--tab-options-text)]">{formatNewTabResult(result)}</p>
              {result.errors && result.errors.length > 0 && (
                <details className="mt-2 text-sm text-[var(--tab-options-text)]">
                  <summary className="cursor-pointer">{t('import_result_errors')}</summary>
                  <ul className="list-disc pl-5 break-all">
                    {result.errors.map((error, index) => (
                      <li key={index}>{typeof error === 'string' ? error : error.error}</li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          )}

          {importState.currentStep === 'edit' && (
            <div className="space-y-4">
              <EditableBookmarkTable
                bookmarks={importState.bookmarks}
                existingTags={[]}
                mode="newtab"
                onBookmarksChange={(updatedBookmarks) => {
                  setResult(undefined)
                  importState.setBookmarks(updatedBookmarks)
                  importState.updateStepData('edit', { bookmarks: updatedBookmarks })
                }}
              />
              <div className="flex gap-3">
                <button
                  disabled={importState.isImporting}
                  onClick={() => {
                    setResult(undefined)
                    importState.goToPreviousStep()
                  }}
                  className="flex-1 px-6 py-3 border border-[var(--tab-options-button-border)] text-[var(--tab-options-button-text)] rounded-lg hover:bg-[var(--tab-options-button-hover-bg)] transition-colors"
                >
                  {t('btn_back')}
                </button>
                <button
                  onClick={() => handleImport(importState.bookmarks)}
                  disabled={importState.isImporting || importableCount === 0}
                  className="flex-1 px-6 py-3 bg-[var(--tab-options-button-primary-bg)] text-[var(--tab-options-button-primary-text)] rounded-lg hover:bg-[var(--tab-options-button-primary-hover)] disabled:opacity-50 disabled:cursor-not-allowed transition-all"
                >
                  {importState.isImporting ? t('import_importing') : t('import_preview_confirm', String(importableCount))}
                </button>
              </div>
            </div>
          )}

          {importState.currentStep === 'import' && (
            <button
              onClick={importState.handleReset}
              className="w-full px-6 py-3 bg-[var(--tab-options-button-primary-bg)] text-[var(--tab-options-button-primary-text)] rounded-lg hover:bg-[var(--tab-options-button-primary-hover)]"
            >
              {t('import_result_continue')}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
