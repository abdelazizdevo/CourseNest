import path from 'node:path';
import fs from 'node:fs/promises';
import { safeAsset } from './media';

const EXTERNAL = new Set(['.html', '.htm', '.pdf', '.docx', '.pptx', '.txt', '.md', '.mp4', '.webm', '.m4v', '.mov', '.ogv', '.ipynb', '.srt', '.vtt']);

export async function resolveAsset(root: string, relative: string): Promise<string> {
  const candidate = safeAsset(root, relative);
  const realRoot = await fs.realpath(root);
  const realFile = await fs.realpath(candidate);
  safeAsset(realRoot, path.relative(realRoot, realFile));
  // A supported document link must not resolve to an executable or another type.
  if (path.extname(realFile).toLowerCase() !== path.extname(relative).toLowerCase() || !(await fs.stat(realFile)).isFile()) throw new Error('The course file has changed type. Rescan or locate the original document.');
  return realFile;
}

export async function openExternalAsset(relative: string, resolve: () => Promise<string>, open: (filename: string) => Promise<string>): Promise<void> {
  if (!EXTERNAL.has(path.extname(relative).toLowerCase())) throw new Error('This file type cannot be opened externally.');
  const filename = await resolve();
  if (!EXTERNAL.has(path.extname(filename).toLowerCase()) || path.extname(filename).toLowerCase() !== path.extname(relative).toLowerCase()) throw new Error('This file type cannot be opened externally.');
  const error = await open(filename);
  if (error) throw new Error(error);
}
