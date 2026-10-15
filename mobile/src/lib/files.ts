import * as DocumentPicker from 'expo-document-picker'
import { Asset, requestPermissionsAsync } from 'expo-media-library'
import { File, Paths } from 'expo-file-system'
import * as Sharing from 'expo-sharing'
import type { TFunction } from 'i18next'
import { Platform } from 'react-native'
import type { DownloadedFile } from '../api/client'
import type { PickedFile } from '../api/types'

export interface FileKind {
  extension: string
  maxMb: number
}

// The API enforces the same limits; checking here gives the reason before the file is read.
export const EXCEL_FILE: FileKind = { extension: '.xlsx', maxMb: 5 }
export const BACKUP_FILE: FileKind = { extension: '.json', maxMb: 20 }

/** Why a picked file cannot be sent, or null when it can. */
export function fileProblem(file: Pick<PickedFile, 'name' | 'size'>, kind: FileKind, t: TFunction): string | null {
  if (!file.name.toLowerCase().endsWith(kind.extension)) return t('data.fileWrongType', { extension: kind.extension })
  if (file.size === 0) return t('data.fileEmpty')
  if (file.size > kind.maxMb * 1024 * 1024) return t('data.fileTooLarge', { size: kind.maxMb })
  return null
}

/**
 * Opens the system file picker; null when the user backs out. Every type is offered because
 * Android file providers report .json and .xlsx under several MIME types; `fileProblem`
 * checks the extension afterwards. The copy in the cache is what gets uploaded.
 */
export async function pickFile(): Promise<PickedFile | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true, multiple: false })
  if (result.canceled) return null
  const asset = result.assets[0]
  return { uri: asset.uri, name: asset.name, size: asset.size ?? asset.file?.size ?? 0, file: asset.file }
}

/**
 * Hands a downloaded file to the user. A phone has no downloads folder an app may write to
 * freely, so the file goes to the app's cache and then to the system share sheet, where
 * "Save to Files", Drive or any other app can take it. No storage permission is needed.
 * Returns false when the device cannot share.
 */
export async function saveFile({ bytes, filename, mimeType }: DownloadedFile): Promise<boolean> {
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mimeType }))
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    return true
  }
  const file = new File(Paths.cache, filename)
  file.create({ overwrite: true })
  file.write(bytes)
  if (!(await Sharing.isAvailableAsync())) return false
  await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: filename })
  return true
}

/**
 * Puts a PNG (base64) in the phone's photos, asking only to add photos, not to read them.
 * Throws when the person refuses or the photo cannot be saved.
 */
export async function savePhoto(base64: string, name: string): Promise<void> {
  const { granted } = await requestPermissionsAsync(true, ['photo'])
  if (!granted) throw new Error('photo permission refused')
  const file = new File(Paths.cache, name)
  file.create({ overwrite: true })
  file.write(base64, { encoding: 'base64' })
  await Asset.create(file.uri)
}
