import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, use, useCallback, useEffect, useState, type ReactNode } from 'react';
import { z } from 'zod';

import { AERIAL_IDS } from '@/features/map/aerial';

const STORAGE_KEY = 'historicalwartracker.settings';

/** The four map styles the server provides. */
export const MAP_STYLES = [
  'satellite-google',
  'satellite-mapbox',
  'day-navigation',
  'night-navigation',
] as const;
export type MapStyleName = (typeof MAP_STYLES)[number];

export const SCALE_MIN = 0.5;
export const SCALE_MAX = 2;
const scale = z.number().min(SCALE_MIN).max(SCALE_MAX).catch(1);

const schema = z.object({
  theme: z.enum(['auto', 'light', 'dark']).catch('auto'),
  mapStyle: z.enum(MAP_STYLES).catch('satellite-google'),
  /** Dutch aerial photos over the map style; `standard` leaves them off. */
  aerial: z.enum(['standard', ...AERIAL_IDS]).catch('standard'),
  infrared: z.boolean().catch(false),
  /** Shaded LiDAR heights over whatever is shown. */
  relief: z.enum(['off', 'ground', 'surface']).catch('off'),
  reliefStrength: z.enum(['soft', 'normal', 'strong']).catch('normal'),
  reliefOnly: z.boolean().catch(false),
  /** Hides the places while LiDAR is on, to see the ground. */
  hidePlaces: z.boolean().catch(false),
  /** Sizes of the map's markers, round photos and names, 1 being as the server draws them. */
  markerScale: scale,
  photoScale: scale,
  textScale: scale,
  /** Where the imagery selector was put; `null` for its usual place. */
  imageryAnchor: z
    .object({ right: z.boolean(), bottom: z.boolean(), x: z.number(), y: z.number() })
    .nullable()
    .catch(null),
  showFlags: z.boolean().catch(true),
  showPhotos: z.boolean().catch(true),
  showAreaLabels: z.boolean().catch(true),
  speakNames: z.boolean().catch(false),
  /**
   * The menu with names, only icons, or put away. `auto` shows icons that open on hover
   * on a computer, and names on touch screens.
   */
  menuMode: z.enum(['auto', 'full', 'icons', 'hidden']).catch('auto'),
});

export type Settings = z.infer<typeof schema>;
export const DEFAULT_SETTINGS: Settings = schema.parse({});

type SettingsValue = { settings: Settings; update: (change: Partial<Settings>) => void };

const SettingsContext = createContext<SettingsValue>({
  settings: DEFAULT_SETTINGS,
  update: () => {},
});

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve()
      .then(() => AsyncStorage.getItem(STORAGE_KEY))
      .then((raw) => {
        if (!cancelled && raw) setSettings(schema.parse(JSON.parse(raw)));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const update = useCallback((change: Partial<Settings>) => {
    setSettings((current) => {
      const next = { ...current, ...change };
      Promise.resolve()
        .then(() => AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)))
        .catch(() => undefined);
      return next;
    });
  }, []);

  return <SettingsContext value={{ settings, update }}>{children}</SettingsContext>;
}

export const useSettings = () => use(SettingsContext);
