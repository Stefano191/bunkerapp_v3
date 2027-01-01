import {
  Platform,
  Pressable,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { useColorMode } from '@/theme';

type Props = Omit<PressableProps, 'style'> & {
  style?: StyleProp<ViewStyle>;
  /** How far the control shrinks while pressed. */
  pressScale?: number;
  /** Ripple and press tint for controls on a dark background. */
  onDark?: boolean;
};

const WEB_TRANSITION =
  Platform.OS === 'web'
    ? ({
        transitionProperty: 'opacity, transform, background-color, border-color, box-shadow',
        transitionDuration: '160ms',
        cursor: 'pointer',
      } as unknown as ViewStyle)
    : null;

/**
 * Pressable with the feedback people expect per platform: ripple on Android, fade
 * on hover in browsers (as in the old app) and a small scale while pressed.
 */
export function Tappable({ style, pressScale = 0.97, onDark, disabled, ...props }: Props) {
  const dark = useColorMode() === 'dark' || onDark;
  return (
    <Pressable
      {...props}
      disabled={disabled}
      android_ripple={
        disabled ? undefined : { color: dark ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.10)' }
      }
      style={(state) => {
        const { pressed, hovered } = state as { pressed: boolean; hovered?: boolean };
        return [
          style,
          WEB_TRANSITION,
          disabled
            ? { opacity: 0.45, cursor: 'auto' }
            : {
                opacity: pressed && Platform.OS !== 'android' ? 0.65 : hovered ? 0.8 : 1,
                transform: [{ scale: pressed ? pressScale : 1 }],
              },
        ];
      }}
    />
  );
}
