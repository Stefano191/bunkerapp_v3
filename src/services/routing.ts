import { z } from 'zod';

import { croatianInstruction } from '@/domain/croatian-directions';
import type { Coordinates } from '@/domain/location';
import { measureAlong, type NavRoute, type TravelMode } from '@/domain/navigation';
import { i18n } from '@/i18n/instance';

const maneuver = z.object({
  type: z.number(),
  instruction: z.string(),
  verbal_transition_alert_instruction: z.string().optional(),
  verbal_pre_transition_instruction: z.string().optional(),
  verbal_post_transition_instruction: z.string().optional(),
  street_names: z.array(z.string()).optional(),
  roundabout_exit_count: z.number().optional(),
  begin_shape_index: z.number().int().nonnegative(),
  length: z.number(),
  time: z.number(),
});

const trip = z.object({
  summary: z.object({ length: z.number(), time: z.number() }),
  legs: z
    .array(z.object({ shape: z.string(), maneuvers: z.array(maneuver).min(2) }))
    .min(1),
});

const response = z.object({
  trip,
  alternates: z.array(z.object({ trip })).optional(),
});

/** Google's encoded polyline with six decimals, as Valhalla returns it. */
export function decodePolyline(encoded: string): Coordinates[] {
  const points: Coordinates[] = [];
  let index = 0;
  let latitude = 0;
  let longitude = 0;
  const next = () => {
    let result = 0;
    let shift = 0;
    let byte: number;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (index < encoded.length) {
    latitude += next();
    longitude += next();
    points.push({ latitude: latitude / 1e6, longitude: longitude / 1e6 });
  }
  return points;
}

function toRoute({ summary, legs }: z.infer<typeof trip>, language: string): NavRoute {
  // Two locations always give one leg.
  const [leg] = legs;
  const points = decodePolyline(leg.shape);
  return {
    points,
    along: measureAlong(points),
    metres: summary.length * 1000,
    seconds: summary.time,
    steps: leg.maneuvers.map((m) => {
      const street = m.street_names?.[0];
      const local =
        language === 'hr-HR'
          ? croatianInstruction(m.type, street, m.roundabout_exit_count)
          : null;
      return {
        type: m.type,
        instruction: local ?? m.instruction,
        alert: local ?? m.verbal_transition_alert_instruction ?? m.instruction,
        spoken: local ?? m.verbal_pre_transition_instruction ?? m.instruction,
        after: local ? undefined : m.verbal_post_transition_instruction,
        street,
        roundaboutExit: m.roundabout_exit_count,
        beginIndex: Math.min(m.begin_shape_index, points.length - 1),
        metres: m.length * 1000,
        seconds: m.time,
      };
    }),
  };
}

export class RoutingError extends Error {}

export type RouteRequest = {
  from: Coordinates;
  to: Coordinates;
  mode: TravelMode;
  /** Locale of the instructions, such as "nl-NL". */
  language: string;
  /** Direction of travel, so a new route does not start with a U-turn. */
  heading?: number;
};

/** Routes from a Valhalla server, best first. Alternatives only without a heading. */
export async function fetchRoutes(
  { from, to, mode, language, heading }: RouteRequest,
  baseUrl: string,
  fetchImpl: typeof fetch = fetch,
): Promise<NavRoute[]> {
  const start = { lat: from.latitude, lon: from.longitude };
  let result: Response;
  try {
    result = await fetchImpl(`${baseUrl}/route`, {
      method: 'POST',
      // The public server asks clients to say who they are.
      headers: { 'Content-Type': 'application/json', 'User-Agent': 'HistoricalWarTracker/1.0' },
      body: JSON.stringify({
        locations: [
          heading === undefined
            ? start
            : { ...start, heading: Math.round(heading), heading_tolerance: 60 },
          { lat: to.latitude, lon: to.longitude },
        ],
        costing: mode,
        alternates: heading === undefined ? 2 : 0,
        directions_options: { language, units: 'kilometers' },
      }),
    });
  } catch {
    throw new RoutingError(i18n.t('app.errors.routeUnreachable'));
  }
  if (!result.ok) {
    throw new RoutingError(
      i18n.t(result.status === 400 ? 'app.errors.noRoute' : 'app.errors.routeBusy'),
    );
  }
  const parsed = response.safeParse(await result.json().catch(() => null));
  if (!parsed.success) throw new RoutingError(i18n.t('app.errors.routeUnreadable'));
  return [parsed.data.trip, ...(parsed.data.alternates ?? []).map((a) => a.trip)].map((found) =>
    toRoute(found, language),
  );
}
