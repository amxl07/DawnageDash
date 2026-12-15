/**
 * The web side of "Export my data". The share sheet (Web Share API with a file) where the browser offers it,
 * otherwise a download. Reading the data takes a moment, and some browsers then refuse to share without a
 * fresh tap; that falls back to the download too. Nothing is written to storage.
 */

export const EXPORT_PREFIX = 'dawnage-my-data-';

export function clearExportFiles(): void {}

function download(file: File): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Revoked later: Safari reads the blob after click() returns.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export async function shareExportFile(fileName: string, json: string): Promise<void> {
  const file = new File([json], fileName, { type: 'application/json' });
  if (typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Export my data' });
      return;
    } catch (error) {
      if ((error as { name?: string } | null)?.name === 'AbortError') return; // the client closed the sheet
    }
  }
  download(file);
}
