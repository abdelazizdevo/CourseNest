# Changelog

## [1.0.0] - 2026-12-06

First CourseNest release for Windows x64.

### Added

- Course and collection imports with naturally ordered lesson outlines.
- A searchable library, course progress, and Continue studying.
- Local video playback, captions, transcripts, and document resources.
- HTML, Markdown, plain-text, and PDF reading views.
- Autosaved Markdown notes with clickable video timestamps.
- Completion based on actual watched coverage, with manual completion controls.
- A learning activity dashboard and recent study history.
- Rescanning, moved-folder recovery, and individual file reconnection.
- Course removal with a safety backup while retaining original media files.
- Portable JSON export and restore, Light/Dark/System appearance, and playback preferences.
- CourseNest book-and-nest branding and Windows app icons.
- A Windows x64 NSIS setup installer with desktop and Start menu shortcuts.

### Reliability and security

- Reject malformed backup fields, invalid paths, inconsistent assets, and invalid session history.
- Prevent lesson ID collisions from overwriting unrelated course data.
- Restore courses, progress, activity, and sessions in one database transaction.
- Preserve current folder locations and reconnected file paths when restoring older backups.
- Preserve lesson IDs, completion, and notes after Windows case-only file renames.
- Check resolved course file types before opening files externally.
- Update vulnerable build dependencies and exclude the unused Squirrel peer packager.

### Release validation

- 20 automated tests passed.
- Electron integration and UI checks passed against a test library of 14 courses and 548 lessons.
- The packaged app passed those integration checks.
- Windows installer contents and archive integrity were verified.
- The configured NSIS dependency graph reported zero npm audit findings during release preparation.

### Limitations

- Windows x64 package only; the installer is unsigned.
- Video playback depends on codec support.
- Reading time is not measured in activity totals.
- Course media must be supplied and backed up separately.
- No cloud synchronization, course downloading, or online assessment completion tracking.
