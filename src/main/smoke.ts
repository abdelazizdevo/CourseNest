import type { BrowserWindow } from 'electron';
import type { Store } from '../database/store';
import { scanCollection, scanCourse } from '../library/scanner';
import fs from 'node:fs/promises';
import path from 'node:path';
import { runStudyRegression } from './study-regression';
import { runUIRegression } from './ui-regression';

// Runs in a separate, disposable profile. Never alters real learner progress.
export async function runSmoke(window: BrowserWindow, store: Store, collection: string) {
  console.log('SMOKE: scanning collection');
  if (process.argv.includes('--show-smoke-test')) { try { window.show(); } catch { /* Headless checks still run. */ } }
  const found = await scanCollection(collection);
  const existing = store.library();
  const courses = [];
  for (const course of found) {
    const old = existing.courses.find(c => c.root === course.root);
    courses.push(old ? await scanCourse(course.root, course.collection, old) : course);
  }
  store.saveCourses(courses.map(course => ({
    ...course,
    lessons: course.lessons.map(lesson => ({ ...lesson, position: 0, duration: 0, intervals: [], completed: false, notes: '', lastStudied: null }))
  })));
  console.log('SMOKE: loading library');
  const loaded = new Promise<void>(resolve => window.webContents.once('did-finish-load', () => resolve()));
  window.reload();
  await loaded;
  await window.webContents.executeJavaScript(`(async () => {
    const until = Date.now() + 20000;
    while (!document.querySelector('.course-card') && Date.now() < until) await new Promise(resolve => setTimeout(resolve, 50));
    if (!document.querySelector('.course-card')) throw new Error('Packaged library did not load: ' + document.readyState + ' ' + document.body.innerText.slice(0, 500));
  })()`);
  const result = await window.webContents.executeJavaScript(`(async () => {
    const library = await window.coursepath.library();
    const course = library.courses[0];
    const video = course.lessons.find(l => l.kind === 'video');
    const response = await fetch('course-media://media/' + video.id + '/0', { headers: { Range: 'bytes=0-1023' } });
    const bytes = (await response.arrayBuffer()).byteLength;
    const subtitleIndex = video.assets.findIndex(a => a.type === 'srt');
    const subtitles = await (await fetch('course-media://media/' + video.id + '/' + subtitleIndex)).text();
    const saved = await window.coursepath.updateProgress({ lessonId: video.id, position: 12, duration: 100, interval: [0,12], studySeconds: 12, notes: 'Smoke test note' });
    const readingCourse = library.courses.find(c => c.lessons.some(l => l.kind === 'reading'));
    const reading = readingCourse.lessons.find(l => l.kind === 'reading' && l.assets[0].type === 'html');
    const text = await window.coursepath.text(reading.id, reading.relativePath);
    const forbidden = await fetch('course-media://media/' + video.id + '/999');
    return { courses: library.courses.length, lessons: library.courses.flatMap(c => c.lessons).length, videoStatus: response.status, videoBytes: bytes, subtitleVtt: subtitles.startsWith('WEBVTT'), saved: saved.position === 12 && saved.notes === 'Smoke test note', readingLength: text.length, deniedAsset: forbidden.status, hasUI: document.body.textContent.includes('Your course library'), cards: document.querySelectorAll('.course-card').length };
  })()`);
  console.log('SMOKE: library and media checks passed');
  const output = path.resolve(process.cwd(), '.test-data'); await fs.mkdir(output, { recursive: true });
  await fs.writeFile(path.join(output, 'smoke-result.json'), JSON.stringify(result, null, 2));
  if (process.argv.includes('--show-smoke-test')) try { const image = await window.webContents.capturePage(); await fs.writeFile(path.join(output, 'porcelain-library.png'), image.toPNG()); } catch (error) { console.log('Library capture unavailable:', String(error)); }
  if (result.courses !== 14 || result.videoStatus !== 206 || result.videoBytes !== 1024 || !result.subtitleVtt || !result.saved || !result.hasUI || result.cards !== 14 || result.deniedAsset !== 404) throw new Error(`Smoke test failed: ${JSON.stringify(result)}`);
  await window.webContents.executeJavaScript(`document.querySelector('.course-card').click()`);
  console.log('SMOKE: checking video playback');
  await new Promise(resolve => setTimeout(resolve, 1000));
  const playback = await window.webContents.executeJavaScript(`(async () => {
    const video = document.querySelector('video');
    if (!video) throw new Error('Study screen has no video player');
    video.muted = true;
    await Promise.race([video.play(), new Promise((_, reject) => setTimeout(() => reject(new Error('Video playback timed out')), 20000))]);
    const start = video.currentTime;
    await new Promise(resolve => setTimeout(resolve, 1800));
    video.pause();
    return { duration: video.duration, advanced: video.currentTime > start, captions: video.textTracks.length, title: document.querySelector('.lesson-heading h2').textContent, outlineLessons: document.querySelectorAll('.outline-lesson').length };
  })()`);
  if (process.argv.includes('--show-smoke-test')) try { const studyImage = await window.webContents.capturePage(); await fs.writeFile(path.join(output, 'porcelain-study.png'), studyImage.toPNG()); } catch (error) { console.log('Study capture unavailable:', String(error)); }
  await fs.writeFile(path.join(output, 'smoke-result.json'), JSON.stringify({ ...result, playback }, null, 2));
  if (!playback.advanced || !playback.duration || playback.captions < 1) throw new Error(`Playback smoke test failed: ${JSON.stringify(playback)}`);
  const studyRegression = await runStudyRegression(window, store, playback.duration);
  const uiRegression = await runUIRegression(window, store, output);
  await fs.writeFile(path.join(output, 'smoke-result.json'), JSON.stringify({ ...result, playback, studyRegression, uiRegression }, null, 2));
  console.log('COURSEPATH_SMOKE_OK', JSON.stringify({ ...result, playback, studyRegression, uiRegression }));
}
