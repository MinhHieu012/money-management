import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { errorMessage } from '../../api/client'
import type { Download } from '../../api/hooks'
import { useDownload } from '../../api/hooks'
import { saveFile } from '../../lib/download'

export interface FileKind {
  extension: string
  maxMb: number
}

// The server enforces the same limits; checking here saves uploading a file it will refuse.
export const EXCEL_FILE: FileKind = { extension: '.xlsx', maxMb: 5 }
export const BACKUP_FILE: FileKind = { extension: '.json', maxMb: 20 }

/** Why a picked file cannot be sent, or null when it can. */
export function fileProblem(file: File, kind: FileKind, t: TFunction): string | null {
  if (!file.name.toLowerCase().endsWith(kind.extension)) return t('data.fileWrongType', { extension: kind.extension })
  if (file.size === 0) return t('data.fileEmpty')
  if (file.size > kind.maxMb * 1024 * 1024) return t('data.fileTooLarge', { size: kind.maxMb })
  return null
}

/** Downloads a file from the API, saves it and reports the outcome. `pending` names the download in progress. */
export function useSaveDownload() {
  const { t } = useTranslation()
  const download = useDownload()
  const save = (request: Download, onSaved?: () => void) =>
    download.mutate(request, {
      onSuccess: ({ blob, filename }) => {
        saveFile(blob, filename)
        toast.success(t('data.saved', { filename }))
        onSaved?.()
      },
      onError: (error) => toast.error(errorMessage(error)),
    })
  return { save, pending: download.isPending ? download.variables.kind : undefined }
}
