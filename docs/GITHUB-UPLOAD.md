# Publish CourseNest v1.0.0 on GitHub

This guide publishes the source repository and the downloadable Windows installer. The local release bundle is prepared separately from your working files and learner data. Nothing is published automatically.

## Prepared files

The release bundle is at `release/github-v1.0.0/`:

```text
github-v1.0.0/
  repository/                            Upload these contents to the repository
    README.md
    CHANGELOG.md
    .gitignore
    .gitattributes
    .npmrc
    package.json
    package-lock.json
    tsconfig.json
    tsconfig.main.json
    vite.config.ts
    src/
    resources/
    scripts/
    tests/
    docs/
  assets/                                Attach these files to the GitHub release
    CourseNest-Setup-1.0.0-x64.exe
    CourseNest-Setup-1.0.0-x64.exe.sha256
    CourseNest-v1.0.0-Quick-Start.txt
  RELEASE-NOTES.md                        Paste into the release description
  GITHUB-UPLOAD.md                        This guide
  CourseNest-v1.0.0-GitHub-Source.zip      Optional transport copy of repository/
  release-manifest.json                   Bundle inventory and checksums
```

Upload the **contents** of `repository/`, so `README.md` is at the root of your GitHub repository. Do not upload `repository/` as an extra enclosing folder. If you use the source ZIP, extract it first; uploading a ZIP through **Upload files** does not unpack it into a source repository.

The `src/`, `resources/`, `scripts/`, `tests/`, and `docs/` folders belong in the repository along with the ten root files shown above. Keep `.npmrc` and `package-lock.json`: they are part of the tested dependency configuration. A license file has not been selected or added; choose your intended license separately before describing the project as open source.

Do not add `node_modules/`, `dist/`, `release/`, `.test-data/`, `.dev-profile/`, course media, personal notes, exported backups, databases, or `.env` files. The prepared source folder excludes them. GitHub's browser upload does not apply your local `.gitignore`, so use the prepared folder when uploading through the website.

## 1. Create the repository

1. Sign in to [GitHub](https://github.com/).
2. Open **+ → New repository**.
3. Enter `CourseNest` as the repository name.
4. Suggested description: **An offline Windows desktop app for organizing downloaded courses, lesson notes, and learning progress.**
5. Choose Public if you want anyone to see the source and download the release; otherwise choose Private.
6. Leave the automatic README, .gitignore, and license initialization options off because the prepared source contains the project files.
7. Select **Create repository**.

Official reference: [Creating a new repository](https://docs.github.com/en/repositories/creating-and-managing-repositories/creating-a-new-repository).

## 2. Upload the source through the website

1. In the empty repository, select the link to **upload an existing file**. For an existing repository, use **Add file → Upload files**.
2. Open the local `release/github-v1.0.0/repository/` folder in File Explorer.
3. Select all files and folders **inside** it and drag them onto the upload page. Ensure `.gitignore`, `.gitattributes`, and `.npmrc` are included.
4. Check that `README.md`, `package.json`, and `src/` appear at the repository root in the upload list.
5. Enter the commit message `Initial CourseNest v1.0.0 release`.
6. Commit to the default branch. Use `main` as the branch name when offered.
7. Open the repository homepage and confirm the README logo and screenshots render.

The browser accepts up to 100 files per upload and 25 MiB per file. The prepared folder is checked against these limits. If future versions exceed the file count, upload in batches while keeping folder structure, or use Git.

Official reference: [Adding files to a repository](https://docs.github.com/en/repositories/working-with-files/managing-files/adding-a-file-to-a-repository).

### Alternative: upload with Git

Install Git for Windows, open PowerShell **inside the prepared `repository/` folder**, and run the following commands. Replace `YOUR_USERNAME` with your GitHub username; use the repository URL you created.

```powershell
git init -b main
git add .
git status --short
git commit -m "Initial CourseNest v1.0.0 release"
git remote add origin https://github.com/YOUR_USERNAME/CourseNest.git
git push -u origin main
```

If Git asks for your name and email, set the identity you want associated with your commits, then repeat the commit. Complete GitHub's sign-in prompt when pushing. Use this alternative instead of the browser upload, not after uploading the same source independently.

## 3. Create the v1.0.0 release

1. Open the repository's **Releases** page.
2. Select **Draft a new release** or **Create a new release**.
3. In **Choose a tag**, type `v1.0.0` and select **Create new tag**.
4. Set the target to the branch containing the uploaded source, normally `main`.
5. Set the release title to **CourseNest v1.0.0**.
6. Open the local `RELEASE-NOTES.md` in the bundle and paste its complete Markdown text into the description.
7. Attach all three files from the bundle's `assets/` folder:

   - `CourseNest-Setup-1.0.0-x64.exe`
   - `CourseNest-Setup-1.0.0-x64.exe.sha256`
   - `CourseNest-v1.0.0-Quick-Start.txt`

8. Wait until all uploads finish. Leave **pre-release** unchecked for the stable v1 release and select **latest release** if that option is available.
9. Review the tag, target branch, description, and asset names, then choose **Publish release**. Use **Save draft** if you want to finish later.

GitHub creates source ZIP and tar.gz downloads from the tagged commit automatically. You do not need to attach the local source ZIP as an additional release asset.

The installer is about 106 MiB and must be attached as a **release asset**. Do not add it through the repository's normal Upload files page or commit it with Git. GitHub blocks normal repository files larger than 100 MiB and recommends Releases for distributing large binaries.

Official references: [Managing releases](https://docs.github.com/en/repositories/releasing-projects-on-github/managing-releases-in-a-repository) and [Large files and binary distribution](https://docs.github.com/en/repositories/working-with-files/managing-large-files/about-large-files-on-github).

## 4. Check the published release

1. Open the release page and confirm the version is `v1.0.0`.
2. Download the installer and its `.sha256` file from GitHub.
3. Run `Get-FileHash .\CourseNest-Setup-1.0.0-x64.exe -Algorithm SHA256` in the download folder and compare the result with the checksum file.
4. Confirm the README's logo and screenshots load from the repository.
5. Share the GitHub release page so users download the installer, rather than GitHub's source-code ZIP.

## Prepare another local upload bundle

From the working project folder, after building and verifying the installer:

```powershell
npm run setup
npm run verify:setup
npm run release:prepare
```

The preparation command checks the installer version, archive verification, checksum, and source inventory. It copies files into a clean bundle and never publishes to GitHub. It stops if its output folder already exists, so an existing prepared release is not overwritten. You can choose a fresh output folder:

```powershell
npm run release:prepare -- --output release/github-v1.0.0-revised
```

For a future version, update `package.json`, the changelog, and matching `docs/releases/vX.Y.Z.md` before rebuilding. Update version-specific README and upload-guide examples as part of that release.
