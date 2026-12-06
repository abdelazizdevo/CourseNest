import type { Course, Lesson } from './types';

export function isComplete(course: Course) { return course.lessons.length > 0 && course.lessons.every(lesson => lesson.completed); }
export function coursePercent(course: Course) {
  if (!course.lessons.length) return 0;
  return isComplete(course) ? 100 : Math.min(99, Math.round(course.lessons.filter(l => l.completed).length / course.lessons.length * 100));
}
export function nextLesson(course: Course): Lesson | undefined {
  const unfinished = course.lessons.filter(l => !l.completed && !l.missing);
  return [...unfinished].filter(l => l.lastStudied).sort((a, b) => b.lastStudied!.localeCompare(a.lastStudied!))[0] ?? unfinished[0] ?? course.lessons.find(l => !l.missing) ?? course.lessons[0];
}
export function localDate(date: Date) { return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; }
export function studyTime(seconds: number) {
  if (seconds > 0 && seconds < 60) return `${Math.floor(seconds)}s`;
  const minutes = Math.floor(Math.max(0, seconds) / 60);
  return minutes >= 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${minutes}m`;
}
