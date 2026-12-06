import path from 'node:path';
import type { Library } from '../shared/types';
import { safeAsset } from './media';
import { pathKey } from '../library/paths';

const VIDEO = new Set(['mp4', 'webm', 'm4v', 'mov', 'ogv']);
const READING = new Set(['html', 'htm', 'pdf', 'md', 'txt', 'docx', 'pptx', 'ipynb']);
const object = (v: any) => v !== null && typeof v === 'object' && !Array.isArray(v);
const text = (v: any, max = 10000) => typeof v === 'string' && v.length <= max && !v.includes('\0');
const id = (v: any) => text(v, 200) && v.length > 0;
const number = (v: any) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const timestamp = (v: any) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0, 19) === v.slice(0, 19);
const nullableTime = (v: any) => v === null || timestamp(v);

export function validLibrary(value: any): value is Library {
  if (!object(value) || !Array.isArray(value.courses) || value.courses.length > 10000 || !Array.isArray(value.activity)) return false;
  const ids = new Set<string>(); const roots = new Set<string>(); const owners = new Map<string, string>();
  let lessons = 0;
  for (const c of value.courses) {
    if (!object(c) || !id(c.id) || ids.has(c.id) || !text(c.root, 32768) || !path.isAbsolute(c.root) || roots.has(pathKey(c.root)) || !text(c.name) || !text(c.collection) || !Array.isArray(c.lessons)) return false;
    ids.add(c.id); roots.add(pathKey(c.root));
    const paths = new Set<string>();
    for (const l of c.lessons) {
      if (++lessons > 100000 || !object(l) || !id(l.id) || ids.has(l.id) || l.courseId !== c.id || !['video', 'reading'].includes(l.kind) || !text(l.relativePath, 32768) || paths.has(pathKey(l.relativePath)) || !text(l.title) || !text(l.groupPath) || !text(l.notes, 100000) || typeof l.completed !== 'boolean' || typeof l.missing !== 'boolean' || !number(l.position) || !number(l.duration) || !nullableTime(l.lastStudied) || (l.completedAt !== undefined && !nullableTime(l.completedAt)) || !Array.isArray(l.intervals) || l.intervals.length > 100000 || !Array.isArray(l.assets) || !l.assets.length || l.assets.length > 100) return false;
      if (!l.intervals.every((i: any) => Array.isArray(i) && i.length === 2 && number(i[0]) && number(i[1]) && i[1] >= i[0])) return false;
      const primaryType = path.extname(l.relativePath).slice(1).toLowerCase();
      if (!(l.kind === 'video' ? VIDEO : READING).has(primaryType)) return false;
      const assets = new Set<string>();
      try {
        safeAsset(c.root, l.relativePath);
        for (const a of l.assets) {
          if (!object(a) || !text(a.path, 32768) || !text(a.label) || !text(a.type, 20) || a.type !== path.extname(a.path).slice(1).toLowerCase() || assets.has(pathKey(a.path))) return false;
          if (pathKey(a.path) !== pathKey(l.relativePath) && !(l.kind === 'video' && ['srt', 'vtt', 'txt'].includes(a.type))) return false;
          safeAsset(c.root, a.path); assets.add(pathKey(a.path));
        }
      } catch { return false; }
      if (pathKey(l.assets[0].path) !== pathKey(l.relativePath)) return false;
      ids.add(l.id); paths.add(pathKey(l.relativePath)); owners.set(l.id, c.id);
    }
  }
  const dates = new Set<string>();
  for (const d of value.activity) {
    if (!object(d) || typeof d.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d.date) || !Number.isFinite(Date.parse(d.date)) || new Date(d.date).toISOString().slice(0, 10) !== d.date || dates.has(d.date) || !number(d.seconds)) return false;
    dates.add(d.date);
  }
  return value.sessions === undefined || (Array.isArray(value.sessions) && value.sessions.length <= 100000 && value.sessions.every((s: any) => object(s) && owners.has(s.lessonId) && owners.get(s.lessonId) === s.courseId && timestamp(s.startedAt) && timestamp(s.endedAt) && Date.parse(s.endedAt) >= Date.parse(s.startedAt) && number(s.seconds)));
}

export function validBackup(value: any): value is { format: string; version: number; library: Library } {
  return object(value) && value.format === 'coursepath-backup' && value.version === 1 && validLibrary(value.library);
}
