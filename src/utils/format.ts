export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const unit = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), 4);
  return `${(bytes / 1024 ** unit).toLocaleString('en', { maximumFractionDigits: unit ? 1 : 0 })} ${['B', 'KB', 'MB', 'GB', 'TB'][unit]}`;
}
export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds)) return 'Calculating…';
  if (seconds < 60) return `${Math.max(0, Math.ceil(seconds))}s`;
  return `${Math.floor(seconds / 60)}m ${Math.ceil(seconds % 60)}s`;
}
export function transferMetrics(bytes: number, size: number, startedAt: number, now = Date.now()) {
  const elapsed = Math.max(0, (now - startedAt) / 1000);
  const average = elapsed > 0 ? bytes / elapsed : 0;
  return {
    percent: size ? Math.min(100, (bytes / size) * 100) : 0,
    elapsed,
    average,
    remaining: Math.max(0, size - bytes),
    eta: average ? (size - bytes) / average : Infinity,
  };
}
export function sanitizeFilename(input: string): string {
  if (/^[. ]*$/.test(input)) return 'unnamed-file';
  // Explicitly strip control characters from untrusted filenames.
  return (
    input
      .replace(/[/\\<>:"|?*]/g, '_')
      .replace(/\p{Cc}/gu, '_')
      .replace(/\.{2,}/g, '_')
      .replace(/^[. ]+|[. ]+$/g, '')
      .slice(0, 180) || 'unnamed-file'
  );
}
export function uniqueFilename(name: string, used: Set<string>): string {
  const safe = sanitizeFilename(name);
  const index = safe.lastIndexOf('.');
  const stem = index > 0 ? safe.slice(0, index) : safe;
  const ext = index > 0 ? safe.slice(index) : '';
  let candidate = safe;
  let n = 1;
  while (used.has(candidate)) candidate = `${stem} (${n++})${ext}`;
  used.add(candidate);
  return candidate;
}
export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = sanitizeFilename(filename);
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}
export function csvCell(value: string | number): string {
  const text = String(value);
  const safe = /^[=+@-]|^\s/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}
