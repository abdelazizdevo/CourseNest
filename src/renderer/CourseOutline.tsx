import { useLayoutEffect, useRef, useState } from 'react';
import { Check, CheckCircle2, ChevronRight, FileText, Play, Code2, Circle } from 'lucide-react';
import type { Course } from '../shared/types';
import { clock } from './Player';
import { watchedSeconds } from '../progress/coverage';

export function CourseOutline({ course, activeLessonId, onSelect }: {
  course: Course;
  activeLessonId: string;
  onSelect: (id: string) => void;
}) {
  const activeGroup = course.lessons.find(lesson => lesson.id === activeLessonId)?.groupPath ?? null;
  const [expandedGroup, setExpandedGroup] = useState<string | null>(activeGroup);
  const panel = useRef<HTMLElement>(null);
  const selectedButton = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    setExpandedGroup(activeGroup);
  }, [course.id, activeLessonId]);

  useLayoutEffect(() => {
    const container = panel.current;
    const selected = selectedButton.current;
    if (!container || !selected || expandedGroup !== activeGroup) return;
    const bounds = container.getBoundingClientRect();
    const button = selected.getBoundingClientRect();
    const headerHeight = container.querySelector('.outline-header')?.clientHeight ?? 0;
    if (button.top < bounds.top + headerHeight) container.scrollTop += button.top - bounds.top - headerHeight - 8;
    else if (button.bottom > bounds.bottom) container.scrollTop += button.bottom - bounds.bottom + 8;
  }, [activeLessonId, expandedGroup]);

  return <aside className="outline-panel" ref={panel}>
    <div className="outline-header"><h3>Course content</h3><span>{course.lessons.length} lessons</span></div>
    {[...new Set(course.lessons.map(lesson => lesson.groupPath))].map(group => {
      const lessons = course.lessons.filter(lesson => lesson.groupPath === group);
      const completed = lessons.filter(lesson => lesson.completed).length;
      const sectionComplete = completed === lessons.length;
      return <details key={group} open={expandedGroup === group} className={sectionComplete ? 'section-complete' : ''}>
        <summary onClick={event => {
          event.preventDefault();
          setExpandedGroup(current => current === group ? null : group);
        }}>
          <ChevronRight size={16} />
          <span>{group}</span>
          {sectionComplete && <span className="section-status" aria-label="Section completed"><CheckCircle2 size={15} /></span>}
          <small>{completed}/{lessons.length}</small>
        </summary>
        <div>{lessons.map(lesson => <button
          key={lesson.id}
          data-lesson-id={lesson.id}
          ref={lesson.id === activeLessonId ? selectedButton : undefined}
          aria-current={lesson.id === activeLessonId ? 'true' : undefined}
          className={`outline-lesson ${lesson.id === activeLessonId ? 'current' : ''} ${lesson.missing ? 'missing' : ''}`}
          onClick={() => onSelect(lesson.id)}>
          {lesson.kind === 'video' ? <Play size={16} /> : lesson.assets[0]?.type === 'ipynb' ? <Code2 size={17} /> : <FileText size={17} />}
          <span>{lesson.title}<small>{lesson.missing ? 'File unavailable' : lesson.kind === 'video' ? lesson.duration ? clock(lesson.duration) : 'Video' : 'Reading'}</small></span>
          {lesson.missing ? <span className="missing-badge">Missing</span> : lesson.completed ? <span className="lesson-check" aria-label="Completed"><Check size={12} /></span> : lesson.position > 0 || lesson.intervals.length ? <svg className="watch-ring" viewBox="0 0 24 24" aria-label="Partially watched"><circle cx="12" cy="12" r="9" className="ring-track" /><circle cx="12" cy="12" r="9" pathLength="100" strokeDasharray={`${Math.max(5, Math.min(100, lesson.duration ? watchedSeconds(lesson.intervals) / lesson.duration * 100 : 5))} 100`} /></svg> : <Circle className="not-started" size={20} aria-label="Not started" />}
        </button>)}</div>
      </details>;
    })}
  </aside>;
}
