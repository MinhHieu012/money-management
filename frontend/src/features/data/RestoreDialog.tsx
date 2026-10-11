import { Download } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError, errorMessage } from '../../api/client'
import { useBackupPreview, useBackupRestore } from '../../api/hooks'
import type { RestoreMode, RestoreReport } from '../../api/types'
import { RESTORE_ENTITIES } from '../../api/types'
import { useConfirm } from '../../components/confirm'
import { Modal, ModalActions } from '../../components/Modal'
import { Button, Rich, Segmented } from '../../components/ui'
import { formatDateTime } from '../../lib/date'
import { Checking, ChosenFile, FilePicker, Notice } from './FilePicker'
import { BACKUP_FILE, useSaveDownload } from './files'

/** Per kind of record: how many the backup holds and what happens (or happened) to them. */
function Counts({ report, done }: { report: RestoreReport; done?: boolean }) {
  const { t } = useTranslation()
  return (
    <ul className="rounded-xl border border-line text-sm">
      {RESTORE_ENTITIES.map((entity) => {
        const { inFile, add, skip, remove, conflicts } = report.counts[entity]
        const parts = [
          add > 0 && t(done ? 'data.countAdded' : 'data.countAdd', { count: add }),
          skip > 0 && t(done ? 'data.countSkipped' : 'data.countSkip', { count: skip }),
          remove > 0 && t(done ? 'data.countRemoved' : 'data.countRemove', { count: remove }),
          conflicts > 0 && t('data.countConflicts', { count: conflicts }),
        ].filter(Boolean)
        return (
          <li key={entity} className="flex flex-col gap-0.5 border-b border-line px-3 py-2 last:border-0">
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-medium">{t(`data.entity.${entity}`)}</span>
              <span className="tabular text-muted">{t('data.countInFile', { count: inFile })}</span>
            </div>
            {parts.length > 0 && <p className="text-muted">{parts.join(' · ')}</p>}
          </li>
        )
      })}
    </ul>
  )
}

/**
 * Choose a backup, see what restoring it would do in the chosen mode, then confirm.
 * The server validates the whole file before it writes, and writes all of it or nothing.
 */
export function RestoreDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  const confirm = useConfirm()
  const [file, setFile] = useState<File | null>(null)
  const [mode, setMode] = useState<RestoreMode>('replace')
  const [problem, setProblem] = useState<{ message: string; reasons: string[] } | null>(null)
  const preview = useBackupPreview()
  const run = useBackupRestore()
  const { save, pending } = useSaveDownload()

  const fail = (error: unknown) => {
    const reasons = error instanceof ApiError && Array.isArray(error.body.errors) ? (error.body.errors as string[]) : []
    setProblem({ message: errorMessage(error), reasons })
  }
  const check = (picked: File, next: RestoreMode) => preview.mutate({ file: picked, mode: next }, { onError: fail })

  const pick = (picked: File) => {
    setFile(picked)
    check(picked, mode)
  }
  const startOver = () => {
    setFile(null)
    setProblem(null)
    preview.reset()
    run.reset()
  }
  const close = () => {
    if (run.isPending) return
    startOver()
    setMode('replace')
    onClose()
  }
  const changeMode = (next: RestoreMode) => {
    setMode(next)
    if (file) check(file, next)
  }

  const report = preview.data
  const restore = async () => {
    if (!file || !report) return
    if (mode === 'replace') {
      const confirmed = await confirm({
        title: t('data.replaceConfirmTitle'),
        message: <Rich i18nKey="data.replaceConfirmMessage" values={{ date: formatDateTime(report.exportedAt) }} />,
        confirmLabel: t('data.replaceConfirmAction'),
        danger: true,
      })
      if (!confirmed) return
    }
    run.mutate({ file, mode }, { onError: fail })
  }

  return (
    <Modal open={open} onClose={close} title={t('data.restoreTitle')}>
      {run.data ? (
        <div className="flex flex-col gap-4">
          <Notice tone="success" title={t('data.restoreDone')}>
            <p>{t('data.restoreDoneDescription')}</p>
          </Notice>
          <Counts report={run.data} done />
          <ModalActions>
            <Button variant="primary" onClick={close}>
              {t('data.done')}
            </Button>
          </ModalActions>
        </div>
      ) : !file || problem ? (
        <FilePicker
          kind={BACKUP_FILE}
          hint={t('data.backupFileHint')}
          onPick={pick}
          problem={problem?.message ?? null}
          onProblem={(message) => setProblem(message ? { message, reasons: [] } : null)}
        >
          {problem && problem.reasons.length > 0 && (
            <ul className="max-h-40 list-disc overflow-y-auto pl-5">
              {problem.reasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          )}
        </FilePicker>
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
          <div className="flex flex-col gap-2">
            <Segmented
              label={t('data.mode')}
              options={[
                { value: 'replace', label: t('data.modeReplace') },
                { value: 'merge', label: t('data.modeMerge') },
              ]}
              value={mode}
              onChange={changeMode}
              className="w-full"
            />
            <p className="text-sm text-muted">{mode === 'replace' ? t('data.modeReplaceHint') : t('data.modeMergeHint')}</p>
          </div>
          {report ? (
            <>
              <p className="text-sm text-muted">
                <Rich i18nKey="data.backupFrom" values={{ date: formatDateTime(report.exportedAt), version: report.version }} />
              </p>
              <Counts report={report} />
              {mode === 'replace' && (
                <Notice tone="warning" title={t('data.replaceWarning')}>
                  <Button size="sm" className="mt-1 self-start" loading={pending === 'backup'} onClick={() => save({ kind: 'backup' })}>
                    <Download className="size-4" aria-hidden />
                    {t('data.backupFirst')}
                  </Button>
                </Notice>
              )}
            </>
          ) : (
            <Checking />
          )}
          <ModalActions>
            <Button onClick={close} disabled={run.isPending}>
              {t('common.cancel')}
            </Button>
            <Button
              variant={mode === 'replace' ? 'danger' : 'primary'}
              loading={run.isPending}
              disabled={!report || preview.isPending}
              onClick={() => void restore()}
            >
              {t('data.restoreAction')}
            </Button>
          </ModalActions>
        </div>
      )}
    </Modal>
  )
}
