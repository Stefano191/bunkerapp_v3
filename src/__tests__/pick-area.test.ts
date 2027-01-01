import { cameraPadding, isPinVisible, pickPoint, usesSideCard } from '@/features/map/pick-area';

const phone = { width: 390, height: 780 };
const below = { top: 40, left: 0, right: 0, bottom: 400 };

test('puts the pin in the middle of what the card leaves of the map', () => {
  const [x, y] = pickPoint(phone, below);

  expect(x).toBe(195);
  // The pin, which is 54 high, is centred between 40 and 380.
  expect(y).toBe(237);
  expect(isPinVisible([x, y], phone, below)).toBe(true);
});

test('keeps the pin clear of a card beside the map, and never behind a card below', () => {
  const beside = { top: 0, left: 340, right: 0, bottom: 0 };
  expect(pickPoint({ width: 844, height: 330 }, beside)[0]).toBe(592);

  // Barely any room: a warning may overlap the pin, the card may not.
  const tight = { top: 100, left: 0, right: 0, bottom: 640 };
  const [, y] = pickPoint(phone, tight);
  expect(y).toBeLessThan(phone.height - tight.bottom);
});

test('moves the camera so that a place lands on the pick point', () => {
  for (const covered of [below, { top: 0, left: 340, right: 0, bottom: 0 }]) {
    const [x, y] = pickPoint(phone, covered);
    const { top, bottom, left, right } = cameraPadding(phone, covered);

    expect((left + phone.width - right) / 2).toBeCloseTo(x);
    expect((top + phone.height - bottom) / 2).toBeCloseTo(y);
  }
});

test('tells a pin that is off the screen or behind the card', () => {
  expect(isPinVisible([195, 390], phone, below)).toBe(false);
  expect(isPinVisible([-5, 200], phone, below)).toBe(false);
  expect(isPinVisible([195, 50], phone, below)).toBe(false);
});

test('puts the card beside the map only on a wide and low screen', () => {
  expect(usesSideCard({ width: 844, height: 328 })).toBe(true);
  expect(usesSideCard({ width: 360, height: 578 })).toBe(false);
  expect(usesSideCard({ width: 1440, height: 900 })).toBe(false);
});
