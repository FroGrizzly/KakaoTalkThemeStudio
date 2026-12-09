import { triggerBlobDownload } from './packagers';

export type ShareOrDownloadOutcome = 'shared' | 'downloaded' | 'cancelled';

/**
 * Checks whether the current browser (e.g. iOS Safari 15+) supports sharing a .ktheme file
 * directly through the native OS Share Sheet so users can send it straight to KakaoTalk.
 */
export function supportsNativeFileShare(sampleFileName = 'theme.ktheme'): boolean {
  if (typeof navigator === 'undefined') return false;
  if (typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') {
    return false;
  }
  try {
    const probe = new File([new Uint8Array([0x50, 0x4b])], sampleFileName, {
      type: 'application/octet-stream',
    });
    return navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

/**
 * Shares a .ktheme Blob via the native iOS/mobile Share Sheet when supported,
 * and falls back cleanly to standard browser file download otherwise.
 */
export async function shareOrDownloadKtheme(
  blob: Blob,
  fileName: string,
  title?: string,
): Promise<ShareOrDownloadOutcome> {
  if (supportsNativeFileShare(fileName)) {
    const file = new File([blob], fileName, { type: 'application/octet-stream' });
    try {
      await navigator.share({
        files: [file],
        title: title ?? fileName,
      });
      return 'shared';
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'cancelled';
      }
      // Fall through to standard file download if share was rejected by OS
    }
  }

  triggerBlobDownload(blob, fileName);
  return 'downloaded';
}
