$ErrorActionPreference = 'Stop'
$projectPath = Split-Path -Parent $PSScriptRoot
$package = Get-Content -LiteralPath (Join-Path $projectPath 'node_modules\electron\package.json') -Raw | ConvertFrom-Json
$archiveName = 'electron-v' + $package.version + '-win32-x64.zip'
$cachePath = Join-Path $env:LOCALAPPDATA 'electron\Cache'
$archive = Get-ChildItem -LiteralPath $cachePath -Recurse -File -Filter $archiveName | Select-Object -First 1
if (-not $archive) { throw 'Electron runtime archive is not available. Run npm install first.' }
$checksums = Get-Content -LiteralPath (Join-Path $projectPath 'node_modules\electron\checksums.json') -Raw | ConvertFrom-Json
$expected = $checksums.$archiveName
$hasher = [System.Security.Cryptography.SHA256]::Create()
$archiveStream = [IO.File]::OpenRead($archive.FullName)
try { $actualHash = [BitConverter]::ToString($hasher.ComputeHash($archiveStream)).Replace('-', '').ToLowerInvariant() }
finally { $archiveStream.Dispose(); $hasher.Dispose() }
if (-not $expected -or $actualHash -ne $expected.ToLowerInvariant()) { throw 'Electron runtime checksum does not match.' }
$programsPath = Join-Path $env:LOCALAPPDATA 'Programs'
$installPath = [IO.Path]::GetFullPath((Join-Path $programsPath 'CourseNest'))
if ($installPath -ne ([IO.Path]::GetFullPath((Join-Path $env:LOCALAPPDATA 'Programs\CourseNest')))) { throw 'Unexpected installation directory.' }
New-Item -ItemType Directory -Path $installPath -Force | Out-Null
tar -xf $archive.FullName -C $installPath
if ($LASTEXITCODE -ne 0) { throw 'Runtime extraction failed.' }
$appPath = Join-Path $installPath 'resources\app'
New-Item -ItemType Directory -Path (Join-Path $appPath 'resources') -Force | Out-Null
Copy-Item -LiteralPath (Join-Path $projectPath 'dist') -Destination $appPath -Recurse -Force
Copy-Item -LiteralPath (Join-Path $projectPath 'resources\icon.png') -Destination (Join-Path $appPath 'resources\icon.png') -Force
Copy-Item -LiteralPath (Join-Path $projectPath 'resources\icon.ico') -Destination (Join-Path $appPath 'resources\icon.ico') -Force
$utf8 = New-Object System.Text.UTF8Encoding($false)
[IO.File]::WriteAllText((Join-Path $appPath 'package.json'), (@{ name = 'course-tracker'; productName = 'CourseNest'; version = '1.0.0'; main = 'dist/main/index.js' } | ConvertTo-Json), $utf8)
[IO.File]::WriteAllText((Join-Path $appPath 'default-collection.json'), (@{ root = (Split-Path -Parent $projectPath) } | ConvertTo-Json), $utf8)
$executable = Join-Path $installPath 'CourseNest.exe'
if (Test-Path -LiteralPath $executable) {
  Copy-Item -LiteralPath (Join-Path $installPath 'electron.exe') -Destination $executable -Force
} else {
  Rename-Item -LiteralPath (Join-Path $installPath 'electron.exe') -NewName 'CourseNest.exe'
}
$shortcutShell = New-Object -ComObject WScript.Shell
$shortcutPath = Join-Path (Split-Path -Parent $projectPath) 'CourseNest.lnk'
$shortcut = $shortcutShell.CreateShortcut($shortcutPath)
$shortcut.TargetPath = $executable
$shortcut.WorkingDirectory = $projectPath
$shortcut.IconLocation = Join-Path $appPath 'resources\icon.ico'
$shortcut.Description = 'Watch downloaded courses and track your learning progress'
$shortcut.Save()
Write-Output ('Installed: ' + $executable)
Write-Output ('Shortcut: ' + $shortcutPath)
