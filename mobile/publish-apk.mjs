// Builds the release APKs and publishes them for over-the-air updates.
//
//   node publish-apk.mjs --api-base https://erp.example.edu/api/v1 [--notes "What changed"] [--min 3] [--debug]
//   node publish-apk.mjs --api-base https://erp.example.edu/api/v1 --play     (Google Play bundle)
//
// 1. Reads the version from pubspec.yaml (e.g. 1.0.3+7 -> versionName 1.0.3, versionCode 7).
// 2. Builds one APK per CPU type (small downloads).
// 3. Copies them to ../backend/public/downloads/ and writes ../backend/public/app/version.json,
//    which the installed apps read at launch (GET /api/v1/app/version).
//
// To ship an update: bump `version:` in pubspec.yaml (the +number must increase), run this, deploy the backend.
// --min N  forces every app older than versionCode N to update before it can be used.
// --debug  builds debug APKs (plain-HTTP allowed) - for testing updates on an emulator only.
import { execFileSync } from 'child_process';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync, readdirSync, rmSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (name, fallback = '') => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const debug = args.includes('--debug');
const apiBase = opt('api-base');
if (!apiBase) throw new Error('Pass --api-base https://your-server/api/v1 (the address phones use to reach the backend)');

const pubspec = readFileSync(path.join(here, 'pubspec.yaml'), 'utf8');
const [, versionName, versionCode] = /^version:\s*([\d.]+)\+(\d+)/m.exec(pubspec) || [];
if (!versionName) throw new Error('No "version: x.y.z+n" line in pubspec.yaml');

const flutter = process.platform === 'win32' ? 'flutter.bat' : 'flutter';
const build = ['build', 'apk', debug ? '--debug' : '--release', '--split-per-abi', `--dart-define=API_BASE=${apiBase}`];
console.log(`Building ${versionName}+${versionCode} ...`);
const env = { ...process.env, NSERP_ALLOW_HTTP: String(apiBase.startsWith('http://')) };

// Google Play: one app bundle, no self-update. Its version number starts at 5000 so it installs over
// the APKs sent out directly (those carry 1000 x CPU type, up to 4000, on top of the build number).
if (args.includes('--play')) {
  const code = 5000 + Number(versionCode);
  execFileSync(flutter, ['build', 'appbundle', '--release', `--build-number=${code}`, `--dart-define=API_BASE=${apiBase}`, '--dart-define=PLAY_STORE=true'],
    { cwd: here, stdio: 'inherit', shell: process.platform === 'win32', env: { ...env, NSERP_PLAY: 'true' } });
  const target = path.join(here, '..', `ns-erp-play-${versionName}-${code}.aab`);
  copyFileSync(path.join(here, 'build', 'app', 'outputs', 'bundle', 'release', 'app-release.aab'), target);
  console.log('Play bundle:', target);
  process.exit(0);
}
execFileSync(flutter, build, { cwd: here, stdio: 'inherit', shell: process.platform === 'win32', env });

const out = path.join(here, 'build', 'app', 'outputs', 'flutter-apk');
const downloads = path.join(here, '..', 'backend', 'public', 'downloads');
mkdirSync(downloads, { recursive: true });
const apks = {};
for (const file of readdirSync(out).filter((f) => f.endsWith('.apk') && !f.endsWith('.sha1'))) {
  const abi = /-(arm64-v8a|armeabi-v7a|x86_64|x86)-/.exec(file)?.[1];
  if (!abi) continue;
  const target = `ns-erp-${versionName}-${abi}.apk`;
  copyFileSync(path.join(out, file), path.join(downloads, target));
  apks[abi] = `/downloads/${target}`;
}
if (!Object.keys(apks).length) throw new Error('No APKs were produced');

// Older releases are removed: every app is told to fetch the current one
const keep = new Set(Object.values(apks).map((u) => path.basename(u)));
for (const f of readdirSync(downloads)) {
  if (/^ns-erp-.*\.apk$/.test(f) && !keep.has(f)) rmSync(path.join(downloads, f));
}

const appDir = path.join(here, '..', 'backend', 'public', 'app');
mkdirSync(appDir, { recursive: true });
writeFileSync(path.join(appDir, 'version.json'), JSON.stringify({
  versionCode: Number(versionCode),
  versionName,
  minSupportedCode: Number(opt('min', '0')),
  notes: '', // the update dialog shows only the Update button, never what changed
  apks,
  apkUrl: apks['arm64-v8a'] || Object.values(apks)[0],
}, null, 2));
console.log(`Published ${versionName}+${versionCode}:`, apks);
