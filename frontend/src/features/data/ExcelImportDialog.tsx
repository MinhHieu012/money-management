import { Download, FileSpreadsheet } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { errorMessage } from '../../api/client'
import { useExcelImport, useExcelPreview } from '../../api/hooks'
import type { ExcelImportOptions, ExcelReport, TransactionType } from '../../api/types'
import { useConfirm } from '../../components/confirm'
import { Modal, ModalActions } from '../../components/Modal'
import { Button, SignedAmount } from '../../components/ui'
import { Checking, ChosenFile, FilePicker, Notice } from './FilePicker'
import { EXCEL_FILE, useSaveDownload } from './files'

// An import replaces every transaction: the file is the record from then on.
const DEFAULT_OPTIONS: ExcelImportOptions = { createMissing: true, importDuplicates: false, replace: true }

const STATS = [
  ['total', 'data.statTotal'],
  ['valid', 'data.statValid'],
  ['errors', 'data.statErrors'],
  ['duplicates', 'data.statDuplicates'],
] as const

function Stats({ report }: { report: ExcelReport }) {
  const { t } = useTranslation()
  return (
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {STATS.map(([key, label]) => (
        <div key={key} className="rounded-xl bg-surface-2 px-3 py-2">
          <dt className="text-xs text-muted">{t(label)}</dt>
          <dd className="tabular text-lg font-semibold">{report[key]}</dd>
        </div>
      ))}
    </dl>
  )
}

/** Each row that is left out, with its row number in the file and the reason. */
function Issues({ report }: { report: ExcelReport }) {
  const { t } = useTranslation()
  if (report.issues.length === 0) return null
  return (
    <section>
      <h3 className="mb-1 text-sm font-semibold">{t('data.issuesTitle')}</h3>
      <ul className="max-h-48 overflow-y-auto rounded-xl border border-line text-sm">
        {report.issues.map((issue) => (
          <li key={issue.row} className="border-b border-line px-3 py-2 break-words last:border-0">
            <span className="font-semibold">{t('data.issueRow', { row: issue.row })}</span>
            {issue.kind === 'duplicate' && <span className="text-muted"> ({t('data.issueDuplicate')})</span>}
            {': '}
            {issue.messages.join('; ')}
          </li>
        ))}
      </ul>
      {report.issuesOmitted > 0 && (
        <p className="mt-1 text-sm text-muted">{t('data.issuesOmitted', { count: report.issuesOmitted })}</p>
      )}
    </section>
  )
}

function Sample({ report }: { report: ExcelReport }) {
  const { t } = useTranslation()
  if (report.sample.length === 0) return null
  return (
    <section>
      <h3 className="mb-1 text-sm font-semibold">{t('data.sampleTitle')}</h3>
      <ul className="rounded-xl border border-line text-sm">
        {report.sample.map(({ row, cells }) => (
          <li key={row} className="flex items-center justify-between gap-3 border-b border-line px-3 py-2 last:border-0">
            <div className="min-w-0">
              <p className="truncate font-medium">{cells.note || cells.category}</p>
              <p className="truncate text-xs text-muted">
                {[cells.date, cells.time, cells.category, cells.paymentMethod].filter(Boolean).join(' · ')}
              </p>
            </div>
            <SignedAmount type={cells.type as TransactionType} amount={Number(cells.amount)} />
          </li>
        ))}
      </ul>
    </section>
  )
}

/**
 * Choose a file, see what the API makes of every row, then confirm. The file is only
 * read here: the checks and the write both happen in the API, and nothing is written
 * before the last button is pressed.
 */
