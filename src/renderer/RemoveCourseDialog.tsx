import { useEffect, useRef, useState } from 'react';
import { RefreshCw, Trash2 } from 'lucide-react';
import type { Course } from '../shared/types';

export function RemoveCourseDialog({ course, close, confirm }: { course: Course; close: () => void; confirm: () => Promise<void> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { const element = dialog.current!; element.showModal(); return () => element.close(); }, []);
  async function remove() {
    setBusy(true); setError('');
    try { await confirm(); } catch (error) {
      setError(error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': Error: /, '') : String(error));
      setBusy(false);
    }
  }
  return <dialog ref={dialog} className="import-modal remove-course-dialog" aria-labelledby="remove-course-title" aria-describedby="remove-course-description" onCancel={event => { event.preventDefault(); if (!busy) close(); }}>
    <div className="dialog-body">
      <span className="dialog-icon remove-icon"><Trash2 size={24} /></span>
      <h2 id="remove-course-title">Remove this course?</h2>
      <p className="remove-course-name">{course.name}</p>
      <p id="remove-course-description">This removes the course, its saved progress, and its notes from your library. Your course files stay on disk.</p>
      <p className="removal-backup-note">A safety backup is saved first. You can restore it from Settings & backup. Your total study time is kept.</p>
      {error && <p className="removal-error" role="alert">{error}</p>}
      <div className="modal-actions">
        <button autoFocus className="button" disabled={busy} onClick={close}>Keep course</button>
        <button className="button danger" disabled={busy} onClick={remove}>{busy ? <RefreshCw size={16} className="spin" /> : <Trash2 size={16} />}{busy ? 'Removing…' : 'Remove course'}</button>
      </div>
    </div>
  </dialog>;
}
