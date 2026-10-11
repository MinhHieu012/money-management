// The response shapes are the web app's: one description of the API for both clients.
// Type-only, so nothing from the web project ends up in the bundle.
export type * from '../../../frontend/src/api/types'

/** A file the user picked, ready to upload. `file` is the browser's own object, set on web only. */
export interface PickedFile {
  uri: string
  name: string
  size: number
  file?: Blob
}
