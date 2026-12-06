import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { ExternalLink, FileText, AlertCircle, Check, Pause, Play, RotateCcw, RotateCw, Maximize, FolderOpen, Plus, RefreshCw, Volume2, VolumeX } from 'lucide-react';
import type { Lesson, ProgressUpdate, Interval, Preferences } from '../shared/types';
import { watchedSeconds } from '../progress/coverage';
import { Markdown } from './Markdown';

export function mediaURL(lesson: Lesson, index: number) { return `course-media://media/${lesson.id}/${index}`; }
export function clock(seconds: number) { const value = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0)); return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')}`; }
type Save = (update: ProgressUpdate) => Promise<Lesson>;
type Fail = (error: unknown) => void;

export function VideoPlayer({ lesson, save, fail, preferences, playerRef, onTime }: {
  lesson: Lesson; save: Save; fail: Fail; preferences: Preferences; playerRef: RefObject<HTMLVideoElement | null>; onTime: (time: number) => void;
}) {
  const video = useRef<HTMLVideoElement>(null); const stage = useRef<HTMLDivElement>(null);
  const disposed = useRef(false); const previous = useRef<{ time: number; wall: number } | null>(null);
  const pending = useRef<Interval | null>(null); const study = useRef(0); const lastSave = useRef(Date.now());
  const initialPosition = useRef(lesson.position); const [error, setError] = useState(false);
  const saveRef = useRef(save); saveRef.current = save;
  const [speed, setSpeed] = useState(preferences.playbackSpeed); const [playing, setPlaying] = useState(false);
  const [volume, setVolume] = useState(1); const [muted, setMuted] = useState(false);
  const [time, setTime] = useState(lesson.position); const [duration, setDuration] = useState(lesson.duration);
  const tracks = lesson.assets.map((asset, index) => ({ ...asset, index })).filter(a => ['srt', 'vtt'].includes(a.type));
  const [track, setTrack] = useState(preferences.autoSubtitles ? tracks[0]?.index ?? -1 : -1);
  function flush(el = video.current) {
    if (!el || !Number.isFinite(el.duration)) return;
    const interval = pending.current; const seconds = study.current;
    pending.current = null; study.current = 0; lastSave.current = Date.now();
    void saveRef.current({ lessonId: lesson.id, position: el.currentTime, duration: el.duration, ...(interval ? { interval } : {}), studySeconds: seconds }).catch(fail);
  }
  function sample(el = video.current, final = false) {
    if (!el || disposed.current) return;
    const now = performance.now(); const old = previous.current;
    if (old && (!el.paused || final) && !el.seeking) {
      const wallDelta = (now - old.wall) / 1000; const delta = el.currentTime - old.time;
      if (delta > 0 && wallDelta < 3 && delta <= wallDelta * el.playbackRate + 0.7) {
        if (!pending.current) pending.current = [old.time, el.currentTime]; else pending.current[1] = el.currentTime;
        study.current += Math.min(wallDelta, delta / el.playbackRate);
      } else if (pending.current) flush(el);
    }
    previous.current = !el.paused && !el.seeking ? { time: el.currentTime, wall: now } : null;
    if (Date.now() - lastSave.current >= 5000) flush(el);
  }
  useEffect(() => {
    const el = video.current;
    if (el) for (let i = 0; i < el.textTracks.length; i++) el.textTracks[i].mode = i === tracks.findIndex(t => t.index === track) ? 'showing' : 'disabled';
  }, [track]);
  useEffect(() => {
    const el = video.current;
    if (!el) return;
    const positionCaptions = () => {
      for (const textTrack of Array.from(el.textTracks)) for (const cue of Array.from(textTrack.cues ?? [])) {
        if (cue instanceof VTTCue && cue.line !== -4) cue.line = -4;
      }
    };
    const elements = [...el.querySelectorAll('track')]; const textTracks = Array.from(el.textTracks);
    elements.forEach(element => element.addEventListener('load', positionCaptions));
    textTracks.forEach(textTrack => textTrack.addEventListener('cuechange', positionCaptions));
    positionCaptions();
    return () => { elements.forEach(element => element.removeEventListener('load', positionCaptions)); textTracks.forEach(textTrack => textTrack.removeEventListener('cuechange', positionCaptions)); };
  }, []);
  useLayoutEffect(() => {
    const el = video.current; playerRef.current = el; disposed.current = false;
    if (el) el.playbackRate = speed;
    const unload = () => { sample(el, true); flush(el); };
    window.addEventListener('beforeunload', unload); window.addEventListener('coursepath-flush', unload);
    return () => {
      sample(el, true); flush(el); disposed.current = true; previous.current = null; playerRef.current = null;
      if (el) { el.pause(); el.removeAttribute('src'); el.querySelectorAll('track').forEach(t => t.removeAttribute('src')); el.load(); }
      window.removeEventListener('beforeunload', unload); window.removeEventListener('coursepath-flush', unload);
    };
  }, []);
  function seek(value: number) { if (video.current && Number.isFinite(video.current.duration)) video.current.currentTime = Math.max(0, Math.min(value, video.current.duration)); }
  const coverage = duration ? Math.min(100, Math.round(watchedSeconds(lesson.intervals) / duration * 100)) : 0;
  return <div className="player-wrap">
    <div className="video-stage" ref={stage}>
      <video ref={video} src={mediaURL(lesson, 0)} playsInline preload="metadata" crossOrigin="anonymous" aria-label={lesson.title}
        onClick={() => { const el = video.current!; if (el.paused) void el.play().catch(fail); else el.pause(); }}
        onLoadedMetadata={() => { const el = video.current!; setDuration(el.duration); el.currentTime = Math.min(initialPosition.current, Math.max(0, el.duration - 0.2)); el.playbackRate = speed; void saveRef.current({ lessonId: lesson.id, duration: el.duration }).catch(fail); }}
        onVolumeChange={() => { if (video.current) { setVolume(video.current.volume); setMuted(video.current.muted); } }}
        onPlay={() => { setPlaying(true); previous.current = { time: video.current!.currentTime, wall: performance.now() }; }}
        onTimeUpdate={() => { sample(); const value = video.current!.currentTime; setTime(value); onTime(value); }}
        onSeeking={() => { if (!disposed.current) flush(); previous.current = null; }}
        onSeeked={() => { previous.current = { time: video.current!.currentTime, wall: performance.now() }; }}
        onPause={() => { if (disposed.current) return; setPlaying(false); sample(video.current, true); flush(); previous.current = null; }}
        onEnded={() => { if (disposed.current) return; setPlaying(false); sample(video.current, true); flush(); previous.current = null; }}
        onError={() => { if (!disposed.current) setError(true); }}>
        {tracks.map(t => <track key={t.index} src={mediaURL(lesson, t.index)} kind="subtitles" label={t.label.includes('.ar.') ? 'Arabic' : t.label} srcLang={t.label.includes('.ar.') ? 'ar' : 'und'} default={t.index === track} onLoad={event => { const cues = event.currentTarget.track.cues; if (cues) for (const cue of Array.from(cues)) if (cue instanceof VTTCue) cue.line = -4; }} />)}
      </video>
      {!playing && !error && <button className="center-play" aria-label="Play video" onClick={() => void video.current?.play().catch(fail)}><Play size={27} fill="currentColor" /></button>}
      {error && <div className="player-error"><AlertCircle size={30} /><h3>This video couldn’t be played</h3><p>The file may have moved or use an unsupported codec.</p><button className="button" onClick={() => window.coursepath.openAsset(lesson.id, lesson.relativePath).catch(fail)}><ExternalLink size={16} /> Open in default player</button></div>}
      <div className="transport">
        <button aria-label={playing ? 'Pause video' : 'Play video'} onClick={() => { const el = video.current!; if (el.paused) void el.play().catch(fail); else el.pause(); }}>{playing ? <Pause size={19} fill="currentColor" /> : <Play size={19} fill="currentColor" />}</button>
        <button aria-label="Back 10 seconds" onClick={() => seek(time - 10)}><RotateCcw size={18} /><small>10</small></button>
        <button aria-label="Forward 10 seconds" onClick={() => seek(time + 10)}><RotateCw size={18} /><small>10</small></button>
        <span className="playback-time">{clock(time)} <span>/ {clock(duration)}</span></span>
        <div className="seek-control"><div className="coverage-track" aria-hidden="true">{lesson.intervals.map(([a, b], i) => <i key={i} style={{ left: `${a / (duration || 1) * 100}%`, width: `${(b - a) / (duration || 1) * 100}%` }} />)}<span className="playhead" style={{ left: `${time / (duration || 1) * 100}%` }} /></div><input aria-label="Playback position" type="range" min="0" max={duration || 1} step="0.1" value={Math.min(time, duration || 1)} onChange={e => seek(Number(e.target.value))} /></div>
        <button aria-label={muted || volume === 0 ? "Unmute video" : "Mute video"} onClick={() => { if (video.current) video.current.muted = !video.current.muted; }}>{muted || volume === 0 ? <VolumeX size={18} /> : <Volume2 size={18} />}</button>
        <input className="volume-slider" type="range" aria-label="Volume" min="0" max="1" step="0.05" value={muted ? 0 : volume} onChange={event => { if (video.current) { video.current.volume = Number(event.target.value); video.current.muted = false; } }} />
        <select aria-label="Playback speed" value={speed} onChange={e => { const rate = Number(e.target.value); setSpeed(rate); if (video.current) video.current.playbackRate = rate; }}>{[0.75, 1, 1.25, 1.5, 1.75, 2].map(rate => <option key={rate} value={rate}>{rate}×</option>)}</select>
        {tracks.length > 0 && <select aria-label="Subtitles" className="subtitle-select" value={track} onChange={e => setTrack(Number(e.target.value))}><option value={-1}>CC Off</option>{tracks.map(t => <option key={t.index} value={t.index}>{t.label.includes('.ar.') ? 'Arabic' : t.label}</option>)}</select>}
        <button aria-label="Full screen" onClick={() => { if (document.fullscreenElement) void document.exitFullscreen().catch(fail); else void stage.current?.requestFullscreen().catch(fail); }}><Maximize size={18} /></button>
      </div>
    </div>
    <div className="player-meta"><span className="status-chip">{coverage}% watched · 90% completes</span><span className="muted">Blue segments show watched content</span></div>
  </div>;
}

