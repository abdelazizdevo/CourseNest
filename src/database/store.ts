import { DatabaseSync } from 'node:sqlite';
import type { Course, Lesson, Library, ProgressUpdate, StudySession } from '../shared/types';
import { mergeIntervals, watchedSeconds } from '../progress/coverage';
import { localDate } from '../shared/presentation';
import { pathKey } from '../library/paths';
import { validLibrary } from '../main/backup';

export class Store {
  private db: DatabaseSync;
  constructor(filename: string) {
    this.db = new DatabaseSync(filename);
    this.db.exec(`PRAGMA journal_mode=WAL;
      CREATE TABLE IF NOT EXISTS courses (id TEXT PRIMARY KEY, root TEXT UNIQUE NOT NULL, document TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS lessons (id TEXT PRIMARY KEY, course_id TEXT NOT NULL, document TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS activity (date TEXT PRIMARY KEY, seconds REAL NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, document TEXT NOT NULL);
      PRAGMA user_version=1;`);
  }
  library(): Library {
    const rows = this.db.prepare('SELECT document FROM courses ORDER BY rowid').all() as { document: string }[];
    return { courses: rows.map(row => {
      const course = JSON.parse(row.document) as Course;
      course.lessons = (this.db.prepare('SELECT document FROM lessons WHERE course_id=? ORDER BY rowid').all(course.id) as { document: string }[]).map(r => JSON.parse(r.document));
      course.lessons.sort((a, b) => a.relativePath.localeCompare(b.relativePath, undefined, { numeric: true, sensitivity: 'base' }));
      return course;
    }), activity: this.db.prepare('SELECT date, seconds FROM activity ORDER BY date').all() as {date: string; seconds: number}[],
      sessions: (this.db.prepare('SELECT document FROM sessions').all() as {document: string}[]).map(row => JSON.parse(row.document)) };
  }
  lesson(id: string): Lesson {
    const row = this.db.prepare('SELECT document FROM lessons WHERE id=?').get(id) as { document: string } | undefined;
    if (!row) throw new Error('Lesson not found. Refresh the library and try again.');
    return JSON.parse(row.document);
  }
  saveCourses(courses: Course[]) {
    this.db.exec('BEGIN');
    try {
      this.writeCourses(courses);
      this.db.exec('COMMIT');
    } catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
  private writeCourses(courses: Course[]) {
    for (const course of courses) {
      this.db.prepare('INSERT INTO courses(id,root,document) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET root=excluded.root, document=excluded.document').run(course.id, course.root, JSON.stringify({ ...course, lessons: [] }));
      for (const lesson of course.lessons) {
        if (lesson.courseId !== course.id) throw new Error('Lesson does not belong to this course.');
        this.saveLesson(lesson);
      }
    }
  }
  private saveLesson(lesson: Lesson) {
    const result = this.db.prepare('INSERT INTO lessons(id,course_id,document) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET document=excluded.document WHERE lessons.course_id=excluded.course_id').run(lesson.id, lesson.courseId, JSON.stringify(lesson));
    if (!result.changes) throw new Error('Lesson ID already belongs to another course.');
  }
  removeCourse(id: string) {
    if (!this.db.prepare('SELECT id FROM courses WHERE id=?').get(id)) throw new Error('Course not found.');
    this.db.exec('BEGIN');
    try {
      this.db.prepare("DELETE FROM sessions WHERE json_extract(document, '$.courseId')=?").run(id);
      this.db.prepare('DELETE FROM lessons WHERE course_id=?').run(id);
      this.db.prepare('DELETE FROM courses WHERE id=?').run(id);
      // Daily totals remain as a record of time already spent studying.
      this.db.exec('COMMIT');
    } catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
  saveScan(course: Course) {
    // Filesystem scans yield. Use progress from the database at commit time.
    const latest = this.library().courses.find(current => current.id === course.id);
    this.saveCourses([{ ...course, lessons: course.lessons.map(lesson => {
      const current = latest?.lessons.find(l => l.id === lesson.id);
      return current ? { ...lesson, position: current.position, duration: current.duration, intervals: current.intervals,
        completed: current.completed, completedAt: current.completedAt, notes: current.notes, lastStudied: current.lastStudied } : lesson;
    }) }]);
  }
  reconnectLesson(id: string, relativePath: string) {
    const lesson = this.lesson(id);
    if (this.library().courses.find(c => c.id === lesson.courseId)?.lessons.some(l => l.id !== id && pathKey(l.relativePath) === pathKey(relativePath))) throw new Error('This file already belongs to another lesson.');
    const extension = relativePath.split('.').at(-1)!.toLowerCase();
    lesson.relativePath = relativePath; lesson.missing = false;
    lesson.assets = [{ path: relativePath, label: relativePath.split(/[\\/]/).at(-1)!, type: extension }];
    this.saveLesson(lesson);
  }
  update(update: ProgressUpdate): Lesson {
    const lesson = this.lesson(update.lessonId);
    const wasComplete = lesson.completed;
    if (typeof update.position === 'number' && Number.isFinite(update.position)) lesson.position = Math.max(0, update.position);
    if (typeof update.duration === 'number' && Number.isFinite(update.duration)) lesson.duration = Math.max(0, update.duration);
    if (lesson.duration) lesson.position = Math.min(lesson.position, lesson.duration);
    if (update.interval && update.interval[1] - update.interval[0] <= 30) {
      lesson.intervals = mergeIntervals([...lesson.intervals, update.interval], lesson.duration);
      if (lesson.duration > 0 && watchedSeconds(lesson.intervals) / lesson.duration >= 0.9) lesson.completed = true;
    }
    if (typeof update.completed === 'boolean') lesson.completed = update.completed;
    if (lesson.completed !== wasComplete) lesson.completedAt = lesson.completed ? new Date().toISOString() : null;
    if (typeof update.notes === 'string') lesson.notes = update.notes.slice(0, 100000);
    if (update.position !== undefined || update.completed !== undefined) lesson.lastStudied = new Date().toISOString();
    this.db.exec('BEGIN');
    try {
      this.saveLesson(lesson);
      if (update.studySeconds && Number.isFinite(update.studySeconds)) {
        const now = new Date();
        const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
        this.db.prepare('INSERT INTO activity(date,seconds) VALUES(?,?) ON CONFLICT(date) DO UPDATE SET seconds=seconds+excluded.seconds').run(date, Math.max(0, Math.min(30, update.studySeconds)));
        const key = `${date}:${lesson.id}`;
        const old = this.db.prepare('SELECT document FROM sessions WHERE id=?').get(key) as { document: string } | undefined;
        const session: StudySession = old ? JSON.parse(old.document) : { lessonId: lesson.id, courseId: lesson.courseId, startedAt: now.toISOString(), endedAt: now.toISOString(), seconds: 0 };
        session.endedAt = now.toISOString(); session.seconds += Math.max(0, Math.min(30, update.studySeconds));
        this.db.prepare('INSERT INTO sessions(id,document) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET document=excluded.document').run(key, JSON.stringify(session));
      }
      this.db.exec('COMMIT');
    } catch (error) { this.db.exec('ROLLBACK'); throw error; }
    return lesson;
  }
  restore(data: Library) {
    if (!validLibrary(data)) throw new Error('This is not a valid CourseNest version 1 backup.');
    // Plan the entire merge before writing. Existing file locations and scanned
    // metadata stay current; only their progress and notes come from the backup.
    const existing = this.library();
    const courseIds = new Map<string, string>(); const lessonIds = new Map<string, string>();
    const existingLessons = new Map(existing.courses.flatMap(c => c.lessons.map(l => [l.id, l] as const)));
    const existingCourseIds = new Set(existing.courses.map(c => c.id));
    const targets = new Set<string>();
    const courses: Course[] = [];
    for (const course of data.courses) {
      const byId = existing.courses.find(c => c.id === course.id);
      const byRoot = existing.courses.find(c => pathKey(c.root) === pathKey(course.root));
      if ((byId && byRoot && byId.id !== byRoot.id) || existingLessons.has(course.id)) throw new Error('Backup contains conflicting course IDs or folders.');
      const current = byId ?? byRoot;
      const target = current?.id ?? course.id;
      if (targets.has(target)) throw new Error('Multiple backup courses match the same local course.');
      targets.add(target); courseIds.set(course.id, target);
      const matched = new Set<string>();
      const restored = course.lessons.map(lesson => {
        const owned = existingLessons.get(lesson.id);
        if (existingCourseIds.has(lesson.id) || (owned && owned.courseId !== target)) throw new Error('Backup lesson ID already belongs to another course.');
        const byPath = current?.lessons.find(l => pathKey(l.relativePath) === pathKey(lesson.relativePath));
        if (owned && byPath && owned.id !== byPath.id) throw new Error('Backup contains conflicting lesson IDs or paths.');
        const local = owned ?? byPath;
        const id = local?.id ?? lesson.id;
        if (matched.has(id)) throw new Error('Multiple backup lessons match the same local lesson.');
        matched.add(id); lessonIds.set(lesson.id, id);
        return local ? { ...local, position: lesson.position, duration: lesson.duration, intervals: lesson.intervals,
          completed: lesson.completed, completedAt: lesson.completedAt ?? null, notes: lesson.notes, lastStudied: lesson.lastStudied }
          : { ...lesson, courseId: target };
      });
      courses.push({ ...(current ?? course), lessons: restored });
    }
    this.db.exec('BEGIN');
    try {
      this.writeCourses(courses);
      for (const day of data.activity) this.db.prepare('INSERT INTO activity(date,seconds) VALUES(?,?) ON CONFLICT(date) DO UPDATE SET seconds=MAX(seconds,excluded.seconds)').run(day.date, day.seconds);
      for (const original of data.sessions ?? []) {
        const session = { ...original, lessonId: lessonIds.get(original.lessonId) ?? original.lessonId, courseId: courseIds.get(original.courseId) ?? original.courseId };
        const key = `${localDate(new Date(session.startedAt))}:${session.lessonId}`;
        const previous = this.db.prepare('SELECT document FROM sessions WHERE id=?').get(key) as {document: string} | undefined;
        if (!previous || JSON.parse(previous.document).seconds < session.seconds) this.db.prepare('INSERT INTO sessions(id,document) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET document=excluded.document').run(key, JSON.stringify(session));
      }
      this.db.exec('COMMIT');
    } catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
  close() { this.db.close(); }
}
