import fs from 'node:fs';
import fsp from 'node:fs/promises';
import { Readable } from 'node:stream';
import path from 'node:path';

export function safeAsset(root: string, relative: string): string {
  if (!relative || relative.includes('\0') || path.isAbsolute(relative) || relative.split(/[\\/]/).includes('..') || (process.platform === 'win32' && /[<>:"|?*]|[. ](?:[\\/]|$)/.test(relative))) throw new Error('Invalid course file path.');
  const resolved = path.resolve(root, relative);
  const difference = path.relative(path.resolve(root), resolved);
  if (!difference || difference.startsWith(`..${path.sep}`) || difference === '..' || path.isAbsolute(difference)) throw new Error('Invalid course file path.');
  return resolved;
}
export function srtToVtt(text: string): string {
  return `WEBVTT\n\n${text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2')}`;
}
const MIME: Record<string, string> = { '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.ogv': 'video/ogg', '.vtt': 'text/vtt; charset=utf-8', '.pdf': 'application/pdf' };
export async function serveMedia(filename: string, range: string | null): Promise<Response> {
  if (path.extname(filename).toLowerCase() === '.srt') return new Response(srtToVtt(await fsp.readFile(filename, 'utf8')), { headers: { 'Content-Type': 'text/vtt; charset=utf-8', 'Access-Control-Allow-Origin': 'coursepath://app' } });
  const stat = await fsp.stat(filename);
  if (!stat.isFile()) return new Response('Not found', { status: 404 });
  const headers: Record<string, string> = { 'Content-Type': MIME[path.extname(filename).toLowerCase()] ?? 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': 'coursepath://app', 'Access-Control-Allow-Headers': 'Range' };
  let start = 0; let end = stat.size - 1;
  if (!stat.size) return new Response(null, { headers: { ...headers, 'Content-Length': '0' } });
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match || (!match[1] && !match[2])) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${stat.size}` } });
    if (!match[1]) start = Math.max(0, stat.size - Number(match[2]));
    else { start = Number(match[1]); if (match[2]) end = Math.min(end, Number(match[2])); }
    if (start >= stat.size || start > end || !Number.isSafeInteger(start) || !Number.isSafeInteger(end)) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${stat.size}` } });
    headers['Content-Range'] = `bytes ${start}-${end}/${stat.size}`;
  }
  headers['Content-Length'] = String(end - start + 1);
  const stream = Readable.toWeb(fs.createReadStream(filename, { start, end }));
  return new Response(stream as ReadableStream, { status: range ? 206 : 200, headers });
}
