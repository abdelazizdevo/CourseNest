import { useMemo, useState } from 'react';
import { ArrowUpRight, Clock3, FileText, Play, Activity as ActivityIcon } from 'lucide-react';
import type { Course, Lesson, Library } from '../shared/types';
import { coursePercent, isComplete, localDate, nextLesson, studyTime } from '../shared/presentation';

export function Activity({ library, openCourse }: { library: Library; openCourse: (course: Course, lesson?: Lesson) => void }) {
  const [range, setRange] = useState<14 | 30 | 'all'>(14);
  const data = useMemo(() => {
    const today = new Date(); today.setHours(12, 0, 0, 0);
    const start = new Date(today);
    if (range === 'all' && library.activity.length) start.setTime(new Date(`${library.activity[0].date}T12:00:00`).getTime()); else start.setDate(today.getDate() - (range === 'all' ? 14 : range) + 1);
    const from = localDate(start); const to = localDate(today); const activity = library.activity.filter(d => d.date >= from && d.date <= to && d.seconds > 0);
    const total = activity.reduce((sum, day) => sum + day.seconds, 0);
    const complete = library.courses.flatMap(c => c.lessons).filter(l => l.completed && (range === 'all' || (l.completedAt && localDate(new Date(l.completedAt)) >= from && localDate(new Date(l.completedAt)) <= to)));
    let longest = 0; let streak = 0; let previous = '';
    for (const day of [...activity].sort((a, b) => a.date.localeCompare(b.date))) {
      const yesterday = new Date(`${day.date}T12:00:00`); yesterday.setDate(yesterday.getDate() - 1);
      streak = localDate(yesterday) === previous ? streak + 1 : 1; longest = Math.max(longest, streak); previous = day.date;
    }
    const days = Math.max(1, Math.round((today.getTime() - start.getTime()) / 86400000) + 1);
    const bucket = Math.max(1, Math.ceil(days / 45));
    const bars = Array.from({ length: Math.ceil(days / bucket) }, (_, index) => {
      const date = new Date(start); date.setDate(date.getDate() + index * bucket); const dateEnd = new Date(date); dateEnd.setDate(Math.min(dateEnd.getDate() + bucket - 1, dateEnd.getDate() + days - index * bucket - 1));
      const key = localDate(date); const endKey = localDate(dateEnd);
      const seconds = activity.filter(d => d.date >= key && d.date <= endKey).reduce((sum, d) => sum + d.seconds, 0);
      const count = complete.filter(l => l.completedAt && localDate(new Date(l.completedAt)) >= key && localDate(new Date(l.completedAt)) <= endKey).length;
      return { date: key, seconds, count, label: date.toLocaleDateString('en', { month: 'short', day: 'numeric' }) + (bucket > 1 ? ` – ${dateEnd.toLocaleDateString('en', { month: 'short', day: 'numeric' })}` : '') };
    });
    return { total, complete, active: activity.length, longest, bars, days, bucket };
  }, [library, range]);
  const maxMinutes = Math.max(30, Math.ceil(Math.max(...data.bars.map(b => b.seconds / 60)) / 30) * 30);
  const recent = [...(library.sessions ?? [])].filter(s => s.seconds > 0).sort((a, b) => b.endedAt.localeCompare(a.endedAt)).slice(0, 6);
  const inProgress = library.courses.filter(c => !isComplete(c) && c.lessons.some(l => l.lastStudied || l.completed));
  return <>
    <header className="page-header"><div><span className="eyebrow">YOUR LEARNING RHYTHM</span><h1>Learning activity</h1><p>A clear view of the time you’ve put in.</p></div><div className="segmented" aria-label="Activity date range">{([14, 30, 'all'] as const).map(value => <button key={value} aria-pressed={range === value} onClick={() => setRange(value)}>{value === 'all' ? 'All time' : `${value} days`}</button>)}</div></header>
    <div className="activity-kpis"><section className="panel kpi"><span>Study time</span><strong>{studyTime(data.total)}</strong><p>{data.active ? `${studyTime(data.total / data.active)} average per active day` : 'Your next lesson starts the clock'}</p></section><section className="panel kpi"><span>Lessons completed</span><strong>{data.complete.length}</strong><p>{data.complete.filter(l => l.kind === 'video').length} videos · {data.complete.filter(l => l.kind === 'reading').length} readings</p><span className="metric-help" title="Date ranges use completion dates recorded by this version. Choose All time to include earlier completions.">Recorded completion dates</span></section><section className="panel kpi"><span>Active days</span><strong>{data.active}<small> of {data.days}</small></strong><p>Longest streak: {data.longest} {data.longest === 1 ? 'day' : 'days'}</p></section></div>
    <section className="panel chart-panel"><div className="section-heading"><h2>{data.bucket > 1 ? 'Study time over time' : 'Daily study time'}</h2><span className="muted small"><span className="legend-dot" />Video playback time</span></div><div className="study-chart"><div className="chart-axis">{[maxMinutes, maxMinutes * 2 / 3, maxMinutes / 3, 0].map(n => <span key={n}>{Math.round(n)}m</span>)}</div><div className="chart-plot"><div className="chart-grid" aria-hidden="true"><i /><i /><i /><i /></div><div className="chart-bars">{data.bars.map((bar, i) => <div className="chart-column" key={bar.date}><button className={`chart-bar ${bar.date === localDate(new Date()) ? 'today' : ''}`} style={{ height: `${Math.max(bar.seconds ? 2 : 0.6, bar.seconds / 60 / maxMinutes * 100)}%` }} aria-label={`${bar.label}: ${studyTime(bar.seconds)}, ${bar.count} lessons completed`}><span className="chart-tooltip">{bar.label} · {studyTime(bar.seconds)} · {bar.count} lessons</span></button><span className="chart-label">{i % Math.ceil(data.bars.length / 8) === 0 || i === data.bars.length - 1 ? bar.label : ''}</span></div>)}</div></div></div>{!data.total && <p className="chart-empty">Watch a lesson to start building your learning history.</p>}</section>
    <div className="activity-bottom"><section className="panel"><div className="section-heading"><h2>Recent study</h2><span className="muted small">By lesson and day</span></div><div className="recent-list">{recent.map(session => {
      const course = library.courses.find(c => c.id === session.courseId); const lesson = course?.lessons.find(l => l.id === session.lessonId);
      return course && lesson ? <button key={`${session.startedAt}:${session.lessonId}`} onClick={() => openCourse(course, lesson)}>{lesson.kind === 'video' ? <Play size={17} /> : <FileText size={17} />}<span><strong>{lesson.title}</strong><small>{new Date(session.endedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} · {course.name}</small></span><span className="session-time">{studyTime(session.seconds)}</span></button> : null;
    })}{!recent.length && <div className="inline-empty"><Clock3 size={25} /><p>Your study sessions will appear here as you watch.</p></div>}</div></section><section className="panel"><div className="section-heading"><h2>Courses in progress</h2><span className="count-badge">{inProgress.length}</span></div><div className="active-courses">{inProgress.slice(0, 5).map(course => <div key={course.id}><div><strong>{course.name}</strong><button className="text-button" onClick={() => openCourse(course, nextLesson(course))}>Resume <ArrowUpRight size={14} /></button></div><div className="progress-line"><div className="progress-track"><span style={{ width: `${coursePercent(course)}%` }} /></div><small>{coursePercent(course)}%</small></div></div>)}{!inProgress.length && <div className="inline-empty"><ActivityIcon size={25} /><p>Start a course and pick up where you left off.</p></div>}</div></section></div>
  </>;
}
