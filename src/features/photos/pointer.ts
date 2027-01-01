import { Platform } from 'react-native';

/** A mouse or trackpad, which gets hover, scrolling and keyboard hints. */
export const finePointer = () =>
  Platform.OS === 'web' && window.matchMedia?.('(pointer: fine)').matches === true;
