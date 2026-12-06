import path from 'node:path';

export const APP_NAME = 'CourseNest';
// Keep the established profile and Windows identity so a rename never loses data.
export const APP_ID = 'local.coursepath.desktop';
export function profileDirectory(appData: string, override?: string) {
  return override ? path.resolve(override) : path.join(appData, 'Coursepath');
}
