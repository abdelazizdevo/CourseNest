import { contextBridge, ipcRenderer } from 'electron';
import type { CourseAPI } from '../shared/types';
const pending = new Set<Promise<unknown>>();
function invoke(channel: string, ...args: unknown[]) {
  const promise = ipcRenderer.invoke(channel, ...args);
  pending.add(promise);
  promise.then(() => pending.delete(promise), () => pending.delete(promise));
  return promise;
}
const api: CourseAPI = {
  library: () => invoke('library'),
  preview: (mode, suggested) => invoke('preview', mode, suggested),
  importCourses: token => invoke('import', token),
  removeCourse: id => invoke('remove-course', id),
  updateProgress: update => invoke('progress', update),
  rescan: id => invoke('rescan', id),
  relocate: id => invoke('relocate', id),
  text: (id, asset) => invoke('text', id, asset),
  openAsset: (id, asset) => invoke('open-asset', id, asset),
  revealAsset: (id, asset) => invoke('reveal-asset', id, asset),
  locateLesson: id => invoke('locate-lesson', id),
  openDataFolder: () => invoke('open-data-folder'),
  exportBackup: () => invoke('export'),
  restoreBackup: () => invoke('restore'),
  settings: () => invoke('settings'),
  setPreferences: preferences => invoke('set-preferences', preferences)
};
contextBridge.exposeInMainWorld('coursepath', api);
ipcRenderer.on('flush-before-close', async () => {
  window.dispatchEvent(new Event('coursepath-flush'));
  await Promise.allSettled([...pending]);
  ipcRenderer.send('flush-done');
});
