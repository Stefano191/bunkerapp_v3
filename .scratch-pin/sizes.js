module.exports = async ({ page, open }) => {
  const shot = (n) => page.screenshot({ path: `${__dirname}/${n}.png` });
  await page.route('**/*', (route) => {
    const r = route.request();
    if (r.method() !== 'GET' && /new[_-]?location|location\/(add|public|create|request)/i.test(r.url())) {
      console.log('BLOCKED', r.method(), r.url());
      return route.abort();
    }
    return route.continue();
  });
  const SIZES = JSON.parse(process.env.SIZES);
  const MENUS = (process.env.MENUS || 'full').split(',');
  const zoom = Number(process.env.ZOOM || 17);
  const pin = page.locator('[data-handle^="pin"]');
  // The pin's tip and head, and whether anything else lies on top of them.
  const probe = () =>
    page.evaluate(() => {
      const el = document.querySelector('[data-handle^="pin"], [data-testid="floating-pin"]');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const floating = !el.dataset.handle;
      const x = r.x + r.width / 2;
      const covered = [r.y + 18, r.bottom - 3].map((y) => {
        // The floating pin lets presses through, so hit testing would look past it.
        const hit = document.elementFromPoint(x, y);
        if (floating) return hit?.classList.contains('maplibregl-canvas') ? null : hit?.textContent?.slice(0, 30) || hit?.tagName;
        return el.contains(hit) ? null : hit?.textContent?.slice(0, 30) || hit?.tagName;
      });
      const card = document.querySelector('[data-testid="pick-card"]')?.getBoundingClientRect();
      return {
        kind: floating ? 'floating' : el.dataset.handle,
        tip: [Math.round(x), Math.round(r.bottom)],
        card: card && [Math.round(card.x), Math.round(card.y), Math.round(card.width), Math.round(card.height)],
        covered: covered.filter(Boolean),
        inView: r.x >= 0 && r.y >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
      };
    });
  const confirm = page.getByRole('button', { name: 'Deze positie gebruiken' });
  for (const [w, h] of SIZES) {
    for (const menu of MENUS) {
      const name = `${w}x${h}-${menu}${zoom < 16 ? '-far' : ''}`;
      await page.setViewportSize({ width: w, height: h });
      await open({ latitude: 51.9557, longitude: 5.601, zoom }, { aerial: 'standard', relief: 'off', mapStyle: 'satellite-google', hidePlaces: false, menu, imageryAnchor: null });
      try {
        await page.getByRole('button', { name: /locatie toevoegen|Nieuwe locatie/i }).first().click({ timeout: 8000 });
      } catch {
        console.log(name, 'add button not clickable, using link');
        await page.goto('http://localhost:8081/new-location');
        await page.waitForTimeout(6000);
      }
      await page.waitForTimeout(2500);
      console.log(name, JSON.stringify(await probe()), 'confirm disabled', await confirm.getAttribute('aria-disabled'));
      await shot(name);
      if (zoom < 16) {
        await page.getByRole('button', { name: 'Inzoomen' }).filter({ hasText: 'Inzoomen' }).click();
        await page.waitForTimeout(3000);
        console.log(name, 'zoomed in', JSON.stringify(await probe()), 'disabled', await confirm.getAttribute('aria-disabled'));
        await shot(name + '-in');
      }
    }
  }
};