export function Reader({ lesson, fail, dark }: { lesson: Lesson; fail: Fail; dark: boolean }) {
  const [content, setContent] = useState<string | null>(null); const [error, setError] = useState(false); const [fontSize, setFontSize] = useState(17);
  const ext = lesson.assets[0]?.type ?? '';
  useEffect(() => {
    let active = true;
    if (['html', 'htm', 'md', 'txt'].includes(ext)) window.coursepath.text(lesson.id, lesson.relativePath).then(text => { if (active) setContent(text); }).catch(e => { if (active) { setError(true); fail(e); } });
    return () => { active = false; };
  }, [lesson.id]);
  if (!['html', 'htm', 'md', 'txt', 'pdf'].includes(ext)) return <div className="document-placeholder"><span className="file-symbol"><FileText size={32} /></span><span className="eyebrow">{ext.toUpperCase()} RESOURCE</span><h2>{lesson.title}</h2><p>Use your preferred application to work through this resource. Your notes and progress stay here.</p><div className="button-row"><button className="button primary" onClick={() => window.coursepath.openAsset(lesson.id, lesson.relativePath).catch(fail)}><ExternalLink size={16} /> Open in default app</button><button className="button" onClick={() => window.coursepath.revealAsset(lesson.id, lesson.relativePath).catch(fail)}><FolderOpen size={16} /> Show in Explorer</button></div></div>;
  const toolbar = <div className="reader-toolbar"><span>{ext === 'pdf' ? 'PDF document' : ext === 'md' ? 'Markdown reading' : ext === 'txt' ? 'Text reading' : 'HTML reading'}</span><div className="button-row">{ext !== 'pdf' && <><button className="icon-button text-size" aria-label="Decrease reading text size" disabled={fontSize <= 14} onClick={() => setFontSize(s => s - 1)}>A−</button><button className="icon-button text-size" aria-label="Increase reading text size" disabled={fontSize >= 24} onClick={() => setFontSize(s => s + 1)}>A+</button><span className="toolbar-divider" /></>}<button className="text-button" onClick={() => window.coursepath.openAsset(lesson.id, lesson.relativePath).catch(fail)}>Open externally <ExternalLink size={14} /></button></div></div>;
  if (ext === 'pdf') return <div className="reader">{toolbar}<iframe className="reading-frame pdf-frame" title={lesson.title} src={mediaURL(lesson, 0)} /></div>;
  if (content === null) return <div className="document-placeholder">{error ? <><AlertCircle size={28} /><h2>Reading unavailable</h2><p>Reconnect the course folder or open another lesson.</p></> : <><RefreshCw className="spin" size={24} /><p>Opening reading…</p></>}</div>;
  if (ext === 'html' || ext === 'htm') {
    const doc = new DOMParser().parseFromString(content, 'text/html');
    doc.querySelectorAll('script,iframe,object,embed,form,base,link,meta,style').forEach(el => el.remove());
    doc.querySelectorAll('*').forEach(el => { for (const attr of [...el.attributes]) if (/^on/i.test(attr.name) || ['srcdoc', 'href', 'action', 'formaction', 'style', 'background'].includes(attr.name.toLowerCase())) el.removeAttribute(attr.name); });
    const html = `<html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'"><style>:root{color-scheme:${dark ? 'dark' : 'light'}}body{font:${fontSize}px/1.85 'Segoe UI',sans-serif;color:${dark ? '#DCE2ED' : '#344054'};background:${dark ? '#1D2330' : '#FFFFFF'};padding:32px 36px;max-width:65ch;margin:auto;overflow-wrap:anywhere}h1,h2,h3{line-height:1.3;color:${dark ? '#F3F5F8' : '#101828'};font-weight:600}h1{font-size:2em}h2{margin-top:1.8em}pre{background:${dark ? '#171C26' : '#F3F5F8'};padding:20px;border-radius:8px;overflow:auto}code{font-family:Consolas,monospace}pre,code{white-space:pre-wrap}table{border-collapse:collapse;max-width:100%}td,th{border:1px solid #98A2B3;padding:8px}img{max-width:100%;height:auto}a{color:#4263BB;text-decoration:underline}</style></head><body>${doc.body.innerHTML}</body></html>`;
    return <div className="reader">{toolbar}<iframe className="reading-frame" title={lesson.title} sandbox="allow-same-origin" srcDoc={html} /></div>;
  }
  return <div className="reader">{toolbar}<article className="reading-article" style={{ fontSize }}>{ext === 'md' ? <Markdown text={content} /> : <pre className="plain-reading">{content}</pre>}</article></div>;
}

