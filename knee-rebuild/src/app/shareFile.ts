/** The plugin's words when the sheet is closed by hand (SharePlugin.swift); `shareFailure` reads an AbortError as closed. */
export function asShareError(error: unknown): unknown {
  const message = error instanceof Error ? error.message : typeof error === 'object' && error !== null && 'message' in error ? String(error.message) : ''
  return message === 'Share canceled' ? new DOMException('Share canceled', 'AbortError') : error
}

/**
 * Hands one file to iOS's share sheet. The web app shares the File itself. The iPhone app writes it
 * to the app's own cache first, since its web view isn't known to share a File, and shares that.
 */
export async function shareFile(file: File): Promise<void> {
  if (import.meta.env.MODE !== 'ios') return navigator.share({ files: [file] })
  const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem')
  const { Share } = await import('@capacitor/share')
  const { uri } = await Filesystem.writeFile({ path: file.name, data: await file.text(), directory: Directory.Cache, encoding: Encoding.UTF8 })
  try {
    await Share.share({ files: [uri] })
  } catch (e) {
    throw asShareError(e)
  }
}
