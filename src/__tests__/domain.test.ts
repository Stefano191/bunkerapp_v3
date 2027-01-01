import { describePeriods, describePlace } from '@/domain/location';
import { markVisited, toggleFavourite, toggleVisited } from '@/domain/user-data';
import { i18n } from '@/i18n/instance';

test('keeps missing information missing instead of inventing it', () => {
  const t = i18n.getFixedT('en');

  expect(describePeriods([], t)).toBe('Period unknown');
  expect(describePlace({}, t)).toBe('Place not recorded');
});

test('a visit noticed on the way never turns "Visited" off', () => {
  const once = markVisited({}, 'hwt-1', new Date('2027-01-01T10:00:00Z'));
  expect(markVisited(once, 'hwt-1')).toBe(once);
  expect(markVisited(toggleVisited(once, 'hwt-1'), 'hwt-1')['hwt-1'].visitedAt).not.toBeNull();
});

test('visited and favourite marks toggle independently', () => {
  const marked = toggleVisited(toggleFavourite({}, 'hwt-1'), 'hwt-1');

  expect(marked['hwt-1']).toMatchObject({ favourite: true, visitedAt: expect.any(String) });
  expect(toggleFavourite(marked, 'hwt-1')['hwt-1']).toMatchObject({
    favourite: false,
    visitedAt: expect.any(String),
  });
});
