const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { DatabaseSync } = require('node:sqlite');
const { scanCourse } = require('../dist/library/scanner');
const { Store } = require('../dist/database/store');
const { validBackup } = require('../dist/main/backup');
const { resolveAsset, openExternalAsset } = require('../dist/main/assets');
const { safeAsset } = require('../dist/main/media');

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'coursenest-security-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return root;
}
async function courseAt(root, name = 'course') {
  const directory = path.join(root, name);
  await fs.mkdir(directory, { recursive: true });
  await fs.writeFile(path.join(directory, 'lesson.txt'), 'Study this');
  return scanCourse(directory);
}
const backup = courses => ({ format: 'coursepath-backup', version: 1, library: { courses, activity: [], sessions: [] } });

test('backup validation rejects malformed renderer fields, paths, assets and history before persistence', async t => {
  const root = await fixture(t); const original = backup([await courseAt(root)]);
  assert.equal(validBackup(original), true);
  const legacy = structuredClone(original); delete legacy.library.sessions; delete legacy.library.courses[0].lessons[0].completedAt;
  assert.equal(validBackup(legacy), true, 'older version 1 backups remain supported');
  const invalidLessons = [
    { lastStudied: 42 }, { lastStudied: 'yesterday' }, { lastStudied: '2026-02-30T10:00:00Z' }, { completedAt: {} }, { missing: 'false' },
    { notes: 42 }, { notes: 'x'.repeat(100001) }, { position: NaN }, { duration: -1 },
    { intervals: [[20, 10]] }, { intervals: [[0, Infinity]] }, { assets: [] }, { assets: [null] },
    { relativePath: '../secret.txt' }, { relativePath: path.join(root, 'outside.txt') },
    { assets: [{ path: 'lesson.txt', label: 'Text', type: 'exe' }] },
    { assets: [{ path: 'other.txt', label: 'Text', type: 'txt' }] }, { kind: 'video' },
    { id: '' }, { courseId: 'wrong-course' }
  ];
  const store = new Store(path.join(root, 'validation.sqlite'));
  try {
    store.saveCourses(original.library.courses); const before = store.library();
    for (const change of invalidLessons) {
      const value = structuredClone(original); Object.assign(value.library.courses[0].lessons[0], change);
      assert.equal(validBackup(value), false, JSON.stringify(change));
      assert.throws(() => store.restore(value.library), /valid.*backup/);
      assert.deepEqual(store.library(), before);
    }
    const badDate = structuredClone(original); badDate.library.activity = [{ date: '2026-02-30', seconds: 5 }];
    assert.equal(validBackup(badDate), false);
    const lesson = original.library.courses[0].lessons[0];
    const badSession = structuredClone(original);
    badSession.library.sessions = [{ lessonId: lesson.id, courseId: lesson.courseId, startedAt: '2026-12-05T10:00:00Z', endedAt: '2026-12-05T09:00:00Z', seconds: 10 }];
    assert.equal(validBackup(badSession), false);
    badSession.library.sessions[0].endedAt = '2026-12-05T11:00:00Z';
    assert.equal(validBackup(badSession), true);
    badSession.library.sessions[0].courseId = 'unrelated'; assert.equal(validBackup(badSession), false);
    const duplicate = structuredClone(original); duplicate.library.courses[0].lessons.push(structuredClone(lesson));
    duplicate.library.courses[0].lessons[1].id = 'different-id'; assert.equal(validBackup(duplicate), false);
  } finally { store.close(); }
});

test('restoring a colliding lesson ID cannot overwrite another course and leaves the whole library untouched', async t => {
  const root = await fixture(t); const first = await courseAt(root, 'first'); const second = await courseAt(root, 'second');
  const store = new Store(path.join(root, 'collision.sqlite'));
  try {
    store.saveCourses([first]); store.update({ lessonId: first.lessons[0].id, notes: 'Keep my notes', completed: true, studySeconds: 10 });
    const before = store.library();
    second.lessons[0].id = first.lessons[0].id; second.lessons[0].notes = 'Overwrite attempt';
    const incoming = backup([second]); incoming.library.activity = [{ date: '2026-01-01', seconds: 999 }];
    assert.equal(validBackup(incoming), true, 'a locally conflicting ID can be structurally valid');
    assert.throws(() => store.restore(incoming.library), /already belongs/);
    assert.deepEqual(store.library(), before);
    assert.throws(() => store.saveCourses([second]), /already belongs/);
    assert.deepEqual(store.library(), before, 'ordinary saves also enforce ownership and roll back');
  } finally { store.close(); }
});

test('restoring old progress preserves relocated and reconnected file paths, current assets, and other lessons', async t => {
  const root = await fixture(t); const course = await courseAt(root, 'original');
  const store = new Store(path.join(root, 'relocated.sqlite'));
  try {
    store.saveCourses([course]); store.update({ lessonId: course.lessons[0].id, notes: 'Backup notes', completed: true, studySeconds: 12 });
    const oldBackup = store.library(); const unmodified = JSON.stringify(oldBackup);
    const moved = path.join(root, 'moved'); await fs.rename(course.root, moved);
    store.saveScan(await scanCourse(moved, '', store.library().courses[0]));
    await fs.rename(path.join(moved, 'lesson.txt'), path.join(moved, 'renamed.txt'));
    store.reconnectLesson(course.lessons[0].id, 'renamed.txt');
    await fs.writeFile(path.join(moved, 'extra.txt'), 'New reading');
    store.saveScan(await scanCourse(moved, '', store.library().courses[0]));
    store.update({ lessonId: course.lessons[0].id, notes: 'Changed after backup', completed: false });
    store.restore(oldBackup);
    const restored = store.library().courses[0]; const lesson = store.lesson(course.lessons[0].id);
    assert.equal(restored.root, moved); assert.equal(restored.lessons.length, 2);
    assert.equal(lesson.relativePath, 'renamed.txt'); assert.equal(lesson.assets[0].path, 'renamed.txt');
    assert.equal(lesson.missing, false); assert.equal(lesson.notes, 'Backup notes'); assert.equal(lesson.completed, true);
    assert.equal(await fs.readFile(await resolveAsset(restored.root, lesson.assets[0].path), 'utf8'), 'Study this');
    assert.equal(JSON.stringify(oldBackup), unmodified, 'restore does not mutate the supplied backup');
  } finally { store.close(); }
});

