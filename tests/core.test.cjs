const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { scanCourse, scanCollection, title } = require('../dist/library/scanner');
const { Store } = require('../dist/database/store');
const { mergeIntervals, watchedSeconds } = require('../dist/progress/coverage');
const { safeAsset, serveMedia, srtToVtt } = require('../dist/main/media');
const { coursePercent, isComplete, nextLesson } = require('../dist/shared/presentation');
const { APP_NAME, APP_ID, profileDirectory } = require('../dist/main/branding');

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'coursepath-test-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return root;
}
async function file(root, relative, content = 'fixture') { const filename = path.join(root, relative); await fs.mkdir(path.dirname(filename), { recursive: true }); await fs.writeFile(filename, content); }

test('scanner bundles localized captions and transcripts, preserves numeric lesson order, and includes standalone readings', async t => {
  const root = await fixture(t);
  for (const name of ['02_module/01_section/01_02_second.mp4', '02_module/01_section/01_02_second.ar.srt', '02_module/01_section/01_02_second.ar.txt', '02_module/01_section/01_10_tenth.mp4', '02_module/01_section/01_03_reading_instructions.html', '02_module/01_section/01_04_handout.pdf', 'node_modules/ignored.mp4']) await file(root, name);
  const course = await scanCourse(root);
  assert.equal(course.lessons.length, 4);
  assert.equal(course.lessons[0].assets.length, 3);
  assert.equal(course.lessons[0].title, 'Second');
  assert.equal(course.lessons[1].kind, 'reading');
  assert.equal(course.lessons[1].title, 'Reading');
  assert.equal(course.lessons[3].title, 'Tenth');
  assert.equal(course.lessons[0].groupPath, 'Module / Section');
  assert.equal(title('06-Developing Back-End Apps with Node.js and Express'), 'Developing Back End Apps with Node.js and Express');
});
test('rescans preserve stable IDs, notes, completion and missing-file history; relocation uses relative paths', async t => {
  const root = await fixture(t); const original = path.join(root, 'original'); const moved = path.join(root, 'moved');
  await file(original, '01_intro.mp4'); await file(original, '02_missing.html');
  const course = await scanCourse(original);
  Object.assign(course.lessons[0], { position: 42, notes: 'Remember this', completed: true });
  await file(moved, '01_intro.mp4'); await file(moved, '03_new.mp4');
  const rescan = await scanCourse(moved, '', course);
  assert.equal(rescan.id, course.id); assert.equal(rescan.lessons.length, 3);
  assert.equal(rescan.lessons[0].id, course.lessons[0].id);
  assert.equal(rescan.lessons[0].position, 42); assert.equal(rescan.lessons[0].notes, 'Remember this');
  assert.equal(rescan.lessons[0].completed, true); assert.equal(rescan.lessons[1].missing, true);
});
test('collection detects reading-only courses and skips application and empty folders', async t => {
  const root = await fixture(t);
  await file(root, '01_video/intro.mp4'); await file(root, '02_assessment/exam.html');
  await file(root, 'course-tracker/demo.mp4'); await file(root, '03_empty/license.bin');
  const courses = await scanCollection(root);
  assert.equal(courses.length, 2); assert.equal(courses[1].lessons[0].kind, 'reading');
});
test('coverage merges overlaps without counting rewatches or skipped segments', () => {
  const merged = mergeIntervals([[0, 10], [5, 20], [70, 80], [90, 110], [NaN, 10]], 100);
  assert.deepEqual(merged, [[0, 20], [70, 80], [90, 100]]);
  assert.equal(watchedSeconds(merged), 40);
});
test('SQLite persists progress across restarts, seeking alone does not complete, and 90% actual coverage completes', async t => {
  const root = await fixture(t); await file(root, 'lesson.mp4');
  const course = await scanCourse(root); const filename = path.join(root, 'progress.sqlite');
  let store = new Store(filename); store.saveCourses([course]);
  const id = course.lessons[0].id;
  let saved = store.update({ lessonId: id, duration: 100, position: 99, notes: 'Saved note' });
  assert.equal(saved.completed, false);
  for (const interval of [[0, 30], [30, 60], [60, 90]]) saved = store.update({ lessonId: id, interval, studySeconds: 10 });
  assert.equal(saved.completed, true);
  saved = store.update({ lessonId: id, completed: false }); assert.equal(saved.completed, false);
  store.close(); store = new Store(filename);
  assert.equal(store.lesson(id).notes, 'Saved note'); assert.equal(store.lesson(id).position, 99);
  assert.equal(store.library().activity[0].seconds, 30);
  const backup = store.library(); store.close();
  const restored = new Store(path.join(root, 'restore.sqlite')); restored.restore(backup);
  assert.equal(restored.lesson(id).notes, 'Saved note'); assert.equal(restored.library().activity[0].seconds, 30); restored.close();
});
test('media supports seek ranges, suffix ranges, invalid ranges, and SRT conversion', async t => {
  const root = await fixture(t); const filename = path.join(root, 'video.mp4'); await fs.writeFile(filename, Buffer.from('0123456789'));
  let response = await serveMedia(filename, 'bytes=2-5'); assert.equal(response.status, 206); assert.equal(await response.text(), '2345'); assert.equal(response.headers.get('Content-Range'), 'bytes 2-5/10');
  response = await serveMedia(filename, 'bytes=-3'); assert.equal(await response.text(), '789');
  response = await serveMedia(filename, 'bytes=99-'); assert.equal(response.status, 416);
  response = await serveMedia(filename, 'bytes=0-1,4-5'); assert.equal(response.status, 416);
  assert.match(srtToVtt('1\r\n00:00:01,000 --> 00:00:02,500\r\nمرحبا'), /^WEBVTT\n\n1\n00:00:01.000 --> 00:00:02.500/);
});
test('course file access rejects traversal and absolute paths outside the course', () => {
  const root = path.resolve('test-course');
  assert.throws(() => safeAsset(root, '../secret.txt'));
  assert.throws(() => safeAsset(root, path.resolve('secret.txt')));
  assert.equal(safeAsset(root, 'module/lesson.mp4'), path.join(root, 'module/lesson.mp4'));
});

