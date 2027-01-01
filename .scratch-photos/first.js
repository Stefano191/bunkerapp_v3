const { guard, shot, pick } = require('./helpers');

module.exports = async ({ page }) => {
  const log = await guard(page);
  const base = process.env.BASE || 'http://localhost:3000';
  await page.goto(base + '/upload/hwt-1');
  await page.waitForTimeout(6000);
  await shot(page, '01-upload-empty');
  await pick(page, page.getByRole('button', { name: /Foto.s kiezen|Kies foto|Foto.s selecteren/ }).first(), [
    'bunker.jpg',
    'sideways.jpg',
  ]);
  await page.waitForTimeout(2000);
  await shot(page, '02-upload-staged');
  await page.getByRole('button', { name: 'Foto 1 bewerken' }).click();
  await page.waitForTimeout(6000);
  await shot(page, '03-editor-open');
  console.log(log.join('\n'));
};
