import type { BrowserWindow } from 'electron';
import type { Store } from '../database/store';
import fs from 'node:fs/promises';
import path from 'node:path';

// Exercises the real renderer and preload in the disposable smoke profile.
export async function runUIRegression(window: BrowserWindow, store: Store, output: string) {
  const results: Record<string, boolean> = {};
  async function check(code: string) {
    try { return await window.webContents.executeJavaScript(`(async () => {
      const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
      const require = (condition, message) => { if (!condition) throw new Error(message); };
      const waitFor = async (test, message) => { for (let i=0;i<200;i++) { const value=test(); if(value) return value; await delay(25); } throw new Error(message); };
      const clickText = (selector, text) => { const button = [...document.querySelectorAll(selector)].find(el => el.textContent.trim() === text); require(button, 'Missing button: ' + text); button.click(); };
      const change = (el, value) => { Object.getOwnPropertyDescriptor(el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value').set.call(el, value); el.dispatchEvent(new Event('input', {bubbles:true})); };
      ${code}
    })().catch(error => { throw new Error(error?.message || String(error)); })`); }
    catch (error) { console.error('UI check failed:', code.slice(0, 160)); throw error; }
  }
  async function capture(name: string) {
    if (!process.argv.includes('--show-smoke-test')) return;
    await new Promise(resolve => setTimeout(resolve, 150));
    const image = await window.webContents.capturePage(undefined, { stayHidden: true, stayAwake: true });
    await fs.writeFile(path.join(output, `porcelain-${name}.png`), image.toPNG());
  }
  await check(`
    require(document.title === 'CourseNest', 'The window still uses the old app name');
    require(document.querySelector('.titlebar').textContent.includes('CourseNest'), 'CourseNest titlebar missing');
    const image=document.querySelector('.titlebar img');
    await waitFor(() => image?.complete && image.naturalWidth > 0, 'CourseNest app icon did not load');
  `);
  results.courseNestBranding = true;
  await check(`
    const frame = document.querySelector('.reading-frame'); require(frame, 'Reading is missing');
    const before = frame.srcdoc; document.querySelector('[aria-label="Increase reading text size"]').click();
    await waitFor(() => document.querySelector('.reading-frame').srcdoc !== before, 'Reading text size did not change');
    require(!document.querySelector('.reading-frame').sandbox.contains('allow-scripts'), 'HTML reader allowed scripts');
    await waitFor(() => document.querySelector('.reading-frame').contentDocument?.body?.innerText.length > 100, 'Reading text did not render');
    const doc=document.querySelector('.reading-frame').contentDocument;
    require(!doc.querySelector('script,iframe,object,embed,form'), 'Reading contains an unsafe embedded element');
    const probe=doc.createElement('script'); probe.textContent='parent.__readingScriptExecuted = true'; doc.body.append(probe);
    await delay(50); require(!window.__readingScriptExecuted, 'Reading sandbox executed a script'); probe.remove();
    require(doc.querySelector('meta[http-equiv="Content-Security-Policy"]').content.includes("default-src 'none'"), 'Reading lost its network restrictions');
  `);
  results.readingTypographyAndSandbox = true;
  await capture('reading');
  await check(`
    const library = await window.coursepath.library(); const videoLesson = library.courses[0].lessons.find(l => l.kind === 'video');
    document.querySelector('[data-lesson-id="' + videoLesson.id + '"]').click();
    const video = await waitFor(() => { const el=document.querySelector('.lesson-content video'); return el && el.readyState >= 1 ? el : null; }, 'Video did not replace reading');
    await waitFor(() => Array.from(video.textTracks).some(track => track.cues?.length && Array.from(track.cues).every(cue => cue.line === -4)), 'Subtitles were not positioned above playback controls');
    video.currentTime = 10; await waitFor(() => !video.seeking && Math.abs(video.currentTime - 10) < 1, 'Video seek failed');
    const wasMuted=video.muted;
    const muteButton=await waitFor(() => document.querySelector('[aria-label="Mute video"],[aria-label="Unmute video"]'), 'Volume control missing');
    muteButton.click(); await waitFor(() => video.muted !== wasMuted, 'Mute control did not work');
    document.querySelector('[aria-label="Mute video"],[aria-label="Unmute video"]').click();
    await waitFor(() => video.muted === wasMuted, 'Unmute control did not work');
    change(document.querySelector('textarea[aria-label="Lesson notes"]'), 'Review this concept.\\n');
    await delay(30); window.dispatchEvent(new KeyboardEvent('keydown', {key:'t', ctrlKey:true}));
    await waitFor(() => document.querySelector('textarea').value.includes('[0:10]'), 'Ctrl+T did not insert the current timestamp');
    await delay(700); clickText('.notes-tools button', 'Preview');
    const timestamp = await waitFor(() => document.querySelector('.notes-preview .timestamp'), 'Timestamp preview missing');
    video.currentTime = 25; await delay(150); timestamp.click();
    await waitFor(() => Math.abs(video.currentTime - 10) < 1, 'Timestamp did not seek');
    const saved = (await window.coursepath.library()).courses[0].lessons.find(l => l.id === videoLesson.id);
    require(saved.notes.includes('[0:10]'), 'Timestamp note did not persist');
    document.body.dispatchEvent(new KeyboardEvent('keydown', {key:'f', bubbles:true}));
    await waitFor(() => document.querySelector('.focus-mode'), 'F did not enable focus mode');
    require(getComputedStyle(document.querySelector('.outline-dock')).display === 'none' && getComputedStyle(document.querySelector('.companion-panel')).display === 'none', 'Focus mode did not hide both panes');
    document.body.dispatchEvent(new KeyboardEvent('keydown', {key:'f', bubbles:true}));
    await waitFor(() => !document.querySelector('.focus-mode'), 'F did not restore panels');
    document.querySelector('#tab-transcript').click();
    await waitFor(() => document.querySelectorAll('.transcript-cue').length, 'Transcript cues did not load');
    document.querySelector('#tab-resources').click(); await delay(30);
    require(document.querySelectorAll('.resource-file').length >= 2, 'Lesson files missing');
    document.querySelector('#tab-notes').click();
  `);
  results.timestampNotesAndSeeking = true; results.focusShortcut = true; results.transcriptAndResources = true;
  await capture('notes');
  window.setSize(1200, 800);
  await check(`
    await waitFor(() => innerWidth >= 1120 && innerWidth < 1360 && getComputedStyle(document.querySelector('.companion-panel')).display === 'none', 'Medium layout did not adapt');
    document.querySelector('#toggle-notes').click();
    await waitFor(() => getComputedStyle(document.querySelector('.companion-panel')).display !== 'none', 'Notes did not open');
    require(getComputedStyle(document.querySelector('.outline-dock')).display === 'none', 'Medium layout docked both panes');
  `);
  results.mediumExclusivePanels = true;
  window.setSize(1000, 700);
  await check(`
    await waitFor(() => innerWidth < 1120 && getComputedStyle(document.querySelector('.companion-panel')).display === 'none', 'Compact layout did not adapt');
    const stageWidth = document.querySelector('.lesson-content').getBoundingClientRect().width;
    require(stageWidth > 900, 'Compact layout reduced the media width');
    document.querySelector('#toggle-outline').click();
    await waitFor(() => document.querySelector('.outline-dock[role="dialog"]'), 'Compact outline did not open as a dialog');
    require(document.querySelector('.lesson-content').inert, 'Media behind the drawer remained interactive');
    require(document.querySelector('.outline-dock').contains(document.activeElement), 'Drawer did not receive focus');
    require(document.querySelector('.lesson-content').getBoundingClientRect().width === stageWidth, 'Opening the drawer shrank the media');
  `);
  await capture('1000-outline');
  await check(`
    window.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape'}));
    await waitFor(() => getComputedStyle(document.querySelector('.outline-dock')).display === 'none', 'Escape did not close drawer');
    require(document.documentElement.scrollWidth <= innerWidth, 'Compact screen overflows horizontally');
  `);
  results.compactDrawerAndKeyboard = true;
  await capture('1000-study');
  await check(`
    document.querySelector('.back-button').click(); await waitFor(() => document.querySelector('.search-field input'), 'Library did not return');
    require(document.querySelector('.brand-wordmark').textContent === 'CourseNest', 'CourseNest wordmark missing');
    await waitFor(() => document.querySelector('.brand-symbol').naturalWidth > 0, 'CourseNest symbol did not load');
    change(document.querySelector('.search-field input'), 'cloud');
    await waitFor(() => document.querySelectorAll('.course-card').length === 1, 'Course search did not narrow results');
    document.querySelector('[aria-label="Clear search"]').click();
    await waitFor(() => document.querySelectorAll('.course-card').length === 14, 'Clear search did not restore courses');
    const columns=getComputedStyle(document.querySelector('.course-grid')).gridTemplateColumns.split(' ').length;
    require(columns === 2, 'Compact library is not two columns');
  `);
  results.compactLibraryAndSearch = true;
  await capture('1000-library');
  window.setSize(1460, 940);
  await check(`
    await waitFor(() => innerWidth >= 1360, 'Wide layout did not return');
    document.querySelectorAll('.collection-list button')[1].click();
    await waitFor(() => document.querySelector('h1').textContent.includes('IBM'), 'Collection navigation did not change header');
    clickText('.sidebar .nav-item', 'Activity');
    await waitFor(() => document.querySelectorAll('.chart-bar').length === 14, '14-day chart missing');
    clickText('.page-header .segmented button', '30 days');
    await waitFor(() => document.querySelectorAll('.chart-bar').length === 30, '30-day chart did not update');
    require(document.querySelector('.recent-list button'), 'Recent study sessions missing');
  `);
  results.collectionsAndActivity = true;
  await capture('activity');
  await check(`
    clickText('.sidebar .nav-item', 'Settings & backup');
    await waitFor(() => document.querySelector('[aria-label="Default playback speed"]'), 'Settings missing');
    clickText('.setting-row .segmented button', 'Dark');
    await waitFor(() => document.documentElement.dataset.theme === 'dark', 'Dark appearance did not apply');
    const settings=await window.coursepath.settings(); require(settings.preferences.theme === 'dark', 'Theme preference was not saved');
    require(settings.databaseBytes > 0, 'Storage size was not loaded');
  `);
  results.persistedAppearance = true;
  await capture('settings-dark');
  await check(`
    clickText('.setting-row .segmented button', 'Light'); await waitFor(() => document.documentElement.dataset.theme === 'light', 'Light appearance did not return');
    const original=(await window.coursepath.settings()).preferences;
    await window.coursepath.setPreferences({...original,playbackSpeed:1.25,autoSubtitles:false});
    const saved=await window.coursepath.settings(); require(saved.preferences.playbackSpeed===1.25 && saved.preferences.autoSubtitles===false, 'Study preferences were not saved');
    await window.coursepath.setPreferences(original);
  `);
  await capture('settings');
  await check(`
    clickText('.sidebar .nav-item', 'Library14');
    await waitFor(() => document.querySelector('.library-header'), 'Library missing before import test');
    clickText('.library-header button', 'Import courses');
    const dialog=await waitFor(() => document.querySelector('dialog[open]'), 'Import dialog did not open');
    require(dialog.contains(document.activeElement), 'Import dialog did not receive focus');
    dialog.dispatchEvent(new Event('cancel', {cancelable:true}));
    await waitFor(() => !document.querySelector('dialog'), 'Import dialog did not close');
  `);
  results.importDialogFocus = true;
  // Make the final library screenshot show a real resume target and actual study data.
  await capture('library');
  if (!store.library().sessions?.length) throw new Error('UI checks did not persist study sessions.');
  const beforeRemoval = store.library();
  await check(`
    require(document.querySelectorAll('.course-remove').length === 14, 'Course removal controls are missing');
    document.querySelector('.course-remove').click();
    const dialog = await waitFor(() => document.querySelector('.remove-course-dialog[open]'), 'Removal confirmation missing');
    require(!document.querySelector('.study-header'), 'Remove button also opened the course');
    require(document.activeElement.textContent === 'Keep course', 'Removal did not default to keeping the course');
    clickText('.remove-course-dialog button', 'Keep course');
    await waitFor(() => !document.querySelector('.remove-course-dialog'), 'Removal cancellation failed');
    require((await window.coursepath.library()).courses.length === 14, 'Cancel removed a course');
    document.querySelector('.course-remove').click();
    await waitFor(() => document.querySelector('.remove-course-dialog[open]'), 'Removal dialog did not reopen');
    document.querySelector('.remove-course-dialog').dispatchEvent(new Event('cancel', {cancelable:true}));
    await waitFor(() => !document.querySelector('.remove-course-dialog'), 'Escape did not cancel removal');
    document.querySelector('.course-remove').click();
    await waitFor(() => document.querySelector('.remove-course-dialog[open]'), 'Final removal dialog missing');
  `);
  await capture('remove-course');
  await check(`
    document.querySelector('.remove-course-dialog .danger').click();
    await waitFor(() => document.querySelectorAll('.course-card').length === 13 && !document.querySelector('.remove-course-dialog'), 'Confirmed removal did not update the library');
    const saved=await window.coursepath.library(); require(saved.courses.length === 13, 'Removed course remains in the database');
    require(!saved.courses.some(course => course.id === ${JSON.stringify(beforeRemoval.courses[0].id)}), 'Wrong course removed');
  `);
  const profile = await check('return (await window.coursepath.settings()).dataPath;');
  const backupFiles = (await fs.readdir(path.join(profile, 'backups'))).filter(file => file.startsWith('before-removal-'));
  if (!backupFiles.length) throw new Error('Removal did not save a safety backup.');
  const backup = JSON.parse(await fs.readFile(path.join(profile, 'backups', backupFiles.at(-1)!), 'utf8'));
  if (JSON.stringify(backup.library) !== JSON.stringify(beforeRemoval)) throw new Error('Removal backup lost progress or notes.');
  if (JSON.stringify(store.library().activity) !== JSON.stringify(beforeRemoval.activity)) throw new Error('Removal changed historical study time.');
  await fs.access(path.join(beforeRemoval.courses[0].root, beforeRemoval.courses[0].lessons[0].relativePath));
  store.restore(backup.library);
  const reloaded = new Promise<void>(resolve => window.webContents.once('did-finish-load', () => resolve()));
  window.reload(); await reloaded;
  await check("await waitFor(() => document.querySelectorAll('.course-card').length === 14, 'Removal backup did not restore the course');");
  results.courseRemovalAndSafetyBackup = true;
  await capture('library');
  return results;
}