test('CourseNest keeps the existing profile, database, and Windows app identity after rebranding', async t => {
  const root = await fixture(t); const appData = path.join(root, 'app-data');
  assert.equal(APP_NAME, 'CourseNest'); assert.equal(APP_ID, 'local.coursepath.desktop');
  assert.equal(profileDirectory(appData), path.join(appData, 'Coursepath'));
  assert.equal(profileDirectory(appData, './.test-data/custom-profile'), path.resolve('./.test-data/custom-profile'));
  const profile = path.join(appData, 'Coursepath'); await fs.mkdir(profile, { recursive: true });
  await file(root, 'course/lesson.txt'); const course = await scanCourse(path.join(root, 'course'));
  const original = new Store(path.join(profile, 'coursepath.sqlite'));
  original.saveCourses([course]); original.update({ lessonId: course.lessons[0].id, notes: 'Keep my notes after the rename', completed: true }); original.close();
  const branded = new Store(path.join(profileDirectory(appData), 'coursepath.sqlite'));
  try { assert.equal(branded.lesson(course.lessons[0].id).notes, 'Keep my notes after the rename'); assert.equal(branded.lesson(course.lessons[0].id).completed, true); } finally { branded.close(); }
});

test('a rescan keeps numeric order and does not overwrite progress saved during scanning', async t => {
  const root = await fixture(t); await file(root, '02_second.mp4');
  const original = await scanCourse(root); const store = new Store(path.join(root, 'rescan.sqlite'));
  try { store.saveCourses([original]);
  await file(root, '01_first.mp4');
  const scanning = scanCourse(root, '', store.library().courses[0]);
  store.update({ lessonId: original.lessons[0].id, notes: 'Keep my new notes', position: 25, completed: true });
  store.saveScan(await scanning);
  const lessons = store.library().courses[0].lessons;
  assert.deepEqual(lessons.map(l => l.relativePath), ['01_first.mp4', '02_second.mp4']);
  assert.equal(lessons[1].notes, 'Keep my new notes'); assert.equal(lessons[1].position, 25); assert.equal(lessons[1].completed, true);
  } finally { store.close(); }
});

