import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

/** A short tick confirming a toggle or a finished action. */
export function tick(kind: 'toggle' | 'success' = 'toggle') {
  if (Platform.OS === 'web') return;
  const effect =
    kind === 'success'
      ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      : Haptics.selectionAsync();
  // Devices without a vibration motor reject; nothing depends on the result.
  effect?.catch(() => undefined);
}
