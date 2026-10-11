/**
 * The shared translations mark emphasis with `<b>` for the web app. Native text shows them
 * as plain sentences, so the tags are dropped.
 */
export function plain(text: string): string {
  return text.replace(/<\/?b>/g, '')
}
