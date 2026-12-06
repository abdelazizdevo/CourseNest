import { app, BrowserWindow, dialog, ipcMain, protocol, shell, net, Menu, nativeTheme } from 'electron';
import path from 'node:path';
import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import { Store } from '../database/store';
import { scanCourse, scanCollection } from '../library/scanner';
import { safeAsset, serveMedia } from './media';
import type { Course, ProgressUpdate, Preferences, AppSettings } from '../shared/types';
import { APP_NAME, APP_ID, profileDirectory } from './branding';
import { validBackup } from './backup';
import { resolveAsset, openExternalAsset } from './assets';
import { pathKey } from '../library/paths';

app.setName(APP_NAME);
if (process.platform === 'win32') app.setAppUserModelId(APP_ID);
const dataArg = process.argv.find(a => a.startsWith('--data-dir='));
const smokeTest = process.argv.includes('--smoke-test');
app.setPath('userData', profileDirectory(app.getPath('appData'), dataArg?.slice('--data-dir='.length)));
protocol.registerSchemesAsPrivileged([
  { scheme: 'coursepath', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
  { scheme: 'course-media', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }
]);
let store: Store;
let window: BrowserWindow;
let suggestedCollection: string | null = null;
const previews = new Map<string, Course[]>();
let preferences: Preferences = { theme: 'light', playbackSpeed: 1, autoSubtitles: true };
let lastExportedAt: string | null = null;
const preferencesPath = () => path.join(app.getPath('userData'), 'preferences.json');
function validPreferences(value: any): value is Preferences {
  return value && ['light', 'dark', 'system'].includes(value.theme) && [0.75, 1, 1.25, 1.5, 1.75, 2].includes(value.playbackSpeed) && typeof value.autoSubtitles === 'boolean';
}
async function settings(): Promise<AppSettings> {
  const files = await Promise.all(['coursepath.sqlite', 'coursepath.sqlite-wal'].map(file => fs.stat(path.join(app.getPath('userData'), file)).then(s => s.size).catch(() => 0)));
  return { dataPath: app.getPath('userData'), suggestedCollection, databaseBytes: files.reduce((a, b) => a + b, 0), lastExportedAt, preferences };
}
async function persistPreferences() { await fs.writeFile(preferencesPath(), JSON.stringify({ preferences, lastExportedAt }, null, 2)); }
function applyChrome() {
  nativeTheme.themeSource = preferences.theme;
  if (process.platform === 'win32' && window && !window.isDestroyed()) window.setTitleBarOverlay({ color: nativeTheme.shouldUseDarkColors ? '#171C26' : '#F3F5F8', symbolColor: nativeTheme.shouldUseDarkColors ? '#E6EAF2' : '#101828', height: 38 });
}
function getCourse(id: string) {
  const course = store.library().courses.find(c => c.id === id);
  if (!course) throw new Error('Course not found.');
  return course;
}
async function assetPath(lessonId: string, relative: string) {
  const lesson = store.lesson(lessonId);
  if (!lesson.assets.some(a => a.path === relative)) throw new Error('This file is not part of the lesson.');
  const root = getCourse(lesson.courseId).root;
  return resolveAsset(root, relative);
}
function register(name: string, handler: (...args: any[]) => unknown) {
  ipcMain.handle(name, (event, ...args) => {
    if (event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame || !event.senderFrame.url.startsWith('coursepath://app/')) throw new Error('Untrusted request.');
    return handler(...args);
  });
}
async function findSuggested(): Promise<string | null> {
  try {
    const saved = JSON.parse((await fs.readFile(path.join(app.getAppPath(), 'default-collection.json'), 'utf8')).replace(/^\uFEFF/, ''));
    if (typeof saved.root === 'string' && (await fs.stat(saved.root)).isDirectory()) return saved.root;
  } catch { /* A development checkout discovers its neighboring courses instead. */ }
  let dir = app.getAppPath();
  for (let i = 0; i < 7; i++) {
    try { const entries = await fs.readdir(dir); if (entries.filter(e => /^\d{2}[-_]/.test(e)).length >= 2) return dir; } catch { /* Try a parent folder. */ }
    const next = path.dirname(dir); if (next === dir) break; dir = next;
  }
  return null;
}
async function setup() {
  if (process.argv.includes('--smoke-test') && !dataArg) throw new Error('Smoke tests require a separate --data-dir profile.');
  await fs.mkdir(app.getPath('userData'), { recursive: true });
  try { const saved = JSON.parse(await fs.readFile(preferencesPath(), 'utf8')); if (validPreferences(saved.preferences)) preferences = saved.preferences; if (typeof saved.lastExportedAt === 'string') lastExportedAt = saved.lastExportedAt; } catch { /* First launch uses defaults. */ }
  store = new Store(path.join(app.getPath('userData'), 'coursepath.sqlite'));
  suggestedCollection = await findSuggested();
  protocol.handle('coursepath', request => {
    const url = new URL(request.url);
    if (url.hostname !== 'app') return new Response('Not found', { status: 404 });
    try {
      const file = safeAsset(path.join(__dirname, '../renderer'), decodeURIComponent(url.pathname).slice(1) || 'index.html');
      return net.fetch(pathToFileURL(file).toString());
    } catch { return new Response('Not found', { status: 404 }); }
  });
  protocol.handle('course-media', async request => {
    const cors = { 'Access-Control-Allow-Origin': 'coursepath://app', 'Access-Control-Allow-Headers': 'Range', 'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS' };
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    try {
      const url = new URL(request.url);
      if (url.hostname !== 'media') return new Response('Not found', { status: 404, headers: cors });
      const [id, indexString] = url.pathname.slice(1).split('/');
      const lesson = store.lesson(id);
      const index = Number(indexString);
      const asset = Number.isInteger(index) ? lesson.assets[index] : undefined;
      if (!asset || !['mp4', 'webm', 'm4v', 'mov', 'ogv', 'srt', 'vtt', 'pdf'].includes(asset.type)) return new Response('Not found', { status: 404, headers: cors });
      return await serveMedia(await assetPath(id, asset.path), request.headers.get('range'));
    } catch { return new Response('File unavailable. Locate the course folder or rescan.', { status: 404, headers: cors }); }
  });
  window = new BrowserWindow({
    width: 1460, height: 940, minWidth: 1000, minHeight: 700, backgroundColor: '#f6f7fb',
    title: APP_NAME, show: false, icon: path.join(app.getAppPath(), 'resources/icon.png'),
    titleBarStyle: 'hidden', titleBarOverlay: { color: '#F3F5F8', symbolColor: '#101828', height: 38 },
    webPreferences: { preload: path.join(__dirname, '../preload/index.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true, backgroundThrottling: !smokeTest }
  });
  Menu.setApplicationMenu(null);
  if (smokeTest) window.webContents.on('console-message', (...args: any[]) => { for (const item of args) if (typeof item === 'string' || item?.message) console.log('RENDERER:', typeof item === 'string' ? item : item.message); });
  applyChrome();
  nativeTheme.on('updated', () => { if (preferences.theme === 'system' && !window.isDestroyed()) window.setTitleBarOverlay({ color: nativeTheme.shouldUseDarkColors ? '#171C26' : '#F3F5F8', symbolColor: nativeTheme.shouldUseDarkColors ? '#E6EAF2' : '#101828', height: 38 }); });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event, url) => { if (!url.startsWith('coursepath://app/')) event.preventDefault(); });
  window.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  window.webContents.session.setPermissionCheckHandler(() => false);
  window.webContents.session.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (_details, callback) => callback({ cancel: true }));
  let allowClose = false;
  let closing = false;
  let closeTimer: NodeJS.Timeout | undefined;
  window.on('close', event => {
    if (allowClose || window.webContents.isCrashed()) return;
    event.preventDefault();
    if (closing) return;
    closing = true;
    window.webContents.send('flush-before-close');
    closeTimer = setTimeout(() => { allowClose = true; window.close(); }, 5000);
  });
  ipcMain.on('flush-done', event => {
    if (event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame || !closing) return;
    if (closeTimer) clearTimeout(closeTimer);
    allowClose = true;
    window.close();
  });
  register('library', () => store.library());
  register('remove-course', async (id: string) => {
    getCourse(id);
    const backups = path.join(app.getPath('userData'), 'backups');
    await fs.mkdir(backups, { recursive: true });
    await fs.writeFile(path.join(backups, `before-removal-${Date.now()}-${randomUUID()}.json`), JSON.stringify({ format: 'coursepath-backup', version: 1, exportedAt: new Date().toISOString(), library: store.library() }, null, 2));
    store.removeCourse(id);
    return store.library();
  });
  register('settings', settings);
  register('set-preferences', async (value: Preferences) => { if (!validPreferences(value)) throw new Error('Invalid study preferences.'); preferences = value; await persistPreferences(); applyChrome(); return settings(); });
  register('open-data-folder', async () => { const error = await shell.openPath(app.getPath('userData')); if (error) throw new Error(error); });
  register('preview', async (mode: 'course' | 'collection', useSuggested: boolean) => {
    if (!['course', 'collection'].includes(mode)) throw new Error('Choose a course or collection.');
    let root = useSuggested ? suggestedCollection : null;
    if (!root) { const selection = await dialog.showOpenDialog(window, { title: mode === 'collection' ? 'Choose a folder containing courses' : 'Choose a course folder', properties: ['openDirectory'] }); if (selection.canceled) return null; root = selection.filePaths[0]; }
    const courses = mode === 'collection' ? await scanCollection(root) : [await scanCourse(root)];
    const supported = courses.filter(c => c.lessons.length);
    if (!supported.length) throw new Error('No supported videos or readings found. Choose a course folder containing MP4, HTML, PDF, Markdown, or text files.');
    const token = randomUUID(); previews.clear(); previews.set(token, supported);
    return { token, collection: mode === 'collection' ? path.basename(root) : '', courses: supported.map(c => ({ name: c.name, lessons: c.lessons.length, videos: c.lessons.filter(l => l.kind === 'video').length })) };
  });
  register('import', async (token: string) => {
    const courses = previews.get(token); if (!courses) throw new Error('Import preview expired. Select the folder again.');
    const existing = store.library();
    const resolved: Course[] = [];
    for (const course of courses) {
      const previous = existing.courses.find(c => pathKey(c.root) === pathKey(course.root));
      resolved.push(previous ? await scanCourse(course.root, course.collection, previous) : course);
    }
    for (const course of resolved) store.saveScan(course); previews.delete(token); return store.library();
  });
  register('progress', (update: ProgressUpdate) => store.update(update));
  register('rescan', async (id: string) => { const course = getCourse(id); store.saveScan(await scanCourse(course.root, course.collection, course)); return store.library(); });
  register('relocate', async (id: string) => {
    const course = getCourse(id);
    const selection = await dialog.showOpenDialog(window, { title: `Locate ${course.name}`, properties: ['openDirectory'] });
    if (selection.canceled) return null;
    const scanned = await scanCourse(selection.filePaths[0], course.collection, course);
    const matches = scanned.lessons.filter(l => !l.missing && course.lessons.some(old => pathKey(old.relativePath) === pathKey(l.relativePath))).length;
    if (course.lessons.length && !matches) throw new Error('This folder does not match the original lessons. Choose the course folder with the same internal layout.');
    store.saveScan(scanned); return store.library();
  });
  register('locate-lesson', async (id: string) => {
    const lesson = store.lesson(id); const course = getCourse(lesson.courseId);
    const selected = await dialog.showOpenDialog(window, { title: `Locate ${lesson.title} inside the course folder`, defaultPath: course.root, properties: ['openFile'], filters: [{ name: 'Lesson file', extensions: [path.extname(lesson.relativePath).slice(1)] }] });
    if (selected.canceled) return null;
    const relative = path.relative(await fs.realpath(course.root), await fs.realpath(selected.filePaths[0]));
    safeAsset(await fs.realpath(course.root), relative);
    if (path.extname(relative).toLowerCase() !== path.extname(lesson.relativePath).toLowerCase()) throw new Error('Select the same file type as the original lesson.');
    store.reconnectLesson(id, relative); return store.library();
  });
  register('reveal-asset', async (id: string, asset: string) => { shell.showItemInFolder(await assetPath(id, asset)); });
  register('text', async (id: string, asset: string) => {
    if (!['.html', '.htm', '.md', '.txt', '.srt', '.vtt', '.ipynb'].includes(path.extname(asset).toLowerCase())) throw new Error('Open this document with its default application.');
    const filename = await assetPath(id, asset);
    if ((await fs.stat(filename)).size > 10 * 1024 * 1024) throw new Error('This document is too large for the reader. Open it with its default application.');
    return fs.readFile(filename, 'utf8');
  });
  register('open-asset', async (id: string, asset: string) => {
    await openExternalAsset(asset, () => assetPath(id, asset), filename => shell.openPath(filename));
  });
  register('export', async () => {
    const selection = await dialog.showSaveDialog(window, { title: 'Export progress backup', defaultPath: `coursenest-backup-${new Date().toISOString().slice(0, 10)}.json`, filters: [{ name: 'CourseNest backup', extensions: ['json'] }] });
    if (selection.canceled || !selection.filePath) return null;
    await fs.writeFile(selection.filePath, JSON.stringify({ format: 'coursepath-backup', version: 1, exportedAt: new Date().toISOString(), library: store.library() }, null, 2), 'utf8');
    lastExportedAt = new Date().toISOString(); await persistPreferences();
    return selection.filePath;
  });
  register('restore', async () => {
    const selected = await dialog.showOpenDialog(window, { title: 'Restore a CourseNest backup', properties: ['openFile'], filters: [{ name: 'CourseNest backup', extensions: ['json'] }] });
    if (selected.canceled) return null;
    if ((await fs.stat(selected.filePaths[0])).size > 50 * 1024 * 1024) throw new Error('Backup is too large.');
    const data: unknown = JSON.parse(await fs.readFile(selected.filePaths[0], 'utf8'));
    if (!validBackup(data)) throw new Error('This is not a valid CourseNest version 1 backup.');
    const confirmed = await dialog.showMessageBox(window, { type: 'question', title: 'Restore progress?', message: 'Merge this backup into your library?', detail: 'Progress and notes for matching courses will be replaced by the backup. Other courses and all downloaded files are kept.', buttons: ['Cancel', 'Restore backup'], defaultId: 0, cancelId: 0 });
    if (confirmed.response !== 1) return null;
    const backups = path.join(app.getPath('userData'), 'backups'); await fs.mkdir(backups, { recursive: true });
    await fs.writeFile(path.join(backups, `before-restore-${Date.now()}.json`), JSON.stringify({ format: 'coursepath-backup', version: 1, exportedAt: new Date().toISOString(), library: store.library() }, null, 2));
    store.restore(data.library); return store.library();
  });
  window.once('ready-to-show', () => { if (!smokeTest || process.argv.includes('--show-smoke-test')) window.show(); });
  await window.loadURL('coursepath://app/index.html');
  if (process.argv.includes('--smoke-test')) {
    const collectionArg = process.argv.find(argument => argument.startsWith('--smoke-collection='));
    const collection = collectionArg ? path.resolve(collectionArg.slice('--smoke-collection='.length)) : suggestedCollection;
    if (!collection) throw new Error('Specify --smoke-collection for testing a standalone packaged app.');
    await import('./smoke').then(m => m.runSmoke(window, store, collection));
    app.quit();
  }
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (window) { if (window.isMinimized()) window.restore(); window.focus(); } });
  app.whenReady().then(setup).catch(error => { console.error(error?.stack || error?.message || error); if (!process.argv.includes('--smoke-test')) dialog.showErrorBox('CourseNest could not start', String(error)); app.exit(1); });
  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => store?.close());
}
