import { useCallback, useEffect, useRef, useState } from 'react';
import { Activity as ActivityIcon, ArrowLeft, ArrowRight, BookOpen, Check, ChevronLeft, ChevronRight, CircleHelp, Code2, ExternalLink, FileText, Focus, FolderOpen, HardDrive, List, Menu, PanelLeftClose, PencilLine, Play, Plus, RefreshCw, Search, Settings2, ShieldCheck, Trash2, X } from 'lucide-react';
import type { AppSettings, Course, Lesson, Library, ProgressUpdate } from '../shared/types';
import { coursePercent, isComplete, localDate, nextLesson } from '../shared/presentation';
import { clock, LessonNotes, mediaURL, Reader, VideoPlayer } from './Player';
import { CourseOutline } from './CourseOutline';
import { Activity } from './Activity';
import { Settings } from './Settings';
import { ImportDialog } from './ImportDialog';
import { RemoveCourseDialog } from './RemoveCourseDialog';
import nestMark from '../../resources/branding/coursenest/mark.svg';
import nestAppIcon from '../../resources/icon.png';

const initialSettings: AppSettings = { dataPath: '', suggestedCollection: null, databaseBytes: 0, lastExportedAt: null, preferences: { theme: 'light', playbackSpeed: 1, autoSubtitles: true } };
type Page = 'library' | 'activity' | 'settings';
type Tab = 'notes' | 'transcript' | 'resources';

