import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { pathKey } from './paths';
import type { Course, Lesson, Asset } from '../shared/types';

const VIDEO = new Set(['.mp4', '.webm', '.m4v', '.mov', '.ogv']);
const READING = new Set(['.html', '.htm', '.pdf', '.md', '.txt', '.docx', '.pptx', '.ipynb']);
const SKIP = new Set(['node_modules', 'dist', 'release', 'course-tracker', '__macosx', '$recycle.bin']);
const order = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
export function title(name: string): string {
  return name.replace(/\.(mp4|webm|m4v|mov|ogv|html?|pdf|md|txt|docx|pptx|ipynb)$/i, '').replace(/_instructions$/i, '')
    .replace(/^\d+(?:[_-]\d+)*[_\s-]+/, '').replace(/[-_]+/g, ' ')
    .replace(/^./, c => c.toUpperCase()).replace(/\b(html|css|sql|api|ai|ci|cd)\b/gi, s => s.toUpperCase());
}
function stem(name: string) { return name.slice(0, -path.extname(name).length).toLowerCase(); }
async function walk(root: string, dir = '', depth = 0): Promise<string[]> {
  if (depth > 24) return [];
  const entries = await fs.readdir(path.join(root, dir), { withFileTypes: true });
  entries.sort((a, b) => order.compare(a.name, b.name));
  const result: string[] = [];
  for (const entry of entries) {
    if (entry.name.startsWith('.') || SKIP.has(entry.name.toLowerCase()) || entry.isSymbolicLink()) continue;
    const relative = path.join(dir, entry.name);
    if (entry.isDirectory()) result.push(...await walk(root, relative, depth + 1));
    else if (entry.isFile()) result.push(relative);
  }
  return result;
}
export async function scanCourse(root: string, collection = '', existing?: Course): Promise<Course> {
  const course: Course = { id: existing?.id ?? randomUUID(), root: path.resolve(root), name: existing?.name ?? title(path.basename(root)), collection, lessons: [] };
  const files = await walk(root);
  const byDir = new Map<string, string[]>();
  for (const file of files) { const dir = path.dirname(file); byDir.set(dir, [...(byDir.get(dir) ?? []), file]); }
  const previous = new Map(existing?.lessons.map(l => [pathKey(l.relativePath), l]));
  for (const [dir, siblings] of byDir) {
    const consumed = new Set<string>();
    for (const video of siblings.filter(f => VIDEO.has(path.extname(f).toLowerCase()))) {
      const base = stem(path.basename(video));
      const companions = siblings.filter(f => {
        if (f === video) return false;
        const ext = path.extname(f).toLowerCase();
        const candidate = stem(path.basename(f));
        return ['.srt', '.vtt', '.txt'].includes(ext) && (candidate === base || candidate.replace(/\.[a-z]{2,3}(?:[-_][a-z]{2,4})?$/i, '') === base);
      });
      companions.forEach(f => consumed.add(f));
      const assets: Asset[] = [video, ...companions].map(f => ({ path: f, label: path.basename(f), type: path.extname(f).slice(1).toLowerCase() }));
      course.lessons.push(makeLesson(video, 'video', assets));
    }
    for (const file of siblings) {
      if (consumed.has(file) || !READING.has(path.extname(file).toLowerCase())) continue;
      course.lessons.push(makeLesson(file, 'reading', [{ path: file, label: path.basename(file), type: path.extname(file).slice(1).toLowerCase() }]));
    }
    function makeLesson(file: string, kind: Lesson['kind'], assets: Asset[]): Lesson {
      const old = previous.get(pathKey(file));
      return { id: old?.id ?? randomUUID(), courseId: course.id, relativePath: file,
        title: title(path.basename(file)), groupPath: dir === '.' ? 'Lessons' : dir.split(path.sep).map(title).join(' / '), kind, assets, missing: false,
        position: old?.position ?? 0, duration: old?.duration ?? 0, intervals: old?.intervals ?? [], completed: old?.completed ?? false, completedAt: old?.completedAt ?? null, notes: old?.notes ?? '', lastStudied: old?.lastStudied ?? null };
    }
  }
  const present = new Set(course.lessons.map(l => pathKey(l.relativePath)));
  // Retain unavailable lessons and their progress, rather than silently deleting history.
  for (const old of existing?.lessons ?? []) if (!present.has(pathKey(old.relativePath))) course.lessons.push({ ...old, missing: true });
  course.lessons.sort((a, b) => order.compare(a.relativePath, b.relativePath));
  return course;
}
export async function scanCollection(root: string): Promise<Course[]> {
  const entries = await fs.readdir(root, { withFileTypes: true });
  entries.sort((a, b) => order.compare(a.name, b.name));
  const courses: Course[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.isSymbolicLink() || entry.name.startsWith('.') || SKIP.has(entry.name.toLowerCase())) continue;
    const course = await scanCourse(path.join(root, entry.name), path.basename(root));
    if (course.lessons.length) courses.push(course);
  }
  return courses;
}