export function ExcelImportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  const [file, setFile] = useState<File | null>(null)
  const [options, setOptions] = useState(DEFAULT_OPTIONS)
  const [problem, setProblem] = useState<string | null>(null)
  const preview = useExcelPreview()
  const run = useExcelImport()
  const confirm = useConfirm()
  const { save, pending } = useSaveDownload()

  const check = (picked: File, next: ExcelImportOptions) =>
    preview.mutate({ file: picked, ...next }, { onError: (error) => setProblem(errorMessage(error)) })

  const pick = (picked: File) => {
    setFile(picked)
    check(picked, options)
  }
  const startOver = () => {
    setFile(null)
    setProblem(null)
    setOptions(DEFAULT_OPTIONS)
    preview.reset()
    run.reset()
  }
  const close = () => {
    if (run.isPending) return
    startOver()
    onClose()
  }
  const setOption = (key: keyof ExcelImportOptions, value: boolean) => {
    const next = { ...options, [key]: value }
    setOptions(next)
    if (file) check(file, next)
  }

  const report = preview.data
  const result = run.data
  const option = (key: keyof ExcelImportOptions, label: string) => (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
      <input
        type="checkbox"
        className="size-5 shrink-0 accent-accent"
        checked={options[key]}
        disabled={preview.isPending || run.isPending}
        onChange={(event) => setOption(key, event.target.checked)}
      />
      {label}
    </label>
  )

  return (
    <Modal open={open} onClose={close} title={t('data.importTitle')}>
      {result && file ? (
        <div className="flex flex-col gap-4">
          <Notice tone="success" title={t('data.importDone', { count: result.imported ?? 0 })}>
            {result.errors > 0 && <p>{t('data.resultFailed', { count: result.errors })}</p>}
            {result.duplicates > 0 && !options.importDuplicates && <p>{t('data.resultDuplicates', { count: result.duplicates })}</p>}
          </Notice>
          <Issues report={result} />
          {result.errors > 0 && (
            <div className="flex flex-col items-start gap-1">
              <Button loading={pending === 'excelErrors'} onClick={() => save({ kind: 'excelErrors', file, ...options })}>
                <Download className="size-4" aria-hidden />
                {t('data.downloadErrors')}
              </Button>
              <p className="text-sm text-muted">{t('data.downloadErrorsHint')}</p>
            </div>
          )}
          <ModalActions>
            <Button variant="primary" onClick={close}>
              {t('data.done')}
            </Button>
          </ModalActions>
        </div>
      ) : !file || problem ? (
        <div className="flex flex-col items-start gap-3">
          <FilePicker kind={EXCEL_FILE} hint={t('data.excelFileHint')} onPick={pick} problem={problem} onProblem={setProblem} />
          {/* The template is offered where it is needed: right before choosing a file. */}
          <Button loading={pending === 'template'} onClick={() => save({ kind: 'template' })}>
            <FileSpreadsheet className="size-4" aria-hidden />
            {t('data.downloadTemplate')}
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <ChosenFile
            file={file}
            action={
              <Button size="sm" variant="ghost" onClick={startOver} disabled={run.isPending}>
                {t('data.chooseAnother')}
              </Button>
            }
          />
          <div>
            {option('createMissing', t('data.optionCreateMissing'))}
            {option('importDuplicates', t('data.optionImportDuplicates'))}
          </div>
          {report ? (
            <>
              <Stats report={report} />
              {report.newCategories.length > 0 && (
                <p className="text-sm">{t('data.willCreateCategories', { names: report.newCategories.map((c) => c.name).join(', ') })}</p>
              )}
              {report.newPaymentMethods.length > 0 && (
                <p className="text-sm">{t('data.willCreateMethods', { names: report.newPaymentMethods.join(', ') })}</p>
              )}
              <Issues report={report} />
              <Sample report={report} />
              {report.toImport === 0 && <Notice tone="warning" title={t('data.nothingToImport')} />}
              {report.overdraft && <Notice tone="error" title={report.overdraft} />}
              {(report.replaces ?? 0) > 0 && <Notice tone="warning" title={t('data.excelReplaceWarning', { count: report.replaces })} />}
            </>
          ) : (
            <Checking />
          )}
          <ModalActions>
            <Button onClick={close} disabled={run.isPending}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="primary"
              loading={run.isPending}
              disabled={!report || report.toImport === 0 || Boolean(report.overdraft)}
              onClick={() => {
                void (async () => {
                  // Deleting what the app holds is asked once more, with the numbers.
                  if ((report?.replaces ?? 0) > 0) {
                    const confirmed = await confirm({
                      title: t('data.excelReplaceConfirmTitle'),
                      message: t('data.excelReplaceConfirmMessage', { remove: report?.replaces ?? 0, add: report?.toImport ?? 0 }),
                      confirmLabel: t('data.excelReplaceConfirmAction'),
                      danger: true,
                    })
                    if (!confirmed) return
                  }
                  run.mutate({ file, ...options }, { onError: (error) => toast.error(errorMessage(error)) })
                })()
              }}
            >
              {t('data.importAction', { count: report?.toImport ?? 0 })}
            </Button>
          </ModalActions>
        </div>
      )}
    </Modal>
  )
}