export function App() {
  const [library, setLibrary] = useState<Library>({ courses: [], activity: [], sessions: [] });
  const [settings, setSettings] = useState(initialSettings); const [page, setPage] = useState<Page>('library');
  const [courseId, setCourseId] = useState<string | null>(null); const [lessonId, setLessonId] = useState<string | null>(null);
  const [collection, setCollection] = useState<string | null>(null); const [search, setSearch] = useState(''); const [filter, setFilter] = useState('all');
  const [loading, setLoading] = useState(true); const [loadError, setLoadError] = useState(false); const [busy, setBusy] = useState(false); const [importOpen, setImportOpen] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);
  const [courseToRemove, setCourseToRemove] = useState<Course | null>(null);
  const [width, setWidth] = useState(window.innerWidth); const [sidebarOpen, setSidebarOpen] = useState(false);
  const [outlineOpen, setOutlineOpen] = useState(window.innerWidth >= 1120); const [notesOpen, setNotesOpen] = useState(window.innerWidth >= 1360);
  const [focus, setFocus] = useState(false); const [tab, setTab] = useState<Tab>('notes'); const [outlineWidth, setOutlineWidth] = useState(250); const [notesWidth, setNotesWidth] = useState(290);
  const [currentTime, setCurrentTime] = useState(0); const [dark, setDark] = useState(false);
  const player = useRef<HTMLVideoElement>(null); const lessonContent = useRef<HTMLElement>(null); const searchInput = useRef<HTMLInputElement>(null);
  const density = width >= 1360 ? 'wide' : width >= 1120 ? 'medium' : 'compact';
  const fail = useCallback((error: unknown) => setNotice({ text: error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': Error: /, '') : String(error), error: true }), []);
  const notify = (text: string) => setNotice({ text, error: false });
  const load = useCallback(async () => {
    setLoading(true); setLoadError(false);
    try { const [data, config] = await Promise.all([window.coursepath.library(), window.coursepath.settings()]); setLibrary(data); setSettings(config); } catch (error) { fail(error); setLoadError(true); } finally { setLoading(false); }
  }, [fail]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { const resize = () => setWidth(window.innerWidth); window.addEventListener('resize', resize); return () => window.removeEventListener('resize', resize); }, []);
  useEffect(() => { setOutlineOpen(density !== 'compact'); setNotesOpen(density === 'wide'); setSidebarOpen(false); }, [density]);
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)');
    const apply = () => { const value = settings.preferences.theme === 'dark' || settings.preferences.theme === 'system' && media.matches; setDark(value); document.documentElement.dataset.theme = value ? 'dark' : 'light'; };
    apply(); media.addEventListener('change', apply); return () => media.removeEventListener('change', apply);
  }, [settings.preferences.theme]);
  useEffect(() => { if (!notice) return; const timer = setTimeout(() => setNotice(null), notice.error ? 12000 : 5000); return () => clearTimeout(timer); }, [notice]);
  const course = library.courses.find(c => c.id === courseId); const lesson = course?.lessons.find(l => l.id === lessonId);
  const drawerActive = Boolean(course && lesson && density === 'compact' && !focus && (outlineOpen || notesOpen));
  useEffect(() => {
    if (!drawerActive) return;
    const previous = document.activeElement as HTMLElement;
    const panel = document.querySelector<HTMLElement>(outlineOpen ? '.outline-dock' : '.companion-panel');
    if (!panel) return;
    const controls = () => [...panel.querySelectorAll<HTMLElement>('button:not(:disabled),input,select,textarea,[tabindex="0"]')].filter(el => el.offsetParent !== null);
    controls()[0]?.focus();
    const trap = (event: KeyboardEvent) => { if (event.key !== 'Tab') return; const items = controls(); const index = items.indexOf(document.activeElement as HTMLElement); if (event.shiftKey && index <= 0) { event.preventDefault(); items.at(-1)?.focus(); } else if (!event.shiftKey && (index < 0 || index === items.length - 1)) { event.preventDefault(); items[0]?.focus(); } };
    window.addEventListener('keydown', trap);
    return () => { window.removeEventListener('keydown', trap); if (previous?.isConnected && previous.offsetParent !== null) previous.focus(); else document.getElementById(outlineOpen ? 'toggle-outline' : 'toggle-notes')?.focus(); };
  }, [drawerActive, outlineOpen]);
  useEffect(() => { setCurrentTime(lesson?.position ?? 0); if (lessonContent.current) lessonContent.current.scrollTop = 0; }, [lessonId]);
  const save = useCallback(async (update: ProgressUpdate) => {
    const saved = await window.coursepath.updateProgress(update);
    setLibrary(previous => {
      const activity = [...previous.activity]; const sessions = [...(previous.sessions ?? [])]; const seconds = Math.max(0, Math.min(30, update.studySeconds ?? 0));
      if (seconds) {
        const now = new Date(); const date = localDate(now); const index = activity.findIndex(d => d.date === date);
        if (index >= 0) activity[index] = { date, seconds: activity[index].seconds + seconds }; else { activity.push({ date, seconds }); activity.sort((a, b) => a.date.localeCompare(b.date)); }
        const sessionIndex = sessions.findIndex(s => s.lessonId === saved.id && localDate(new Date(s.startedAt)) === date);
        if (sessionIndex >= 0) sessions[sessionIndex] = { ...sessions[sessionIndex], endedAt: now.toISOString(), seconds: sessions[sessionIndex].seconds + seconds };
        else sessions.push({ lessonId: saved.id, courseId: saved.courseId, startedAt: now.toISOString(), endedAt: now.toISOString(), seconds });
      }
      return { activity, sessions, courses: previous.courses.map(c => c.id === saved.courseId ? { ...c, lessons: c.lessons.map(l => l.id === saved.id ? saved : l) } : c) };
    });
    return saved;
  }, []);
  function navigate(next: Page, selectedCollection: string | null = null) { setCourseId(null); setLessonId(null); setPage(next); setCollection(selectedCollection); setSidebarOpen(false); setSearch(''); setFilter('all'); }
  function openCourse(selected: Course, selectedLesson?: Lesson) { setCourseId(selected.id); setLessonId((selectedLesson ?? nextLesson(selected))?.id ?? null); setTab('notes'); setFocus(false); setSidebarOpen(false); }
  function selectLesson(id: string) { setLessonId(id); if (density === 'compact') { setOutlineOpen(false); setNotesOpen(false); } }
  function toggleOutline() { setOutlineOpen(focus ? true : !outlineOpen); setFocus(false); if (density !== 'wide') setNotesOpen(false); }
  function toggleNotes() { setNotesOpen(focus ? true : !notesOpen); setFocus(false); if (density !== 'wide') setOutlineOpen(false); }
  function seek(time: number) { const el = player.current; if (el && Number.isFinite(el.duration)) { el.currentTime = Math.min(time, el.duration); setCurrentTime(el.currentTime); } }
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (importOpen || !course) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 't' && lesson?.kind === 'video') { event.preventDefault(); setNotesOpen(true); if (density !== 'wide') setOutlineOpen(false); setFocus(false); setTab('notes'); return; }
      if (event.key === 'Escape') { if (focus) setFocus(false); else if (density === 'compact') { setOutlineOpen(false); setNotesOpen(false); } return; }
      if (event.target instanceof HTMLElement && event.target.closest('input,textarea,select,button,a,[contenteditable="true"]') || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key.toLowerCase() === 'f') { event.preventDefault(); setFocus(value => !value); }
      if (event.code === 'Space' && player.current) { event.preventDefault(); if (player.current.paused) void player.current.play().catch(fail); else player.current.pause(); }
    };
    window.addEventListener('keydown', keydown); return () => window.removeEventListener('keydown', keydown);
  }, [course?.id, lesson?.kind, density, focus, importOpen, fail]);
  async function refresh(relocate = false) {
    if (!course) return; setBusy(true);
    try { const data = await (relocate ? window.coursepath.relocate(course.id) : window.coursepath.rescan(course.id)); if (data) { setLibrary(data); notify(relocate ? 'Course folder reconnected. Your progress is preserved.' : 'Course refreshed. Your progress is preserved.'); } } catch (error) { fail(error); } finally { setBusy(false); }
  }
  async function locateLesson() { if (!lesson) return; setBusy(true); try { const data = await window.coursepath.locateLesson(lesson.id); if (data) { setLibrary(data); notify('Lesson file reconnected.'); } } catch (error) { fail(error); } finally { setBusy(false); } }
  async function removeCourse() {
    if (!courseToRemove) return;
    const data = await window.coursepath.removeCourse(courseToRemove.id);
    setLibrary(data);
    if (collection && !data.courses.some(c => c.collection === collection)) setCollection(null);
    setCourseToRemove(null);
    notify('Course removed. Files kept on disk. A safety backup was saved.');
  }
  const visible = library.courses.filter(c => (!collection || c.collection === collection));
  const filtered = visible.filter(c => c.name.toLowerCase().includes(search.toLowerCase()) && (filter === 'all' || filter === 'completed' && isComplete(c) || filter === 'progress' && !isComplete(c) && c.lessons.some(l => l.lastStudied || l.completed)));
  const resume = visible.flatMap(c => c.lessons.map(l => ({ course: c, lesson: l }))).filter(item => !item.lesson.completed && !item.lesson.missing && item.lesson.lastStudied).sort((a, b) => b.lesson.lastStudied!.localeCompare(a.lesson.lastStudied!))[0];
  const collectionLessons = visible.flatMap(c => c.lessons); const collectionProgress = collectionLessons.length ? Math.floor(collectionLessons.filter(l => l.completed).length / collectionLessons.length * 100) : 0;
  const collections = [...new Set(library.courses.map(c => c.collection).filter(Boolean))];
  const study = Boolean(course && lesson);
  return <div className={`app-shell ${study ? 'study-shell' : 'browse-shell'}`}>
    <div className="titlebar"><img className="app-icon" src={nestAppIcon} alt="" /><span>CourseNest<span className="titlebar-context">{study ? ' / Study workspace' : ' / Your learning library'}</span></span></div>
    {study && course && lesson ? <>
      <header className="study-header"><button className="back-button nav-item" onClick={() => { setCourseId(null); setLessonId(null); setPage('library'); }}><ArrowLeft size={19} /><span>Library</span></button><div className="breadcrumb"><span>{course.collection || 'Personal library'}</span><ChevronRight size={13} /><strong title={course.name}>{course.name}</strong></div><span className="status-chip course-completion">{coursePercent(course)}% complete</span><div className="study-header-actions"><button className="icon-button" title="Rescan course" aria-label="Rescan course" disabled={busy} onClick={() => refresh()}><RefreshCw size={17} className={busy ? 'spin' : ''} /></button><button className="icon-button" title="Reconnect course folder" aria-label="Reconnect course folder" disabled={busy} onClick={() => refresh(true)}><FolderOpen size={17} /></button><span className="toolbar-divider" /><button className={`button subtle ${focus ? 'active' : ''}`} aria-pressed={focus} title="Focus mode (F)" onClick={() => setFocus(value => !value)}><Focus size={16} /><span>Focus</span></button><button className={`button subtle ${outlineOpen && !focus ? 'active' : ''}`} id="toggle-outline" aria-pressed={outlineOpen && !focus} onClick={toggleOutline}><List size={17} /><span>Outline</span></button><button className={`button subtle ${notesOpen && !focus ? 'active' : ''}`} id="toggle-notes" aria-pressed={notesOpen && !focus} onClick={toggleNotes}><PencilLine size={16} /><span>Notes</span></button></div></header>
      <div className={`study-workspace ${focus ? 'focus-mode' : ''} ${outlineOpen ? 'outline-open' : ''} ${notesOpen ? 'notes-open' : ''}`}>
        {density === 'compact' && !focus && (outlineOpen || notesOpen) && <button className="drawer-backdrop" aria-label="Close study panel" onClick={() => { setOutlineOpen(false); setNotesOpen(false); }} />}
        <div className="outline-dock" role={drawerActive && outlineOpen ? "dialog" : undefined} aria-modal={drawerActive && outlineOpen || undefined} aria-label="Course outline" style={{ width: outlineWidth }}><div className="drawer-heading"><span>Course outline</span><button className="icon-button" aria-label="Close outline" onClick={() => setOutlineOpen(false)}><X size={18} /></button></div><CourseOutline course={course} activeLessonId={lesson.id} onSelect={selectLesson} /></div>
        {outlineOpen && !focus && density !== 'compact' && <PaneDivider label="Resize course outline" value={outlineWidth} min={220} max={320} change={setOutlineWidth} />}
        <section className="lesson-content" inert={drawerActive} ref={lessonContent} key={lesson.id}>
          {lesson.missing ? <div className="document-placeholder recovery-panel"><span className="file-symbol warning"><FolderOpen size={32} /></span><span className="eyebrow">FILE UNAVAILABLE</span><h2>Let’s reconnect this lesson</h2><p>The file may have moved or been renamed. Your notes and progress are safe, and other lessons are still available.</p><code>{lesson.relativePath}</code><div className="button-row"><button className="button primary" disabled={busy} onClick={locateLesson}><Search size={16} />Locate file</button><button className="button" disabled={busy} onClick={() => refresh(true)}><FolderOpen size={16} />Reconnect course folder</button></div><p className="small muted">Choose a file inside this course folder, or reconnect the whole course if it moved.</p></div> : lesson.kind === 'video' ? <VideoPlayer lesson={lesson} save={save} fail={fail} preferences={settings.preferences} playerRef={player} onTime={setCurrentTime} /> : <Reader lesson={lesson} fail={fail} dark={dark} />}
          <div className="lesson-heading"><span className="eyebrow">{lesson.kind === 'video' ? 'VIDEO LESSON' : 'READING & RESOURCES'}</span><h2>{lesson.title}</h2><div className="lesson-action-row"><div className="completion-action">{lesson.kind === 'reading' && <span className="muted small">Mark complete when finished</span>}<button className={`button ${lesson.completed ? 'completed-button' : lesson.kind === 'reading' ? 'primary' : ''}`} onClick={() => save({ lessonId: lesson.id, completed: !lesson.completed }).catch(fail)}><Check size={16} />{lesson.completed ? 'Completed' : 'Mark complete'}</button></div><div className="lesson-navigation"><button className="icon-button" aria-label="Previous lesson" title="Previous lesson" disabled={course.lessons.indexOf(lesson) === 0} onClick={() => selectLesson(course.lessons[course.lessons.indexOf(lesson) - 1].id)}><ChevronLeft size={21} /><span>Previous</span></button><button className="icon-button" aria-label="Next lesson" title="Next lesson" disabled={course.lessons.indexOf(lesson) === course.lessons.length - 1} onClick={() => selectLesson(course.lessons[course.lessons.indexOf(lesson) + 1].id)}><ChevronRight size={21} /><span>Next</span></button></div></div></div>
          <div className="lesson-bottom-note"><ShieldCheck size={13} /><span>Progress saved on this device</span><span>F · Focus mode</span></div>
        </section>
        {notesOpen && !focus && density !== 'compact' && <PaneDivider label="Resize notes panel" value={notesWidth} min={260} max={380} change={setNotesWidth} reverse />}
        <aside className="companion-panel" role={drawerActive && notesOpen ? "dialog" : undefined} aria-modal={drawerActive && notesOpen || undefined} aria-label="Study companion" style={{ width: notesWidth }}><div className="drawer-heading"><span>Study companion</span><button className="icon-button" aria-label="Close notes" onClick={() => setNotesOpen(false)}><X size={18} /></button></div><div className="companion-tabs" role="tablist" aria-label="Study companion">{(['notes', 'transcript', 'resources'] as const).map(value => <button id={`tab-${value}`} key={value} role="tab" aria-selected={tab === value} aria-controls={`panel-${value}`} tabIndex={tab === value ? 0 : -1} onKeyDown={event => { const tabs: Tab[] = ['notes', 'transcript', 'resources']; if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') { event.preventDefault(); const next = tabs[(tabs.indexOf(value) + (event.key === 'ArrowRight' ? 1 : 2)) % 3]; setTab(next); document.getElementById(`tab-${next}`)?.focus(); } }} onClick={() => setTab(value)}>{value[0].toUpperCase() + value.slice(1)}</button>)}</div><div id="panel-notes" role="tabpanel" aria-labelledby="tab-notes" hidden={tab !== 'notes'}><LessonNotes key={lesson.id} lesson={lesson} save={save} fail={fail} currentTime={currentTime} seek={seek} /></div><div id="panel-transcript" role="tabpanel" aria-labelledby="tab-transcript" hidden={tab !== 'transcript'}><Transcript key={lesson.id} lesson={lesson} seek={seek} fail={fail} active={tab === 'transcript'} /></div><div id="panel-resources" role="tabpanel" aria-labelledby="tab-resources" hidden={tab !== 'resources'}><Resources lesson={lesson} fail={fail} /></div></aside>
      </div>
    </> : <>
      {sidebarOpen && <button className="drawer-backdrop browse-backdrop" aria-label="Close navigation" onClick={() => setSidebarOpen(false)} />}
      <aside className={`sidebar ${sidebarOpen ? 'sidebar-open' : ''}`}><button className="brand" onClick={() => navigate('library')}><img className="brand-symbol" src={nestMark} alt="" /><span className="brand-wordmark"><span>Course</span><span>Nest</span></span></button><nav aria-label="Main navigation"><button className={`nav-item ${page === 'library' ? 'active' : ''}`} onClick={() => navigate('library')}><BookOpen size={19} /><span>Library</span><span className="count-badge">{library.courses.length}</span></button><button className={`nav-item ${page === 'activity' ? 'active' : ''}`} onClick={() => navigate('activity')}><ActivityIcon size={19} /><span>Activity</span></button></nav><div className="sidebar-divider" /><div className="sidebar-section-label">COLLECTIONS</div><div className="collection-list"><button className={!collection && page === 'library' ? 'selected-collection' : ''} onClick={() => navigate('library')}><span className="collection-mark all"><List size={14} /></span><span>All courses</span><small>{library.courses.length}</small></button>{collections.map(name => <button key={name} title={name} className={collection === name && page === 'library' ? 'selected-collection' : ''} onClick={() => navigate('library', name)}><span className="collection-mark"><FolderOpen size={14} /></span><span>{name}</span><small>{library.courses.filter(c => c.collection === name).length}</small></button>)}{!collections.length && <p className="sidebar-hint">Imported collections will appear here.</p>}</div><div className="sidebar-bottom"><div className="local-indicator"><span /><span>Offline & on your device</span></div><button className={`nav-item ${page === 'settings' ? 'active' : ''}`} onClick={() => navigate('settings')}><Settings2 size={19} /><span>Settings & backup</span></button></div></aside>
      <main className="main-content"><div className="mobile-nav"><button className="icon-button" aria-label="Open navigation" onClick={() => setSidebarOpen(true)}><Menu size={21} /></button><span>CourseNest</span></div>
        {loading ? <div className="empty-state"><RefreshCw size={25} className="spin" /><h2>Opening your library</h2><p>Everything is right here, on your device.</p></div> : loadError ? <div className="empty-state"><CircleHelp size={30} /><h2>Your library couldn’t be opened</h2><p>Try again to reconnect to your local data.</p><button className="button primary" onClick={() => load()}>Try again</button></div> : page === 'settings' ? <Settings settings={settings} library={library} setSettings={setSettings} setLibrary={setLibrary} notify={notify} fail={fail} /> : page === 'activity' ? <Activity library={library} openCourse={openCourse} /> : <>
          <header className="page-header library-header"><div><span className="eyebrow">YOUR PERSONAL LEARNING SPACE</span><h1>{collection || 'Your course library'}</h1><p>{visible.length} {visible.length === 1 ? 'course' : 'courses'}{visible.length ? ` · ${collectionProgress}% ${collection ? 'collection' : 'overall'} progress` : ' · A little progress, every day.'}</p></div><button className="button primary" onClick={() => setImportOpen(true)}><Plus size={17} />Import courses</button></header>
          <div className="library-toolbar"><div className="search-field"><Search size={17} /><input ref={searchInput} aria-label="Search courses" placeholder="Search courses…" value={search} onChange={event => setSearch(event.target.value)} />{search && <button className="icon-button" aria-label="Clear search" onClick={() => setSearch('')}><X size={14} /></button>}</div><div className="segmented" aria-label="Course status filter">{[['all', 'All'], ['progress', 'In progress'], ['completed', 'Completed']].map(([id, label]) => <button key={id} aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}</button>)}</div><span className="library-order">In course order</span></div>
          {resume && !search && filter === 'all' && <section className="resume-section"><div className="section-heading"><h2>Continue studying</h2><span className="muted small">Pick up where you left off</span></div><button className="resume-card" onClick={() => openCourse(resume.course, resume.lesson)}><ResumePreview lesson={resume.lesson} /><div className="resume-copy"><span className="eyebrow">{resume.course.collection || 'YOUR COURSE'}</span><h3>{resume.course.name}</h3><p>{resume.lesson.title}{resume.lesson.position > 0 && ` · Resume at ${clock(resume.lesson.position)}`}</p><div className="progress-line"><div className="progress-track"><span style={{ width: `${coursePercent(resume.course)}%` }} /></div><small>{coursePercent(resume.course)}%</small></div></div><span className="button primary">Resume <ArrowRight size={16} /></span></button></section>}
          <section className="library-section"><div className="section-heading"><h2>{search ? 'Search results' : filter === 'completed' ? 'Completed courses' : filter === 'progress' ? 'In progress' : 'All courses'}<span className="heading-count">{filtered.length}</span></h2><span className="muted small">{visible.reduce((sum, c) => sum + c.lessons.length, 0)} lessons in this {collection ? 'collection' : 'library'}</span></div>
          {!filtered.length ? <div className="empty-state"><span className="empty-icon"><BookOpen size={33} /></span><h2>{library.courses.length ? 'No courses match this view' : 'A home for your next chapter'}</h2><p>{library.courses.length ? 'Try a different search or course filter.' : 'Bring your downloaded courses together. Your lessons, notes, and progress, all in one place.'}</p><div className="button-row">{library.courses.length ? <button className="button" onClick={() => { setSearch(''); setFilter('all'); }}>Clear filters</button> : <><button className="button primary" onClick={() => setImportOpen(true)}><Plus size={16} />Import your first course</button>{settings.suggestedCollection && <button className="button" onClick={() => setImportOpen(true)}><FolderOpen size={16} />IBM collection detected</button>}</>}</div><span className="empty-reassurance"><ShieldCheck size={14} />Offline. Private. Always yours.</span></div> : <div className="course-grid">{filtered.map(c => <CourseCard key={c.id} course={c} open={() => openCourse(c)} remove={() => setCourseToRemove(c)} disabled={busy} />)}</div>}
          </section><footer className="page-footer"><span><ShieldCheck size={13} />All progress saved on this device</span><span>One lesson at a time.</span></footer>
        </>}
      </main>
    </>}
    {notice && <div role={notice.error ? 'alert' : 'status'} className={`toast ${notice.error ? 'error' : ''}`}><span>{notice.text}</span><button className="icon-button" aria-label="Dismiss notification" onClick={() => setNotice(null)}><X size={17} /></button></div>}
    {courseToRemove && <RemoveCourseDialog key={courseToRemove.id} course={courseToRemove} close={() => setCourseToRemove(null)} confirm={removeCourse} />}
    {importOpen && <ImportDialog suggested={Boolean(settings.suggestedCollection)} close={() => setImportOpen(false)} imported={data => { setLibrary(data); navigate('library'); notify('Courses added. Your next lesson is ready.'); }} fail={fail} />}
  </div>;
}

function CourseCard({ course, open, remove, disabled }: { course: Course; open: () => void; remove: () => void; disabled: boolean }) {
  const complete = isComplete(course); const progress = coursePercent(course); const next = nextLesson(course); const started = course.lessons.some(l => l.lastStudied || l.completed);
  return <article className="course-card-shell"><button className="course-card" onClick={open}><div className="course-card-top"><span className="course-type-icon"><BookOpen size={20} strokeWidth={1.6} /></span><span className={`course-status ${complete ? 'complete' : started ? 'in-progress' : ''}`}>{complete ? <><Check size={12} />Completed</> : started ? 'In progress' : 'Not started'}</span></div><span className="course-collection">{course.collection || 'PERSONAL COLLECTION'}</span><h3>{course.name}</h3><div className={`progress-track ${complete ? 'is-complete' : ''}`}><span style={{ width: `${progress}%` }} /></div><div className="course-progress-label"><strong>{progress}%</strong><span>{course.lessons.filter(l => l.completed).length}/{course.lessons.length} lessons</span></div><div className="course-next">{complete ? <span>Ready for a refresher</span> : <span><span className="muted">{started ? 'Next:' : 'Start:'}</span> {next?.title || 'Reconnect course files'}</span>}<ArrowUpRightIcon /></div></button><button className="icon-button course-remove" aria-label={`Remove ${course.name} from library`} title="Remove course from library" disabled={disabled} onClick={remove}><Trash2 size={16} /></button></article>;
}
function ArrowUpRightIcon() { return <ArrowRight size={16} className="course-arrow" />; }
function ResumePreview({ lesson }: { lesson: Lesson }) {
  const [available, setAvailable] = useState(true);
  return <div className="resume-preview">{lesson.kind === 'video' && available ? <video key={lesson.id} src={mediaURL(lesson, 0)} preload="metadata" muted playsInline onLoadedMetadata={event => { event.currentTarget.currentTime = Math.min(lesson.position, Math.max(0, event.currentTarget.duration - 0.2)); }} onError={() => setAvailable(false)} /> : <BookOpen size={32} strokeWidth={1.4} />}<span><Play size={15} fill="currentColor" /></span></div>;
}
function PaneDivider({ label, value, min, max, change, reverse = false }: { label: string; value: number; min: number; max: number; change: (value: number) => void; reverse?: boolean }) {
  const start = useRef<{ x: number; value: number } | null>(null);
  const move = (delta: number) => change(Math.max(min, Math.min(max, value + delta)));
  return <div role="separator" tabIndex={0} aria-label={label} aria-orientation="vertical" aria-valuenow={value} aria-valuemin={min} aria-valuemax={max} className="pane-divider" onPointerDown={event => { start.current = { x: event.clientX, value }; event.currentTarget.setPointerCapture(event.pointerId); }} onPointerMove={event => { if (start.current) change(Math.max(min, Math.min(max, start.current.value + (event.clientX - start.current.x) * (reverse ? -1 : 1)))); }} onPointerUp={event => { start.current = null; event.currentTarget.releasePointerCapture(event.pointerId); }} onPointerCancel={() => { start.current = null; }} onKeyDown={event => { if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); move((event.key === 'ArrowRight' ? 10 : -10) * (reverse ? -1 : 1)); } }} />;
}
function Transcript({ lesson, seek, fail, active }: { lesson: Lesson; seek: (seconds: number) => void; fail: (error: unknown) => void; active: boolean }) {
  const assets = lesson.assets.filter(asset => ['txt', 'srt', 'vtt'].includes(asset.type)); const [assetIndex, setAssetIndex] = useState(0); const [text, setText] = useState(''); const [loading, setLoading] = useState(false);
  const asset = assets[assetIndex];
  useEffect(() => {
    if (!active || !asset || lesson.missing) return; let alive = true; setLoading(true); setText('');
    window.coursepath.text(lesson.id, asset.path).then(value => { if (alive) setText(value); }).catch(fail).finally(() => { if (alive) setLoading(false); }); return () => { alive = false; };
  }, [active, asset?.path, lesson.id, lesson.missing]);
  const cues = text.replace(/\r\n/g, '\n').split(/\n\s*\n/).map(block => { const lines = block.split('\n'); const index = lines.findIndex(line => line.includes('-->')); if (index < 0) return null; const match = /(?:(\d+):)?(\d{2}):(\d{2})[.,]\d+/.exec(lines[index]); return match ? { seconds: Number(match[1] || 0) * 3600 + Number(match[2]) * 60 + Number(match[3]), text: lines.slice(index + 1).join(' ').replace(/<[^>]*>/g, '') } : null; }).filter((cue): cue is {seconds: number; text: string} => Boolean(cue));
  return <div className="transcript-panel">{assets.length > 1 && <select aria-label="Transcript language or file" value={assetIndex} onChange={event => setAssetIndex(Number(event.target.value))}>{assets.map((a, i) => <option value={i} key={a.path}>{a.label}</option>)}</select>}{loading ? <p className="muted">Loading transcript…</p> : lesson.missing ? <p className="muted">Reconnect the lesson file to read its transcript.</p> : !text ? <div className="inline-empty"><FileText size={25} /><p>No transcript is available for this lesson.</p></div> : cues.length ? cues.map((cue, i) => <button className="transcript-cue" key={i} onClick={() => seek(cue.seconds)}><span>{clock(cue.seconds)}</span><p>{cue.text}</p></button>) : <pre>{text}</pre>}</div>;
}
function Resources({ lesson, fail }: { lesson: Lesson; fail: (error: unknown) => void }) {
  return <div className="resource-panel"><h3>Lesson files</h3><p className="muted small">Original files in your course folder.</p>{lesson.assets.map(asset => <div className="resource-file" key={asset.path}>{asset.type === 'ipynb' ? <Code2 size={19} /> : asset.type === 'mp4' ? <Play size={18} /> : <FileText size={19} />}<div><strong>{asset.label}</strong><small>{asset.type.toUpperCase()}</small><div className="resource-actions"><button className="text-button" disabled={lesson.missing} onClick={() => window.coursepath.openAsset(lesson.id, asset.path).catch(fail)}>Open <ExternalLink size={12} /></button><button className="text-button" disabled={lesson.missing} onClick={() => window.coursepath.revealAsset(lesson.id, asset.path).catch(fail)}>Show in Explorer</button></div></div></div>)}</div>;
}