test('reimported course IDs map backup notes and sessions to existing lessons without duplicates', async t => {
  const root = await fixture(t); const course = await courseAt(root); const store = new Store(path.join(root, 'remap.sqlite'));
  try {
    store.saveCourses([course]); store.update({ lessonId: course.lessons[0].id, notes: 'Portable notes', studySeconds: 15 });
    const old = store.library(); store.removeCourse(course.id);
    const imported = await scanCourse(course.root); store.saveCourses([imported]);
    store.restore(old); store.restore(old);
    const saved = store.library(); assert.equal(saved.courses.length, 1); assert.equal(saved.courses[0].id, imported.id);
    assert.equal(saved.courses[0].lessons.length, 1); assert.equal(saved.courses[0].lessons[0].id, imported.lessons[0].id);
    assert.equal(saved.courses[0].lessons[0].notes, 'Portable notes');
    assert.equal(saved.sessions.length, 1); assert.equal(saved.sessions[0].lessonId, imported.lessons[0].id);
    assert.equal(saved.sessions[0].courseId, imported.id); assert.equal(saved.sessions[0].seconds, 15);
  } finally { store.close(); }
});

test('restore rolls back course progress as well as activity if a later database write fails', async t => {
  const root = await fixture(t); const course = await courseAt(root); const filename = path.join(root, 'atomic.sqlite');
  const store = new Store(filename);
  try {
    store.saveCourses([course]); const before = store.library(); const incoming = structuredClone(before);
    incoming.courses[0].lessons[0].notes = 'Must roll back'; incoming.activity = [{ date: '2026-12-05', seconds: 1 }];
    const fault = new DatabaseSync(filename);
    fault.exec("CREATE TRIGGER fail_activity BEFORE INSERT ON activity BEGIN SELECT RAISE(ABORT, 'simulated disk write failure'); END"); fault.close();
    assert.throws(() => store.restore(incoming), /simulated disk write failure/);
    assert.deepEqual(store.library(), before);
  } finally { store.close(); }
});

test('case-only Windows renames keep the same lesson, progress, and notes across rescan and restore', { skip: process.platform !== 'win32' }, async t => {
  const root = await fixture(t); const original = await courseAt(root); const store = new Store(path.join(root, 'case.sqlite'));
  try {
    store.saveCourses([original]); store.update({ lessonId: original.lessons[0].id, notes: 'Preserve casing changes', completed: true });
    const old = store.library();
    await fs.rename(path.join(original.root, 'lesson.txt'), path.join(original.root, 'LESSON.txt'));
    store.saveScan(await scanCourse(original.root, '', store.library().courses[0]));
    let saved = store.library().courses[0].lessons;
    assert.equal(saved.length, 1); assert.equal(saved[0].id, original.lessons[0].id);
    assert.equal(saved[0].relativePath, 'LESSON.txt'); assert.equal(saved[0].completed, true); assert.equal(saved[0].missing, false);
    store.removeCourse(original.id); const reimport = await scanCourse(original.root); store.saveCourses([reimport]);
    store.restore(old); saved = store.library().courses[0].lessons;
    assert.equal(saved.length, 1); assert.equal(saved[0].id, reimport.lessons[0].id); assert.equal(saved[0].notes, 'Preserve casing changes');
  } finally { store.close(); }
});

test('external opening rejects resolved executables and type changes before calling the OS', async t => {
  const root = await fixture(t); const pdf = path.join(root, 'handout.pdf'); await fs.writeFile(pdf, '%PDF fixture');
  let opened = [];
  const open = async filename => { opened.push(filename); return ''; };
  await openExternalAsset('handout.pdf', () => resolveAsset(root, 'handout.pdf'), open);
  assert.deepEqual(opened, [await fs.realpath(pdf)]); opened = [];
  for (const target of ['payload.exe', 'payload.cmd', 'payload.lnk', 'other.html']) {
    await assert.rejects(openExternalAsset('handout.pdf', async () => path.join(root, target), open), /cannot be opened/);
  }
  await assert.rejects(openExternalAsset('payload.exe', async () => pdf, open), /cannot be opened/);
  assert.deepEqual(opened, []);
  // Windows file symlinks need privileges; mock only filesystem resolution to
  // exercise the real containment/type checks without ever executing a file.
  const originalRealpath = fs.realpath;
  try {
    fs.realpath = async filename => filename === pdf ? path.join(root, 'payload.exe') : originalRealpath(filename);
    await assert.rejects(resolveAsset(root, 'handout.pdf'), /changed type/);
    fs.realpath = async filename => filename === pdf ? path.join(root, '..', 'outside.pdf') : originalRealpath(filename);
    await assert.rejects(resolveAsset(root, 'handout.pdf'), /Invalid course file path/);
  } finally { fs.realpath = originalRealpath; }
  assert.throws(() => safeAsset(root, '../secret.txt'));
  assert.throws(() => safeAsset(root, pdf));
  assert.throws(() => safeAsset(root, 'bad\0.txt'));
  if (process.platform === 'win32') assert.throws(() => safeAsset(root, 'handout.pdf:payload.exe'));
});
