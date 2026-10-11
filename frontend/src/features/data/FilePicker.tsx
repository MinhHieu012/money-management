import { AlertTriangle, CircleCheck, FileUp } from 'lucide-react'
import type { ReactNode } from 'react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { Skeleton } from '../../components/ui'
import type { FileKind } from './files'
import { fileProblem } from './files'

interface FilePickerProps {
  kind: FileKind
  hint: string
  /** Called only with a file of the right type and size */
  onPick: (file: File) => void
  /** Why the last file was refused, by this picker or by the server */
  problem: string | null
  onProblem: (problem: string | null) => void
  /** More about the problem, such as the list of reasons the server gave */
  children?: ReactNode
}

/** The first step of an import: a large target to choose a file, and what went wrong with the last one. */
export function FilePicker({ kind, hint, onPick, problem, onProblem, children }: FilePickerProps) {
  const { t } = useTranslation()
  const hintId = useId()
  return (
    <div className="flex flex-col gap-3">
      {problem && (
        <Notice tone="error" title={t('data.fileRefused')}>
          <p>{problem}</p>
          {children}
        </Notice>
      )}
      {/* `relative` keeps the visually hidden input inside the label. */}
      <label className="relative flex min-h-32 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-line bg-surface-2 px-4 py-6 text-center transition hover:border-fg has-focus-visible:outline-2 has-focus-visible:outline-ring">
        <FileUp className="size-6 text-muted" aria-hidden />
        <span className="font-semibold">{problem ? t('data.chooseAnother') : t('data.chooseFile')}</span>
        <input
          type="file"
          className="sr-only"
          accept={kind.extension}
          aria-describedby={hintId}
          onChange={(event) => {
            const file = event.target.files?.[0]
            // Cleared so that choosing the same file again, after fixing it, is noticed.
            event.target.value = ''
            if (!file) return
            const invalid = fileProblem(file, kind, t)
            onProblem(invalid)
            if (!invalid) onPick(file)
          }}
        />
      </label>
      <p id={hintId} className="text-sm text-muted">
        {hint}
      </p>
    </div>
  )
}

const TONES = {
  error: { icon: AlertTriangle, color: 'text-expense', role: 'alert' },
  warning: { icon: AlertTriangle, color: 'text-warning', role: undefined },
  success: { icon: CircleCheck, color: 'text-income', role: 'status' },
} as const

/** A boxed message. The icon and the title carry the meaning, not the colour alone. */
export function Notice({ tone, title, children }: { tone: keyof typeof TONES; title: string; children?: ReactNode }) {
  const { icon: Icon, color, role } = TONES[tone]
  return (
    <div role={role} className="flex gap-3 rounded-xl border border-line bg-surface-2 p-3 text-sm">
      <Icon className={`mt-0.5 size-5 shrink-0 ${color}`} aria-hidden />
      <div className="flex min-w-0 flex-col gap-1 break-words">
        <p className="font-semibold">{title}</p>
        {children}
      </div>
    </div>
  )
}

/** The name of the chosen file with a way to pick another. */
export function ChosenFile({ file, action }: { file: File; action: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <p className="min-w-0 truncate text-sm font-medium" title={file.name}>
        {file.name}
      </p>
      {action}
    </div>
  )
}

/** Shown while the server reads a file. */
export function Checking() {
  const { t } = useTranslation()
  return (
    <div aria-busy className="flex flex-col gap-3">
      <p role="status" className="text-sm text-muted">
        {t('data.checking')}
      </p>
      <Skeleton className="h-16" />
      <Skeleton className="h-24" />
    </div>
  )
}
