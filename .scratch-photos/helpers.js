// Shared helpers for the photo tests: never let a write reach the server.
const fs = require('node:fs');
const path = require('node:path');

const dir = __dirname;
const shots = path.join(dir, 'shots');

let uploads = 0;

async function guard(page) {
  const log = [];
  page.on('console', (message) => {
    if (message.type() === 'error') console.log('console error:', message.text().slice(0, 400));
  });
  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = request.url();
    if (request.method() === 'GET' || url.includes('/authentication_service/api/')) {
      return route.continue();
    }
    log.push(`${request.method()} ${url.replace(/^https?:\/\/[^/]+/, '')}`);
    if (url.includes('/location/upload')) {
      const body = request.postDataBuffer();
      const start = body.indexOf(Buffer.from('\r\n\r\n', 'latin1'), body.indexOf('name="image"')) + 4;
      const boundary = body.subarray(0, body.indexOf('\r\n'));
      const end = body.indexOf(boundary, start) - 2;
      const file = path.join(shots, `${process.env.PREFIX || ''}uploaded-${++uploads}.jpg`);
      fs.writeFileSync(file, body.subarray(start, end));
      log.push(`  saved ${path.basename(file)} (${end - start} bytes)`);
      return route.fulfill({ status: 200, contentType: 'text/plain', body: `test/fake-${uploads}.jpg` });
    }
    if (url.includes('/location/save_images')) {
      const files = JSON.parse(request.postData()).files;
      log.push(`  files ${files.length}`);
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(files) });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  return log;
}

const shot = async (page, name) => {
  const file = `${process.env.PREFIX || ''}${name}`;
  await page.screenshot({ path: path.join(shots, `${file}.png`) });
  console.log('shot', file);
};

async function pick(page, trigger, files) {
  const chooser = page.waitForEvent('filechooser');
  await trigger.click();
  await (await chooser).setFiles(files.map((f) => path.join(dir, f)));
}

module.exports = { guard, shot, pick, shots, dir };
