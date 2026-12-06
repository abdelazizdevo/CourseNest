const path = require('node:path');
const fs = require('node:fs');
const { spawn } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const programs = path.join(process.env.LOCALAPPDATA || '', 'Programs');
const installed = [path.join(programs, 'CourseNest', 'CourseNest.exe'), path.join(programs, 'Coursepath', 'CourseNest.exe'), path.join(programs, 'Coursepath', 'Coursepath.exe')].find(filename => fs.existsSync(filename));
let executable, args;
const flags = process.argv.slice(2);
const updateInstalled = flags.includes('--update-installed');
const appFlags = flags.filter(flag => flag !== '--update-installed');
if (process.platform === 'win32' && installed) {
  if (updateInstalled) {
    const appRoot = path.join(path.dirname(installed), 'resources', 'app');
    fs.cpSync(path.join(root, 'dist'), path.join(appRoot, 'dist'), { recursive: true });
    for (const icon of ['icon.png', 'icon.ico']) fs.copyFileSync(path.join(root, 'resources', icon), path.join(appRoot, 'resources', icon));
    const metadataPath = path.join(appRoot, 'package.json');
    const metadata = JSON.parse(fs.readFileSync(metadataPath, 'utf8'));
    fs.writeFileSync(metadataPath, JSON.stringify({ ...metadata, productName: 'CourseNest', author: 'CourseNest' }, null, 2));
    const brandedExecutable = path.join(path.dirname(installed), 'CourseNest.exe');
    if (!fs.existsSync(brandedExecutable)) fs.copyFileSync(installed, brandedExecutable);
  }
  const brandedExecutable = path.join(path.dirname(installed), 'CourseNest.exe');
  executable = fs.existsSync(brandedExecutable) ? brandedExecutable : installed;
  args = appFlags;
} else {
  try { executable = require('electron'); } catch {
    console.error('Electron is not installed yet. Run npm install, or open the CourseNest shortcut after local installation.');
    process.exit(1);
  }
  args = [root, ...appFlags];
}
const child = spawn(executable, args, { cwd: root, stdio: 'inherit', windowsHide: appFlags.includes('--smoke-test') && !appFlags.includes('--show-smoke-test') });
child.on('error', error => { console.error(error.message); process.exitCode = 1; });
child.on('exit', code => { process.exitCode = code ?? 0; });
