const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { getPath7za } = require('app-builder-lib/out/toolsets/7zip');

async function main() {
  const root = path.resolve(__dirname, '..');
  const metadata = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'));
  const version = metadata.version;
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('Expected a stable semantic version.');
  const release = path.join(root, 'release');
  const filename = `CourseNest-Setup-${version}-x64.exe`;
  const installer = path.join(release, filename);
  const sha256 = data => crypto.createHash('sha256').update(data).digest('hex');
  const hash = sha256(await fs.readFile(installer));
  const verification = JSON.parse(await fs.readFile(path.join(release, 'installer-verification.json'), 'utf8'));
  const manifest = JSON.parse(await fs.readFile(path.join(release, 'build-manifest.json'), 'utf8'));
  if (manifest.version !== version || manifest.installer !== filename || !verification.cleanPackage || !verification.archiveIntegrity || verification.sha256 !== hash) throw new Error('Build/verification mismatch. Run npm run setup and npm run verify:setup first.');
  const notes = await fs.readFile(path.join(root, 'docs/releases', `v${version}.md`), 'utf8');
  if (!notes.startsWith(`# CourseNest v${version}\n`)) throw new Error('Release notes do not match the package version.');
  const args = process.argv.slice(2); const outputIndex = args.indexOf('--output');
  if (outputIndex >= 0 && !args[outputIndex + 1]) throw new Error('--output requires a fresh folder.');
  const bundle = path.resolve(root, outputIndex >= 0 ? args[outputIndex + 1] : `release/github-v${version}`);
  if (await fs.stat(bundle).then(() => true, error => { if (error.code === 'ENOENT') return false; throw error; })) throw new Error('Output folder already exists. Choose a fresh --output folder.');
  const source = path.join(bundle, 'repository'); const assets = path.join(bundle, 'assets');
  const files = ['README.md', 'CHANGELOG.md', '.gitignore', '.gitattributes', '.npmrc', 'package.json', 'package-lock.json', 'tsconfig.json', 'tsconfig.main.json', 'vite.config.ts'];
  const folders = ['src', 'resources', 'scripts', 'tests', 'docs'];
  const inventory = [];
  async function collect(relative) {
    const filename = path.join(root, relative); const stat = await fs.lstat(filename);
    if (stat.isSymbolicLink()) throw new Error(`Source contains a symbolic link: ${relative}`);
    if (/(^|[\\/])(node_modules|dist|release|\.test-data|\.dev-profile|backups|\.git)([\\/]|$)/.test(relative) || /\.(sqlite(?:-wal|-shm)?|db|mp4|webm|mov|m4v|ogv|exe|log)$/i.test(relative) || /(^|[\\/])(\.env(?:\..*)?|preferences\.json|default-collection\.json)$/.test(relative)) throw new Error(`Unexpected private or generated source file: ${relative}`);
    if (stat.isDirectory()) { for (const name of (await fs.readdir(filename)).sort()) await collect(path.join(relative, name)); }
    else if (stat.isFile()) {
      if (stat.size > 25 * 1024 * 1024) throw new Error(`Source exceeds GitHub's browser file limit: ${relative}`);
      inventory.push({ path: relative.split(path.sep).join('/'), bytes: stat.size, sha256: sha256(await fs.readFile(filename)) });
    }
  }
  for (const item of [...files, ...folders]) await collect(item);
  for (const optional of ['LICENSE', 'LICENSE.md', 'LICENSE.txt']) if (await fs.stat(path.join(root, optional)).then(() => true, () => false)) await collect(optional);
  if (inventory.length > 100) throw new Error('Source exceeds the single browser-upload file limit. Use Git or revise the upload guide for batches.');
  // Resolve/download the archiver before creating any bundle output.
  const archiver = await getPath7za();
  await fs.mkdir(source, { recursive: true }); await fs.mkdir(assets);
  for (const file of inventory) {
    const destination = path.join(source, file.path); await fs.mkdir(path.dirname(destination), { recursive: true });
    await fs.copyFile(path.join(root, file.path), destination);
    if (sha256(await fs.readFile(destination)) !== file.sha256) throw new Error(`Source copy failed: ${file.path}`);
  }
  await fs.copyFile(installer, path.join(assets, filename));
  if (sha256(await fs.readFile(path.join(assets, filename))) !== hash) throw new Error('Installer copy checksum mismatch.');
  await fs.writeFile(path.join(assets, `${filename}.sha256`), `${hash}  ${filename}\n`);
  const quickStart = `CourseNest v${version} - Windows x64\r\n\r\nRun ${filename} and follow the setup wizard.\r\nOpen CourseNest from the desktop or Start menu, then choose Import courses.\r\nNode.js, npm, an account, and internet access are not required to use the app.\r\nCourse media is not included. Existing course files stay in their own folders.\r\nThe installer is unsigned. Windows may show a publisher or reputation warning.\r\n\r\nUse Settings & backup to export progress and notes. Copy course media separately.\r\nDefault profile: %APPDATA%\\Coursepath (kept for compatibility).\r\n\r\nVerify the installer in PowerShell:\r\nGet-FileHash .\\${filename} -Algorithm SHA256\r\nExpected SHA-256: ${hash}\r\n`;
  await fs.writeFile(path.join(assets, `CourseNest-v${version}-Quick-Start.txt`), quickStart);
  await fs.writeFile(path.join(bundle, 'RELEASE-NOTES.md'), notes);
  await fs.copyFile(path.join(root, 'docs/GITHUB-UPLOAD.md'), path.join(bundle, 'GITHUB-UPLOAD.md'));
  const zip = path.join(bundle, `CourseNest-v${version}-GitHub-Source.zip`);
  const packed = spawnSync(archiver, ['a', '-tzip', zip, '.', '-mx=7', '-bsp0'], { cwd: source, stdio: 'inherit', windowsHide: true });
  if (packed.error) throw packed.error;
  if (packed.status !== 0) throw new Error('Could not create source ZIP.');
  const checked = spawnSync(archiver, ['t', zip, '-bsp0'], { stdio: 'inherit', windowsHide: true });
  if (checked.error) throw checked.error;
  if (checked.status !== 0) throw new Error('Source ZIP integrity check failed.');
  await fs.writeFile(path.join(bundle, 'release-manifest.json'), JSON.stringify({ product: metadata.productName, version, preparedAt: new Date().toISOString(), platform: manifest.platform, architecture: manifest.architecture, signed: manifest.signed, installer: { file: `assets/${filename}`, bytes: verification.bytes, sha256: hash }, sourceZip: { file: path.basename(zip), sha256: sha256(await fs.readFile(zip)) }, sourceFiles: inventory, published: false }, null, 2) + '\n');
  console.log('GITHUB_BUNDLE_READY', JSON.stringify({ folder: bundle, sourceFiles: inventory.length, installerBytes: verification.bytes, sha256: hash, published: false }));
}
main().catch(error => { console.error(error); process.exitCode = 1; });
