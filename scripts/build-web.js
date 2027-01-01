/**
 * Builds the web app so that it runs from any folder of a website.
 *
 * Expo writes absolute paths such as `/_expo/...`, which only work at the root of a
 * site. The export uses a placeholder folder, which is replaced here by the folder
 * the page finds it is in (`public/index.html` works that out).
 */
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const BASE = '/__app_folder__';
const FOLDER = 'globalThis.__APP_FOLDER__';

const args = process.argv.slice(2);
const at = args.indexOf('--output-dir');
const output = path.resolve(at >= 0 ? args[at + 1] : 'dist');

execFileSync('npx', ['expo', 'export', '--platform', 'web', ...args], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: { ...process.env, WEB_BASE_PLACEHOLDER: BASE },
});

const files = fs
  .readdirSync(output, { recursive: true })
  .map((name) => path.join(output, name))
  .filter((file) => /\.(html|js|css)$/.test(file) && fs.statSync(file).isFile());

for (const file of files) {
  const before = fs.readFileSync(file, 'utf8');
  if (!before.includes(BASE)) continue;
  let after = before;
  if (file.endsWith('.html')) {
    // Relative to the <base> the page sets.
    after = loadAfterBase(after.replaceAll(`${BASE}/`, ''));
  } else if (file.endsWith('.css')) {
    const toRoot = path.relative(path.dirname(file), output).split(path.sep).join('/') || '.';
    after = after.replaceAll(BASE, toRoot);
  } else {
    after = after
      // The app config embedded as text; nothing reads the folder from it.
      .replaceAll(`\\"${BASE}\\"`, '\\"\\"')
      // The router's own idea of the folder.
      .replace(new RegExp(`(["'\`])${BASE}\\1`, 'g'), FOLDER)
      // Screens and pictures loaded later.
      .replace(new RegExp(`(["'])${BASE}/`, 'g'), `${FOLDER}+$1/`);
    // Fails the build rather than publishing a file that cannot run.
    new vm.Script(after, { filename: file });
  }
  if (after.includes('__app_folder__')) {
    throw new Error(`A path in ${path.relative(output, file)} could not be made relative.`);
  }
  fs.writeFileSync(file, after);
}

console.log(`\nWeb app built in ${output}. Upload everything in it, including .htaccess.`);

/**
 * Browsers fetch files named in the page before its script has set the folder, which
 * fails on addresses like `/location/1`. So the script adds them itself, in order.
 */
function loadAfterBase(html) {
  const styles = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map((m) => m[1]);
  const scripts = [...html.matchAll(/<script src="([^"]+)" defer><\/script>/g)].map((m) => m[1]);
  if (scripts.length === 0) throw new Error('The scripts of the page were not found.');
  const loader = `<script>
      (function (folder) {
        ${JSON.stringify(styles)}.forEach(function (file) {
          var link = document.createElement('link');
          link.rel = 'stylesheet';
          link.href = folder + '/' + file;
          document.head.appendChild(link);
        });
        ${JSON.stringify(scripts)}.forEach(function (file) {
          var script = document.createElement('script');
          script.src = folder + '/' + file;
          script.async = false;
          document.body.appendChild(script);
        });
      })(window.__APP_FOLDER__);
    </script>`;
  return html
    .replace(/<link rel="preload" href="[^"]+" as="style">\s*/g, '')
    .replace(/<link rel="stylesheet" href="[^"]+">\s*/g, '')
    .replace(/<script src="[^"]+" defer><\/script>/g, '')
    .replace('</body>', () => `${loader}\n</body>`);
}
