import type { BrowserWindow } from 'electron';
import type { Store } from '../database/store';

// Exercises real playback and React navigation in the smoke test's separate profile.
export async function runStudyRegression(window: BrowserWindow, store: Store, duration: number) {
  console.log('SMOKE: leaving initial video');
  // Finish the preceding playback check before seeding progress; its unload save
  // must not overwrite the resume point used by this test.
  await window.webContents.executeJavaScript(`(async () => {
    document.querySelector('.nav-item').click();
    const until = Date.now() + 5000;
    while (document.querySelector('.lesson-content video') && Date.now() < until) await new Promise(resolve => setTimeout(resolve, 25));
    if (document.querySelector('.lesson-content video')) throw new Error('Previous player did not unmount');
    await window.coursepath.library();
  })()`);
  console.log('SMOKE: seeding completion regression');
  const course = store.library().courses[0];
  const first = course.lessons.find(lesson => lesson.kind === 'video')!;
  const start = duration * 0.9 - 3;
  const seeded = {
    ...course,
    lessons: course.lessons.map(lesson => lesson.id === first.id
      ? { ...lesson, completed: false, intervals: [], position: start, duration }
      : lesson.groupPath === first.groupPath ? { ...lesson, completed: true } : lesson)
  };
  store.saveCourses([seeded]);
  for (let position = 0; position < start; position += 30) {
    store.update({ lessonId: first.id, duration, interval: [position, Math.min(start, position + 30)] });
  }
  const loaded = new Promise<void>(resolve => window.webContents.once('did-finish-load', () => resolve()));
  window.reload();
  await loaded;
  console.log('SMOKE: checking completion and lesson switching');
  return window.webContents.executeJavaScript(`(async () => {
    const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
    const waitFor = async (predicate, label) => {
      const until = Date.now() + 15000;
      while (Date.now() < until) { const result = predicate(); if (result) return result; await delay(50); }
      throw new Error('Timed out: ' + label);
    };
    const require = (condition, label) => { if (!condition) throw new Error(label); };
    await waitFor(() => document.querySelector('.course-card'), 'course library');
    document.querySelector('.course-card').click();
    const video = await waitFor(() => { const el = document.querySelector('.lesson-content video'); return el && el.readyState >= 1 ? el : null; }, 'first video metadata');
    await waitFor(() => Math.abs(video.currentTime - ${start}) < 1 && !video.seeking, 'restoring seeded playback position');
    await waitFor(() => video.readyState >= 3 && !video.seeking, 'buffering the resumed video');
    require(!document.querySelector('.section-complete'), 'Section completed before its final video was watched');
    video.muted = true;
    video.playbackRate = 2;
    await video.play();
    await waitFor(() => video.currentTime >= video.duration * 0.9 + 0.25, 'watching the final completion segment').catch(error => { throw new Error(error.message + ': ' + JSON.stringify({ time: video.currentTime, rate: video.playbackRate, paused: video.paused, seeking: video.seeking, ready: video.readyState, duration: video.duration })); });
    video.pause();
    await waitFor(() => document.querySelector('.lesson-heading .completed-button'), 'automatic video completion').catch(async error => {
      const saved = (await window.coursepath.library()).courses[0].lessons[0];
      throw new Error(error.message + ': ' + JSON.stringify({ position: saved.position, duration: saved.duration, intervals: saved.intervals, completed: saved.completed }));
    });
    await waitFor(() => document.querySelector('.outline-panel details[open].section-complete .section-status'), 'automatic section completion');
    const savedFirst = (await window.coursepath.library()).courses[0].lessons[0];
    require(savedFirst.completed, 'Automatic lesson completion was not persisted');

    document.querySelector('.lesson-heading .completed-button').click();
    await waitFor(() => !document.querySelector('.outline-panel details[open].section-complete'), 'section becomes incomplete when a lesson is unchecked');
    document.querySelector('.lesson-heading .button').click();
    await waitFor(() => document.querySelector('.outline-panel details[open].section-complete'), 'section completion returns');

    const switches = [];
    for (const [groupIndex, lessonIndex] of [[1, 0], [0, 1], [2, 0], [1, 1]]) {
      const previous = document.querySelector('.lesson-content video');
      previous.muted = true;
      await previous.play();
      const before = previous.currentTime;
      // Reproduce switching after scrolling down to the notes.
      window.scrollTo(0, document.body.scrollHeight);
      const section = document.querySelectorAll('.outline-panel details')[groupIndex];
      if (!section.open) section.querySelector('summary').click();
      await waitFor(() => section.open, 'expanding target section');
      section.querySelectorAll('.outline-lesson')[lessonIndex].click();
      const current = await waitFor(() => {
        const el = document.querySelector('.lesson-content video');
        return el && el !== previous && el.readyState >= 1 ? el : null;
      }, 'replacement player');
      const top = current.getBoundingClientRect().top;
      const result = {
        videos: document.querySelectorAll('video').length,
        lessonPanels: document.querySelectorAll('.lesson-content').length,
        expandedSections: document.querySelectorAll('.outline-panel details[open]').length,
        oldVideoStopped: previous.paused && !previous.isConnected && !previous.hasAttribute('src'),
        playerVisible: top >= 104 && top < 160
      };
      require(result.videos === 1 && result.lessonPanels === 1, 'Switching added a duplicate player or lesson panel');
      require(result.expandedSections === 1, 'Previous outline section remained open');
      require(result.oldVideoStopped, 'Previous video was not stopped and released');
      require(result.playerVisible, 'Replacement video requires scrolling: top=' + top);
      switches.push(result);
      if (switches.length === 1) {
        const oldProgress = (await window.coursepath.library()).courses[0].lessons[0];
        require(oldProgress.position >= before - 0.5, 'Switching lost the previous playback position');
      }
    }

    const library = await window.coursepath.library();
    const course = library.courses[0];
    const reading = course.lessons.find(lesson => lesson.kind === 'reading' && lesson.assets[0].type === 'html');
    const groups = [...new Set(course.lessons.map(lesson => lesson.groupPath))];
    const readingSection = document.querySelectorAll('.outline-panel details')[groups.indexOf(reading.groupPath)];
    if (!readingSection.open) readingSection.querySelector('summary').click();
    await waitFor(() => readingSection.open, 'reading section');
    const readingIndex = course.lessons.filter(lesson => lesson.groupPath === reading.groupPath).findIndex(lesson => lesson.id === reading.id);
    readingSection.querySelectorAll('.outline-lesson')[readingIndex].click();
    await waitFor(() => document.querySelector('.reading-frame'), 'reading replaces video');
    require(document.querySelectorAll('video').length === 0, 'Old video remains when opening a reading');
    return { automaticLessonCompletion: true, automaticSectionCompletion: true, sectionTracksUncheckedLessons: true, progressPreserved: true, switches, readingReplacesVideo: true };
  })().catch(error => { throw new Error(error?.message || String(error)); })`);
}
