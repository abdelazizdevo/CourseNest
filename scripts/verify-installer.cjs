const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const asar = require('@electron/asar');
const { getPath7za } = require('app-builder-lib/out/toolsets/7zip');

async function main() {
  const installer = path.resolve(process.argv[2] || path.join(__dirname, '../release/CourseNest-Setup-1.0.0-x64.exe'));
  const output = path.dirname(installer);
  const appArchive = path.join(output, 'win-unpacked/resources/app.asar');
  const executable = path.join(output, 'win-unpacked/CourseNest.exe');
  for (const file of [installer, executable]) {
    const stream = fs.openSync(file, 'r');
    try {
      const header = Buffer.alloc(2);
      fs.readSync(stream, header, 0, 2, 0);
      if (header.toString('ascii') !== 'MZ') throw new Error(`Not a Windows executable: ${file}`);
    } finally { fs.closeSync(stream); }
  }
  const entries = asar.listPackage(appArchive).map(entry => entry.replace(/\\/g, '/').replace(/^\//, ''));
  for (const required of ['package.json', 'dist/main/index.js', 'dist/renderer/index.html', 'resources/icon.png']) {
    if (!entries.includes(required)) throw new Error(`Packaged app is missing ${required}`);
  }
  const unwanted = entries.filter(entry => /(^|\/)(default-collection\.json|.*\.sqlite(?:-.*)?|.*\.mp4|test-profile|progress-regression-profile)$/.test(entry));
  if (unwanted.length) throw new Error(`Local data included in installer: ${unwanted.join(', ')}`);
  const metadata = JSON.parse(asar.extractFile(appArchive, 'package.json').toString('utf8'));
  if (metadata.main !== 'dist/main/index.js' || Object.keys(metadata.dependencies || {}).length) throw new Error('Unexpected packaged application dependencies.');
  const path7za = await getPath7za();
  const archiveTest = spawnSync(path7za, ['t', installer, '-bsp0'], { stdio: 'inherit', windowsHide: true });
  if (archiveTest.error) throw archiveTest.error;
  if (archiveTest.status !== 0) throw new Error('Installer archive integrity check failed.');
  const hash = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(installer)) hash.update(chunk);
  const sha256 = hash.digest('hex');
  fs.writeFileSync(`${installer}.sha256`, `${sha256}  ${path.basename(installer)}\n`);
  const result = { installer, bytes: fs.statSync(installer).size, sha256, appFiles: entries.length, cleanPackage: true, archiveIntegrity: true };
  fs.writeFileSync(path.join(output, 'installer-verification.json'), JSON.stringify(result, null, 2));
  console.log('INSTALLER_VERIFIED', JSON.stringify(result));
}
main().catch(error => { console.error(error); process.exitCode = 1; });
