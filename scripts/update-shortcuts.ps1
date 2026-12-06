$ErrorActionPreference = 'Stop'
$projectPath = Split-Path -Parent $PSScriptRoot
$programsPath = Join-Path $env:LOCALAPPDATA 'Programs'
$candidates = @(
  (Join-Path $programsPath 'CourseNest\CourseNest.exe'),
  (Join-Path $programsPath 'Coursepath\CourseNest.exe'),
  (Join-Path $programsPath 'Coursepath\Coursepath.exe')
)
$executable = $candidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
if (-not $executable) { throw 'Build and update the local CourseNest installation first.' }
$icon = Join-Path (Split-Path -Parent $executable) 'resources\app\resources\icon.ico'
$shortcutShell = New-Object -ComObject WScript.Shell
$locations = @(
  (Split-Path -Parent $projectPath),
  [Environment]::GetFolderPath('Desktop'),
  (Join-Path ([Environment]::GetFolderPath('StartMenu')) 'Programs')
)
foreach ($location in $locations | Select-Object -Unique) {
  if (-not $location) { continue }
  New-Item -ItemType Directory -Path $location -Force | Out-Null
  $shortcut = $shortcutShell.CreateShortcut((Join-Path $location 'CourseNest.lnk'))
  $shortcut.TargetPath = $executable
  $shortcut.WorkingDirectory = $projectPath
  $shortcut.IconLocation = "$icon,0"
  $shortcut.Description = 'CourseNest — Your courses. Your pace.'
  $shortcut.Save()
  Write-Output (Join-Path $location 'CourseNest.lnk')
}
