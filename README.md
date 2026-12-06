<p align="center">
  <img src="resources/branding/coursenest/wordmark.svg" width="380" alt="CourseNest" />
</p>

<h1 align="center">CourseNest</h1>
<p align="center"><strong>Your courses. Your pace.</strong></p>
<p align="center">An offline Windows desktop home for downloaded courses, lesson notes, and learning progress.</p>

CourseNest turns folders of course videos and readings into an organized learning library. Import a course or a collection, continue where you left off, take timestamped notes, and follow your progress in one focused workspace. Your files stay in their original folders, and your learning data stays on your computer.

**Current release:** v1.0.0 · **Platform:** Windows x64 · **Built with:** Electron, React, TypeScript, and SQLite

## Download and install

1. Open this repository's **Releases** section and choose **CourseNest v1.0.0**.
2. Download **`CourseNest-Setup-1.0.0-x64.exe`** from the release assets.
3. Run the installer, choose an installation folder, and finish the setup wizard.
4. Open CourseNest from the desktop or Start menu.
5. Choose **Import courses** to add your local course folders.

The installer includes the desktop runtime. You do not need Node.js, npm, an account, or an internet connection to use the installed app. Internet access is needed to download the installer.

This release targets **64-bit Windows**, with a Windows 11 inspired interface. It has been checked on Windows 11; macOS, Linux, ARM64, and 32-bit Windows packages are not provided. The v1.0.0 installer is unsigned, so Windows may display a publisher or reputation warning.

To check a downloaded installer's SHA-256 hash in PowerShell:

```powershell
Get-FileHash .\CourseNest-Setup-1.0.0-x64.exe -Algorithm SHA256
```

Compare the result with `CourseNest-Setup-1.0.0-x64.exe.sha256` from the same release. The checksum confirms that the two downloads agree; it is not a publisher signature.

## Screenshots

### Course library

![CourseNest library with course cards, collections, search, and a Continue studying panel](docs/images/library.png)

### Learning activity

![CourseNest activity dashboard with study time, completion totals, and daily playback activity](docs/images/activity.png)

Screenshots show a test library. Course media and training materials are not included with CourseNest.

## Features

| Feature | What you can do |
| --- | --- |
| Course library | Import one course or a parent folder containing multiple courses, browse collections, and search by course name. |
| Resume studying | Return to the next lesson or your saved video position. |
| Study workspace | Keep a module outline, lesson content, and Notes, Transcript, or Resources close together. |
| Video lessons | Play local videos with speed controls, subtitles, seeking, and fullscreen. |
| Reading lessons | Read HTML, Markdown, text, and PDFs; open office documents and notebooks in their associated applications. |
| Lesson notes | Write Markdown notes, preview them, and add clickable video timestamps. |
| Progress | Track actual watched video coverage and manually complete or uncheck lessons. |
| Learning activity | View study time, completed lessons, active days, streaks, and recent study over 14 days, 30 days, or all time. |
| File recovery | Rescan courses, reconnect moved folders, or locate individual renamed files while retaining notes. |
| Local backups | Export and restore a portable JSON catalog with progress, activity, and notes. |
| Appearance | Choose Light, Dark, or System mode and resize the workspace panels. |
| Offline storage | Keep the catalog and learning history in a local SQLite database. |

## Add your first courses

Choose **Import courses**, then select either a single course folder or a collection folder containing several courses. Review the preview and confirm the import.

CourseNest scans nested folders and uses numeric filenames to keep lessons in a natural order. Reimporting an existing folder refreshes its catalog without resetting progress.

Example layout:

```text
My Courses/
  01_Introduction_to_Programming/
    01_Getting_Started/
      01_Welcome.mp4
      01_Welcome.en.srt
      01_Welcome.en.txt
      02_Reading.html
    02_First_Project/
      01_Project_Guide.pdf
  02_Web_Development/
    01_Introduction.mp4
```

Import `My Courses` as a collection, or choose either individual course folder. Original files are referenced in place rather than copied into the app.

### Supported files

| Content | Extensions / behavior |
| --- | --- |
| Videos | `.mp4`, `.webm`, `.m4v`, `.mov`, `.ogv`; playback depends on the video and audio codecs. |
| Captions | Matching `.srt` and `.vtt` files, including language suffixes such as `.en.srt` or `.ar.srt`. SRT is converted to WebVTT in memory. |
| Transcripts | Matching `.txt` companions are grouped with their video. |
| Readings | `.html`, `.htm`, `.md`, `.txt`, and `.pdf` can be read in the workspace. |
| Other documents | `.docx`, `.pptx`, and `.ipynb` open in their associated desktop applications. |

HTML readings use a restricted offline reader. Scripts and remote resources are blocked, so interactive online labs and pages that require external services will not work in the reader. Resources can also be opened externally or revealed in File Explorer.

## Progress and notes

- Video position saves during playback, on pause, and when leaving a lesson.
- Videos automatically complete after **90% of actual watched content**. Seeking ahead does not add watched coverage, and rewatching the same section does not count it twice.
- Any lesson can be marked complete or incomplete manually. Section completion follows the state of its lessons.
- Course progress counts all lessons equally, including readings.
- Study time measures video playback, adjusted for playback speed. Reading time is not timed.
- Notes autosave after a short typing pause. A visible save status and retry action indicate whether saving succeeded.
- Add a video timestamp to a note and click it in Preview to return to that point in the video.

### Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `F` | Toggle focus mode while studying, outside text fields. |
| `Space` | Play or pause video when an editing field or another control is not focused. |
| `Ctrl+T` | Insert the current video timestamp into lesson notes. |
| `Escape` | Close a compact workspace drawer or dialog. |
| Arrow keys | Resize a panel when its divider is focused. |

## Manage course files

**Rescan** detects new files and retains unavailable lessons with their history. **Locate folder** reconnects a moved course that has the same internal layout. **Locate file** reconnects an individual renamed file inside its course folder. Case-only renames on Windows preserve the same lesson and progress.

Use the trash button on a course card to remove it from the library. After confirmation, CourseNest removes that course's catalog entry, progress, notes, and detailed sessions. Original course files and total study time are kept. A safety backup is written before removal.

## Storage and backups

The default profile is `%APPDATA%\Coursepath`. The historical folder name is retained so existing users keep their learning data after the CourseNest rename. Open **Settings & backup** to see the actual location and open it in Explorer.

| Local file or folder | Contents |
| --- | --- |
| `coursepath.sqlite` | Course catalog, lesson progress, notes, activity, and study sessions. |
| `preferences.json` | Appearance, playback preferences, and the last export date. |
| `backups/` | Safety snapshots created before restores and course removal. |

**Export backup** creates a portable JSON backup of the catalog, course paths, progress, notes, and activity. Media files and appearance preferences are not included. Backups contain your notes and local paths in readable JSON.

**Restore backup** validates the file and asks for confirmation before merging. Conflicting IDs are rejected, and the merge is atomic. Matching courses keep their current folder and reconnected file paths while receiving the backup's progress and notes. Courses absent from the backup remain in the library. A safety snapshot is saved first.

To move to another computer:

1. Export a backup on the original computer.
2. Copy your course folders separately.
3. Install CourseNest on the new computer and restore the backup.
4. Use **Locate folder** for courses whose paths have changed.

## Privacy and security

CourseNest uses local storage and has no account system or cloud synchronization. The app blocks remote network requests from its learning workspace. External applications opened from Resources follow their own network and privacy settings.

The renderer runs with Node.js integration disabled, context isolation enabled, and sandboxing enabled. File access is checked against the selected course and resolved folder boundaries. External file opening checks the resolved file type. Imported HTML runs in a restricted frame with scripts disabled.

CourseNest organizes files you already have. It does not download courses, connect to a learning platform account, or synchronize online quiz, lab, or certificate completion. It is an independent app and is not affiliated with IBM or Coursera.

## Build from source

Use **Windows x64**, **Node.js 24** (recommended), and npm. The minimum Node.js version is 22.12. Build tools and the Electron runtime require internet access during initial dependency installation.

From the repository folder:

```powershell
npm ci
npm run build
npm test
node node_modules/electron/cli.js . --data-dir=.dev-profile
```

The last command runs this checkout directly with a separate development profile. It avoids using an existing installed copy or your normal learner profile. Close that development window before rebuilding.

`npm start` prefers a detected local installation; if none exists, it launches the compiled checkout. For reliable source development, use the direct Electron command above.

### Build a Windows installer

```powershell
npm run setup
npm run verify:setup
```

The installer is written to `release/CourseNest-Setup-1.0.0-x64.exe`. The verification command checks packaged contents and archive integrity, then writes an SHA-256 file. The installer includes the runtime and compiled app, excluding course media and local learner data.

To choose another output directory:

```powershell
npm run setup -- --output "C:\CourseNest-Build"
node scripts/verify-installer.cjs "C:\CourseNest-Build\CourseNest-Setup-1.0.0-x64.exe"
```

`npm run package` produces an unpacked application under `release/win-unpacked/`. Keep that entire folder together when running `CourseNest.exe` from it.

### Checks and dependency configuration

`npm test` covers scanning, progress persistence, watched coverage, backup validation, atomic restore, file recovery, course removal, and safe file resolution/opening.

The optional `npm run smoke` and `npm run smoke:ui` checks currently require the original 14-course IBM collection in the checkout's parent directory. They are environment-specific integration checks, not part of the general source setup. They use disposable profiles under `.test-data/` and can update a detected legacy local installation. `smoke:ui` also saves screenshots.

The npm overrides select patched ASAR, tar, and minimatch dependencies. `.npmrc` omits automatically installed peer packages so the unused Squirrel installer and its obsolete dependencies are excluded from the NSIS build. Keep this file and `package-lock.json` when installing dependencies.

### Project layout

```text
src/main/          Electron window, IPC, file access, backups, and settings
src/preload/       Restricted API exposed to the renderer
src/renderer/      React interface and styles
src/database/      SQLite persistence and restore transactions
src/library/       Course scanning and path matching
src/progress/      Watched-coverage calculations
src/shared/        Shared types and presentation helpers
resources/         App icons and CourseNest branding
scripts/           Build, package, verification, and local tooling
tests/             Node.js regression tests
docs/              Screenshots, release notes, and GitHub upload instructions
```

## Help and feedback

If a video does not play, check its codec support and try opening the file in its default application. For missing lessons, use Rescan, Locate folder, or Locate file. Check that a folder is writable if progress or backup saving fails.

When reporting a bug through this repository's Issues section, include your Windows version, CourseNest version, reproduction steps, and the relevant error message. Remove personal notes and local paths from shared logs or screenshots.

See [CHANGELOG.md](CHANGELOG.md) for release history and [the GitHub upload guide](docs/GITHUB-UPLOAD.md) for repository and release publishing instructions.

## License

A project license has not been selected yet. No third-party course content is distributed with this repository or its installer.
