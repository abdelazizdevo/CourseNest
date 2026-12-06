const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const testRoot = path.join(root, '.test-data');
fs.mkdirSync(testRoot, { recursive: true });
// A new profile avoids legacy paths, accumulated progress, and cache permissions.
const profile = fs.mkdtempSync(path.join(testRoot, 'smoke-run-'));
const flags = ['--update-installed', '--smoke-test', `--data-dir=${profile}`, '--smoke-collection=..'];
if (process.argv.includes('--show')) flags.push('--show-smoke-test');
const child = spawn(process.execPath, [path.join(__dirname, 'start.cjs'), ...flags], { cwd: root, stdio: 'inherit', windowsHide: true });
child.on('error', error => { console.error(error); process.exitCode = 1; });
child.on('exit', code => { process.exitCode = code ?? 1; });
