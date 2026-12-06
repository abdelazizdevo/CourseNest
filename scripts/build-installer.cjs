// Build a clean, self-contained Windows installer. Stage on the system temporary
// drive so large Electron binaries need not be unpacked on a slow course drive.
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');

async function main() {
  if (process.platform !== 'win32') throw new Error('Build this Windows installer on Windows.');
  const root = path.resolve(__dirname, '..');
  const metadata = require(path.join(root, 'package.json'));
  const electron = require(path.join(root, 'node_modules/electron/package.json'));
  const flags = process.argv.slice(2);
  const outputIndex = flags.indexOf('--output');
  if (outputIndex >= 0 && !flags[outputIndex + 1]) throw new Error('--output requires a directory.');
  const output = path.resolve(outputIndex >= 0 ? flags[outputIndex + 1] : path.join(root, 'release'));
  await fsp.mkdir(output, { recursive: true });
  const temporaryBase = path.resolve(os.tmpdir());
  const temporary = await fsp.mkdtemp(path.join(temporaryBase, 'coursepath-installer-'));
  const project = path.join(temporary, 'app');
  const runtime = path.join(temporary, 'electron-runtime');
  await fsp.mkdir(project, { recursive: true });
  await fsp.mkdir(runtime, { recursive: true });

  function runNode(script, args = []) {
    const result = spawnSync(process.execPath, [script, ...args], { cwd: root, stdio: 'inherit', windowsHide: true });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`Build step failed: ${path.basename(script)}`);
  }
  console.log('Compiling CourseNest in temporary staging…');
  runNode(path.join(root, 'node_modules/typescript/bin/tsc'), ['-p', path.join(root, 'tsconfig.main.json'), '--outDir', path.join(project, 'dist')]);
  runNode(path.join(root, 'node_modules/typescript/bin/tsc'), ['-p', path.join(root, 'tsconfig.json')]);
  const viteConfig = path.join(temporary, 'vite.config.mjs');
  await fsp.writeFile(viteConfig, `export default ${JSON.stringify({ root: path.join(root, 'src/renderer'), base: './', build: { outDir: path.join(project, 'dist/renderer'), emptyOutDir: true } })};`);
  runNode(path.join(root, 'node_modules/vite/bin/vite.js'), ['build', '--config', viteConfig, '--configLoader', 'native']);
  runNode(path.join(root, 'scripts/make-icon.cjs'), ['--output', path.join(project, 'resources')]);

  console.log('Preparing a clean Windows x64 runtime…');
  const { downloadArtifact } = await import('@electron/get');
  const archive = await downloadArtifact({
    version: electron.version,
    artifactName: 'electron', platform: 'win32', arch: 'x64',
    checksums: require(path.join(root, 'node_modules/electron/checksums.json'))
  });
  const extraction = spawnSync('tar.exe', ['-xf', archive, '-C', runtime], { stdio: 'inherit', windowsHide: true });
  if (extraction.error) throw extraction.error;
  if (extraction.status !== 0) throw new Error('Could not unpack the Electron runtime.');

  console.log('Packaging the compiled app without courses, profiles, or machine-specific paths…');
  await fsp.writeFile(path.join(project, 'package.json'), JSON.stringify({
    name: metadata.name, productName: metadata.productName,
    version: metadata.version, description: metadata.description,
    author: metadata.author, private: true, main: metadata.main
  }, null, 2));

  const { build, Platform, Arch } = require('electron-builder');
  const artifacts = await build({
    projectDir: project,
    targets: Platform.WINDOWS.createTarget('nsis', Arch.x64),
    publish: 'never',
    config: {
      ...metadata.build,
      directories: { output, buildResources: 'resources' },
      electronDist: runtime,
      electronVersion: electron.version,
      npmRebuild: false
    }
  });
  const installer = artifacts.find(file => file.toLowerCase().endsWith('.exe'));
  if (!installer || !(await fsp.stat(installer)).size) throw new Error('Installer build did not produce an executable.');

  const instructions = `COURSENEST — WINDOWS SETUP\r\n\r\nRun ${path.basename(installer)} on a 64-bit Windows PC.\r\nFollow the setup wizard, then open CourseNest from the Start menu or desktop.\r\nNode.js, npm, and an internet connection are not needed to run the installed app.\r\n\r\nCopy your course folders separately. Use Add courses to select them.\r\nTo transfer progress: export a backup on the old PC, restore it on the new PC,\r\nthen use Locate folder to reconnect courses whose paths have changed.\r\n\r\nThis installer is unsigned. Course videos, profiles, and progress are not included.\r\n`;
  await fsp.writeFile(path.join(output, 'INSTALL-INSTRUCTIONS.txt'), instructions, 'utf8');
  await fsp.writeFile(path.join(output, 'build-manifest.json'), JSON.stringify({
    product: metadata.productName, version: metadata.version,
    electronVersion: electron.version, platform: 'win32', architecture: 'x64',
    installer: path.basename(installer), includesCourses: false,
    includesProgress: false, signed: false, builtAt: new Date().toISOString()
  }, null, 2));

  // Only remove the unique temporary directory created by this invocation.
  const verified = path.resolve(temporary);
  if (path.dirname(verified).toLowerCase() !== temporaryBase.toLowerCase() || !path.basename(verified).startsWith('coursepath-installer-')) throw new Error('Unexpected temporary build directory.');
  await fsp.rm(verified, { recursive: true, force: true });
  console.log(`INSTALLER_READY ${installer}`);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
