import { StyleSheet, View } from 'react-native';

import { BottomMenu } from '@/components/app-menu';
import { ExploreScreen } from '@/features/explore/explore-screen';

/** The map, which is the app; everything else opens over it. */
export default function MapScreen() {
  return (
    <View style={styles.fill}>
      <View style={styles.fill}>
        <ExploreScreen />
      </View>
      <BottomMenu />
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
