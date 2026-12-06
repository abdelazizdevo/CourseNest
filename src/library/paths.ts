import path from 'node:path';

// Windows treats case-only changes as the same file.
export function pathKey(value: string): string {
  const normalized = path.normalize(value);
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized;
}
