import { Download, FileSpreadsheet, RotateCcw, Upload } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Card, CardTitle } from '../../components/ui'
import { ExcelExportDialog } from './ExcelExportDialog'
import { ExcelImportDialog } from './ExcelImportDialog'
import { useSaveDownload } from './files'
import { RestoreDialog } from './RestoreDialog'

type Dialog = 'import' | 'export' | 'restore' | null

/** Getting data in and out of the app: Excel for reading and editing, JSON for moving everything. */
export function DataManagement() {
  const { t } = useTranslation()
  const [dialog, setDialog] = useState<Dialog>(null)
  const { save, pending } = useSaveDownload()
  const close = () => setDialog(null)

  return (
    <>
      <Card>
        <CardTitle>{t('data.excelTitle')}</CardTitle>
        <p className="mb-3 text-sm text-muted">{t('data.excelDescription')}</p>
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <Button onClick={() => setDialog('import')}>
            <Upload className="size-4" aria-hidden />
            {t('data.importExcel')}
          </Button>
          <Button onClick={() => setDialog('export')}>
            <Download className="size-4" aria-hidden />
            {t('data.exportExcel')}
          </Button>
          <Button variant="ghost" loading={pending === 'template'} onClick={() => save({ kind: 'template' })}>
            <FileSpreadsheet className="size-4" aria-hidden />
            {t('data.downloadTemplate')}
          </Button>
        </div>
      </Card>

      <Card>
        <CardTitle>{t('data.backupTitle')}</CardTitle>
        <p className="mb-3 text-sm text-muted">{t('data.backupDescription')}</p>
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <Button loading={pending === 'backup'} onClick={() => save({ kind: 'backup' })}>
            <Download className="size-4" aria-hidden />
            {t('data.exportBackup')}
          </Button>
          <Button onClick={() => setDialog('restore')}>
            <RotateCcw className="size-4" aria-hidden />
            {t('data.restoreBackup')}
          </Button>
        </div>
      </Card>

      <ExcelImportDialog open={dialog === 'import'} onClose={close} />
      <ExcelExportDialog open={dialog === 'export'} onClose={close} />
      <RestoreDialog open={dialog === 'restore'} onClose={close} />
    </>
  )
}
