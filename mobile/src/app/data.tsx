import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { StyleSheet, Switch, View } from 'react-native'
import { errorMessage } from '../api/client'
import type { Download } from '../api/hooks'
import { useBackupPreview, useBackupRestore, useDownload, useExcelImport, useExcelPreview } from '../api/hooks'
import type { ExcelImportOptions, ExcelReport, PickedFile, RestoreEntity, RestoreReport } from '../api/types'
import { Sheet, useConfirm, useToast } from '../components/overlay'
import { Button, Card, CardTitle, ErrorText, ListSkeleton, Screen, Segmented, T } from '../components/ui'
import { formatDateTime } from '../lib/date'
import type { FileKind } from '../lib/files'
import { BACKUP_FILE, EXCEL_FILE, fileProblem, pickFile, saveFile } from '../lib/files'
import { formatNumber } from '../lib/money'
import { plain } from '../lib/text'
import { useTheme } from '../lib/theme'

const RESTORE_ENTITIES: readonly RestoreEntity[] = ['categories', 'paymentMethods', 'transactions', 'budgets', 'reminders', 'goals', 'goalContributions', 'accounts', 'transfers', 'funds', 'fundTrades', 'fundNavs']
/** How many refused rows the preview lists; the error file has all of them. */
const ISSUES_SHOWN = 5

/** Downloads a file from the API and hands it to the share sheet. `pending` names the download in progress. */
function useSaveDownload() {
  const { t } = useTranslation()
  const toast = useToast()
  const download = useDownload()
  const save = (request: Download) =>
    download.mutate(request, {
      onSuccess: async (file) => {
        try {
          if (await saveFile(file)) toast.success(t('data.saved', { filename: file.filename }))
          else toast.error(t('m.data.shareFailed'))
        } catch (error) {
          toast.error(errorMessage(error))
        }
      },
      onError: (error) => toast.error(errorMessage(error)),
    })
  return { save, pending: download.isPending ? download.variables.kind : undefined }
}

/** Opens the system picker and checks the file before it is uploaded; reports why a file cannot be used. */
function usePickedFile(kind: FileKind) {
  const { t } = useTranslation()
  const [file, setFile] = useState<PickedFile | null>(null)
  const [problem, setProblem] = useState<string>()
  const pick = async (): Promise<PickedFile | null> => {
    try {
      const picked = await pickFile()
      if (!picked) return null
      const reason = fileProblem(picked, kind, t)
      setProblem(reason ?? undefined)
      setFile(reason ? null : picked)
      return reason ? null : picked
    } catch {
      setProblem(t('m.data.pickFailed'))
      return null
    }
  }
  return { file, problem, pick }
}

function Stat({ label, value, color = 'fg' }: { label: string; value: number; color?: 'fg' | 'income' | 'expense' | 'warning' }) {
  return (
    <View style={styles.stat}>
      <T size="xl" weight="700" tabular color={color}>
        {formatNumber(value)}
      </T>
      <T size="xs" color="muted">
        {label}
      </T>
    </View>
  )
}

function Option({ label, value, onChange }: { label: string; value: boolean; onChange: (value: boolean) => void }) {
  const { c } = useTheme()
  return (
    <View style={styles.option}>
      <T size="sm" style={styles.grow}>
        {label}
      </T>
      <Switch accessibilityLabel={label} value={value} onValueChange={onChange} trackColor={{ true: c.income, false: c.fieldLine }} />
    </View>
  )
}