export function LessonNotes({ lesson, save, fail, currentTime, seek }: { lesson: Lesson; save: Save; fail: Fail; currentTime: number; seek: (time: number) => void }) {
  const [notes, setNotes] = useState(lesson.notes); const [status, setStatus] = useState<'saved' | 'saving' | 'error'>('saved'); const [preview, setPreview] = useState(false);
  const draft = useRef(lesson.notes); const persisted = useRef(lesson.notes); const inFlight = useRef<string | null>(null); const textarea = useRef<HTMLTextAreaElement>(null);
  const saveRef = useRef(save); saveRef.current = save;
  const timeRef = useRef(currentTime); timeRef.current = currentTime;
  function persist() {
    const text = draft.current;
    if (text === persisted.current || text === inFlight.current) return;
    inFlight.current = text; setStatus('saving');
    void saveRef.current({ lessonId: lesson.id, notes: text }).then(() => { persisted.current = text; if (draft.current === text) setStatus('saved'); }).catch(e => { setStatus('error'); fail(e); }).finally(() => { if (inFlight.current === text) inFlight.current = null; });
  }
  function insertTimestamp() {
    const element = textarea.current; const start = element?.selectionStart ?? draft.current.length; const end = element?.selectionEnd ?? start;
    const stamp = `[${clock(timeRef.current)}] `; const text = draft.current.slice(0, start) + stamp + draft.current.slice(end);
    draft.current = text; setNotes(text); setStatus('saving'); setPreview(false);
    requestAnimationFrame(() => { textarea.current?.focus(); textarea.current?.setSelectionRange(start + stamp.length, start + stamp.length); });
  }
  useEffect(() => { const timer = setTimeout(persist, 600); return () => clearTimeout(timer); }, [notes]);
  useEffect(() => {
    const timestamp = (event: KeyboardEvent) => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 't' && lesson.kind === 'video') { event.preventDefault(); insertTimestamp(); } };
    window.addEventListener('beforeunload', persist); window.addEventListener('coursepath-flush', persist); window.addEventListener('keydown', timestamp);
    return () => { persist(); window.removeEventListener('beforeunload', persist); window.removeEventListener('coursepath-flush', persist); window.removeEventListener('keydown', timestamp); };
  }, []);
  return <div className="notes"><div className="notes-heading"><h3>Lesson notes</h3><span className={`save-status ${status}`} role="status">{status === 'saved' ? <><Check size={13} /> Saved</> : status === 'saving' ? 'Saving…' : <button onClick={persist}>Retry save</button>}</span></div>
    <div className="notes-tools"><div className="segmented small-segment"><button aria-pressed={!preview} onClick={() => setPreview(false)}>Write</button><button aria-pressed={preview} onClick={() => setPreview(true)}>Preview</button></div>{lesson.kind === 'video' && <button className="button compact timestamp-insert" title="Insert timestamp (Ctrl+T)" onClick={insertTimestamp}><Plus size={14} />{clock(currentTime)}</button>}</div>
    {preview ? <div className="notes-preview">{notes ? <Markdown text={notes} seek={seek} /> : <p className="muted">Your notes will appear here.</p>}</div> : <textarea ref={textarea} aria-label="Lesson notes" value={notes} maxLength={100000} onChange={e => { draft.current = e.target.value; setNotes(e.target.value); setStatus('saving'); }} placeholder={'What would you like to remember?\n\nUse # headings, **bold**, and - lists.'} />}
    <p className="notes-hint">Markdown supported · Saved on this device</p>
  </div>;
}
