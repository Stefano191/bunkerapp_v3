import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { BackHandler } from 'react-native';

/**
 * While the screen is focused, the Android back button first runs `onBack`; it
 * returns false once there is nothing left to close.
 */
export function useBackHandler(onBack: () => boolean) {
  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener('hardwareBackPress', onBack);
      return () => subscription.remove();
    }, [onBack]),
  );
}
