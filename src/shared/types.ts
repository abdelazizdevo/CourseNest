export type Interval = [number, number];
export interface Asset { path: string; label: string; type: string }
export interface Lesson {
  id: string; courseId: string; relativePath: string; title: string; groupPath: string;
  kind: 'video' | 'reading'; assets: Asset[]; missing: boolean;
  position: number; duration: number; intervals: Interval[]; completed: boolean;
  notes: string; lastStudied: string | null;
  completedAt?: string | null;
}
export interface Course {
  id: string; root: string; name: string; collection: string; lessons: Lesson[];
}
export interface StudySession { lessonId: string; courseId: string; startedAt: string; endedAt: string; seconds: number }
export interface Library { courses: Course[]; activity: { date: string; seconds: number }[]; sessions?: StudySession[] }
export interface Preferences { theme: 'light' | 'dark' | 'system'; playbackSpeed: number; autoSubtitles: boolean }
export interface AppSettings { dataPath: string; suggestedCollection: string | null; databaseBytes: number; lastExportedAt: string | null; preferences: Preferences }
export interface ImportPreview { token: string; collection: string; courses: { name: string; lessons: number; videos: number }[] }
export interface ProgressUpdate {
  lessonId: string; position?: number; duration?: number;
  interval?: Interval; studySeconds?: number; completed?: boolean; notes?: string;
}
export interface CourseAPI {
  library(): Promise<Library>;
  preview(mode: 'course' | 'collection', useSuggested?: boolean): Promise<ImportPreview | null>;
  importCourses(token: string): Promise<Library>;
  removeCourse(courseId: string): Promise<Library>;
  updateProgress(update: ProgressUpdate): Promise<Lesson>;
  rescan(courseId: string): Promise<Library>;
  relocate(courseId: string): Promise<Library | null>;
  text(lessonId: string, assetPath: string): Promise<string>;
  openAsset(lessonId: string, assetPath: string): Promise<void>;
  revealAsset(lessonId: string, assetPath: string): Promise<void>;
  locateLesson(lessonId: string): Promise<Library | null>;
  openDataFolder(): Promise<void>;
  exportBackup(): Promise<string | null>;
  restoreBackup(): Promise<Library | null>;
  settings(): Promise<AppSettings>;
  setPreferences(preferences: Preferences): Promise<AppSettings>;
}
