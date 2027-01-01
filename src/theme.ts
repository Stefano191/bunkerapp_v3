import { useColorScheme } from 'react-native';

import { useSettings } from '@/state/settings';

/**
 * The charcoal surfaces and slate bars of bunkerapp.nl, with the compass green and
 * khaki of the logo for actions. Text/background pairs meet WCAG AA (4.5:1).
 */
const palette = {
  light: {
    background: '#ebebeb',
    surface: '#f8f8f8',
    glass: 'rgba(240,240,240,0.86)',
    surfaceMuted: '#dfe0e3',
    /** Navigation and panel title bars. */
    chrome: '#d4d4d4',
    onChrome: 'rgba(0,0,0,0.9)',
    onChromeMuted: 'rgba(0,0,0,0.64)',
    border: 'rgba(110,115,125,0.28)',
    text: 'rgba(0,0,0,0.88)',
    textMuted: '#4a4d52',
    /** Filled buttons and whatever is selected. */
    primary: '#2f6b57',
    onPrimary: '#ffffff',
    /** The same green for text and icons. */
    accent: '#24594a',
    /** Destructive actions and failures, as text or icons. */
    danger: '#a4261d',
    /** The button that goes to your own position. */
    location: '#d6bf8c',
    onLocation: '#2a2110',
    warningBackground: '#fdefc8',
    warningText: '#5c4200',
    shadow: '0 10px 34px rgba(0,0,0,0.18)',
  },
  dark: {
    background: '#000000',
    surface: '#202124',
    glass: 'rgba(32,33,36,0.84)',
    surfaceMuted: '#303338',
    chrome: '#3e444b',
    onChrome: 'rgba(255,255,255,0.94)',
    onChromeMuted: 'rgba(255,255,255,0.7)',
    border: 'rgba(140,156,172,0.24)',
    text: 'rgba(255,255,255,0.92)',
    textMuted: '#abb0b8',
    primary: '#3d7d67',
    onPrimary: '#ffffff',
    accent: '#9fd3bd',
    danger: '#ffb4ab',
    location: '#d6bf8c',
    onLocation: '#2a2110',
    warningBackground: '#453300',
    warningText: '#ffe29a',
    shadow: '0 12px 40px rgba(0,0,0,0.6)',
  },
};

export type Theme = typeof palette.light;

/** Photo viewing and editing are dark in both colour schemes. */
export const DARK: Theme = palette.dark;

/** The theme chosen in settings, or the device's colour scheme. */
export function useColorMode(): 'light' | 'dark' {
  const system = useColorScheme();
  const { theme } = useSettings().settings;
  return theme === 'auto' ? (system === 'dark' ? 'dark' : 'light') : theme;
}

export function useTheme(): Theme {
  return palette[useColorMode()];
}

export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 24 } as const;
export const radius = { s: 10, m: 14, l: 22, pill: 999 } as const;

/** A filled destructive button; white text on it in both themes. */
export const DANGER_FILL = '#b3261e';

/** Minimum touch target, comfortable for outdoor use. */
export const TOUCH_TARGET = 48;

/** From this window width the app uses the desktop layout. */
export const WIDE_BREAKPOINT = 900;