/** Excel import: pick a file, look at what the API found in it, then confirm. Nothing is written before that. */
function ExcelImport({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation()
  const { file, problem, pick } = usePickedFile(EXCEL_FILE)
  const preview = useExcelPreview()
  const importer = useExcelImport()
  const downloads = useSaveDownload()
  const confirm = useConfirm()
  // An import replaces every transaction: the file is the record from then on.
  const [options, setOptions] = useState<ExcelImportOptions>({ createMissing: true, importDuplicates: false, replace: true })

  // Every change of file or option asks the API again: it alone decides what is valid.
  const check = (target: PickedFile, next: ExcelImportOptions) => {
    setOptions(next)
    importer.reset()
    preview.mutate({ file: target, ...next })
  }
  const choose = async () => {
    const picked = await pick()
    if (picked) check(picked, options)
  }

  const result = importer.data
  const report: ExcelReport | undefined = result ?? preview.data
  const failure = problem ?? (preview.isError ? errorMessage(preview.error) : importer.isError ? errorMessage(importer.error) : undefined)

  if (result) {
    return (
      <>
        <T weight="700" color="income">
          {t('data.importDone', { count: result.imported ?? 0 })}
        </T>
        {result.errors > 0 && <T size="sm">{t('data.resultFailed', { count: result.errors })}</T>}
        {result.duplicates > 0 && !options.importDuplicates && <T size="sm">{t('data.resultDuplicates', { count: result.duplicates })}</T>}
        {result.errors > 0 && file && (
          <>
            <Button loading={downloads.pending === 'excelErrors'} onPress={() => downloads.save({ kind: 'excelErrors', file, ...options })}>
              {t('data.downloadErrors')}
            </Button>
            <T size="sm" color="muted">
              {t('data.downloadErrorsHint')}
            </T>
          </>
        )}
        <Button variant="primary" onPress={onDone}>
          {t('data.done')}
        </Button>
      </>
    )
  }

  return (
    <>
      <T size="sm" color="muted">
        {t('data.excelFileHint')}
      </T>
      <Button onPress={() => void choose()}>{file ? t('data.chooseAnother') : t('data.chooseFile')}</Button>
      {file && <T size="sm">{file.name}</T>}
      {failure && (
        <>
          <T weight="600">{t('data.fileRefused')}</T>
          <ErrorText>{failure}</ErrorText>
        </>
      )}
      {preview.isPending && (
        <>
          <T size="sm" color="muted">
            {t('data.checking')}
          </T>
          <ListSkeleton rows={2} />
        </>
      )}

      {file && report && !preview.isPending && !preview.isError && (
        <>
          <View style={styles.stats}>
            <Stat label={t('data.statTotal')} value={report.total} />
            <Stat label={t('data.statValid')} value={report.valid} color="income" />
            <Stat label={t('data.statErrors')} value={report.errors} color={report.errors ? 'expense' : 'fg'} />
            <Stat label={t('data.statDuplicates')} value={report.duplicates} color={report.duplicates ? 'warning' : 'fg'} />
          </View>
          <Option label={t('data.optionCreateMissing')} value={options.createMissing} onChange={(createMissing) => check(file, { ...options, createMissing })} />
          <Option
            label={t('data.optionImportDuplicates')}
            value={options.importDuplicates}
            onChange={(importDuplicates) => check(file, { ...options, importDuplicates })}
          />
          {report.newCategories.length > 0 && (
            <T size="sm" color="muted">
              {t('data.willCreateCategories', { names: report.newCategories.map((category) => category.name).join(', ') })}
            </T>
          )}
          {report.newPaymentMethods.length > 0 && (
            <T size="sm" color="muted">
              {t('data.willCreateMethods', { names: report.newPaymentMethods.join(', ') })}
            </T>
          )}
          {report.issues.length > 0 && (
            <View style={styles.issues}>
              <T size="sm" weight="600">
                {t('data.issuesTitle')}
              </T>
              {report.issues.slice(0, ISSUES_SHOWN).map((issue) => (
                <T key={issue.row} size="sm" color="muted">
                  {t('data.issueRow', { row: issue.row })}: {issue.kind === 'duplicate' ? t('data.issueDuplicate') : issue.messages.join('; ')}
                </T>
              ))}
              {report.issues.length + report.issuesOmitted > ISSUES_SHOWN && (
                <T size="sm" color="muted">
                  {t('data.issuesOmitted', { count: report.issues.length + report.issuesOmitted - ISSUES_SHOWN })}
                </T>
              )}
            </View>
          )}
          {report.overdraft && <ErrorText>{report.overdraft}</ErrorText>}
          {(report.replaces ?? 0) > 0 && (
            <T size="sm" weight="600" color="warning">
              {t('data.excelReplaceWarning', { count: report.replaces })}
            </T>
          )}
          {report.toImport === 0 ? (
            <T size="sm" weight="600">
              {t('data.nothingToImport')}
            </T>
          ) : (
            <Button
              variant="primary"
              loading={importer.isPending}
              disabled={Boolean(report.overdraft)}
              onPress={() => {
                void (async () => {
                  // Deleting what the app holds is asked once more, with the numbers.
                  if ((report.replaces ?? 0) > 0) {
                    const confirmed = await confirm({
                      title: t('data.excelReplaceConfirmTitle'),
                      message: t('data.excelReplaceConfirmMessage', { remove: report.replaces ?? 0, add: report.toImport }),
                      confirmLabel: t('data.excelReplaceConfirmAction'),
                      danger: true,
                    })
                    if (!confirmed) return
                  }
                  importer.mutate({ file, ...options })
                })()
              }}
            >
              {t('data.importAction', { count: report.toImport })}
            </Button>
          )}
        </>
      )}
    </>
  )
}

function countsLine(t: TFunction, report: RestoreReport, entity: RestoreEntity, done: boolean): string {
  const count = report.counts[entity]
  const parts = done
    ? [t('data.countAdded', { count: count.add }), count.skip ? t('data.countSkipped', { count: count.skip }) : null, count.remove ? t('data.countRemoved', { count: count.remove }) : null]
    : [
        t('data.countInFile', { count: count.inFile }),
        t('data.countAdd', { count: count.add }),
        count.skip ? t('data.countSkip', { count: count.skip }) : null,
        count.conflicts ? t('data.countConflicts', { count: count.conflicts }) : null,
        count.remove ? t('data.countRemove', { count: count.remove }) : null,
      ]
  return parts.filter(Boolean).join(' · ')
}

/**
 * Restore from a backup: the API validates the whole file and reports what would change
 * before anything is written, and writes in one transaction, so a failure leaves the data as it was.
 */
function Restore({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation()
  const { c, r } = useTheme()
  const confirm = useConfirm()
  const { file, problem, pick } = usePickedFile(BACKUP_FILE)
  const preview = useBackupPreview()
  const restore = useBackupRestore()
  const downloads = useSaveDownload()
  // A restore always replaces: what the file holds is what the app holds afterwards.
  const check = (target: PickedFile) => {
    restore.reset()
    preview.mutate({ file: target, mode: 'replace' })
  }
  const choose = async () => {
    const picked = await pick()
    if (picked) check(picked)
  }

  const run = async (target: PickedFile, report: RestoreReport) => {
    const confirmed = await confirm({
      title: t('data.replaceConfirmTitle'),
      message: plain(t('data.replaceConfirmMessage', { date: formatDateTime(report.exportedAt) })),
      confirmLabel: t('data.replaceConfirmAction'),
      danger: true,
    })
    if (!confirmed) return
    restore.mutate({ file: target, mode: 'replace' })
  }

  const result = restore.data
  const report = result ?? preview.data
  const failure = problem ?? (preview.isError ? errorMessage(preview.error) : restore.isError ? errorMessage(restore.error) : undefined)

  const counts = (shown: RestoreReport, done: boolean) => (
    <View style={styles.issues}>
      {RESTORE_ENTITIES.map((entity) => (
        <View key={entity}>
          <T size="sm" weight="600">
            {t(`data.entity.${entity}`)}
          </T>
          <T size="sm" color="muted">
            {countsLine(t, shown, entity, done)}
          </T>
        </View>
      ))}
    </View>
  )

  if (result) {
    return (
      <>
        <T weight="700" color="income">
          {t('data.restoreDone')}
        </T>
        <T size="sm" color="muted">
          {t('data.restoreDoneDescription')}
        </T>
        {counts(result, true)}
        <Button variant="primary" onPress={onDone}>
          {t('data.done')}
        </Button>
      </>
    )
  }

  return (
    <>
      <T size="sm" color="muted">
        {t('data.backupFileHint')}
      </T>
      <Button onPress={() => void choose()}>{file ? t('data.chooseAnother') : t('data.chooseFile')}</Button>
      {file && <T size="sm">{file.name}</T>}
      {failure && (
        <>
          <T weight="600">{t('data.fileRefused')}</T>
          <ErrorText>{failure}</ErrorText>
        </>
      )}
      {preview.isPending && (
        <>
          <T size="sm" color="muted">
            {t('data.checking')}
          </T>
          <ListSkeleton rows={2} />
        </>
      )}

      {file && report && !preview.isPending && !preview.isError && (
        <>
          <T size="sm">{plain(t('data.backupFrom', { date: formatDateTime(report.exportedAt), version: report.version }))}</T>
          <T size="sm" color="muted">
            {t('data.replaceHint')}
          </T>
          {counts(report, false)}
          <View style={[styles.warning, { borderColor: c.expense, borderRadius: r.control }]}>
              <T size="sm" color="expense" weight="600">
                {t('data.replaceWarning')}
              </T>
              <Button loading={downloads.pending === 'backup'} onPress={() => downloads.save({ kind: 'backup' })}>
                {t('data.backupFirst')}
              </Button>
          </View>
          <Button variant="danger" loading={restore.isPending} onPress={() => void run(file, report)}>
            {t('data.restoreAction')}
          </Button>
        </>
      )}
    </>
  )
}

type Dialog = 'import' | 'export' | 'restore'

export default function DataScreen() {
  const { t } = useTranslation()
  const downloads = useSaveDownload()
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [scope, setScope] = useState<'transactions' | 'all'>('transactions')
  const close = () => setDialog(null)

  return (
    <Screen>
      <Card>
        <CardTitle>{t('data.excelTitle')}</CardTitle>
        <T size="sm" color="muted">
          {t('data.excelDescription')}
        </T>
        <Button onPress={() => setDialog('import')}>{t('data.importExcel')}</Button>
        <Button onPress={() => setDialog('export')}>{t('data.exportExcel')}</Button>
        <Button loading={downloads.pending === 'template'} onPress={() => downloads.save({ kind: 'template' })}>
          {t('data.downloadTemplate')}
        </Button>
      </Card>

      <Card>
        <CardTitle>{t('data.backupTitle')}</CardTitle>
        <T size="sm" color="muted">
          {t('data.backupDescription')}
        </T>
        <Button loading={downloads.pending === 'backup'} onPress={() => downloads.save({ kind: 'backup' })}>
          {t('data.exportBackup')}
        </Button>
        <Button onPress={() => setDialog('restore')}>{t('data.restoreBackup')}</Button>
      </Card>

      <Sheet open={dialog === 'import'} onClose={close} title={t('data.importTitle')}>
        {dialog === 'import' && <ExcelImport onDone={close} />}
      </Sheet>

      <Sheet open={dialog === 'export'} onClose={close} title={t('data.exportTitle')}>
        <Segmented
          label={t('data.exportScope')}
          options={[
            { value: 'transactions', label: t('data.exportScopeTransactions') },
            { value: 'all', label: t('data.exportScopeAll') },
          ]}
          value={scope}
          onChange={setScope}
        />
        <T size="sm" color="muted">
          {scope === 'all' ? t('data.exportAllHint') : t('m.data.exportEverything')}
        </T>
        <Button variant="primary" loading={downloads.pending === 'excel'} onPress={() => downloads.save({ kind: 'excel', query: { scope } })}>
          {t('data.exportAction')}
        </Button>
      </Sheet>

      <Sheet open={dialog === 'restore'} onClose={close} title={t('data.restoreTitle')}>
        {dialog === 'restore' && <Restore onDone={close} />}
      </Sheet>
    </Screen>
  )
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  stats: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  stat: { flex: 1, alignItems: 'center' },
  option: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12 },
  issues: { gap: 6 },
  warning: { gap: 10, padding: 12, borderWidth: 1 },
})
