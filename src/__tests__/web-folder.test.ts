/** public/index.html finds the folder the web app is served from. */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const root = path.join(__dirname, '../..');
const html = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)![1];

function baseFor(pathname: string) {
  const base = { href: '' };
  vm.runInNewContext(script, {
    window: {},
    location: { pathname },
    document: { createElement: () => base, head: { appendChild: () => {} } },
  });
  return base.href;
}

const pages = ['src/app', 'src/app/(app)']
  .flatMap((directory) => fs.readdirSync(path.join(root, directory)))
  .map((name) => name.replace(/\.tsx$/, ''))
  .filter((name) => !/^[_+(]/.test(name) && name !== 'index');

test('every page is recognised, so the folder is found from any address', () => {
  for (const page of pages) {
    expect([page, baseFor(`/hwt-app-test/${page}/1`)]).toEqual([page, '/hwt-app-test/']);
    expect([page, baseFor(`/${page}`)]).toEqual([page, '/']);
  }
});

test('the start page and odd addresses stay on the same site', () => {
  expect(baseFor('/hwt-app-test/')).toBe('/hwt-app-test/');
  expect(baseFor('/a/b/index.html')).toBe('/a/b/');
  expect(baseFor('//other.site/')).toBe('/other.site/');
});
