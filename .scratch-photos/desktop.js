const { guard, shot, pick } = require('./helpers');

module.exports = async ({ page }) => {
  const log = await guard(page);
  const base = process.env.BASE || 'http://localhost:3000';
  await page.goto(base + '/upload/hwt-1');
  await page.waitForTimeout(5000);
  await pick(page, page.getByRole('button', { name: /Foto.s kiezen/ }).first(), [
    'bunker.jpg',
    'sideways.jpg',
  ]);
  await page.getByRole('button', { name: 'Foto 1 bewerken' }).click();
  await page.getByRole('tab', { name: 'Bijsnijden' }).waitFor({ timeout: 30000 });
  await page.waitForTimeout(1500);

  const click = (name) => page.getByRole('button', { name, exact: true }).click();
  const drag = async (from, to, steps = 12) => {
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move(...to, { steps });
    await page.mouse.up();
    await page.waitForTimeout(250);
  };
  const slide = async (name, share) => {
    const box = await page.getByRole('slider', { name }).boundingBox();
    await page.mouse.click(box.x + box.width * share, box.y + box.height / 2);
    await page.waitForTimeout(250);
  };

  await click('16:9');
  await page.waitForTimeout(600);
  await shot(page, 'd1-crop-169');
  await drag([1055, 150], [960, 230]);
  await slide('Rechtzetten', 0.62);
  await page.waitForTimeout(500);
  await shot(page, 'd2-straightened');
  await click('Rechtsom');
  await page.waitForTimeout(600);
  await shot(page, 'd3-rotated');
  await click('Horizontaal spiegelen');
  await page.waitForTimeout(600);
  await shot(page, 'd4-mirrored');
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(600);
  await shot(page, 'd5-undone');
  await click('Alles herstellen');

  await page.getByRole('tab', { name: 'Aanpassen' }).click();
  await page.waitForTimeout(500);
  await slide('Helderheid', 0.62);
  await slide('Contrast', 0.65);
  await slide('Warmte', 0.72);
  await slide('Vignet', 0.6);
  await page.waitForTimeout(500);
  await shot(page, 'd6-adjusted');
  await page.keyboard.down('o');
  await page.waitForTimeout(600);
  await shot(page, 'd7-compare');
  await page.keyboard.up('o');

  await page.getByRole('tab', { name: 'Filters' }).click();
  await page.waitForTimeout(1500);
  await click('Sepia');
  await page.waitForTimeout(800);
  await shot(page, 'd8-sepia');
  await slide('Sterkte', 0.6);

  await page.getByRole('tab', { name: 'Tekenen' }).click();
  await page.waitForTimeout(600);
  await click('Pijl');
  await drag([690, 220], [600, 370]);
  await click('Cirkel');
  await drag([340, 360], [740, 610]);
  await click('Rechthoek');
  await drag([900, 60], [1060, 140]);
  await click('Pen');
  await click('Kleur 4');
  await page.mouse.move(250, 750);
  await page.mouse.down();
  for (let i = 1; i <= 20; i++) await page.mouse.move(250 + i * 18, 750 + (i % 2 ? -25 : 25), { steps: 3 });
  await page.mouse.up();
  await click('Vervagen');
  await drag([135, 525], [205, 525]);
  await drag([135, 565], [205, 565]);
  await click('Pixels');
  await drag([785, 668], [955, 668]);
  await page.waitForTimeout(600);
  await shot(page, 'd9-drawn');
  await page.mouse.move(480, 550);
  await page.mouse.wheel(0, -600);
  await page.waitForTimeout(800);
  await shot(page, 'd10-zoomed');
  await click('Passend maken');

  await page.getByRole('tab', { name: 'Formaat' }).click();
  await page.waitForTimeout(1500);
  await shot(page, 'd11-size');
  await page.getByRole('radio', { name: /^1024 px/ }).click();
  await page.waitForTimeout(500);
  await click('Klaar');
  await page.waitForTimeout(3000);
  await shot(page, 'd12-grid');
  await page.getByRole('button', { name: /versturen/ }).click();
  await page.waitForTimeout(5000);
  await shot(page, 'd13-sent');
  console.log(log.filter((line) => !/symbolicate|websocket/.test(line)).join('\n'));
};
