// Gradle needs JDK 17 or newer, while a computer often still defaults to an older
// Java. Selects a suitable JDK and the Android SDK for this command only.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const home = os.homedir();

function javaVersion(javaHome) {
  try {
    const release = fs.readFileSync(path.join(javaHome, 'release'), 'utf8');
    return Number(release.match(/JAVA_VERSION="(\d+)/)?.[1] ?? 0);
  } catch {
    return 0;
  }
}

function installedIn(folder) {
  try {
    return fs
      .readdirSync(folder)
      .flatMap((name) => [
        path.join(folder, name, 'Contents', 'Home'),
        path.join(folder, name),
      ]);
  } catch {
    return [];
  }
}

function findJdk() {
  if (javaVersion(process.env.JAVA_HOME ?? '') >= 17) return process.env.JAVA_HOME;
  return [
    path.join(home, '.jdks'),
    path.join(home, 'Library', 'Java', 'JavaVirtualMachines'),
    '/Library/Java/JavaVirtualMachines',
    '/usr/lib/jvm',
  ]
    .flatMap(installedIn)
    .concat('/Applications/Android Studio.app/Contents/jbr/Contents/Home')
    .filter((candidate) => javaVersion(candidate) >= 17)
    .sort((a, b) => javaVersion(a) - javaVersion(b))[0];
}

const javaHome = findJdk();
if (!javaHome) {
  console.error('Android builds need JDK 17 or newer. Install one, or set JAVA_HOME to it.');
  process.exit(1);
}

const sdk =
  process.env.ANDROID_HOME ??
  {
    darwin: path.join(home, 'Library', 'Android', 'sdk'),
    win32: path.join(process.env.LOCALAPPDATA ?? home, 'Android', 'Sdk'),
  }[process.platform] ??
  path.join(home, 'Android', 'Sdk');

const cli = path.join(__dirname, '..', 'node_modules', 'expo', 'bin', 'cli');
const result = spawnSync(process.execPath, [cli, 'run:android', ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: {
    // Load the app's code over the USB cable (Expo forwards the port), so it also
    // works when the phone is on mobile data or another network.
    REACT_NATIVE_PACKAGER_HOSTNAME: 'localhost',
    ...process.env,
    JAVA_HOME: javaHome,
    ANDROID_HOME: sdk,
    PATH: `${path.join(javaHome, 'bin')}${path.delimiter}${process.env.PATH}`,
  },
});
process.exit(result.status ?? 1);