test('course completion stays exact even when a large course would round to 100 percent', async t => {
  const root = await fixture(t); await file(root, '01_video.mp4'); const course = await scanCourse(root);
  course.lessons = Array.from({ length: 201 }, (_, i) => ({ ...course.lessons[0], id: String(i), completed: i < 200 }));
  assert.equal(coursePercent(course), 99); assert.equal(isComplete(course), false); assert.equal(nextLesson(course).id, '200');
  course.lessons[200].completed = true; assert.equal(coursePercent(course), 100); assert.equal(isComplete(course), true);
});

test('study sessions and completion dates survive restart and portable backup restore', async t => {
  const root = await fixture(t); await file(root, '01_video.mp4'); const course = await scanCourse(root);
  const filename = path.join(root, 'sessions.sqlite'); let store = new Store(filename); store.saveCourses([course]); const id = course.lessons[0].id;
  store.update({ lessonId: id, studySeconds: 5, position: 5 }); store.update({ lessonId: id, studySeconds: 8, completed: true });
  assert.ok(store.lesson(id).completedAt); store.close(); store = new Store(filename);
  const backup = store.library(); assert.equal(backup.sessions.length, 1); assert.equal(backup.sessions[0].seconds, 13); store.close();
  const fresh = new Store(path.join(root, 'restored.sqlite')); try { fresh.restore(backup); fresh.restore(backup);
  assert.equal(fresh.library().sessions.length, 1); assert.equal(fresh.library().sessions[0].seconds, 13); assert.ok(fresh.lesson(id).completedAt);
  fresh.update({ lessonId: id, completed: false }); assert.equal(fresh.lesson(id).completedAt, null);
  } finally { fresh.close(); }
});

test('reconnecting an individual file keeps its notes and rejects a duplicate lesson path', async t => {
  const root = await fixture(t); await file(root, '01_original.txt'); await file(root, '02_other.txt'); const course = await scanCourse(root);
  const store = new Store(path.join(root, 'reconnect.sqlite')); try { store.saveCourses([course]);
  const id = course.lessons[0].id; store.update({ lessonId: id, notes: 'Preserve these notes', completed: true });
  assert.throws(() => store.reconnectLesson(id, '02_other.txt'), /already belongs/);
  store.reconnectLesson(id, '03_renamed.txt'); const saved = store.lesson(id);
  assert.equal(saved.notes, 'Preserve these notes'); assert.equal(saved.completed, true); assert.equal(saved.assets[0].path, '03_renamed.txt');
  } finally { store.close(); }
});

test('removing a course deletes only its catalog data, preserves study totals and source files, and persists', async t => {
  const root = await fixture(t);
  await file(root, 'first/lesson.txt', 'Original reading'); await file(root, 'second/lesson.txt', 'Other reading');
  const first = await scanCourse(path.join(root, 'first')); const second = await scanCourse(path.join(root, 'second'));
  const filename = path.join(root, 'removal.sqlite'); let store = new Store(filename);
  try {
    store.saveCourses([first, second]);
    store.update({ lessonId: first.lessons[0].id, notes: 'Removed course notes', studySeconds: 10, completed: true });
    store.update({ lessonId: second.lessons[0].id, notes: 'Keep these notes', studySeconds: 15 });
    const backup = store.library();
    store.removeCourse(first.id);
    assert.equal(store.library().courses.length, 1); assert.equal(store.library().courses[0].id, second.id);
    assert.equal(store.lesson(second.lessons[0].id).notes, 'Keep these notes');
    assert.throws(() => store.lesson(first.lessons[0].id), /Lesson not found/);
    assert.ok(store.library().sessions.every(session => session.courseId !== first.id));
    assert.deepEqual(store.library().activity, backup.activity);
    assert.equal(await fs.readFile(path.join(first.root, 'lesson.txt'), 'utf8'), 'Original reading');
    const remaining = store.library(); assert.throws(() => store.removeCourse('unknown'), /Course not found/);
    assert.deepEqual(store.library(), remaining);
    store.close(); store = new Store(filename);
    assert.equal(store.library().courses.length, 1);
    store.restore(backup); assert.equal(store.lesson(first.lessons[0].id).notes, 'Removed course notes');
  } finally { store.close(); }
});
